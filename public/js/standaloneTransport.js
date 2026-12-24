'use strict';

/**
 * GitHub Pages 등 정적 호스팅 환경(Node.js 백엔드 미연결 시)용 하이브리드 실시간 어댑터
 * 1) localStorage: 계정/집/방명록 로컬 저장
 * 2) BroadcastChannel: 같은 브라우저 내 다중 탭 즉시 동기화
 * 3) MQTT over WSS (443 포트 우선): 서로 다른 휴대폰/브라우저/시크릿 창 간 실시간 인터넷 동기화 (무료)
 */
window.MasilStandalone = (function () {
  const {
    TOWN_CONFIG,
    HOUSE_INTERIOR,
    PUBLIC_INTERIORS,
    ROOF_PALETTE,
    WALLPAPER_MAP,
    getLotByIndex
  } = window.MasilWorld;

  const musicStats = window.MasilMusicStats;
  const communityStore = window.MasilCommunityStore;
  const adminHubStore = window.MasilAdminHub;
  const ADMIN_ID = (musicStats && musicStats.ADMIN_ID) || 'kss_admin';

  const DB_KEY = 'masil_standalone_db_v2';
  const SESSIONS_KEY = 'masil_standalone_sessions_v2';
  const LEDGER_PREFIX = 'masil_music_ledger_v1_';
  const COMMUNITY_PREFIX = 'masil_community_v1_';
  const ADMIN_HUB_KEY = 'masil_admin_hub_v1';
  const GLOBAL_HUB_EVENT_TOPIC = 'masil/v2/_global/hub_events';
  const GLOBAL_ROOM_PREFIX = 'masil/v2/_global/rooms/';
  const GLOBAL_OPINION_PREFIX = 'masil/v2/_global/opinions/';
  const BROKER_URLS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];

  function ensureAdminAccount(db) {
    if (!db || !db.users) return false;
    let changed = false;
    const existing = db.users[ADMIN_ID];
    const adminHash = simpleHash('kim3044');
    if (!existing) {
      const usedLots = new Set(Object.values(db.users).map((u) => u.house && u.house.lotIndex));
      let lotIndex = hashLotIndex(ADMIN_ID);
      let guard = 0;
      while (usedLots.has(lotIndex) && guard < 24) {
        lotIndex = (lotIndex + 1) % 24;
        guard += 1;
      }
      const lot = getLotByIndex(lotIndex);
      db.users[ADMIN_ID] = {
        id: ADMIN_ID,
        nickname: '마실 관리자',
        role: 'admin',
        pwHash: adminHash,
        avatar: {
          skin: '#f6d1b8',
          hair: '#212529',
          shirt: '#4a90d9',
          pants: '#3a4a63',
          accessory: 'cap'
        },
        house: {
          lotIndex,
          address: lot.address,
          title: '관리자의 집',
          roofColor: ROOF_PALETTE[lotIndex % ROOF_PALETTE.length],
          wallpaperId: 'cream',
          isOpen: true,
          welcomeMessage: '마실 관리자 공간입니다.'
        }
      };
      if (!Array.isArray(db.houseGuestbooks[ADMIN_ID])) {
        db.houseGuestbooks[ADMIN_ID] = [];
      }
      changed = true;
    } else {
      if (existing.role !== 'admin') {
        existing.role = 'admin';
        changed = true;
      }
      if (existing.pwHash !== adminHash) {
        existing.pwHash = adminHash;
        changed = true;
      }
    }
    return changed;
  }

  function loadDb() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const loaded = {
          users: parsed.users || {},
          townGuestbook: Array.isArray(parsed.townGuestbook) ? parsed.townGuestbook : [],
          houseGuestbooks: parsed.houseGuestbooks || {}
        };
        if (ensureAdminAccount(loaded)) saveDb(loaded);
        return loaded;
      }
    } catch (_) { /* ignore */ }
    const init = {
      users: {},
      townGuestbook: [
        {
          id: 'welcome-1',
          authorId: 'system',
          authorName: '마실 이장',
          message: '단독 주택가 "마실"에 오신 것을 환영합니다! 집 밖으로 나가 이웃과 만나 대화해보세요.',
          createdAt: new Date().toISOString()
        }
      ],
      houseGuestbooks: {}
    };
    ensureAdminAccount(init);
    saveDb(init);
    return init;
  }

  function loadMusicLedger(channelName) {
    try {
      const raw = localStorage.getItem(`${LEDGER_PREFIX}${channelName}`);
      if (raw) {
        return musicStats.cloneLedger(JSON.parse(raw));
      }
    } catch (_) { /* ignore */ }
    return musicStats.createEmptyLedger();
  }

  function saveMusicLedger(channelName, ledger) {
    try {
      localStorage.setItem(`${LEDGER_PREFIX}${channelName}`, JSON.stringify(ledger));
    } catch (_) { /* ignore */ }
  }

  function loadCommunityLedger(channelName) {
    try {
      const raw = localStorage.getItem(`${COMMUNITY_PREFIX}${channelName}`);
      if (raw && communityStore) {
        const comm = communityStore.cloneCommunity(JSON.parse(raw));
        const db = loadDb();
        if (communityStore.migrateLegacyDbIntoCommunity(comm, db)) {
          saveCommunityLedger(channelName, comm);
        }
        return comm;
      }
    } catch (_) { /* ignore */ }
    const fresh = communityStore ? communityStore.createEmptyCommunity() : { guestbooks: {}, townBoard: { posts: {}, tombstones: {} } };
    if (communityStore) {
      communityStore.migrateLegacyDbIntoCommunity(fresh, loadDb());
      saveCommunityLedger(channelName, fresh);
    }
    return fresh;
  }

  function saveCommunityLedger(channelName, community) {
    try {
      localStorage.setItem(`${COMMUNITY_PREFIX}${channelName}`, JSON.stringify(community));
    } catch (_) { /* ignore */ }
  }

  function loadAdminHub() {
    if (!adminHubStore) return { rooms: {}, opinions: {}, opinionTombstones: {} };
    try {
      const raw = localStorage.getItem(ADMIN_HUB_KEY);
      if (raw) return adminHubStore.cloneHub(JSON.parse(raw));
    } catch (_) { /* ignore */ }
    return adminHubStore.createEmptyHub();
  }

  function saveAdminHub(hub) {
    try {
      localStorage.setItem(ADMIN_HUB_KEY, JSON.stringify(hub));
    } catch (_) { /* ignore */ }
  }

  function saveDb(db) {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  }

  function loadSessions() {
    try {
      return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}');
    } catch (_) {
      return {};
    }
  }

  function saveSessions(map) {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(map));
  }

  function sanitizeId(raw) {
    return String(raw || '').trim().toLowerCase();
  }

  function sanitizeChannel(raw) {
    const val = (raw && typeof raw === 'object') ? raw.channel : raw;
    const clean = String(val || 'masil-main').trim().toLowerCase().replace(/[^a-z0-9가-힣_-]/g, '').slice(0, 20);
    return clean || 'masil-main';
  }

  function hashLotIndex(userId) {
    let h = 0;
    for (let i = 0; i < userId.length; i += 1) {
      h = (h * 31 + userId.charCodeAt(i)) >>> 0;
    }
    return h % 12;
  }

  function toPublicUser(u) {
    return {
      id: u.id,
      nickname: u.nickname,
      role: (u.id === ADMIN_ID || u.role === 'admin') ? 'admin' : 'user',
      avatar: { ...u.avatar },
      house: {
        ...u.house,
        lot: getLotByIndex(u.house.lotIndex)
      }
    };
  }

  function simpleHash(pw) {
    let h = 2166136261;
    const s = String(pw || '');
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function register({ id, password, nickname, avatar }) {
    const cleanId = sanitizeId(id);
    if (!/^[a-z0-9_]{3,16}$/.test(cleanId)) {
      return { error: '아이디는 영문 소문자, 숫자, 밑줄(_) 조합 3~16자여야 합니다.' };
    }
    if (!password || String(password).length < 4 || String(password).length > 32) {
      return { error: '비밀번호는 4~32자여야 합니다.' };
    }
    const db = loadDb();
    if (db.users[cleanId]) {
      return { error: '이미 사용 중인 아이디입니다.' };
    }

    const cleanNick = String(nickname || cleanId).trim().slice(0, 12) || cleanId;
    const usedLots = new Set(Object.values(db.users).map((u) => u.house.lotIndex));
    let lotIndex = hashLotIndex(cleanId);
    let guard = 0;
    while (usedLots.has(lotIndex) && guard < 24) {
      lotIndex = (lotIndex + 1) % 24;
      guard += 1;
    }
    const lot = getLotByIndex(lotIndex);

    const user = {
      id: cleanId,
      nickname: cleanNick,
      pwHash: simpleHash(password),
      avatar: {
        skin: (avatar && avatar.skin) || '#f6d1b8',
        hair: (avatar && avatar.hair) || '#3b2f2f',
        shirt: (avatar && avatar.shirt) || '#4a90d9',
        pants: (avatar && avatar.pants) || '#3a4a63',
        accessory: (avatar && avatar.accessory) || 'none'
      },
      house: {
        lotIndex,
        address: lot.address,
        title: `${cleanNick}의 집`,
        roofColor: ROOF_PALETTE[lotIndex % ROOF_PALETTE.length],
        wallpaperId: 'cream',
        isOpen: true,
        welcomeMessage: '편하게 놀러 오세요!'
      }
    };

    db.users[cleanId] = user;
    db.houseGuestbooks[cleanId] = [
      {
        id: `init-${Date.now()}`,
        authorId: cleanId,
        authorName: cleanNick,
        message: '새 집으로 이사 왔어요! 반갑습니다.',
        createdAt: new Date().toISOString()
      }
    ];
    saveDb(db);

    const token = `st_${cleanId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const sessions = loadSessions();
    sessions[token] = cleanId;
    saveSessions(sessions);

    return { token, user: toPublicUser(user) };
  }

  function login({ id, password }) {
    const cleanId = sanitizeId(id);
    const db = loadDb();
    const user = db.users[cleanId];
    if (!user || user.pwHash !== simpleHash(password)) {
      return { error: '아이디 또는 비밀번호가 일치하지 않습니다.' };
    }
    const token = `st_${cleanId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const sessions = loadSessions();
    sessions[token] = cleanId;
    saveSessions(sessions);
    return { token, user: toPublicUser(user) };
  }

  function me(token) {
    const sessions = loadSessions();
    const userId = sessions[token];
    if (!userId) return null;
    const db = loadDb();
    const user = db.users[userId];
    return user ? toPublicUser(user) : null;
  }

  function resolveRps(a, b) {
    if (a === b) return 'draw';
    if (
      (a === 'rock' && b === 'scissors') ||
      (a === 'scissors' && b === 'paper') ||
      (a === 'paper' && b === 'rock')
    ) return 'p1';
    return 'p2';
  }

  function createSocket(token, channelCode) {
    const selfUser = me(token);
    const listeners = new Map();
    const peers = new Map(); // userId -> { ...playerState, house, lastSeen }
    const peerHouses = new Map(); // ownerId -> house summary
    const housePasses = new Set();
    const rpsPending = new Map();
    const seenMsgs = new Set();

    const channelName = sanitizeChannel(channelCode);
    const tabId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const mqttTopic = `masil/v2/${channelName}/events`;

    const bc = typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(`masil_bc_${channelName}`)
      : null;
    const globalBc = typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel('masil_global_admin_hub_v1')
      : null;

    let seq = 0;
    let mqttClient = null;
    let closed = false;
    const townMusic = { rev: 0, current: null, queue: [] };
    const musicLedger = loadMusicLedger(channelName);
    const communityLedger = loadCommunityLedger(channelName);
    const adminHub = loadAdminHub();
    const isAdminSelf = Boolean(selfUser && (selfUser.role === 'admin' || selfUser.id === ADMIN_ID));
    let lastCommunitySyncSentAt = 0;
    let lastGlobalSyncReqAt = 0;
    let lastGlobalRoomPublishAt = 0;

    function emitAdminHubState(opts) {
      if (!adminHubStore) return;
      const view = adminHubStore.getDashboardView(adminHub, selfState.id, channelName);
      fire('admin:hub_state', {
        ...view,
        openModal: Boolean(opts && opts.openModal),
        initialTab: opts && opts.initialTab,
        isPush: !Boolean(opts && opts.openModal)
      });
    }

    function postGlobal(type, data) {
      seq += 1;
      const envelope = {
        msgId: `g:${tabId}:${seq}`,
        fromTab: tabId,
        fromId: selfState.id,
        channel: channelName,
        type,
        data
      };
      if (globalBc) {
        try { globalBc.postMessage(envelope); } catch (_) { /* ignore */ }
      }
      if (mqttClient) {
        mqttClient.publish(GLOBAL_HUB_EVENT_TOPIC, JSON.stringify(envelope));
      }
    }

    function publishRoomPresenceToHub(isLeaving) {
      if (!adminHubStore || !selfUser) return;
      const now = Date.now();
      const activeUsers = [];
      if (!isLeaving) {
        activeUsers.push({
          id: selfState.id,
          nickname: selfState.nickname,
          roomId: selfState.roomId || 'town',
          lastSeenAt: now
        });
      }
      for (const p of peers.values()) {
        if (p && p.id && p.id !== selfState.id) {
          activeUsers.push({
            id: p.id,
            nickname: p.nickname,
            roomId: p.roomId || 'town',
            lastSeenAt: p.lastSeen || now
          });
        }
      }
      let roomRec = null;
      if (isLeaving) {
        roomRec = adminHubStore.removeRoomUser(adminHub, channelName, selfState.id, now);
      } else {
        roomRec = adminHubStore.recordRoomPresence(adminHub, {
          channel: channelName,
          activeUsers,
          houses: getMergedHouses()
        }, now);
      }
      if (!roomRec) return;
      saveAdminHub(adminHub);
      if (mqttClient) {
        mqttClient.publish(`${GLOBAL_ROOM_PREFIX}${channelName}`, JSON.stringify(roomRec), { retain: true });
      }
      postGlobal('room_presence', { room: roomRec });
      if (isAdminSelf) emitAdminHubState({ openModal: false });
    }

    function handleGlobalIncoming(topic, payload) {
      if (!adminHubStore || !payload || typeof payload !== 'object') return;
      let changed = false;

      if (topic && topic.startsWith(GLOBAL_ROOM_PREFIX)) {
        if (adminHubStore.mergeRoomRecord(adminHub, payload)) changed = true;
      } else if (topic && topic.startsWith(GLOBAL_OPINION_PREFIX)) {
        if (payload.deleted && payload.id && adminHubStore.isAdminUserId(payload.deletedBy)) {
          if (adminHubStore.mergeOpinionRecord(adminHub, { id: payload.id }, payload.deletedAt)) changed = true;
        } else if (payload.id) {
          if (adminHubStore.mergeOpinionRecord(adminHub, payload)) changed = true;
        }
      } else {
        // GLOBAL_HUB_EVENT_TOPIC or globalBc envelope
        if (payload.fromTab && payload.fromTab === tabId) return;
        if (payload.msgId) {
          if (seenMsgs.has(payload.msgId)) return;
          seenMsgs.add(payload.msgId);
        }
        const evType = payload.type;
        const data = payload.data || {};
        if (evType === 'room_presence' && data.room) {
          if (adminHubStore.mergeRoomRecord(adminHub, data.room)) changed = true;
        } else if (evType === 'opinion_upsert' && data.opinion) {
          const prev = adminHub.opinions && adminHub.opinions[data.opinion.id];
          const hadReply = Boolean(prev && prev.reply);
          // 답변/수정이 관리자 권한이 아닌 출처로 위조된 경우 차단
          if (data.opinion.reply && !adminHubStore.isAdminUserId(payload.fromId)) {
            const sanitizedOp = { ...data.opinion, reply: prev ? prev.reply : null };
            if (adminHubStore.mergeOpinionRecord(adminHub, sanitizedOp)) changed = true;
          } else if (adminHubStore.mergeOpinionRecord(adminHub, data.opinion)) {
            changed = true;
            if (!prev && isAdminSelf && data.opinion.authorId !== selfState.id) {
              fire('notice', {
                message: `💌 [${data.opinion.channel}] 방에서 ${data.opinion.authorName}님이 관리자 의견을 남겼습니다.`
              });
            } else if (!hadReply && data.opinion.reply && data.opinion.authorId === selfState.id) {
              fire('notice', {
                message: '👑 관리자가 남기신 의견에 답변을 등록했습니다! 관리자 방에서 확인해 보세요.'
              });
            }
          }
        } else if (evType === 'opinion_delete' && data.id) {
          if (adminHubStore.isAdminUserId(payload.fromId)) {
            if (adminHubStore.mergeOpinionRecord(adminHub, { id: data.id }, data.deletedAt || Date.now())) {
              changed = true;
            }
          }
        } else if (evType === 'hub_sync_req') {
          if (Date.now() - lastGlobalSyncReqAt > 1500) {
            lastGlobalSyncReqAt = Date.now();
            postGlobal('hub_sync', { hub: adminHubStore.cloneHub(adminHub) });
          }
        } else if (evType === 'hub_sync' && data.hub) {
          if (adminHubStore.mergeHub(adminHub, data.hub)) changed = true;
        }
      }

      if (changed) {
        saveAdminHub(adminHub);
        emitAdminHubState({ openModal: false });
      }
    }

    function emitTownBoardPush() {
      if (!communityStore) return;
      fire('board:list', { ...communityStore.getTownBoardView(communityLedger, selfState.id), isPush: true });
    }

    function emitGuestbookPush(scope, targetId) {
      if (!communityStore) return;
      const view = communityStore.getGuestbookView(communityLedger, scope, targetId, selfState.id);
      if (view) fire('guestbook:list', { ...view, isPush: true });
    }

    function broadcastCommunityPatch(patch, meta) {
      post('community_patch', { patch, ...(meta || {}) });
    }
    const endedPlayIds = new Set();
    const endedPlayIdList = [];
    const cancelledQueueIds = new Set();
    const cancelledQueueIdList = [];
    let lastMusicSyncSentAt = 0;

    function emitMusicLedger() {
      fire('music:ledger', musicStats.cloneLedger(musicLedger));
    }

    function pruneDeletedFromTownMusic() {
      const deleted = musicLedger.deletedSongs || {};
      const beforeLen = townMusic.queue.length;
      townMusic.queue = townMusic.queue.filter((q) => !q || !q.song || !deleted[q.song.id]);
      let queueChanged = townMusic.queue.length !== beforeLen;
      if (townMusic.current && townMusic.current.song && deleted[townMusic.current.song.id]) {
        const endedId = townMusic.current.playId;
        const nextQueued = townMusic.queue[0];
        const nextId = (nextQueued && nextQueued.queueId)
          ? `play-${nextQueued.queueId}`
          : `play-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        advanceLocalMusic(endedId, nextId, Date.now());
        queueChanged = false;
      }
      if (queueChanged) {
        townMusic.rev += 1;
        emitMusicState();
      }
    }

    function recordEndedPlayId(playId) {
      if (!playId || endedPlayIds.has(playId)) return false;
      endedPlayIds.add(playId);
      endedPlayIdList.push(playId);
      while (endedPlayIdList.length > 80) {
        const old = endedPlayIdList.shift();
        endedPlayIds.delete(old);
      }
      return true;
    }

    function recordCancelledQueueId(queueId) {
      if (!queueId || cancelledQueueIds.has(queueId)) return false;
      cancelledQueueIds.add(queueId);
      cancelledQueueIdList.push(queueId);
      while (cancelledQueueIdList.length > 40) {
        const old = cancelledQueueIdList.shift();
        cancelledQueueIds.delete(old);
      }
      return true;
    }

    function sanitizeSong(raw) {
      if (!raw || typeof raw !== 'object') return null;
      const url = String(raw.url || '').trim();
      if (!/^https?:\/\//i.test(url)) return null;
      const title = String(raw.title || '제목 없음').trim().slice(0, 60) || '제목 없음';
      const id = String(raw.id || url).trim().slice(0, 120);
      return { id, title, url };
    }

    function sanitizeDurationSec(rawSec) {
      const sec = Number(rawSec);
      return Number.isFinite(sec) ? Math.max(5, Math.min(900, Math.round(sec))) : 240;
    }

    function cloneTrackWithElapsed(track) {
      if (!track || !track.song) return null;
      const now = Date.now();
      return {
        ...track,
        song: { ...track.song },
        elapsedMs: Math.max(0, now - (Number(track.startedAt) || now))
      };
    }

    function serializeTownMusicSync(includeEndedWhenIdle) {
      const hasActive = Boolean(townMusic.current || townMusic.queue.length > 0);
      const recentEnded = endedPlayIdList.slice(-20);
      const recentCancelled = cancelledQueueIdList.slice(-20);
      if (!hasActive && !includeEndedWhenIdle && recentEnded.length === 0 && recentCancelled.length === 0) {
        return null;
      }
      return {
        rev: townMusic.rev,
        current: cloneTrackWithElapsed(townMusic.current),
        queue: townMusic.queue.slice(),
        endedPlayIds: recentEnded,
        cancelledQueueIds: recentCancelled
      };
    }

    function broadcastTownMusicSync(force) {
      const now = Date.now();
      if (!force && now - lastMusicSyncSentAt < 1200) return;
      const payload = serializeTownMusicSync(true);
      if (!payload) return;
      lastMusicSyncSentAt = now;
      post('music_sync', { townMusic: payload });
    }

    function emitMusicState() {
      fire('music:state', {
        rev: townMusic.rev,
        current: cloneTrackWithElapsed(townMusic.current),
        queue: townMusic.queue.slice()
      });
    }

    function sortMusicQueue() {
      townMusic.queue.sort((a, b) => {
        if (a.queuedAt !== b.queuedAt) return a.queuedAt - b.queuedAt;
        return String(a.requestedById).localeCompare(String(b.requestedById));
      });
    }

    function normalizeIncomingTrack(rawTrack) {
      if (!rawTrack || typeof rawTrack !== 'object' || !rawTrack.playId) return null;
      if (endedPlayIds.has(rawTrack.playId)) return null;
      const cleanSong = sanitizeSong(rawTrack.song);
      if (!cleanSong) return null;
      const durationSec = sanitizeDurationSec(rawTrack.durationSec);
      const now = Date.now();
      const rawElapsed = Number.isFinite(Number(rawTrack.elapsedMs))
        ? Math.max(0, Number(rawTrack.elapsedMs))
        : Math.max(0, now - (Number(rawTrack.startedAt) || now));
      const maxDurMs = Math.max(8000, Math.min(900000, durationSec * 1000 + 4000));
      if (rawElapsed > maxDurMs) return null;
      return {
        playId: String(rawTrack.playId),
        queueId: rawTrack.queueId ? String(rawTrack.queueId) : undefined,
        song: cleanSong,
        requestedById: String(rawTrack.requestedById || ''),
        requestedByName: String(rawTrack.requestedByName || '주민'),
        startedAt: now - rawElapsed,
        durationSec,
        elapsedMs: rawElapsed
      };
    }

    function reconcileTownMusic(incoming, options) {
      if (!incoming || typeof incoming !== 'object') return false;
      const opts = options || {};
      let stateChanged = false;
      let sawStalePlayFromPeer = false;

      if (Array.isArray(incoming.endedPlayIds)) {
        incoming.endedPlayIds.forEach((id) => {
          if (typeof id === 'string' && id) recordEndedPlayId(id);
        });
      }
      if (Array.isArray(incoming.cancelledQueueIds)) {
        incoming.cancelledQueueIds.forEach((id) => {
          if (typeof id === 'string' && id) recordCancelledQueueId(id);
        });
      }

      if (townMusic.current && endedPlayIds.has(townMusic.current.playId)) {
        townMusic.current = null;
        stateChanged = true;
      }

      if (incoming.current && incoming.current.playId && endedPlayIds.has(incoming.current.playId)) {
        sawStalePlayFromPeer = true;
      }

      const incomingCur = normalizeIncomingTrack(incoming.current);
      if (incomingCur) {
        if (!townMusic.current) {
          townMusic.current = incomingCur;
          stateChanged = true;
        } else if (townMusic.current.playId === incomingCur.playId) {
          if (incomingCur.durationSec && townMusic.current.durationSec !== incomingCur.durationSec) {
            townMusic.current.durationSec = incomingCur.durationSec;
          }
        } else {
          // 두 아바타 간 동네 음악 분열(split-brain) 시 더 먼저 시작된 곡을 단일 정본으로 채택
          const now = Date.now();
          const localElapsed = Math.max(0, now - (Number(townMusic.current.startedAt) || now));
          const diff = incomingCur.elapsedMs - localElapsed;
          const incomingWins = Math.abs(diff) > 2000
            ? diff > 0
            : (
                incomingCur.startedAt < townMusic.current.startedAt ||
                (incomingCur.startedAt === townMusic.current.startedAt &&
                  (String(incomingCur.requestedById).localeCompare(String(townMusic.current.requestedById)) < 0 ||
                    (incomingCur.requestedById === townMusic.current.requestedById &&
                      String(incomingCur.playId).localeCompare(String(townMusic.current.playId)) < 0)))
              );

          if (incomingWins) {
            const loser = townMusic.current;
            const isRecentConflict = Math.abs(diff) < 5000;
            if (!isRecentConflict) {
              recordEndedPlayId(loser.playId);
            } else if (
              loser.requestedById &&
              loser.requestedById !== incomingCur.requestedById &&
              !townMusic.queue.some((q) => q.requestedById === loser.requestedById)
            ) {
              const qid = loser.queueId || `q-${loser.startedAt}-${loser.requestedById}`;
              if (!cancelledQueueIds.has(qid)) {
                townMusic.queue.unshift({
                  queueId: qid,
                  song: loser.song,
                  requestedById: loser.requestedById,
                  requestedByName: loser.requestedByName,
                  durationSec: loser.durationSec || 240,
                  queuedAt: loser.startedAt
                });
              }
            }
            townMusic.current = incomingCur;
            stateChanged = true;
            if (opts.notifyIfReplaced || !isRecentConflict) {
              fire('notice', {
                message: `🎵 현재 재생 중인 동네 음악 [${incomingCur.song.title}]으로 동기화되었습니다.`
              });
            }
          } else if (opts.replyOnStale && townMusic.current.requestedById === selfState.id) {
            broadcastTownMusicSync(false);
          }
        }
      } else if (sawStalePlayFromPeer && opts.replyOnStale && !townMusic.current) {
        broadcastTownMusicSync(false);
      }

      // 큐 동기화 (종료·취소되었거나 현재 재생 중인 곡 중복 제거)
      const beforeQueueStr = JSON.stringify(townMusic.queue);
      if (cancelledQueueIds.size > 0 || (townMusic.current && townMusic.current.queueId)) {
        const curQid = townMusic.current && townMusic.current.queueId;
        const curRequester = townMusic.current && townMusic.current.requestedById;
        townMusic.queue = townMusic.queue.filter(
          (q) => q && !cancelledQueueIds.has(q.queueId) && q.queueId !== curQid && q.requestedById !== curRequester
        );
      }
      if (Array.isArray(incoming.queue)) {
        incoming.queue.forEach((rawQ) => {
          if (!rawQ || !rawQ.queueId || cancelledQueueIds.has(rawQ.queueId)) return;
          if (townMusic.current && (townMusic.current.queueId === rawQ.queueId || townMusic.current.requestedById === rawQ.requestedById)) return;
          const cleanSong = sanitizeSong(rawQ.song);
          if (!cleanSong || !rawQ.requestedById) return;
          if (!townMusic.queue.some((q) => q.requestedById === rawQ.requestedById)) {
            townMusic.queue.push({
              queueId: String(rawQ.queueId),
              song: cleanSong,
              requestedById: String(rawQ.requestedById),
              requestedByName: String(rawQ.requestedByName || '주민'),
              durationSec: sanitizeDurationSec(rawQ.durationSec),
              queuedAt: Number(rawQ.queuedAt) || Date.now()
            });
          }
        });
        sortMusicQueue();
      }
      if (JSON.stringify(townMusic.queue) !== beforeQueueStr) {
        stateChanged = true;
      }

      if (stateChanged) {
        townMusic.rev += 1;
        emitMusicState();
      }
      return stateChanged;
    }

    function advanceLocalMusic(endedPlayId, nextPlayId, nextStartedAt) {
      if (!townMusic.current || townMusic.current.playId !== endedPlayId) return false;
      if (endedPlayIds.has(endedPlayId)) return false;
      recordEndedPlayId(endedPlayId);
      if (townMusic.queue.length > 0) {
        const next = townMusic.queue.shift();
        const resolvedPlayId = nextPlayId || (next.queueId ? `play-${next.queueId}` : `play-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
        townMusic.current = {
          playId: resolvedPlayId,
          queueId: next.queueId,
          song: next.song,
          requestedById: next.requestedById,
          requestedByName: next.requestedByName,
          startedAt: nextStartedAt || Date.now(),
          durationSec: next.durationSec || 240
        };
        townMusic.rev += 1;
        emitMusicState();
        fire('chat:message', {
          id: `mus-${Date.now()}`,
          kind: 'system',
          message: `🎵 예약곡 재생: [${next.song.title}] (신청: ${next.requestedByName})`,
          timestamp: Date.now()
        });
      } else {
        townMusic.current = null;
        townMusic.rev += 1;
        emitMusicState();
      }
      return true;
    }

    function fire(ev, payload) {
      const fns = listeners.get(ev);
      if (!fns) return;
      fns.forEach((fn) => fn(payload));
    }

    if (!selfUser) {
      setTimeout(() => fire('auth:error', { message: '인증 세션이 만료되었습니다.' }), 0);
      return {
        on(ev, fn) {
          if (!listeners.has(ev)) listeners.set(ev, []);
          listeners.get(ev).push(fn);
        },
        emit() {},
        disconnect() {}
      };
    }

    const selfState = {
      id: selfUser.id,
      nickname: selfUser.nickname,
      avatar: { ...selfUser.avatar },
      roomId: `house:${selfUser.id}`,
      x: Number.isFinite(HOUSE_INTERIOR.spawnX) ? HOUSE_INTERIOR.spawnX : 360,
      y: Number.isFinite(HOUSE_INTERIOR.spawnY) ? HOUSE_INTERIOR.spawnY : 360,
      dir: 'down',
      pose: 'idle',
      seatId: null
    };

    function getSelfHouseMeta() {
      const db = loadDb();
      const u = db.users[selfState.id] || selfUser;
      return {
        ownerId: u.id,
        ownerName: u.nickname,
        ...u.house,
        lot: getLotByIndex(u.house.lotIndex)
      };
    }

    function getMergedHouses() {
      const db = loadDb();
      const byOwner = new Map();
      Object.values(db.users).forEach((u) => {
        byOwner.set(u.id, {
          ownerId: u.id,
          ownerName: u.nickname,
          ...u.house,
          lot: getLotByIndex(u.house.lotIndex)
        });
      });
      for (const [ownerId, h] of peerHouses.entries()) {
        if (ownerId !== selfState.id) {
          byOwner.set(ownerId, {
            ...h,
            lot: getLotByIndex(h.lotIndex)
          });
        }
      }
      return Array.from(byOwner.values());
    }

    function ensureDistinctLotForSelf(peerHouse) {
      if (!peerHouse || peerHouse.ownerId === selfState.id) return;
      const db = loadDb();
      const meRow = db.users[selfState.id];
      if (!meRow) return;
      if (meRow.house.lotIndex === peerHouse.lotIndex && selfState.id > peerHouse.ownerId) {
        const occupied = new Set(getMergedHouses().map((h) => h.lotIndex));
        let nextLot = (meRow.house.lotIndex + 1) % 24;
        let guard = 0;
        while (occupied.has(nextLot) && guard < 24) {
          nextLot = (nextLot + 1) % 24;
          guard += 1;
        }
        const lot = getLotByIndex(nextLot);
        meRow.house.lotIndex = nextLot;
        meRow.house.address = lot.address;
        saveDb(db);
        fire('world:houses', getMergedHouses());
        post('house_sync', { house: getSelfHouseMeta() });
      }
    }

    function emitOnline() {
      const list = [{ id: selfState.id, nickname: selfState.nickname, roomId: selfState.roomId }];
      for (const p of peers.values()) {
        list.push({ id: p.id, nickname: p.nickname, roomId: p.roomId });
      }
      fire('world:online', list);
    }

    function post(type, data) {
      seq += 1;
      const envelope = {
        msgId: `${tabId}:${seq}`,
        fromTab: tabId,
        fromId: selfState.id,
        type,
        data
      };
      const serialized = JSON.stringify(envelope);
      if (bc) {
        try { bc.postMessage(envelope); } catch (_) { /* ignore */ }
      }
      if (mqttClient) {
        mqttClient.publish(mqttTopic, serialized);
      }
    }

    function enterRoom(nextRoomId, spawnX, spawnY, skipBroadcast) {
      const publicRoom = PUBLIC_INTERIORS[nextRoomId];
      const defaultX = nextRoomId === 'town'
        ? TOWN_CONFIG.spawnX
        : (publicRoom ? publicRoom.spawnX : HOUSE_INTERIOR.spawnX);
      const defaultY = nextRoomId === 'town'
        ? TOWN_CONFIG.spawnY
        : (publicRoom ? publicRoom.spawnY : HOUSE_INTERIOR.spawnY);
      const sx = Number.isFinite(Number(spawnX)) ? Number(spawnX) : defaultX;
      const sy = Number.isFinite(Number(spawnY)) ? Number(spawnY) : defaultY;

      selfState.roomId = nextRoomId;
      selfState.x = sx;
      selfState.y = sy;
      selfState.pose = 'idle';
      selfState.seatId = null;

      let houseMeta = null;
      if (nextRoomId.startsWith('house:')) {
        const ownerId = nextRoomId.slice('house:'.length);
        const houses = getMergedHouses();
        houseMeta = houses.find((h) => h.ownerId === ownerId) || null;
      }

      const roomPlayers = [{ ...selfState }];
      for (const p of peers.values()) {
        if (p.roomId === nextRoomId) roomPlayers.push({ ...p });
      }

      fire('room:joined', {
        roomId: nextRoomId,
        self: { ...selfState },
        players: roomPlayers,
        houses: getMergedHouses(),
        houseMeta
      });
      if (!skipBroadcast) {
        post('room_change', { player: { ...selfState }, house: getSelfHouseMeta() });
        publishRoomPresenceToHub(false);
      }
      emitOnline();
    }

    function handleIncoming(msg) {
      if (!msg || typeof msg !== 'object') return;
      if (msg.fromTab === tabId || msg.fromId === selfState.id) return;
      if (msg.msgId) {
        if (seenMsgs.has(msg.msgId)) return;
        seenMsgs.add(msg.msgId);
        if (seenMsgs.size > 600) {
          const first = seenMsgs.values().next().value;
          seenMsgs.delete(first);
        }
      }

      const now = Date.now();

      if (msg.type === 'hello' || msg.type === 'hello_ack' || msg.type === 'heartbeat') {
        const pData = msg.data && msg.data.player;
        const hData = msg.data && msg.data.house;
        if (!pData || !pData.id) return;

        const prevPeer = peers.get(pData.id);
        const isNewPeer = !prevPeer;
        const isNewSession = isNewPeer || (msg.fromTab && prevPeer.tabId && prevPeer.tabId !== msg.fromTab);

        if (hData && hData.ownerId) {
          peerHouses.set(hData.ownerId, hData);
          ensureDistinctLotForSelf(hData);
        }

        const mergedPeer = { ...pData, tabId: msg.fromTab || (prevPeer && prevPeer.tabId) || null, lastSeen: now };
        peers.set(pData.id, mergedPeer);

        if (isNewPeer) {
          fire('world:houses', getMergedHouses());
          const locLabel = pData.roomId === 'town'
            ? '주택가 도시'
            : (pData.roomId === 'driving_school'
              ? '마실 운전교습소'
              : (pData.roomId === 'arcade'
                ? '마실 오락실'
                : (pData.roomId === 'music_room'
                  ? '마실 음악방'
                  : (pData.roomId === 'library'
                    ? '마실 도서관'
                    : (pData.roomId === 'tarot_house'
                      ? '달빛 타로의 집'
                      : (pData.roomId === 'sleep_room'
                        ? '마실 수면방'
                        : (pData.roomId === 'admin_room' ? '마실 관리자 방' : '개인 주택')))))));
          fire('chat:message', {
            id: `sys-join-${now}-${pData.id}`,
            kind: 'system',
            message: `✨ ${pData.nickname}님이 마실에 입장했습니다! (${locLabel})`,
            timestamp: now
          });
          fire('notice', { message: `👋 ${pData.nickname}님이 마실에 입장했습니다!` });
          if (pData.roomId === selfState.roomId) {
            fire('player:joined', { ...mergedPeer });
          }
        } else {
          // room 변경 감지 (동일 아이디 재로그인으로 탭이 바뀐 경우도 포함)
          if (prevPeer.roomId !== mergedPeer.roomId) {
            if (prevPeer.roomId === selfState.roomId) fire('player:left', { id: mergedPeer.id });
            if (mergedPeer.roomId === selfState.roomId) fire('player:joined', { ...mergedPeer });
          } else if (mergedPeer.roomId === selfState.roomId) {
            if (isNewSession) {
              fire('player:joined', { ...mergedPeer });
            } else {
              fire('player:moved', {
                id: mergedPeer.id,
                x: mergedPeer.x,
                y: mergedPeer.y,
                dir: mergedPeer.dir,
                pose: mergedPeer.pose,
                seatId: mergedPeer.seatId
              });
            }
          }
        }

        // 재로그인·동시접속 경합과 무관하게 hello 수신 시 항상 현재 동네 음악 상태 응답
        if (msg.type === 'hello') {
          post('hello_ack', {
            player: { ...selfState },
            house: getSelfHouseMeta(),
            townMusic: serializeTownMusicSync(false),
            musicLedger: (Object.keys(musicLedger.hearts).length > 0 || Object.keys(musicLedger.deletedSongs).length > 0)
              ? musicStats.cloneLedger(musicLedger)
              : null
          });
          if (communityStore && Date.now() - lastCommunitySyncSentAt > 1200) {
            lastCommunitySyncSentAt = Date.now();
            post('community_sync', { community: communityStore.cloneCommunity(communityLedger) });
          }
        } else if ((msg.type === 'hello_ack' || msg.type === 'heartbeat') && msg.data) {
          if (msg.data.townMusic) {
            reconcileTownMusic(msg.data.townMusic, {
              notifyIfReplaced: true,
              replyOnStale: msg.type === 'heartbeat'
            });
          }
          if (msg.data.musicLedger && musicStats.mergeMusicLedger(musicLedger, msg.data.musicLedger)) {
            saveMusicLedger(channelName, musicLedger);
            pruneDeletedFromTownMusic();
            emitMusicLedger();
          }
        }
        emitOnline();
      } else if (msg.type === 'bye') {
        const p = peers.get(msg.fromId);
        // 이전 세션의 지연된 bye 패킷이 새 로그인 세션을 지우지 않도록 탭 ID 확인
        if (p && p.tabId && msg.fromTab && p.tabId !== msg.fromTab) return;
        peers.delete(msg.fromId);
        if (p) {
          if (p.roomId === selfState.roomId) fire('player:left', { id: msg.fromId });
          fire('chat:message', {
            id: `sys-bye-${now}-${msg.fromId}`,
            kind: 'system',
            message: `👋 ${p.nickname}님이 접속을 종료했습니다.`,
            timestamp: now
          });
        }
        emitOnline();
      } else if (msg.type === 'room_change') {
        const p = msg.data && msg.data.player;
        const h = msg.data && msg.data.house;
        if (!p || !p.id) return;
        if (h && h.ownerId) {
          peerHouses.set(h.ownerId, h);
          fire('world:houses', getMergedHouses());
        }
        const prev = peers.get(p.id);
        const wasSame = prev && prev.roomId === selfState.roomId;
        peers.set(p.id, { ...p, tabId: msg.fromTab || (prev && prev.tabId) || null, lastSeen: now });
        const nowSame = p.roomId === selfState.roomId;
        if (wasSame && !nowSame) fire('player:left', { id: p.id });
        if (!wasSame && nowSame) fire('player:joined', { ...p });
        emitOnline();
      } else if (msg.type === 'move') {
        const p = peers.get(msg.fromId);
        if (p) {
          Object.assign(p, msg.data, { lastSeen: now });
          if (p.roomId === selfState.roomId) {
            fire('player:moved', { id: p.id, ...msg.data });
          }
        } else if (msg.data && msg.data.snapshot) {
          const snap = msg.data.snapshot;
          peers.set(snap.id, { ...snap, tabId: msg.fromTab || null, lastSeen: now });
          if (snap.roomId === selfState.roomId) fire('player:joined', { ...snap });
          emitOnline();
        }
      } else if (msg.type === 'chat') {
        const m = msg.data;
        if (!m) return;
        if (m.kind === 'whisper') {
          if (m.targetId === selfState.id) fire('chat:message', m);
        } else if (m.kind === 'global' || m.roomId === selfState.roomId) {
          fire('chat:message', m);
        }
      } else if (msg.type === 'emote') {
        if (msg.data && msg.data.roomId === selfState.roomId) {
          fire('player:emoted', msg.data);
        }
      } else if (msg.type === 'house_sync') {
        const h = msg.data && msg.data.house;
        if (h && h.ownerId) {
          peerHouses.set(h.ownerId, h);
          fire('world:houses', getMergedHouses());
          if (selfState.roomId === `house:${h.ownerId}`) {
            fire('house:updated', h);
          }
        }
      } else if (msg.type === 'avatar_updated') {
        const p = peers.get(msg.data.id);
        if (p) {
          p.nickname = msg.data.nickname;
          p.avatar = msg.data.avatar;
          p.lastSeen = now;
          if (p.roomId === selfState.roomId) fire('player:updated', { ...p });
        }
        emitOnline();
      } else if (msg.type === 'doorbell' && msg.data.ownerId === selfState.id) {
        fire('house:doorbell', { visitorId: msg.fromId, visitorName: msg.data.visitorName });
      } else if (msg.type === 'doorbell_reply' && msg.data.visitorId === selfState.id) {
        if (msg.data.accept) {
          housePasses.add(msg.fromId);
          fire('notice', { message: `${msg.data.ownerName}님이 문을 열어주었습니다!` });
          enterRoom(`house:${msg.fromId}`, HOUSE_INTERIOR.spawnX, HOUSE_INTERIOR.spawnY);
        } else {
          fire('notice', { message: `${msg.data.ownerName}님이 지금은 방문이 어렵다고 전했습니다.` });
        }
      } else if (msg.type === 'invite' && msg.data.targetId === selfState.id) {
        housePasses.add(msg.fromId);
        fire('house:invited', { ownerId: msg.fromId, ownerName: msg.data.ownerName });
      } else if (msg.type === 'rps_challenge' && msg.data.targetId === selfState.id) {
        rpsPending.set(msg.data.gameId, msg.data);
        fire('rps:challenged', { gameId: msg.data.gameId, fromId: msg.fromId, fromName: msg.data.fromName });
      } else if (msg.type === 'rps_respond' && msg.data.toId === selfState.id) {
        const g = rpsPending.get(msg.data.gameId);
        if (!g) return;
        if (!msg.data.accept) {
          rpsPending.delete(g.gameId);
          fire('notice', { message: `${msg.data.fromName}님이 가위바위보를 거절했습니다.` });
        } else {
          g.choices = {};
          fire('rps:started', { gameId: g.gameId, p1: g.p1, p2: g.p2 });
        }
      } else if (msg.type === 'rps_pick') {
        const g = rpsPending.get(msg.data.gameId);
        if (!g) return;
        g.choices = g.choices || {};
        g.choices[msg.fromId] = msg.data.choice;
        if (g.choices[g.p1.id] && g.choices[g.p2.id]) {
          const c1 = g.choices[g.p1.id];
          const c2 = g.choices[g.p2.id];
          const outcome = resolveRps(c1, c2);
          const winnerId = outcome === 'p1' ? g.p1.id : outcome === 'p2' ? g.p2.id : null;
          const winnerName = outcome === 'p1' ? g.p1.nickname : outcome === 'p2' ? g.p2.nickname : null;
          fire('rps:result', {
            gameId: g.gameId,
            p1: { ...g.p1, choice: c1 },
            p2: { ...g.p2, choice: c2 },
            outcome,
            winnerId,
            winnerName
          });
          rpsPending.delete(g.gameId);
        }
      } else if (msg.type === 'music_play') {
        const track = msg.data && msg.data.track;
        if (!track || !track.song) return;
        const incomingTrack = normalizeIncomingTrack(track);
        if (!incomingTrack) return;
        if (!townMusic.current) {
          townMusic.current = incomingTrack;
          townMusic.rev += 1;
          emitMusicState();
          fire('chat:message', {
            id: `mus-${now}-${incomingTrack.requestedById}`,
            kind: 'system',
            message: `🎵 ${incomingTrack.requestedByName}님이 동네 전체에 [${incomingTrack.song.title}]을(를) 틀었습니다!`,
            timestamp: now
          });
        } else if (incomingTrack.playId !== townMusic.current.playId) {
          const localElapsed = Math.max(0, now - (Number(townMusic.current.startedAt) || now));
          const diff = incomingTrack.elapsedMs - localElapsed;
          if (Math.abs(diff) < 5000) {
            // 동시 재생 충돌 시 시간/아이디 순으로 승자 결정, 다른 곡은 예약열 맨 앞으로 이동
            const incomingWins =
              incomingTrack.startedAt < townMusic.current.startedAt ||
              (incomingTrack.startedAt === townMusic.current.startedAt &&
                String(incomingTrack.requestedById).localeCompare(String(townMusic.current.requestedById)) < 0);
            const loser = incomingWins ? townMusic.current : incomingTrack;
            if (incomingWins) townMusic.current = incomingTrack;
            if (!townMusic.queue.some((q) => q.requestedById === loser.requestedById)) {
              townMusic.queue.unshift({
                queueId: loser.queueId || `q-${loser.startedAt}-${loser.requestedById}`,
                song: loser.song,
                requestedById: loser.requestedById,
                requestedByName: loser.requestedByName,
                durationSec: loser.durationSec || 240,
                queuedAt: loser.startedAt
              });
            }
            townMusic.rev += 1;
            emitMusicState();
          } else {
            // 기존 동네 음악이 이미 진행 중인 상태에서의 뒤늦은 전체 틀기는 기존 곡을 정본으로 동기화
            if (diff > 5000) {
              reconcileTownMusic({ current: incomingTrack }, { notifyIfReplaced: true });
            } else {
              broadcastTownMusicSync(townMusic.current.requestedById === selfState.id);
            }
          }
        }
      } else if (msg.type === 'community_sync_req') {
        if (communityStore && Date.now() - lastCommunitySyncSentAt > 1000) {
          lastCommunitySyncSentAt = Date.now();
          post('community_sync', { community: communityStore.cloneCommunity(communityLedger) });
        }
      } else if (msg.type === 'community_sync') {
        if (communityStore && msg.data && msg.data.community) {
          if (communityStore.mergeCommunity(communityLedger, msg.data.community)) {
            saveCommunityLedger(channelName, communityLedger);
            emitTownBoardPush();
            if (selfState.roomId && selfState.roomId.startsWith('house:')) {
              emitGuestbookPush('house', selfState.roomId.slice(6));
            } else if (communityStore.FACILITY_META[selfState.roomId]) {
              emitGuestbookPush('facility', selfState.roomId);
            }
          }
        }
      } else if (msg.type === 'community_patch') {
        if (!communityStore || !msg.data || !msg.data.patch) return;
        const { op, scope, targetId, patch } = msg.data;
        // 관리 권한이 필요한 작업(삭제·고정·수정·설정·초기화)은 발신자 권한 검증
        if ((op === 'gb_manage' || op === 'board_manage') && !communityStore.canManageScope(scope || 'town', targetId || 'town', msg.fromId)) {
          return;
        }
        if (communityStore.mergeCommunity(communityLedger, patch)) {
          saveCommunityLedger(channelName, communityLedger);
          if (op === 'gb_add' || op === 'gb_manage') {
            emitGuestbookPush(scope, targetId);
          } else {
            emitTownBoardPush();
          }
        }
      } else if (msg.type === 'music_sync') {
        if (msg.data && msg.data.townMusic) {
          reconcileTownMusic(msg.data.townMusic, { notifyIfReplaced: true });
        }
      } else if (msg.type === 'music_sync_req') {
        if (townMusic.current || townMusic.queue.length > 0) {
          const isDj = Boolean(townMusic.current && townMusic.current.requestedById === selfState.id);
          broadcastTownMusicSync(isDj);
        }
        if (msg.data && msg.data.wantLedger && (Object.keys(musicLedger.hearts).length > 0 || Object.keys(musicLedger.deletedSongs).length > 0)) {
          post('music_ledger_sync', { ledger: musicStats.cloneLedger(musicLedger) });
        }
      } else if (msg.type === 'music_ledger_sync') {
        if (msg.data && msg.data.ledger && musicStats.mergeMusicLedger(musicLedger, msg.data.ledger)) {
          saveMusicLedger(channelName, musicLedger);
          pruneDeletedFromTownMusic();
          emitMusicLedger();
        }
      } else if (msg.type === 'music_heart') {
        const dKey = msg.data && msg.data.dateKey;
        const vote = msg.data && msg.data.vote;
        const fromUid = sanitizeId(msg.fromId);
        if (dKey && vote && fromUid) {
          const patch = { hearts: { [dKey]: { [fromUid]: vote } } };
          if (musicStats.mergeMusicLedger(musicLedger, patch)) {
            saveMusicLedger(channelName, musicLedger);
            emitMusicLedger();
          }
        }
      } else if (msg.type === 'music_delete') {
        const del = msg.data && msg.data.deleted;
        if (msg.fromId === ADMIN_ID && del && del.songId) {
          const patch = { deletedSongs: { [del.songId]: { ...del, deletedBy: ADMIN_ID } } };
          if (musicStats.mergeMusicLedger(musicLedger, patch)) {
            saveMusicLedger(channelName, musicLedger);
            pruneDeletedFromTownMusic();
            emitMusicLedger();
            fire('chat:message', {
              id: `del-${now}-${del.songId}`,
              kind: 'system',
              message: `🗑️ 관리자가 [${del.title || del.songId}] 곡을 음악방에서 삭제했습니다.`,
              timestamp: now
            });
          }
        }
      } else if (msg.type === 'music_reserve') {
        const entry = msg.data && msg.data.entry;
        if (!entry || !entry.song) return;
        if (!townMusic.current) {
          townMusic.current = {
            playId: entry.queueId ? `play-${entry.queueId}` : `play-${entry.queuedAt}-${entry.requestedById}`,
            queueId: entry.queueId,
            song: entry.song,
            requestedById: entry.requestedById,
            requestedByName: entry.requestedByName,
            startedAt: Date.now(),
            durationSec: entry.durationSec || 240
          };
          townMusic.rev += 1;
          emitMusicState();
          return;
        }
        if (
          townMusic.current.requestedById !== entry.requestedById &&
          !townMusic.queue.some((q) => q.requestedById === entry.requestedById)
        ) {
          townMusic.queue.push(entry);
          sortMusicQueue();
          townMusic.rev += 1;
          emitMusicState();
          fire('chat:message', {
            id: `musq-${now}-${entry.requestedById}`,
            kind: 'system',
            message: `📅 ${entry.requestedByName}님이 동네 음악 [${entry.song.title}]을(를) 예약했습니다! (대기 ${townMusic.queue.length}곡)`,
            timestamp: now
          });
        }
      } else if (msg.type === 'music_cancel') {
        const uid = msg.data && msg.data.userId;
        if (msg.data && msg.data.queueId) {
          recordCancelledQueueId(msg.data.queueId);
        }
        const before = townMusic.queue.length;
        townMusic.queue = townMusic.queue.filter((q) => {
          if (q.requestedById === uid) {
            recordCancelledQueueId(q.queueId);
            return false;
          }
          return true;
        });
        if (townMusic.queue.length !== before) {
          townMusic.rev += 1;
          emitMusicState();
        }
      } else if (msg.type === 'music_duration') {
        if (townMusic.current && msg.data && townMusic.current.playId === msg.data.playId) {
          townMusic.current.durationSec = msg.data.durationSec;
        }
      } else if (msg.type === 'music_advance') {
        if (msg.data && msg.data.endedPlayId) {
          if (!advanceLocalMusic(msg.data.endedPlayId, msg.data.nextPlayId, msg.data.startedAt)) {
            recordEndedPlayId(msg.data.endedPlayId);
          }
        }
      }
    }

    if (bc) {
      bc.onmessage = (e) => handleIncoming(e.data);
    }
    if (globalBc) {
      globalBc.onmessage = (e) => handleGlobalIncoming(GLOBAL_HUB_EVENT_TOPIC, e.data);
    }

    if (window.MasilMqttMini) {
      const subTopics = [mqttTopic, GLOBAL_HUB_EVENT_TOPIC, `${GLOBAL_OPINION_PREFIX}+`];
      if (isAdminSelf) {
        subTopics.push(`${GLOBAL_ROOM_PREFIX}+`);
      }
      mqttClient = window.MasilMqttMini.connect(BROKER_URLS, {
        topics: subTopics,
        onStatus(status, url) {
          fire('transport:status', { status, url, channel: channelName });
          if (status === 'connected' && !closed) {
            post('hello', { player: { ...selfState }, house: getSelfHouseMeta() });
            publishRoomPresenceToHub(false);
            postGlobal('hub_sync_req', {});
          }
        },
        onMessage(topic, payload) {
          try {
            const parsed = JSON.parse(payload);
            if (topic && topic.startsWith('masil/v2/_global/')) {
              handleGlobalIncoming(topic, parsed);
            } else if (!topic || topic === mqttTopic) {
              handleIncoming(parsed);
            }
          } catch (_) { /* ignore malformed */ }
        }
      });
    }

    const heartbeatTimer = setInterval(() => {
      if (closed) return;
      post('heartbeat', {
        player: { ...selfState },
        house: getSelfHouseMeta(),
        townMusic: (townMusic.current || townMusic.queue.length > 0) ? serializeTownMusicSync(false) : null
      });
      if (Date.now() - lastGlobalRoomPublishAt >= 10000) {
        lastGlobalRoomPublishAt = Date.now();
        publishRoomPresenceToHub(false);
      }

      // 18초 이상 응답 없는 상대 정리
      const cutoff = Date.now() - 18000;
      let changed = false;
      for (const [id, p] of peers.entries()) {
        if (p.lastSeen && p.lastSeen < cutoff) {
          peers.delete(id);
          if (p.roomId === selfState.roomId) fire('player:left', { id });
          changed = true;
        }
      }
      if (changed) emitOnline();

      // 재생 중인 동네 음악의 최대 재생시간 초과 시 자동 다음 곡 전환 (DJ가 이탈한 경우 보호)
      if (townMusic.current) {
        const durMs = Math.max(8000, Math.min(900000, (Number(townMusic.current.durationSec) || 240) * 1000 + 4000));
        if (Date.now() - townMusic.current.startedAt > durMs) {
          const endedId = townMusic.current.playId;
          const nextQueued = townMusic.queue[0];
          const nextId = (nextQueued && nextQueued.queueId)
            ? `play-${nextQueued.queueId}`
            : `play-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const nextStart = Date.now();
          if (advanceLocalMusic(endedId, nextId, nextStart)) {
            post('music_advance', { endedPlayId: endedId, nextPlayId: nextId, startedAt: nextStart });
          }
        }
      }
    }, 4000);

    setTimeout(() => {
      if (closed) return;
      enterRoom(`house:${selfState.id}`, HOUSE_INTERIOR.spawnX, HOUSE_INTERIOR.spawnY, true);
      emitMusicLedger();
      publishRoomPresenceToHub(false);
      emitAdminHubState({ openModal: false });
      post('hello', { player: { ...selfState }, house: getSelfHouseMeta() });
    }, 20);

    const onUnload = () => {
      publishRoomPresenceToHub(true);
      post('bye', {});
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);

    return {
      on(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      emit(ev, payload) {
        if (ev === 'player:move') {
          selfState.x = Number(payload.x) || selfState.x;
          selfState.y = Number(payload.y) || selfState.y;
          selfState.dir = payload.dir;
          selfState.pose = payload.moving ? 'walk' : (selfState.pose === 'sit' ? 'sit' : 'idle');
          post('move', {
            x: selfState.x,
            y: selfState.y,
            dir: selfState.dir,
            pose: selfState.pose,
            seatId: selfState.seatId,
            snapshot: { ...selfState }
          });
        } else if (ev === 'player:sit') {
          selfState.pose = payload.seatId ? 'sit' : 'idle';
          selfState.seatId = payload.seatId || null;
          if (payload.seatId) {
            selfState.x = payload.x;
            selfState.y = payload.y;
          }
          post('move', {
            x: selfState.x,
            y: selfState.y,
            dir: 'down',
            pose: selfState.pose,
            seatId: selfState.seatId,
            snapshot: { ...selfState }
          });
        } else if (ev === 'room:exit_house') {
          let sx = TOWN_CONFIG.spawnX;
          let sy = TOWN_CONFIG.spawnY;
          const publicBuilding = TOWN_CONFIG.buildings.find((b) => b.id === selfState.roomId && Number.isFinite(b.doorX));
          if (publicBuilding) {
            sx = publicBuilding.doorX;
            sy = publicBuilding.doorY;
          } else if (selfState.roomId.startsWith('house:')) {
            const ownerId = selfState.roomId.slice('house:'.length);
            const ownerHouse = getMergedHouses().find((h) => h.ownerId === ownerId);
            if (ownerHouse && ownerHouse.lot) {
              sx = ownerHouse.lot.doorX;
              sy = ownerHouse.lot.doorY;
            }
          }
          enterRoom('town', sx, sy);
        } else if (ev === 'room:enter_building') {
          const buildingId = payload && payload.buildingId;
          const interior = PUBLIC_INTERIORS[buildingId];
          if (interior) {
            enterRoom(buildingId, interior.spawnX, interior.spawnY);
          }
        } else if (ev === 'driving:practice_start') {
          if (selfState.roomId !== 'driving_school') return;
          const emo = { id: selfState.id, emote: 'wow', roomId: 'driving_school', timestamp: Date.now() };
          const msg = {
            id: `drv-${Date.now()}-${selfState.id}`,
            kind: 'room',
            roomId: 'driving_school',
            senderId: selfState.id,
            senderName: selfState.nickname,
            message: '🚗 운전연습 시뮬레이터에 탑승했습니다!',
            timestamp: Date.now()
          };
          fire('player:emoted', emo);
          fire('chat:message', msg);
          post('emote', emo);
          post('chat', msg);
        } else if (ev === 'arcade:play_start') {
          if (selfState.roomId !== 'arcade') return;
          const label = String((payload && payload.label) || '게임기').slice(0, 24);
          const emo = { id: selfState.id, emote: 'wow', roomId: 'arcade', timestamp: Date.now() };
          const msg = {
            id: `arc-${Date.now()}-${selfState.id}`,
            kind: 'room',
            roomId: 'arcade',
            senderId: selfState.id,
            senderName: selfState.nickname,
            message: `🕹️ [${label}] 게임기 플레이를 시작했습니다!`,
            timestamp: Date.now()
          };
          fire('player:emoted', emo);
          fire('chat:message', msg);
          post('emote', emo);
          post('chat', msg);
        } else if (ev === 'tarot:reading_start') {
          if (selfState.roomId !== 'tarot_house') return;
          const emo = { id: selfState.id, emote: 'wow', roomId: 'tarot_house', timestamp: Date.now() };
          const msg = {
            id: `trt-${Date.now()}-${selfState.id}`,
            kind: 'room',
            roomId: 'tarot_house',
            senderId: selfState.id,
            senderName: selfState.nickname,
            message: '🔮 달빛 타로 테이블에서 신비한 타로점을 보기 시작했습니다!',
            timestamp: Date.now()
          };
          fire('player:emoted', emo);
          fire('chat:message', msg);
          post('emote', emo);
          post('chat', msg);
        } else if (ev === 'sleep:listening_start') {
          if (selfState.roomId !== 'sleep_room') return;
          const emo = { id: selfState.id, emote: 'heart', roomId: 'sleep_room', timestamp: Date.now() };
          const msg = {
            id: `slp-${Date.now()}-${selfState.id}`,
            kind: 'room',
            roomId: 'sleep_room',
            senderId: selfState.id,
            senderName: selfState.nickname,
            message: '🌙 수면 음악 침대에서 편안한 수면 음악을 감상하기 시작했습니다.',
            timestamp: Date.now()
          };
          fire('player:emoted', emo);
          fire('chat:message', msg);
          post('emote', emo);
          post('chat', msg);
        } else if (ev === 'room:enter_house') {
          const ownerId = sanitizeId((payload && payload.ownerId) || selfState.id);
          const ownerHouse = getMergedHouses().find((h) => h.ownerId === ownerId);
          if (!ownerHouse) {
            fire('notice', { message: '해당 주택을 찾을 수 없습니다.' });
            return;
          }
          if (ownerHouse.ownerId === selfState.id || ownerHouse.isOpen || housePasses.has(ownerHouse.ownerId)) {
            enterRoom(`house:${ownerHouse.ownerId}`, HOUSE_INTERIOR.spawnX, HOUSE_INTERIOR.spawnY);
          } else {
            post('doorbell', { ownerId: ownerHouse.ownerId, visitorName: selfState.nickname });
            fire('notice', { message: `${ownerHouse.ownerName || ownerId}님의 집 문이 잠겨 있어 초인종을 눌렀습니다.` });
          }
        } else if (ev === 'house:doorbell_reply') {
          post('doorbell_reply', { visitorId: payload.visitorId, accept: payload.accept, ownerName: selfState.nickname });
        } else if (ev === 'house:invite') {
          post('invite', { targetId: payload.targetId, ownerName: selfState.nickname });
          fire('notice', { message: `${payload.targetId}님에게 집 초대장을 보냈습니다.` });
        } else if (ev === 'house:update') {
          const db = loadDb();
          const u = db.users[selfState.id];
          if (!u) return;
          if (typeof payload.isOpen === 'boolean') u.house.isOpen = payload.isOpen;
          if (typeof payload.title === 'string' && payload.title.trim()) u.house.title = payload.title.trim().slice(0, 20);
          if (payload.roofColor) u.house.roofColor = payload.roofColor;
          if (payload.wallpaperId && WALLPAPER_MAP[payload.wallpaperId]) u.house.wallpaperId = payload.wallpaperId;
          saveDb(db);
          const meta = getSelfHouseMeta();
          fire('world:houses', getMergedHouses());
          fire('house:updated', meta);
          fire('notice', { message: '집 설정이 저장되었습니다.' });
          post('house_sync', { house: meta });
        } else if (ev === 'avatar:update') {
          const db = loadDb();
          const u = db.users[selfState.id];
          if (!u) return;
          if (typeof payload.nickname === 'string' && payload.nickname.trim()) u.nickname = payload.nickname.trim().slice(0, 12);
          u.avatar = {
            skin: payload.skin || u.avatar.skin,
            hair: payload.hair || u.avatar.hair,
            shirt: payload.shirt || u.avatar.shirt,
            pants: payload.pants || u.avatar.pants,
            accessory: payload.accessory || u.avatar.accessory
          };
          saveDb(db);
          selfState.nickname = u.nickname;
          selfState.avatar = { ...u.avatar };
          fire('player:updated', { ...selfState });
          fire('notice', { message: '아바타 외형이 업데이트되었습니다.' });
          post('avatar_updated', { id: selfState.id, nickname: selfState.nickname, avatar: selfState.avatar });
          emitOnline();
        } else if (ev === 'chat:send') {
          const raw = String(payload.message || '').trim().slice(0, 140);
          if (!raw) return;
          if (raw.startsWith('/w ')) {
            const parts = raw.slice(3).trim().split(/\s+/);
            if (parts.length >= 2) {
              const targetId = sanitizeId(parts[0]);
              const target = peers.get(targetId);
              if (!target) {
                fire('notice', { message: `'${targetId}'님은 현재 접속 중이 아닙니다.` });
                return;
              }
              const wmsg = {
                id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                kind: 'whisper',
                senderId: selfState.id,
                senderName: selfState.nickname,
                targetId: target.id,
                targetName: target.nickname,
                message: parts.slice(1).join(' '),
                timestamp: Date.now()
              };
              fire('chat:message', wmsg);
              post('chat', wmsg);
              return;
            }
          }
          const scope = payload.scope === 'global' ? 'global' : 'room';
          const msg = {
            id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kind: scope,
            roomId: selfState.roomId,
            senderId: selfState.id,
            senderName: selfState.nickname,
            message: raw,
            timestamp: Date.now()
          };
          fire('chat:message', msg);
          post('chat', msg);
        } else if (ev === 'player:emote') {
          const data = { id: selfState.id, emote: payload.emote, roomId: selfState.roomId, timestamp: Date.now() };
          fire('player:emoted', data);
          post('emote', data);
        } else if (ev === 'interact:greet') {
          const target = peers.get(sanitizeId(payload.targetId));
          if (!target) return;
          fire('player:emoted', { id: selfState.id, emote: 'wave' });
          fire('player:emoted', { id: target.id, emote: 'heart' });
          const sys = {
            id: `sys-${Date.now()}`,
            kind: 'system',
            roomId: selfState.roomId,
            message: `👋 ${selfState.nickname}님과 ${target.nickname}님이 반갑게 인사했습니다!`,
            timestamp: Date.now()
          };
          fire('chat:message', sys);
          post('chat', sys);
        } else if (ev === 'rps:challenge') {
          const target = peers.get(sanitizeId(payload.targetId));
          if (!target) return;
          const gameId = `rps-${Date.now()}`;
          const game = {
            gameId,
            p1: { id: selfState.id, nickname: selfState.nickname },
            p2: { id: target.id, nickname: target.nickname },
            targetId: target.id,
            fromName: selfState.nickname,
            choices: {}
          };
          rpsPending.set(gameId, game);
          post('rps_challenge', game);
          fire('notice', { message: `${target.nickname}님에게 가위바위보를 신청했습니다.` });
        } else if (ev === 'rps:respond') {
          const g = rpsPending.get(payload.gameId);
          if (!g) return;
          post('rps_respond', { gameId: g.gameId, toId: g.p1.id, accept: payload.accept, fromName: selfState.nickname });
          if (payload.accept) {
            g.choices = {};
            fire('rps:started', { gameId: g.gameId, p1: g.p1, p2: g.p2 });
          } else {
            rpsPending.delete(g.gameId);
          }
        } else if (ev === 'rps:pick') {
          const g = rpsPending.get(payload.gameId);
          if (!g) return;
          g.choices = g.choices || {};
          g.choices[selfState.id] = payload.choice;
          post('rps_pick', { gameId: g.gameId, choice: payload.choice });
          if (g.choices[g.p1.id] && g.choices[g.p2.id]) {
            const c1 = g.choices[g.p1.id];
            const c2 = g.choices[g.p2.id];
            const outcome = resolveRps(c1, c2);
            const winnerId = outcome === 'p1' ? g.p1.id : outcome === 'p2' ? g.p2.id : null;
            const winnerName = outcome === 'p1' ? g.p1.nickname : outcome === 'p2' ? g.p2.nickname : null;
            fire('rps:result', {
              gameId: g.gameId,
              p1: { ...g.p1, choice: c1 },
              p2: { ...g.p2, choice: c2 },
              outcome,
              winnerId,
              winnerName
            });
            rpsPending.delete(g.gameId);
          }
        } else if (ev === 'guestbook:get') {
          if (!communityStore) return;
          if (payload && payload.scope === 'town') {
            fire('board:list', { ...communityStore.getTownBoardView(communityLedger, selfState.id), openModal: true });
            return;
          }
          const scope = payload && payload.scope === 'facility' ? 'facility' : 'house';
          const targetId = scope === 'facility' ? payload.facilityId : sanitizeId(payload && payload.ownerId);
          const view = communityStore.getGuestbookView(communityLedger, scope, targetId, selfState.id);
          if (view) fire('guestbook:list', { ...view, openModal: true });
        } else if (ev === 'guestbook:add') {
          if (!communityStore) return;
          const scope = payload && payload.scope === 'facility' ? 'facility' : 'house';
          const targetId = scope === 'facility' ? payload.facilityId : sanitizeId(payload && payload.ownerId);
          const res = communityStore.addGuestbookEntry(communityLedger, scope, targetId, selfState, payload);
          if (res.error) {
            fire('notice', { message: res.error });
            return;
          }
          saveCommunityLedger(channelName, communityLedger);
          const view = communityStore.getGuestbookView(communityLedger, res.norm.kind, res.norm.targetId, selfState.id);
          if (view) fire('guestbook:list', { ...view, openModal: true });
          const bucketPatch = {
            guestbooks: {
              [res.scopeKey]: {
                entries: { [res.entry.id]: res.entry }
              }
            }
          };
          broadcastCommunityPatch(bucketPatch, { op: 'gb_add', scope: res.norm.kind, targetId: res.norm.targetId });
        } else if (ev === 'guestbook:manage') {
          if (!communityStore) return;
          const scope = payload && payload.scope === 'facility' ? 'facility' : 'house';
          const targetId = scope === 'facility' ? payload.facilityId : sanitizeId(payload && payload.ownerId);
          const res = communityStore.manageGuestbook(communityLedger, scope, targetId, selfState.id, payload && payload.action, payload);
          if (res.error) {
            fire('notice', { message: res.error });
            return;
          }
          if (res.changed) {
            saveCommunityLedger(channelName, communityLedger);
            const view = communityStore.getGuestbookView(communityLedger, res.norm.kind, res.norm.targetId, selfState.id);
            if (view) fire('guestbook:list', { ...view, openModal: true });
            const bucket = communityLedger.guestbooks[res.norm.scopeKey];
            const bucketPatch = {
              guestbooks: {
                [res.norm.scopeKey]: {
                  entries: res.entry ? { [res.entry.id]: res.entry } : {},
                  tombstones: res.tombstoneId
                    ? { [res.tombstoneId]: res.deletedAt }
                    : (res.clearedIds ? Object.fromEntries(res.clearedIds.map((id) => [id, res.deletedAt])) : {}),
                  settings: res.settings || undefined
                }
              }
            };
            broadcastCommunityPatch(bucketPatch, { op: 'gb_manage', scope: res.norm.kind, targetId: res.norm.targetId });
          }
        } else if (ev === 'board:get') {
          if (!communityStore) return;
          fire('board:list', { ...communityStore.getTownBoardView(communityLedger, selfState.id), openModal: true });
        } else if (ev === 'board:add_post') {
          if (!communityStore) return;
          const res = communityStore.addTownBoardPost(communityLedger, selfState, payload);
          if (res.error) {
            fire('notice', { message: res.error });
            return;
          }
          saveCommunityLedger(channelName, communityLedger);
          fire('board:list', { ...communityStore.getTownBoardView(communityLedger, selfState.id), openModal: true });
          broadcastCommunityPatch(
            { townBoard: { posts: { [res.post.id]: res.post } } },
            { op: 'board_add_post', scope: 'town', targetId: 'town' }
          );
        } else if (ev === 'board:add_comment') {
          if (!communityStore) return;
          const res = communityStore.addTownBoardComment(communityLedger, selfState, payload && payload.postId, payload && payload.content);
          if (res.error) {
            fire('notice', { message: res.error });
            return;
          }
          saveCommunityLedger(channelName, communityLedger);
          fire('board:list', { ...communityStore.getTownBoardView(communityLedger, selfState.id), openModal: true });
          broadcastCommunityPatch(
            { townBoard: { posts: { [res.postId]: { id: res.postId, comments: { [res.comment.id]: res.comment } } } } },
            { op: 'board_add_comment', scope: 'town', targetId: 'town' }
          );
        } else if (ev === 'board:manage') {
          if (!communityStore) return;
          const res = communityStore.manageTownBoard(communityLedger, selfState.id, payload && payload.action, payload);
          if (res.error) {
            fire('notice', { message: res.error });
            return;
          }
          if (res.changed) {
            saveCommunityLedger(channelName, communityLedger);
            fire('board:list', { ...communityStore.getTownBoardView(communityLedger, selfState.id), openModal: true });
            const tbPatch = { townBoard: { posts: {}, tombstones: {} } };
            if (res.post) tbPatch.townBoard.posts[res.post.id] = res.post;
            if (res.postId && res.commentId && res.deletedAt) tbPatch.townBoard.tombstones[res.commentId] = res.deletedAt;
            else if (res.postId && res.deletedAt) tbPatch.townBoard.tombstones[res.postId] = res.deletedAt;
            if (res.clearedIds && res.deletedAt) {
              res.clearedIds.forEach((pid) => { tbPatch.townBoard.tombstones[pid] = res.deletedAt; });
            }
            if (res.settings) tbPatch.townBoard.settings = res.settings;
            broadcastCommunityPatch(tbPatch, { op: 'board_manage', scope: 'town', targetId: 'town' });
          }
        } else if (ev === 'music:play_town' || ev === 'music:reserve_town') {
          const song = sanitizeSong(payload && payload.song);
          if (!song) {
            fire('notice', { message: '유효하지 않은 음원 주소입니다.' });
            return;
          }
          if (musicLedger.deletedSongs && musicLedger.deletedSongs[song.id]) {
            fire('notice', { message: '관리자에 의해 삭제된 음악입니다.' });
            return;
          }
          const durationSec = Number.isFinite(Number(payload && payload.durationSec))
            ? Math.max(5, Math.min(900, Math.round(Number(payload.durationSec))))
            : 240;

          if (!townMusic.current) {
            const track = {
              playId: `play-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              song,
              requestedById: selfState.id,
              requestedByName: selfState.nickname,
              startedAt: Date.now(),
              durationSec
            };
            townMusic.current = track;
            townMusic.rev += 1;
            emitMusicState();
            fire('chat:message', {
              id: `mus-${Date.now()}`,
              kind: 'system',
              message: `🎵 ${selfState.nickname}님이 동네 전체에 [${song.title}]을(를) 틀었습니다!`,
              timestamp: Date.now()
            });
            post('music_play', { track: cloneTrackWithElapsed(track) });
            return;
          }

          if (townMusic.current.requestedById === selfState.id) {
            fire('notice', { message: '현재 회원님이 신청한 곡이 재생 중입니다. 곡이 끝난 뒤 다시 예약할 수 있습니다.' });
            return;
          }
          if (townMusic.queue.some((q) => q.requestedById === selfState.id)) {
            fire('notice', { message: '이미 예약곡 1곡이 등록되어 있습니다. (1인당 1곡씩 예약 가능)' });
            return;
          }

          const entry = {
            queueId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            song,
            requestedById: selfState.id,
            requestedByName: selfState.nickname,
            durationSec,
            queuedAt: Date.now()
          };
          townMusic.queue.push(entry);
          sortMusicQueue();
          townMusic.rev += 1;
          emitMusicState();
          fire('chat:message', {
            id: `musq-${Date.now()}`,
            kind: 'system',
            message: `📅 ${selfState.nickname}님이 동네 음악 [${song.title}]을(를) 예약했습니다! (대기 ${townMusic.queue.length}곡)`,
            timestamp: Date.now()
          });
          post('music_reserve', { entry });
        } else if (ev === 'music:cancel_reserve') {
          const cancelledIds = [];
          townMusic.queue = townMusic.queue.filter((q) => {
            if (q.requestedById === selfState.id) {
              recordCancelledQueueId(q.queueId);
              cancelledIds.push(q.queueId);
              return false;
            }
            return true;
          });
          if (cancelledIds.length > 0) {
            townMusic.rev += 1;
            emitMusicState();
            fire('notice', { message: '동네 음악 예약을 취소했습니다.' });
            post('music_cancel', { userId: selfState.id, queueId: cancelledIds[0] });
          }
        } else if (ev === 'music:duration') {
          if (townMusic.current && payload && townMusic.current.playId === payload.playId) {
            const sec = Number(payload.durationSec);
            if (Number.isFinite(sec) && sec >= 3 && sec <= 900) {
              townMusic.current.durationSec = Math.round(sec);
              post('music_duration', { playId: payload.playId, durationSec: townMusic.current.durationSec });
            }
          }
        } else if (ev === 'music:ended' || ev === 'music:stop_town') {
          if (!townMusic.current) return;
          if (ev === 'music:stop_town' && townMusic.current.requestedById !== selfState.id) {
            fire('notice', { message: '현재 곡을 재생 중인 주민만 중지할 수 있습니다.' });
            return;
          }
          if (ev === 'music:ended') {
            if (!payload || payload.playId !== townMusic.current.playId) return;
            if (townMusic.current.requestedById !== selfState.id && Date.now() - townMusic.current.startedAt < 3000) return;
          }
          const endedId = townMusic.current.playId;
          const nextQueued = townMusic.queue[0];
          const nextId = (nextQueued && nextQueued.queueId)
            ? `play-${nextQueued.queueId}`
            : `play-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const nextStart = Date.now();
          if (advanceLocalMusic(endedId, nextId, nextStart)) {
            post('music_advance', { endedPlayId: endedId, nextPlayId: nextId, startedAt: nextStart });
          }
        } else if (ev === 'music:request_sync') {
          emitMusicLedger();
          if (!townMusic.current) {
            post('music_sync_req', { wantLedger: true });
          } else {
            emitMusicState();
          }
        } else if (ev === 'music:give_heart') {
          const song = sanitizeSong(payload && payload.song);
          if (!song) {
            fire('notice', { message: '유효하지 않은 음악 정보입니다.' });
            return;
          }
          if (musicLedger.deletedSongs && musicLedger.deletedSongs[song.id]) {
            fire('notice', { message: '이미 삭제된 음악에는 하트를 줄 수 없습니다.' });
            return;
          }
          const todayKey = musicStats.getKstDateKey();
          if (!musicLedger.hearts[todayKey]) musicLedger.hearts[todayKey] = {};
          const existing = musicLedger.hearts[todayKey][selfState.id];
          if (existing && !existing.cancelled && existing.songId) {
            fire('notice', {
              message: `오늘(1일 1회)은 이미 [${existing.songTitle || existing.songId}]에 하트를 주셨습니다. 해당 곡의 ❤️를 눌러 취소 후 다시 선택할 수 있습니다.`
            });
            return;
          }
          const nowTs = Date.now();
          const prevUpdated = (existing && (Number(existing.updatedAt) || Number(existing.givenAt))) || 0;
          const vote = {
            songId: song.id,
            songTitle: String(song.title || song.id).slice(0, 80),
            userName: selfState.nickname,
            givenAt: nowTs,
            updatedAt: Math.max(nowTs, prevUpdated + 1),
            cancelled: false
          };
          musicLedger.hearts[todayKey][selfState.id] = vote;
          saveMusicLedger(channelName, musicLedger);
          emitMusicLedger();
          post('music_heart', { dateKey: todayKey, vote });
          fire('notice', { message: `💖 [${vote.songTitle}]에 오늘의 하트를 보냈습니다!` });
        } else if (ev === 'music:cancel_heart') {
          const todayKey = musicStats.getKstDateKey();
          if (payload && payload.dateKey && String(payload.dateKey) !== todayKey) {
            fire('notice', { message: '당일이 지난 하트는 취소할 수 없습니다.' });
            return;
          }
          const dayMap = musicLedger.hearts[todayKey];
          const existing = dayMap && dayMap[selfState.id];
          if (!existing || existing.cancelled || !existing.songId) {
            fire('notice', { message: '오늘 하트를 준 내역이 없습니다.' });
            return;
          }
          const cancelledTitle = existing.songTitle || existing.songId;
          const nowTs = Date.now();
          const prevUpdated = Number(existing.updatedAt) || Number(existing.givenAt) || 0;
          const vote = {
            songId: '',
            songTitle: '',
            userName: selfState.nickname,
            givenAt: 0,
            updatedAt: Math.max(nowTs, prevUpdated + 1),
            cancelled: true
          };
          dayMap[selfState.id] = vote;
          saveMusicLedger(channelName, musicLedger);
          emitMusicLedger();
          post('music_heart', { dateKey: todayKey, vote });
          fire('notice', {
            message: `💔 [${cancelledTitle}] 하트를 취소했습니다. 오늘 다른 곡을 다시 선택할 수 있습니다.`
          });
        } else if (ev === 'music:delete_song') {
          if (selfUser.role !== 'admin' && selfState.id !== ADMIN_ID) {
            fire('notice', { message: '관리자(kss_admin) 권한이 필요합니다.' });
            return;
          }
          const rawSong = payload && payload.song;
          if (!rawSong || !rawSong.id) return;
          const deleted = {
            songId: String(rawSong.id),
            file: String(rawSong.file || ''),
            title: String(rawSong.title || rawSong.id).trim().slice(0, 80),
            deletedAt: Date.now(),
            deletedBy: ADMIN_ID
          };
          musicLedger.deletedSongs[deleted.songId] = deleted;
          saveMusicLedger(channelName, musicLedger);
          pruneDeletedFromTownMusic();
          emitMusicLedger();
          post('music_delete', { deleted });
          fire('chat:message', {
            id: `del-${Date.now()}-${deleted.songId}`,
            kind: 'system',
            message: `🗑️ 관리자가 [${deleted.title}] 곡을 음악방에서 삭제했습니다.`,
            timestamp: Date.now()
          });
        } else if (ev === 'admin:hub_get') {
          if (!adminHubStore) return;
          publishRoomPresenceToHub(false);
          postGlobal('hub_sync_req', {});
          emitAdminHubState({
            openModal: Boolean(payload && payload.openModal),
            initialTab: payload && payload.initialTab
          });
        } else if (ev === 'admin:opinion_add') {
          if (!adminHubStore || !payload) return;
          const res = adminHubStore.addOpinion(adminHub, {
            title: payload.title,
            content: payload.content,
            channel: channelName,
            sourceRoomId: selfState.roomId || 'admin_room',
            authorId: selfState.id,
            authorName: selfState.nickname
          });
          if (res.error) {
            fire('notice', { message: res.error });
            return;
          }
          saveAdminHub(adminHub);
          if (mqttClient) {
            mqttClient.publish(`${GLOBAL_OPINION_PREFIX}${res.opinion.id}`, JSON.stringify(res.opinion), { retain: true });
          }
          postGlobal('opinion_upsert', { opinion: res.opinion });
          emitAdminHubState({ openModal: true, initialTab: 'opinions' });
          fire('notice', { message: '💌 관리자에게 의견이 전달되었습니다!' });
        } else if (ev === 'admin:opinion_reply') {
          if (!adminHubStore || !payload) return;
          const res = adminHubStore.replyOpinion(adminHub, selfState.id, selfState.nickname, payload.opinionId, payload.content);
          if (res.error) {
            fire('notice', { message: res.error });
            return;
          }
          saveAdminHub(adminHub);
          if (mqttClient) {
            mqttClient.publish(`${GLOBAL_OPINION_PREFIX}${res.opinion.id}`, JSON.stringify(res.opinion), { retain: true });
          }
          postGlobal('opinion_upsert', { opinion: res.opinion });
          emitAdminHubState({ openModal: true, initialTab: 'opinions' });
          fire('notice', { message: '✅ 관리자 답변이 등록되었습니다.' });
        } else if (ev === 'admin:opinion_delete') {
          if (!adminHubStore || !payload) return;
          const res = adminHubStore.deleteOpinion(adminHub, selfState.id, payload.opinionId);
          if (res.error) {
            fire('notice', { message: res.error });
            return;
          }
          saveAdminHub(adminHub);
          if (mqttClient) {
            mqttClient.publish(
              `${GLOBAL_OPINION_PREFIX}${res.id}`,
              JSON.stringify({ id: res.id, deleted: true, deletedAt: res.deletedAt, deletedBy: ADMIN_ID }),
              { retain: true }
            );
          }
          postGlobal('opinion_delete', { id: res.id, deletedAt: res.deletedAt });
          emitAdminHubState({ openModal: true, initialTab: 'opinions' });
        }
      },
      disconnect() {
        closed = true;
        clearInterval(heartbeatTimer);
        publishRoomPresenceToHub(true);
        post('bye', {});
        window.removeEventListener('beforeunload', onUnload);
        window.removeEventListener('pagehide', onUnload);
        if (bc) bc.close();
        if (globalBc) globalBc.close();
        if (mqttClient) mqttClient.close();
      }
    };
  }

  return { register, login, me, createSocket };
})();
