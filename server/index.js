'use strict';

const path = require('path');
const http = require('http');
const os = require('os');
const express = require('express');
const { Server } = require('socket.io');

const { Store } = require('./store');
const { TOWN_CONFIG, HOUSE_INTERIOR, ROOF_PALETTE, WALLPAPER_PALETTE } = require('./world');
const { attachSocketHandlers } = require('./socketHandler');
const { version: PKG_VERSION } = require('../package.json');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const CORS_ORIGIN = process.env.CORS_ORIGIN || '';

function createAppServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: CORS_ORIGIN ? { origin: CORS_ORIGIN, methods: ['GET', 'POST'] } : { origin: false },
    pingInterval: 20000,
    pingTimeout: 20000
  });

  const store = new Store();

  if (CORS_ORIGIN) {
    app.use((req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      return next();
    });
  }

  app.use(express.json({ limit: '64kb' }));

  // 캐시 꼬임 방지: HTML/JS/SW는 항상 최신 버전 재검증
  app.use((req, res, next) => {
    if (req.path === '/' || req.path.endsWith('.html') || req.path.endsWith('.js') || req.path.endsWith('.css')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    }
    next();
  });

  app.use(express.static(path.join(__dirname, '..', 'public')));

  // 헬스체크
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, app: 'masil', version: PKG_VERSION });
  });

  // 월드 메타 정보 제공
  app.get('/api/world-meta', (req, res) => {
    res.json({
      town: TOWN_CONFIG,
      houseInterior: HOUSE_INTERIOR,
      roofPalette: ROOF_PALETTE,
      wallpaperPalette: WALLPAPER_PALETTE
    });
  });

  // 회원가입
  app.post('/api/auth/register', (req, res) => {
    const result = store.register(req.body || {});
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    return res.status(201).json(result);
  });

  // 로그인
  app.post('/api/auth/login', (req, res) => {
    const result = store.login(req.body || {});
    if (result.error) {
      return res.status(401).json({ error: result.error });
    }
    return res.json(result);
  });

  // 세션 복원
  app.get('/api/auth/me', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = store.getUserByToken(token);
    if (!user) {
      return res.status(401).json({ error: '유효하지 않은 세션입니다.' });
    }
    return res.json({ user });
  });

  attachSocketHandlers(io, store);

  return { app, server, io, store };
}

function getLocalLanUrls(port) {
  const urls = [];
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!Array.isArray(list)) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

if (require.main === module) {
  const { server } = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`[마실] 서버 실행 완료: http://localhost:${PORT}`);
    const lanUrls = getLocalLanUrls(PORT);
    if (lanUrls.length > 0) {
      console.log('[마실] 모바일 접속 주소 (같은 Wi-Fi):');
      lanUrls.forEach((url) => console.log(`  - ${url}`));
    }
  });
}

module.exports = { createAppServer };
