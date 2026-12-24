'use strict';

/**
 * 2D HTML5 Canvas 가상공간 렌더러 (단독 주택가 도시 + 단독 주택 실내 + 미니맵 + 아바타/말풍선/이모티콘)
 */
window.MasilRenderer = (function () {
  const {
    TOWN_CONFIG,
    HOUSE_INTERIOR,
    DRIVING_SCHOOL_INTERIOR,
    ARCADE_INTERIOR,
    MUSIC_ROOM_INTERIOR,
    LIBRARY_INTERIOR,
    TAROT_HOUSE_INTERIOR,
    SLEEP_ROOM_INTERIOR,
    ADMIN_ROOM_INTERIOR,
    WALLPAPER_MAP,
    EMOTE_EMOJI
  } = window.MasilWorld;

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawAvatarSprite(ctx, x, y, avatar, options) {
    const opts = options || {};
    const scale = opts.scale || 1;
    const pose = opts.pose || 'idle';
    const animTick = opts.animTick || 0;
    const isMoving = pose === 'walk';
    const isSitting = pose === 'sit';
    const bob = isMoving ? Math.sin(animTick * 0.24) * 3 : 0;
    const legSwing = isMoving ? Math.sin(animTick * 0.24) * 4 : 0;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // 그림자
    ctx.fillStyle = 'rgba(20, 30, 24, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 15, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // 다리
    ctx.fillStyle = (avatar && avatar.pants) || '#3a4a63';
    if (isSitting) {
      roundRect(ctx, -9, 2, 7, 9, 3);
      ctx.fill();
      roundRect(ctx, 2, 2, 7, 9, 3);
      ctx.fill();
    } else {
      roundRect(ctx, -8, 4 + legSwing * 0.5, 6, 11, 3);
      ctx.fill();
      roundRect(ctx, 2, 4 - legSwing * 0.5, 6, 11, 3);
      ctx.fill();
    }

    // 몸통 (상의)
    ctx.fillStyle = (avatar && avatar.shirt) || '#4a90d9';
    roundRect(ctx, -12, -12 + bob, 24, 19, 8);
    ctx.fill();

    // 팔
    ctx.fillStyle = (avatar && avatar.skin) || '#f6d1b8';
    ctx.beginPath();
    ctx.arc(-13, -3 + bob, 4, 0, Math.PI * 2);
    ctx.arc(13, -3 + bob, 4, 0, Math.PI * 2);
    ctx.fill();

    // 머리
    ctx.fillStyle = (avatar && avatar.skin) || '#f6d1b8';
    ctx.beginPath();
    ctx.arc(0, -23 + bob, 13, 0, Math.PI * 2);
    ctx.fill();

    // 머리카락
    ctx.fillStyle = (avatar && avatar.hair) || '#3b2f2f';
    ctx.beginPath();
    ctx.arc(0, -26 + bob, 13.5, Math.PI, Math.PI * 2);
    ctx.fill();
    roundRect(ctx, -13, -29 + bob, 26, 7, 4);
    ctx.fill();

    // 눈
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(-4.5, -22 + bob, 1.8, 0, Math.PI * 2);
    ctx.arc(4.5, -22 + bob, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // 볼터치
    ctx.fillStyle = 'rgba(235, 110, 110, 0.35)';
    ctx.beginPath();
    ctx.arc(-8, -19 + bob, 2.3, 0, Math.PI * 2);
    ctx.arc(8, -19 + bob, 2.3, 0, Math.PI * 2);
    ctx.fill();

    // 소품
    const acc = avatar && avatar.accessory;
    if (acc === 'cap') {
      ctx.fillStyle = '#e06d53';
      ctx.beginPath();
      ctx.arc(0, -29 + bob, 13, Math.PI, Math.PI * 2);
      ctx.fill();
      roundRect(ctx, -15, -31 + bob, 30, 4.5, 2);
      ctx.fill();
    } else if (acc === 'glasses') {
      ctx.strokeStyle = '#2b3238';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-9, -25 + bob, 7, 5);
      ctx.strokeRect(2, -25 + bob, 7, 5);
      ctx.beginPath();
      ctx.moveTo(-2, -22.5 + bob);
      ctx.lineTo(2, -22.5 + bob);
      ctx.stroke();
    } else if (acc === 'ribbon') {
      ctx.fillStyle = '#e85d8a';
      ctx.beginPath();
      ctx.arc(-7, -34 + bob, 4, 0, Math.PI * 2);
      ctx.arc(7, -34 + bob, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff9bb8';
      ctx.beginPath();
      ctx.arc(0, -34 + bob, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const camera = { x: HOUSE_INTERIOR.spawnX, y: HOUSE_INTERIOR.spawnY, zoom: 1 };
    let lastDpr = 0;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      camera.zoom = rect.width < 480 ? 0.92 : 1;
      lastDpr = dpr;
    }

    function snapCamera(x, y) {
      if (Number.isFinite(x) && Number.isFinite(y)) {
        camera.x = x;
        camera.y = y;
      }
    }

    function screenToWorld(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const cx = Number.isFinite(camera.x) ? camera.x : 0;
      const cy = Number.isFinite(camera.y) ? camera.y : 0;
      return {
        x: (sx - rect.width / 2) / camera.zoom + cx,
        y: (sy - rect.height / 2) / camera.zoom + cy
      };
    }

    function drawTree(x, y) {
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath();
      ctx.ellipse(x, y + 18, 20, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#7f5539';
      roundRect(ctx, x - 5, y - 4, 10, 22, 4);
      ctx.fill();

      ctx.fillStyle = '#5c946e';
      ctx.beginPath();
      ctx.arc(x, y - 16, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#73ab84';
      ctx.beginPath();
      ctx.arc(x - 5, y - 22, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawDrivingSchoolExterior(b, highlight) {
      // 연습 트랙 마당
      ctx.fillStyle = '#dfe5ec';
      roundRect(ctx, b.x - 14, b.y - 10, b.width + 28, b.height + 195, 16);
      ctx.fill();
      ctx.strokeStyle = '#9db1c4';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 미니 주행 연습 트랙 (아스팔트)
      ctx.fillStyle = '#5f6872';
      roundRect(ctx, b.x - 2, b.y + b.height + 24, b.width + 4, 132, 12);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([10, 8]);
      roundRect(ctx, b.x + 16, b.y + b.height + 42, b.width - 32, 96, 8);
      ctx.stroke();
      ctx.setLineDash([]);

      // 주황색 라바콘
      const cones = [
        [b.x + 12, b.y + b.height + 36],
        [b.x + b.width - 12, b.y + b.height + 36],
        [b.x + 12, b.y + b.height + 144],
        [b.x + b.width - 12, b.y + b.height + 144]
      ];
      cones.forEach(([cx, cy]) => {
        ctx.fillStyle = '#f27405';
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      });

      // 건물 그림자 & 외벽
      ctx.fillStyle = 'rgba(25, 35, 50, 0.16)';
      roundRect(ctx, b.x + 8, b.y + 10, b.width, b.height, 12);
      ctx.fill();

      ctx.fillStyle = '#f7fbff';
      roundRect(ctx, b.x, b.y + 28, b.width, b.height - 28, 10);
      ctx.fill();
      ctx.strokeStyle = '#9bb2c9';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 파란/노란 교습소 간판 지붕
      ctx.fillStyle = '#245c94';
      roundRect(ctx, b.x - 6, b.y, b.width + 12, 46, 10);
      ctx.fill();
      ctx.fillStyle = '#f4d35e';
      ctx.fillRect(b.x + 4, b.y + 40, b.width - 8, 5);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🚗 마실 운전교습소', b.x + b.width / 2, b.y + 22);

      // 시뮬레이터 창문 & 정문
      ctx.fillStyle = '#99d5f2';
      roundRect(ctx, b.x + 18, b.y + 62, 76, 46, 6);
      ctx.fill();
      ctx.fillStyle = '#334e68';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('모션 드라이브', b.x + 56, b.y + 85);

      ctx.fillStyle = '#2b4c6f';
      roundRect(ctx, b.x + 114, b.y + 72, 48, 82, 6);
      ctx.fill();
      ctx.fillStyle = '#f4d35e';
      ctx.beginPath();
      ctx.arc(b.x + 153, b.y + 112, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // 입구 표지판
      ctx.fillStyle = '#245c94';
      roundRect(ctx, b.doorX - 54, b.doorY - 12, 108, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('🚗 교습소 입구', b.doorX, b.doorY);

      if (highlight) {
        ctx.strokeStyle = '#e06d53';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.doorX, b.doorY, 28, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawArcadeExterior(b, highlight, animTick) {
      // 오락실 앞 네온 광장 바닥
      ctx.fillStyle = '#e3dff0';
      roundRect(ctx, b.x - 14, b.y - 10, b.width + 28, b.height + 64, 16);
      ctx.fill();
      ctx.strokeStyle = '#a799d4';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 그림자 & 외벽
      ctx.fillStyle = 'rgba(28, 22, 48, 0.2)';
      roundRect(ctx, b.x + 8, b.y + 10, b.width, b.height, 12);
      ctx.fill();

      ctx.fillStyle = '#25213d';
      roundRect(ctx, b.x, b.y + 28, b.width, b.height - 28, 10);
      ctx.fill();
      ctx.strokeStyle = '#6c5ce7';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // 네온 간판 지붕
      const glow = 0.75 + Math.sin(animTick * 0.12) * 0.25;
      ctx.fillStyle = '#5f3dc4';
      roundRect(ctx, b.x - 6, b.y, b.width + 12, 46, 10);
      ctx.fill();
      ctx.strokeStyle = `rgba(94, 234, 212, ${glow.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🕹️ 마실 오락실', b.x + b.width / 2, b.y + 22);

      // 쇼윈도 게임 포스터 & 출입문
      ctx.fillStyle = '#38bdf8';
      roundRect(ctx, b.x + 16, b.y + 62, 72, 46, 6);
      ctx.fill();
      ctx.fillStyle = '#1e1b38';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('게임 2종', b.x + 52, b.y + 85);

      ctx.fillStyle = '#f43f5e';
      roundRect(ctx, b.x + 108, b.y + 72, 48, 82, 6);
      ctx.fill();
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.arc(b.x + 146, b.y + 112, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // 입구 표지판
      ctx.fillStyle = '#5f3dc4';
      roundRect(ctx, b.doorX - 52, b.doorY - 12, 104, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('🕹️ 오락실 입구', b.doorX, b.doorY);

      if (highlight) {
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.doorX, b.doorY, 28, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawMusicRoomExterior(b, highlight, animTick, isPlayingTown) {
      // 음악방 마당
      ctx.fillStyle = '#f8e6ee';
      roundRect(ctx, b.x - 14, b.y - 10, b.width + 28, b.height + 64, 16);
      ctx.fill();
      ctx.strokeStyle = '#e69db8';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 그림자 & 외벽
      ctx.fillStyle = 'rgba(42, 22, 34, 0.16)';
      roundRect(ctx, b.x + 8, b.y + 10, b.width, b.height, 12);
      ctx.fill();

      ctx.fillStyle = '#fff5f8';
      roundRect(ctx, b.x, b.y + 28, b.width, b.height - 28, 10);
      ctx.fill();
      ctx.strokeStyle = '#e64980';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 레코드/코랄 지붕 간판
      ctx.fillStyle = '#c2255c';
      roundRect(ctx, b.x - 6, b.y, b.width + 12, 46, 10);
      ctx.fill();
      ctx.fillStyle = '#ffd43b';
      ctx.fillRect(b.x + 4, b.y + 40, b.width - 8, 4);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🎵 마실 음악방', b.x + b.width / 2, b.y + 22);

      // 레코드판 창문 & 출입구
      ctx.fillStyle = '#2b2d42';
      ctx.beginPath();
      ctx.arc(b.x + 50, b.y + 86, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff6b6b';
      ctx.beginPath();
      ctx.arc(b.x + 50, b.y + 86, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#a61e4d';
      roundRect(ctx, b.x + 108, b.y + 70, 48, 76, 6);
      ctx.fill();
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.arc(b.x + 146, b.y + 108, 3.5, 0, Math.PI * 2);
      ctx.fill();

      if (isPlayingTown) {
        const floatY = Math.sin(animTick * 0.14) * 5;
        ctx.fillStyle = '#e64980';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText('♪ ♫', b.x + b.width / 2, b.y - 16 + floatY);
      }

      // 입구 표지판
      ctx.fillStyle = '#c2255c';
      roundRect(ctx, b.doorX - 52, b.doorY - 12, 104, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('🎵 음악방 입구', b.doorX, b.doorY);

      if (highlight) {
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.doorX, b.doorY, 28, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawLibraryExterior(b, highlight) {
      // 도서관 앞 정원 바닥
      ctx.fillStyle = '#e4efe7';
      roundRect(ctx, b.x - 14, b.y - 10, b.width + 28, b.height + 64, 16);
      ctx.fill();
      ctx.strokeStyle = '#97bf9f';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 그림자 & 크림 벽돌 외벽
      ctx.fillStyle = 'rgba(28, 42, 32, 0.16)';
      roundRect(ctx, b.x + 8, b.y + 10, b.width, b.height, 12);
      ctx.fill();

      ctx.fillStyle = '#fffaf0';
      roundRect(ctx, b.x, b.y + 28, b.width, b.height - 28, 10);
      ctx.fill();
      ctx.strokeStyle = '#2b6e4f';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 포레스트 그린 지붕 간판
      ctx.fillStyle = '#2b6e4f';
      roundRect(ctx, b.x - 6, b.y, b.width + 12, 46, 10);
      ctx.fill();
      ctx.fillStyle = '#f4d35e';
      ctx.fillRect(b.x + 4, b.y + 40, b.width - 8, 4);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('📚 마실 도서관', b.x + b.width / 2, b.y + 22);

      // 책장 창문 (색색 책 등) & 나무 출입문
      ctx.fillStyle = '#d8e8dc';
      roundRect(ctx, b.x + 16, b.y + 62, 78, 50, 6);
      ctx.fill();
      const spineColors = ['#e06d53', '#3b82f6', '#f4d35e', '#9c78b8', '#4f8a6e', '#e64980'];
      spineColors.forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.fillRect(b.x + 22 + i * 11, b.y + 72, 8, 34);
      });

      ctx.fillStyle = '#7f5539';
      roundRect(ctx, b.x + 114, b.y + 70, 48, 84, 6);
      ctx.fill();
      ctx.fillStyle = '#f4d35e';
      ctx.beginPath();
      ctx.arc(b.x + 152, b.y + 112, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // 입구 표지판
      ctx.fillStyle = '#2b6e4f';
      roundRect(ctx, b.doorX - 52, b.doorY - 12, 104, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('📚 도서관 입구', b.doorX, b.doorY);

      if (highlight) {
        ctx.strokeStyle = '#f4d35e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.doorX, b.doorY, 28, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawCommercialBuilding(b, state, animTick) {
      if (b.type === 'library') {
        const isNear = state.activeAction && state.activeAction.buildingId === b.id;
        drawLibraryExterior(b, isNear);
        return;
      }
      if (b.type === 'driving_school') {
        const isNear = state.activeAction && state.activeAction.buildingId === b.id;
        drawDrivingSchoolExterior(b, isNear);
        return;
      }
      if (b.type === 'arcade') {
        const isNear = state.activeAction && state.activeAction.buildingId === b.id;
        drawArcadeExterior(b, isNear, animTick);
        return;
      }
      if (b.type === 'music_room') {
        const isNear = state.activeAction && state.activeAction.buildingId === b.id;
        const isPlayingTown = Boolean(state.townMusic && state.townMusic.current);
        drawMusicRoomExterior(b, isNear, animTick, isPlayingTown);
        return;
      }
      if (b.type === 'tarot_house') {
        const isNear = state.activeAction && state.activeAction.buildingId === b.id;
        drawTarotHouseExterior(b, isNear, animTick);
        return;
      }
      if (b.type === 'sleep_room') {
        const isNear = state.activeAction && state.activeAction.buildingId === b.id;
        drawSleepRoomExterior(b, isNear, animTick);
        return;
      }
      if (b.type === 'admin_room') {
        const isNear = state.activeAction && state.activeAction.buildingId === b.id;
        drawAdminRoomExterior(b, isNear, animTick);
        return;
      }
      // 마당/테라스 바닥
      ctx.fillStyle = '#ebe3d3';
      roundRect(ctx, b.x - 14, b.y - 10, b.width + 28, b.height + 52, 14);
      ctx.fill();

      // 그림자
      ctx.fillStyle = 'rgba(30, 40, 32, 0.14)';
      roundRect(ctx, b.x + 8, b.y + 10, b.width, b.height, 12);
      ctx.fill();

      // 건물 외벽
      ctx.fillStyle = b.type === 'cafe' ? '#fff7eb' : '#f4f9ff';
      roundRect(ctx, b.x, b.y + 28, b.width, b.height - 28, 10);
      ctx.fill();
      ctx.strokeStyle = '#cbbca6';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 어닝/지붕
      ctx.fillStyle = b.type === 'cafe' ? '#8c5a3c' : '#3a7ca5';
      roundRect(ctx, b.x - 6, b.y, b.width + 12, 44, 10);
      ctx.fill();

      // 간판
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.type === 'cafe' ? '☕ 마실 카페' : '🏪 동네 편의점', b.x + b.width / 2, b.y + 22);

      // 유리창 & 출입구
      ctx.fillStyle = '#a7d7ef';
      roundRect(ctx, b.x + 18, b.y + 62, 74, 46, 6);
      ctx.fill();
      ctx.fillStyle = '#6f4e37';
      roundRect(ctx, b.x + 114, b.y + 70, 46, 78, 6);
      ctx.fill();
    }

    function drawHouseExterior(house, selfId, highlight) {
      const lot = house.lot;
      const isMine = house.ownerId === selfId;

      // 마당 잔디 울타리
      ctx.fillStyle = isMine ? '#d6ebd0' : '#dfebd7';
      roundRect(ctx, lot.x - 14, lot.y - 12, lot.width + 28, lot.height + 42, 16);
      ctx.fill();
      ctx.strokeStyle = isMine ? '#4f8a6e' : '#b7c8ae';
      ctx.lineWidth = isMine ? 3 : 2;
      ctx.stroke();

      // 집 그림자
      ctx.fillStyle = 'rgba(30, 40, 32, 0.14)';
      roundRect(ctx, lot.x + 6, lot.y + 10, lot.width, lot.height, 12);
      ctx.fill();

      // 외벽
      ctx.fillStyle = '#fffaf0';
      roundRect(ctx, lot.x, lot.y + 38, lot.width, lot.height - 38, 10);
      ctx.fill();
      ctx.strokeStyle = '#d4c6b2';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 지붕
      ctx.fillStyle = house.roofColor || '#e06d53';
      ctx.beginPath();
      ctx.moveTo(lot.x - 8, lot.y + 48);
      ctx.lineTo(lot.x + lot.width / 2, lot.y - 4);
      ctx.lineTo(lot.x + lot.width + 8, lot.y + 48);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 창문 2개
      ctx.fillStyle = '#9dd0ec';
      roundRect(ctx, lot.x + 20, lot.y + 68, 36, 30, 6);
      ctx.fill();
      roundRect(ctx, lot.x + lot.width - 56, lot.y + 68, 36, 30, 6);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(lot.x + 20, lot.y + 68, 36, 30);
      ctx.strokeRect(lot.x + lot.width - 56, lot.y + 68, 36, 30);

      // 현관문
      const doorW = 36;
      const doorH = 48;
      const dx = lot.x + lot.width / 2 - doorW / 2;
      const dy = lot.y + lot.height - doorH;
      ctx.fillStyle = house.isOpen ? '#8b5e3c' : '#5e4b45';
      roundRect(ctx, dx, dy, doorW, doorH, 6);
      ctx.fill();
      ctx.fillStyle = '#f2d06b';
      ctx.beginPath();
      ctx.arc(dx + doorW - 8, dy + 25, 3, 0, Math.PI * 2);
      ctx.fill();

      // 대문 앞 발판 하이라이트
      if (highlight) {
        ctx.strokeStyle = '#e06d53';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(lot.doorX, lot.doorY, 24, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 주소 + 문패
      ctx.fillStyle = '#5c665f';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lot.address || '', lot.x + lot.width / 2, lot.y + 54);

      const label = `${house.isOpen ? '🔓' : '🔒'} ${house.title}`;
      ctx.font = 'bold 11px sans-serif';
      const tw = ctx.measureText(label).width;
      const pillW = tw + 16;
      const px = lot.x + lot.width / 2 - pillW / 2;
      const py = lot.y + lot.height + 6;

      ctx.fillStyle = isMine ? '#4f8a6e' : 'rgba(39, 48, 42, 0.85)';
      roundRect(ctx, px, py, pillW, 21, 10);
      ctx.fill();

      ctx.fillStyle = '#fff';
      ctx.fillText(label, lot.x + lot.width / 2, py + 11);
    }

    function drawTown(state, animTick) {
      // 잔디 배경
      ctx.fillStyle = '#cfe4c2';
      ctx.fillRect(0, 0, TOWN_CONFIG.width, TOWN_CONFIG.height);

      // 인도(보도블록)
      ctx.fillStyle = '#efe7d6';
      ctx.fillRect(0, 296, TOWN_CONFIG.width, 118); // 북쪽 보도+도로
      ctx.fillRect(0, 986, TOWN_CONFIG.width, 118); // 남쪽 보도+도로
      ctx.fillRect(284, 0, 82, TOWN_CONFIG.height); // 서쪽 세로 도로
      ctx.fillRect(1404, 0, 82, TOWN_CONFIG.height); // 동쪽 세로 도로

      // 아스팔트 도로
      ctx.fillStyle = '#6c757d';
      ctx.fillRect(0, 316, TOWN_CONFIG.width, 78);
      ctx.fillRect(0, 1006, TOWN_CONFIG.width, 78);
      ctx.fillRect(298, 0, 54, TOWN_CONFIG.height);
      ctx.fillRect(1418, 0, 54, TOWN_CONFIG.height);

      // 도로 중앙 차선 (노란 점선)
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 3;
      ctx.setLineDash([18, 16]);
      ctx.beginPath();
      ctx.moveTo(0, 355);
      ctx.lineTo(TOWN_CONFIG.width, 355);
      ctx.moveTo(0, 1045);
      ctx.lineTo(TOWN_CONFIG.width, 1045);
      ctx.moveTo(325, 0);
      ctx.lineTo(325, TOWN_CONFIG.height);
      ctx.moveTo(1445, 0);
      ctx.lineTo(1445, TOWN_CONFIG.height);
      ctx.stroke();
      ctx.setLineDash([]);

      // 횡단보도
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      for (const cx of [620, 900, 1180]) {
        for (let i = 0; i < 4; i += 1) {
          ctx.fillRect(cx - 22 + i * 12, 322, 7, 66);
          ctx.fillRect(cx - 22 + i * 12, 1012, 7, 66);
        }
      }

      // 중앙 공원 광장
      const park = TOWN_CONFIG.park;
      ctx.fillStyle = '#b9d8ad';
      roundRect(ctx, park.x, park.y, park.width, park.height, 34);
      ctx.fill();
      ctx.strokeStyle = '#97bf8b';
      ctx.lineWidth = 3;
      ctx.stroke();

      // 광장 바닥 돌길
      ctx.fillStyle = '#ede5d6';
      ctx.beginPath();
      ctx.arc(park.fountain.x, park.fountain.y, 128, 0, Math.PI * 2);
      ctx.fill();

      // 중앙 분수대
      const f = park.fountain;
      ctx.fillStyle = '#d3cdc0';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#79c2e3';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius - 10, 0, Math.PI * 2);
      ctx.fill();
      const ripple = 14 + Math.sin(animTick * 0.08) * 7;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, ripple, 0, Math.PI * 2);
      ctx.stroke();

      // 상가 건물 (마실 도서관, 운전교습소, 오락실, 음악방)
      for (const b of TOWN_CONFIG.buildings) {
        drawCommercialBuilding(b, state, animTick);
      }

      // 공용 오브젝트 (마을 게시판, 공원 벤치)
      for (const obj of TOWN_CONFIG.objects) {
        const isNear = state.activeAction && state.activeAction.objectId === obj.id;
        if (obj.type === 'board') {
          ctx.fillStyle = '#7f5539';
          ctx.fillRect(obj.x - 36, obj.y - 28, 72, 42);
          ctx.fillStyle = '#f5e8cf';
          ctx.fillRect(obj.x - 31, obj.y - 23, 62, 32);
          ctx.fillStyle = '#8d6e63';
          ctx.fillRect(obj.x - 26, obj.y + 14, 6, 12);
          ctx.fillRect(obj.x + 20, obj.y + 14, 6, 12);
          ctx.fillStyle = '#4a3728';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('마을게시판', obj.x, obj.y - 5);
        } else if (obj.type === 'room_manual') {
          ctx.fillStyle = '#4f8a6e';
          roundRect(ctx, obj.x - 34, obj.y - 24, 68, 38, 8);
          ctx.fill();
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#8d6e63';
          ctx.fillRect(obj.x - 4, obj.y + 14, 8, 12);
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('📖 사용법', obj.x, obj.y - 5);
        } else if (obj.type === 'bench') {
          ctx.fillStyle = '#a47148';
          roundRect(ctx, obj.x - 28, obj.y - 10, 56, 20, 5);
          ctx.fill();
          ctx.fillStyle = '#7f5539';
          roundRect(ctx, obj.x - 28, obj.y - 16, 56, 7, 3);
          ctx.fill();
        }
        if (isNear) {
          ctx.strokeStyle = '#e06d53';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(obj.x, obj.y, 36, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 단독 주택들
      for (const house of state.houses) {
        const isNear = state.activeAction && state.activeAction.houseOwnerId === house.ownerId;
        drawHouseExterior(house, state.user.id, isNear);
      }

      // 가로수
      for (const t of TOWN_CONFIG.trees) {
        drawTree(t.x, t.y);
      }
    }

    function drawHouseInterior(state, animTick) {
      const meta = state.houseMeta || {};
      const wp = WALLPAPER_MAP[meta.wallpaperId] || WALLPAPER_MAP.cream;
      const w = HOUSE_INTERIOR.width;
      const h = HOUSE_INTERIOR.height;

      // 집 바깥 정원 & 주택가 도로 미리보기 (답답한 검정 배경 제거)
      ctx.fillStyle = '#cfe4c2';
      ctx.fillRect(-700, -700, w + 1400, h + 1400);
      ctx.fillStyle = '#e7decb';
      ctx.fillRect(-700, h + 30, w + 1400, 120);
      ctx.fillStyle = '#b9d8ad';
      roundRect(ctx, -18, -18, w + 36, h + 46, 26);
      ctx.fill();

      // 실내 바닥 (원목 마루)
      ctx.fillStyle = wp.floor;
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.fill();

      // 마루 줄무늬
      ctx.strokeStyle = 'rgba(110, 75, 45, 0.14)';
      ctx.lineWidth = 1;
      for (let py = 104; py < h - 30; py += 28) {
        ctx.beginPath();
        ctx.moveTo(32, py);
        ctx.lineTo(w - 32, py);
        ctx.stroke();
      }

      // 북쪽 벽지
      ctx.fillStyle = wp.wall;
      roundRect(ctx, 24, 24, w - 48, 86, 14);
      ctx.fill();
      ctx.strokeStyle = '#9c8a72';
      ctx.lineWidth = 5;
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.stroke();

      // 창문 2개
      ctx.fillStyle = '#bce0f4';
      roundRect(ctx, 110, 40, 110, 50, 8);
      ctx.fill();
      roundRect(ctx, 500, 40, 110, 50, 8);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.strokeRect(110, 40, 110, 50);
      ctx.strokeRect(500, 40, 110, 50);

      // 거실 러그
      ctx.fillStyle = 'rgba(255, 250, 240, 0.72)';
      roundRect(ctx, 230, 225, 260, 155, 22);
      ctx.fill();
      ctx.strokeStyle = '#d9b596';
      ctx.lineWidth = 3;
      ctx.stroke();

      // 소파
      ctx.fillStyle = '#6f9c82';
      roundRect(ctx, 285, 175, 150, 52, 12);
      ctx.fill();
      ctx.fillStyle = '#537d65';
      roundRect(ctx, 285, 165, 150, 18, 8);
      ctx.fill();

      // 거실 테이블
      ctx.fillStyle = '#a47148';
      roundRect(ctx, 305, 268, 110, 58, 10);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(342, 294, 8, 0, Math.PI * 2);
      ctx.arc(378, 298, 8, 0, Math.PI * 2);
      ctx.fill();

      // 창가 책상 & 의자
      ctx.fillStyle = '#b08968';
      roundRect(ctx, 115, 130, 100, 40, 6);
      ctx.fill();
      ctx.fillStyle = '#e09f5a';
      roundRect(ctx, 145, 176, 40, 28, 8);
      ctx.fill();

      // 집 방명록 테이블
      ctx.fillStyle = '#8b5e3c';
      roundRect(ctx, 525, 150, 80, 46, 8);
      ctx.fill();
      ctx.fillStyle = '#fffdf5';
      roundRect(ctx, 542, 160, 46, 26, 4);
      ctx.fill();
      ctx.fillStyle = '#4a3728';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('방명록', 565, 177);

      // 화분
      ctx.fillStyle = '#c86d51';
      ctx.beginPath();
      ctx.arc(82, 435, 18, 0, Math.PI * 2);
      ctx.arc(638, 435, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4f8a6e';
      ctx.beginPath();
      ctx.arc(82, 428, 13, 0, Math.PI * 2);
      ctx.arc(638, 428, 13, 0, Math.PI * 2);
      ctx.fill();

      drawRoomManualStand(HOUSE_INTERIOR, state, animTick);

      // 현관문 (밖으로 나가기 안내 강조)
      const door = HOUSE_INTERIOR.exitDoor;
      const bounce = Math.sin(animTick * 0.12) * 3;
      ctx.fillStyle = '#e06d53';
      roundRect(ctx, door.x - 62, door.y - 20, 124, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🚪 도시로 나가기', door.x, door.y);

      ctx.fillStyle = '#e06d53';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('▼ 여기를 탭하면 밖으로 나가요', door.x, door.y - 34 + bounce);
    }

    function drawFacilityGuestbook(interior, state, animTick) {
      const gb = (interior && interior.objects || []).find((o) => o.type === 'guestbook');
      if (!gb) return;
      const isNear = state.activeAction && state.activeAction.objectId === gb.id;
      const pulse = Math.sin(animTick * 0.1) * 2.5;

      // 테이블 & 방명록 노트
      ctx.fillStyle = '#8b5e3c';
      roundRect(ctx, gb.x - 42, gb.y - 24, 84, 48, 8);
      ctx.fill();
      ctx.fillStyle = '#fff9db';
      roundRect(ctx, gb.x - 24, gb.y - 16, 48, 30, 4);
      ctx.fill();
      ctx.strokeStyle = '#d4a373';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(gb.x - 24, gb.y - 16, 48, 30);

      // 노트 줄무늬
      ctx.strokeStyle = '#b0c4de';
      ctx.lineWidth = 1;
      for (let ly = -8; ly <= 8; ly += 6) {
        ctx.beginPath();
        ctx.moveTo(gb.x - 18, gb.y + ly);
        ctx.lineTo(gb.x + 18, gb.y + ly);
        ctx.stroke();
      }

      // 상단 라벨 배지
      ctx.fillStyle = '#fff3bf';
      roundRect(ctx, gb.x - 46, gb.y - 52 + pulse * 0.35, 92, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#5c3d2e';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('📝 방명록 (탭)', gb.x, gb.y - 42 + pulse * 0.35);

      if (isNear) {
        ctx.strokeStyle = '#f4d35e';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(gb.x, gb.y, 48, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawRoomManualStand(interior, state, animTick) {
      const m = (interior && interior.objects || []).find((o) => o.type === 'room_manual');
      if (!m) return;
      const isNear = state.activeAction && state.activeAction.objectId === m.id;
      const pulse = Math.sin(animTick * 0.1 + 1.4) * 2.5;

      // 우드 거치대 & 펼친 안내 책자
      ctx.fillStyle = '#3b6d55';
      roundRect(ctx, m.x - 38, m.y - 22, 76, 44, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, m.x - 26, m.y - 14, 24, 28, 3);
      ctx.fill();
      roundRect(ctx, m.x + 2, m.y - 14, 24, 28, 3);
      ctx.fill();
      ctx.strokeStyle = '#9ec5b0';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(m.x - 26, m.y - 14, 24, 28);
      ctx.strokeRect(m.x + 2, m.y - 14, 24, 28);

      // 상단 설명서 라벨 배지
      ctx.fillStyle = '#dff1e7';
      roundRect(ctx, m.x - 46, m.y - 50 + pulse * 0.35, 92, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#1b4332';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('📖 설명서 (탭)', m.x, m.y - 40 + pulse * 0.35);

      if (isNear) {
        ctx.strokeStyle = '#63e6be';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 46, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawDrivingSchoolInterior(state, animTick) {
      const w = DRIVING_SCHOOL_INTERIOR.width;
      const h = DRIVING_SCHOOL_INTERIOR.height;

      // 바깥 주택가 마당 미리보기
      ctx.fillStyle = '#cfe4c2';
      ctx.fillRect(-700, -700, w + 1400, h + 1400);
      ctx.fillStyle = '#5f6872';
      ctx.fillRect(-700, h + 28, w + 1400, 120);

      // 교습소 실내 바닥
      ctx.fillStyle = '#e7edf3';
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.fill();

      // 트랙 매트
      ctx.fillStyle = '#485461';
      roundRect(ctx, 68, 140, w - 136, h - 220, 18);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 12]);
      roundRect(ctx, 92, 164, w - 184, h - 268, 14);
      ctx.stroke();
      ctx.setLineDash([]);

      // 북쪽 벽 & 안전 수칙 게시판
      ctx.fillStyle = '#d3e1ee';
      roundRect(ctx, 24, 24, w - 48, 86, 14);
      ctx.fill();
      ctx.strokeStyle = '#6f8aa6';
      ctx.lineWidth = 5;
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.stroke();

      // 교습소 중앙 배너
      ctx.fillStyle = '#245c94';
      roundRect(ctx, 200, 40, 360, 48, 10);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🚗 마실 운전교습소 · 3D 운전연습장', 380, 64);

      // 대기 의자 (380, 205)
      ctx.fillStyle = '#5b8fb9';
      roundRect(ctx, 340, 188, 80, 34, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('대기석', 380, 205);

      // 운전연습 시뮬레이터 2대
      const sims = DRIVING_SCHOOL_INTERIOR.objects.filter((o) => o.type === 'simulator');
      const pulse = Math.sin(animTick * 0.1) * 3;
      sims.forEach((sim, idx) => {
        const isNear = state.activeAction && state.activeAction.objectId === sim.id;

        // 부스 바닥 패드
        ctx.fillStyle = isNear ? 'rgba(244, 211, 94, 0.35)' : 'rgba(255, 255, 255, 0.14)';
        roundRect(ctx, sim.x - 86, sim.y - 68, 172, 136, 16);
        ctx.fill();

        // 3D 드라이빙 화면 모니터
        ctx.fillStyle = '#1f2933';
        roundRect(ctx, sim.x - 66, sim.y - 54, 132, 54, 8);
        ctx.fill();
        ctx.fillStyle = '#5ec4f3';
        roundRect(ctx, sim.x - 58, sim.y - 46, 116, 38, 5);
        ctx.fill();
        ctx.fillStyle = '#1e3a5f';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('Motion Driver 1', sim.x, sim.y - 27);

        // 운전석 & 핸들
        ctx.fillStyle = '#e06d53';
        roundRect(ctx, sim.x - 30, sim.y + 8, 60, 40, 10);
        ctx.fill();
        ctx.strokeStyle = '#222';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sim.x, sim.y + 10, 14, 0, Math.PI * 2);
        ctx.stroke();

        // 안내 배지
        ctx.fillStyle = '#f4d35e';
        roundRect(ctx, sim.x - 68, sim.y - 82 + pulse * 0.4, 136, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#243b53';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(`🎮 운전연습 ${idx + 1}번 (탭)`, sim.x, sim.y - 71 + pulse * 0.4);

        if (isNear) {
          ctx.strokeStyle = '#f4d35e';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(sim.x, sim.y, 76, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      drawRoomManualStand(DRIVING_SCHOOL_INTERIOR, state, animTick);
      drawFacilityGuestbook(DRIVING_SCHOOL_INTERIOR, state, animTick);

      // 출구 문
      const door = DRIVING_SCHOOL_INTERIOR.exitDoor;
      ctx.fillStyle = '#e06d53';
      roundRect(ctx, door.x - 66, door.y - 20, 132, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('🚪 도시로 나가기', door.x, door.y);
    }

    function drawArcadeInterior(state, animTick) {
      const w = ARCADE_INTERIOR.width;
      const h = ARCADE_INTERIOR.height;

      // 바깥 정원 & 거리 미리보기
      ctx.fillStyle = '#cfe4c2';
      ctx.fillRect(-700, -700, w + 1400, h + 1400);
      ctx.fillStyle = '#e3dff0';
      ctx.fillRect(-700, h + 28, w + 1400, 120);

      // 오락실 실내 바닥 (네온 아케이드 카펫)
      ctx.fillStyle = '#241e38';
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.fill();

      // 중앙 네온 플로어 존
      ctx.fillStyle = '#2f274a';
      roundRect(ctx, 68, 136, w - 136, h - 210, 18);
      ctx.fill();
      ctx.strokeStyle = '#6c5ce7';
      ctx.lineWidth = 3;
      roundRect(ctx, 88, 156, w - 176, h - 250, 14);
      ctx.stroke();

      // 북쪽 벽 & 네온 간판
      ctx.fillStyle = '#332b54';
      roundRect(ctx, 24, 24, w - 48, 86, 14);
      ctx.fill();
      ctx.strokeStyle = '#845ef7';
      ctx.lineWidth = 5;
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.stroke();

      ctx.fillStyle = '#5f3dc4';
      roundRect(ctx, 195, 40, 370, 48, 10);
      ctx.fill();
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🕹️ 마실 오락실 · 아케이드 게임존', 380, 64);

      // 대기 의자 (380, 205)
      ctx.fillStyle = '#845ef7';
      roundRect(ctx, 340, 188, 80, 34, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('대기석', 380, 205);

      // 오락실 게임기 2대 (디펜스게임 / 모션 격투기게임)
      const machines = ARCADE_INTERIOR.objects.filter((o) => o.type === 'arcade_machine');
      const pulse = Math.sin(animTick * 0.1) * 3;
      machines.forEach((m) => {
        const isNear = state.activeAction && state.activeAction.objectId === m.id;
        const accent = m.accent || '#4ea8de';

        // 바닥 발광 패드
        ctx.fillStyle = isNear ? 'rgba(94, 234, 212, 0.28)' : 'rgba(255, 255, 255, 0.08)';
        roundRect(ctx, m.x - 92, m.y - 72, 184, 146, 16);
        ctx.fill();

        // 아케이드 캐비닛 본체
        ctx.fillStyle = '#181429';
        roundRect(ctx, m.x - 68, m.y - 58, 136, 114, 10);
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // 화면 스크린
        ctx.fillStyle = accent;
        roundRect(ctx, m.x - 56, m.y - 44, 112, 54, 6);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(m.label, m.x, m.y - 17);

        // 조이스틱 & 버튼 패널
        ctx.fillStyle = '#312b4b';
        roundRect(ctx, m.x - 56, m.y + 18, 112, 26, 6);
        ctx.fill();
        // 스틱
        ctx.fillStyle = '#e03131';
        ctx.beginPath();
        ctx.arc(m.x - 28, m.y + 30, 6, 0, Math.PI * 2);
        ctx.fill();
        // 버튼들
        ctx.fillStyle = '#ffd43b';
        ctx.beginPath();
        ctx.arc(m.x + 12, m.y + 29, 4, 0, Math.PI * 2);
        ctx.arc(m.x + 26, m.y + 33, 4, 0, Math.PI * 2);
        ctx.arc(m.x + 38, m.y + 27, 4, 0, Math.PI * 2);
        ctx.fill();

        // 상단 말머리 배지
        ctx.fillStyle = accent;
        roundRect(ctx, m.x - 74, m.y - 86 + pulse * 0.4, 148, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(`🎮 ${m.label} (탭)`, m.x, m.y - 75 + pulse * 0.4);

        if (isNear) {
          ctx.strokeStyle = '#5eead4';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(m.x, m.y, 78, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      drawRoomManualStand(ARCADE_INTERIOR, state, animTick);
      drawFacilityGuestbook(ARCADE_INTERIOR, state, animTick);

      // 출구 문
      const door = ARCADE_INTERIOR.exitDoor;
      ctx.fillStyle = '#e06d53';
      roundRect(ctx, door.x - 66, door.y - 20, 132, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('🚪 도시로 나가기', door.x, door.y);
    }

    function drawMusicRoomInterior(state, animTick) {
      const w = MUSIC_ROOM_INTERIOR.width;
      const h = MUSIC_ROOM_INTERIOR.height;

      // 바깥 거리 미리보기
      ctx.fillStyle = '#cfe4c2';
      ctx.fillRect(-700, -700, w + 1400, h + 1400);
      ctx.fillStyle = '#f8e6ee';
      ctx.fillRect(-700, h + 28, w + 1400, 120);

      // 실내 따뜻한 우드 어쿠스틱 바닥
      ctx.fillStyle = '#f4e3d7';
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.fill();

      // 감상실 중앙 카펫
      ctx.fillStyle = '#4a2c40';
      roundRect(ctx, 90, 150, w - 180, h - 226, 20);
      ctx.fill();
      ctx.strokeStyle = '#e64980';
      ctx.lineWidth = 3;
      roundRect(ctx, 110, 170, w - 220, h - 266, 16);
      ctx.stroke();

      // 북쪽 어쿠스틱 벽 & 배너
      ctx.fillStyle = '#f2ceda';
      roundRect(ctx, 24, 24, w - 48, 86, 14);
      ctx.fill();
      ctx.strokeStyle = '#c2255c';
      ctx.lineWidth = 5;
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.stroke();

      ctx.fillStyle = '#c2255c';
      roundRect(ctx, 195, 40, 370, 48, 10);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🎵 마실 음악방 · 사운드 라운지', 380, 64);

      // 대형 스피커 (좌/우)
      for (const sx of [120, 640]) {
        ctx.fillStyle = '#2b2d42';
        roundRect(ctx, sx - 26, 128, 52, 82, 8);
        ctx.fill();
        ctx.fillStyle = '#4a4e69';
        ctx.beginPath();
        ctx.arc(sx, 152, 12, 0, Math.PI * 2);
        ctx.arc(sx, 184, 16, 0, Math.PI * 2);
        ctx.fill();
      }

      // 감상 소파 2개
      for (const chair of MUSIC_ROOM_INTERIOR.objects.filter((o) => o.type === 'chair')) {
        ctx.fillStyle = '#f06595';
        roundRect(ctx, chair.x - 36, chair.y - 18, 72, 36, 10);
        ctx.fill();
        ctx.fillStyle = '#c2255c';
        roundRect(ctx, chair.x - 36, chair.y - 24, 72, 12, 6);
        ctx.fill();
      }

      // 중앙 마실 주크박스 (380, 235)
      const jukebox = MUSIC_ROOM_INTERIOR.objects.find((o) => o.type === 'jukebox');
      if (jukebox) {
        const isNear = state.activeAction && state.activeAction.objectId === jukebox.id;
        const pulse = Math.sin(animTick * 0.12) * 3;

        ctx.fillStyle = isNear ? 'rgba(255, 212, 59, 0.32)' : 'rgba(255, 255, 255, 0.14)';
        roundRect(ctx, jukebox.x - 95, jukebox.y - 72, 190, 140, 18);
        ctx.fill();

        // 주크박스 본체
        ctx.fillStyle = '#2b2d42';
        roundRect(ctx, jukebox.x - 56, jukebox.y - 54, 112, 102, 24);
        ctx.fill();
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 3;
        ctx.stroke();

        // 턴테이블 레코드판
        ctx.fillStyle = '#e64980';
        roundRect(ctx, jukebox.x - 42, jukebox.y - 40, 84, 50, 14);
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(jukebox.x, jukebox.y - 15, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd43b';
        ctx.beginPath();
        ctx.arc(jukebox.x, jukebox.y - 15, 5, 0, Math.PI * 2);
        ctx.fill();

        // 상단 안내 배지
        ctx.fillStyle = '#ffd43b';
        roundRect(ctx, jukebox.x - 86, jukebox.y - 84 + pulse * 0.4, 172, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#2b2d42';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('🎵 주크박스 · 선곡하기 (탭)', jukebox.x, jukebox.y - 72 + pulse * 0.4);

        if (isNear) {
          ctx.strokeStyle = '#ffd43b';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(jukebox.x, jukebox.y, 82, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      drawRoomManualStand(MUSIC_ROOM_INTERIOR, state, animTick);
      drawFacilityGuestbook(MUSIC_ROOM_INTERIOR, state, animTick);

      // 출구 문
      const door = MUSIC_ROOM_INTERIOR.exitDoor;
      ctx.fillStyle = '#e06d53';
      roundRect(ctx, door.x - 66, door.y - 20, 132, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('🚪 도시로 나가기', door.x, door.y);
    }

    function drawLibraryInterior(state, animTick) {
      const w = LIBRARY_INTERIOR.width;
      const h = LIBRARY_INTERIOR.height;

      // 바깥 거리 미리보기
      ctx.fillStyle = '#cfe4c2';
      ctx.fillRect(-700, -700, w + 1400, h + 1400);
      ctx.fillStyle = '#e4efe7';
      ctx.fillRect(-700, h + 28, w + 1400, 120);

      // 실내 따뜻한 원목 마루
      ctx.fillStyle = '#f5ecd8';
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.fill();

      // 독서 카펫
      ctx.fillStyle = '#dfece2';
      roundRect(ctx, 90, 150, w - 180, h - 226, 20);
      ctx.fill();
      ctx.strokeStyle = '#2b6e4f';
      ctx.lineWidth = 3;
      roundRect(ctx, 110, 170, w - 220, h - 266, 16);
      ctx.stroke();

      // 북쪽 서가 벽면 & 배너
      ctx.fillStyle = '#dce9df';
      roundRect(ctx, 24, 24, w - 48, 86, 14);
      ctx.fill();
      ctx.strokeStyle = '#2b6e4f';
      ctx.lineWidth = 5;
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.stroke();

      ctx.fillStyle = '#2b6e4f';
      roundRect(ctx, 185, 40, 390, 48, 10);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('📚 마실 도서관 · 274편 서재', 380, 64);

      // 대형 책장 4개 (상단 좌/우, 측면 좌/우)
      const shelves = [
        { x: 52, y: 122, w: 120, h: 36 },
        { x: 588, y: 122, w: 120, h: 36 },
        { x: 52, y: 175, w: 36, h: 110 },
        { x: 672, y: 175, w: 36, h: 110 }
      ];
      const bookCols = ['#e06d53', '#3b82f6', '#f4d35e', '#9c78b8', '#4f8a6e', '#e64980'];
      shelves.forEach((sh) => {
        ctx.fillStyle = '#7f5539';
        roundRect(ctx, sh.x, sh.y, sh.w, sh.h, 6);
        ctx.fill();
        if (sh.w > sh.h) {
          for (let i = 0; i < 8; i += 1) {
            ctx.fillStyle = bookCols[i % bookCols.length];
            ctx.fillRect(sh.x + 8 + i * 13, sh.y + 6, 9, sh.h - 12);
          }
        } else {
          for (let i = 0; i < 7; i += 1) {
            ctx.fillStyle = bookCols[i % bookCols.length];
            ctx.fillRect(sh.x + 6, sh.y + 8 + i * 14, sh.w - 12, 9);
          }
        }
      });

      // 독서 테이블 & 의자
      for (const chair of LIBRARY_INTERIOR.objects.filter((o) => o.type === 'chair')) {
        ctx.fillStyle = '#a47148';
        roundRect(ctx, chair.x - 40, chair.y - 22, 80, 44, 8);
        ctx.fill();
        ctx.fillStyle = '#fffdf9';
        roundRect(ctx, chair.x - 16, chair.y - 12, 32, 22, 3);
        ctx.fill();
      }

      // 중앙 도서 열람대 (380, 235)
      const kiosk = LIBRARY_INTERIOR.objects.find((o) => o.type === 'library_kiosk');
      if (kiosk) {
        const isNear = state.activeAction && state.activeAction.objectId === kiosk.id;
        const pulse = Math.sin(animTick * 0.11) * 3;

        ctx.fillStyle = isNear ? 'rgba(244, 211, 94, 0.36)' : 'rgba(43, 110, 79, 0.14)';
        roundRect(ctx, kiosk.x - 95, kiosk.y - 72, 190, 140, 18);
        ctx.fill();

        // 열람대 책상 & 펼쳐진 책
        ctx.fillStyle = '#7f5539';
        roundRect(ctx, kiosk.x - 62, kiosk.y - 44, 124, 82, 14);
        ctx.fill();
        ctx.strokeStyle = '#f4d35e';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // 펼쳐진 도서
        ctx.fillStyle = '#fffdf7';
        roundRect(ctx, kiosk.x - 40, kiosk.y - 28, 38, 48, 4);
        ctx.fill();
        roundRect(ctx, kiosk.x + 2, kiosk.y - 28, 38, 48, 4);
        ctx.fill();
        ctx.strokeStyle = '#cbbca6';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(kiosk.x - 40, kiosk.y - 28, 38, 48);
        ctx.strokeRect(kiosk.x + 2, kiosk.y - 28, 38, 48);

        ctx.fillStyle = '#f4d35e';
        roundRect(ctx, kiosk.x - 92, kiosk.y - 84 + pulse * 0.4, 184, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#1b4332';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('📚 도서 열람·읽어주기 (탭)', kiosk.x, kiosk.y - 72 + pulse * 0.4);

        if (isNear) {
          ctx.strokeStyle = '#f4d35e';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(kiosk.x, kiosk.y, 82, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      drawRoomManualStand(LIBRARY_INTERIOR, state, animTick);
      drawFacilityGuestbook(LIBRARY_INTERIOR, state, animTick);

      // 출구 문
      const door = LIBRARY_INTERIOR.exitDoor;
      ctx.fillStyle = '#e06d53';
      roundRect(ctx, door.x - 66, door.y - 20, 132, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('🚪 도시로 나가기', door.x, door.y);
    }

    function drawFourPointStar(cx, cy, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.quadraticCurveTo(cx, cy, cx + r, cy);
      ctx.quadraticCurveTo(cx, cy, cx, cy + r);
      ctx.quadraticCurveTo(cx, cy, cx - r, cy);
      ctx.quadraticCurveTo(cx, cy, cx, cy - r);
      ctx.closePath();
      ctx.fill();
    }

    function drawMysticCandle(cx, cy, animTick) {
      const flicker = Math.sin(animTick * 0.19 + cx * 0.1) * 1.4;
      ctx.fillStyle = 'rgba(255, 212, 59, 0.22)';
      ctx.beginPath();
      ctx.arc(cx, cy - 11, 14 + flicker, 0, Math.PI * 2);
      ctx.fill();

      // 촛대 & 양초
      ctx.fillStyle = '#d4af37';
      roundRect(ctx, cx - 7, cy + 1, 14, 5, 2);
      ctx.fill();
      ctx.fillStyle = '#fff3d6';
      roundRect(ctx, cx - 4, cy - 8, 8, 10, 2);
      ctx.fill();

      // 불꽃
      ctx.fillStyle = '#ff922b';
      ctx.beginPath();
      ctx.ellipse(cx + flicker * 0.25, cy - 12, 3.2, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff9db';
      ctx.beginPath();
      ctx.ellipse(cx + flicker * 0.25, cy - 11, 1.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawTarotHouseExterior(b, highlight, animTick) {
      // 신비한 밤빛 석조 테라스 마당
      ctx.fillStyle = '#261c3d';
      roundRect(ctx, b.x - 14, b.y - 10, b.width + 28, b.height + 64, 16);
      ctx.fill();
      ctx.strokeStyle = '#c9a23f';
      ctx.lineWidth = 2;
      ctx.stroke();

      const twinkle = 0.55 + Math.sin(animTick * 0.1) * 0.35;
      drawFourPointStar(b.x - 2, b.y + 4, 5, `rgba(255, 212, 59, ${twinkle.toFixed(2)})`);
      drawFourPointStar(b.x + b.width + 2, b.y + 4, 5, `rgba(255, 212, 59, ${twinkle.toFixed(2)})`);

      // 건물 그림자 & 심야 보라빛 외벽
      ctx.fillStyle = 'rgba(18, 10, 32, 0.28)';
      roundRect(ctx, b.x + 8, b.y + 10, b.width, b.height, 12);
      ctx.fill();

      ctx.fillStyle = '#1f1635';
      roundRect(ctx, b.x, b.y + 28, b.width, b.height - 28, 10);
      ctx.fill();
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 벨벳 플럼 지붕 간판 & 금테 장식
      ctx.fillStyle = '#43236b';
      roundRect(ctx, b.x - 6, b.y, b.width + 12, 46, 10);
      ctx.fill();
      ctx.strokeStyle = '#e0b84c';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffd43b';
      ctx.fillRect(b.x + 4, b.y + 40, b.width - 8, 3);

      ctx.fillStyle = '#fff9db';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔮 달빛 타로의 집', b.x + b.width / 2, b.y + 22);

      // 아치형 타로 쇼윈도 (수정구 + 부채꼴 카드 3장)
      ctx.fillStyle = '#331e59';
      roundRect(ctx, b.x + 16, b.y + 60, 74, 52, 10);
      ctx.fill();
      ctx.strokeStyle = '#b197fc';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 쇼윈도 내부 부채꼴 카드 3장 & 수정구 빛
      [-0.25, 0, 0.25].forEach((ang, idx) => {
        ctx.save();
        ctx.translate(b.x + 44 + idx * 9, b.y + 92);
        ctx.rotate(ang);
        ctx.fillStyle = '#fff3bf';
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 1;
        roundRect(ctx, -6, -11, 12, 19, 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });
      ctx.fillStyle = 'rgba(116, 192, 252, 0.45)';
      ctx.beginPath();
      ctx.arc(b.x + 53, b.y + 74, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a5d8ff';
      ctx.beginPath();
      ctx.arc(b.x + 53, b.y + 74, 5, 0, Math.PI * 2);
      ctx.fill();

      // 아치형 자수정 출입문 & 금테 장식
      ctx.fillStyle = '#5c2b82';
      roundRect(ctx, b.x + 110, b.y + 66, 48, 82, 12);
      ctx.fill();
      ctx.strokeStyle = '#e0b84c';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.arc(b.x + 148, b.y + 108, 3.5, 0, Math.PI * 2);
      ctx.fill();
      drawFourPointStar(b.x + 134, b.y + 88, 6, '#ffd43b');

      // 지붕 위 떠다니는 달빛 반짝임
      const floatY = Math.sin(animTick * 0.12) * 4;
      ctx.fillStyle = '#ffd43b';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('✨ 🌙 ✨', b.x + b.width / 2, b.y - 16 + floatY);

      // 입구 표지판
      ctx.fillStyle = '#43236b';
      roundRect(ctx, b.doorX - 54, b.doorY - 12, 108, 22, 11);
      ctx.fill();
      ctx.strokeStyle = '#ffd43b';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff9db';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('🔮 타로의 집 입구', b.doorX, b.doorY);

      if (highlight) {
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.doorX, b.doorY, 28, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawTarotHouseInterior(state, animTick) {
      const w = TAROT_HOUSE_INTERIOR.width;
      const h = TAROT_HOUSE_INTERIOR.height;

      // 바깥 밤이슬 정원 & 입구 테라스 미리보기
      ctx.fillStyle = '#b7cba6';
      ctx.fillRect(-700, -700, w + 1400, h + 1400);
      ctx.fillStyle = '#261c3d';
      ctx.fillRect(-700, h + 28, w + 1400, 120);

      // 실내 심야 원목 바닥
      ctx.fillStyle = '#171128';
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.fill();

      // 중앙 별자리 마법진 벨벳 카펫
      ctx.fillStyle = '#2c1645';
      roundRect(ctx, 84, 140, w - 168, h - 208, 24);
      ctx.fill();
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 2.5;
      roundRect(ctx, 98, 154, w - 196, h - 236, 18);
      ctx.stroke();

      // 카펫 중앙 별자리 원형 마법진
      ctx.save();
      ctx.translate(380, 265);
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 128, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, 102, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 8; i += 1) {
        const ang = (Math.PI / 4) * i;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 70, Math.sin(ang) * 70);
        ctx.lineTo(Math.cos(ang) * 126, Math.sin(ang) * 126);
        ctx.stroke();
      }
      ctx.restore();

      // 북쪽 벽 + 커튼 드레이프 & 밤하늘 아치 창문
      ctx.fillStyle = '#24143a';
      roundRect(ctx, 24, 24, w - 48, 92, 14);
      ctx.fill();

      // 좌우 벨벳 커튼
      for (const sideX of [32, w - 82]) {
        ctx.fillStyle = '#4c1d6e';
        roundRect(ctx, sideX, 28, 50, 96, 10);
        ctx.fill();
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // 별빛 아치 창문 (좌/우)
      for (const winX of [130, 560]) {
        ctx.fillStyle = '#0e102b';
        roundRect(ctx, winX, 34, 70, 62, 18);
        ctx.fill();
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 2;
        ctx.stroke();
        // 초승달 & 별
        ctx.fillStyle = '#ffd43b';
        ctx.beginPath();
        ctx.arc(winX + 28, 58, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0e102b';
        ctx.beginPath();
        ctx.arc(winX + 32, 56, 8, 0, Math.PI * 2);
        ctx.fill();
        drawFourPointStar(winX + 49, 52, 4, '#fff3bf');
        drawFourPointStar(winX + 46, 74, 3, '#b197fc');
      }

      // 실내 외곽 금테 테두리 & 상단 배너
      ctx.strokeStyle = '#9775fa';
      ctx.lineWidth = 4;
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.stroke();

      ctx.fillStyle = '#3b1d5e';
      roundRect(ctx, 215, 38, 330, 48, 12);
      ctx.fill();
      ctx.strokeStyle = '#ffd43b';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff9db';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔮 달빛 타로의 집 · 신비한 타로점', 380, 62);

      // 구석 신비의 촛대
      drawMysticCandle(98, 146, animTick);
      drawMysticCandle(662, 146, animTick + 14);
      drawMysticCandle(74, 300, animTick + 27);

      // 상담 좌석 2개
      for (const chair of TAROT_HOUSE_INTERIOR.objects.filter((o) => o.type === 'chair')) {
        ctx.fillStyle = '#6d3b96';
        roundRect(ctx, chair.x - 36, chair.y - 18, 72, 36, 10);
        ctx.fill();
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#4c1d6e';
        roundRect(ctx, chair.x - 36, chair.y - 24, 72, 12, 6);
        ctx.fill();
      }

      // 중앙 타로점 테이블 (380, 235)
      const table = TAROT_HOUSE_INTERIOR.objects.find((o) => o.type === 'tarot_table');
      if (table) {
        const isNear = state.activeAction && state.activeAction.objectId === table.id;
        const pulse = Math.sin(animTick * 0.12) * 3;
        const orbGlow = 0.28 + Math.sin(animTick * 0.09) * 0.12;

        // 오라 패드
        ctx.fillStyle = isNear ? 'rgba(255, 212, 59, 0.28)' : 'rgba(151, 117, 250, 0.16)';
        roundRect(ctx, table.x - 98, table.y - 74, 196, 144, 22);
        ctx.fill();

        // 보라색 벨벳 원탁
        ctx.fillStyle = '#201036';
        ctx.beginPath();
        ctx.ellipse(table.x, table.y + 6, 70, 52, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#472178';
        ctx.beginPath();
        ctx.ellipse(table.x, table.y - 2, 66, 48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // 테이블 위 작은 양초 2개
        drawMysticCandle(table.x - 44, table.y - 6, animTick + 5);
        drawMysticCandle(table.x + 44, table.y - 6, animTick + 19);

        // 부채꼴 타로 카드 3장 (과거·현재·미래)
        [-0.36, 0, 0.36].forEach((ang, idx) => {
          ctx.save();
          ctx.translate(table.x + (idx - 1) * 16, table.y + 22);
          ctx.rotate(ang);
          ctx.fillStyle = '#fff9db';
          roundRect(ctx, -8, -12, 16, 23, 3);
          ctx.fill();
          ctx.strokeStyle = '#d4af37';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          drawFourPointStar(0, -1, 3.2, '#7048e8');
          ctx.restore();
        });

        // 영롱하게 빛나는 수정구
        ctx.fillStyle = `rgba(116, 192, 252, ${orbGlow.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(table.x, table.y - 12, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5c7cfa';
        ctx.beginPath();
        ctx.arc(table.x, table.y - 12, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b197fc';
        ctx.beginPath();
        ctx.arc(table.x - 3, table.y - 15, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(table.x - 5, table.y - 17, 3.2, 0, Math.PI * 2);
        ctx.fill();

        // 상단 안내 배지
        ctx.fillStyle = '#ffd43b';
        roundRect(ctx, table.x - 84, table.y - 84 + pulse * 0.4, 168, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#24123b';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('🔮 타로점 보기 (탭)', table.x, table.y - 72 + pulse * 0.4);

        if (isNear) {
          ctx.strokeStyle = '#ffd43b';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(table.x, table.y, 82, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      drawRoomManualStand(TAROT_HOUSE_INTERIOR, state, animTick);
      drawFacilityGuestbook(TAROT_HOUSE_INTERIOR, state, animTick);

      // 출구 문
      const door = TAROT_HOUSE_INTERIOR.exitDoor;
      ctx.fillStyle = '#9c3648';
      roundRect(ctx, door.x - 66, door.y - 20, 132, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#ffd43b';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('🚪 도시로 나가기', door.x, door.y);
    }

    function drawSleepRoomExterior(b, highlight, animTick) {
      // 포근한 밤하늘 수면 정원 (y=986 남쪽 인도에 딱 맞게 마감)
      ctx.fillStyle = '#1e2742';
      roundRect(ctx, b.x - 14, b.y - 10, b.width + 28, b.height + 44, 16);
      ctx.fill();
      ctx.strokeStyle = '#91a7ff';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 그림자 & 네이비 라운지 외벽
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      roundRect(ctx, b.x + 8, b.y + 8, b.width, b.height, 12);
      ctx.fill();

      ctx.fillStyle = '#243054';
      roundRect(ctx, b.x, b.y + 24, b.width, b.height - 24, 10);
      ctx.fill();
      ctx.strokeStyle = '#a5b4fc';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 구름·별빛 지붕 간판
      ctx.fillStyle = '#364fc7';
      roundRect(ctx, b.x - 6, b.y, b.width + 12, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#dbe4ff';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = '#fff9db';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🌙 마실 수면방', b.x + b.width / 2, b.y + 20);

      // 따뜻한 수면등 커튼 창문
      ctx.fillStyle = '#ffe8a3';
      roundRect(ctx, b.x + 16, b.y + 52, 70, 44, 8);
      ctx.fill();
      ctx.strokeStyle = '#91a7ff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#364fc7';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('숙면 힐링', b.x + 51, b.y + 74);

      // 아늑한 출입문
      ctx.fillStyle = '#4c6ef5';
      roundRect(ctx, b.x + 108, b.y + 56, 46, 72, 10);
      ctx.fill();
      ctx.fillStyle = '#fff3bf';
      ctx.beginPath();
      ctx.arc(b.x + 144, b.y + 94, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // 떠오르는 수면 이모티콘
      const bob = Math.sin(animTick * 0.08) * 4;
      ctx.fillStyle = '#dbe4ff';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('💤 🌙 ✨', b.x + b.width / 2, b.y - 14 + bob);

      // 입구 표지판
      ctx.fillStyle = '#364fc7';
      roundRect(ctx, b.doorX - 50, b.doorY - 11, 100, 22, 11);
      ctx.fill();
      ctx.strokeStyle = '#dbe4ff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('🌙 수면방 입구', b.doorX, b.doorY);

      if (highlight) {
        ctx.strokeStyle = '#dbe4ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.doorX, b.doorY, 26, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawSleepRoomInterior(state, animTick) {
      const w = SLEEP_ROOM_INTERIOR.width;
      const h = SLEEP_ROOM_INTERIOR.height;

      // 바깥 고요한 밤 잔디 & 정원
      ctx.fillStyle = '#b4c9a8';
      ctx.fillRect(-700, -700, w + 1400, h + 1400);
      ctx.fillStyle = '#1e2742';
      ctx.fillRect(-700, h + 28, w + 1400, 120);

      // 실내 포근한 딥 네이비 우드 바닥
      ctx.fillStyle = '#141b30';
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.fill();

      // 은하수 수면 카펫
      ctx.fillStyle = '#1f2b4d';
      roundRect(ctx, 88, 144, w - 176, h - 212, 24);
      ctx.fill();
      ctx.strokeStyle = '#748ffc';
      ctx.lineWidth = 2.5;
      roundRect(ctx, 102, 158, w - 204, h - 240, 18);
      ctx.stroke();

      // 북쪽 벽 + 별빛 창문 + 수면방 배너
      ctx.fillStyle = '#1b2440';
      roundRect(ctx, 24, 24, w - 48, 90, 14);
      ctx.fill();
      ctx.strokeStyle = '#748ffc';
      ctx.lineWidth = 4;
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.stroke();

      for (const winX of [130, 560]) {
        ctx.fillStyle = '#0c1226';
        roundRect(ctx, winX, 34, 70, 60, 14);
        ctx.fill();
        ctx.strokeStyle = '#91a7ff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#ffe8a3';
        ctx.beginPath();
        ctx.arc(winX + 26, 56, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0c1226';
        ctx.beginPath();
        ctx.arc(winX + 30, 54, 7, 0, Math.PI * 2);
        ctx.fill();
        drawFourPointStar(winX + 49, 54, 3.5, '#dbe4ff');
        drawFourPointStar(winX + 44, 74, 2.5, '#a5b4fc');
      }

      ctx.fillStyle = '#364fc7';
      roundRect(ctx, 200, 38, 360, 48, 12);
      ctx.fill();
      ctx.strokeStyle = '#dbe4ff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#fff9db';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🌙 마실 수면방 · 숙면 음악 라운지', 380, 62);

      // 포근한 빈백 2개
      for (const chair of SLEEP_ROOM_INTERIOR.objects.filter((o) => o.type === 'chair')) {
        ctx.fillStyle = '#5c7cfa';
        ctx.beginPath();
        ctx.ellipse(chair.x, chair.y, 34, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#dbe4ff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#3b5bdb';
        ctx.beginPath();
        ctx.ellipse(chair.x, chair.y - 7, 24, 10, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 중앙 수면 음악 침대 (380, 235)
      const pod = SLEEP_ROOM_INTERIOR.objects.find((o) => o.type === 'sleep_pod');
      if (pod) {
        const isNear = state.activeAction && state.activeAction.objectId === pod.id;
        const pulse = Math.sin(animTick * 0.09) * 3;
        const lampGlow = 0.28 + Math.sin(animTick * 0.07) * 0.08;

        // 포근한 오라
        ctx.fillStyle = isNear ? 'rgba(219, 228, 255, 0.28)' : 'rgba(116, 143, 252, 0.14)';
        roundRect(ctx, pod.x - 102, pod.y - 72, 204, 144, 22);
        ctx.fill();

        // 우드 침대 프레임
        ctx.fillStyle = '#6c4f3d';
        roundRect(ctx, pod.x - 74, pod.y - 52, 148, 106, 14);
        ctx.fill();

        // 포근한 이불 & 푹신한 베개
        ctx.fillStyle = '#edf2ff';
        roundRect(ctx, pod.x - 62, pod.y - 42, 124, 86, 10);
        ctx.fill();
        ctx.fillStyle = '#4c6ef5';
        roundRect(ctx, pod.x - 62, pod.y - 6, 124, 52, 10);
        ctx.fill();
        // 폭신한 구름 베개
        ctx.fillStyle = '#ffffff';
        roundRect(ctx, pod.x - 42, pod.y - 36, 84, 22, 8);
        ctx.fill();
        ctx.strokeStyle = '#bac8ff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // 은은한 무드등 (좌/우)
        for (const lx of [pod.x - 62, pod.x + 62]) {
          ctx.fillStyle = `rgba(255, 232, 163, ${lampGlow.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(lx, pod.y - 38, 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffe066';
          ctx.beginPath();
          ctx.arc(lx, pod.y - 38, 7, 0, Math.PI * 2);
          ctx.fill();
        }

        // 상단 수면 음악 배지
        ctx.fillStyle = '#dbe4ff';
        roundRect(ctx, pod.x - 88, pod.y - 84 + pulse * 0.4, 176, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#1b2440';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('🌙 수면 음악 듣기 (탭)', pod.x, pod.y - 72 + pulse * 0.4);

        if (isNear) {
          ctx.strokeStyle = '#dbe4ff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(pod.x, pod.y, 84, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      drawRoomManualStand(SLEEP_ROOM_INTERIOR, state, animTick);
      drawFacilityGuestbook(SLEEP_ROOM_INTERIOR, state, animTick);

      // 출구 문
      const door = SLEEP_ROOM_INTERIOR.exitDoor;
      ctx.fillStyle = '#364fc7';
      roundRect(ctx, door.x - 66, door.y - 20, 132, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#dbe4ff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('🚪 도시로 나가기', door.x, door.y);
    }

    function drawAdminRoomExterior(b, highlight, animTick) {
      // 격조 있는 관리실 석재 테라스 마당
      ctx.fillStyle = '#ebe4d1';
      roundRect(ctx, b.x - 14, b.y - 10, b.width + 28, b.height + 64, 16);
      ctx.fill();
      ctx.strokeStyle = '#c9a23f';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 그림자 & 크림 석조 외벽
      ctx.fillStyle = 'rgba(25, 35, 55, 0.2)';
      roundRect(ctx, b.x + 8, b.y + 10, b.width, b.height, 12);
      ctx.fill();

      ctx.fillStyle = '#fcf9f0';
      roundRect(ctx, b.x, b.y + 28, b.width, b.height - 28, 10);
      ctx.fill();
      ctx.strokeStyle = '#1d3557';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 로열 네이비 & 골드 지붕 간판
      ctx.fillStyle = '#1d3557';
      roundRect(ctx, b.x - 6, b.y, b.width + 12, 46, 10);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#f4d35e';
      ctx.fillRect(b.x + 4, b.y + 40, b.width - 8, 3);

      ctx.fillStyle = '#fff9db';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👑 마실 관리자 방', b.x + b.width / 2, b.y + 22);

      // 주민 의견함 쇼윈도 & 출입문
      ctx.fillStyle = '#dce8f7';
      roundRect(ctx, b.x + 16, b.y + 60, 74, 48, 8);
      ctx.fill();
      ctx.strokeStyle = '#1d3557';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#1d3557';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('💌 의견함', b.x + 53, b.y + 84);

      ctx.fillStyle = '#8d5524';
      roundRect(ctx, b.x + 110, b.y + 66, 48, 78, 8);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#f4d35e';
      ctx.beginPath();
      ctx.arc(b.x + 148, b.y + 106, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // 지붕 위 떠다니는 왕관/편지 아이콘
      const bob = Math.sin(animTick * 0.1) * 3.5;
      ctx.fillStyle = '#d97706';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('👑 💌', b.x + b.width / 2, b.y - 14 + bob);

      // 입구 표지판
      ctx.fillStyle = '#1d3557';
      roundRect(ctx, b.doorX - 56, b.doorY - 12, 112, 22, 11);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff9db';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('👑 관리자 방 입구', b.doorX, b.doorY);

      if (highlight) {
        ctx.strokeStyle = '#f4d35e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.doorX, b.doorY, 28, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawAdminRoomInterior(state, animTick) {
      const w = ADMIN_ROOM_INTERIOR.width;
      const h = ADMIN_ROOM_INTERIOR.height;

      // 바깥 잔디 & 테라스
      ctx.fillStyle = '#cfe4c2';
      ctx.fillRect(-700, -700, w + 1400, h + 1400);
      ctx.fillStyle = '#ebe4d1';
      ctx.fillRect(-700, h + 28, w + 1400, 120);

      // 실내 따뜻한 호두나무 마루
      ctx.fillStyle = '#dfd3c3';
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.fill();

      // 중앙 네이비·골드 오피스 카펫
      ctx.fillStyle = '#1d3557';
      roundRect(ctx, 88, 146, w - 176, h - 216, 20);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 2.5;
      roundRect(ctx, 102, 160, w - 204, h - 244, 16);
      ctx.stroke();

      // 북쪽 벽 & 상단 배너
      ctx.fillStyle = '#f4efe4';
      roundRect(ctx, 24, 24, w - 48, 88, 14);
      ctx.fill();
      ctx.strokeStyle = '#1d3557';
      ctx.lineWidth = 5;
      roundRect(ctx, 24, 24, w - 48, h - 48, 18);
      ctx.stroke();

      ctx.fillStyle = '#1d3557';
      roundRect(ctx, 185, 38, 390, 48, 12);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff9db';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👑 마실 관리자 방 · 의견함 & 운영실', 380, 62);

      // 좌우 민원 상담 의자
      for (const chair of ADMIN_ROOM_INTERIOR.objects.filter((o) => o.type === 'chair')) {
        ctx.fillStyle = '#457b9d';
        roundRect(ctx, chair.x - 34, chair.y - 18, 68, 36, 10);
        ctx.fill();
        ctx.strokeStyle = '#f4d35e';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#1d3557';
        roundRect(ctx, chair.x - 34, chair.y - 24, 68, 12, 6);
        ctx.fill();
      }

      // 중앙 관리자 의견함 & 운영 데스크 (380, 235)
      const desk = ADMIN_ROOM_INTERIOR.objects.find((o) => o.type === 'admin_desk');
      if (desk) {
        const isNear = state.activeAction && state.activeAction.objectId === desk.id;
        const pulse = Math.sin(animTick * 0.11) * 3;

        ctx.fillStyle = isNear ? 'rgba(244, 211, 94, 0.34)' : 'rgba(255, 255, 255, 0.14)';
        roundRect(ctx, desk.x - 102, desk.y - 72, 204, 140, 20);
        ctx.fill();

        // 원목 행정 데스크 본체
        ctx.fillStyle = '#5c3d2e';
        roundRect(ctx, desk.x - 76, desk.y - 44, 152, 86, 12);
        ctx.fill();
        ctx.strokeStyle = '#f4d35e';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // 왼쪽: 관리자 현황 모니터
        ctx.fillStyle = '#0f172a';
        roundRect(ctx, desk.x - 58, desk.y - 32, 56, 38, 6);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        roundRect(ctx, desk.x - 53, desk.y - 27, 46, 26, 4);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText('ROOMS', desk.x - 30, desk.y - 14);

        // 오른쪽: 황금빛 주민 의견함 우체통
        ctx.fillStyle = '#d97706';
        roundRect(ctx, desk.x + 12, desk.y - 32, 46, 44, 8);
        ctx.fill();
        ctx.fillStyle = '#fff9db';
        roundRect(ctx, desk.x + 20, desk.y - 20, 30, 18, 3);
        ctx.fill();
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(desk.x + 20, desk.y - 20);
        ctx.lineTo(desk.x + 35, desk.y - 10);
        ctx.lineTo(desk.x + 50, desk.y - 20);
        ctx.stroke();

        // 상단 안내 배지
        ctx.fillStyle = '#f4d35e';
        roundRect(ctx, desk.x - 94, desk.y - 84 + pulse * 0.4, 188, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#1d3557';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('💌 관리자에게 한마디 (탭)', desk.x, desk.y - 72 + pulse * 0.4);

        if (isNear) {
          ctx.strokeStyle = '#f4d35e';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(desk.x, desk.y, 82, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      drawRoomManualStand(ADMIN_ROOM_INTERIOR, state, animTick);
      drawFacilityGuestbook(ADMIN_ROOM_INTERIOR, state, animTick);

      // 출구 문
      const door = ADMIN_ROOM_INTERIOR.exitDoor;
      ctx.fillStyle = '#1d3557';
      roundRect(ctx, door.x - 66, door.y - 20, 132, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('🚪 도시로 나가기', door.x, door.y);
    }

    function drawMinimap(state, vw) {
      if (state.roomId !== 'town') return;
      const mw = 108;
      const mh = 78;
      const mx = vw - mw - 10;
      const my = 104;

      ctx.save();
      ctx.fillStyle = 'rgba(255, 253, 249, 0.88)';
      ctx.strokeStyle = '#c8bca8';
      ctx.lineWidth = 1.5;
      roundRect(ctx, mx, my, mw, mh, 10);
      ctx.fill();
      ctx.stroke();

      const sx = mw / TOWN_CONFIG.width;
      const sy = mh / TOWN_CONFIG.height;

      // 도로 선
      ctx.fillStyle = 'rgba(108, 117, 125, 0.35)';
      ctx.fillRect(mx, my + 316 * sy, mw, 78 * sy);
      ctx.fillRect(mx, my + 1006 * sy, mw, 78 * sy);

      // 중앙 공원
      const p = TOWN_CONFIG.park;
      ctx.fillStyle = 'rgba(151, 191, 139, 0.55)';
      ctx.fillRect(mx + p.x * sx, my + p.y * sy, p.width * sx, p.height * sy);

      // 공용 건물 (도서관 / 운전교습소 / 오락실 / 음악방 / 달빛 타로의 집 강조)
      for (const b of TOWN_CONFIG.buildings) {
        if (b.type === 'driving_school') ctx.fillStyle = '#245c94';
        else if (b.type === 'arcade') ctx.fillStyle = '#6c5ce7';
        else if (b.type === 'music_room') ctx.fillStyle = '#e64980';
        else if (b.type === 'library') ctx.fillStyle = '#2b6e4f';
        else if (b.type === 'tarot_house') ctx.fillStyle = '#7048e8';
        else if (b.type === 'sleep_room') ctx.fillStyle = '#4c6ef5';
        else if (b.type === 'admin_room') ctx.fillStyle = '#d97706';
        else ctx.fillStyle = '#8c5a3c';
        ctx.fillRect(mx + b.x * sx, my + b.y * sy, Math.max(5, b.width * sx), Math.max(5, b.height * sy));
      }

      // 집들
      for (const h of state.houses) {
        ctx.fillStyle = h.ownerId === state.user.id ? '#4f8a6e' : '#9c8a72';
        ctx.fillRect(mx + h.lot.x * sx, my + h.lot.y * sy, Math.max(4, h.lot.width * sx), Math.max(4, h.lot.height * sy));
      }

      // 플레이어들
      for (const pl of state.players.values()) {
        if (!Number.isFinite(pl.renderX) || !Number.isFinite(pl.renderY)) continue;
        ctx.fillStyle = pl.id === state.user.id ? '#1f8a4c' : '#e06d53';
        ctx.beginPath();
        ctx.arc(mx + pl.renderX * sx, my + pl.renderY * sy, pl.id === state.user.id ? 3.5 : 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawSpeechBubble(x, y, text) {
      ctx.font = '600 12px sans-serif';
      const maxChars = 22;
      const lines = [];
      for (let i = 0; i < text.length; i += maxChars) {
        lines.push(text.slice(i, i + maxChars));
      }
      const lineHeight = 16;
      const textWidth = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const bw = Math.max(46, textWidth + 18);
      const bh = lines.length * lineHeight + 12;
      const bx = x - bw / 2;
      const by = y - bh;

      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.strokeStyle = 'rgba(39, 48, 42, 0.25)';
      ctx.lineWidth = 1.5;
      roundRect(ctx, bx, by, bw, bh, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#27302a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((line, idx) => {
        ctx.fillText(line, x, by + 13 + idx * lineHeight);
      });
    }

    function render(state, animTick) {
      const rect = canvas.getBoundingClientRect();
      const vw = rect.width;
      const vh = rect.height;
      if (vw < 2 || vh < 2) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (Math.abs(canvas.width - Math.floor(vw * dpr)) > 2 || Math.abs(canvas.height - Math.floor(vh * dpr)) > 2 || lastDpr !== dpr) {
        resize();
      }

      const self = state.players.get(state.user.id);
      if (self && Number.isFinite(self.renderX) && Number.isFinite(self.renderY)) {
        if (!Number.isFinite(camera.x) || !Number.isFinite(camera.y)) {
          camera.x = self.renderX;
          camera.y = self.renderY;
        } else {
          camera.x += (self.renderX - camera.x) * 0.16;
          camera.y += (self.renderY - camera.y) * 0.16;
        }
      }

      ctx.clearRect(0, 0, vw, vh);
      ctx.save();
      ctx.translate(vw / 2, vh / 2);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-camera.x, -camera.y);

      if (state.roomId === 'town') {
        drawTown(state, animTick);
      } else if (state.roomId === 'driving_school') {
        drawDrivingSchoolInterior(state, animTick);
      } else if (state.roomId === 'arcade') {
        drawArcadeInterior(state, animTick);
      } else if (state.roomId === 'music_room') {
        drawMusicRoomInterior(state, animTick);
      } else if (state.roomId === 'library') {
        drawLibraryInterior(state, animTick);
      } else if (state.roomId === 'tarot_house') {
        drawTarotHouseInterior(state, animTick);
      } else if (state.roomId === 'sleep_room') {
        drawSleepRoomInterior(state, animTick);
      } else if (state.roomId === 'admin_room') {
        drawAdminRoomInterior(state, animTick);
      } else {
        drawHouseInterior(state, animTick);
      }

      // 탭 이동 목표 마커
      if (state.moveTarget && Number.isFinite(state.moveTarget.x) && Number.isFinite(state.moveTarget.y)) {
        const pulse = 10 + Math.sin(animTick * 0.2) * 3;
        ctx.strokeStyle = 'rgba(79, 138, 110, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(state.moveTarget.x, state.moveTarget.y, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Y축 정렬하여 아바타 그리기
      const sortedPlayers = Array.from(state.players.values())
        .filter((p) => Number.isFinite(p.renderX) && Number.isFinite(p.renderY))
        .sort((a, b) => a.renderY - b.renderY);
      const now = Date.now();

      for (const p of sortedPlayers) {
        const isSelected = state.selectedPlayerId === p.id;
        if (isSelected) {
          ctx.strokeStyle = '#e06d53';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(p.renderX, p.renderY + 10, 22, 0, Math.PI * 2);
          ctx.stroke();
        }

        drawAvatarSprite(ctx, p.renderX, p.renderY, p.avatar, {
          pose: p.pose,
          animTick
        });

        // 이름표
        const nameLabel = p.id === state.user.id ? `${p.nickname} (나)` : p.nickname;
        ctx.font = 'bold 11px sans-serif';
        const nw = ctx.measureText(nameLabel).width + 12;
        ctx.fillStyle = p.id === state.user.id ? 'rgba(79, 138, 110, 0.92)' : 'rgba(34, 42, 37, 0.78)';
        roundRect(ctx, p.renderX - nw / 2, p.renderY + 20, nw, 18, 9);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(nameLabel, p.renderX, p.renderY + 29);

        // 말풍선 (최근 6초)
        if (p.bubble && now < p.bubble.expiresAt) {
          drawSpeechBubble(p.renderX, p.renderY - 46, p.bubble.text);
        }

        // 감정 표현 이모티콘 (최근 2.8초)
        if (p.emote && now < p.emote.expiresAt) {
          const progress = 1 - (p.emote.expiresAt - now) / 2800;
          const lift = progress * 24;
          ctx.font = '24px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(EMOTE_EMOJI[p.emote.type] || '✨', p.renderX, p.renderY - 56 - lift);
        }
      }

      ctx.restore();

      // 미니맵 (화면 우측 상단 HUD 아래)
      drawMinimap(state, vw);
    }

    resize();
    window.addEventListener('resize', resize);

    return { render, screenToWorld, resize, snapCamera, drawAvatarSprite };
  }

  return { createRenderer, drawAvatarSprite };
})();
