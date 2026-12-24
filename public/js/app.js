'use strict';

(function () {
  const {
    TOWN_CONFIG,
    HOUSE_INTERIOR,
    DRIVING_SCHOOL_INTERIOR,
    DRIVING_SCHOOL_URL,
    ARCADE_INTERIOR,
    MUSIC_ROOM_INTERIOR,
    LIBRARY_INTERIOR,
    TAROT_HOUSE_INTERIOR,
    TAROT_HOUSE_URL,
    SLEEP_ROOM_INTERIOR,
    SLEEP_ROOM_URL,
    ADMIN_ROOM_INTERIOR,
    MUSIC_REPO_CONFIG,
    PUBLIC_INTERIORS,
    WALLPAPER_MAP,
    ROOF_PALETTE,
    HAIR_COLORS,
    SHIRT_COLORS,
    ACCESSORIES
  } = window.MasilWorld;
  const musicStats = window.MasilMusicStats;
  const manualData = window.MasilManual;
  const adminHubStore = window.MasilAdminHub;

  const TOKEN_KEY = 'masil_auth_token_v1';
  const SERVER_URL_KEY = 'masil_server_url_v1';
  const CHANNEL_KEY = 'masil_channel_code_v1';
  const ADMIN_PAT_KEY = 'masil_admin_gh_pat_v1';
  const STAT_ANNOUNCE_DAY_KEY = 'masil_stat_announced_day_v1';

  // DOM 요소
  const modeBadge = document.getElementById('modeBadge');
  const channelField = document.getElementById('channelField');
  const authChannelInput = document.getElementById('authChannel');
  const authScreen = document.getElementById('authScreen');
  const gameScreen = document.getElementById('gameScreen');
  const tabLogin = document.getElementById('tabLogin');
  const tabRegister = document.getElementById('tabRegister');
  const registerFields = document.getElementById('registerFields');
  const authForm = document.getElementById('authForm');
  const authIdInput = document.getElementById('authId');
  const authPwInput = document.getElementById('authPassword');
  const authNickInput = document.getElementById('authNickname');
  const authSubmitBtn = document.getElementById('authSubmitBtn');
  const authErrorEl = document.getElementById('authError');
  const avatarPreviewCanvas = document.getElementById('avatarPreviewCanvas');

  const worldCanvas = document.getElementById('worldCanvas');
  const locationTitle = document.getElementById('locationTitle');
  const locationSub = document.getElementById('locationSub');
  const onlineCountEl = document.getElementById('onlineCount');
  const btnNeighbors = document.getElementById('btnNeighbors');
  const btnMainManual = document.getElementById('btnMainManual');
  const btnAuthManual = document.getElementById('btnAuthManual');
  const btnProfile = document.getElementById('btnProfile');
  const btnLogout = document.getElementById('btnLogout');
  const btnExitHouse = document.getElementById('btnExitHouse');
  const btnGoHome = document.getElementById('btnGoHome');
  const btnDrivingPractice = document.getElementById('btnDrivingPractice');
  const btnArcadeDefense = document.getElementById('btnArcadeDefense');
  const btnArcadeFighter = document.getElementById('btnArcadeFighter');
  const btnMusicRoomOpen = document.getElementById('btnMusicRoomOpen');
  const btnLibraryOpen = document.getElementById('btnLibraryOpen');
  const btnTarotOpen = document.getElementById('btnTarotOpen');
  const btnSleepRoomOpen = document.getElementById('btnSleepRoomOpen');
  const btnAdminOpinion = document.getElementById('btnAdminOpinion');
  const btnAdminHub = document.getElementById('btnAdminHub');
  const btnTownBoardOpen = document.getElementById('btnTownBoardOpen');
  const btnRoomGuestbook = document.getElementById('btnRoomGuestbook');
  const btnRoomManual = document.getElementById('btnRoomManual');
  const btnHouseSettings = document.getElementById('btnHouseSettings');
  const btnContextAction = document.getElementById('btnContextAction');
  const musicMiniBar = document.getElementById('musicMiniBar');
  const toastStack = document.getElementById('toastStack');
  const chatLog = document.getElementById('chatLog');
  const chatForm = document.getElementById('chatForm');
  const chatInput = document.getElementById('chatInput');
  const btnToggleChat = document.getElementById('btnToggleChat');
  const btnChatScope = document.getElementById('btnChatScope');
  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalSheet = document.getElementById('modalSheet');

  // 앱 상태
  const state = {
    mode: 'detecting', // 'server' | 'standalone'
    serverBase: '',
    channelCode: localStorage.getItem(CHANNEL_KEY) || 'masil-public',
    transportStatus: 'local',
    chatScope: 'global', // 'global' | 'room'
    authMode: 'login',
    draftAvatar: {
      skin: '#f6d1b8',
      hair: HAIR_COLORS[0],
      shirt: SHIRT_COLORS[0],
      pants: '#3a4a63',
      accessory: 'none'
    },
    token: null,
    user: null,
    socket: null,
    roomId: null,
    houseMeta: null,
    houses: [],
    onlineUsers: [],
    players: new Map(),
    moveTarget: null,
    pendingExitHouse: false,
    pendingEnterHouseId: null,
    pendingEnterBuildingId: null,
    pendingDrivingPractice: false,
    pendingArcadeMachine: null,
    pendingMusicModal: false,
    pendingLibraryModal: false,
    pendingTarotModal: false,
    pendingSleepModal: false,
    pendingAdminDesk: false,
    pendingManualTarget: null,
    pendingBoardModal: false,
    pendingGuestbookTarget: null,
    adminHubModalOpen: false,
    adminHubTab: 'rooms',
    adminHubChannelFilter: 'all',
    adminHubStatusFilter: 'all',
    adminHubOnlineOnly: false,
    adminHubData: null,
    adminReplyingOpinionId: null,
    guestbookModalOpen: false,
    guestbookModalScopeKey: '',
    guestbookData: null,
    guestbookEditingId: null,
    boardModalOpen: false,
    boardData: null,
    boardView: 'list',
    boardActivePostId: null,
    boardEditingPostId: null,
    boardQuery: '',
    musicModalTab: 'solo', // 'solo' | 'town' | 'stats' | 'admin'
    statsViewMode: 'announced', // 'announced' | 'live'
    musicModalOpen: false,
    libraryModalOpen: false,
    libraryCategoryId: 'all',
    libraryQuery: '',
    libraryBookId: null,
    libraryFontSize: 15,
    libraryVoicePanelOpen: false,
    townMusic: { rev: 0, current: null, queue: [] },
    canvasDragging: false,
    selectedPlayerId: null,
    activeAction: null,
    activeRps: null,
    lastEmitAt: 0,
    animTick: 0,
    loopRunning: false
  };

  const joystick = window.MasilJoystick.createController(
    document.getElementById('joystickZone'),
    document.getElementById('joystickKnob')
  );
  const renderer = window.MasilRenderer.createRenderer(worldCanvas);
  const musicPlayer = window.MasilMusicPlayer.createPlayer({
    emitSocket(ev, payload) {
      if (state.socket) state.socket.emit(ev, payload);
    },
    onUpdate(snap) {
      state.townMusic = snap.townState;
      renderMusicMiniBar(snap);
      if (state.musicModalOpen) {
        renderMusicRoomModalContent(snap);
      }
    }
  });
  const libraryReader = window.MasilLibrary.createReader({
    onUpdate(snap) {
      if (state.libraryModalOpen) {
        renderLibraryModalContent(snap);
      }
    }
  });

  // ===== 유틸리티 =====
  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, durationMs) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    toastStack.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, durationMs || 3200);
  }

  function showPromptToast(message, onAccept, onDecline) {
    const el = document.createElement('div');
    el.className = 'toast toast-prompt';
    el.innerHTML = `
      <div>${escapeHtml(message)}</div>
      <div class="toast-prompt-actions">
        <button class="btn btn-primary btn-sm" data-act="yes" type="button">수락</button>
        <button class="btn btn-ghost btn-sm" data-act="no" type="button">거절</button>
      </div>
    `;
    const remove = () => {
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    el.querySelector('[data-act="yes"]').addEventListener('click', () => {
      remove();
      onAccept();
    });
    el.querySelector('[data-act="no"]').addEventListener('click', () => {
      remove();
      if (onDecline) onDecline();
    });
    toastStack.appendChild(el);
    setTimeout(remove, 15000);
  }

  function openModal(html, options) {
    state.guestbookModalOpen = false;
    state.boardModalOpen = false;
    state.adminHubModalOpen = false;
    modalSheet.classList.toggle('modal-wide', Boolean(options && options.wide));
    modalSheet.classList.toggle('tarot-modal-sheet', Boolean(options && options.tarotTheme));
    modalSheet.classList.toggle('sleep-modal-sheet', Boolean(options && options.sleepTheme));
    modalSheet.innerHTML = html;
    modalBackdrop.classList.remove('hidden');
    const closeBtn = modalSheet.querySelector('[data-close-modal]');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
  }

  function closeModal() {
    state.musicModalOpen = false;
    state.libraryModalOpen = false;
    state.guestbookModalOpen = false;
    state.guestbookModalScopeKey = '';
    state.guestbookEditingId = null;
    state.boardModalOpen = false;
    state.boardView = 'list';
    state.boardActivePostId = null;
    state.boardEditingPostId = null;
    state.adminHubModalOpen = false;
    state.adminReplyingOpinionId = null;
    libraryReader.stopReading();
    modalBackdrop.classList.add('hidden');
    modalSheet.classList.remove('modal-wide', 'tarot-modal-sheet', 'sleep-modal-sheet');
    modalSheet.innerHTML = '';
  }

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  // ===== 회원가입 아바타 미리보기 =====
  function renderAuthAvatarPreview() {
    const ctx = avatarPreviewCanvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    window.MasilRenderer.drawAvatarSprite(ctx, 64, 86, state.draftAvatar, { scale: 1.75 });
  }

  function initAuthSwatches() {
    const hairRow = document.getElementById('swatchHair');
    HAIR_COLORS.forEach((color) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn' + (state.draftAvatar.hair === color ? ' active' : '');
      btn.style.background = color;
      btn.addEventListener('click', () => {
        state.draftAvatar.hair = color;
        hairRow.querySelectorAll('.swatch-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderAuthAvatarPreview();
      });
      hairRow.appendChild(btn);
    });

    const shirtRow = document.getElementById('swatchShirt');
    SHIRT_COLORS.forEach((color) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn' + (state.draftAvatar.shirt === color ? ' active' : '');
      btn.style.background = color;
      btn.addEventListener('click', () => {
        state.draftAvatar.shirt = color;
        shirtRow.querySelectorAll('.swatch-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderAuthAvatarPreview();
      });
      shirtRow.appendChild(btn);
    });

    const accRow = document.getElementById('swatchAcc');
    ACCESSORIES.forEach((acc) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'acc-btn' + (state.draftAvatar.accessory === acc.id ? ' active' : '');
      btn.textContent = acc.label;
      btn.addEventListener('click', () => {
        state.draftAvatar.accessory = acc.id;
        accRow.querySelectorAll('.acc-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderAuthAvatarPreview();
      });
      accRow.appendChild(btn);
    });

    renderAuthAvatarPreview();
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    authErrorEl.textContent = '';
    tabLogin.classList.toggle('active', mode === 'login');
    tabRegister.classList.toggle('active', mode === 'register');
    registerFields.classList.toggle('hidden', mode !== 'register');
    authSubmitBtn.textContent = mode === 'login' ? '입장하기' : '내 집 배정받고 입주하기';
  }

  tabLogin.addEventListener('click', () => setAuthMode('login'));
  tabRegister.addEventListener('click', () => setAuthMode('register'));

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    authErrorEl.textContent = '';

    const payload = {
      id: authIdInput.value.trim(),
      password: authPwInput.value
    };
    if (state.authMode === 'register') {
      payload.nickname = authNickInput.value.trim() || payload.id;
      payload.avatar = state.draftAvatar;
    }

    if (state.mode === 'standalone') {
      const ch = (authChannelInput && authChannelInput.value.trim()) || 'masil-public';
      state.channelCode = ch;
      localStorage.setItem(CHANNEL_KEY, ch);

      const result = state.authMode === 'register'
        ? window.MasilStandalone.register(payload)
        : window.MasilStandalone.login(payload);
      if (result.error) {
        authErrorEl.textContent = result.error;
        return;
      }
      sessionStorage.setItem(TOKEN_KEY, result.token);
      enterWorld(result.token, result.user);
      return;
    }

    const endpoint = state.authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
    try {
      const res = await fetch(`${state.serverBase}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        authErrorEl.textContent = data.error || '요청 처리에 실패했습니다.';
        return;
      }
      localStorage.setItem(TOKEN_KEY, data.token);
      enterWorld(data.token, data.user);
    } catch (_) {
      authErrorEl.textContent = '서버에 연결할 수 없습니다.';
    }
  });

  // ===== 월드 진입 & 소켓 연결 =====
  function enterWorld(token, user) {
    state.token = token;
    state.user = user;
    authScreen.classList.add('hidden');
    gameScreen.classList.remove('hidden');
    renderer.resize();

    if (state.socket) {
      state.socket.disconnect();
    }

    musicPlayer.setUser(user.id);
    musicPlayer.fetchCatalog(false);

    const socket = state.mode === 'standalone'
      ? window.MasilStandalone.createSocket(token, state.channelCode)
      : window.io(state.serverBase || undefined, { auth: { token, channel: state.channelCode } });
    state.socket = socket;

    socket.on('transport:status', ({ status }) => {
      state.transportStatus = status;
      updateRoomHud();
      if (status === 'connected' && state.musicModalOpen) {
        socket.emit('music:request_sync');
      }
      if (state.musicModalOpen) {
        renderMusicRoomModalContent(musicPlayer.getSnapshot());
      }
    });

    socket.on('auth:error', (data) => {
      showToast(data.message || '인증이 만료되었습니다.');
      logout();
    });

    socket.on('session:replaced', (data) => {
      alert(data.message || '다른 기기에서 로그인되었습니다.');
      logout();
    });

    socket.on('room:joined', (data) => {
      state.roomId = data.roomId;
      state.houses = data.houses || [];
      state.houseMeta = data.houseMeta || null;
      state.moveTarget = null;
      state.pendingExitHouse = false;
      state.pendingEnterHouseId = null;
      state.pendingEnterBuildingId = null;
      state.pendingDrivingPractice = false;
      state.pendingArcadeMachine = null;
      state.pendingMusicModal = false;
      state.pendingLibraryModal = false;
      state.pendingTarotModal = false;
      state.pendingSleepModal = false;
      state.pendingAdminDesk = false;
      state.pendingManualTarget = null;
      state.selectedPlayerId = null;
      state.players.clear();

      (data.players || []).forEach((p) => {
        const publicRoom = PUBLIC_INTERIORS[data.roomId];
        const defaultX = data.roomId === 'town'
          ? TOWN_CONFIG.spawnX
          : (publicRoom ? publicRoom.spawnX : HOUSE_INTERIOR.spawnX);
        const defaultY = data.roomId === 'town'
          ? TOWN_CONFIG.spawnY
          : (publicRoom ? publicRoom.spawnY : HOUSE_INTERIOR.spawnY);
        const safeX = Number.isFinite(Number(p.x)) ? Number(p.x) : defaultX;
        const safeY = Number.isFinite(Number(p.y)) ? Number(p.y) : defaultY;
        state.players.set(p.id, {
          ...p,
          x: safeX,
          y: safeY,
          renderX: safeX,
          renderY: safeY,
          bubble: null,
          emote: null
        });
      });

      const self = state.players.get(state.user.id);
      if (self) {
        renderer.snapCamera(self.renderX, self.renderY);
      }

      updateRoomHud();
      let where = '';
      if (data.roomId === 'town') {
        where = '단독 주택가 도시에 나왔습니다! 조이스틱 또는 화면 터치로 이동하세요.';
      } else if (data.roomId === 'driving_school') {
        where = '🚗 마실 운전교습소에 입장했습니다! 시뮬레이터를 탭하거나 상단 [운전연습 시작]을 누르세요.';
      } else if (data.roomId === 'arcade') {
        where = '🕹️ 마실 오락실에 입장했습니다! [디펜스게임] 또는 [모션 격투기게임] 게임기를 선택하세요.';
      } else if (data.roomId === 'music_room') {
        where = '🎵 마실 음악방에 입장했습니다! 주크박스를 탭하거나 상단 [음악 선곡·재생]을 누르세요.';
      } else if (data.roomId === 'library') {
        where = '📚 마실 도서관에 입장했습니다! 열람대를 탭하거나 상단 [도서 열람·읽기]를 누르세요.';
      } else if (data.roomId === 'tarot_house') {
        where = '🔮 달빛 타로의 집에 입장했습니다! 신비의 타로 테이블을 탭하거나 상단 [타로점 보기]를 누르세요.';
      } else if (data.roomId === 'sleep_room') {
        where = '🌙 마실 수면방에 입장했습니다! 수면 침대를 탭하거나 상단 [수면 음악 듣기]를 눌러 편안히 쉬세요.';
      } else if (data.roomId === 'admin_room') {
        where = '👑 마실 관리자 방에 입장했습니다! 중앙 의견함 데스크를 탭하거나 상단 [관리자에게 한마디]를 누르세요.';
      } else {
        where = `${(data.houseMeta && data.houseMeta.title) || '내 집'}에 입장했습니다. 아래 문으로 나가면 도시로 이동해요.`;
      }
      appendChatItem({ kind: 'system', message: `📍 ${where}` });
    });

    socket.on('player:joined', (p) => {
      const safeX = Number.isFinite(Number(p.x)) ? Number(p.x) : 360;
      const safeY = Number.isFinite(Number(p.y)) ? Number(p.y) : 360;
      state.players.set(p.id, {
        ...p,
        x: safeX,
        y: safeY,
        renderX: safeX,
        renderY: safeY,
        bubble: null,
        emote: null
      });
      if (p.id !== state.user.id) {
        appendChatItem({ kind: 'system', message: `✨ ${p.nickname}님이 이 공간에 들어왔습니다.` });
      }
    });

    socket.on('player:left', ({ id }) => {
      const target = state.players.get(id);
      if (target && id !== state.user.id) {
        appendChatItem({ kind: 'system', message: `👋 ${target.nickname}님이 이동했습니다.` });
      }
      state.players.delete(id);
      if (state.selectedPlayerId === id) state.selectedPlayerId = null;
    });

    socket.on('player:moved', (p) => {
      const existing = state.players.get(p.id);
      if (!existing) return;
      if (p.id === state.user.id && p.pose !== 'sit') return;
      if (Number.isFinite(Number(p.x))) existing.x = Number(p.x);
      if (Number.isFinite(Number(p.y))) existing.y = Number(p.y);
      existing.dir = p.dir;
      existing.pose = p.pose;
      existing.seatId = p.seatId;
    });

    socket.on('player:updated', (p) => {
      const existing = state.players.get(p.id);
      if (existing) {
        existing.nickname = p.nickname;
        existing.avatar = p.avatar;
      }
      if (p.id === state.user.id) {
        state.user.nickname = p.nickname;
        state.user.avatar = p.avatar;
      }
    });

    socket.on('world:houses', (houses) => {
      state.houses = houses || [];
      const myHouse = state.houses.find((h) => h.ownerId === state.user.id);
      if (myHouse) state.user.house = myHouse;
    });

    socket.on('house:updated', (meta) => {
      if (state.roomId === `house:${meta.ownerId}`) {
        state.houseMeta = meta;
        updateRoomHud();
      }
    });

    socket.on('world:online', (list) => {
      state.onlineUsers = list || [];
      onlineCountEl.textContent = String(state.onlineUsers.length);
      updateRoomHud();
    });

    socket.on('chat:message', (msg) => {
      appendChatItem(msg);
      if ((msg.kind === 'room' || msg.kind === 'global') && msg.senderId) {
        const sender = state.players.get(msg.senderId);
        if (sender) {
          sender.bubble = { text: msg.message, expiresAt: Date.now() + 6000 };
        }
      }
    });

    socket.on('player:emoted', ({ id, emote }) => {
      const target = state.players.get(id);
      if (target) {
        target.emote = { type: emote, expiresAt: Date.now() + 2800 };
      }
    });

    socket.on('notice', ({ message }) => {
      if (message) showToast(message);
    });

    // 초인종 수신 (잠긴 집일 때 방문 요청)
    socket.on('house:doorbell', ({ visitorId, visitorName }) => {
      showPromptToast(
        `🔔 ${visitorName}님이 초인종을 눌렀습니다. 문을 열어줄까요?`,
        () => socket.emit('house:doorbell_reply', { visitorId, accept: true }),
        () => socket.emit('house:doorbell_reply', { visitorId, accept: false })
      );
    });

    // 이웃 집 초대 수신
    socket.on('house:invited', ({ ownerId, ownerName }) => {
      showPromptToast(
        `💌 ${ownerName}님이 집으로 초대했습니다. 지금 방문할까요?`,
        () => socket.emit('room:enter_house', { ownerId }),
        () => {}
      );
    });

    // 가위바위보 신청 수신
    socket.on('rps:challenged', ({ gameId, fromName }) => {
      showPromptToast(
        `🎮 ${fromName}님이 가위바위보를 신청했습니다!`,
        () => socket.emit('rps:respond', { gameId, accept: true }),
        () => socket.emit('rps:respond', { gameId, accept: false })
      );
    });

    socket.on('rps:started', (game) => {
      state.activeRps = { ...game, myChoice: null };
      openRpsModal();
    });

    socket.on('rps:result', (res) => {
      state.activeRps = null;
      const mapEmoji = { rock: '✊ 바위', paper: '🖐️ 보', scissors: '✌️ 가위' };
      const title = res.winnerId
        ? (res.winnerId === state.user.id ? '🎉 승리했습니다!' : `${res.winnerName}님 승리!`)
        : '🤝 무승부입니다!';
      openModal(`
        <div class="modal-header">
          <h3>🎮 가위바위보 결과</h3>
          <button class="modal-close" data-close-modal type="button">✕</button>
        </div>
        <p style="text-align:center;font-size:18px;font-weight:800;margin:8px 0 12px;">${escapeHtml(title)}</p>
        <div class="list-stack" style="margin-bottom:14px;">
          <div class="list-card">
            <span class="list-card-title">${escapeHtml(res.p1.nickname)}</span>
            <span>${mapEmoji[res.p1.choice]}</span>
          </div>
          <div class="list-card">
            <span class="list-card-title">${escapeHtml(res.p2.nickname)}</span>
            <span>${mapEmoji[res.p2.choice]}</span>
          </div>
        </div>
        <button class="btn btn-primary btn-full" data-close-modal type="button">확인</button>
      `);
    });

    function isTypingInModal() {
      const el = document.activeElement;
      return Boolean(el && modalSheet.contains(el) && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'));
    }

    socket.on('guestbook:list', (data) => {
      if (!data) return;
      state.guestbookData = data;
      const matchesOpen = state.guestbookModalOpen && state.guestbookModalScopeKey && data.scopeKey === state.guestbookModalScopeKey;
      if (data.openModal) {
        renderGuestbookModal(data);
      } else if (matchesOpen && !isTypingInModal()) {
        renderGuestbookModal(data);
      }
    });

    socket.on('board:list', (data) => {
      if (!data) return;
      state.boardData = data;
      if (data.openModal) {
        renderTownBoardModal(data);
      } else if (state.boardModalOpen && !isTypingInModal()) {
        renderTownBoardModal(data);
      }
    });

    socket.on('admin:hub_state', (data) => {
      if (!data) return;
      state.adminHubData = data;
      updateAdminHubBadge();
      if (data.openModal) {
        if (data.initialTab === 'rooms' || data.initialTab === 'opinions') {
          state.adminHubTab = data.initialTab;
        }
        renderAdminHubModal(data);
      } else if (state.adminHubModalOpen && !isTypingInModal()) {
        renderAdminHubModal(data);
      }
    });

    socket.on('music:state', (musicState) => {
      musicPlayer.handleTownMusicState(musicState);
    });

    socket.on('music:ledger', (ledger) => {
      musicPlayer.handleMusicLedger(ledger);
    });

    checkMidnightStatsRollover();

    if (!state.loopRunning) {
      state.loopRunning = true;
      requestAnimationFrame(gameLoop);
    }
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (state.socket) {
      state.socket.disconnect();
      state.socket = null;
    }
    state.token = null;
    state.user = null;
    state.roomId = null;
    state.houseMeta = null;
    state.houses = [];
    state.onlineUsers = [];
    state.townMusic = { rev: 0, current: null, queue: [] };
    state.moveTarget = null;
    state.activeAction = null;
    state.selectedPlayerId = null;
    state.musicModalTab = 'solo';
    state.statsViewMode = 'announced';
    state.guestbookData = null;
    state.boardData = null;
    state.adminHubData = null;
    state.adminHubModalOpen = false;
    state.adminReplyingOpinionId = null;
    state.pendingBoardModal = false;
    state.pendingGuestbookTarget = null;
    state.players.clear();
    musicPlayer.resetOnLogout();
    if (musicMiniBar) {
      musicMiniBar.classList.add('hidden');
      musicMiniBar.innerHTML = '';
    }
    closeModal();
    gameScreen.classList.add('hidden');
    authScreen.classList.remove('hidden');
  }

  function updateRoomHud() {
    if (!state.user || !state.roomId) return;
    const isTown = state.roomId === 'town';
    const isDrivingSchool = state.roomId === 'driving_school';
    const isArcade = state.roomId === 'arcade';
    const isMusicRoom = state.roomId === 'music_room';
    const isLibrary = state.roomId === 'library';
    const isTarotHouse = state.roomId === 'tarot_house';
    const isSleepRoom = state.roomId === 'sleep_room';
    const isAdminRoom = state.roomId === 'admin_room';
    const isAdminHouse = state.roomId === 'house:kss_admin';
    const isMyHouse = state.roomId === `house:${state.user.id}`;
    const isAdminUser = Boolean(state.user && (state.user.role === 'admin' || state.user.id === (musicStats && musicStats.ADMIN_ID)));

    btnExitHouse.classList.toggle('hidden', isTown);
    btnGoHome.classList.toggle('hidden', isMyHouse);
    btnDrivingPractice.classList.toggle('hidden', !isDrivingSchool);
    if (btnArcadeDefense) btnArcadeDefense.classList.toggle('hidden', !isArcade);
    if (btnArcadeFighter) btnArcadeFighter.classList.toggle('hidden', !isArcade);
    if (btnMusicRoomOpen) btnMusicRoomOpen.classList.toggle('hidden', !isMusicRoom);
    if (btnLibraryOpen) btnLibraryOpen.classList.toggle('hidden', !isLibrary);
    if (btnTarotOpen) btnTarotOpen.classList.toggle('hidden', !isTarotHouse);
    if (btnSleepRoomOpen) btnSleepRoomOpen.classList.toggle('hidden', !isSleepRoom);
    if (btnAdminOpinion) btnAdminOpinion.classList.toggle('hidden', !(isAdminRoom || isAdminHouse));
    if (btnAdminHub) {
      btnAdminHub.classList.toggle('hidden', !isAdminUser);
      updateAdminHubBadge();
    }
    if (btnTownBoardOpen) btnTownBoardOpen.classList.toggle('hidden', !isTown);
    if (btnRoomGuestbook) btnRoomGuestbook.classList.toggle('hidden', isTown);
    if (btnRoomManual) btnRoomManual.textContent = isTown ? '📖 마을 설명서' : '📖 방 설명서';
    btnHouseSettings.classList.toggle('hidden', !isMyHouse);

    const netBaseTag = state.mode === 'server'
      ? '🟢 서버'
      : (state.transportStatus === 'connected' ? '🟢 온라인' : '🟡 연결 중');
    const netTag = isAdminUser ? `${netBaseTag} · 👑 관리자` : netBaseTag;
    const townPeerCount = state.onlineUsers.filter((u) => u.id !== state.user.id && u.roomId === 'town').length;

    if (isTown) {
      locationTitle.textContent = '🌳 마실 단독 주택가 도시';
      locationSub.textContent = `${netTag} · 7대 공용시설 · 중앙공원`;
    } else if (isDrivingSchool) {
      locationTitle.textContent = '🚗 마실 운전교습소';
      locationSub.textContent = `${netTag} · Motion Driver 1 운전연습장`;
    } else if (isArcade) {
      locationTitle.textContent = '🕹️ 마실 오락실';
      locationSub.textContent = `${netTag} · 디펜스게임 · 모션 격투기게임`;
    } else if (isMusicRoom) {
      locationTitle.textContent = '🎵 마실 음악방';
      locationSub.textContent = `${netTag} · 혼자 순차듣기 · 동네 방송`;
    } else if (isLibrary) {
      locationTitle.textContent = '📚 마실 도서관';
      locationSub.textContent = `${netTag} · 14개 분야 274편 · 텍스트 & 음성 읽기`;
    } else if (isTarotHouse) {
      locationTitle.textContent = '🔮 달빛 타로의 집';
      locationSub.textContent = `${netTag} · 오늘의 운세 · 신비한 타로점`;
    } else if (isSleepRoom) {
      locationTitle.textContent = '🌙 마실 수면방';
      locationSub.textContent = `${netTag} · Anti Cool Jam 숙면 음악 라운지`;
    } else if (isAdminRoom) {
      locationTitle.textContent = '👑 마실 관리자 방';
      locationSub.textContent = `${netTag} · 주민 의견함 · 관리자 운영실`;
    } else {
      const meta = state.houseMeta || {};
      const lockBadge = meta.isOpen ? '🔓 열림' : '🔒 잠김';
      const townHint = townPeerCount > 0 ? ` · 도시에 이웃 ${townPeerCount}명` : '';
      locationTitle.textContent = `🏡 ${meta.title || '단독 주택'}`;
      locationSub.textContent = `${netTag} · ${lockBadge}${townHint}`;
    }
  }

  // ===== 채팅 =====
  function appendChatItem(msg) {
    const el = document.createElement('div');
    if (msg.kind === 'system') {
      el.className = 'chat-item-system';
      el.textContent = msg.message;
    } else if (msg.kind === 'whisper') {
      el.className = 'chat-item-whisper';
      const prefix = msg.senderId === state.user.id
        ? `[귓속말 → ${msg.targetName}]`
        : `[귓속말 ← ${msg.senderName}]`;
      el.textContent = `${prefix} ${msg.message}`;
    } else if (msg.kind === 'global') {
      el.className = 'chat-item-global';
      const CHAT_ROOM_TAGS = {
        town: '도시',
        driving_school: '교습소',
        sleep_room: '수면방',
        arcade: '오락실',
        music_room: '음악방',
        library: '도서관',
        tarot_house: '타로집',
        admin_room: '관리실'
      };
      const roomTag = CHAT_ROOM_TAGS[msg.roomId] || '집';
      el.textContent = `[전체·${roomTag}] ${msg.senderName}: ${msg.message}`;
    } else {
      el.textContent = `${msg.senderName}: ${msg.message}`;
    }
    chatLog.appendChild(el);
    while (chatLog.children.length > 40) {
      chatLog.removeChild(chatLog.firstChild);
    }
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text || !state.socket) return;
    state.socket.emit('chat:send', { message: text, scope: state.chatScope });
    chatInput.value = '';
  });

  btnToggleChat.addEventListener('click', () => {
    chatLog.classList.toggle('collapsed');
  });

  if (btnChatScope) {
    btnChatScope.addEventListener('click', () => {
      state.chatScope = state.chatScope === 'global' ? 'room' : 'global';
      btnChatScope.textContent = state.chatScope === 'global' ? '📢 전체' : '💬 공간';
      btnChatScope.classList.toggle('room-only', state.chatScope !== 'global');
      showToast(
        state.chatScope === 'global'
          ? '📢 동네 전체 채팅 모드 (집 안과 도시 모두 대화 전달)'
          : '💬 현재 공간 채팅 모드 (같은 공간 주민에게만 전달)',
        2200
      );
    });
  }

  // ===== 버튼 핸들러 =====
  btnExitHouse.addEventListener('click', () => {
    if (state.socket) state.socket.emit('room:exit_house');
  });

  btnGoHome.addEventListener('click', () => {
    if (state.socket && state.user) {
      state.socket.emit('room:enter_house', { ownerId: state.user.id });
    }
  });

  if (btnDrivingPractice) {
    btnDrivingPractice.addEventListener('click', openDrivingPracticeModal);
  }
  if (btnArcadeDefense) {
    btnArcadeDefense.addEventListener('click', () => openArcadeMachineById('arcade_defense'));
  }
  if (btnArcadeFighter) {
    btnArcadeFighter.addEventListener('click', () => openArcadeMachineById('arcade_fighter'));
  }
  if (btnMusicRoomOpen) {
    btnMusicRoomOpen.addEventListener('click', openMusicRoomModal);
  }
  function openCurrentRoomGuestbook() {
    if (!state.socket || !state.roomId) return;
    state.guestbookEditingId = null;
    if (state.roomId.startsWith('house:')) {
      const ownerId = state.roomId.slice('house:'.length);
      state.socket.emit('guestbook:get', { scope: 'house', ownerId });
    } else if (PUBLIC_INTERIORS[state.roomId]) {
      state.socket.emit('guestbook:get', { scope: 'facility', facilityId: state.roomId });
    }
  }

  function openTownBoardModal() {
    if (!state.socket) return;
    state.boardView = 'list';
    state.boardActivePostId = null;
    state.boardEditingPostId = null;
    state.boardQuery = '';
    state.socket.emit('board:get');
  }

  if (btnLibraryOpen) {
    btnLibraryOpen.addEventListener('click', openLibraryModal);
  }
  if (btnTarotOpen) {
    btnTarotOpen.addEventListener('click', openTarotModal);
  }
  if (btnSleepRoomOpen) {
    btnSleepRoomOpen.addEventListener('click', openSleepRoomModal);
  }
  if (btnAdminOpinion) {
    btnAdminOpinion.addEventListener('click', () => openAdminHubModal('opinions'));
  }
  if (btnAdminHub) {
    btnAdminHub.addEventListener('click', () => openAdminHubModal('rooms'));
  }
  if (btnTownBoardOpen) {
    btnTownBoardOpen.addEventListener('click', openTownBoardModal);
  }
  if (btnRoomGuestbook) {
    btnRoomGuestbook.addEventListener('click', openCurrentRoomGuestbook);
  }
  if (btnRoomManual) {
    btnRoomManual.addEventListener('click', () => openManualModal('current'));
  }
  if (btnMainManual) {
    btnMainManual.addEventListener('click', () => openManualModal('main'));
  }
  if (btnAuthManual) {
    btnAuthManual.addEventListener('click', () => openManualModal('main'));
  }

  btnLogout.addEventListener('click', logout);

  document.querySelectorAll('.emote-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.socket) {
        state.socket.emit('player:emote', { emote: btn.dataset.emote });
      }
    });
  });

  btnNeighbors.addEventListener('click', openNeighborsModal);
  btnHouseSettings.addEventListener('click', openHouseSettingsModal);
  btnProfile.addEventListener('click', openProfileModal);

  btnContextAction.addEventListener('click', () => {
    const act = state.activeAction;
    if (!act || !state.socket) return;

    if (act.type === 'exit_house') {
      state.socket.emit('room:exit_house');
    } else if (act.type === 'enter_house') {
      state.socket.emit('room:enter_house', { ownerId: act.houseOwnerId });
    } else if (act.type === 'enter_building') {
      state.socket.emit('room:enter_building', { buildingId: act.buildingId });
    } else if (act.type === 'driving_practice') {
      openDrivingPracticeModal();
    } else if (act.type === 'arcade_game') {
      openArcadeMachineById(act.objectId);
    } else if (act.type === 'music_jukebox') {
      openMusicRoomModal();
    } else if (act.type === 'library_kiosk') {
      openLibraryModal();
    } else if (act.type === 'tarot_table') {
      openTarotModal();
    } else if (act.type === 'sleep_pod') {
      openSleepRoomModal();
    } else if (act.type === 'admin_desk') {
      openAdminHubModal('opinions');
    } else if (act.type === 'room_manual') {
      openManualModal(state.roomId || 'main');
    } else if (act.type === 'board') {
      openTownBoardModal();
    } else if (act.type === 'guestbook') {
      openCurrentRoomGuestbook();
    } else if (act.type === 'sit') {
      const self = state.players.get(state.user.id);
      if (self && self.pose === 'sit') {
        self.pose = 'idle';
        self.seatId = null;
        state.socket.emit('player:sit', { seatId: null });
      } else if (self) {
        self.x = act.x;
        self.y = act.y;
        self.renderX = act.x;
        self.renderY = act.y;
        self.pose = 'sit';
        self.seatId = act.objectId;
        state.moveTarget = null;
        state.socket.emit('player:sit', { seatId: act.objectId, x: act.x, y: act.y });
      }
    } else if (act.type === 'player') {
      const target = state.players.get(act.playerId);
      if (target) openPlayerInteractionModal(target);
    }
  });

  // ===== 캔버스 탭 / 드래그: 아바타 선택 / 주택 선택 / 문 나가기 / 이동 =====
  worldCanvas.addEventListener('pointerdown', (e) => {
    if (!state.user || !state.roomId) return;
    const worldPos = renderer.screenToWorld(e.clientX, e.clientY);

    // 1. 다른 아바타를 탭했는지 확인
    for (const p of state.players.values()) {
      if (p.id === state.user.id) continue;
      if (Math.hypot(p.renderX - worldPos.x, (p.renderY - 10) - worldPos.y) <= 36) {
        state.selectedPlayerId = p.id;
        state.pendingExitHouse = false;
        state.pendingEnterHouseId = null;
        state.pendingEnterBuildingId = null;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = false;
        state.pendingLibraryModal = false;
        state.pendingTarotModal = false;
        state.pendingSleepModal = false;
        state.pendingAdminDesk = false;
        state.pendingManualTarget = null;
        state.pendingBoardModal = false;
        state.pendingGuestbookTarget = null;
        openPlayerInteractionModal(p);
        return;
      }
    }

    // 2. 실내(집/운전교습소/오락실/음악방)에서 현관문을 탭하면 문으로 걸어가서 자동 퇴장
    if (state.roomId.startsWith('house:') || PUBLIC_INTERIORS[state.roomId]) {
      const interior = PUBLIC_INTERIORS[state.roomId] || HOUSE_INTERIOR;
      const door = interior.exitDoor;
      if (Math.hypot(worldPos.x - door.x, worldPos.y - door.y) <= 72) {
        state.selectedPlayerId = null;
        state.pendingExitHouse = true;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = false;
        state.pendingLibraryModal = false;
        state.pendingTarotModal = false;
        state.pendingSleepModal = false;
        state.pendingAdminDesk = false;
        state.pendingManualTarget = null;
        state.pendingBoardModal = false;
        state.pendingGuestbookTarget = null;
        state.moveTarget = { x: door.x, y: door.y - 12 };
        return;
      }
    }

    // 2-1. 운전교습소 안에서 운전연습 시뮬레이터를 탭하면 이동 후 자동 실행
    if (state.roomId === 'driving_school') {
      for (const obj of DRIVING_SCHOOL_INTERIOR.objects) {
        if (obj.type === 'simulator' && Math.hypot(worldPos.x - obj.x, worldPos.y - obj.y) <= 84) {
          state.selectedPlayerId = null;
          state.pendingExitHouse = false;
          state.pendingDrivingPractice = true;
          state.pendingArcadeMachine = null;
          state.pendingMusicModal = false;
          state.pendingLibraryModal = false;
          state.pendingTarotModal = false;
          state.pendingSleepModal = false;
          state.pendingManualTarget = null;
          state.moveTarget = { x: obj.x, y: obj.y + 42 };
          showToast(`${obj.label}로 이동해 운전연습을 시작합니다.`, 1800);
          return;
        }
      }
    }

    // 2-2. 오락실 안에서 게임기(디펜스게임 / 모션 격투기게임)를 탭하면 이동 후 자동 실행
    if (state.roomId === 'arcade') {
      for (const obj of ARCADE_INTERIOR.objects) {
        if (obj.type === 'arcade_machine' && Math.hypot(worldPos.x - obj.x, worldPos.y - obj.y) <= 88) {
          state.selectedPlayerId = null;
          state.pendingExitHouse = false;
          state.pendingDrivingPractice = false;
          state.pendingArcadeMachine = obj.id;
          state.pendingMusicModal = false;
          state.pendingLibraryModal = false;
          state.pendingTarotModal = false;
          state.pendingSleepModal = false;
          state.pendingManualTarget = null;
          state.moveTarget = { x: obj.x, y: obj.y + 48 };
          showToast(`🕹️ [${obj.label}] 게임기로 이동합니다.`, 1800);
          return;
        }
      }
    }

    // 2-3. 음악방 안에서 주크박스를 탭하면 이동 후 자동 선곡 창 열기
    if (state.roomId === 'music_room') {
      const jb = MUSIC_ROOM_INTERIOR.objects.find((o) => o.type === 'jukebox');
      if (jb && Math.hypot(worldPos.x - jb.x, worldPos.y - jb.y) <= 92) {
        state.selectedPlayerId = null;
        state.pendingExitHouse = false;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = true;
        state.pendingLibraryModal = false;
        state.pendingTarotModal = false;
        state.pendingSleepModal = false;
        state.pendingManualTarget = null;
        state.moveTarget = { x: jb.x, y: jb.y + 48 };
        showToast('🎵 마실 주크박스로 이동합니다.', 1800);
        return;
      }
    }

    // 2-4. 도서관 안에서 열람대를 탭하면 이동 후 자동 도서 목록 열기
    if (state.roomId === 'library') {
      const kiosk = LIBRARY_INTERIOR.objects.find((o) => o.type === 'library_kiosk');
      if (kiosk && Math.hypot(worldPos.x - kiosk.x, worldPos.y - kiosk.y) <= 92) {
        state.selectedPlayerId = null;
        state.pendingExitHouse = false;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = false;
        state.pendingLibraryModal = true;
        state.pendingTarotModal = false;
        state.pendingSleepModal = false;
        state.pendingManualTarget = null;
        state.moveTarget = { x: kiosk.x, y: kiosk.y + 48 };
        showToast('📚 도서 열람대로 이동합니다.', 1800);
        return;
      }
    }

    // 2-4b. 달빛 타로의 집 안에서 타로 테이블을 탭하면 이동 후 자동 타로점 열기
    if (state.roomId === 'tarot_house') {
      const table = TAROT_HOUSE_INTERIOR.objects.find((o) => o.type === 'tarot_table');
      if (table && Math.hypot(worldPos.x - table.x, worldPos.y - table.y) <= 92) {
        state.selectedPlayerId = null;
        state.pendingExitHouse = false;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = false;
        state.pendingLibraryModal = false;
        state.pendingTarotModal = true;
        state.pendingSleepModal = false;
        state.pendingManualTarget = null;
        state.moveTarget = { x: table.x, y: table.y + 48 };
        showToast('🔮 신비의 타로 테이블로 이동합니다.', 1800);
        return;
      }
    }

    // 2-4c. 수면방 안에서 수면 침대를 탭하면 이동 후 자동 수면 음악 열기
    if (state.roomId === 'sleep_room') {
      const pod = SLEEP_ROOM_INTERIOR.objects.find((o) => o.type === 'sleep_pod');
      if (pod && Math.hypot(worldPos.x - pod.x, worldPos.y - pod.y) <= 92) {
        state.selectedPlayerId = null;
        state.pendingExitHouse = false;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = false;
        state.pendingLibraryModal = false;
        state.pendingTarotModal = false;
        state.pendingSleepModal = true;
        state.pendingAdminDesk = false;
        state.pendingManualTarget = null;
        state.moveTarget = { x: pod.x, y: pod.y + 48 };
        showToast('🌙 수면 음악 침대로 이동합니다.', 1800);
        return;
      }
    }

    // 2-4d. 관리자 방 안에서 의견함 데스크를 탭하면 이동 후 자동 열기
    if (state.roomId === 'admin_room') {
      const desk = ADMIN_ROOM_INTERIOR.objects.find((o) => o.type === 'admin_desk');
      if (desk && Math.hypot(worldPos.x - desk.x, worldPos.y - desk.y) <= 92) {
        state.selectedPlayerId = null;
        state.pendingExitHouse = false;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = false;
        state.pendingLibraryModal = false;
        state.pendingTarotModal = false;
        state.pendingSleepModal = false;
        state.pendingAdminDesk = true;
        state.pendingManualTarget = null;
        state.moveTarget = { x: desk.x, y: desk.y + 48 };
        showToast('💌 관리자 의견함 데스크로 이동합니다.', 1800);
        return;
      }
    }

    // 2-5. 집 또는 이용시설 내 방명록 테이블 / 설명서 거치대를 탭하면 이동 후 자동 열기
    if (state.roomId.startsWith('house:') || PUBLIC_INTERIORS[state.roomId]) {
      const interior = PUBLIC_INTERIORS[state.roomId] || HOUSE_INTERIOR;
      const man = (interior.objects || []).find((o) => o.type === 'room_manual');
      if (man && Math.hypot(worldPos.x - man.x, worldPos.y - man.y) <= 72) {
        const self = state.players.get(state.user.id);
        state.selectedPlayerId = null;
        state.pendingExitHouse = false;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = false;
        state.pendingLibraryModal = false;
        state.pendingTarotModal = false;
        state.pendingSleepModal = false;
        state.pendingBoardModal = false;
        state.pendingGuestbookTarget = null;
        if (self && Math.hypot(self.x - man.x, self.y - man.y) < man.interactRadius) {
          openManualModal(state.roomId);
        } else {
          state.pendingManualTarget = state.roomId;
          state.moveTarget = { x: man.x, y: Math.min(interior.walkBounds.maxY, man.y + 42) };
          showToast(`📖 ${man.label}로 이동합니다.`, 1800);
        }
        return;
      }
      const gb = (interior.objects || []).find((o) => o.type === 'guestbook');
      if (gb && Math.hypot(worldPos.x - gb.x, worldPos.y - gb.y) <= 72) {
        const self = state.players.get(state.user.id);
        state.selectedPlayerId = null;
        state.pendingExitHouse = false;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = false;
        state.pendingLibraryModal = false;
        state.pendingTarotModal = false;
        state.pendingSleepModal = false;
        state.pendingManualTarget = null;
        state.pendingBoardModal = false;
        if (self && Math.hypot(self.x - gb.x, self.y - gb.y) < gb.interactRadius) {
          openCurrentRoomGuestbook();
        } else {
          state.pendingGuestbookTarget = { objectId: gb.id };
          state.moveTarget = { x: gb.x, y: Math.min(interior.walkBounds.maxY, gb.y + 42) };
          showToast(`📝 ${gb.label}으로 이동합니다.`, 1800);
        }
        return;
      }
    }

    // 3. 마을에서 공용 건물, 설명서 거치대, 마을 게시판, 또는 주택 대문/건물을 탭한 경우
    if (state.roomId === 'town') {
      const manObj = TOWN_CONFIG.objects.find((o) => o.type === 'room_manual');
      if (manObj && Math.hypot(worldPos.x - manObj.x, worldPos.y - manObj.y) <= 68) {
        const self = state.players.get(state.user.id);
        state.pendingExitHouse = false;
        state.pendingEnterHouseId = null;
        state.pendingEnterBuildingId = null;
        state.pendingGuestbookTarget = null;
        state.pendingBoardModal = false;
        if (self && Math.hypot(self.x - manObj.x, self.y - manObj.y) < manObj.interactRadius) {
          openManualModal('town');
        } else {
          state.pendingManualTarget = 'town';
          state.moveTarget = { x: manObj.x, y: manObj.y + 44 };
          showToast('📖 가상공간 사용설명서로 이동합니다.', 1800);
        }
        return;
      }
      const boardObj = TOWN_CONFIG.objects.find((o) => o.type === 'board');
      if (boardObj && Math.hypot(worldPos.x - boardObj.x, worldPos.y - boardObj.y) <= 68) {
        const self = state.players.get(state.user.id);
        state.pendingExitHouse = false;
        state.pendingEnterHouseId = null;
        state.pendingEnterBuildingId = null;
        state.pendingGuestbookTarget = null;
        state.pendingManualTarget = null;
        if (self && Math.hypot(self.x - boardObj.x, self.y - boardObj.y) < boardObj.interactRadius) {
          openTownBoardModal();
        } else {
          state.pendingBoardModal = true;
          state.moveTarget = { x: boardObj.x, y: boardObj.y + 44 };
          showToast('📋 마을 게시판으로 이동합니다.', 1800);
        }
        return;
      }
      for (const b of TOWN_CONFIG.buildings) {
        if (!PUBLIC_INTERIORS[b.id]) continue;
        const padBottom = b.type === 'driving_school' ? 160 : (b.type === 'sleep_room' ? 38 : 64);
        if (
          worldPos.x >= b.x - 14 && worldPos.x <= b.x + b.width + 14 &&
          worldPos.y >= b.y - 10 && worldPos.y <= b.y + b.height + padBottom
        ) {
          state.pendingExitHouse = false;
          state.pendingEnterHouseId = null;
          state.pendingEnterBuildingId = b.id;
          state.moveTarget = { x: b.doorX, y: b.doorY };
          showToast(`${b.label} 입구로 이동합니다.`, 1800);
          return;
        }
      }

      for (const h of state.houses) {
        const lot = h.lot;
        if (
          worldPos.x >= lot.x && worldPos.x <= lot.x + lot.width &&
          worldPos.y >= lot.y && worldPos.y <= lot.y + lot.height
        ) {
          state.pendingExitHouse = false;
          state.pendingEnterBuildingId = null;
          state.pendingEnterHouseId = h.ownerId;
          state.moveTarget = { x: lot.doorX, y: lot.doorY };
          showToast(`${h.title} 대문으로 이동합니다.`, 1800);
          return;
        }
      }
    }

    // 4. 빈 공간 탭/드래그 -> 해당 좌표로 이동
    state.selectedPlayerId = null;
    state.pendingExitHouse = false;
    state.pendingEnterHouseId = null;
    state.pendingEnterBuildingId = null;
    state.pendingDrivingPractice = false;
    state.pendingArcadeMachine = null;
    state.pendingMusicModal = false;
    state.pendingLibraryModal = false;
    state.pendingTarotModal = false;
    state.pendingSleepModal = false;
    state.pendingAdminDesk = false;
    state.pendingManualTarget = null;
    state.pendingBoardModal = false;
    state.pendingGuestbookTarget = null;
    state.canvasDragging = true;
    state.moveTarget = clampLocal(worldPos.x, worldPos.y);
  });

  worldCanvas.addEventListener('pointermove', (e) => {
    if (!state.canvasDragging || !state.user || !state.roomId) return;
    const worldPos = renderer.screenToWorld(e.clientX, e.clientY);
    state.moveTarget = clampLocal(worldPos.x, worldPos.y);
  });

  window.addEventListener('pointerup', () => {
    state.canvasDragging = false;
  });
  window.addEventListener('pointercancel', () => {
    state.canvasDragging = false;
  });

  // ===== 모달들 =====
  function openPlayerInteractionModal(target) {
    openModal(`
      <div class="modal-header">
        <h3>🙂 ${escapeHtml(target.nickname)} (@${escapeHtml(target.id)})</h3>
        <button class="modal-close" data-close-modal type="button">✕</button>
      </div>
      <div class="list-stack">
        <button class="btn btn-primary btn-full" id="actGreet" type="button">👋 반갑게 인사하기</button>
        <button class="btn btn-accent btn-full" id="actRps" type="button">🎮 가위바위보 미니게임 신청</button>
        <button class="btn btn-ghost btn-full" id="actWhisper" type="button">💬 귓속말 보내기</button>
        <button class="btn btn-ghost btn-full" id="actInvite" type="button">💌 우리 집으로 초대하기</button>
        <button class="btn btn-ghost btn-full" id="actVisit" type="button">🏡 ${escapeHtml(target.nickname)}님 집 방문하기</button>
      </div>
    `);

    document.getElementById('actGreet').addEventListener('click', () => {
      state.socket.emit('interact:greet', { targetId: target.id });
      closeModal();
    });
    document.getElementById('actRps').addEventListener('click', () => {
      state.socket.emit('rps:challenge', { targetId: target.id });
      closeModal();
    });
    document.getElementById('actWhisper').addEventListener('click', () => {
      closeModal();
      chatInput.value = `/w ${target.id} `;
      chatInput.focus();
    });
    document.getElementById('actInvite').addEventListener('click', () => {
      state.socket.emit('house:invite', { targetId: target.id });
      closeModal();
    });
    document.getElementById('actVisit').addEventListener('click', () => {
      state.socket.emit('room:enter_house', { ownerId: target.id });
      closeModal();
    });
  }

  function openExternalAppModal(title, url, hintText, options) {
    openModal(`
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <div class="driving-modal-actions">
          <a class="driving-modal-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">↗ 새 창 열기</a>
          <button class="modal-close" data-close-modal type="button">✕</button>
        </div>
      </div>
      <iframe
        class="driving-app-frame"
        src="${escapeHtml(url)}"
        title="${escapeHtml(title)}"
        allow="camera; microphone; accelerometer; gyroscope; autoplay; fullscreen"
        allowfullscreen
      ></iframe>
      <p class="external-app-hint">
        ${escapeHtml(hintText)}
      </p>
    `, {
      wide: true,
      tarotTheme: Boolean(options && options.tarotTheme),
      sleepTheme: Boolean(options && options.sleepTheme)
    });
  }

  function openTarotModal() {
    if (state.roomId !== 'tarot_house') {
      showToast('달빛 타로의 집 안에서만 타로점을 볼 수 있습니다.');
      return;
    }
    if (state.socket) {
      state.socket.emit('tarot:reading_start');
    }
    openExternalAppModal(
      '🔮 달빛 타로의 집 · TarotMate',
      TAROT_HOUSE_URL,
      '오늘의 운세와 타로 카드를 뽑아보세요. 전체화면으로 보려면 오른쪽 위 [↗ 새 창 열기]를 누르세요.',
      { tarotTheme: true }
    );
  }

  function openSleepRoomModal() {
    if (state.roomId !== 'sleep_room') {
      showToast('마실 수면방 안에서만 수면 음악을 실행할 수 있습니다.');
      return;
    }
    if (state.socket) {
      state.socket.emit('sleep:listening_start');
    }
    openExternalAppModal(
      '🌙 마실 수면방 · 편안한 수면 음악 (Anti Cool Jam)',
      SLEEP_ROOM_URL,
      '편안한 수면 음악을 들으며 쉬어보세요. 화면을 끄거나 크게 감상하려면 오른쪽 위 [↗ 새 창 열기]를 누르세요.',
      { sleepTheme: true }
    );
  }

  function openManualModal(initialTarget) {
    if (!manualData) return;
    const currentRoomKey = state.roomId ? manualData.getRoomManualKey(state.roomId) : 'main';
    let activeKey = initialTarget === 'current'
      ? currentRoomKey
      : (initialTarget === 'main'
        ? 'main'
        : (initialTarget ? manualData.getRoomManualKey(initialTarget) : currentRoomKey));
    if (!activeKey) activeKey = 'main';

    const SHORT_LABELS = {
      town: '🌳 도시·공원',
      house: '🏡 내 집',
      admin_room: '👑 관리자 방',
      sleep_room: '🌙 수면방',
      tarot_house: '🔮 타로의 집',
      library: '📚 도서관',
      music_room: '🎵 음악방',
      driving_school: '🚗 운전교습소',
      arcade: '🕹️ 오락실'
    };

    function renderManual() {
      const isMainTab = activeKey === 'main';
      const roomDoc = !isMainTab ? manualData.getManualForRoom(activeKey) : null;
      const hasCurrentRoom = Boolean(state.roomId);

      const pillsHtml = manualData.ROOM_ORDER.map((k) => {
        const isCurrent = hasCurrentRoom && k === currentRoomKey;
        const label = SHORT_LABELS[k] || k;
        return `<button class="manual-room-pill ${activeKey === k ? 'active' : ''}" data-manual-key="${escapeHtml(k)}" type="button">${escapeHtml(label)}${isCurrent ? ' (현재)' : ''}</button>`;
      }).join('');

      let bodyHtml = '';
      if (isMainTab) {
        const m = manualData.MAIN_MANUAL;
        const sectionsHtml = m.sections.map((sec) => `
          <div class="manual-section-card">
            <h4>${escapeHtml(sec.heading)}</h4>
            <ul class="manual-step-list">
              ${sec.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
            </ul>
          </div>
        `).join('');
        bodyHtml = `
          <div class="manual-hero">
            <div class="manual-hero-title">${escapeHtml(m.icon)} ${escapeHtml(m.title)}</div>
            <div class="manual-hero-sub">${escapeHtml(m.subtitle)}</div>
            <p class="manual-hero-desc">${escapeHtml(m.summary)}</p>
          </div>
          ${sectionsHtml}
        `;
      } else {
        const r = roomDoc;
        bodyHtml = `
          <div class="manual-hero">
            <div class="manual-hero-title">${escapeHtml(r.icon)} ${escapeHtml(r.title)}</div>
            <div class="manual-hero-sub">${escapeHtml(r.subtitle)}</div>
            <p class="manual-hero-desc">${escapeHtml(r.summary)}</p>
          </div>
          <div class="manual-section-card">
            <h4>📌 이 방 이용 방법</h4>
            <ol class="manual-step-list">
              ${r.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
            </ol>
          </div>
          ${r.tips && r.tips.length > 0 ? `
            <div class="manual-tip-box">
              <strong>💡 알아두면 좋은 팁</strong><br>
              ${r.tips.map((t) => `• ${escapeHtml(t)}`).join('<br>')}
            </div>
          ` : ''}
        `;
      }

      openModal(`
        <div class="modal-header">
          <h3>📖 마실 사용설명서</h3>
          <button class="modal-close" data-close-modal type="button">✕</button>
        </div>
        <div class="manual-tabs">
          <button class="manual-tab-btn ${isMainTab ? 'active' : ''}" data-manual-key="main" type="button">🏡 가상공간 전체 사용법</button>
          ${hasCurrentRoom ? `<button class="manual-tab-btn ${activeKey === currentRoomKey ? 'active' : ''}" data-manual-key="${escapeHtml(currentRoomKey)}" type="button">📍 현재 방 설명서</button>` : ''}
        </div>
        <div class="manual-room-pills" aria-label="방별 설명서 선택">
          ${pillsHtml}
        </div>
        <div class="manual-body">
          ${bodyHtml}
        </div>
      `, { wide: true });

      modalSheet.querySelectorAll('[data-manual-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeKey = btn.dataset.manualKey || 'main';
          renderManual();
        });
      });
    }

    renderManual();
  }

  // ===== 관리자 센터 (개설된 방 목록) & 관리자 방 의견함·답변 =====
  function formatAdminShortTime(val) {
    if (!val) return '';
    const d = typeof val === 'number' ? new Date(val) : new Date(String(val));
    if (Number.isNaN(d.getTime())) return '';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}/${dd} ${hh}:${mi}`;
  }

  function formatInteriorRoomLabel(roomId) {
    const MAP = {
      town: '도시',
      library: '도서관',
      music_room: '음악방',
      sleep_room: '수면방',
      tarot_house: '타로의 집',
      admin_room: '관리자 방',
      driving_school: '운전교습소',
      arcade: '오락실'
    };
    if (MAP[roomId]) return MAP[roomId];
    if (roomId && String(roomId).startsWith('house:')) {
      return `${String(roomId).slice(6)}의 집`;
    }
    return '실내';
  }

  function updateAdminHubBadge() {
    if (!btnAdminHub) return;
    const sum = state.adminHubData && state.adminHubData.summary;
    if (sum && sum.unansweredOpinions > 0) {
      btnAdminHub.textContent = `👑 관리자 센터 (미답변 ${sum.unansweredOpinions})`;
    } else if (sum && sum.totalRooms > 0) {
      btnAdminHub.textContent = `👑 관리자 센터 (방 ${sum.totalRooms})`;
    } else {
      btnAdminHub.textContent = '👑 관리자 센터';
    }
  }

  function switchStandaloneChannel(nextChannel) {
    if (state.mode !== 'standalone' || !state.token || !state.user) return;
    const clean = adminHubStore ? adminHubStore.normalizeChannel(nextChannel) : String(nextChannel || '').trim();
    if (!clean || clean === state.channelCode) return;
    state.channelCode = clean;
    localStorage.setItem(CHANNEL_KEY, clean);
    if (authChannelInput) authChannelInput.value = clean;
    closeModal();
    enterWorld(state.token, state.user);
    showToast(`🚪 [${clean}] 방(채널)으로 이동했습니다.`, 2600);
  }

  function openAdminHubModal(preferredTab) {
    if (!state.socket || !state.user) return;
    const isAdminUser = Boolean(state.user.role === 'admin' || state.user.id === (musicStats && musicStats.ADMIN_ID));
    state.adminHubTab = isAdminUser ? (preferredTab === 'opinions' ? 'opinions' : 'rooms') : 'opinions';
    state.adminHubModalOpen = true;
    state.adminReplyingOpinionId = null;
    state.socket.emit('admin:hub_get', { openModal: true, initialTab: state.adminHubTab });
    if (state.adminHubData) {
      renderAdminHubModal(state.adminHubData);
    }
  }

  function renderAdminHubModal(data) {
    if (!data || !state.user) return;
    const isAdmin = Boolean(data.isAdmin);
    const currentChannel = data.currentChannel || state.channelCode || 'masil-public';
    const rooms = Array.isArray(data.rooms) ? data.rooms : [];
    const opinions = Array.isArray(data.opinions) ? data.opinions : [];
    const sum = data.summary || {};

    if (!isAdmin) {
      const listHtml = opinions.length === 0
        ? '<p style="text-align:center;color:var(--muted);font-size:13px;padding:18px 0;">아직 이 방에서 남긴 의견이 없습니다. 관리자에게 하고 싶은 말을 남겨 보세요!</p>'
        : opinions.map((op) => `
          <div class="admin-opinion-card ${op.reply ? 'replied' : ''}">
            <div class="admin-room-head">
              <div>
                <span class="admin-channel-tag">📍 방: #${escapeHtml(op.channel)}</span>
                <span class="admin-status-pill ${op.reply ? 'done' : 'pending'}">${op.reply ? '✅ 답변 완료' : '⏳ 답변 대기'}</span>
              </div>
              <span style="font-size:11px;color:var(--muted);">${escapeHtml(op.authorName)} · ${escapeHtml(formatAdminShortTime(op.createdAt))}</span>
            </div>
            ${op.title ? `<div class="guestbook-entry-title">${escapeHtml(op.title)}</div>` : ''}
            <div class="guestbook-entry-msg">${escapeHtml(op.content)}</div>
            ${op.reply ? `
              <div class="admin-reply-box">
                <div class="admin-reply-head">
                  <span>👑 ${escapeHtml(op.reply.authorName || '마실 관리자')} 답변</span>
                  <span>${escapeHtml(formatAdminShortTime(op.reply.repliedAt))}</span>
                </div>
                <div>${escapeHtml(op.reply.content)}</div>
              </div>
            ` : ''}
          </div>
        `).join('');

      openModal(`
        <div class="modal-header">
          <h3>💌 관리자에게 하고 싶은 말</h3>
          <button class="modal-close" data-close-modal type="button">✕</button>
        </div>
        <div class="notepad-notice">
          현재 접속 중인 방(채널) <strong>#${escapeHtml(currentChannel)}</strong> 태그와 함께 관리자에게 전달되며, 관리자 답변도 이 창에서 바로 확인할 수 있습니다.
        </div>
        <form id="adminOpinionForm" class="notepad-form" style="margin-bottom:10px;">
          <input id="adminOpTitle" class="notepad-input" type="text" maxlength="60" placeholder="제목 (선택, 예: 방 이용 건의 / 오류 제보)">
          <textarea id="adminOpContent" class="notepad-textarea" rows="3" maxlength="1000" placeholder="관리자에게 하고 싶은 말이나 건의사항을 자유롭게 적어주세요." required></textarea>
          <div class="notepad-actions-row">
            <span style="font-size:11px;color:var(--muted);">📍 작성 방: #${escapeHtml(currentChannel)}</span>
            <button class="btn btn-primary btn-sm" type="submit">💌 관리자에게 보내기</button>
          </div>
        </form>
        <div style="font-size:12px;font-weight:800;margin-bottom:6px;color:#1d3557;">📋 이 방(#${escapeHtml(currentChannel)}) 의견 및 관리자 답변 (${opinions.length}건)</div>
        <div class="admin-hub-list">${listHtml}</div>
      `, { wide: true });
      state.adminHubModalOpen = true;

      const form = document.getElementById('adminOpinionForm');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const title = (document.getElementById('adminOpTitle').value || '').trim();
          const content = (document.getElementById('adminOpContent').value || '').trim();
          if (!content) return;
          state.socket.emit('admin:opinion_add', { title, content });
        });
      }
      return;
    }

    // 관리자(kss_admin) 전용 통합 대시보드 (개설된 방 목록 + 방별 의견 & 답변)
    const activeTab = state.adminHubTab === 'opinions' ? 'opinions' : 'rooms';
    let bodyHtml = '';

    if (activeTab === 'rooms') {
      const visibleRooms = state.adminHubOnlineOnly ? rooms.filter((r) => r.isOnline) : rooms;
      const roomsHtml = visibleRooms.length === 0
        ? '<p style="text-align:center;color:var(--muted);font-size:13px;padding:18px 0;">조건에 맞는 개설 방이 없습니다.</p>'
        : visibleRooms.map((r) => {
          const usersText = r.activeUsers && r.activeUsers.length > 0
            ? r.activeUsers.map((u) => `${u.nickname}(${formatInteriorRoomLabel(u.roomId)})`).join(', ')
            : '현재 접속자 없음';
          return `
            <div class="admin-room-card ${r.isOnline ? 'online' : ''}">
              <div class="admin-room-head">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span class="admin-channel-tag">🏠 #${escapeHtml(r.channel)}</span>
                  <span class="admin-status-pill ${r.isOnline ? 'live' : 'idle'}">${r.isOnline ? `🟢 사용 중 (${r.onlineCount}명)` : '⚪ 대기(이력)'}</span>
                  ${r.isCurrent ? '<span class="admin-status-pill pending">📍 현재 내 위치</span>' : ''}
                </div>
                <span style="font-size:11px;color:var(--muted);">최근 활동: ${escapeHtml(formatAdminShortTime(r.lastActiveAt))}</span>
              </div>
              <div style="font-size:12px;color:var(--text);">
                <strong>접속자:</strong> ${escapeHtml(usersText)}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:var(--muted);">
                <span>주택 ${r.houseCount}채 · 의견 ${r.opinionCount}건${r.unansweredCount > 0 ? ` (미답변 ${r.unansweredCount}건)` : ''}</span>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                  ${state.mode === 'standalone' && !r.isCurrent ? `<button class="btn btn-primary btn-sm" data-admin-join-ch="${escapeHtml(r.channel)}" type="button">🚪 이 방 들어가기</button>` : ''}
                  <button class="btn btn-ghost btn-sm" data-admin-filter-op="${escapeHtml(r.channel)}" type="button">💬 의견 보기 (${r.opinionCount})</button>
                </div>
              </div>
            </div>
          `;
        }).join('');

      bodyHtml = `
        <div class="admin-filter-bar">
          <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;cursor:pointer;">
            <input id="chkAdminOnlineOnly" type="checkbox" ${state.adminHubOnlineOnly ? 'checked' : ''}>
            🟢 현재 사용 중인 방만 보기
          </label>
          <button id="btnAdminRefreshHub" class="btn btn-ghost btn-sm" type="button">↻ 목록 갱신</button>
        </div>
        <div class="admin-hub-list">${roomsHtml}</div>
      `;
    } else {
      const channelSet = new Set();
      rooms.forEach((r) => channelSet.add(r.channel));
      opinions.forEach((op) => channelSet.add(op.channel));
      const allChannels = Array.from(channelSet).sort();

      const filteredOpinions = opinions.filter((op) => {
        if (state.adminHubChannelFilter !== 'all' && op.channel !== state.adminHubChannelFilter) return false;
        if (state.adminHubStatusFilter === 'unanswered' && op.reply) return false;
        if (state.adminHubStatusFilter === 'answered' && !op.reply) return false;
        return true;
      });

      const opsHtml = filteredOpinions.length === 0
        ? '<p style="text-align:center;color:var(--muted);font-size:13px;padding:18px 0;">해당 조건의 주민 의견이 없습니다.</p>'
        : filteredOpinions.map((op) => {
          const isEditingReply = state.adminReplyingOpinionId === op.id;
          return `
            <div class="admin-opinion-card ${op.reply ? 'replied' : ''}">
              <div class="admin-room-head">
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                  <span class="admin-channel-tag">📍 방: #${escapeHtml(op.channel)}</span>
                  <span class="admin-status-pill ${op.reply ? 'done' : 'pending'}">${op.reply ? '✅ 답변 완료' : '⏳ 미답변'}</span>
                </div>
                <span style="font-size:11px;color:var(--muted);">${escapeHtml(op.authorName)} (@${escapeHtml(op.authorId)}) · ${escapeHtml(formatAdminShortTime(op.createdAt))}</span>
              </div>
              ${op.title ? `<div class="guestbook-entry-title">${escapeHtml(op.title)}</div>` : ''}
              <div class="guestbook-entry-msg">${escapeHtml(op.content)}</div>
              ${op.reply ? `
                <div class="admin-reply-box">
                  <div class="admin-reply-head">
                    <span>👑 ${escapeHtml(op.reply.authorName || '마실 관리자')} 답변</span>
                    <span>${escapeHtml(formatAdminShortTime(op.reply.repliedAt))}</span>
                  </div>
                  <div>${escapeHtml(op.reply.content)}</div>
                </div>
              ` : ''}
              ${isEditingReply ? `
                <form class="notepad-form" data-admin-reply-form="${escapeHtml(op.id)}">
                  <textarea class="notepad-textarea" name="replyContent" rows="3" maxlength="1000" placeholder="주민에게 보낼 답변 내용을 입력하세요." required>${escapeHtml(op.reply ? op.reply.content : '')}</textarea>
                  <div class="notepad-actions-row">
                    <button class="btn btn-ghost btn-sm" data-admin-cancel-reply type="button">취소</button>
                    <button class="btn btn-primary btn-sm" type="submit">✅ 답변 저장</button>
                  </div>
                </form>
              ` : `
                <div class="memo-card-actions">
                  <button class="btn btn-primary btn-sm" data-admin-open-reply="${escapeHtml(op.id)}" type="button">${op.reply ? '✏️ 답변 수정' : '💬 답변 작성'}</button>
                  ${state.mode === 'standalone' && op.channel !== currentChannel ? `<button class="btn btn-ghost btn-sm" data-admin-join-ch="${escapeHtml(op.channel)}" type="button">🚪 해당 방 이동</button>` : ''}
                  <button class="btn btn-ghost btn-sm" data-admin-del-op="${escapeHtml(op.id)}" type="button">🗑️ 삭제</button>
                </div>
              `}
            </div>
          `;
        }).join('');

      bodyHtml = `
        <div class="admin-filter-bar">
          <select id="selAdminChannelFilter" class="notepad-input" style="width:auto;min-width:130px;">
            <option value="all" ${state.adminHubChannelFilter === 'all' ? 'selected' : ''}>전체 방 (${allChannels.length})</option>
            ${allChannels.map((ch) => `<option value="${escapeHtml(ch)}" ${state.adminHubChannelFilter === ch ? 'selected' : ''}>#${escapeHtml(ch)}</option>`).join('')}
          </select>
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            <button class="manual-room-pill ${state.adminHubStatusFilter === 'all' ? 'active' : ''}" data-op-status="all" type="button">전체</button>
            <button class="manual-room-pill ${state.adminHubStatusFilter === 'unanswered' ? 'active' : ''}" data-op-status="unanswered" type="button">⏳ 미답변</button>
            <button class="manual-room-pill ${state.adminHubStatusFilter === 'answered' ? 'active' : ''}" data-op-status="answered" type="button">✅ 답변완료</button>
          </div>
        </div>
        <div class="admin-hub-list">${opsHtml}</div>
        <details class="community-admin-box" style="margin-top:8px;margin-bottom:0;">
          <summary>✍️ 현재 방(#${escapeHtml(currentChannel)})에 공지/의견 직접 남기기</summary>
          <form id="adminOpinionForm" class="notepad-form" style="margin-top:6px;">
            <input id="adminOpTitle" class="notepad-input" type="text" maxlength="60" placeholder="제목 (선택)">
            <textarea id="adminOpContent" class="notepad-textarea" rows="2" maxlength="1000" placeholder="내용을 입력하세요." required></textarea>
            <div class="notepad-actions-row">
              <span style="font-size:11px;color:var(--muted);">📍 #${escapeHtml(currentChannel)}</span>
              <button class="btn btn-primary btn-sm" type="submit">등록</button>
            </div>
          </form>
        </details>
      `;
    }

    openModal(`
      <div class="modal-header">
        <h3>👑 마실 관리자 센터 (kss_admin)</h3>
        <button class="modal-close" data-close-modal type="button">✕</button>
      </div>
      <div class="admin-hub-summary">
        <div class="admin-stat-chip"><span class="admin-stat-num">${sum.totalRooms || 0}</span><span class="admin-stat-label">개설된 방</span></div>
        <div class="admin-stat-chip"><span class="admin-stat-num">${sum.activeRooms || 0}</span><span class="admin-stat-label">🟢 사용 중 방</span></div>
        <div class="admin-stat-chip"><span class="admin-stat-num">${sum.totalOnlineUsers || 0}</span><span class="admin-stat-label">전체 접속자</span></div>
        <div class="admin-stat-chip"><span class="admin-stat-num">${sum.unansweredOpinions || 0}</span><span class="admin-stat-label">⏳ 미답변 의견</span></div>
      </div>
      <div class="manual-tabs">
        <button class="manual-tab-btn ${activeTab === 'rooms' ? 'active' : ''}" data-admin-tab="rooms" type="button">🌐 개설된 방 목록 (${rooms.length})</button>
        <button class="manual-tab-btn ${activeTab === 'opinions' ? 'active' : ''}" data-admin-tab="opinions" type="button">💌 방별 의견 & 답변 (${opinions.length}${sum.unansweredOpinions > 0 ? ` · 미답변 ${sum.unansweredOpinions}` : ''})</button>
      </div>
      ${bodyHtml}
    `, { wide: true });
    state.adminHubModalOpen = true;

    modalSheet.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminHubTab = btn.dataset.adminTab;
        state.adminReplyingOpinionId = null;
        renderAdminHubModal(state.adminHubData || data);
      });
    });

    const onlineOnlyChk = document.getElementById('chkAdminOnlineOnly');
    if (onlineOnlyChk) {
      onlineOnlyChk.addEventListener('change', () => {
        state.adminHubOnlineOnly = onlineOnlyChk.checked;
        renderAdminHubModal(state.adminHubData || data);
      });
    }

    const refreshBtn = document.getElementById('btnAdminRefreshHub');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        state.socket.emit('admin:hub_get', { openModal: true, initialTab: state.adminHubTab });
      });
    }

    modalSheet.querySelectorAll('[data-admin-join-ch]').forEach((btn) => {
      btn.addEventListener('click', () => switchStandaloneChannel(btn.dataset.adminJoinCh));
    });

    modalSheet.querySelectorAll('[data-admin-filter-op]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminHubChannelFilter = btn.dataset.adminFilterOp || 'all';
        state.adminHubStatusFilter = 'all';
        state.adminHubTab = 'opinions';
        renderAdminHubModal(state.adminHubData || data);
      });
    });

    const chSel = document.getElementById('selAdminChannelFilter');
    if (chSel) {
      chSel.addEventListener('change', () => {
        state.adminHubChannelFilter = chSel.value || 'all';
        renderAdminHubModal(state.adminHubData || data);
      });
    }

    modalSheet.querySelectorAll('[data-op-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminHubStatusFilter = btn.dataset.opStatus || 'all';
        renderAdminHubModal(state.adminHubData || data);
      });
    });

    modalSheet.querySelectorAll('[data-admin-open-reply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminReplyingOpinionId = btn.dataset.adminOpenReply;
        renderAdminHubModal(state.adminHubData || data);
      });
    });

    modalSheet.querySelectorAll('[data-admin-cancel-reply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminReplyingOpinionId = null;
        renderAdminHubModal(state.adminHubData || data);
      });
    });

    modalSheet.querySelectorAll('[data-admin-reply-form]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const opId = form.dataset.adminReplyForm;
        const replyContent = (form.querySelector('[name="replyContent"]').value || '').trim();
        if (!replyContent) return;
        state.adminReplyingOpinionId = null;
        state.socket.emit('admin:opinion_reply', { opinionId: opId, content: replyContent });
      });
    });

    modalSheet.querySelectorAll('[data-admin-del-op]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!window.confirm('이 의견을 삭제할까요?')) return;
        state.socket.emit('admin:opinion_delete', { opinionId: btn.dataset.adminDelOp });
      });
    });

    const opForm = document.getElementById('adminOpinionForm');
    if (opForm) {
      opForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = (document.getElementById('adminOpTitle').value || '').trim();
        const content = (document.getElementById('adminOpContent').value || '').trim();
        if (!content) return;
        state.socket.emit('admin:opinion_add', { title, content });
      });
    }
  }

  function openDrivingPracticeModal() {
    if (state.roomId !== 'driving_school') {
      showToast('운전교습소 안에서만 운전연습을 실행할 수 있습니다.');
      return;
    }
    if (state.socket) {
      state.socket.emit('driving:practice_start');
    }
    openExternalAppModal(
      '🚗 운전연습 · Motion Driver 1',
      DRIVING_SCHOOL_URL,
      '모션캡쳐 카메라·전체화면이 필요하면 오른쪽 위 [↗ 새 창 열기]를 눌러 실행할 수 있습니다.'
    );
  }

  function openArcadeMachineById(machineId) {
    if (state.roomId !== 'arcade') {
      showToast('마실 오락실 안에서만 게임기를 이용할 수 있습니다.');
      return;
    }
    const machine = ARCADE_INTERIOR.objects.find((o) => o.id === machineId && o.type === 'arcade_machine');
    if (!machine) return;
    if (state.socket) {
      state.socket.emit('arcade:play_start', { machineId: machine.id, label: machine.label });
    }
    openExternalAppModal(
      `🕹️ ${machine.label}`,
      machine.url,
      '카메라(모션 게임)·전체화면 실행이 필요하면 오른쪽 위 [↗ 새 창 열기]를 눌러 실행할 수 있습니다.'
    );
  }

  // ===== 마실 도서관 (274편 도서 열람 + 음성 읽어주기) =====
  function filterLibraryBooks(snap) {
    const query = String(state.libraryQuery || '').trim().toLowerCase();
    return (snap.books || []).filter((b) => {
      if (state.libraryCategoryId !== 'all' && b.categoryId !== state.libraryCategoryId) return false;
      if (!query) return true;
      return (
        String(b.title || '').toLowerCase().includes(query) ||
        String(b.categoryLabel || '').toLowerCase().includes(query) ||
        (Array.isArray(b.paragraphs) && b.paragraphs.some((p) => p.toLowerCase().includes(query)))
      );
    });
  }

  function renderLibraryBookCardsHtml(books) {
    if (books.length === 0) {
      return '<p style="text-align:center;color:var(--muted);font-size:13px;padding:18px 0;">조건에 맞는 도서가 없습니다.</p>';
    }
    return books.map((b) => `
      <div class="list-card">
        <div class="list-card-meta" style="min-width:0;flex:1;">
          <span class="list-card-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${escapeHtml(b.categoryIcon)} ${escapeHtml(b.title)}
          </span>
          <span class="list-card-sub">${escapeHtml(b.categoryLabel)} · ${escapeHtml(b.preview)}</span>
        </div>
        <button class="btn btn-primary btn-sm" data-open-book="${escapeHtml(b.id)}" type="button">📖 읽기</button>
      </div>
    `).join('');
  }

  function openLibraryModal() {
    state.libraryModalOpen = true;
    state.musicModalOpen = false;
    openModal('<div id="libraryModalBody"></div>', { wide: true });
    libraryReader.fetchCatalog(false);
    renderLibraryModalContent(libraryReader.getSnapshot());
  }

  function renderLibraryModalContent(snap) {
    if (!state.libraryModalOpen || !state.user) return;
    const selectedBook = state.libraryBookId
      ? (snap.books || []).find((b) => b.id === state.libraryBookId)
      : null;

    if (selectedBook) {
      const catBooks = (snap.books || []).filter((b) => b.categoryId === selectedBook.categoryId);
      const idxInCat = catBooks.findIndex((b) => b.id === selectedBook.id);
      const prevBook = idxInCat > 0 ? catBooks[idxInCat - 1] : null;
      const nextBook = idxInCat >= 0 && idxInCat + 1 < catBooks.length ? catBooks[idxInCat + 1] : null;

      const isThisBookReading = snap.ttsBookId === selectedBook.id && snap.ttsStatus === 'playing';
      const isThisBookPaused = snap.ttsBookId === selectedBook.id && snap.ttsStatus === 'paused';

      const prevScrollEl = document.getElementById('libReaderBody');
      const savedScroll = prevScrollEl ? prevScrollEl.scrollTop : 0;

      const isActiveBookTts = isThisBookReading || isThisBookPaused;
      const parasHtml = selectedBook.paragraphs.map((p, idx) => {
        const isActivePara = isActiveBookTts && snap.ttsParaIndex === idx;
        const linesHtml = escapeHtml(p).replace(/\n/g, '<br>');
        return `<p class="lib-para ${isActiveBookTts ? 'tts-ready' : ''} ${isActivePara ? 'active' : ''}" data-read-para="${idx}">${linesHtml}</p>`;
      }).join('');

      const progressText = (isActiveBookTts && snap.ttsTotalChunks > 0)
        ? `${Math.min(snap.ttsChunkIndex + 1, snap.ttsTotalChunks)}/${snap.ttsTotalChunks} 구간`
        : '';
      const moodBadgeHtml = isActiveBookTts && snap.ttsMoodLabel
        ? `<span class="lib-mood-chip">${escapeHtml(snap.ttsMoodLabel)}</span>`
        : '';

      const presetsHtml = (snap.voicePresets || []).map((p) => `
        <button class="lib-voice-pill ${snap.ttsVoicePreset === p.id ? 'active' : ''}" data-lib-preset="${escapeHtml(p.id)}" title="${escapeHtml(p.description)}" type="button">
          ${escapeHtml(p.icon)} ${escapeHtml(p.label)}
        </button>
      `).join('');

      const sysVoices = snap.availableVoices || [];
      const sysVoiceHtml = sysVoices.length > 1
        ? `
          <select class="lib-sys-select" id="selLibSysVoice" aria-label="기기 한국어 목소리">
            <option value="auto" ${snap.ttsSystemVoice === 'auto' ? 'selected' : ''}>기본 기기 음성(추천)</option>
            ${sysVoices.map((v) => `
              <option value="${escapeHtml(v.id)}" ${snap.ttsSystemVoice === v.id ? 'selected' : ''}>${escapeHtml(v.name)}</option>
            `).join('')}
          </select>
        `
        : '';

      const activePresetObj = snap.ttsVoicePresetObj || {};
      const voiceBtnLabel = `🎙️ ${activePresetObj.label || '목소리'}${state.libraryVoicePanelOpen ? ' ▲' : ' ▼'}`;
      const statusSummaryHtml = isActiveBookTts
        ? `<div class="lib-tts-status">${moodBadgeHtml}<span>${escapeHtml(progressText)} · 문단 터치로 위치 이동</span></div>`
        : '';

      const ttsControlsHtml = snap.ttsSupported
        ? `
          <div class="lib-tts-bar">
            <div class="lib-tts-top">
              <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;min-width:0;">
                ${isThisBookReading
                  ? '<button class="btn btn-accent btn-sm" id="btnLibPause" type="button">⏸ 일시정지</button>'
                  : `<button class="btn btn-primary btn-sm" id="btnLibSpeak" type="button">🔊 ${isThisBookPaused ? '이어서' : '읽어주기'}</button>`
                }
                ${(isThisBookReading || isThisBookPaused) ? '<button class="btn btn-ghost btn-sm" id="btnLibStop" type="button">⏹ 정지</button>' : ''}
                <button class="lib-voice-toggle ${state.libraryVoicePanelOpen ? 'active' : ''}" id="btnLibVoiceToggle" type="button">${escapeHtml(voiceBtnLabel)}</button>
              </div>
              <div style="display:flex;gap:3px;align-items:center;">
                ${[0.8, 1.0, 1.2, 1.5].map((r) => `
                  <button class="acc-btn ${snap.ttsRate === r ? 'active' : ''}" data-lib-rate="${r}" type="button">${r}x</button>
                `).join('')}
              </div>
            </div>
            ${statusSummaryHtml}
            ${state.libraryVoicePanelOpen ? `
              <div class="lib-voice-row">
                <div class="lib-voice-pills">${presetsHtml}</div>
                <div class="lib-voice-extras">
                  ${sysVoiceHtml}
                  <button class="lib-exp-btn ${snap.ttsExpressive ? 'active' : ''}" id="btnLibExpressive" type="button">
                    🎭 감정 살리기 ${snap.ttsExpressive ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            ` : ''}
          </div>
        `
        : `
          <div class="lib-tts-bar lib-tts-unsupported">
            🔇 현재 앱 내 브라우저는 음성 읽어주기를 지원하지 않습니다. <strong>Chrome / Safari</strong> 브라우저로 열면 <strong>[🔊 읽어주기]</strong>가 표시됩니다.
          </div>
        `;

      modalSheet.innerHTML = `
        <div class="lib-reader-shell">
          <div class="modal-header" style="flex-shrink:0;margin-bottom:8px;">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              <button class="btn btn-ghost btn-sm" id="btnLibBack" type="button">← 책장</button>
              <h3 style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(selectedBook.categoryIcon)} ${escapeHtml(selectedBook.title)}</h3>
            </div>
            <div style="display:flex;gap:4px;align-items:center;flex-shrink:0;">
              <button class="btn btn-ghost btn-sm" id="btnLibFontDown" type="button">가-</button>
              <button class="btn btn-ghost btn-sm" id="btnLibFontUp" type="button">가+</button>
              <button class="modal-close" data-close-modal type="button">✕</button>
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-shrink:0;">
            <span class="admin-badge" style="background:#e4efe7;color:#1b4332;">${escapeHtml(selectedBook.categoryLabel)}</span>
            <span style="font-size:11px;color:var(--muted);">${idxInCat + 1} / ${catBooks.length}편</span>
          </div>
          ${ttsControlsHtml}
          <div class="lib-reader-body" id="libReaderBody" style="font-size:${state.libraryFontSize}px;">
            ${parasHtml}
          </div>
          <div style="display:flex;gap:8px;margin-top:8px;flex-shrink:0;">
            <button class="btn btn-ghost btn-sm" style="flex:1;" id="btnLibPrevBook" ${prevBook ? '' : 'disabled'} type="button">◀ 이전 작품</button>
            <button class="btn btn-ghost btn-sm" style="flex:1;" id="btnLibNextBook" ${nextBook ? '' : 'disabled'} type="button">다음 작품 ▶</button>
          </div>
        </div>
      `;

      const closeBtn = modalSheet.querySelector('[data-close-modal]');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);

      const readerBody = document.getElementById('libReaderBody');
      if (readerBody) {
        if (isThisBookReading) {
          const activeParaEl = readerBody.querySelector('.lib-para.active');
          if (activeParaEl) {
            activeParaEl.scrollIntoView({ block: 'nearest' });
          } else {
            readerBody.scrollTop = savedScroll;
          }
        } else {
          readerBody.scrollTop = savedScroll;
        }
      }

      document.getElementById('btnLibBack').addEventListener('click', () => {
        libraryReader.stopReading();
        state.libraryBookId = null;
        renderLibraryModalContent(libraryReader.getSnapshot());
      });
      document.getElementById('btnLibFontDown').addEventListener('click', () => {
        state.libraryFontSize = Math.max(12, state.libraryFontSize - 1);
        renderLibraryModalContent(libraryReader.getSnapshot());
      });
      document.getElementById('btnLibFontUp').addEventListener('click', () => {
        state.libraryFontSize = Math.min(22, state.libraryFontSize + 1);
        renderLibraryModalContent(libraryReader.getSnapshot());
      });

      const speakBtn = document.getElementById('btnLibSpeak');
      if (speakBtn) {
        speakBtn.addEventListener('click', () => {
          if (isThisBookPaused) libraryReader.resumeReading(selectedBook);
          else libraryReader.startReading(selectedBook);
        });
      }
      const pauseBtn = document.getElementById('btnLibPause');
      if (pauseBtn) pauseBtn.addEventListener('click', () => libraryReader.pauseReading());
      const stopBtn = document.getElementById('btnLibStop');
      if (stopBtn) stopBtn.addEventListener('click', () => libraryReader.stopReading());

      modalSheet.querySelectorAll('[data-lib-rate]').forEach((btn) => {
        btn.addEventListener('click', () => libraryReader.setTtsRate(btn.dataset.libRate));
      });
      modalSheet.querySelectorAll('[data-lib-preset]').forEach((btn) => {
        btn.addEventListener('click', () => libraryReader.setVoicePreset(btn.dataset.libPreset));
      });
      const expBtn = document.getElementById('btnLibExpressive');
      if (expBtn) {
        expBtn.addEventListener('click', () => libraryReader.setExpressiveMode(!snap.ttsExpressive));
      }
      const voiceToggleBtn = document.getElementById('btnLibVoiceToggle');
      if (voiceToggleBtn) {
        voiceToggleBtn.addEventListener('click', () => {
          state.libraryVoicePanelOpen = !state.libraryVoicePanelOpen;
          renderLibraryModalContent(libraryReader.getSnapshot());
        });
      }
      const sysVoiceSel = document.getElementById('selLibSysVoice');
      if (sysVoiceSel) {
        sysVoiceSel.addEventListener('change', () => libraryReader.setSystemVoice(sysVoiceSel.value));
      }
      if (isActiveBookTts && snap.ttsSupported) {
        modalSheet.querySelectorAll('[data-read-para]').forEach((pEl) => {
          pEl.addEventListener('click', () => {
            libraryReader.startReading(selectedBook, Number(pEl.dataset.readPara));
          });
        });
      }

      const prevBtn = document.getElementById('btnLibPrevBook');
      if (prevBtn && prevBook) {
        prevBtn.addEventListener('click', () => {
          libraryReader.stopReading();
          state.libraryBookId = prevBook.id;
          renderLibraryModalContent(libraryReader.getSnapshot());
        });
      }
      const nextBtn = document.getElementById('btnLibNextBook');
      if (nextBtn && nextBook) {
        nextBtn.addEventListener('click', () => {
          libraryReader.stopReading();
          state.libraryBookId = nextBook.id;
          renderLibraryModalContent(libraryReader.getSnapshot());
        });
      }
      return;
    }

    // 책장 목록 뷰 (카테고리 탭 + 검색)
    const cats = snap.categories || [];
    const totalCount = (snap.books || []).length;
    const filteredBooks = filterLibraryBooks(snap);

    const catPillsHtml = [
      `<button class="lib-cat-pill ${state.libraryCategoryId === 'all' ? 'active' : ''}" data-lib-cat="all" type="button">📚 전체 (${totalCount})</button>`,
      ...cats.map((c) => `
        <button class="lib-cat-pill ${state.libraryCategoryId === c.id ? 'active' : ''}" data-lib-cat="${escapeHtml(c.id)}" type="button">
          ${escapeHtml(c.icon)} ${escapeHtml(c.label)} (${c.count})
        </button>
      `)
    ].join('');

    let listBodyHtml = '';
    if (snap.loading && totalCount === 0) {
      listBodyHtml = '<p style="text-align:center;color:var(--muted);font-size:13px;">도서 목록(274편)을 불러오는 중입니다...</p>';
    } else if (snap.error && totalCount === 0) {
      listBodyHtml = `<p style="color:#c93b2b;font-size:13px;">${escapeHtml(snap.error)}</p>`;
    } else {
      listBodyHtml = renderLibraryBookCardsHtml(filteredBooks);
    }

    modalSheet.innerHTML = `
      <div class="modal-header">
        <h3>📚 마실 도서관 (${totalCount}편)</h3>
        <button class="modal-close" data-close-modal type="button">✕</button>
      </div>
      <div class="lib-cat-row">${catPillsHtml}</div>
      <div style="margin:8px 0;">
        <input id="librarySearchInput" class="chat-input" style="width:100%;height:38px;font-size:13px;" type="search" value="${escapeHtml(state.libraryQuery)}" placeholder="제목 또는 본문 내용 검색...">
      </div>
      <div id="libraryBookCount" style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px;">
        표시 중: ${filteredBooks.length}편 · 작품을 눌러 글 읽기 또는 음성 듣기
      </div>
      <div id="libraryBookList" class="list-stack" style="max-height:360px;overflow-y:auto;">
        ${listBodyHtml}
      </div>
    `;

    const closeBtn = modalSheet.querySelector('[data-close-modal]');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    const bindBookOpenClicks = () => {
      modalSheet.querySelectorAll('[data-open-book]').forEach((btn) => {
        btn.addEventListener('click', () => {
          libraryReader.stopReading();
          state.libraryBookId = btn.dataset.openBook;
          renderLibraryModalContent(libraryReader.getSnapshot());
        });
      });
    };
    bindBookOpenClicks();

    modalSheet.querySelectorAll('[data-lib-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.libraryCategoryId = btn.dataset.libCat;
        renderLibraryModalContent(libraryReader.getSnapshot());
      });
    });

    const searchInput = document.getElementById('librarySearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.libraryQuery = e.target.value;
        const nextList = filterLibraryBooks(libraryReader.getSnapshot());
        const listEl = document.getElementById('libraryBookList');
        const countEl = document.getElementById('libraryBookCount');
        if (countEl) {
          countEl.textContent = `표시 중: ${nextList.length}편 · 작품을 눌러 글 읽기 또는 음성 듣기`;
        }
        if (listEl) {
          listEl.innerHTML = renderLibraryBookCardsHtml(nextList);
          bindBookOpenClicks();
        }
      });
    }
  }

  // ===== 음악 미니 바 & 마실 음악방 모달 =====
  function renderMusicMiniBar(snap) {
    if (!musicMiniBar || !state.user) return;
    const townCur = snap.townState && snap.townState.current;
    const isSolo = snap.mode === 'solo' && snap.soloCurrent;

    if (!isSolo && !townCur) {
      musicMiniBar.classList.add('hidden');
      musicMiniBar.innerHTML = '';
      return;
    }

    musicMiniBar.classList.remove('hidden');
    const rankMap = (musicStats && snap.musicLedger)
      ? musicStats.computeTitleRankMap(snap.musicLedger, snap.catalog)
      : {};
    const formatTitlePlain = (song) => {
      if (!song) return '';
      const r = rankMap[song.id];
      return r ? `[${r}위] ${song.title}` : song.title;
    };

    if (isSolo) {
      const idxText = `${snap.soloIndex + 1}/${snap.soloQueue.length}`;
      musicMiniBar.innerHTML = `
        <div class="music-mini-info">
          <div class="music-mini-title">🎧 ${escapeHtml(formatTitlePlain(snap.soloCurrent))}</div>
          <div class="music-mini-sub">혼자 순차듣기 (${idxText})${townCur ? ' · 동네방송 대기' : ''}</div>
        </div>
        <div class="music-mini-actions">
          <button class="music-mini-btn" id="mbPrev" type="button">⏮</button>
          <button class="music-mini-btn" id="mbToggle" type="button">${snap.isPlaying ? '⏸' : '▶'}</button>
          <button class="music-mini-btn" id="mbNext" type="button">⏭</button>
          <button class="music-mini-btn" id="mbStop" type="button">⏹</button>
        </div>
      `;
      document.getElementById('mbPrev').addEventListener('click', () => musicPlayer.prevSoloTrack());
      document.getElementById('mbToggle').addEventListener('click', () => musicPlayer.togglePlayPause());
      document.getElementById('mbNext').addEventListener('click', () => musicPlayer.nextSoloTrack());
      document.getElementById('mbStop').addEventListener('click', () => musicPlayer.stopSolo());
      return;
    }

    // 동네 전체 방송 중
    const qLen = (snap.townState && snap.townState.queue && snap.townState.queue.length) || 0;
    const isDj = townCur.requestedById === state.user.id;
    const subText = snap.blockTownMusic
      ? '동네 음악 차단됨 (나에게 들리지 않음)'
      : `신청: ${townCur.requestedByName}${qLen > 0 ? ` · 예약 ${qLen}곡` : ''}`;

    musicMiniBar.innerHTML = `
      <div class="music-mini-info">
        <div class="music-mini-title">📢 ${escapeHtml(formatTitlePlain(townCur.song))}</div>
        <div class="music-mini-sub">${escapeHtml(subText)}</div>
      </div>
      <div class="music-mini-actions">
        ${snap.needsTapToResume && !snap.blockTownMusic ? '<button class="music-mini-btn" id="mbResume" type="button">▶ 듣기</button>' : ''}
        ${isDj ? '<button class="music-mini-btn" id="mbTownStop" type="button">⏹ 내 방송 종료</button>' : ''}
        <button class="music-mini-btn ${snap.blockTownMusic ? 'blocked' : ''}" id="mbBlockToggle" type="button">
          ${snap.blockTownMusic ? '🔇 차단됨(해제)' : '🔇 동네음악 차단'}
        </button>
      </div>
    `;
    const resumeBtn = document.getElementById('mbResume');
    if (resumeBtn) resumeBtn.addEventListener('click', () => musicPlayer.togglePlayPause());
    const stopTownBtn = document.getElementById('mbTownStop');
    if (stopTownBtn) stopTownBtn.addEventListener('click', () => state.socket && state.socket.emit('music:stop_town'));
    document.getElementById('mbBlockToggle').addEventListener('click', () => {
      musicPlayer.setTownBlocked(!snap.blockTownMusic);
      showToast(
        !snap.blockTownMusic
          ? '🔇 동네 전체 음악을 차단했습니다. (혼자 듣기는 계속 사용 가능)'
          : '🔊 동네 전체 음악 차단을 해제했습니다.'
      );
    });
  }

  function isUserAdmin() {
    return Boolean(state.user && (state.user.role === 'admin' || state.user.id === (musicStats && musicStats.ADMIN_ID)));
  }

  function checkMidnightStatsRollover() {
    if (!musicStats || !state.user || state.mode !== 'standalone') return;
    const now = Date.now();
    const kst = musicStats.toKstParts(now);
    const prevDay = localStorage.getItem(STAT_ANNOUNCE_DAY_KEY);
    if (!prevDay) {
      localStorage.setItem(STAT_ANNOUNCE_DAY_KEY, kst.dateKey);
      return;
    }
    if (prevDay === kst.dateKey) return;
    localStorage.setItem(STAT_ANNOUNCE_DAY_KEY, kst.dateKey);

    const snap = musicPlayer.getSnapshot();
    const stats = musicStats.buildStatsSnapshot(snap.musicLedger, snap.catalog, now);
    const topTitle = (period) => {
      const top = period.items && period.items[0];
      return top ? `1위 [${top.title}] (♥ ${top.hearts})` : '하트를 받은 곡 없음';
    };
    appendChatItem({
      kind: 'system',
      message: `📊 [일간 음악 TOP 10 발표] ${stats.announced.daily.startKey} 기준 · ${topTitle(stats.announced.daily)}`
    });
    if (kst.dayOfWeek === 1) {
      appendChatItem({
        kind: 'system',
        message: `📆 [주간 음악 TOP 10 발표] ${stats.announced.weekly.startKey}~${stats.announced.weekly.endKey} 기준 · ${topTitle(stats.announced.weekly)}`
      });
    }
    if (kst.day === 1) {
      appendChatItem({
        kind: 'system',
        message: `🗓️ [월간 음악 TOP 10 발표] ${stats.announced.monthly.startKey.slice(0, 7)} 기준 · ${topTitle(stats.announced.monthly)}`
      });
    }
    if (state.musicModalOpen && state.musicModalTab === 'stats') {
      renderMusicRoomModalContent(musicPlayer.getSnapshot());
    }
  }

  setInterval(checkMidnightStatsRollover, 30000);

  async function deleteFileFromMusicRepoIfConfigured(song) {
    const pat = (localStorage.getItem(ADMIN_PAT_KEY) || '').trim();
    if (!pat || !song || !song.file || !MUSIC_REPO_CONFIG) return { skipped: true };

    const encodedPath = song.file.split('/').map(encodeURIComponent).join('/');
    const apiBase = `https://api.github.com/repos/${MUSIC_REPO_CONFIG.owner}/${MUSIC_REPO_CONFIG.repo}/contents/${encodedPath}`;
    try {
      const infoRes = await fetch(apiBase, {
        headers: {
          Authorization: `Bearer ${pat}`,
          Accept: 'application/vnd.github+json'
        }
      });
      if (!infoRes.ok) {
        return { ok: false, message: `GitHub 파일 조회 실패 (${infoRes.status})` };
      }
      const info = await infoRes.json();
      const delRes = await fetch(apiBase, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${pat}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: `Admin remove low-popularity song: ${song.title || song.file}`,
          sha: info.sha
        })
      });
      if (!delRes.ok) {
        return { ok: false, message: `GitHub 삭제 실패 (${delRes.status})` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err && err.message ? err.message : 'GitHub 통신 오류' };
    }
  }

  function formatSongTitleHtml(songId, rawTitle, rankMap) {
    const r = rankMap && rankMap[songId];
    if (!r) return escapeHtml(rawTitle);
    return `<span class="title-rank-tag ${r <= 3 ? 'top3' : ''}">${r}위</span>${escapeHtml(rawTitle)}`;
  }

  function formatSongTitleText(songId, rawTitle, rankMap) {
    const r = rankMap && rankMap[songId];
    return r ? `[${r}위] ${rawTitle}` : rawTitle;
  }

  function renderSongHeartBtn(song, popularityMap, todayHeart) {
    const count = (popularityMap[song.id] && popularityMap[song.id].hearts) || 0;
    const isMineToday = Boolean(todayHeart && todayHeart.songId === song.id);
    const usedElsewhere = Boolean(todayHeart && !isMineToday);
    const icon = isMineToday ? '❤️' : (count > 0 ? '♥' : '🤍');
    const titleAttr = isMineToday ? '당일 하트 취소 후 재선택 가능 (클릭 시 취소)' : '하루 1번 1곡 하트 주기';
    return `<button class="heart-btn ${isMineToday ? 'mine' : ''} ${usedElsewhere ? 'used' : ''}" data-heart-song="${escapeHtml(song.id)}" type="button" title="${titleAttr}">${icon} ${count}</button>`;
  }

  function openMusicRoomModal() {
    state.musicModalOpen = true;
    openModal('<div id="musicModalBody"></div>');
    if (state.socket) state.socket.emit('music:request_sync');
    musicPlayer.fetchCatalog(true);
    renderMusicRoomModalContent(musicPlayer.getSnapshot());
  }

  function renderMusicRoomModalContent(snap) {
    if (!state.musicModalOpen || !state.user) return;
    const isAdmin = isUserAdmin();
    if (state.musicModalTab === 'admin' && !isAdmin) {
      state.musicModalTab = 'solo';
    }
    const tab = state.musicModalTab;
    const isSoloTab = tab === 'solo';
    const isTownTab = tab === 'town';
    const isStatsTab = tab === 'stats';
    const isAdminTab = tab === 'admin' && isAdmin;

    const prevSheetScroll = modalSheet ? modalSheet.scrollTop : 0;
    const prevPaneEl = modalSheet ? modalSheet.querySelector('[data-music-scroll]') : null;
    const prevPaneTab = prevPaneEl ? prevPaneEl.dataset.musicScroll : '';
    const prevPaneScroll = (prevPaneEl && prevPaneTab === tab) ? prevPaneEl.scrollTop : 0;

    const townCur = snap.townState && snap.townState.current;
    const townQueue = (snap.townState && snap.townState.queue) || [];
    const isSelfDj = Boolean(townCur && townCur.requestedById === state.user.id);
    const selfReserve = townQueue.find((q) => q.requestedById === state.user.id);

    const ledger = snap.musicLedger || (musicStats ? musicStats.createEmptyLedger() : { hearts: {}, deletedSongs: {} });
    const stats = musicStats
      ? musicStats.buildStatsSnapshot(ledger, snap.catalog, Date.now())
      : { todayKey: '', announced: {}, live: {}, popularityBySongId: {}, rankBySongId: {} };
    const popularityMap = stats.popularityBySongId || {};
    const rankMap = stats.rankBySongId || {};
    const todayHeart = musicStats ? musicStats.getUserTodayHeart(ledger, state.user.id, Date.now()) : null;

    const headerHtml = `
      <div class="modal-header">
        <h3>🎵 마실 음악방 ${isAdmin ? '<span class="admin-badge">👑 관리자</span>' : ''}</h3>
        <div style="display:flex;gap:6px;align-items:center;">
          <button class="btn btn-ghost btn-sm" id="btnRefreshCatalog" type="button">↻ 목록 갱신</button>
          <button class="modal-close" data-close-modal type="button">✕</button>
        </div>
      </div>
      <div class="music-tabs">
        <button class="music-tab ${isSoloTab ? 'active' : ''}" id="tabMusicSolo" type="button">🎧 혼자듣기</button>
        <button class="music-tab ${isTownTab ? 'active' : ''}" id="tabMusicTown" type="button">📢 동네방송</button>
        <button class="music-tab ${isStatsTab ? 'active' : ''}" id="tabMusicStats" type="button">❤️ 인기차트</button>
        ${isAdmin ? `<button class="music-tab ${isAdminTab ? 'active' : ''}" id="tabMusicAdmin" type="button">👑 관리</button>` : ''}
      </div>
    `;

    let bodyHtml = '';
    if (snap.catalogLoading && snap.catalog.length === 0) {
      bodyHtml = '<p style="text-align:center;color:var(--muted);font-size:13px;">masil-music 목록을 불러오는 중입니다...</p>';
    } else if (snap.catalogError && snap.catalog.length === 0) {
      bodyHtml = `<p style="color:#c93b2b;font-size:13px;">${escapeHtml(snap.catalogError)}</p>`;
    } else if (isStatsTab) {
      const isLive = state.statsViewMode === 'live';
      const setToRender = isLive ? stats.live : stats.announced;
      const heartBanner = todayHeart
        ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;flex-wrap:wrap;">
            <span>💖 오늘(${escapeHtml(stats.todayKey)}) 하트: <strong>${escapeHtml(todayHeart.songTitle || todayHeart.songId)}</strong></span>
            <button class="btn btn-ghost btn-sm" id="btnCancelTodayHeart" type="button" style="min-height:30px;">💔 당일 취소</button>
          </div>`
        : `🤍 오늘(${escapeHtml(stats.todayKey)}) 1곡을 골라 하트를 줄 수 있습니다 (당일 취소·재선택 가능)`;

      const renderChartBlock = (emoji, heading, subHeading, items) => {
        const rows = (items && items.length > 0)
          ? items.map((item) => `
            <div class="list-card" style="padding:8px 10px;">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
                <span class="rank-badge ${item.rank <= 3 ? 'top3' : ''}">${item.rank}위</span>
                <span class="song-title-ellipsis">${escapeHtml(item.title)}</span>
              </div>
              <span class="heart-pill">❤️ ${item.hearts}</span>
            </div>
          `).join('')
          : '<p style="margin:4px 0 0;font-size:12px;color:var(--muted);">집계된 하트가 없습니다. (하트를 못 받은 곡은 제외됩니다)</p>';

        return `
          <div class="chart-card">
            <div class="chart-card-head">
              <strong>${emoji} ${escapeHtml(heading)}</strong>
              <span>${escapeHtml(subHeading)}</span>
            </div>
            <div class="list-stack" style="gap:6px;">${rows}</div>
          </div>
        `;
      };

      bodyHtml = `
        <div class="list-card" style="background:#fff4f6;border-color:#f5c2cf;margin-bottom:10px;">
          <span style="font-size:12px;line-height:1.4;">${heartBanner}</span>
        </div>

        <div style="display:flex;gap:6px;margin-bottom:10px;">
          <button class="btn btn-sm ${!isLive ? 'btn-primary' : 'btn-ghost'}" style="flex:1;" id="btnStatsAnnounced" type="button">📢 공식 발표 통계 (0시 기준)</button>
          <button class="btn btn-sm ${isLive ? 'btn-primary' : 'btn-ghost'}" style="flex:1;" id="btnStatsLive" type="button">🔥 실시간 진행 현황</button>
        </div>

        <div data-music-scroll="stats" style="max-height:300px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;">
          ${renderChartBlock(
            '📅',
            setToRender.daily.title,
            isLive ? '오늘 00:00~현재 진행 중 (하트 0곡 제외)' : setToRender.daily.scheduleLabel,
            setToRender.daily.items
          )}
          ${renderChartBlock(
            '📆',
            setToRender.weekly.title,
            isLive ? '이번 주 월요일~현재 진행 중 (하트 0곡 제외)' : setToRender.weekly.scheduleLabel,
            setToRender.weekly.items
          )}
          ${renderChartBlock(
            '🗓️',
            setToRender.monthly.title,
            isLive ? '이번 달 1일~현재 진행 중 (하트 0곡 제외)' : setToRender.monthly.scheduleLabel,
            setToRender.monthly.items
          )}
        </div>
      `;
    } else if (snap.catalog.length === 0) {
      bodyHtml = '<p style="color:var(--muted);font-size:13px;">등록된 곡이 없습니다. masil-music 저장소에 MP3를 올려주세요.</p>';
    } else if (isAdminTab) {
      const deletedCount = Object.keys(ledger.deletedSongs || {}).length;
      const savedPat = localStorage.getItem(ADMIN_PAT_KEY) || '';
      const sortedLowPop = snap.catalog.slice().sort((a, b) => {
        const ha = (popularityMap[a.id] && popularityMap[a.id].hearts) || 0;
        const hb = (popularityMap[b.id] && popularityMap[b.id].hearts) || 0;
        if (ha !== hb) return ha - hb;
        return String(a.title).localeCompare(String(b.title), 'ko');
      });

      const adminRowsHtml = sortedLowPop.map((s) => {
        const hearts = (popularityMap[s.id] && popularityMap[s.id].hearts) || 0;
        return `
          <div class="list-card">
            <div class="list-card-meta" style="min-width:0;flex:1;">
              <span class="song-title-ellipsis">🎵 ${formatSongTitleHtml(s.id, s.title, rankMap)}</span>
              <span class="list-card-sub">누적 인기도: ${hearts === 0 ? '🤍 0하트 (인기도 낮음)' : `❤️ ${hearts}하트`}</span>
            </div>
            <button class="btn btn-danger btn-sm" data-admin-delete="${escapeHtml(s.id)}" type="button">🗑️ 삭제</button>
          </div>
        `;
      }).join('');

      bodyHtml = `
        <div class="list-card" style="background:#eef5ff;border-color:#bfd7f6;margin-bottom:10px;">
          <div class="list-card-meta">
            <span class="list-card-title">👑 관리자 음악 정리 (kss_admin)</span>
            <span class="list-card-sub">하트(인기도)가 낮은 곡부터 표시됩니다 · 현재 ${snap.catalog.length}곡 (삭제됨 ${deletedCount}곡)</span>
          </div>
        </div>

        <details style="margin-bottom:10px;background:#f7f3eb;border:1px solid var(--border);border-radius:12px;padding:8px 10px;">
          <summary style="font-size:12px;font-weight:700;cursor:pointer;">⚙️ GitHub 저장소 MP3 영구 삭제 연동 (선택 · 무료)</summary>
          <p style="margin:6px 0;font-size:11px;color:var(--muted);line-height:1.4;">
            토큰 없이도 마실 음악방 목록에서는 즉시 삭제됩니다. GitHub(<code>masil-music</code>) 원격 MP3 파일까지 함께 삭제하려면 관리자 개인 토큰(이 기기 브라우저에만 저장)을 입력하세요.
          </p>
          <div style="display:flex;gap:6px;">
            <input id="inputAdminGhPat" type="password" value="${escapeHtml(savedPat)}" placeholder="GitHub Token (선택)" style="flex:1;min-width:0;padding:6px 8px;border:1px solid var(--border);border-radius:8px;font-size:12px;">
            <button class="btn btn-primary btn-sm" id="btnSaveAdminPat" type="button">저장</button>
          </div>
        </details>

        <div class="list-stack" data-music-scroll="admin" style="max-height:245px;overflow-y:auto;">${adminRowsHtml}</div>
      `;
    } else if (isSoloTab) {
      const selectedCount = snap.soloSelectedIds.size;
      const listHtml = snap.catalog.map((s) => {
        const checked = snap.soloSelectedIds.has(s.id);
        const isNow = snap.mode === 'solo' && snap.soloCurrent && snap.soloCurrent.id === s.id;
        return `
          <div class="list-card">
            <label class="song-check-row">
              <input type="checkbox" data-solo-check="${escapeHtml(s.id)}" ${checked ? 'checked' : ''}>
              <span class="song-title-ellipsis">${isNow ? '▶ ' : ''}${formatSongTitleHtml(s.id, s.title, rankMap)}</span>
            </label>
            <div style="display:flex;gap:4px;align-items:center;flex-shrink:0;">
              ${renderSongHeartBtn(s, popularityMap, todayHeart)}
              <button class="btn btn-ghost btn-sm" data-solo-one="${escapeHtml(s.id)}" type="button">듣기</button>
            </div>
          </div>
        `;
      }).join('');

      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;flex-wrap:wrap;">
          <div style="display:flex;gap:4px;">
            <button class="btn btn-ghost btn-sm" id="btnSoloAll" type="button">전체 선택</button>
            <button class="btn btn-ghost btn-sm" id="btnSoloNone" type="button">해제</button>
          </div>
          <label style="display:flex;align-items:center;gap:5px;font-size:12px;font-weight:700;">
            <input id="chkSoloLoop" type="checkbox" ${snap.soloLoop ? 'checked' : ''}> 반복 순차재생
          </label>
        </div>
        <div class="list-stack" data-music-scroll="solo" style="max-height:240px;overflow-y:auto;margin-bottom:10px;">${listHtml}</div>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-primary" style="flex:1;" id="btnPlaySoloSelected" type="button">
            🎧 선택 ${selectedCount}곡 순차듣기
          </button>
          ${snap.mode === 'solo' ? '<button class="btn btn-ghost" id="btnStopSolo" type="button">⏹️ 중지</button>' : ''}
        </div>
      `;
    } else {
      const queueHtml = townQueue.length > 0
        ? townQueue.map((q, idx) => `
          <div class="list-card">
            <div class="list-card-meta">
              <span class="list-card-title">${idx + 1}. ${escapeHtml(formatSongTitleText(q.song.id, q.song.title, rankMap))}</span>
              <span class="list-card-sub">예약: ${escapeHtml(q.requestedByName)}</span>
            </div>
            ${q.requestedById === state.user.id ? '<button class="btn btn-ghost btn-sm" id="btnCancelMyReserve" type="button">예약 취소</button>' : ''}
          </div>
        `).join('')
        : '<p style="margin:4px 0 8px;color:var(--muted);font-size:12px;">대기 중인 예약곡이 없습니다.</p>';

      const isSyncingTown = state.mode === 'standalone' && state.transportStatus === 'connecting' && !townCur;
      const songButtonsHtml = snap.catalog.map((s) => {
        let actionBtn = '';
        if (isSyncingTown) {
          actionBtn = '<button class="btn btn-ghost btn-sm" disabled type="button">⏳ 동기화 중</button>';
        } else if (!townCur) {
          actionBtn = `<button class="btn btn-primary btn-sm" data-town-play="${escapeHtml(s.id)}" type="button">📢 전체 틀기</button>`;
        } else if (isSelfDj) {
          actionBtn = '<span style="font-size:11px;color:var(--muted);font-weight:700;">내 곡 재생 중</span>';
        } else if (selfReserve) {
          actionBtn = '<span style="font-size:11px;color:var(--muted);font-weight:700;">예약 1곡 완료</span>';
        } else {
          actionBtn = `<button class="btn btn-accent btn-sm" data-town-reserve="${escapeHtml(s.id)}" type="button">📅 예약 (1곡)</button>`;
        }
        return `
          <div class="list-card">
            <span class="song-title-ellipsis" style="flex:1;">🎵 ${formatSongTitleHtml(s.id, s.title, rankMap)}</span>
            <div style="display:flex;gap:4px;align-items:center;flex-shrink:0;">
              ${renderSongHeartBtn(s, popularityMap, todayHeart)}
              ${actionBtn}
            </div>
          </div>
        `;
      }).join('');

      const townBannerTitle = townCur
        ? `📢 재생 중: ${escapeHtml(formatSongTitleText(townCur.song.id, townCur.song.title, rankMap))}`
        : (isSyncingTown ? '🟡 동네 음악 상태 확인 중...' : '📢 현재 동네 음악 대기 중');
      const townBannerSub = townCur
        ? `신청: ${escapeHtml(townCur.requestedByName)} · 한 번에 1곡씩 재생`
        : (isSyncingTown ? '동네 네트워크 연결 완료 시 현재 재생 곡으로 자동 전환됩니다' : '원하는 곡을 동네 전체에 틀 수 있습니다');

      bodyHtml = `
        <div class="toggle-row" style="margin-bottom:10px;">
          <div>
            <div style="font-size:13px;font-weight:700;">🔇 동네 전체 음악 차단</div>
            <div style="font-size:11px;color:var(--muted);">켜면 다른 주민이 튼 동네 음악이 내게 들리지 않습니다</div>
          </div>
          <input id="chkBlockTownMusic" class="switch-input" type="checkbox" ${snap.blockTownMusic ? 'checked' : ''}>
        </div>

        <div class="list-card" style="background:#fff1f6;border-color:#f3bfd3;margin-bottom:10px;">
          <div class="list-card-meta">
            <span class="list-card-title">${townBannerTitle}</span>
            <span class="list-card-sub">${townBannerSub}</span>
          </div>
          ${isSelfDj ? '<button class="btn btn-ghost btn-sm" id="btnStopTownFromModal" type="button">종료</button>' : ''}
        </div>

        <div style="font-size:12px;font-weight:800;color:var(--muted);margin-bottom:4px;">📅 예약 대기열 (${townQueue.length}곡 · 1인 1곡 예약)</div>
        <div class="list-stack" style="margin-bottom:10px;">${queueHtml}</div>

        <div style="font-size:12px;font-weight:800;color:var(--muted);margin-bottom:4px;">🎶 수록곡 선택 (${snap.catalog.length}곡 · 하트는 1일 1곡)</div>
        <div class="list-stack" data-music-scroll="town" style="max-height:190px;overflow-y:auto;">${songButtonsHtml}</div>
      `;
    }

    modalSheet.innerHTML = headerHtml + bodyHtml;
    const nextPaneEl = modalSheet ? modalSheet.querySelector('[data-music-scroll]') : null;
    if (prevPaneTab === tab) {
      if (modalSheet) modalSheet.scrollTop = prevSheetScroll;
      if (nextPaneEl) {
        nextPaneEl.scrollTop = prevPaneScroll;
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            if (nextPaneEl.isConnected) nextPaneEl.scrollTop = prevPaneScroll;
          });
        }
      }
    }
    const closeBtn = modalSheet.querySelector('[data-close-modal]');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    document.getElementById('btnRefreshCatalog').addEventListener('click', () => {
      if (state.socket) state.socket.emit('music:request_sync');
      musicPlayer.fetchCatalog(true);
    });
    document.getElementById('tabMusicSolo').addEventListener('click', () => {
      state.musicModalTab = 'solo';
      renderMusicRoomModalContent(musicPlayer.getSnapshot());
    });
    document.getElementById('tabMusicTown').addEventListener('click', () => {
      state.musicModalTab = 'town';
      if (state.socket) state.socket.emit('music:request_sync');
      renderMusicRoomModalContent(musicPlayer.getSnapshot());
    });
    document.getElementById('tabMusicStats').addEventListener('click', () => {
      state.musicModalTab = 'stats';
      if (state.socket) state.socket.emit('music:request_sync');
      renderMusicRoomModalContent(musicPlayer.getSnapshot());
    });
    const adminTabBtn = document.getElementById('tabMusicAdmin');
    if (adminTabBtn) {
      adminTabBtn.addEventListener('click', () => {
        state.musicModalTab = 'admin';
        if (state.socket) state.socket.emit('music:request_sync');
        renderMusicRoomModalContent(musicPlayer.getSnapshot());
      });
    }

    // 하트(♥) 버튼 바인딩 (당일 하트 곡 재클릭 시 당일 한정 취소 가능)
    modalSheet.querySelectorAll('[data-heart-song]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const song = snap.catalog.find((s) => s.id === btn.dataset.heartSong);
        if (!song || !state.socket) return;
        if (todayHeart && todayHeart.songId === song.id) {
          state.socket.emit('music:cancel_heart', { dateKey: stats.todayKey });
        } else {
          state.socket.emit('music:give_heart', { song });
        }
      });
    });

    if (isStatsTab) {
      const cancelTodayBtn = document.getElementById('btnCancelTodayHeart');
      if (cancelTodayBtn) {
        cancelTodayBtn.addEventListener('click', () => {
          if (state.socket) state.socket.emit('music:cancel_heart', { dateKey: stats.todayKey });
        });
      }
      document.getElementById('btnStatsAnnounced').addEventListener('click', () => {
        state.statsViewMode = 'announced';
        renderMusicRoomModalContent(musicPlayer.getSnapshot());
      });
      document.getElementById('btnStatsLive').addEventListener('click', () => {
        state.statsViewMode = 'live';
        renderMusicRoomModalContent(musicPlayer.getSnapshot());
      });
    } else if (isAdminTab) {
      const savePatBtn = document.getElementById('btnSaveAdminPat');
      if (savePatBtn) {
        savePatBtn.addEventListener('click', () => {
          const val = (document.getElementById('inputAdminGhPat').value || '').trim();
          if (val) {
            localStorage.setItem(ADMIN_PAT_KEY, val);
            showToast('GitHub 삭제 토큰이 이 기기 브라우저에 저장되었습니다.');
          } else {
            localStorage.removeItem(ADMIN_PAT_KEY);
            showToast('저장된 GitHub 삭제 토큰을 지웠습니다.');
          }
        });
      }
      modalSheet.querySelectorAll('[data-admin-delete]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const song = snap.catalog.find((s) => s.id === btn.dataset.adminDelete);
          if (!song || !state.socket) return;
          if (!window.confirm(`[${song.title}] 곡을 음악방에서 삭제할까요?`)) return;
          state.socket.emit('music:delete_song', { song });
          const ghRes = await deleteFileFromMusicRepoIfConfigured(song);
          if (ghRes && !ghRes.skipped) {
            showToast(ghRes.ok ? '✅ GitHub 원격 저장소에서도 MP3를 삭제했습니다.' : `⚠️ 마실 목록 삭제 완료 (${ghRes.message})`);
          }
        });
      });
    } else if (isSoloTab && snap.catalog.length > 0) {
      modalSheet.querySelectorAll('[data-solo-check]').forEach((chk) => {
        chk.addEventListener('change', () => musicPlayer.toggleSelectSong(chk.dataset.soloCheck));
      });
      modalSheet.querySelectorAll('[data-solo-one]').forEach((btn) => {
        btn.addEventListener('click', () => {
          musicPlayer.startSoloPlaylist([btn.dataset.soloOne]);
        });
      });
      document.getElementById('btnSoloAll').addEventListener('click', () => musicPlayer.selectAllSongs(true));
      document.getElementById('btnSoloNone').addEventListener('click', () => musicPlayer.selectAllSongs(false));
      document.getElementById('chkSoloLoop').addEventListener('change', (e) => musicPlayer.setSoloLoop(e.target.checked));
      document.getElementById('btnPlaySoloSelected').addEventListener('click', () => {
        if (!musicPlayer.startSoloPlaylist()) {
          showToast('혼자 들을 노래를 1곡 이상 선택해 주세요.');
        }
      });
      const stopSoloBtn = document.getElementById('btnStopSolo');
      if (stopSoloBtn) stopSoloBtn.addEventListener('click', () => musicPlayer.stopSolo());
    } else if (isTownTab && snap.catalog.length > 0) {
      const chkBlock = document.getElementById('chkBlockTownMusic');
      if (chkBlock) {
        chkBlock.addEventListener('change', (e) => musicPlayer.setTownBlocked(e.target.checked));
      }
      const stopTownBtn = document.getElementById('btnStopTownFromModal');
      if (stopTownBtn) {
        stopTownBtn.addEventListener('click', () => state.socket && state.socket.emit('music:stop_town'));
      }
      const cancelBtn = document.getElementById('btnCancelMyReserve');
      if (cancelBtn) {
        cancelBtn.addEventListener('click', () => state.socket && state.socket.emit('music:cancel_reserve'));
      }
      modalSheet.querySelectorAll('[data-town-play]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const song = snap.catalog.find((s) => s.id === btn.dataset.townPlay);
          if (song && state.socket) state.socket.emit('music:play_town', { song });
        });
      });
      modalSheet.querySelectorAll('[data-town-reserve]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const song = snap.catalog.find((s) => s.id === btn.dataset.townReserve);
          if (song && state.socket) state.socket.emit('music:reserve_town', { song });
        });
      });
    }
  }

  function openNeighborsModal() {
    const ROOM_LABELS = {
      town: '🌳 주택가 도시',
      driving_school: '🚗 마실 운전교습소',
      sleep_room: '🌙 마실 수면방',
      arcade: '🕹️ 마실 오락실',
      music_room: '🎵 마실 음악방',
      library: '📚 마실 도서관',
      tarot_house: '🔮 달빛 타로의 집',
      admin_room: '👑 마실 관리자 방'
    };
    const itemsHtml = state.onlineUsers.map((u) => {
      const isMe = u.id === state.user.id;
      const loc = ROOM_LABELS[u.roomId] || `🏡 ${u.roomId.slice('house:'.length)}의 집`;
      return `
        <div class="list-card">
          <div class="list-card-meta">
            <span class="list-card-title">${escapeHtml(u.nickname)} ${isMe ? '(나)' : ''}</span>
            <span class="list-card-sub">@${escapeHtml(u.id)} · ${escapeHtml(loc)}</span>
          </div>
          ${isMe ? '' : `
            <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
              <button class="btn btn-ghost btn-sm" data-whisper="${escapeHtml(u.id)}" type="button">귓속말</button>
              <button class="btn btn-ghost btn-sm" data-visit="${escapeHtml(u.id)}" type="button">집 방문</button>
              <button class="btn btn-primary btn-sm" data-invite="${escapeHtml(u.id)}" type="button">초대</button>
            </div>
          `}
        </div>
      `;
    }).join('');

    openModal(`
      <div class="modal-header">
        <h3>👥 접속 중인 이웃 (${state.onlineUsers.length}명)</h3>
        <button class="modal-close" data-close-modal type="button">✕</button>
      </div>
      <div class="list-stack">${itemsHtml || '<p>접속 중인 이웃이 없습니다.</p>'}</div>
    `);

    modalSheet.querySelectorAll('[data-whisper]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal();
        chatInput.value = `/w ${btn.dataset.whisper} `;
        chatInput.focus();
      });
    });
    modalSheet.querySelectorAll('[data-visit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.socket.emit('room:enter_house', { ownerId: btn.dataset.visit });
        closeModal();
      });
    });
    modalSheet.querySelectorAll('[data-invite]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.socket.emit('house:invite', { targetId: btn.dataset.invite });
        closeModal();
      });
    });
  }

  function openHouseSettingsModal() {
    const meta = state.houseMeta || state.user.house;
    let selectedRoof = meta.roofColor;
    let selectedWp = meta.wallpaperId || 'cream';

    const roofButtons = ROOF_PALETTE.map((c) => `
      <button type="button" class="swatch-btn ${c === selectedRoof ? 'active' : ''}" data-roof="${c}" style="background:${c};"></button>
    `).join('');

    const wpButtons = Object.entries(WALLPAPER_MAP).map(([id, wp]) => `
      <button type="button" class="acc-btn ${id === selectedWp ? 'active' : ''}" data-wp="${id}">${wp.name}</button>
    `).join('');

    openModal(`
      <div class="modal-header">
        <h3>🏡 우리 집 설정 (${escapeHtml(meta.address || '')})</h3>
        <button class="modal-close" data-close-modal type="button">✕</button>
      </div>
      <div class="toggle-row">
        <div>
          <div style="font-size:14px;font-weight:700;">이웃 자유 방문 허용</div>
          <div style="font-size:11px;color:var(--muted);">끄면 이웃이 초인종을 눌러야 입장합니다</div>
        </div>
        <input id="houseIsOpen" class="switch-input" type="checkbox" ${meta.isOpen ? 'checked' : ''}>
      </div>
      <div class="field">
        <label for="houseTitleInput">문패 (집 이름)</label>
        <input id="houseTitleInput" type="text" maxlength="20" value="${escapeHtml(meta.title || '')}">
      </div>
      <div class="field">
        <label>지붕 색상</label>
        <div class="swatch-row" id="roofRow">${roofButtons}</div>
      </div>
      <div class="field">
        <label>실내 벽지 테마</label>
        <div class="swatch-row" id="wpRow">${wpButtons}</div>
      </div>
      <button id="btnSaveHouse" class="btn btn-primary btn-full" type="button">저장하기</button>
    `);

    modalSheet.querySelectorAll('[data-roof]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedRoof = btn.dataset.roof;
        modalSheet.querySelectorAll('[data-roof]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    modalSheet.querySelectorAll('[data-wp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedWp = btn.dataset.wp;
        modalSheet.querySelectorAll('[data-wp]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('btnSaveHouse').addEventListener('click', () => {
      state.socket.emit('house:update', {
        isOpen: document.getElementById('houseIsOpen').checked,
        title: document.getElementById('houseTitleInput').value,
        roofColor: selectedRoof,
        wallpaperId: selectedWp
      });
      closeModal();
    });
  }

  function openProfileModal() {
    const draft = { ...state.user.avatar };

    const hairBtns = HAIR_COLORS.map((c) => `
      <button type="button" class="swatch-btn ${c === draft.hair ? 'active' : ''}" data-hair="${c}" style="background:${c};"></button>
    `).join('');
    const shirtBtns = SHIRT_COLORS.map((c) => `
      <button type="button" class="swatch-btn ${c === draft.shirt ? 'active' : ''}" data-shirt="${c}" style="background:${c};"></button>
    `).join('');
    const accBtns = ACCESSORIES.map((a) => `
      <button type="button" class="acc-btn ${a.id === draft.accessory ? 'active' : ''}" data-acc="${a.id}">${a.label}</button>
    `).join('');

    openModal(`
      <div class="modal-header">
        <h3>🎨 아바타 꾸미기</h3>
        <button class="modal-close" data-close-modal type="button">✕</button>
      </div>
      <div class="field">
        <label for="profileNick">닉네임</label>
        <input id="profileNick" type="text" maxlength="12" value="${escapeHtml(state.user.nickname)}">
      </div>
      <div class="avatar-preview-row">
        <canvas id="modalAvatarPreview" class="avatar-preview-canvas" width="128" height="128"></canvas>
        <div class="swatch-grid">
          <div class="swatch-row"><span class="swatch-label">머리</span>${hairBtns}</div>
          <div class="swatch-row"><span class="swatch-label">상의</span>${shirtBtns}</div>
          <div class="swatch-row"><span class="swatch-label">소품</span>${accBtns}</div>
        </div>
      </div>
      <button id="btnSaveAvatar" class="btn btn-primary btn-full" type="button">변경 적용</button>
    `);

    const previewCanvas = document.getElementById('modalAvatarPreview');
    const drawPrev = () => {
      const pctx = previewCanvas.getContext('2d');
      pctx.clearRect(0, 0, 128, 128);
      window.MasilRenderer.drawAvatarSprite(pctx, 64, 86, draft, { scale: 1.75 });
    };
    drawPrev();

    modalSheet.querySelectorAll('[data-hair]').forEach((b) => {
      b.addEventListener('click', () => {
        draft.hair = b.dataset.hair;
        modalSheet.querySelectorAll('[data-hair]').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        drawPrev();
      });
    });
    modalSheet.querySelectorAll('[data-shirt]').forEach((b) => {
      b.addEventListener('click', () => {
        draft.shirt = b.dataset.shirt;
        modalSheet.querySelectorAll('[data-shirt]').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        drawPrev();
      });
    });
    modalSheet.querySelectorAll('[data-acc]').forEach((b) => {
      b.addEventListener('click', () => {
        draft.accessory = b.dataset.acc;
        modalSheet.querySelectorAll('[data-acc]').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        drawPrev();
      });
    });

    document.getElementById('btnSaveAvatar').addEventListener('click', () => {
      state.socket.emit('avatar:update', {
        nickname: document.getElementById('profileNick').value,
        ...draft
      });
      closeModal();
    });
  }

  function openRpsModal() {
    const g = state.activeRps;
    if (!g) return;
    const opponent = g.p1.id === state.user.id ? g.p2.nickname : g.p1.nickname;
    openModal(`
      <div class="modal-header">
        <h3>🎮 가위바위보 vs ${escapeHtml(opponent)}</h3>
        <button class="modal-close" data-close-modal type="button">✕</button>
      </div>
      <p id="rpsHint" style="text-align:center;color:var(--muted);font-size:13px;margin:0;">무엇을 낼지 선택하세요!</p>
      <div class="rps-choices">
        <button class="rps-choice-btn" data-choice="scissors" type="button"><span class="emoji">✌️</span>가위</button>
        <button class="rps-choice-btn" data-choice="rock" type="button"><span class="emoji">✊</span>바위</button>
        <button class="rps-choice-btn" data-choice="paper" type="button"><span class="emoji">🖐️</span>보</button>
      </div>
    `);

    modalSheet.querySelectorAll('[data-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.activeRps || state.activeRps.myChoice) return;
        state.activeRps.myChoice = btn.dataset.choice;
        btn.classList.add('selected');
        document.getElementById('rpsHint').textContent = '선택 완료! 상대방의 선택을 기다리는 중...';
        state.socket.emit('rps:pick', { gameId: g.gameId, choice: btn.dataset.choice });
      });
    });
  }

  function formatBoardTime(isoOrMs, withYear) {
    const dt = new Date(isoOrMs || Date.now());
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString('ko-KR', withYear
      ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }
      : { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function renderGuestbookModal(data) {
    if (!data || !state.user) return;
    if (data.scope === 'town') {
      renderTownBoardModal(data);
      return;
    }

    const communityStore = window.MasilCommunityStore;
    const targetId = data.scope === 'facility' ? data.facilityId : data.ownerId;
    const canManage = communityStore
      ? communityStore.canManageScope(data.scope, targetId, state.user.id)
      : Boolean(data.canManage);
    const settings = data.settings || { notice: '', allowVisitorWrite: true };
    const entries = Array.isArray(data.entries) ? data.entries : [];

    let heading = '📝 집 방명록 (메모장)';
    if (data.scope === 'facility') {
      heading = `📝 ${data.facilityLabel || '시설 방명록'}`;
    } else if (data.ownerId) {
      const hObj = (state.houses || []).find((h) => h.ownerId === data.ownerId);
      const houseName = (hObj && hObj.title) || (state.houseMeta && state.houseMeta.ownerId === data.ownerId ? state.houseMeta.title : '') || `${data.ownerId}님의 집`;
      heading = `📝 ${houseName} 방명록`;
    }

    const roleBadgeHtml = canManage
      ? `<span class="admin-badge">${data.scope === 'house' ? '🏠 방 주인 권한' : '👑 관리자 권한'}</span>`
      : '';
    const permissionHint = data.scope === 'house'
      ? '이 방명록은 방 주인이 관리합니다.'
      : '이 이용시설 방명록은 관리자(kss_admin)가 관리합니다.';

    const noticeHtml = settings.notice
      ? `<div class="notepad-notice">📌 <strong>안내 메모:</strong> ${escapeHtml(settings.notice)}</div>`
      : '';

    const adminControlsHtml = canManage
      ? `
        <details class="community-admin-box">
          <summary>⚙️ ${data.scope === 'house' ? '방 주인 방명록 관리' : '관리자 방명록 관리'}</summary>
          <div style="margin-top:8px;display:flex;flex-direction:column;gap:8px;">
            <label style="display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700;">
              <span>방문자 메모 작성 허용</span>
              <input id="chkGbAllowVisitor" class="switch-input" type="checkbox" ${settings.allowVisitorWrite !== false ? 'checked' : ''}>
            </label>
            <div style="display:flex;gap:6px;">
              <input id="inputGbNotice" class="notepad-input" type="text" maxlength="140" value="${escapeHtml(settings.notice || '')}" placeholder="방명록 상단 안내 메모 (선택)">
              <button class="btn btn-primary btn-sm" id="btnSaveGbNotice" type="button">저장</button>
            </div>
            <button class="btn btn-ghost btn-sm" id="btnClearAllGb" type="button" style="color:#c93b2b;">🧹 방명록 메모 전체 비우기</button>
          </div>
        </details>
      `
      : '';

    const entriesHtml = entries.map((entry) => {
      const bodyText = entry.content !== undefined ? entry.content : entry.message;
      const isEditing = canManage && state.guestbookEditingId === entry.id;
      if (isEditing) {
        return `
          <div class="guestbook-entry ${entry.pinned ? 'pinned' : ''}">
            <div style="display:flex;flex-direction:column;gap:6px;">
              <input class="notepad-input" id="gbEditTitleInput" type="text" maxlength="50" value="${escapeHtml(entry.title || '')}" placeholder="메모 제목 (선택)">
              <textarea class="notepad-textarea" id="gbEditContentInput" rows="3" maxlength="600">${escapeHtml(bodyText || '')}</textarea>
              <div style="display:flex;gap:6px;justify-content:flex-end;">
                <button class="btn btn-ghost btn-sm" id="btnGbEditCancel" type="button">취소</button>
                <button class="btn btn-primary btn-sm" data-gb-save-edit="${escapeHtml(entry.id)}" type="button">저장</button>
              </div>
            </div>
          </div>
        `;
      }

      const manageBtns = canManage
        ? `
          <div class="memo-card-actions">
            <button class="btn btn-ghost btn-sm" data-gb-pin="${escapeHtml(entry.id)}" type="button">${entry.pinned ? '고정 해제' : '📌 상단 고정'}</button>
            <button class="btn btn-ghost btn-sm" data-gb-edit="${escapeHtml(entry.id)}" type="button">✏️ 수정</button>
            <button class="btn btn-ghost btn-sm" data-gb-delete="${escapeHtml(entry.id)}" type="button" style="color:#c93b2b;">🗑️ 삭제</button>
          </div>
        `
        : '';

      return `
        <div class="guestbook-entry ${entry.pinned ? 'pinned' : ''}">
          <div class="guestbook-entry-head">
            <span>
              ${entry.pinned ? '<span class="pin-badge">📌 고정</span>' : ''}
              <strong>${escapeHtml(entry.authorName)}</strong>
              <span style="opacity:0.75;">(@${escapeHtml(entry.authorId)})</span>
            </span>
            <span>${escapeHtml(formatBoardTime(entry.createdAt, false))}</span>
          </div>
          ${entry.title ? `<div class="guestbook-entry-title">${escapeHtml(entry.title)}</div>` : ''}
          <div class="guestbook-entry-msg">${escapeHtml(bodyText)}</div>
          ${manageBtns}
        </div>
      `;
    }).join('');

    const canWrite = canManage || settings.allowVisitorWrite !== false;
    const writeFormHtml = canWrite
      ? `
        <form id="guestbookForm" class="notepad-form">
          <input id="gbTitleInput" class="notepad-input" type="text" maxlength="50" placeholder="메모 제목 (선택)">
          <textarea id="gbContentInput" class="notepad-textarea" rows="3" maxlength="600" placeholder="메모장처럼 자유롭게 글을 남겨보세요 (줄바꿈 지원)" required></textarea>
          <div class="notepad-actions-row">
            ${canManage
              ? '<label style="display:flex;align-items:center;gap:5px;font-size:12px;font-weight:700;"><input id="chkGbNewPin" type="checkbox"> 📌 상단 고정으로 등록</label>'
              : `<span style="font-size:11px;color:var(--muted);">${escapeHtml(permissionHint)}</span>`
            }
            <button class="btn btn-primary btn-sm" type="submit">📝 메모 남기기</button>
          </div>
        </form>
      `
      : `<p style="margin:0;font-size:12px;color:var(--muted);text-align:center;">${escapeHtml(data.scope === 'house' ? '방 주인이 방문자 방명록 작성을 제한했습니다.' : '관리자가 방명록 작성을 제한했습니다.')}</p>`;

    openModal(`
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;">
          <h3 style="margin:0;">${escapeHtml(heading)}</h3>
          ${roleBadgeHtml}
        </div>
        <button class="modal-close" data-close-modal type="button">✕</button>
      </div>
      ${noticeHtml}
      ${adminControlsHtml}
      <div class="guestbook-list">${entriesHtml || '<p style="color:var(--muted);font-size:13px;text-align:center;padding:12px 0;">남겨진 메모가 없습니다. 첫 번째 방명록을 남겨보세요!</p>'}</div>
      ${writeFormHtml}
    `, { wide: true });

    state.musicModalOpen = false;
    state.libraryModalOpen = false;
    state.boardModalOpen = false;
    state.guestbookModalOpen = true;
    state.guestbookModalScopeKey = data.scopeKey || (data.scope === 'facility' ? `facility:${data.facilityId}` : `house:${data.ownerId}`);

    const emitScope = data.scope === 'facility'
      ? { scope: 'facility', facilityId: data.facilityId }
      : { scope: 'house', ownerId: data.ownerId };

    const gbForm = document.getElementById('guestbookForm');
    if (gbForm) {
      gbForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const titleEl = document.getElementById('gbTitleInput');
        const contentEl = document.getElementById('gbContentInput');
        const pinEl = document.getElementById('chkGbNewPin');
        const content = contentEl.value.trim();
        if (!content) return;
        state.socket.emit('guestbook:add', {
          ...emitScope,
          title: titleEl ? titleEl.value.trim() : '',
          content,
          pinned: Boolean(pinEl && pinEl.checked)
        });
        if (titleEl) titleEl.value = '';
        contentEl.value = '';
        if (pinEl) pinEl.checked = false;
      });
    }

    if (canManage) {
      const allowChk = document.getElementById('chkGbAllowVisitor');
      if (allowChk) {
        allowChk.addEventListener('change', () => {
          state.socket.emit('guestbook:manage', {
            ...emitScope,
            action: 'update_settings',
            notice: settings.notice || '',
            allowVisitorWrite: allowChk.checked
          });
        });
      }
      const saveNoticeBtn = document.getElementById('btnSaveGbNotice');
      if (saveNoticeBtn) {
        saveNoticeBtn.addEventListener('click', () => {
          const val = document.getElementById('inputGbNotice').value;
          state.socket.emit('guestbook:manage', {
            ...emitScope,
            action: 'update_settings',
            notice: val
          });
        });
      }
      const clearBtn = document.getElementById('btnClearAllGb');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          if (!window.confirm('이 방명록의 모든 메모를 비우시겠습니까?')) return;
          state.socket.emit('guestbook:manage', { ...emitScope, action: 'clear_all' });
        });
      }
      modalSheet.querySelectorAll('[data-gb-pin]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.socket.emit('guestbook:manage', { ...emitScope, action: 'toggle_pin', entryId: btn.dataset.gbPin });
        });
      });
      modalSheet.querySelectorAll('[data-gb-delete]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!window.confirm('이 방명록 메모를 삭제할까요?')) return;
          state.socket.emit('guestbook:manage', { ...emitScope, action: 'delete', entryId: btn.dataset.gbDelete });
        });
      });
      modalSheet.querySelectorAll('[data-gb-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.guestbookEditingId = btn.dataset.gbEdit;
          renderGuestbookModal(data);
        });
      });
      const cancelEditBtn = document.getElementById('btnGbEditCancel');
      if (cancelEditBtn) {
        cancelEditBtn.addEventListener('click', () => {
          state.guestbookEditingId = null;
          renderGuestbookModal(data);
        });
      }
      modalSheet.querySelectorAll('[data-gb-save-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tVal = document.getElementById('gbEditTitleInput').value.trim();
          const cVal = document.getElementById('gbEditContentInput').value.trim();
          if (!cVal) {
            showToast('메모 내용을 입력해 주세요.');
            return;
          }
          state.guestbookEditingId = null;
          state.socket.emit('guestbook:manage', {
            ...emitScope,
            action: 'edit',
            entryId: btn.dataset.gbSaveEdit,
            title: tVal,
            content: cVal
          });
        });
      });
    }
  }

  function renderTownBoardModal(data) {
    if (!data || !state.user) return;
    const communityStore = window.MasilCommunityStore;
    const canManage = communityStore
      ? communityStore.canManageScope('town', 'town', state.user.id)
      : Boolean(data.canManage);
    const settings = data.settings || { notice: '', allowMemberPost: true };
    const posts = Array.isArray(data.posts) ? data.posts : [];

    // 상세 보기 중 해당 글이 삭제되었으면 목록으로 복귀
    if (state.boardView === 'detail' && state.boardActivePostId) {
      const exists = posts.some((p) => p.id === state.boardActivePostId);
      if (!exists) {
        state.boardView = 'list';
        state.boardActivePostId = null;
      }
    }

    const roleBadge = canManage ? '<span class="admin-badge">👑 관리자</span>' : '';

    if (state.boardView === 'write') {
      const editTarget = (canManage && state.boardEditingPostId)
        ? posts.find((p) => p.id === state.boardEditingPostId)
        : null;
      const isEdit = Boolean(editTarget);

      openModal(`
        <div class="modal-header">
          <h3>📋 ${isEdit ? '게시글 수정 (관리자)' : '마을 게시판 글쓰기'}</h3>
          <button class="modal-close" data-close-modal type="button">✕</button>
        </div>
        <form id="boardWriteForm" class="notepad-form">
          <input id="boardTitleInput" class="notepad-input" type="text" maxlength="80" value="${escapeHtml(isEdit ? editTarget.title : '')}" placeholder="제목을 입력하세요" required>
          <textarea id="boardContentInput" class="notepad-textarea" rows="6" maxlength="1500" placeholder="이웃들과 나누고 싶은 소식이나 메모를 작성하세요 (줄바꿈 지원)" required>${escapeHtml(isEdit ? editTarget.content : '')}</textarea>
          <div class="notepad-actions-row">
            ${canManage
              ? `<label style="display:flex;align-items:center;gap:5px;font-size:12px;font-weight:700;"><input id="chkBoardPin" type="checkbox" ${isEdit && editTarget.pinned ? 'checked' : ''}> 📌 상단 공지로 고정</label>`
              : '<span style="font-size:11px;color:var(--muted);">주민 누구나 글을 작성할 수 있습니다.</span>'
            }
            <div style="display:flex;gap:6px;">
              <button class="btn btn-ghost btn-sm" id="btnBoardWriteCancel" type="button">← 취소</button>
              <button class="btn btn-primary btn-sm" type="submit">${isEdit ? '수정 저장' : '게시글 등록'}</button>
            </div>
          </div>
        </form>
      `, { wide: true });

      state.musicModalOpen = false;
      state.libraryModalOpen = false;
      state.guestbookModalOpen = false;
      state.boardModalOpen = true;

      document.getElementById('btnBoardWriteCancel').addEventListener('click', () => {
        state.boardView = isEdit ? 'detail' : 'list';
        state.boardEditingPostId = null;
        renderTownBoardModal(data);
      });
      document.getElementById('boardWriteForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const title = document.getElementById('boardTitleInput').value.trim();
        const content = document.getElementById('boardContentInput').value.trim();
        const pinEl = document.getElementById('chkBoardPin');
        if (!title || !content) return;
        const pinned = Boolean(canManage && pinEl && pinEl.checked);
        if (isEdit) {
          state.boardView = 'detail';
          state.boardActivePostId = editTarget.id;
          state.boardEditingPostId = null;
          state.socket.emit('board:manage', {
            action: 'edit_post',
            postId: editTarget.id,
            title,
            content,
            pinned
          });
        } else {
          state.boardView = 'list';
          state.socket.emit('board:add_post', { title, content, pinned });
        }
      });
      return;
    }

    if (state.boardView === 'detail' && state.boardActivePostId) {
      const post = posts.find((p) => p.id === state.boardActivePostId);
      const comments = (post && Array.isArray(post.comments)) ? post.comments : [];
      const commentsHtml = comments.map((c) => `
        <div class="board-comment-item">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:3px;color:var(--muted);font-size:11px;">
            <span><strong>${escapeHtml(c.authorName)}</strong> (@${escapeHtml(c.authorId)})</span>
            <span style="display:flex;align-items:center;gap:6px;">
              <span>${escapeHtml(formatBoardTime(c.createdAt, false))}</span>
              ${canManage ? `<button class="btn btn-ghost btn-sm" data-board-del-cmt="${escapeHtml(c.id)}" type="button" style="min-height:22px;padding:1px 6px;color:#c93b2b;">삭제</button>` : ''}
            </span>
          </div>
          <div style="white-space:pre-wrap;word-break:break-word;line-height:1.45;">${escapeHtml(c.content)}</div>
        </div>
      `).join('');

      const manageDetailHtml = canManage
        ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <button class="btn btn-ghost btn-sm" id="btnBoardDetailPin" type="button">${post.pinned ? '공지 해제' : '📌 공지 고정'}</button>
            <button class="btn btn-ghost btn-sm" id="btnBoardDetailEdit" type="button">✏️ 글 수정</button>
            <button class="btn btn-ghost btn-sm" id="btnBoardDetailDelete" type="button" style="color:#c93b2b;">🗑️ 글 삭제</button>
          </div>
        `
        : '';

      openModal(`
        <div class="modal-header">
          <div style="display:flex;align-items:center;gap:6px;min-width:0;">
            <button class="btn btn-ghost btn-sm" id="btnBoardBackList" type="button">← 목록</button>
            <h3 style="margin:0;">📋 마을 게시판 ${roleBadge}</h3>
          </div>
          <button class="modal-close" data-close-modal type="button">✕</button>
        </div>
        ${manageDetailHtml}
        <div class="board-detail-card">
          <div style="font-size:15px;font-weight:800;margin-bottom:4px;">
            ${post.pinned ? '<span class="pin-badge">📌 공지</span>' : ''}${escapeHtml(post.title)}
          </div>
          <div style="font-size:11px;color:var(--muted);">
            작성자: <strong>${escapeHtml(post.authorName)}</strong> (@${escapeHtml(post.authorId)}) · ${escapeHtml(formatBoardTime(post.createdAt, true))}
          </div>
          <div class="board-detail-body">${escapeHtml(post.content)}</div>
        </div>
        <div style="font-size:12px;font-weight:800;margin-bottom:6px;">💬 댓글 (${comments.length})</div>
        <div class="board-comments-list">${commentsHtml || '<p style="font-size:12px;color:var(--muted);margin:4px 0;">첫 번째 댓글을 남겨보세요.</p>'}</div>
        <form id="boardCommentForm" class="chat-input-row">
          <input id="boardCommentInput" class="chat-input" type="text" maxlength="300" placeholder="댓글을 입력하세요" required>
          <button class="chat-send-btn" type="submit">등록</button>
        </form>
      `, { wide: true });

      state.musicModalOpen = false;
      state.libraryModalOpen = false;
      state.guestbookModalOpen = false;
      state.boardModalOpen = true;

      document.getElementById('btnBoardBackList').addEventListener('click', () => {
        state.boardView = 'list';
        state.boardActivePostId = null;
        renderTownBoardModal(data);
      });
      document.getElementById('boardCommentForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('boardCommentInput');
        const content = input.value.trim();
        if (!content) return;
        state.socket.emit('board:add_comment', { postId: post.id, content });
        input.value = '';
      });

      if (canManage) {
        document.getElementById('btnBoardDetailPin').addEventListener('click', () => {
          state.socket.emit('board:manage', { action: 'toggle_pin', postId: post.id });
        });
        document.getElementById('btnBoardDetailEdit').addEventListener('click', () => {
          state.boardView = 'write';
          state.boardEditingPostId = post.id;
          renderTownBoardModal(data);
        });
        document.getElementById('btnBoardDetailDelete').addEventListener('click', () => {
          if (!window.confirm(`[${post.title}] 게시글을 삭제할까요?`)) return;
          state.boardView = 'list';
          state.boardActivePostId = null;
          state.socket.emit('board:manage', { action: 'delete_post', postId: post.id });
        });
        modalSheet.querySelectorAll('[data-board-del-cmt]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!window.confirm('이 댓글을 삭제할까요?')) return;
            state.socket.emit('board:manage', {
              action: 'delete_comment',
              postId: post.id,
              commentId: btn.dataset.boardDelCmt
            });
          });
        });
      }
      return;
    }

    // 목록 보기 (list)
    const buildFilteredRowsHtml = (queryText) => {
      const q = String(queryText || '').trim().toLowerCase();
      const filteredPosts = q
        ? posts.filter((p) => (
          String(p.title || '').toLowerCase().includes(q) ||
          String(p.content || '').toLowerCase().includes(q) ||
          String(p.authorName || '').toLowerCase().includes(q)
        ))
        : posts;

      if (filteredPosts.length === 0) {
        return '<p style="text-align:center;color:var(--muted);font-size:13px;padding:16px 0;">등록된 게시글이 없습니다. 첫 글을 작성해 보세요!</p>';
      }

      return filteredPosts.map((p) => {
        const preview = String(p.content || '').replace(/\s+/g, ' ').trim();
        return `
          <button class="board-post-row ${p.pinned ? 'pinned' : ''}" data-open-post="${escapeHtml(p.id)}" type="button">
            <div class="board-post-title">${p.pinned ? '<span class="pin-badge">📌 공지</span>' : ''}${escapeHtml(p.title)}</div>
            <div class="board-post-preview">${escapeHtml(preview)}</div>
            <div class="board-post-meta">
              <span>${escapeHtml(p.authorName)} · ${escapeHtml(formatBoardTime(p.createdAt, false))}</span>
              <span>💬 댓글 ${p.commentCount || 0}</span>
            </div>
          </button>
        `;
      }).join('');
    };

    const noticeHtml = settings.notice
      ? `<div class="notepad-notice">📢 ${escapeHtml(settings.notice)}</div>`
      : '';

    const adminControlsHtml = canManage
      ? `
        <details class="community-admin-box">
          <summary>⚙️ 관리자(kss_admin) 게시판 관리</summary>
          <div style="margin-top:8px;display:flex;flex-direction:column;gap:8px;">
            <label style="display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700;">
              <span>주민 새 게시글 작성 허용</span>
              <input id="chkBoardAllowMember" class="switch-input" type="checkbox" ${settings.allowMemberPost !== false ? 'checked' : ''}>
            </label>
            <div style="display:flex;gap:6px;">
              <input id="inputBoardNotice" class="notepad-input" type="text" maxlength="160" value="${escapeHtml(settings.notice || '')}" placeholder="게시판 상단 안내 문구">
              <button class="btn btn-primary btn-sm" id="btnSaveBoardNotice" type="button">저장</button>
            </div>
            <button class="btn btn-ghost btn-sm" id="btnClearBoardPosts" type="button" style="color:#c93b2b;">🧹 전체 게시글 비우기</button>
          </div>
        </details>
      `
      : '';

    const postRowsHtml = buildFilteredRowsHtml(state.boardQuery);
    const canPost = canManage || settings.allowMemberPost !== false;

    openModal(`
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <h3 style="margin:0;">📋 마실 마을 게시판</h3>
          ${roleBadge}
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          ${canPost ? '<button class="btn btn-primary btn-sm" id="btnOpenBoardWrite" type="button">✏️ 글쓰기</button>' : ''}
          <button class="modal-close" data-close-modal type="button">✕</button>
        </div>
      </div>
      ${noticeHtml}
      ${adminControlsHtml}
      <div style="margin-bottom:8px;">
        <input id="boardSearchInput" class="chat-input" type="search" style="width:100%;" value="${escapeHtml(state.boardQuery || '')}" placeholder="제목·내용·작성자 검색">
      </div>
      <div class="board-post-list" id="boardPostList">${postRowsHtml}</div>
      <p style="margin:0;font-size:11px;color:var(--muted);text-align:center;">모두가 열람·작성할 수 있으며 공지 고정·수정·삭제는 관리자(kss_admin)가 관리합니다.</p>
    `, { wide: true });

    state.musicModalOpen = false;
    state.libraryModalOpen = false;
    state.guestbookModalOpen = false;
    state.boardModalOpen = true;

    const bindPostRowClicks = () => {
      modalSheet.querySelectorAll('[data-open-post]').forEach((row) => {
        row.addEventListener('click', () => {
          state.boardView = 'detail';
          state.boardActivePostId = row.dataset.openPost;
          renderTownBoardModal(data);
        });
      });
    };
    bindPostRowClicks();

    const writeBtn = document.getElementById('btnOpenBoardWrite');
    if (writeBtn) {
      writeBtn.addEventListener('click', () => {
        state.boardView = 'write';
        state.boardEditingPostId = null;
        renderTownBoardModal(data);
      });
    }

    const searchInput = document.getElementById('boardSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        // 한국어 IME 자모 조합 중 input 재생성을 막기 위해 목록 영역만 부분 갱신
        state.boardQuery = e.target.value;
        const listEl = document.getElementById('boardPostList');
        if (listEl) {
          listEl.innerHTML = buildFilteredRowsHtml(state.boardQuery);
          bindPostRowClicks();
        }
      });
    }

    if (canManage) {
      const allowChk = document.getElementById('chkBoardAllowMember');
      if (allowChk) {
        allowChk.addEventListener('change', () => {
          state.socket.emit('board:manage', {
            action: 'update_settings',
            notice: settings.notice || '',
            allowMemberPost: allowChk.checked
          });
        });
      }
      const saveNoticeBtn = document.getElementById('btnSaveBoardNotice');
      if (saveNoticeBtn) {
        saveNoticeBtn.addEventListener('click', () => {
          state.socket.emit('board:manage', {
            action: 'update_settings',
            notice: document.getElementById('inputBoardNotice').value
          });
        });
      }
      const clearBtn = document.getElementById('btnClearBoardPosts');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          if (!window.confirm('마을 게시판의 모든 게시글을 삭제할까요?')) return;
          state.socket.emit('board:manage', { action: 'clear_posts' });
        });
      }
    }
  }

  // ===== 근접 상호작용 판정 =====
  function updateContextAction(self) {
    let best = null;

    if (state.roomId === 'town') {
      // 1. 가까운 이웃 아바타
      let nearestDist = 92;
      for (const p of state.players.values()) {
        if (p.id === self.id) continue;
        const d = Math.hypot(self.x - p.x, self.y - p.y);
        if (d < nearestDist) {
          nearestDist = d;
          best = { type: 'player', playerId: p.id, label: `🙂 ${p.nickname}님과 교류` };
        }
      }

      // 2. 가까운 공용 건물(운전교습소/오락실) / 주택 대문
      if (!best) {
        for (const b of TOWN_CONFIG.buildings) {
          if (!PUBLIC_INTERIORS[b.id]) continue;
          if (Math.hypot(self.x - b.doorX, self.y - b.doorY) < 74) {
            best = { type: 'enter_building', buildingId: b.id, label: `🚪 ${b.label} 들어가기` };
            break;
          }
        }
      }
      if (!best) {
        for (const h of state.houses) {
          const d = Math.hypot(self.x - h.lot.doorX, self.y - h.lot.doorY);
          if (d < 66) {
            const label = h.ownerId === self.id
              ? '🏠 내 집 들어가기'
              : (h.isOpen ? `🚪 ${h.title} 방문` : `🔔 ${h.title} 초인종`);
            best = { type: 'enter_house', houseOwnerId: h.ownerId, label };
            break;
          }
        }
      }

      // 3. 마을 게시판 / 공원 벤치
      if (!best) {
        for (const obj of TOWN_CONFIG.objects) {
          if (Math.hypot(self.x - obj.x, self.y - obj.y) < obj.interactRadius) {
            if (obj.type === 'board') {
              best = { type: 'board', objectId: obj.id, label: '📋 마을 게시판 열기' };
            } else if (obj.type === 'room_manual') {
              best = { type: 'room_manual', objectId: obj.id, label: '📖 가상공간 사용설명서' };
            } else if (obj.type === 'bench') {
              best = {
                type: 'sit',
                objectId: obj.id,
                x: obj.x,
                y: obj.y - 4,
                label: self.pose === 'sit' ? '🧍 일어서기' : '🪑 벤치에 앉기'
              };
            }
            break;
          }
        }
      }
    } else if (PUBLIC_INTERIORS[state.roomId]) {
      const interior = PUBLIC_INTERIORS[state.roomId];
      // 1. 출구 문
      const door = interior.exitDoor;
      if (Math.hypot(self.x - door.x, self.y - door.y) < door.radius) {
        best = { type: 'exit_house', label: '🚪 도시(주택가)로 나가기' };
      }

      // 2. 시뮬레이터 / 오락실 게임기 / 대기석
      if (!best) {
        for (const obj of interior.objects) {
          if (Math.hypot(self.x - obj.x, self.y - obj.y) < obj.interactRadius) {
            if (obj.type === 'simulator') {
              best = { type: 'driving_practice', objectId: obj.id, label: '🚗 운전연습 시작하기' };
            } else if (obj.type === 'arcade_machine') {
              best = { type: 'arcade_game', objectId: obj.id, label: `🕹️ ${obj.label} 실행` };
            } else if (obj.type === 'jukebox') {
              best = { type: 'music_jukebox', objectId: obj.id, label: '🎵 음악방 주크박스 열기' };
            } else if (obj.type === 'library_kiosk') {
              best = { type: 'library_kiosk', objectId: obj.id, label: '📚 도서관 열람대 열기' };
            } else if (obj.type === 'tarot_table') {
              best = { type: 'tarot_table', objectId: obj.id, label: '🔮 신비한 타로점 보기' };
            } else if (obj.type === 'sleep_pod') {
              best = { type: 'sleep_pod', objectId: obj.id, label: '🌙 수면 음악 침대 이용' };
            } else if (obj.type === 'admin_desk') {
              best = { type: 'admin_desk', objectId: obj.id, label: '💌 관리자에게 한마디 / 관리실' };
            } else if (obj.type === 'room_manual') {
              best = { type: 'room_manual', objectId: obj.id, label: `📖 ${obj.label} 열기` };
            } else if (obj.type === 'guestbook') {
              best = { type: 'guestbook', objectId: obj.id, label: `📝 ${obj.label} 열기` };
            } else {
              best = {
                type: 'sit',
                objectId: obj.id,
                x: obj.x,
                y: obj.y,
                label: self.pose === 'sit' ? '🧍 일어서기' : `🪑 ${obj.label}에 앉기`
              };
            }
            break;
          }
        }
      }

      // 3. 실내 다른 주민 아바타
      if (!best) {
        for (const p of state.players.values()) {
          if (p.id === self.id) continue;
          if (Math.hypot(self.x - p.x, self.y - p.y) < 92) {
            best = { type: 'player', playerId: p.id, label: `🙂 ${p.nickname}님과 교류` };
            break;
          }
        }
      }
    } else if (state.roomId && state.roomId.startsWith('house:')) {
      // 1. 현관문
      const door = HOUSE_INTERIOR.exitDoor;
      if (Math.hypot(self.x - door.x, self.y - door.y) < door.radius) {
        best = { type: 'exit_house', label: '🚪 주택가로 나가기' };
      }

      // 2. 실내 이웃 아바타
      if (!best) {
        for (const p of state.players.values()) {
          if (p.id === self.id) continue;
          if (Math.hypot(self.x - p.x, self.y - p.y) < 92) {
            best = { type: 'player', playerId: p.id, label: `🙂 ${p.nickname}님과 교류` };
            break;
          }
        }
      }

      // 3. 소파 / 의자 / 방명록
      if (!best) {
        for (const obj of HOUSE_INTERIOR.objects) {
          if (Math.hypot(self.x - obj.x, self.y - obj.y) < obj.interactRadius) {
            if (obj.type === 'guestbook') {
              best = { type: 'guestbook', objectId: obj.id, label: '📖 집 방명록 열기' };
            } else if (obj.type === 'room_manual') {
              best = { type: 'room_manual', objectId: obj.id, label: '📖 집 사용설명서 열기' };
            } else {
              best = {
                type: 'sit',
                objectId: obj.id,
                x: obj.x,
                y: obj.y,
                label: self.pose === 'sit' ? '🧍 일어서기' : `🛋️ ${obj.label}에 앉기`
              };
            }
            break;
          }
        }
      }
    }

    state.activeAction = best;
    if (best) {
      btnContextAction.textContent = best.label;
      btnContextAction.classList.remove('hidden');
    } else {
      btnContextAction.classList.add('hidden');
    }
  }

  // ===== 메인 프레임 루프 =====
  function clampLocal(x, y) {
    if (state.roomId === 'town') {
      return {
        x: Math.max(40, Math.min(TOWN_CONFIG.width - 40, x)),
        y: Math.max(40, Math.min(TOWN_CONFIG.height - 40, y))
      };
    }
    const publicRoom = PUBLIC_INTERIORS[state.roomId];
    const b = publicRoom ? publicRoom.walkBounds : HOUSE_INTERIOR.walkBounds;
    return {
      x: Math.max(b.minX, Math.min(b.maxX, x)),
      y: Math.max(b.minY, Math.min(b.maxY, y))
    };
  }

  function gameLoop() {
    state.animTick += 1;
    const self = state.user ? state.players.get(state.user.id) : null;

    if (self && state.roomId) {
      let { vx, vy } = joystick.getVector();
      let moving = false;
      const speed = 3.6;

      if (vx !== 0 || vy !== 0) {
        state.moveTarget = null;
        state.pendingExitHouse = false;
        state.pendingEnterHouseId = null;
        state.pendingEnterBuildingId = null;
        state.pendingDrivingPractice = false;
        state.pendingArcadeMachine = null;
        state.pendingMusicModal = false;
        state.pendingLibraryModal = false;
        state.pendingTarotModal = false;
        state.pendingSleepModal = false;
        state.pendingAdminDesk = false;
        state.pendingManualTarget = null;
        state.pendingBoardModal = false;
        state.pendingGuestbookTarget = null;
        moving = true;
      } else if (state.moveTarget) {
        const dx = state.moveTarget.x - self.x;
        const dy = state.moveTarget.y - self.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          vx = dx / dist;
          vy = dy / dist;
          moving = true;
        } else {
          state.moveTarget = null;
          if (state.pendingExitHouse && (state.roomId.startsWith('house:') || PUBLIC_INTERIORS[state.roomId])) {
            state.pendingExitHouse = false;
            state.socket.emit('room:exit_house');
          } else if (state.pendingEnterBuildingId && state.roomId === 'town') {
            const buildingId = state.pendingEnterBuildingId;
            state.pendingEnterBuildingId = null;
            state.socket.emit('room:enter_building', { buildingId });
          } else if (state.pendingEnterHouseId && state.roomId === 'town') {
            const targetOwnerId = state.pendingEnterHouseId;
            state.pendingEnterHouseId = null;
            state.socket.emit('room:enter_house', { ownerId: targetOwnerId });
          } else if (state.pendingDrivingPractice && state.roomId === 'driving_school') {
            state.pendingDrivingPractice = false;
            openDrivingPracticeModal();
          } else if (state.pendingArcadeMachine && state.roomId === 'arcade') {
            const machineId = state.pendingArcadeMachine;
            state.pendingArcadeMachine = null;
            openArcadeMachineById(machineId);
          } else if (state.pendingMusicModal && state.roomId === 'music_room') {
            state.pendingMusicModal = false;
            openMusicRoomModal();
          } else if (state.pendingLibraryModal && state.roomId === 'library') {
            state.pendingLibraryModal = false;
            openLibraryModal();
          } else if (state.pendingTarotModal && state.roomId === 'tarot_house') {
            state.pendingTarotModal = false;
            openTarotModal();
          } else if (state.pendingSleepModal && state.roomId === 'sleep_room') {
            state.pendingSleepModal = false;
            openSleepRoomModal();
          } else if (state.pendingAdminDesk && state.roomId === 'admin_room') {
            state.pendingAdminDesk = false;
            openAdminHubModal('opinions');
          } else if (state.pendingManualTarget) {
            const targetRoom = state.pendingManualTarget;
            state.pendingManualTarget = null;
            openManualModal(targetRoom);
          } else if (state.pendingBoardModal && state.roomId === 'town') {
            state.pendingBoardModal = false;
            openTownBoardModal();
          } else if (state.pendingGuestbookTarget && (state.roomId.startsWith('house:') || PUBLIC_INTERIORS[state.roomId])) {
            state.pendingGuestbookTarget = null;
            openCurrentRoomGuestbook();
          }
        }
      }

      if (moving) {
        const next = clampLocal(self.x + vx * speed, self.y + vy * speed);
        self.x = next.x;
        self.y = next.y;
        self.renderX = next.x;
        self.renderY = next.y;
        self.pose = 'walk';
        self.seatId = null;
        self.dir = Math.abs(vx) > Math.abs(vy)
          ? (vx > 0 ? 'right' : 'left')
          : (vy > 0 ? 'down' : 'up');
      } else if (self.pose === 'walk') {
        self.pose = 'idle';
      }

      // 50ms 간격으로 서버에 위치 동기화
      const now = Date.now();
      if (state.socket && now - state.lastEmitAt >= 50) {
        if (moving || self._wasMoving) {
          state.socket.emit('player:move', {
            x: Math.round(self.x),
            y: Math.round(self.y),
            dir: self.dir,
            moving
          });
          self._wasMoving = moving;
          state.lastEmitAt = now;
        }
      }

      // 다른 플레이어 위치 보간
      for (const p of state.players.values()) {
        if (p.id === self.id) continue;
        p.renderX += (p.x - p.renderX) * 0.22;
        p.renderY += (p.y - p.renderY) * 0.22;
      }

      updateContextAction(self);
      renderer.render(state, state.animTick);
    }

    requestAnimationFrame(gameLoop);
  }

  // ===== 연결 모드 감지 & 자동 세션 복원 & PWA 서비스워커 등록 =====
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function detectTransportMode() {
    const params = new URLSearchParams(window.location.search);
    const paramServer = params.get('server');
    if (paramServer !== null) {
      const trimmed = paramServer.trim().replace(/\/+$/, '');
      if (trimmed) localStorage.setItem(SERVER_URL_KEY, trimmed);
      else localStorage.removeItem(SERVER_URL_KEY);
    }

    const candidates = [];
    const savedServer = localStorage.getItem(SERVER_URL_KEY);
    if (savedServer) candidates.push(savedServer);
    candidates.push('');

    for (const base of candidates) {
      try {
        const res = await fetch(`${base}/api/health`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.app === 'masil') {
            await loadScript(`${base}/socket.io/socket.io.js`);
            if (typeof window.io === 'function') {
              state.mode = 'server';
              state.serverBase = base;
              if (channelField) channelField.classList.add('hidden');
              if (modeBadge) {
                modeBadge.textContent = base
                  ? `🟢 실시간 서버 연결됨 (${base})`
                  : '🟢 실시간 멀티플레이 서버 연결됨';
              }
              return;
            }
          }
        }
      } catch (_) {
        /* fallback */
      }
    }

    state.mode = 'standalone';
    state.serverBase = '';
    if (authChannelInput) authChannelInput.value = state.channelCode;
    if (channelField) channelField.classList.remove('hidden');
    if (modeBadge) {
      modeBadge.textContent = '🟢 실시간 웹 멀티플레이 모드 (다른 기기·브라우저 간 무료 실시간 연결)';
    }
  }

  function renderVersionBadges(rawVer) {
    const clean = String(rawVer || window.MASIL_VERSION || '1.0.0').replace(/^v/i, '').trim();
    const label = `v${clean}`;
    const authBadge = document.getElementById('authVersionBadge');
    const hudBadge = document.getElementById('hudVersionBadge');
    if (authBadge) authBadge.textContent = label;
    if (hudBadge) hudBadge.textContent = label;
  }

  async function boot() {
    renderVersionBadges(window.MASIL_VERSION);
    initAuthSwatches();

    fetch('./version.json', { cache: 'no-store' })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((info) => {
        if (info && info.version) renderVersionBadges(info.version);
      })
      .catch(() => { /* offline fallback uses window.MASIL_VERSION */ });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        if (reg && reg.update) reg.update().catch(() => {});
      }).catch(() => { /* ignore */ });
    }

    await detectTransportMode();

    if (state.mode === 'standalone') {
      const savedToken = sessionStorage.getItem(TOKEN_KEY);
      if (savedToken) {
        const user = window.MasilStandalone.me(savedToken);
        if (user) enterWorld(savedToken, user);
        else sessionStorage.removeItem(TOKEN_KEY);
      }
      return;
    }

    const savedToken = localStorage.getItem(TOKEN_KEY);
    if (!savedToken) return;

    try {
      const res = await fetch(`${state.serverBase}/api/auth/me`, {
        headers: { Authorization: `Bearer ${savedToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        enterWorld(savedToken, data.user);
      } else {
        localStorage.removeItem(TOKEN_KEY);
      }
    } catch (_) {
      /* offline or server stopped */
    }
  }

  boot();
})();
