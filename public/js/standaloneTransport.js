'use strict';

/**
 * GitHub Pages 등 정적 호스팅 환경(Node.js 백엔드 미연결 시)용 로컬 실행 어댑터
 * - 계정·주택·방명록 데이터를 localStorage에 영속 저장
 * - BroadcastChannel을 통해 같은 브라우저의 여러 탭(서로 다른 아이디) 간 실시간 이동·대화·교류 동기화
 */
window.MasilStandalone = (function () {
  const { HOUSE_INTERIOR, ROOF_PALETTE, WALLPAPER_MAP } = window.MasilWorld;

  const DB_KEY = 'masil_standalone_db_v1';
  const SESSIONS_KEY = 'masil_standalone_sessions_v1';

  const BASE_HOUSE_LOTS = [
    { lotIndex: 0, address: '마실길 101호', x: 120, y: 120, width: 220, height: 170, doorX: 230, doorY: 318, roofDefault: '#e06d53' },
    { lotIndex: 1, address: '마실길 102호', x: 460, y: 120, width: 220, height: 170, doorX: 570, doorY: 318, roofDefault: '#5b8fb9' },
    { lotIndex: 2, address: '마실길 103호', x: 920, y: 120, width: 220, height: 170, doorX: 1030, doorY: 318, roofDefault: '#6ba368' },
    { lotIndex: 3, address: '마실길 104호', x: 1260, y: 120, width: 220, height: 170, doorX: 1370, doorY: 318, roofDefault: '#d99b43' },
    { lotIndex: 4, address: '마실길 201호', x: 120, y: 880, width: 220, height: 170, doorX: 230, doorY: 852, roofDefault: '#9c78b8' },
    { lotIndex: 5, address: '마실길 202호', x: 460, y: 880, width: 220, height: 170, doorX: 570, doorY: 852, roofDefault: '#d97288' },
    { lotIndex: 6, address: '마실길 203호', x: 920, y: 880, width: 220, height: 170, doorX: 1030, doorY: 852, roofDefault: '#4fa3a5' },
    { lotIndex: 7, address: '마실길 204호', x: 1260, y: 880, width: 220, height: 170, doorX: 1370, doorY: 852, roofDefault: '#c4835a' }
  ];

  function getLotByIndex(lotIndex) {
    if (lotIndex < BASE_HOUSE_LOTS.length) return BASE_HOUSE_LOTS[lotIndex];
    const extraIdx = lotIndex - BASE_HOUSE_LOTS.length;
    const col = extraIdx % 2;
    const row = Math.floor(extraIdx / 2);
    const x = col === 0 ? 120 : 1260;
    const y = 470 + (row % 2) * 180;
    return {
      lotIndex,
      address: `마실길 ${301 + extraIdx}호`,
      x,
      y,
      width: 220,
      height: 150,
      doorX: x + 110,
      doorY: y + 172,
      roofDefault: ROOF_PALETTE[lotIndex % ROOF_PALETTE.length]
    };
  }

  function loadDb() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          users: parsed.users || {},
          townGuestbook: Array.isArray(parsed.townGuestbook) ? parsed.townGuestbook : [],
          houseGuestbooks: parsed.houseGuestbooks || {}
        };
      }
    } catch (_) { /* ignore */ }
    const init = {
      users: {},
      townGuestbook: [
        {
          id: 'welcome-1',
          authorId: 'system',
          authorName: '마실 이장',
          message: '단독 주택가 "마실"에 오신 것을 환영합니다! 새 탭에서 다른 아이디로 접속하면 실시간으로 함께 교류할 수 있어요.',
          createdAt: new Date().toISOString()
        }
      ],
      houseGuestbooks: {}
    };
    saveDb(init);
    return init;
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

  function toPublicUser(u) {
    return {
      id: u.id,
      nickname: u.nickname,
      avatar: { ...u.avatar },
      house: {
        ...u.house,
        lot: getLotByIndex(u.house.lotIndex)
      }
    };
  }

  function getAllHouses(db) {
    return Object.values(db.users).map((u) => ({
      ownerId: u.id,
      ownerName: u.nickname,
      ...u.house,
      lot: getLotByIndex(u.house.lotIndex)
    }));
  }

  function simpleHash(pw) {
    // 정적 데모 모드 전용 경량 해시 (실제 서비스는 Node.js 서버 scrypt 사용)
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
    let lotIndex = 0;
    while (usedLots.has(lotIndex)) lotIndex += 1;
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

  function createSocket(token) {
    const selfUser = me(token);
    const listeners = new Map();
    const peers = new Map(); // userId -> peer state
    const housePasses = new Set();
    const rpsPending = new Map();
    const tabId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const channel = typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel('masil_standalone_v1')
      : null;

    function fire(ev, payload) {
      const fns = listeners.get(ev);
      if (!fns) return;
      fns.forEach((fn) => fn(payload));
    }

    if (!selfUser) {
      setTimeout(() => fire('auth:error', { message: '인증 세션이 만료되었습니다.' }), 0);
      return { on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); }, emit() {}, disconnect() {} };
    }

    const selfState = {
      id: selfUser.id,
      nickname: selfUser.nickname,
      avatar: { ...selfUser.avatar },
      roomId: `house:${selfUser.id}`,
      x: HOUSE_INTERIOR.spawnX,
      y: HOUSE_INTERIOR.spawnY,
      dir: 'down',
      pose: 'idle',
      seatId: null
    };

    function post(type, data) {
      if (channel) {
        channel.postMessage({ fromTab: tabId, fromId: selfState.id, type, data });
      }
    }

    function emitOnline() {
      const list = [{ id: selfState.id, nickname: selfState.nickname, roomId: selfState.roomId }];
      for (const p of peers.values()) {
        list.push({ id: p.id, nickname: p.nickname, roomId: p.roomId });
      }
      fire('world:online', list);
    }

    function enterRoom(nextRoomId, spawnX, spawnY) {
      const prevRoom = selfState.roomId;
      selfState.roomId = nextRoomId;
      selfState.x = spawnX;
      selfState.y = spawnY;
      selfState.pose = 'idle';
      selfState.seatId = null;

      const db = loadDb();
      let houseMeta = null;
      if (nextRoomId.startsWith('house:')) {
        const ownerId = nextRoomId.slice('house:'.length);
        const owner = db.users[ownerId];
        if (owner) {
          houseMeta = { ownerId: owner.id, ownerName: owner.nickname, ...owner.house };
        }
      }

      const roomPlayers = [{ ...selfState }];
      for (const p of peers.values()) {
        if (p.roomId === nextRoomId) roomPlayers.push({ ...p });
      }

      fire('room:joined', {
        roomId: nextRoomId,
        self: { ...selfState },
        players: roomPlayers,
        houses: getAllHouses(db),
        houseMeta
      });
      post('room_change', { prevRoom, player: { ...selfState } });
      emitOnline();
    }

    if (channel) {
      channel.onmessage = (e) => {
        const msg = e.data;
        if (!msg || msg.fromTab === tabId) return;

        if (msg.type === 'hello') {
          peers.set(msg.data.id, { ...msg.data });
          post('hello_ack', { ...selfState });
          if (msg.data.roomId === selfState.roomId) {
            fire('player:joined', { ...msg.data });
          }
          emitOnline();
        } else if (msg.type === 'hello_ack') {
          const had = peers.has(msg.data.id);
          peers.set(msg.data.id, { ...msg.data });
          if (!had && msg.data.roomId === selfState.roomId) {
            fire('player:joined', { ...msg.data });
          }
          emitOnline();
        } else if (msg.type === 'bye') {
          const p = peers.get(msg.fromId);
          peers.delete(msg.fromId);
          if (p && p.roomId === selfState.roomId) fire('player:left', { id: msg.fromId });
          emitOnline();
        } else if (msg.type === 'room_change') {
          const p = msg.data.player;
          const prev = peers.get(p.id);
          const wasSame = prev && prev.roomId === selfState.roomId;
          peers.set(p.id, { ...p });
          const nowSame = p.roomId === selfState.roomId;
          if (wasSame && !nowSame) fire('player:left', { id: p.id });
          if (!wasSame && nowSame) fire('player:joined', { ...p });
          emitOnline();
        } else if (msg.type === 'move') {
          const p = peers.get(msg.fromId);
          if (p) {
            Object.assign(p, msg.data);
            if (p.roomId === selfState.roomId) fire('player:moved', { id: p.id, ...msg.data });
          }
        } else if (msg.type === 'chat') {
          if (msg.data.kind === 'whisper') {
            if (msg.data.targetId === selfState.id) fire('chat:message', msg.data);
          } else if (msg.data.roomId === selfState.roomId) {
            fire('chat:message', msg.data);
          }
        } else if (msg.type === 'emote') {
          if (msg.data.roomId === selfState.roomId) fire('player:emoted', msg.data);
        } else if (msg.type === 'houses_updated') {
          const db = loadDb();
          fire('world:houses', getAllHouses(db));
          if (selfState.roomId === `house:${msg.fromId}` && db.users[msg.fromId]) {
            const owner = db.users[msg.fromId];
            fire('house:updated', { ownerId: owner.id, ownerName: owner.nickname, ...owner.house });
          }
        } else if (msg.type === 'avatar_updated') {
          const p = peers.get(msg.data.id);
          if (p) {
            p.nickname = msg.data.nickname;
            p.avatar = msg.data.avatar;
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
        }
      };
    }

    setTimeout(() => {
      enterRoom(`house:${selfState.id}`, HOUSE_INTERIOR.spawnX, HOUSE_INTERIOR.spawnY);
      post('hello', { ...selfState });
    }, 30);

    const onUnload = () => post('bye', {});
    window.addEventListener('beforeunload', onUnload);

    return {
      on(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      emit(ev, payload) {
        if (ev === 'player:move') {
          selfState.x = payload.x;
          selfState.y = payload.y;
          selfState.dir = payload.dir;
          selfState.pose = payload.moving ? 'walk' : (selfState.pose === 'sit' ? 'sit' : 'idle');
          post('move', { x: selfState.x, y: selfState.y, dir: selfState.dir, pose: selfState.pose, seatId: selfState.seatId });
        } else if (ev === 'player:sit') {
          selfState.pose = payload.seatId ? 'sit' : 'idle';
          selfState.seatId = payload.seatId || null;
          if (payload.seatId) {
            selfState.x = payload.x;
            selfState.y = payload.y;
          }
          post('move', { x: selfState.x, y: selfState.y, dir: 'down', pose: selfState.pose, seatId: selfState.seatId });
        } else if (ev === 'room:exit_house') {
          const db = loadDb();
          let sx = 800;
          let sy = 660;
          if (selfState.roomId.startsWith('house:')) {
            const owner = db.users[selfState.roomId.slice('house:'.length)];
            if (owner) {
              const lot = getLotByIndex(owner.house.lotIndex);
              sx = lot.doorX;
              sy = lot.doorY;
            }
          }
          enterRoom('town', sx, sy);
        } else if (ev === 'room:enter_house') {
          const db = loadDb();
          const ownerId = sanitizeId((payload && payload.ownerId) || selfState.id);
          const owner = db.users[ownerId];
          if (!owner) {
            fire('notice', { message: '해당 주택을 찾을 수 없습니다.' });
            return;
          }
          if (owner.id === selfState.id || owner.house.isOpen || housePasses.has(owner.id)) {
            enterRoom(`house:${owner.id}`, HOUSE_INTERIOR.spawnX, HOUSE_INTERIOR.spawnY);
          } else {
            post('doorbell', { ownerId: owner.id, visitorName: selfState.nickname });
            fire('notice', { message: `${owner.nickname}님의 집 문이 잠겨 있어 초인종을 눌렀습니다.` });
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
          fire('world:houses', getAllHouses(db));
          fire('house:updated', { ownerId: u.id, ownerName: u.nickname, ...u.house });
          fire('notice', { message: '집 설정이 저장되었습니다.' });
          post('houses_updated', {});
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
                id: `w-${Date.now()}`,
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
          const msg = {
            id: `c-${Date.now()}`,
            kind: 'room',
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
          const db = loadDb();
          if (payload.scope === 'town') {
            fire('guestbook:list', { scope: 'town', entries: db.townGuestbook.slice(-30).reverse() });
          } else {
            const ownerId = sanitizeId(payload.ownerId);
            fire('guestbook:list', { scope: 'house', ownerId, entries: (db.houseGuestbooks[ownerId] || []).slice(-30).reverse() });
          }
        } else if (ev === 'guestbook:add') {
          const db = loadDb();
          const msg = String(payload.message || '').trim().slice(0, 120);
          if (!msg) return;
          const entry = {
            id: `gb-${Date.now()}`,
            authorId: selfState.id,
            authorName: selfState.nickname,
            message: msg,
            createdAt: new Date().toISOString()
          };
          if (payload.scope === 'town') {
            db.townGuestbook.push(entry);
            saveDb(db);
            fire('guestbook:list', { scope: 'town', entries: db.townGuestbook.slice(-30).reverse() });
          } else {
            const ownerId = sanitizeId(payload.ownerId);
            if (!Array.isArray(db.houseGuestbooks[ownerId])) db.houseGuestbooks[ownerId] = [];
            db.houseGuestbooks[ownerId].push(entry);
            saveDb(db);
            fire('guestbook:list', { scope: 'house', ownerId, entries: db.houseGuestbooks[ownerId].slice(-30).reverse() });
          }
        }
      },
      disconnect() {
        post('bye', {});
        window.removeEventListener('beforeunload', onUnload);
        if (channel) channel.close();
      }
    };
  }

  return { register, login, me, createSocket };
})();
