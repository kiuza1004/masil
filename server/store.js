'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getLotByIndex, ROOF_PALETTE, WALLPAPER_PALETTE } = require('./world');
const musicStats = require('../public/js/musicStats');
const communityStore = require('../public/js/communityStore');
const adminHubStore = require('../public/js/adminHubStore');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const AVATAR_DEFAULTS = {
  skin: '#f6d1b8',
  hair: '#3b2f2f',
  shirt: '#4a90d9',
  pants: '#3a4a63',
  accessory: 'none'
};

function createEmptyDb() {
  return {
    users: {},
    townGuestbook: [],
    houseGuestbooks: {},
    musicLedger: musicStats.createEmptyLedger(),
    community: communityStore.createEmptyCommunity(),
    adminHub: adminHubStore.createEmptyHub()
  };
}

class Store {
  constructor() {
    this.sessions = new Map(); // token -> userId
    this.db = this._load();
    this._ensureAdminAccount();
  }

  _ensureAdminAccount() {
    const adminId = musicStats.ADMIN_ID;
    const existing = this.db.users[adminId];
    if (existing) {
      if (existing.role !== 'admin') {
        existing.role = 'admin';
        this._save();
      }
      return;
    }
    const usedLots = new Set(Object.values(this.db.users).map((u) => u.house.lotIndex));
    let lotIndex = 0;
    while (usedLots.has(lotIndex)) {
      lotIndex += 1;
    }
    const lot = getLotByIndex(lotIndex);
    const { salt, hash } = this._hashPassword('kim3044');
    this.db.users[adminId] = {
      id: adminId,
      nickname: '마실 관리자',
      role: 'admin',
      salt,
      passwordHash: hash,
      avatar: { ...AVATAR_DEFAULTS, accessory: 'cap' },
      house: {
        lotIndex,
        address: lot.address,
        title: '관리자의 집',
        roofColor: ROOF_PALETTE[lotIndex % ROOF_PALETTE.length],
        wallpaperId: WALLPAPER_PALETTE[0].id,
        isOpen: true,
        welcomeMessage: '마실 관리자 공간입니다.'
      },
      createdAt: new Date().toISOString()
    };
    this.db.houseGuestbooks[adminId] = this.db.houseGuestbooks[adminId] || [];
    this._save();
  }

