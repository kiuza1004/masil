'use strict';

const { TOWN_CONFIG, HOUSE_INTERIOR, PUBLIC_INTERIORS, clampPosition, distance } = require('./world');
const musicStats = require('../public/js/musicStats');
const adminHubStore = require('../public/js/adminHubStore');

const ALLOWED_EMOTES = new Set(['wave', 'heart', 'laugh', 'clap', 'coffee', 'wow']);
const RPS_CHOICES = new Set(['rock', 'paper', 'scissors']);

function resolveRps(a, b) {
  if (a === b) return 'draw';
  if (
    (a === 'rock' && b === 'scissors') ||
    (a === 'scissors' && b === 'paper') ||
    (a === 'paper' && b === 'rock')
  ) {
    return 'p1';
  }
  return 'p2';
}

function attachSocketHandlers(io, store) {
  // userId -> active player state
  const players = new Map();
  // userId -> socketId
  const userSockets = new Map();
  // gameId -> { id, roomId, p1, p2, choices: { [userId]: choice }, status, createdAt }
  const rpsGames = new Map();
  // key `${ownerId}:${visitorId}` -> expiry timestamp
  const housePasses = new Map();
  // 동네 전체 음악 방송 상태 (한 번에 1곡만 재생 + 타 아바타 1곡씩 예약)
  const townMusic = {
    rev: 0,
    current: null,
    queue: []
  };
  let townMusicTimer = null;

  function sanitizeSong(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const url = String(raw.url || '').trim();
    if (!/^https?:\/\//i.test(url)) return null;
    const title = String(raw.title || '제목 없음').trim().slice(0, 60) || '제목 없음';
    const id = String(raw.id || url).trim().slice(0, 120);
    return { id, title, url };
  }

  function serializeTownMusic() {
    const now = Date.now();
    const current = townMusic.current
      ? {
          ...townMusic.current,
          elapsedMs: Math.max(0, now - (Number(townMusic.current.startedAt) || now))
        }
      : null;
    return {
      rev: townMusic.rev,
      current,
      queue: townMusic.queue
    };
  }

  function broadcastTownMusic() {
    io.emit('music:state', serializeTownMusic());
  }

  function scheduleTownMusicSafetyTimer() {
    if (townMusicTimer) {
      clearTimeout(townMusicTimer);
      townMusicTimer = null;
    }
    if (!townMusic.current) return;
    const playId = townMusic.current.playId;
    const durMs = Math.max(8000, Math.min(900000, (Number(townMusic.current.durationSec) || 240) * 1000 + 3000));
    townMusicTimer = setTimeout(() => {
      if (townMusic.current && townMusic.current.playId === playId) {
        advanceTownMusic();
      }
    }, durMs);
  }

  function advanceTownMusic() {
    if (townMusic.queue.length > 0) {
      const next = townMusic.queue.shift();
      townMusic.current = {
        playId: `play-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        song: next.song,
        requestedById: next.requestedById,
        requestedByName: next.requestedByName,
        startedAt: Date.now(),
        durationSec: next.durationSec || 240
      };
      townMusic.rev += 1;
      scheduleTownMusicSafetyTimer();
      broadcastTownMusic();
      io.emit('chat:message', {
        id: `mus-${Date.now()}`,
        kind: 'system',
        message: `🎵 예약곡 재생: [${next.song.title}] (신청: ${next.requestedByName})`,
        timestamp: Date.now()
      });
    } else {
      townMusic.current = null;
      townMusic.rev += 1;
      if (townMusicTimer) {
        clearTimeout(townMusicTimer);
        townMusicTimer = null;
      }
      broadcastTownMusic();
    }
  }

  // 자정(00:00 KST) 일간·주간·월간 인기 차트 발표 타이머
  let lastAnnouncedKstDay = musicStats.getKstDateKey();
  const midnightStatsTimer = setInterval(() => {
    const now = Date.now();
    const kst = musicStats.toKstParts(now);
    if (kst.dateKey === lastAnnouncedKstDay) return;
    lastAnnouncedKstDay = kst.dateKey;

    const stats = musicStats.buildStatsSnapshot(store.getMusicLedger(), [], now);
    io.emit('music:ledger', store.getMusicLedger());

    const formatLeader = (period) => {
      const top = period.items && period.items[0];
      return top ? `1위 [${top.title}] (♥ ${top.hearts})` : '하트를 받은 곡 없음';
    };

    io.emit('chat:message', {
      id: `stat-d-${kst.dateKey}`,
      kind: 'system',
      message: `📊 [일간 음악 TOP 10 발표] ${stats.announced.daily.startKey} 기준 · ${formatLeader(stats.announced.daily)}`,
      timestamp: now
    });
    if (kst.dayOfWeek === 1) {
      io.emit('chat:message', {
        id: `stat-w-${kst.dateKey}`,
        kind: 'system',
        message: `📆 [주간 음악 TOP 10 발표] ${stats.announced.weekly.startKey}~${stats.announced.weekly.endKey} 기준 · ${formatLeader(stats.announced.weekly)}`,
        timestamp: now
      });
    }
    if (kst.day === 1) {
      io.emit('chat:message', {
        id: `stat-m-${kst.dateKey}`,
        kind: 'system',
        message: `🗓️ [월간 음악 TOP 10 발표] ${stats.announced.monthly.startKey.slice(0, 7)} 기준 · ${formatLeader(stats.announced.monthly)}`,
        timestamp: now
      });
    }
  }, 30000);
  if (typeof midnightStatsTimer.unref === 'function') midnightStatsTimer.unref();

  function getRoomPlayers(roomId) {
    const list = [];
    for (const p of players.values()) {
      if (p.roomId === roomId) {
        list.push(serializePlayer(p));
      }
    }
    return list;
  }

  function serializePlayer(p) {
    return {
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      roomId: p.roomId,
      x: p.x,
      y: p.y,
      dir: p.dir,
      pose: p.pose,
      seatId: p.seatId
    };
  }

  function getOnlineSummary() {
    return Array.from(players.values()).map((p) => ({
      id: p.id,
      nickname: p.nickname,
      roomId: p.roomId
    }));
  }

  function broadcastOnlineList() {
    io.emit('world:online', getOnlineSummary());
  }

  function broadcastHouses() {
    io.emit('world:houses', store.getAllHouses());
  }

  function grantHousePass(ownerId, visitorId) {
    housePasses.set(`${ownerId}:${visitorId}`, Date.now() + 10 * 60 * 1000);
  }

  function hasHousePass(ownerId, visitorId) {
    const exp = housePasses.get(`${ownerId}:${visitorId}`);
    if (!exp) return false;
    if (Date.now() > exp) {
      housePasses.delete(`${ownerId}:${visitorId}`);
      return false;
    }
    return true;
  }

  function switchRoom(socket, player, nextRoomId, spawnX, spawnY) {
    const prevRoomId = player.roomId;
    if (prevRoomId) {
      socket.leave(prevRoomId);
      io.to(prevRoomId).emit('player:left', { id: player.id });
    }

    const pos = clampPosition(nextRoomId, spawnX, spawnY);
    player.roomId = nextRoomId;
    player.x = pos.x;
    player.y = pos.y;
    player.dir = 'down';
    player.pose = 'idle';
    player.seatId = null;

    socket.join(nextRoomId);

    let houseMeta = null;
    if (nextRoomId.startsWith('house:')) {
      const ownerId = nextRoomId.slice('house:'.length);
      const owner = store.getUserById(ownerId);
      if (owner) {
        houseMeta = {
          ownerId: owner.id,
          ownerName: owner.nickname,
          ...owner.house
        };
      }
    }

    socket.emit('room:joined', {
      roomId: nextRoomId,
      self: serializePlayer(player),
      players: getRoomPlayers(nextRoomId),
      houses: store.getAllHouses(),
      houseMeta
    });

    socket.to(nextRoomId).emit('player:joined', serializePlayer(player));
    broadcastOnlineList();
  }

  io.on('connection', (socket) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    const user = store.getUserByToken(token);
    if (!user) {
      socket.emit('auth:error', { message: '인증 세션이 만료되었습니다. 다시 로그인해 주세요.' });
      socket.disconnect(true);
      return;
    }

    // 중복 접속 시 기존 연결 종료
    const existingSocketId = userSockets.get(user.id);
    if (existingSocketId && existingSocketId !== socket.id) {
      const prevSocket = io.sockets.sockets.get(existingSocketId);
      if (prevSocket) {
        prevSocket.emit('session:replaced', { message: '다른 기기에서 로그인하여 연결이 종료되었습니다.' });
        prevSocket.disconnect(true);
      }
    }

    userSockets.set(user.id, socket.id);

    const channelCode = adminHubStore.normalizeChannel(
      (socket.handshake.auth && socket.handshake.auth.channel) || 'masil-server'
    );

    const player = {
      id: user.id,
      nickname: user.nickname,
      role: user.role === 'admin' ? 'admin' : 'user',
      channel: channelCode,
      avatar: user.avatar,
      roomId: null,
      x: HOUSE_INTERIOR.spawnX,
      y: HOUSE_INTERIOR.spawnY,
      dir: 'down',
      pose: 'idle',
      seatId: null,
      lastMoveAt: 0,
      lastChatAt: 0
    };
    players.set(user.id, player);

    function syncServerRoomPresence() {
      const now = Date.now();
      const channelUsers = Array.from(players.values())
        .filter((p) => (p.channel || 'masil-server') === channelCode)
        .map((p) => ({ id: p.id, nickname: p.nickname, roomId: p.roomId || 'town', lastSeenAt: now }));
      store.recordAdminRoomPresence({
        channel: channelCode,
        activeUsers: channelUsers,
        houses: store.getAllHouses()
      });
      for (const [uid, p] of players.entries()) {
        if (!adminHubStore.isAdminUserId(uid)) continue;
        const sid = userSockets.get(uid);
        if (sid) {
          io.to(sid).emit('admin:hub_state', {
            ...store.getAdminHubView(uid, p.channel || channelCode),
            isPush: true
          });
        }
      }
    }

    function broadcastAdminHub(originSocketId, notifyChannel) {
      for (const [uid, p] of players.entries()) {
        const sid = userSockets.get(uid);
        if (!sid) continue;
        const isAdm = adminHubStore.isAdminUserId(uid);
        const sameCh = !notifyChannel || (p.channel || 'masil-server') === notifyChannel;
        if (!isAdm && !sameCh) continue;
        io.to(sid).emit('admin:hub_state', {
          ...store.getAdminHubView(uid, p.channel || channelCode),
          openModal: sid === originSocketId,
          isPush: sid !== originSocketId
        });
      }
    }

    // 최초 접속은 자신의 단독 주택 실내 공간에서 시작
    const homeRoomId = `house:${user.id}`;
    switchRoom(socket, player, homeRoomId, HOUSE_INTERIOR.spawnX, HOUSE_INTERIOR.spawnY);
    broadcastHouses();
    syncServerRoomPresence();
    socket.emit('admin:hub_state', { ...store.getAdminHubView(user.id, channelCode), isPush: true });
    socket.emit('music:state', serializeTownMusic());
    socket.emit('music:ledger', store.getMusicLedger());
    socket.broadcast.emit('chat:message', {
      id: `join-${Date.now()}-${user.id}`,
      kind: 'system',
      message: `👋 ${user.nickname}님이 마실에 접속했습니다!`,
      timestamp: Date.now()
    });

    // 이동 동기화
    socket.on('player:move', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const now = Date.now();
      if (now - player.lastMoveAt < 30) return;
      player.lastMoveAt = now;

      const pos = clampPosition(player.roomId, payload.x, payload.y);
      player.x = pos.x;
      player.y = pos.y;
      if (['up', 'down', 'left', 'right'].includes(payload.dir)) {
        player.dir = payload.dir;
      }
      if (player.pose === 'sit' && payload.moving) {
        player.pose = 'idle';
        player.seatId = null;
      } else if (payload.moving) {
        player.pose = 'walk';
      } else if (player.pose !== 'sit') {
        player.pose = 'idle';
      }

      socket.to(player.roomId).emit('player:moved', {
        id: player.id,
        x: player.x,
        y: player.y,
        dir: player.dir,
        pose: player.pose,
        seatId: player.seatId
      });
    });

    // 앉기/일어서기 상호작용
    socket.on('player:sit', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      if (payload.seatId) {
        const pos = clampPosition(player.roomId, payload.x, payload.y);
        player.x = pos.x;
        player.y = pos.y;
        player.pose = 'sit';
        player.seatId = String(payload.seatId).slice(0, 32);
        player.dir = 'down';
      } else {
        player.pose = 'idle';
        player.seatId = null;
      }
      io.to(player.roomId).emit('player:moved', {
        id: player.id,
        x: player.x,
        y: player.y,
        dir: player.dir,
        pose: player.pose,
        seatId: player.seatId
      });
    });

    // 집 밖 또는 공용 건물(운전교습소/오락실) 밖(단독 주택가 마을)으로 나가기
    socket.on('room:exit_house', () => {
      let spawnX = TOWN_CONFIG.spawnX;
      let spawnY = TOWN_CONFIG.spawnY;

      const publicBuilding = TOWN_CONFIG.buildings.find((b) => b.id === player.roomId && Number.isFinite(b.doorX));
      if (publicBuilding) {
        spawnX = publicBuilding.doorX;
        spawnY = publicBuilding.doorY;
      } else if (player.roomId && player.roomId.startsWith('house:')) {
        const ownerId = player.roomId.slice('house:'.length);
        const owner = store.getUserById(ownerId);
        if (owner && owner.house && owner.house.lot) {
          spawnX = owner.house.lot.doorX;
          spawnY = owner.house.lot.doorY;
        }
      }
      switchRoom(socket, player, 'town', spawnX, spawnY);
    });

    // 공용 건물(운전교습소, 오락실 등) 입장
    socket.on('room:enter_building', (payload) => {
      const buildingId = payload && payload.buildingId;
      const interior = PUBLIC_INTERIORS[buildingId];
      if (!interior) return;
      switchRoom(socket, player, buildingId, interior.spawnX, interior.spawnY);
    });

    // 운전교습소 운전연습 시작 알림
    socket.on('driving:practice_start', () => {
      if (player.roomId !== 'driving_school') return;
      io.to('driving_school').emit('player:emoted', {
        id: player.id,
        emote: 'wow',
        timestamp: Date.now()
      });
      io.to('driving_school').emit('chat:message', {
        id: `drv-${Date.now()}-${player.id}`,
        kind: 'system',
        message: `🚗 ${player.nickname}님이 운전연습 시뮬레이터에 탑승했습니다!`,
        timestamp: Date.now()
      });
    });

    // 오락실 게임기 실행 알림
    socket.on('arcade:play_start', (payload) => {
      if (player.roomId !== 'arcade') return;
      const label = String((payload && payload.label) || '게임기').slice(0, 24);
      io.to('arcade').emit('player:emoted', {
        id: player.id,
        emote: 'wow',
        timestamp: Date.now()
      });
      io.to('arcade').emit('chat:message', {
        id: `arc-${Date.now()}-${player.id}`,
        kind: 'system',
        message: `🕹️ ${player.nickname}님이 [${label}] 게임기를 시작했습니다!`,
        timestamp: Date.now()
      });
    });

    // 달빛 타로의 집 타로점 보기 알림
    socket.on('tarot:reading_start', () => {
      if (player.roomId !== 'tarot_house') return;
      io.to('tarot_house').emit('player:emoted', {
        id: player.id,
        emote: 'wow',
        timestamp: Date.now()
      });
      io.to('tarot_house').emit('chat:message', {
        id: `trt-${Date.now()}-${player.id}`,
        kind: 'system',
        message: `🔮 ${player.nickname}님이 달빛 타로 테이블에서 카드를 펼치기 시작했습니다!`,
        timestamp: Date.now()
      });
    });

    // 마실 수면방 수면 음악 감상 알림
    socket.on('sleep:listening_start', () => {
      if (player.roomId !== 'sleep_room') return;
      io.to('sleep_room').emit('player:emoted', {
        id: player.id,
        emote: 'heart',
        timestamp: Date.now()
      });
      io.to('sleep_room').emit('chat:message', {
        id: `slp-${Date.now()}-${player.id}`,
        kind: 'system',
        message: `🌙 ${player.nickname}님이 수면 음악 침대에서 편안한 숙면 사운드를 감상하기 시작했습니다.`,
        timestamp: Date.now()
      });
    });

    // 동네 전체 음악 방송 재생 / 예약 (한 번에 1곡 재생, 타 아바타 1곡씩 예약)
    function handleTownMusicRequest(payload) {
      const song = sanitizeSong(payload && payload.song);
      if (!song) {
        socket.emit('notice', { type: 'error', message: '유효하지 않은 음원 주소입니다.' });
        return;
      }
      if (store.isSongDeleted(song.id)) {
        socket.emit('notice', { type: 'warn', message: '관리자에 의해 삭제된 음악입니다.' });
        return;
      }
      const durationSec = Number.isFinite(Number(payload && payload.durationSec))
        ? Math.max(5, Math.min(900, Math.round(Number(payload.durationSec))))
        : 240;

      if (!townMusic.current) {
        townMusic.current = {
          playId: `play-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          song,
          requestedById: player.id,
          requestedByName: player.nickname,
          startedAt: Date.now(),
          durationSec
        };
        townMusic.rev += 1;
        scheduleTownMusicSafetyTimer();
        broadcastTownMusic();
        io.emit('chat:message', {
          id: `mus-${Date.now()}`,
          kind: 'system',
          message: `🎵 ${player.nickname}님이 동네 전체에 [${song.title}]을(를) 틀었습니다!`,
          timestamp: Date.now()
        });
        return;
      }

      if (townMusic.current.requestedById === player.id) {
        socket.emit('notice', {
          type: 'info',
          message: '현재 회원님이 신청한 곡이 재생 중입니다. 곡이 끝난 뒤 다시 예약할 수 있습니다.'
        });
        return;
      }

      if (townMusic.queue.some((q) => q.requestedById === player.id)) {
        socket.emit('notice', {
          type: 'info',
          message: '이미 예약곡 1곡이 등록되어 있습니다. (1인당 1곡씩 예약 가능)'
        });
        return;
      }

      townMusic.queue.push({
        queueId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        song,
        requestedById: player.id,
        requestedByName: player.nickname,
        durationSec,
        queuedAt: Date.now()
      });
      townMusic.rev += 1;
      broadcastTownMusic();
      io.emit('chat:message', {
        id: `musq-${Date.now()}`,
        kind: 'system',
        message: `📅 ${player.nickname}님이 동네 음악 [${song.title}]을(를) 예약했습니다! (대기 ${townMusic.queue.length}곡)`,
        timestamp: Date.now()
      });
    }

    socket.on('music:play_town', handleTownMusicRequest);
    socket.on('music:reserve_town', handleTownMusicRequest);

    socket.on('music:cancel_reserve', () => {
      const before = townMusic.queue.length;
      townMusic.queue = townMusic.queue.filter((q) => q.requestedById !== player.id);
      if (townMusic.queue.length !== before) {
        townMusic.rev += 1;
        broadcastTownMusic();
        socket.emit('notice', { type: 'info', message: '동네 음악 예약을 취소했습니다.' });
      }
    });

    socket.on('music:duration', (payload) => {
      if (!townMusic.current || !payload) return;
      if (townMusic.current.playId !== payload.playId) return;
      const sec = Number(payload.durationSec);
      if (Number.isFinite(sec) && sec >= 3 && sec <= 900) {
        townMusic.current.durationSec = Math.round(sec);
        scheduleTownMusicSafetyTimer();
      }
    });

    socket.on('music:ended', (payload) => {
      if (!townMusic.current || !payload) return;
      if (townMusic.current.playId !== payload.playId) return;
      const elapsed = Date.now() - townMusic.current.startedAt;
      if (townMusic.current.requestedById !== player.id && elapsed < 3000) return;
      advanceTownMusic();
    });

    socket.on('music:stop_town', () => {
      if (!townMusic.current) return;
      if (townMusic.current.requestedById !== player.id) {
        socket.emit('notice', { type: 'warn', message: '현재 곡을 재생 중인 주민만 중지할 수 있습니다.' });
        return;
      }
      advanceTownMusic();
    });

    socket.on('music:request_sync', () => {
      socket.emit('music:state', serializeTownMusic());
      socket.emit('music:ledger', store.getMusicLedger());
    });

    socket.on('music:give_heart', (payload) => {
      const song = sanitizeSong(payload && payload.song);
      if (!song) {
        socket.emit('notice', { type: 'error', message: '유효하지 않은 음악 정보입니다.' });
        return;
      }
      const result = store.giveMusicHeart({ userId: player.id, song });
      if (result.error) {
        socket.emit('notice', { type: 'info', message: result.error });
        return;
      }
      io.emit('music:ledger', result.ledger);
      socket.emit('notice', { type: 'success', message: `💖 [${result.vote.songTitle}]에 오늘의 하트를 보냈습니다!` });
    });

    socket.on('music:cancel_heart', (payload) => {
      const result = store.cancelMusicHeart({
        userId: player.id,
        dateKey: payload && payload.dateKey
      });
      if (result.error) {
        socket.emit('notice', { type: 'info', message: result.error });
        return;
      }
      io.emit('music:ledger', result.ledger);
      socket.emit('notice', {
        type: 'info',
        message: `💔 [${result.cancelledTitle}] 하트를 취소했습니다. 오늘 다른 곡을 다시 선택할 수 있습니다.`
      });
    });

    socket.on('music:delete_song', (payload) => {
      const rawSong = payload && payload.song;
      const result = store.deleteMusicSong({ userId: player.id, song: rawSong });
      if (result.error) {
        socket.emit('notice', { type: 'error', message: result.error });
        return;
      }
      const deletedId = result.deleted.songId;
      let stateChanged = false;
      const beforeLen = townMusic.queue.length;
      townMusic.queue = townMusic.queue.filter((q) => q.song && q.song.id !== deletedId);
      if (townMusic.queue.length !== beforeLen) stateChanged = true;

      if (townMusic.current && townMusic.current.song && townMusic.current.song.id === deletedId) {
        advanceTownMusic();
      } else if (stateChanged) {
        townMusic.rev += 1;
        broadcastTownMusic();
      }

      io.emit('music:ledger', result.ledger);
      io.emit('chat:message', {
        id: `del-${Date.now()}-${deletedId}`,
        kind: 'system',
        message: `🗑️ 관리자가 [${result.deleted.title}] 곡을 음악방에서 삭제했습니다.`,
        timestamp: Date.now()
      });
    });

    // 집으로 들어가기 (내 집 또는 이웃 집)
    socket.on('room:enter_house', (payload) => {
      const ownerId = store.sanitizeId(payload && payload.ownerId ? payload.ownerId : player.id);
      const owner = store.getUserById(ownerId);
      if (!owner) {
        socket.emit('notice', { type: 'error', message: '해당 주택을 찾을 수 없습니다.' });
        return;
      }

      const canEnter =
        owner.id === player.id ||
        owner.house.isOpen ||
        hasHousePass(owner.id, player.id);

      if (!canEnter) {
        // 잠긴 집이면 초인종 안내
        const ownerSocketId = userSockets.get(owner.id);
        if (ownerSocketId) {
          io.to(ownerSocketId).emit('house:doorbell', {
            visitorId: player.id,
            visitorName: player.nickname
          });
          socket.emit('notice', {
            type: 'info',
            message: `${owner.nickname}님의 집 문이 잠겨 있어 초인종을 눌렀습니다.`
          });
        } else {
          socket.emit('notice', {
            type: 'warn',
            message: `${owner.nickname}님의 집이 현재 비공개(잠금) 상태입니다.`
          });
        }
        return;
      }

      switchRoom(socket, player, `house:${owner.id}`, HOUSE_INTERIOR.spawnX, HOUSE_INTERIOR.spawnY);
    });

    // 초인종 응답 (집 주인이 방문 수락/거절)
    socket.on('house:doorbell_reply', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const visitorId = store.sanitizeId(payload.visitorId);
      const accept = Boolean(payload.accept);
      const visitorSocketId = userSockets.get(visitorId);
      const visitorPlayer = players.get(visitorId);
      if (!visitorSocketId || !visitorPlayer) return;

      if (accept) {
        grantHousePass(player.id, visitorId);
        const visitorSocket = io.sockets.sockets.get(visitorSocketId);
        if (visitorSocket) {
          visitorSocket.emit('notice', {
            type: 'success',
            message: `${player.nickname}님이 문을 열어주었습니다! 집 안으로 이동합니다.`
          });
          switchRoom(visitorSocket, visitorPlayer, `house:${player.id}`, HOUSE_INTERIOR.spawnX, HOUSE_INTERIOR.spawnY);
        }
      } else {
        io.to(visitorSocketId).emit('notice', {
          type: 'info',
          message: `${player.nickname}님이 지금은 방문이 어렵다고 전했습니다.`
        });
      }
    });

    // 다른 주민을 내 집으로 초대
    socket.on('house:invite', (payload) => {
      const targetId = store.sanitizeId(payload && payload.targetId);
      if (!targetId || targetId === player.id) return;
      const targetSocketId = userSockets.get(targetId);
      if (!targetSocketId) {
        socket.emit('notice', { type: 'warn', message: '상대방이 현재 오프라인입니다.' });
        return;
      }
      grantHousePass(player.id, targetId);
      io.to(targetSocketId).emit('house:invited', {
        ownerId: player.id,
        ownerName: player.nickname
      });
      socket.emit('notice', { type: 'info', message: `${targetId}님에게 집 초대장을 보냈습니다.` });
    });

    // 집 설정 변경 (잠금/공개, 집 이름, 지붕색, 벽지)
    socket.on('house:update', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const updated = store.updateHouse(player.id, payload);
      if (!updated) return;
      broadcastHouses();
      io.to(`house:${player.id}`).emit('house:updated', {
        ownerId: updated.id,
        ownerName: updated.nickname,
        ...updated.house
      });
      socket.emit('notice', { type: 'success', message: '집 설정이 저장되었습니다.' });
    });

    // 아바타 커스터마이징 변경
    socket.on('avatar:update', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const updated = store.updateAvatar(player.id, payload);
      if (!updated) return;
      player.nickname = updated.nickname;
      player.avatar = updated.avatar;
      io.to(player.roomId).emit('player:updated', serializePlayer(player));
      broadcastOnlineList();
      broadcastHouses();
      socket.emit('notice', { type: 'success', message: '아바타 외형이 업데이트되었습니다.' });
    });

    // 채팅 & 귓속말
    socket.on('chat:send', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const now = Date.now();
      if (now - player.lastChatAt < 250) return;
      player.lastChatAt = now;

      const rawText = String(payload.message || '').trim().slice(0, 140);
      if (!rawText) return;
      const scope = payload.scope === 'global' ? 'global' : 'room';

      // 귓속말 형식 지원: /w targetId 메시지 또는 payload.targetId 지정
      let targetId = payload.targetId ? store.sanitizeId(payload.targetId) : null;
      let text = rawText;

      if (!targetId && rawText.startsWith('/w ')) {
        const parts = rawText.slice(3).trim().split(/\s+/);
        if (parts.length >= 2) {
          targetId = store.sanitizeId(parts[0]);
          text = parts.slice(1).join(' ');
        }
      }

      if (targetId) {
        if (targetId === player.id) {
          socket.emit('notice', { type: 'info', message: '자기 자신에게는 귓속말을 보낼 수 없습니다.' });
          return;
        }
        const targetSocketId = userSockets.get(targetId);
        const targetPlayer = players.get(targetId);
        if (!targetSocketId || !targetPlayer) {
          socket.emit('notice', { type: 'warn', message: `'${targetId}'님은 현재 접속 중이 아닙니다.` });
          return;
        }
        const msg = {
          id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'whisper',
          senderId: player.id,
          senderName: player.nickname,
          targetId: targetPlayer.id,
          targetName: targetPlayer.nickname,
          message: text,
          timestamp: Date.now()
        };
        socket.emit('chat:message', msg);
        io.to(targetSocketId).emit('chat:message', msg);
        return;
      }

      const msg = {
        id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: scope === 'global' ? 'global' : 'room',
        roomId: player.roomId,
        senderId: player.id,
        senderName: player.nickname,
        message: text,
        timestamp: Date.now()
      };
      if (scope === 'global') {
        io.emit('chat:message', msg);
      } else {
        io.to(player.roomId).emit('chat:message', msg);
      }
    });

    // 이모티콘 감정 표현
    socket.on('player:emote', (payload) => {
      const emote = payload && payload.emote;
      if (!ALLOWED_EMOTES.has(emote)) return;
      io.to(player.roomId).emit('player:emoted', {
        id: player.id,
        emote,
        timestamp: Date.now()
      });
    });

    // 이웃과 인사(하이파이브) 상호작용
    socket.on('interact:greet', (payload) => {
      const targetId = store.sanitizeId(payload && payload.targetId);
      const target = players.get(targetId);
      if (!target || target.id === player.id || target.roomId !== player.roomId) return;

      if (distance(player.x, player.y, target.x, target.y) > 220) {
        socket.emit('notice', { type: 'info', message: '조금 더 가까이 다가가서 인사해 보세요!' });
        return;
      }

      io.to(player.roomId).emit('player:emoted', { id: player.id, emote: 'wave', timestamp: Date.now() });
      io.to(player.roomId).emit('player:emoted', { id: target.id, emote: 'heart', timestamp: Date.now() });
      io.to(player.roomId).emit('chat:message', {
        id: `sys-${Date.now()}`,
        kind: 'system',
        message: `👋 ${player.nickname}님과 ${target.nickname}님이 반갑게 인사했습니다!`,
        timestamp: Date.now()
      });
    });

    // 가위바위보 미니게임 신청
    socket.on('rps:challenge', (payload) => {
      const targetId = store.sanitizeId(payload && payload.targetId);
      const target = players.get(targetId);
      const targetSocketId = userSockets.get(targetId);
      if (!target || !targetSocketId || target.id === player.id) {
        socket.emit('notice', { type: 'warn', message: '상대방을 찾을 수 없습니다.' });
        return;
      }
      if (target.roomId !== player.roomId) {
        socket.emit('notice', { type: 'info', message: '같은 공간에 있는 이웃에게만 신청할 수 있습니다.' });
        return;
      }

      const gameId = `rps-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      rpsGames.set(gameId, {
        id: gameId,
        roomId: player.roomId,
        p1: { id: player.id, nickname: player.nickname },
        p2: { id: target.id, nickname: target.nickname },
        choices: {},
        status: 'pending',
        createdAt: Date.now()
      });

      io.to(targetSocketId).emit('rps:challenged', {
        gameId,
        fromId: player.id,
        fromName: player.nickname
      });
      socket.emit('notice', { type: 'info', message: `${target.nickname}님에게 가위바위보를 신청했습니다.` });
    });

    // 가위바위보 수락/거절
    socket.on('rps:respond', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const game = rpsGames.get(payload.gameId);
      if (!game || game.status !== 'pending' || game.p2.id !== player.id) return;

      const p1SocketId = userSockets.get(game.p1.id);
      if (!payload.accept) {
        rpsGames.delete(game.id);
        if (p1SocketId) {
          io.to(p1SocketId).emit('notice', { type: 'info', message: `${player.nickname}님이 가위바위보를 거절했습니다.` });
        }
        return;
      }

      game.status = 'playing';
      const startPayload = {
        gameId: game.id,
        p1: game.p1,
        p2: game.p2
      };
      if (p1SocketId) io.to(p1SocketId).emit('rps:started', startPayload);
      socket.emit('rps:started', startPayload);
    });

    // 가위바위보 패 선택
    socket.on('rps:pick', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const game = rpsGames.get(payload.gameId);
      if (!game || game.status !== 'playing') return;
      if (game.p1.id !== player.id && game.p2.id !== player.id) return;
      if (!RPS_CHOICES.has(payload.choice)) return;

      game.choices[player.id] = payload.choice;

      if (game.choices[game.p1.id] && game.choices[game.p2.id]) {
        const c1 = game.choices[game.p1.id];
        const c2 = game.choices[game.p2.id];
        const outcome = resolveRps(c1, c2);
        const winnerId = outcome === 'p1' ? game.p1.id : outcome === 'p2' ? game.p2.id : null;
        const winnerName = outcome === 'p1' ? game.p1.nickname : outcome === 'p2' ? game.p2.nickname : null;

        const resultPayload = {
          gameId: game.id,
          p1: { ...game.p1, choice: c1 },
          p2: { ...game.p2, choice: c2 },
          outcome,
          winnerId,
          winnerName
        };

        const p1SocketId = userSockets.get(game.p1.id);
        const p2SocketId = userSockets.get(game.p2.id);
        if (p1SocketId) io.to(p1SocketId).emit('rps:result', resultPayload);
        if (p2SocketId) io.to(p2SocketId).emit('rps:result', resultPayload);

        const choiceEmoji = { rock: '✊', paper: '🖐️', scissors: '✌️' };
        const summary = winnerName
          ? `🎮 가위바위보 결과: ${game.p1.nickname}(${choiceEmoji[c1]}) vs ${game.p2.nickname}(${choiceEmoji[c2]}) → ${winnerName}님 승리!`
          : `🎮 가위바위보 결과: ${game.p1.nickname}(${choiceEmoji[c1]}) vs ${game.p2.nickname}(${choiceEmoji[c2]}) → 무승부!`;

        io.to(game.roomId).emit('chat:message', {
          id: `rps-msg-${Date.now()}`,
          kind: 'system',
          message: summary,
          timestamp: Date.now()
        });
        if (winnerId) {
          io.to(game.roomId).emit('player:emoted', { id: winnerId, emote: 'clap', timestamp: Date.now() });
        }

        rpsGames.delete(game.id);
      }
    });

    function broadcastGuestbook(scope, targetId, originSocketId) {
      const roomName = scope === 'house' ? `house:${targetId}` : targetId;
      for (const [uid, p] of players.entries()) {
        if (p.roomId !== roomName) continue;
        const sid = userSockets.get(uid);
        if (!sid) continue;
        const view = store.getGuestbookView(scope, targetId, uid);
        if (view) io.to(sid).emit('guestbook:list', { ...view, openModal: sid === originSocketId, isPush: sid !== originSocketId });
      }
    }

    function broadcastTownBoard(originSocketId) {
      for (const uid of players.keys()) {
        const sid = userSockets.get(uid);
        if (!sid) continue;
        io.to(sid).emit('board:list', { ...store.getTownBoardView(uid), openModal: sid === originSocketId, isPush: sid !== originSocketId });
      }
    }

    // 방명록(집·이용시설 메모장) 조회/작성/권한 관리
    socket.on('guestbook:get', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      if (payload.scope === 'town') {
        socket.emit('board:list', { ...store.getTownBoardView(player.id), openModal: true });
        return;
      }
      const scope = payload.scope === 'facility' ? 'facility' : 'house';
      const targetId = scope === 'facility' ? payload.facilityId : store.sanitizeId(payload.ownerId);
      const view = store.getGuestbookView(scope, targetId, player.id);
      if (view) socket.emit('guestbook:list', { ...view, openModal: true });
    });

    socket.on('guestbook:add', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const scope = payload.scope === 'facility' ? 'facility' : 'house';
      const targetId = scope === 'facility' ? payload.facilityId : store.sanitizeId(payload.ownerId);
      const res = store.addGuestbookEntry(scope, targetId, player.id, payload);
      if (res.error) {
        socket.emit('notice', { message: res.error });
        return;
      }
      broadcastGuestbook(res.norm.kind, res.norm.targetId, socket.id);
    });

    socket.on('guestbook:manage', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const scope = payload.scope === 'facility' ? 'facility' : 'house';
      const targetId = scope === 'facility' ? payload.facilityId : store.sanitizeId(payload.ownerId);
      const res = store.manageGuestbook(scope, targetId, player.id, payload.action, payload);
      if (res.error) {
        socket.emit('notice', { message: res.error });
        return;
      }
      if (res.changed) {
        broadcastGuestbook(res.norm.kind, res.norm.targetId, socket.id);
      }
    });

    // 마을 공용 게시판 조회/글쓰기/댓글/관리자 관리
    socket.on('board:get', () => {
      socket.emit('board:list', { ...store.getTownBoardView(player.id), openModal: true });
    });

    socket.on('board:add_post', (payload) => {
      const res = store.addTownBoardPost(player.id, payload);
      if (res.error) {
        socket.emit('notice', { message: res.error });
        return;
      }
      broadcastTownBoard(socket.id);
    });

    socket.on('board:add_comment', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const res = store.addTownBoardComment(player.id, payload.postId, payload.content);
      if (res.error) {
        socket.emit('notice', { message: res.error });
        return;
      }
      broadcastTownBoard(socket.id);
    });

    socket.on('board:manage', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const res = store.manageTownBoard(player.id, payload.action, payload);
      if (res.error) {
        socket.emit('notice', { message: res.error });
        return;
      }
      if (res.changed) {
        broadcastTownBoard(socket.id);
      }
    });

    // 관리자 센터(개설 방 목록 조회) 및 관리자 방 의견·답변
    socket.on('admin:hub_get', (payload) => {
      syncServerRoomPresence();
      socket.emit('admin:hub_state', {
        ...store.getAdminHubView(player.id, channelCode),
        openModal: Boolean(payload && payload.openModal),
        initialTab: payload && payload.initialTab
      });
    });

    socket.on('admin:opinion_add', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const res = store.addAdminOpinion(player.id, {
        title: payload.title,
        content: payload.content,
        channel: channelCode,
        sourceRoomId: player.roomId || 'admin_room'
      });
      if (res.error) {
        socket.emit('notice', { message: res.error });
        return;
      }
      broadcastAdminHub(socket.id, channelCode);
      socket.emit('notice', { message: '💌 관리자에게 의견이 전달되었습니다!' });
      const adminSid = userSockets.get(adminHubStore.ADMIN_ID);
      if (adminSid && adminSid !== socket.id) {
        io.to(adminSid).emit('notice', {
          message: `💌 [${channelCode}] 방에서 ${player.nickname}님이 관리자 의견을 남겼습니다.`
        });
      }
    });

    socket.on('admin:opinion_reply', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const res = store.replyAdminOpinion(player.id, payload.opinionId, payload.content);
      if (res.error) {
        socket.emit('notice', { message: res.error });
        return;
      }
      broadcastAdminHub(socket.id, res.opinion.channel);
      socket.emit('notice', { message: '✅ 관리자 답변이 등록되었습니다.' });
      const authorSid = userSockets.get(res.opinion.authorId);
      if (authorSid && authorSid !== socket.id) {
        io.to(authorSid).emit('notice', {
          message: '👑 관리자가 남기신 의견에 답변을 등록했습니다! 관리자 방에서 확인해 보세요.'
        });
      }
    });

    socket.on('admin:opinion_delete', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      const res = store.deleteAdminOpinion(player.id, payload.opinionId);
      if (res.error) {
        socket.emit('notice', { message: res.error });
        return;
      }
      broadcastAdminHub(socket.id, null);
    });

    socket.on('disconnect', () => {
      // 이미 새 소켓으로 대체된 경우는 정리하지 않음
      if (userSockets.get(user.id) === socket.id) {
        userSockets.delete(user.id);
        players.delete(user.id);
        if (player.roomId) {
          io.to(player.roomId).emit('player:left', { id: player.id });
        }
        store.removeAdminRoomUser(channelCode, user.id);
        broadcastAdminHub(null, channelCode);
        broadcastOnlineList();
      }
    });
  });
}

module.exports = { attachSocketHandlers };
