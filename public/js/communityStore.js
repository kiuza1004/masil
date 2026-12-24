'use strict';

/**
 * 마실(Masil) 방명록(집·이용시설 메모장) 및 마을 게시판 공용 저장·권한·동기화 모듈
 * - 브라우저(standaloneTransport / app)와 Node 서버(store / socketHandler) 양쪽에서 동일 규칙 공유
 * - 권한 규칙:
 *   * 집 방명록(house:<ownerId>): 해당 집 주인(ownerId === actorId)만 관리(삭제/고정/수정/설정/초기화)
 *   * 이용시설 방명록(facility:<facilityId>): 관리자(kss_admin)만 관리
 *   * 마을 게시판(town): 관리자(kss_admin)만 관리(삭제/고정/수정/초기화)
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MasilCommunityStore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const ADMIN_ID = 'kss_admin';

  const FACILITY_META = {
    library: { id: 'library', scopeKey: 'facility:library', label: '마실 도서관 방명록', icon: '📚' },
    driving_school: { id: 'driving_school', scopeKey: 'facility:driving_school', label: '마실 운전교습소 방명록', icon: '🚗' },
    arcade: { id: 'arcade', scopeKey: 'facility:arcade', label: '마실 오락실 방명록', icon: '🕹️' },
    music_room: { id: 'music_room', scopeKey: 'facility:music_room', label: '마실 음악방 방명록', icon: '🎵' },
    tarot_house: { id: 'tarot_house', scopeKey: 'facility:tarot_house', label: '달빛 타로의 집 방명록', icon: '🔮' },
    sleep_room: { id: 'sleep_room', scopeKey: 'facility:sleep_room', label: '마실 수면방 방명록', icon: '🌙' },
    admin_room: { id: 'admin_room', scopeKey: 'facility:admin_room', label: '마실 관리자 방 방명록', icon: '👑' }
  };

  function sanitizeId(raw) {
    return String(raw || '').trim().toLowerCase();
  }

  function isAdminUserId(userId) {
    return sanitizeId(userId) === ADMIN_ID;
  }

  function normalizeScope(scope, targetId) {
    const cleanScope = String(scope || '').trim().toLowerCase();
    if (cleanScope === 'town' || cleanScope === 'board') {
      return { kind: 'town', targetId: 'town', scopeKey: 'town' };
    }
    if (cleanScope === 'facility') {
      const fId = String(targetId || '').trim();
      const meta = FACILITY_META[fId];
      if (!meta) return null;
      return { kind: 'facility', targetId: meta.id, scopeKey: meta.scopeKey, meta };
    }
    if (cleanScope === 'house') {
      const ownerId = sanitizeId(targetId);
      if (!ownerId) return null;
      return { kind: 'house', targetId: ownerId, scopeKey: `house:${ownerId}` };
    }
    if (cleanScope.startsWith('house:')) {
      const ownerId = sanitizeId(cleanScope.slice(6));
      if (!ownerId) return null;
      return { kind: 'house', targetId: ownerId, scopeKey: `house:${ownerId}` };
    }
    if (cleanScope.startsWith('facility:')) {
      const fId = cleanScope.slice(9).trim();
      const meta = FACILITY_META[fId];
      if (!meta) return null;
      return { kind: 'facility', targetId: meta.id, scopeKey: meta.scopeKey, meta };
    }
    return null;
  }

  function canManageScope(scope, targetId, actorId) {
    const cleanActor = sanitizeId(actorId);
    if (!cleanActor) return false;
    const norm = normalizeScope(scope, targetId);
    if (!norm) return false;
    if (norm.kind === 'house') {
      return cleanActor === norm.targetId;
    }
    if (norm.kind === 'facility' || norm.kind === 'town') {
      return isAdminUserId(cleanActor);
    }
    return false;
  }

  function makeId(prefix, nowTs) {
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    return `${prefix}-${ts}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function createWelcomePost(ts) {
    const iso = new Date(Number.isFinite(Number(ts)) ? Number(ts) : 1700000000000).toISOString();
    return {
      id: 'welcome-1',
      title: '🏡 마실 마을 게시판에 오신 것을 환영합니다!',
      content: '단독 주택가 "마실" 주민 누구나 글을 남기고 댓글로 소통할 수 있는 공용 게시판입니다.\n집 밖으로 나와 도서관·음악방·수면방·달빛 타로의 집·관리자 방·운전교습소·오락실도 방문해 보세요!',
      authorId: 'system',
      authorName: '마실 이장',
      createdAt: iso,
      updatedAt: 1700000000000,
      pinned: true,
      pinnedAt: 1700000000000,
      comments: {}
    };
  }

  function createEmptyCommunity() {
    return {
      guestbooks: {},
      townBoard: {
        posts: {
          'welcome-1': createWelcomePost()
        },
        tombstones: {},
        settings: {
          notice: '이웃에게 따뜻한 인사말과 마을 소식을 나누어 보세요.',
          allowMemberPost: true,
          updatedAt: 0,
          updatedBy: ''
        }
      }
    };
  }

  function ensureGuestbookBucket(community, scopeKey) {
    if (!community.guestbooks || typeof community.guestbooks !== 'object') {
      community.guestbooks = {};
    }
    if (!community.guestbooks[scopeKey] || typeof community.guestbooks[scopeKey] !== 'object') {
      community.guestbooks[scopeKey] = {
        entries: {},
        tombstones: {},
        settings: {
          notice: '',
          allowVisitorWrite: true,
          updatedAt: 0,
          updatedBy: ''
        }
      };
    }
    const bucket = community.guestbooks[scopeKey];
    if (!bucket.entries || typeof bucket.entries !== 'object') bucket.entries = {};
    if (!bucket.tombstones || typeof bucket.tombstones !== 'object') bucket.tombstones = {};
    if (!bucket.settings || typeof bucket.settings !== 'object') {
      bucket.settings = { notice: '', allowVisitorWrite: true, updatedAt: 0, updatedBy: '' };
    }
    if (typeof bucket.settings.allowVisitorWrite !== 'boolean') {
      bucket.settings.allowVisitorWrite = true;
    }
    return bucket;
  }

  function ensureTownBoard(community) {
    if (!community.townBoard || typeof community.townBoard !== 'object') {
      community.townBoard = createEmptyCommunity().townBoard;
    }
    const tb = community.townBoard;
    if (!tb.posts || typeof tb.posts !== 'object') tb.posts = {};
    if (!tb.tombstones || typeof tb.tombstones !== 'object') tb.tombstones = {};
    if (!tb.settings || typeof tb.settings !== 'object') {
      tb.settings = { notice: '', allowMemberPost: true, updatedAt: 0, updatedBy: '' };
    }
    if (typeof tb.settings.allowMemberPost !== 'boolean') {
      tb.settings.allowMemberPost = true;
    }
    return tb;
  }

  function normalizeTextBlock(raw, maxLen) {
    return String(raw || '')
      .replace(/\r\n/g, '\n')
      .trim()
      .slice(0, maxLen);
  }

  function normalizeSingleLine(raw, maxLen) {
    return String(raw || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  function cloneCommunity(src) {
    const out = { guestbooks: {}, townBoard: { posts: {}, tombstones: {}, settings: { notice: '', allowMemberPost: true, updatedAt: 0, updatedBy: '' } } };
    if (!src || typeof src !== 'object') return createEmptyCommunity();

    if (src.guestbooks && typeof src.guestbooks === 'object') {
      for (const [k, b] of Object.entries(src.guestbooks)) {
        if (!b || typeof b !== 'object') continue;
        const dstB = ensureGuestbookBucket(out, k);
        if (b.entries && typeof b.entries === 'object') {
          for (const [eid, e] of Object.entries(b.entries)) {
            if (e && e.id) dstB.entries[eid] = { ...e };
          }
        }
        if (b.tombstones && typeof b.tombstones === 'object') {
          for (const [eid, ts] of Object.entries(b.tombstones)) {
            if (Number.isFinite(Number(ts))) dstB.tombstones[eid] = Number(ts);
          }
        }
        if (b.settings && typeof b.settings === 'object') {
          dstB.settings = {
            notice: String(b.settings.notice || ''),
            allowVisitorWrite: b.settings.allowVisitorWrite !== false,
            updatedAt: Number(b.settings.updatedAt) || 0,
            updatedBy: String(b.settings.updatedBy || '')
          };
        }
      }
    }

    if (src.townBoard && typeof src.townBoard === 'object') {
      const dstTb = ensureTownBoard(out);
      if (src.townBoard.posts && typeof src.townBoard.posts === 'object') {
        for (const [pid, p] of Object.entries(src.townBoard.posts)) {
          if (!p || !p.id) continue;
          const copyComments = {};
          if (p.comments && typeof p.comments === 'object') {
            for (const [cid, c] of Object.entries(p.comments)) {
              if (c && c.id) copyComments[cid] = { ...c };
            }
          }
          dstTb.posts[pid] = { ...p, comments: copyComments };
        }
      }
      if (src.townBoard.tombstones && typeof src.townBoard.tombstones === 'object') {
        for (const [id, ts] of Object.entries(src.townBoard.tombstones)) {
          if (Number.isFinite(Number(ts))) dstTb.tombstones[id] = Number(ts);
        }
      }
      if (src.townBoard.settings && typeof src.townBoard.settings === 'object') {
        dstTb.settings = {
          notice: String(src.townBoard.settings.notice || ''),
          allowMemberPost: src.townBoard.settings.allowMemberPost !== false,
          updatedAt: Number(src.townBoard.settings.updatedAt) || 0,
          updatedBy: String(src.townBoard.settings.updatedBy || '')
        };
      }
    }

    return out;
  }

  function migrateLegacyDbIntoCommunity(community, legacyDb) {
    if (!legacyDb || typeof legacyDb !== 'object') return false;
    let changed = false;
    const tb = ensureTownBoard(community);

    if (Array.isArray(legacyDb.townGuestbook)) {
      legacyDb.townGuestbook.forEach((entry, idx) => {
        if (!entry || !entry.message) return;
        const id = String(entry.id || `legacy-tb-${idx}`);
        if (tb.tombstones[id] || tb.posts[id]) return;
        const createdMs = Date.parse(entry.createdAt || '') || (1700000000000 + idx);
        tb.posts[id] = {
          id,
          title: normalizeSingleLine(entry.message, 48) || '마을 소식',
          content: normalizeTextBlock(entry.message, 1500),
          authorId: sanitizeId(entry.authorId) || 'system',
          authorName: String(entry.authorName || '이웃'),
          createdAt: entry.createdAt || new Date(createdMs).toISOString(),
          updatedAt: createdMs,
          pinned: id === 'welcome-1',
          pinnedAt: id === 'welcome-1' ? createdMs : 0,
          comments: {}
        };
        changed = true;
      });
    }

    if (legacyDb.houseGuestbooks && typeof legacyDb.houseGuestbooks === 'object') {
      for (const [rawOwnerId, list] of Object.entries(legacyDb.houseGuestbooks)) {
        const ownerId = sanitizeId(rawOwnerId);
        if (!ownerId || !Array.isArray(list) || list.length === 0) continue;
        const bucket = ensureGuestbookBucket(community, `house:${ownerId}`);
        list.forEach((entry, idx) => {
          if (!entry || !entry.message) return;
          const id = String(entry.id || `legacy-hb-${ownerId}-${idx}`);
          if (bucket.tombstones[id] || bucket.entries[id]) return;
          const createdMs = Date.parse(entry.createdAt || '') || (1700000000000 + idx);
          bucket.entries[id] = {
            id,
            title: '',
            content: normalizeTextBlock(entry.message, 600),
            authorId: sanitizeId(entry.authorId) || ownerId,
            authorName: String(entry.authorName || '이웃'),
            createdAt: entry.createdAt || new Date(createdMs).toISOString(),
            updatedAt: createdMs,
            pinned: false,
            pinnedAt: 0
          };
          changed = true;
        });
      }
    }

    return changed;
  }

  function mergeRecordByUpdatedAt(dstMap, tombstones, incomingMap) {
    let changed = false;
    if (!incomingMap || typeof incomingMap !== 'object') return false;
    for (const [id, item] of Object.entries(incomingMap)) {
      if (!item || !item.id) continue;
      const itemTs = Number(item.updatedAt) || Date.parse(item.createdAt || '') || 0;
      const deadTs = Number(tombstones[id]) || 0;
      if (deadTs >= itemTs && deadTs > 0) continue;

      const cur = dstMap[id];
      const curTs = cur ? (Number(cur.updatedAt) || Date.parse(cur.createdAt || '') || 0) : -1;
      if (!cur || itemTs > curTs) {
        dstMap[id] = { ...item };
        changed = true;
      }
    }
    return changed;
  }

  function mergeCommunity(target, incoming) {
    if (!target || !incoming || typeof incoming !== 'object') return false;
    let changed = false;

    if (incoming.guestbooks && typeof incoming.guestbooks === 'object') {
      for (const [scopeKey, inBucket] of Object.entries(incoming.guestbooks)) {
        if (!inBucket || typeof inBucket !== 'object') continue;
        const dstBucket = ensureGuestbookBucket(target, scopeKey);

        if (inBucket.tombstones && typeof inBucket.tombstones === 'object') {
          for (const [eid, ts] of Object.entries(inBucket.tombstones)) {
            const numTs = Number(ts) || 0;
            if (numTs > (dstBucket.tombstones[eid] || 0)) {
              dstBucket.tombstones[eid] = numTs;
              if (dstBucket.entries[eid] && ((Number(dstBucket.entries[eid].updatedAt) || 0) <= numTs)) {
                delete dstBucket.entries[eid];
              }
              changed = true;
            }
          }
        }

        if (mergeRecordByUpdatedAt(dstBucket.entries, dstBucket.tombstones, inBucket.entries)) {
          changed = true;
        }

        if (inBucket.settings && typeof inBucket.settings === 'object') {
          const inSetTs = Number(inBucket.settings.updatedAt) || 0;
          if (inSetTs > (Number(dstBucket.settings.updatedAt) || 0)) {
            dstBucket.settings = {
              notice: String(inBucket.settings.notice || ''),
              allowVisitorWrite: inBucket.settings.allowVisitorWrite !== false,
              updatedAt: inSetTs,
              updatedBy: String(inBucket.settings.updatedBy || '')
            };
            changed = true;
          }
        }
      }
    }

    if (incoming.townBoard && typeof incoming.townBoard === 'object') {
      const dstTb = ensureTownBoard(target);
      const inTb = incoming.townBoard;

      if (inTb.tombstones && typeof inTb.tombstones === 'object') {
        for (const [tid, ts] of Object.entries(inTb.tombstones)) {
          const numTs = Number(ts) || 0;
          if (numTs > (dstTb.tombstones[tid] || 0)) {
            dstTb.tombstones[tid] = numTs;
            if (dstTb.posts[tid] && ((Number(dstTb.posts[tid].updatedAt) || 0) <= numTs)) {
              delete dstTb.posts[tid];
            }
            for (const post of Object.values(dstTb.posts)) {
              if (post.comments && post.comments[tid]) {
                delete post.comments[tid];
              }
            }
            changed = true;
          }
        }
      }

      if (inTb.posts && typeof inTb.posts === 'object') {
        for (const [pid, inPost] of Object.entries(inTb.posts)) {
          if (!inPost || !inPost.id) continue;
          const postTs = Number(inPost.updatedAt) || Date.parse(inPost.createdAt || '') || 0;
          const deadPostTs = Number(dstTb.tombstones[pid]) || 0;
          if (deadPostTs >= postTs && deadPostTs > 0) continue;

          const cur = dstTb.posts[pid];
          const curTs = cur ? (Number(cur.updatedAt) || Date.parse(cur.createdAt || '') || 0) : -1;
          if (!cur) {
            const safeComments = {};
            if (inPost.comments && typeof inPost.comments === 'object') {
              for (const [cid, c] of Object.entries(inPost.comments)) {
                if (c && c.id && !dstTb.tombstones[cid]) {
                  safeComments[cid] = { ...c };
                }
              }
            }
            dstTb.posts[pid] = { ...inPost, comments: safeComments };
            changed = true;
          } else {
            if (postTs > curTs) {
              const mergedComments = { ...(cur.comments || {}) };
              dstTb.posts[pid] = { ...inPost, comments: mergedComments };
              changed = true;
            }
            if (inPost.comments && typeof inPost.comments === 'object') {
              if (!dstTb.posts[pid].comments) dstTb.posts[pid].comments = {};
              for (const [cid, c] of Object.entries(inPost.comments)) {
                if (c && c.id && !dstTb.tombstones[cid] && !dstTb.posts[pid].comments[cid]) {
                  dstTb.posts[pid].comments[cid] = { ...c };
                  changed = true;
                }
              }
            }
          }
        }
      }

      if (inTb.settings && typeof inTb.settings === 'object') {
        const inSetTs = Number(inTb.settings.updatedAt) || 0;
        if (inSetTs > (Number(dstTb.settings.updatedAt) || 0)) {
          dstTb.settings = {
            notice: String(inTb.settings.notice || ''),
            allowMemberPost: inTb.settings.allowMemberPost !== false,
            updatedAt: inSetTs,
            updatedBy: String(inTb.settings.updatedBy || '')
          };
          changed = true;
        }
      }
    }

    return changed;
  }

  function sortGuestbookEntries(entriesMap) {
    return Object.values(entriesMap || {}).sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      const aTs = Date.parse(a.createdAt || '') || Number(a.updatedAt) || 0;
      const bTs = Date.parse(b.createdAt || '') || Number(b.updatedAt) || 0;
      return bTs - aTs;
    });
  }

  function getGuestbookView(community, scope, targetId, viewerId) {
    const norm = normalizeScope(scope, targetId);
    if (!norm || norm.kind === 'town') return null;
    const bucket = ensureGuestbookBucket(community, norm.scopeKey);
    return {
      scope: norm.kind,
      scopeKey: norm.scopeKey,
      ownerId: norm.kind === 'house' ? norm.targetId : undefined,
      facilityId: norm.kind === 'facility' ? norm.targetId : undefined,
      facilityLabel: norm.meta ? norm.meta.label : undefined,
      canManage: canManageScope(norm.kind, norm.targetId, viewerId),
      settings: { ...bucket.settings },
      entries: sortGuestbookEntries(bucket.entries).slice(0, 60)
    };
  }

  function addGuestbookEntry(community, scope, targetId, author, payload, nowTs) {
    const norm = normalizeScope(scope, targetId);
    if (!norm || norm.kind === 'town' || !author || !author.id) return { error: '유효하지 않은 방명록 대상입니다.' };

    const bucket = ensureGuestbookBucket(community, norm.scopeKey);
    const actorId = sanitizeId(author.id);
    const isManager = canManageScope(norm.kind, norm.targetId, actorId);
    if (!bucket.settings.allowVisitorWrite && !isManager) {
      return { error: '현재 관리자가 방문자 방명록 작성을 제한한 상태입니다.' };
    }

    const title = normalizeSingleLine(payload && payload.title, 50);
    const content = normalizeTextBlock(payload && (payload.content !== undefined ? payload.content : payload.message), 600);
    if (!content) return { error: '메모 내용을 입력해 주세요.' };

    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const entry = {
      id: makeId('gb', ts),
      title,
      content,
      authorId: actorId,
      authorName: String(author.nickname || actorId),
      createdAt: new Date(ts).toISOString(),
      updatedAt: ts,
      pinned: Boolean(isManager && payload && payload.pinned),
      pinnedAt: (isManager && payload && payload.pinned) ? ts : 0
    };
    bucket.entries[entry.id] = entry;
    return { entry, scopeKey: norm.scopeKey, norm };
  }

  function manageGuestbook(community, scope, targetId, actorId, action, payload, nowTs) {
    const norm = normalizeScope(scope, targetId);
    if (!norm || norm.kind === 'town') return { error: '유효하지 않은 방명록입니다.' };
    if (!canManageScope(norm.kind, norm.targetId, actorId)) {
      const roleHint = norm.kind === 'house' ? '해당 집 주인' : '관리자(kss_admin)';
      return { error: `${roleHint}만 방명록을 관리할 수 있습니다.` };
    }

    const bucket = ensureGuestbookBucket(community, norm.scopeKey);
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const entryId = String((payload && payload.entryId) || '');

    if (action === 'delete') {
      if (!entryId || !bucket.entries[entryId]) return { error: '삭제할 메모를 찾을 수 없습니다.' };
      delete bucket.entries[entryId];
      bucket.tombstones[entryId] = ts;
      return { changed: true, tombstoneId: entryId, deletedAt: ts, norm };
    }

    if (action === 'toggle_pin') {
      const cur = bucket.entries[entryId];
      if (!cur) return { error: '메모를 찾을 수 없습니다.' };
      cur.pinned = !cur.pinned;
      cur.pinnedAt = cur.pinned ? ts : 0;
      cur.updatedAt = ts;
      return { changed: true, entry: { ...cur }, norm };
    }

    if (action === 'edit') {
      const cur = bucket.entries[entryId];
      if (!cur) return { error: '수정할 메모를 찾을 수 없습니다.' };
      const title = normalizeSingleLine(payload && payload.title, 50);
      const content = normalizeTextBlock(payload && payload.content, 600);
      if (!content) return { error: '메모 내용을 입력해 주세요.' };
      cur.title = title;
      cur.content = content;
      cur.updatedAt = ts;
      return { changed: true, entry: { ...cur }, norm };
    }

    if (action === 'update_settings') {
      bucket.settings = {
        notice: normalizeTextBlock(payload && payload.notice, 140),
        allowVisitorWrite: payload && typeof payload.allowVisitorWrite === 'boolean'
          ? payload.allowVisitorWrite
          : bucket.settings.allowVisitorWrite,
        updatedAt: ts,
        updatedBy: sanitizeId(actorId)
      };
      return { changed: true, settings: { ...bucket.settings }, norm };
    }

    if (action === 'clear_all') {
      const keys = Object.keys(bucket.entries);
      if (keys.length === 0) return { changed: false, norm };
      keys.forEach((eid) => {
        delete bucket.entries[eid];
        bucket.tombstones[eid] = ts;
      });
      return { changed: true, clearedIds: keys, deletedAt: ts, norm };
    }

    return { error: '지원하지 않는 관리 작업입니다.' };
  }

  function serializePostSummary(p) {
    const commentsList = Object.values(p.comments || {}).sort((a, b) => {
      return (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0);
    });
    return {
      id: p.id,
      title: p.title,
      content: p.content,
      authorId: p.authorId,
      authorName: p.authorName,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      pinned: Boolean(p.pinned),
      pinnedAt: p.pinnedAt || 0,
      comments: commentsList,
      commentCount: commentsList.length
    };
  }

  function getTownBoardView(community, viewerId) {
    const tb = ensureTownBoard(community);
    const posts = Object.values(tb.posts)
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        if (a.pinned && b.pinned && (b.pinnedAt || 0) !== (a.pinnedAt || 0)) {
          return (b.pinnedAt || 0) - (a.pinnedAt || 0);
        }
        const aTs = Date.parse(a.createdAt || '') || Number(a.updatedAt) || 0;
        const bTs = Date.parse(b.createdAt || '') || Number(b.updatedAt) || 0;
        return bTs - aTs;
      })
      .slice(0, 80)
      .map(serializePostSummary);

    return {
      canManage: canManageScope('town', 'town', viewerId),
      settings: { ...tb.settings },
      posts
    };
  }

  function addTownBoardPost(community, author, payload, nowTs) {
    if (!author || !author.id) return { error: '로그인이 필요합니다.' };
    const tb = ensureTownBoard(community);
    const actorId = sanitizeId(author.id);
    const isManager = isAdminUserId(actorId);
    if (!tb.settings.allowMemberPost && !isManager) {
      return { error: '현재 관리자가 일반 게시글 작성을 제한했습니다.' };
    }

    const title = normalizeSingleLine(payload && payload.title, 80);
    const content = normalizeTextBlock(payload && payload.content, 1500);
    if (!title) return { error: '게시글 제목을 입력해 주세요.' };
    if (!content) return { error: '게시글 내용을 입력해 주세요.' };

    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const pinned = Boolean(isManager && payload && payload.pinned);
    const post = {
      id: makeId('post', ts),
      title,
      content,
      authorId: actorId,
      authorName: String(author.nickname || actorId),
      createdAt: new Date(ts).toISOString(),
      updatedAt: ts,
      pinned,
      pinnedAt: pinned ? ts : 0,
      comments: {}
    };
    tb.posts[post.id] = post;
    return { post };
  }

  function addTownBoardComment(community, author, postId, contentRaw, nowTs) {
    if (!author || !author.id) return { error: '로그인이 필요합니다.' };
    const tb = ensureTownBoard(community);
    const post = tb.posts[String(postId || '')];
    if (!post) return { error: '게시글을 찾을 수 없습니다.' };
    const content = normalizeTextBlock(contentRaw, 300);
    if (!content) return { error: '댓글 내용을 입력해 주세요.' };

    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const cmt = {
      id: makeId('cmt', ts),
      authorId: sanitizeId(author.id),
      authorName: String(author.nickname || author.id),
      content,
      createdAt: new Date(ts).toISOString()
    };
    if (!post.comments || typeof post.comments !== 'object') post.comments = {};
    post.comments[cmt.id] = cmt;
    return { comment: cmt, postId: post.id };
  }

  function manageTownBoard(community, actorId, action, payload, nowTs) {
    if (!canManageScope('town', 'town', actorId)) {
      return { error: '관리자(kss_admin)만 마을 게시판을 관리할 수 있습니다.' };
    }
    const tb = ensureTownBoard(community);
    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const postId = String((payload && payload.postId) || '');

    if (action === 'delete_post') {
      if (!tb.posts[postId]) return { error: '삭제할 게시글을 찾을 수 없습니다.' };
      delete tb.posts[postId];
      tb.tombstones[postId] = ts;
      return { changed: true, postId, deletedAt: ts };
    }

    if (action === 'toggle_pin') {
      const post = tb.posts[postId];
      if (!post) return { error: '게시글을 찾을 수 없습니다.' };
      post.pinned = !post.pinned;
      post.pinnedAt = post.pinned ? ts : 0;
      post.updatedAt = ts;
      return { changed: true, post };
    }

    if (action === 'edit_post') {
      const post = tb.posts[postId];
      if (!post) return { error: '수정할 게시글을 찾을 수 없습니다.' };
      const title = normalizeSingleLine(payload && payload.title, 80);
      const content = normalizeTextBlock(payload && payload.content, 1500);
      if (!title || !content) return { error: '제목과 내용을 모두 입력해 주세요.' };
      post.title = title;
      post.content = content;
      if (typeof (payload && payload.pinned) === 'boolean') {
        post.pinned = payload.pinned;
        post.pinnedAt = post.pinned ? ts : 0;
      }
      post.updatedAt = ts;
      return { changed: true, post };
    }

    if (action === 'delete_comment') {
      const commentId = String((payload && payload.commentId) || '');
      const post = tb.posts[postId];
      if (!post || !post.comments || !post.comments[commentId]) {
        return { error: '삭제할 댓글을 찾을 수 없습니다.' };
      }
      delete post.comments[commentId];
      tb.tombstones[commentId] = ts;
      return { changed: true, postId, commentId, deletedAt: ts };
    }

    if (action === 'update_settings') {
      tb.settings = {
        notice: normalizeTextBlock(payload && payload.notice, 160),
        allowMemberPost: payload && typeof payload.allowMemberPost === 'boolean'
          ? payload.allowMemberPost
          : tb.settings.allowMemberPost,
        updatedAt: ts,
        updatedBy: sanitizeId(actorId)
      };
      return { changed: true, settings: { ...tb.settings } };
    }

    if (action === 'clear_posts') {
      const ids = Object.keys(tb.posts);
      if (ids.length === 0) return { changed: false };
      ids.forEach((pid) => {
        delete tb.posts[pid];
        tb.tombstones[pid] = ts;
      });
      return { changed: true, clearedIds: ids, deletedAt: ts };
    }

    return { error: '지원하지 않는 게시판 관리 작업입니다.' };
  }

  return {
    ADMIN_ID,
    FACILITY_META,
    isAdminUserId,
    normalizeScope,
    canManageScope,
    createEmptyCommunity,
    cloneCommunity,
    migrateLegacyDbIntoCommunity,
    mergeCommunity,
    getGuestbookView,
    addGuestbookEntry,
    manageGuestbook,
    getTownBoardView,
    addTownBoardPost,
    addTownBoardComment,
    manageTownBoard
  };
});