  _load() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (!fs.existsSync(DB_PATH)) {
        const initial = createEmptyDb();
        fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf8');
        return initial;
      }
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      const loaded = {
        users: parsed.users || {},
        townGuestbook: Array.isArray(parsed.townGuestbook) ? parsed.townGuestbook : [],
        houseGuestbooks: parsed.houseGuestbooks || {},
        musicLedger: musicStats.cloneLedger(parsed.musicLedger),
        community: parsed.community
          ? communityStore.cloneCommunity(parsed.community)
          : communityStore.createEmptyCommunity(),
        adminHub: parsed.adminHub
          ? adminHubStore.cloneHub(parsed.adminHub)
          : adminHubStore.createEmptyHub()
      };
      if (!parsed.community) {
        communityStore.migrateLegacyDbIntoCommunity(loaded.community, loaded);
      }
      return loaded;
    } catch (err) {
      console.error('[Store] DB load failed, creating backup and empty DB:', err.message);
      return createEmptyDb();
    }
  }

  _save() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${DB_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  }

  _hashPassword(password, salt) {
    const useSalt = salt || crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(String(password), useSalt, 64).toString('hex');
    return { salt: useSalt, hash: derived };
  }

  _verifyPassword(password, salt, expectedHash) {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  sanitizeId(rawId) {
    return String(rawId || '').trim().toLowerCase();
  }

  isValidId(id) {
    return /^[a-z0-9_]{3,16}$/.test(id);
  }

  sanitizeColor(color, fallback) {
    return /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? color : fallback;
  }

  register({ id, password, nickname, avatar }) {
    const cleanId = this.sanitizeId(id);
    if (!this.isValidId(cleanId)) {
      return { error: '아이디는 영문 소문자, 숫자, 밑줄(_) 조합 3~16자여야 합니다.' };
    }
    if (!password || String(password).length < 4 || String(password).length > 32) {
      return { error: '비밀번호는 4~32자여야 합니다.' };
    }
    if (this.db.users[cleanId]) {
      return { error: '이미 사용 중인 아이디입니다.' };
    }

    const cleanNick = String(nickname || cleanId).trim().slice(0, 12) || cleanId;
    const usedLots = new Set(Object.values(this.db.users).map((u) => u.house.lotIndex));
    let lotIndex = 0;
    while (usedLots.has(lotIndex)) {
      lotIndex += 1;
    }
    const lot = getLotByIndex(lotIndex);
    const { salt, hash } = this._hashPassword(password);

    const safeAvatar = {
      skin: this.sanitizeColor(avatar && avatar.skin, AVATAR_DEFAULTS.skin),
      hair: this.sanitizeColor(avatar && avatar.hair, AVATAR_DEFAULTS.hair),
      shirt: this.sanitizeColor(avatar && avatar.shirt, AVATAR_DEFAULTS.shirt),
      pants: this.sanitizeColor(avatar && avatar.pants, AVATAR_DEFAULTS.pants),
      accessory: ['none', 'cap', 'glasses', 'ribbon'].includes(avatar && avatar.accessory)
        ? avatar.accessory
        : 'none'
    };

    const user = {
      id: cleanId,
      nickname: cleanNick,
      salt,
      passwordHash: hash,
      avatar: safeAvatar,
      house: {
        lotIndex,
        address: lot.address,
        title: `${cleanNick}의 집`,
        roofColor: ROOF_PALETTE[lotIndex % ROOF_PALETTE.length],
        wallpaperId: WALLPAPER_PALETTE[0].id,
        isOpen: true,
        welcomeMessage: '편하게 놀러 오세요!'
      },
      createdAt: new Date().toISOString()
    };

    this.db.users[cleanId] = user;
    communityStore.addGuestbookEntry(
      this.db.community,
      'house',
      cleanId,
      { id: cleanId, nickname: cleanNick },
      { title: '입주 인사', content: '새 집으로 이사 왔어요! 방명록에 편하게 인사 남겨주세요.' }
    );
    this._save();

    const token = this.createSession(cleanId);
    return { token, user: this.toPublicUser(user) };
  }

  login({ id, password }) {
    const cleanId = this.sanitizeId(id);
    const user = this.db.users[cleanId];
    if (!user || !this._verifyPassword(password, user.salt, user.passwordHash)) {
      return { error: '아이디 또는 비밀번호가 일치하지 않습니다.' };
    }
    const token = this.createSession(cleanId);
    return { token, user: this.toPublicUser(user) };
  }

  createSession(userId) {
    const token = crypto.randomBytes(24).toString('hex');
    this.sessions.set(token, userId);
    return token;
  }

  getUserByToken(token) {
    if (!token) return null;
    const userId = this.sessions.get(token);
    if (!userId) return null;
    const user = this.db.users[userId];
    return user ? this.toPublicUser(user) : null;
  }

  getUserById(userId) {
    const user = this.db.users[this.sanitizeId(userId)];
    return user ? this.toPublicUser(user) : null;
  }

  toPublicUser(user) {
    return {
      id: user.id,
      nickname: user.nickname,
      role: (user.id === musicStats.ADMIN_ID || user.role === 'admin') ? 'admin' : 'user',
      avatar: { ...user.avatar },
      house: {
        ...user.house,
        lot: getLotByIndex(user.house.lotIndex)
      }
    };
  }

  getMusicLedger() {
    return musicStats.cloneLedger(this.db.musicLedger);
  }

  isSongDeleted(songId) {
    return Boolean(songId && this.db.musicLedger && this.db.musicLedger.deletedSongs && this.db.musicLedger.deletedSongs[String(songId)]);
  }

  giveMusicHeart({ userId, song, nowTs }) {
    const cleanUid = this.sanitizeId(userId);
    const user = this.db.users[cleanUid];
    if (!user) return { error: '유효하지 않은 사용자입니다.' };
    if (!song || !song.id) return { error: '유효하지 않은 음악 정보입니다.' };

    const songId = String(song.id);
    if (this.isSongDeleted(songId)) {
      return { error: '이미 삭제된 음악에는 하트를 줄 수 없습니다.' };
    }

    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const dateKey = musicStats.getKstDateKey(ts);
    if (!this.db.musicLedger.hearts[dateKey]) {
      this.db.musicLedger.hearts[dateKey] = {};
    }
    const existing = this.db.musicLedger.hearts[dateKey][cleanUid];
    if (existing && !existing.cancelled && existing.songId) {
      return {
        error: `오늘(1일 1회)은 이미 [${existing.songTitle || existing.songId}]에 하트를 주셨습니다. 해당 곡의 ❤️를 눌러 취소 후 다시 선택할 수 있습니다.`,
        alreadyUsed: true,
        existing
      };
    }

    const vote = {
      songId,
      songTitle: String(song.title || songId).trim().slice(0, 80),
      userName: user.nickname,
      givenAt: ts,
      updatedAt: ts,
      cancelled: false
    };
    this.db.musicLedger.hearts[dateKey][cleanUid] = vote;
    this._save();
    return { ok: true, dateKey, vote, ledger: this.getMusicLedger() };
  }

  cancelMusicHeart({ userId, dateKey, nowTs }) {
    const cleanUid = this.sanitizeId(userId);
    const user = this.db.users[cleanUid];
    if (!user) return { error: '유효하지 않은 사용자입니다.' };

    const ts = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const todayKey = musicStats.getKstDateKey(ts);
    if (dateKey && String(dateKey) !== todayKey) {
      return { error: '당일이 지난 하트는 취소할 수 없습니다.' };
    }

    const dayMap = this.db.musicLedger.hearts[todayKey];
    const existing = dayMap && dayMap[cleanUid];
    if (!existing || existing.cancelled || !existing.songId) {
      return { error: '오늘 하트를 준 내역이 없습니다.' };
    }

    const cancelledTitle = existing.songTitle || existing.songId;
    const prevUpdated = Number(existing.updatedAt) || Number(existing.givenAt) || 0;
    dayMap[cleanUid] = {
      songId: '',
      songTitle: '',
      userName: user.nickname,
      givenAt: 0,
      updatedAt: Math.max(ts, prevUpdated + 1),
      cancelled: true
    };
    this._save();
    return { ok: true, dateKey: todayKey, cancelledTitle, ledger: this.getMusicLedger() };
  }

  deleteMusicSong({ userId, song }) {
    const cleanUid = this.sanitizeId(userId);
    const user = this.db.users[cleanUid];
    if (!user || (user.id !== musicStats.ADMIN_ID && user.role !== 'admin')) {
      return { error: '관리자(kss_admin) 권한이 필요합니다.' };
    }
    if (!song || !song.id) {
      return { error: '삭제할 음악 정보가 올바르지 않습니다.' };
    }
    const songId = String(song.id);
    const deleted = {
      songId,
      file: String(song.file || ''),
      title: String(song.title || songId).trim().slice(0, 80),
      deletedAt: Date.now(),
      deletedBy: user.id
    };
    this.db.musicLedger.deletedSongs[songId] = deleted;
    this._save();
    return { ok: true, deleted, ledger: this.getMusicLedger() };
  }

  getAllHouses() {
    return Object.values(this.db.users).map((u) => ({
      ownerId: u.id,
      ownerName: u.nickname,
      ...u.house,
      lot: getLotByIndex(u.house.lotIndex)
    }));
  }

  updateHouse(userId, patch) {
    const user = this.db.users[userId];
    if (!user) return null;

    if (typeof patch.isOpen === 'boolean') {
      user.house.isOpen = patch.isOpen;
    }
    if (typeof patch.title === 'string') {
      const trimmed = patch.title.trim().slice(0, 20);
      if (trimmed) user.house.title = trimmed;
    }
    if (typeof patch.welcomeMessage === 'string') {
      user.house.welcomeMessage = patch.welcomeMessage.trim().slice(0, 60);
    }
    if (patch.roofColor) {
      user.house.roofColor = this.sanitizeColor(patch.roofColor, user.house.roofColor);
    }
    if (patch.wallpaperId && WALLPAPER_PALETTE.some((w) => w.id === patch.wallpaperId)) {
      user.house.wallpaperId = patch.wallpaperId;
    }

    this._save();
    return this.toPublicUser(user);
  }

  updateAvatar(userId, patch) {
    const user = this.db.users[userId];
    if (!user) return null;

    if (typeof patch.nickname === 'string') {
      const cleanNick = patch.nickname.trim().slice(0, 12);
      if (cleanNick) user.nickname = cleanNick;
    }
    if (patch.skin) user.avatar.skin = this.sanitizeColor(patch.skin, user.avatar.skin);
    if (patch.hair) user.avatar.hair = this.sanitizeColor(patch.hair, user.avatar.hair);
    if (patch.shirt) user.avatar.shirt = this.sanitizeColor(patch.shirt, user.avatar.shirt);
    if (patch.pants) user.avatar.pants = this.sanitizeColor(patch.pants, user.avatar.pants);
    if (['none', 'cap', 'glasses', 'ribbon'].includes(patch.accessory)) {
      user.avatar.accessory = patch.accessory;
    }

    this._save();
    return this.toPublicUser(user);
  }

  getGuestbookView(scope, targetId, viewerId) {
    return communityStore.getGuestbookView(this.db.community, scope, targetId, viewerId);
  }

  addGuestbookEntry(scope, targetId, authorId, payload) {
    const author = this.db.users[this.sanitizeId(authorId)];
    if (!author) return { error: '유효하지 않은 사용자입니다.' };
    if (scope === 'house' && !this.db.users[this.sanitizeId(targetId)]) {
      return { error: '존재하지 않는 집입니다.' };
    }
    const res = communityStore.addGuestbookEntry(this.db.community, scope, targetId, author, payload);
    if (!res.error) this._save();
    return res;
  }

  manageGuestbook(scope, targetId, actorId, action, payload) {
    const res = communityStore.manageGuestbook(this.db.community, scope, targetId, actorId, action, payload);
    if (res.changed) this._save();
    return res;
  }

  getTownBoardView(viewerId) {
    return communityStore.getTownBoardView(this.db.community, viewerId);
  }

  addTownBoardPost(authorId, payload) {
    const author = this.db.users[this.sanitizeId(authorId)];
    if (!author) return { error: '유효하지 않은 사용자입니다.' };
    const res = communityStore.addTownBoardPost(this.db.community, author, payload);
    if (!res.error) this._save();
    return res;
  }

  addTownBoardComment(authorId, postId, content) {
    const author = this.db.users[this.sanitizeId(authorId)];
    if (!author) return { error: '유효하지 않은 사용자입니다.' };
    const res = communityStore.addTownBoardComment(this.db.community, author, postId, content);
    if (!res.error) this._save();
    return res;
  }

  manageTownBoard(actorId, action, payload) {
    const res = communityStore.manageTownBoard(this.db.community, actorId, action, payload);
    if (res.changed) this._save();
    return res;
  }

  getTownGuestbook() {
    return this.getTownBoardView('').posts;
  }

  addTownGuestbook(userId, message) {
    const res = this.addTownBoardPost(userId, { title: String(message || '').slice(0, 48), content: message });
    return res.post || null;
  }

  getHouseGuestbook(ownerId) {
    const view = this.getGuestbookView('house', ownerId, ownerId);
    return view ? view.entries : [];
  }

  addHouseGuestbook(ownerId, authorId, message) {
    const res = this.addGuestbookEntry('house', ownerId, authorId, { content: message });
    return res.entry || null;
  }

  recordAdminRoomPresence(payload) {
    if (!this.db.adminHub) this.db.adminHub = adminHubStore.createEmptyHub();
    const rec = adminHubStore.recordRoomPresence(this.db.adminHub, payload);
    this._save();
    return rec;
  }

  removeAdminRoomUser(channel, userId) {
    if (!this.db.adminHub) this.db.adminHub = adminHubStore.createEmptyHub();
    const rec = adminHubStore.removeRoomUser(this.db.adminHub, channel, userId);
    this._save();
    return rec;
  }

  getAdminHubView(viewerId, currentChannel) {
    if (!this.db.adminHub) this.db.adminHub = adminHubStore.createEmptyHub();
    return adminHubStore.getDashboardView(this.db.adminHub, viewerId, currentChannel);
  }

  addAdminOpinion(authorId, payload) {
    if (!this.db.adminHub) this.db.adminHub = adminHubStore.createEmptyHub();
    const author = this.db.users[this.sanitizeId(authorId)];
    if (!author) return { error: '유효하지 않은 사용자입니다.' };
    const res = adminHubStore.addOpinion(this.db.adminHub, {
      ...(payload || {}),
      authorId: author.id,
      authorName: author.nickname
    });
    if (!res.error) this._save();
    return res;
  }

  replyAdminOpinion(actorId, opinionId, replyContent) {
    if (!this.db.adminHub) this.db.adminHub = adminHubStore.createEmptyHub();
    const actor = this.db.users[this.sanitizeId(actorId)];
    const res = adminHubStore.replyOpinion(
      this.db.adminHub,
      actorId,
      (actor && actor.nickname) || '마실 관리자',
      opinionId,
      replyContent
    );
    if (!res.error) this._save();
    return res;
  }

  deleteAdminOpinion(actorId, opinionId) {
    if (!this.db.adminHub) this.db.adminHub = adminHubStore.createEmptyHub();
    const res = adminHubStore.deleteOpinion(this.db.adminHub, actorId, opinionId);
    if (!res.error) this._save();
    return res;
  }
}

module.exports = { Store };
