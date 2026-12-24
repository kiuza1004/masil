'use strict';

/**
 * 마실(Masil) 관리자(kss_admin) 전용 개설 방(채널) 목록 및 관리자 방 의견·답변 공용 모듈
 * - 브라우저(standaloneTransport / app)와 Node 서버(store / socketHandler) 공용
 * - 권한 규칙:
 *   * 개설된 방(채널) 전체 목록 조회: 관리자(kss_admin)만 열람
 *   * 관리자 방 의견 작성: 로그인한 모든 주민이 현재 방(채널) 태그와 함께 작성 가능
 *   * 전체 방 의견 통합 열람 · 답변 작성/수정 · 의견 삭제: 관리자(kss_admin)만 가능
 *   * 일반 주민은 자신이 속한 방(채널)의 의견 및 관리자 답변만 열람
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MasilAdminHub = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const ADMIN_ID = 'kss_admin';
  const ONLINE_TTL_MS = 35000;

  function sanitizeId(raw) {
    return String(raw || '').trim().toLowerCase();
  }

  function isAdminUserId(userId) {
    return sanitizeId(userId) === ADMIN_ID;
  }

  function normalizeChannel(raw) {
    const clean = String(raw || 'masil-public')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9가-힣_-]/g, '')
      .slice(0, 20);
    return clean || 'masil-public';
  }

  function normalizeSingleLine(raw, maxLen) {
    return String(raw || '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen || 60);
  }

  function normalizeTextBlock(raw, maxLen) {
    return String(raw || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().slice(0, maxLen || 1000);
  }

  function makeId(prefix, nowTs) {
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    return `${prefix}-${ts}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function createEmptyHub() {
    return {
      rooms: {},
      opinions: {},
      opinionTombstones: {}
    };
  }

  function cloneRoomRecord(r) {
    if (!r || typeof r !== 'object') return null;
    const channel = normalizeChannel(r.channel);
    const activeUsers = {};
    if (r.activeUsers && typeof r.activeUsers === 'object') {
      for (const [uid, u] of Object.entries(r.activeUsers)) {
        if (!u || !uid) continue;
        const cleanUid = sanitizeId(u.id || uid);
        if (!cleanUid) continue;
        activeUsers[cleanUid] = {
          id: cleanUid,
          nickname: normalizeSingleLine(u.nickname || cleanUid, 16),
          roomId: String(u.roomId || 'town').slice(0, 40),
          lastSeenAt: Number(u.lastSeenAt) || 0
        };
      }
    }
    const houses = {};
    if (r.houses && typeof r.houses === 'object') {
      const entries = Array.isArray(r.houses)
        ? r.houses.map((h) => [h && sanitizeId(h.ownerId), h])
        : Object.entries(r.houses);
      for (const [oid, h] of entries) {
        if (!oid || !h) continue;
        const cleanOid = sanitizeId(h.ownerId || oid);
        if (!cleanOid) continue;
        houses[cleanOid] = {
          ownerId: cleanOid,
          ownerName: normalizeSingleLine(h.ownerName || cleanOid, 16),
          title: normalizeSingleLine(h.title || `${cleanOid}의 집`, 24),
          address: normalizeSingleLine(h.address || '', 24),
          isOpen: h.isOpen !== false
        };
      }
    }
    const firstSeenAt = Number(r.firstSeenAt) || Number(r.lastActiveAt) || Date.now();
    const lastActiveAt = Number(r.lastActiveAt) || firstSeenAt;
    return {
      channel,
      firstSeenAt,
      lastActiveAt,
      activeUsers,
      houses,
      houseCount: Math.max(Number(r.houseCount) || 0, Object.keys(houses).length),
      updatedAt: Number(r.updatedAt) || lastActiveAt
    };
  }

  function cloneOpinionRecord(op) {
    if (!op || typeof op !== 'object' || !op.id) return null;
    const cleanReply = op.reply && typeof op.reply === 'object' && isAdminUserId(op.reply.authorId) && op.reply.content
      ? {
          content: normalizeTextBlock(op.reply.content, 1000),
          authorId: ADMIN_ID,
          authorName: normalizeSingleLine(op.reply.authorName || '마실 관리자', 16),
          repliedAt: String(op.reply.repliedAt || new Date(Number(op.reply.updatedAt) || Date.now()).toISOString()),
          updatedAt: Number(op.reply.updatedAt) || Date.now()
        }
      : null;

    const updatedAt = Number(op.updatedAt) || Date.parse(op.createdAt || '') || Date.now();
    return {
      id: String(op.id).slice(0, 80),
      channel: normalizeChannel(op.channel),
      sourceRoomId: String(op.sourceRoomId || 'admin_room').slice(0, 40),
      authorId: sanitizeId(op.authorId) || 'guest',
      authorName: normalizeSingleLine(op.authorName || op.authorId || '주민', 16),
      title: normalizeSingleLine(op.title || '', 60),
      content: normalizeTextBlock(op.content || '', 1000),
      createdAt: String(op.createdAt || new Date(updatedAt).toISOString()),
      updatedAt,
      reply: cleanReply
    };
  }

  function cloneHub(src) {
    const out = createEmptyHub();
    if (!src || typeof src !== 'object') return out;
    if (src.rooms && typeof src.rooms === 'object') {
      for (const [ch, rec] of Object.entries(src.rooms)) {
        const cloned = cloneRoomRecord({ ...rec, channel: (rec && rec.channel) || ch });
        if (cloned) out.rooms[cloned.channel] = cloned;
      }
    }
    if (src.opinions && typeof src.opinions === 'object') {
      for (const [oid, op] of Object.entries(src.opinions)) {
        const cloned = cloneOpinionRecord({ ...op, id: (op && op.id) || oid });
        if (cloned) out.opinions[cloned.id] = cloned;
      }
    }
    if (src.opinionTombstones && typeof src.opinionTombstones === 'object') {
      for (const [oid, ts] of Object.entries(src.opinionTombstones)) {
        if (oid && Number.isFinite(Number(ts))) {
          out.opinionTombstones[String(oid)] = Number(ts);
        }
      }
    }
    return out;
  }

  function ensureRoomBucket(hub, channel, nowTs) {
    if (!hub.rooms || typeof hub.rooms !== 'object') hub.rooms = {};
    const ch = normalizeChannel(channel);
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    if (!hub.rooms[ch]) {
      hub.rooms[ch] = {
        channel: ch,
        firstSeenAt: ts,
        lastActiveAt: ts,
        activeUsers: {},
        houses: {},
        houseCount: 0,
        updatedAt: ts
      };
    }
    return hub.rooms[ch];
  }

  function recordRoomPresence(hub, payload, nowTs) {
    if (!hub || !payload) return null;
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const room = ensureRoomBucket(hub, payload.channel, ts);
    if (payload.firstSeenAt && Number(payload.firstSeenAt) < room.firstSeenAt) {
      room.firstSeenAt = Number(payload.firstSeenAt);
    }
    room.lastActiveAt = Math.max(room.lastActiveAt || 0, ts);
    room.updatedAt = Math.max(room.updatedAt || 0, ts);

    if (payload.user && payload.user.id) {
      const uid = sanitizeId(payload.user.id);
      if (uid) {
        room.activeUsers[uid] = {
          id: uid,
          nickname: normalizeSingleLine(payload.user.nickname || uid, 16),
          roomId: String(payload.user.roomId || 'town').slice(0, 40),
          lastSeenAt: ts
        };
      }
    }

    if (Array.isArray(payload.activeUsers)) {
      payload.activeUsers.forEach((u) => {
        if (!u || !u.id) return;
        const uid = sanitizeId(u.id);
        if (!uid) return;
        const seenAt = Number(u.lastSeenAt) || ts;
        const prev = room.activeUsers[uid];
        if (!prev || seenAt >= (prev.lastSeenAt || 0)) {
          room.activeUsers[uid] = {
            id: uid,
            nickname: normalizeSingleLine(u.nickname || uid, 16),
            roomId: String(u.roomId || 'town').slice(0, 40),
            lastSeenAt: seenAt
          };
        }
      });
    }

    if (Array.isArray(payload.houses)) {
      payload.houses.forEach((h) => {
        if (!h || !h.ownerId) return;
        const oid = sanitizeId(h.ownerId);
        if (!oid) return;
        room.houses[oid] = {
          ownerId: oid,
          ownerName: normalizeSingleLine(h.ownerName || oid, 16),
          title: normalizeSingleLine(h.title || `${oid}의 집`, 24),
          address: normalizeSingleLine(h.address || (h.lot && h.lot.address) || '', 24),
          isOpen: h.isOpen !== false
        };
      });
    }

    room.houseCount = Math.max(Number(payload.houseCount) || 0, Object.keys(room.houses).length);
    return cloneRoomRecord(room);
  }

  function removeRoomUser(hub, channel, userId, nowTs) {
    if (!hub || !userId) return null;
    const ch = normalizeChannel(channel);
    const uid = sanitizeId(userId);
    const room = hub.rooms && hub.rooms[ch];
    if (!room || !uid) return null;
    if (room.activeUsers && room.activeUsers[uid]) {
      delete room.activeUsers[uid];
    }
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    room.updatedAt = Math.max(room.updatedAt || 0, ts);
    return cloneRoomRecord(room);
  }

  function addOpinion(hub, payload, nowTs) {
    if (!hub || !payload || !payload.authorId) {
      return { error: '의견 작성자 정보가 필요합니다.' };
    }
    const content = normalizeTextBlock(payload.content, 1000);
    if (!content) {
      return { error: '관리자에게 전할 내용을 입력해 주세요.' };
    }
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const title = normalizeSingleLine(payload.title, 60);
    const channel = normalizeChannel(payload.channel);
    const opinion = {
      id: makeId('op', ts),
      channel,
      sourceRoomId: String(payload.sourceRoomId || 'admin_room').slice(0, 40),
      authorId: sanitizeId(payload.authorId),
      authorName: normalizeSingleLine(payload.authorName || payload.authorId, 16),
      title,
      content,
      createdAt: new Date(ts).toISOString(),
      updatedAt: ts,
      reply: null
    };
    if (!hub.opinions || typeof hub.opinions !== 'object') hub.opinions = {};
    hub.opinions[opinion.id] = opinion;
    ensureRoomBucket(hub, channel, ts);
    return { opinion: cloneOpinionRecord(opinion) };
  }

  function replyOpinion(hub, actorId, actorName, opinionId, replyContent, nowTs) {
    if (!isAdminUserId(actorId)) {
      return { error: '관리자(kss_admin)만 답변을 작성할 수 있습니다.' };
    }
    const oid = String(opinionId || '').trim();
    const target = hub && hub.opinions && hub.opinions[oid];
    if (!target) {
      return { error: '해당 의견을 찾을 수 없습니다.' };
    }
    const cleanContent = normalizeTextBlock(replyContent, 1000);
    if (!cleanContent) {
      return { error: '답변 내용을 입력해 주세요.' };
    }
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    target.reply = {
      content: cleanContent,
      authorId: ADMIN_ID,
      authorName: normalizeSingleLine(actorName || '마실 관리자', 16),
      repliedAt: new Date(ts).toISOString(),
      updatedAt: ts
    };
    target.updatedAt = Math.max(target.updatedAt || 0, ts);
    return { opinion: cloneOpinionRecord(target) };
  }

  function deleteOpinion(hub, actorId, opinionId, nowTs) {
    if (!isAdminUserId(actorId)) {
      return { error: '관리자(kss_admin)만 의견을 삭제할 수 있습니다.' };
    }
    const oid = String(opinionId || '').trim();
    if (!oid) return { error: '삭제할 의견 ID가 필요합니다.' };
    if (!hub.opinionTombstones || typeof hub.opinionTombstones !== 'object') hub.opinionTombstones = {};
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    hub.opinionTombstones[oid] = Math.max(hub.opinionTombstones[oid] || 0, ts);
    const existed = Boolean(hub.opinions && hub.opinions[oid]);
    if (hub.opinions && hub.opinions[oid]) {
      delete hub.opinions[oid];
    }
    return { deleted: true, existed, id: oid, deletedAt: hub.opinionTombstones[oid] };
  }

  function mergeRoomRecord(hub, incomingRoom) {
    const clean = cloneRoomRecord(incomingRoom);
    if (!clean) return false;
    if (!hub.rooms || typeof hub.rooms !== 'object') hub.rooms = {};
    const prev = hub.rooms[clean.channel];
    if (!prev) {
      hub.rooms[clean.channel] = clean;
      return true;
    }
    let changed = false;
    if (clean.firstSeenAt < prev.firstSeenAt) {
      prev.firstSeenAt = clean.firstSeenAt;
      changed = true;
    }
    if (clean.lastActiveAt > prev.lastActiveAt) {
      prev.lastActiveAt = clean.lastActiveAt;
      changed = true;
    }
    if (clean.updatedAt > prev.updatedAt) {
      prev.updatedAt = clean.updatedAt;
      changed = true;
    }
    for (const [uid, u] of Object.entries(clean.activeUsers)) {
      const existing = prev.activeUsers[uid];
      if (!existing || u.lastSeenAt > existing.lastSeenAt || (u.lastSeenAt === existing.lastSeenAt && u.roomId !== existing.roomId)) {
        prev.activeUsers[uid] = { ...u };
        changed = true;
      }
    }
    for (const [oid, h] of Object.entries(clean.houses)) {
      const existing = prev.houses[oid];
      if (!existing || existing.title !== h.title || existing.isOpen !== h.isOpen || existing.address !== h.address) {
        prev.houses[oid] = { ...h };
        changed = true;
      }
    }
    const nextHouseCount = Math.max(prev.houseCount || 0, clean.houseCount || 0, Object.keys(prev.houses).length);
    if (nextHouseCount !== prev.houseCount) {
      prev.houseCount = nextHouseCount;
      changed = true;
    }
    return changed;
  }

  function mergeOpinionRecord(hub, incomingOp, tombstoneTs) {
    if (!hub.opinions || typeof hub.opinions !== 'object') hub.opinions = {};
    if (!hub.opinionTombstones || typeof hub.opinionTombstones !== 'object') hub.opinionTombstones = {};

    if (tombstoneTs && incomingOp && incomingOp.id) {
      const oid = String(incomingOp.id);
      const ts = Number(tombstoneTs);
      if (Number.isFinite(ts) && ts > (hub.opinionTombstones[oid] || 0)) {
        hub.opinionTombstones[oid] = ts;
        if (hub.opinions[oid] && (hub.opinions[oid].updatedAt || 0) <= ts) {
          delete hub.opinions[oid];
        }
        return true;
      }
      return false;
    }

    const clean = cloneOpinionRecord(incomingOp);
    if (!clean) return false;
    const deletedAt = hub.opinionTombstones[clean.id] || 0;
    if (deletedAt >= clean.updatedAt) {
      return false;
    }
    const prev = hub.opinions[clean.id];
    if (!prev) {
      hub.opinions[clean.id] = clean;
      ensureRoomBucket(hub, clean.channel, clean.updatedAt);
      return true;
    }
    let changed = false;
    if (clean.reply && (!prev.reply || clean.reply.updatedAt > prev.reply.updatedAt)) {
      prev.reply = { ...clean.reply };
      prev.updatedAt = Math.max(prev.updatedAt || 0, clean.reply.updatedAt);
      changed = true;
    }
    if (clean.updatedAt > prev.updatedAt) {
      prev.title = clean.title;
      prev.content = clean.content;
      prev.updatedAt = clean.updatedAt;
      changed = true;
    }
    return changed;
  }

  function mergeHub(target, incoming) {
    if (!target || !incoming || typeof incoming !== 'object') return false;
    let changed = false;
    if (incoming.opinionTombstones && typeof incoming.opinionTombstones === 'object') {
      if (!target.opinionTombstones || typeof target.opinionTombstones !== 'object') target.opinionTombstones = {};
      for (const [oid, ts] of Object.entries(incoming.opinionTombstones)) {
        const num = Number(ts);
        if (!oid || !Number.isFinite(num)) continue;
        if (num > (target.opinionTombstones[oid] || 0)) {
          target.opinionTombstones[oid] = num;
          if (target.opinions && target.opinions[oid] && (target.opinions[oid].updatedAt || 0) <= num) {
            delete target.opinions[oid];
          }
          changed = true;
        }
      }
    }
    if (incoming.rooms && typeof incoming.rooms === 'object') {
      for (const [ch, rec] of Object.entries(incoming.rooms)) {
        if (mergeRoomRecord(target, { ...rec, channel: (rec && rec.channel) || ch })) {
          changed = true;
        }
      }
    }
    if (incoming.opinions && typeof incoming.opinions === 'object') {
      for (const [oid, op] of Object.entries(incoming.opinions)) {
        if (mergeOpinionRecord(target, { ...op, id: (op && op.id) || oid })) {
          changed = true;
        }
      }
    }
    return changed;
  }

  function getDashboardView(hub, viewerId, currentChannel, nowTs) {
    const now = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const isAdmin = isAdminUserId(viewerId);
    const curCh = normalizeChannel(currentChannel);

    const allOpinions = Object.values((hub && hub.opinions) || {})
      .filter((op) => op && op.id && !(hub.opinionTombstones && hub.opinionTombstones[op.id] >= (op.updatedAt || 0)))
      .sort((a, b) => (Date.parse(b.createdAt || '') || b.updatedAt || 0) - (Date.parse(a.createdAt || '') || a.updatedAt || 0));

    const opinionStatsByChannel = {};
    allOpinions.forEach((op) => {
      const ch = normalizeChannel(op.channel);
      if (!opinionStatsByChannel[ch]) opinionStatsByChannel[ch] = { total: 0, unanswered: 0 };
      opinionStatsByChannel[ch].total += 1;
      if (!op.reply) opinionStatsByChannel[ch].unanswered += 1;
    });

    let rooms = [];
    let totalOnlineUsers = 0;
    let activeRooms = 0;

    if (isAdmin) {
      rooms = Object.values((hub && hub.rooms) || {})
        .map((r) => {
          const ch = normalizeChannel(r.channel);
          const liveUsers = Object.values(r.activeUsers || {})
            .filter((u) => u && (now - (Number(u.lastSeenAt) || 0)) <= ONLINE_TTL_MS)
            .sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
          const isOnline = liveUsers.length > 0;
          if (isOnline) {
            activeRooms += 1;
            totalOnlineUsers += liveUsers.length;
          }
          const opStat = opinionStatsByChannel[ch] || { total: 0, unanswered: 0 };
          const housesArr = Object.values(r.houses || {});
          return {
            channel: ch,
            isCurrent: ch === curCh,
            isOnline,
            onlineCount: liveUsers.length,
            activeUsers: liveUsers,
            houseCount: Math.max(Number(r.houseCount) || 0, housesArr.length),
            houses: housesArr,
            firstSeenAt: Number(r.firstSeenAt) || Number(r.lastActiveAt) || now,
            lastActiveAt: Number(r.lastActiveAt) || now,
            opinionCount: opStat.total,
            unansweredCount: opStat.unanswered
          };
        })
        .sort((a, b) => {
          if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
          if (b.onlineCount !== a.onlineCount) return b.onlineCount - a.onlineCount;
          return (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
        });
    }

    const visibleOpinions = isAdmin
      ? allOpinions
      : allOpinions.filter((op) => normalizeChannel(op.channel) === curCh);

    const unansweredCount = visibleOpinions.filter((op) => !op.reply).length;

    return {
      isAdmin,
      currentChannel: curCh,
      rooms,
      opinions: visibleOpinions,
      summary: {
        totalRooms: rooms.length,
        activeRooms,
        totalOnlineUsers,
        totalOpinions: visibleOpinions.length,
        unansweredOpinions: unansweredCount
      }
    };
  }

  return {
    ADMIN_ID,
    ONLINE_TTL_MS,
    isAdminUserId,
    normalizeChannel,
    createEmptyHub,
    cloneHub,
    recordRoomPresence,
    removeRoomUser,
    addOpinion,
    replyOpinion,
    deleteOpinion,
    mergeRoomRecord,
    mergeOpinionRecord,
    mergeHub,
    getDashboardView
  };
});
