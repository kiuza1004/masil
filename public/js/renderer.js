'use strict';

/**
 * 2D HTML5 Canvas 가상공간 렌더러 (단독 주택가 마을 + 단독 주택 실내 + 아바타/말풍선/이모티콘)
 */
window.MasilRenderer = (function () {
  const { TOWN_CONFIG, HOUSE_INTERIOR, WALLPAPER_MAP, EMOTE_EMOJI } = window.MasilWorld;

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
    const camera = { x: 0, y: 0, zoom: 1 };

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      camera.zoom = rect.width < 480 ? 0.92 : 1;
    }

    function screenToWorld(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: (sx - rect.width / 2) / camera.zoom + camera.x,
        y: (sy - rect.height / 2) / camera.zoom + camera.y
      };
    }

    function drawTree(x, y) {
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath();
      ctx.ellipse(x, y + 18, 22, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#7f5539';
      roundRect(ctx, x - 6, y - 4, 12, 22, 4);
      ctx.fill();

      ctx.fillStyle = '#5c946e';
      ctx.beginPath();
      ctx.arc(x, y - 16, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#73ab84';
      ctx.beginPath();
      ctx.arc(x - 6, y - 22, 13, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawHouseExterior(house, selfId, highlight) {
      const lot = house.lot;
      const isMine = house.ownerId === selfId;

      // 마당 잔디 울타리
      ctx.fillStyle = isMine ? '#d6ebd0' : '#dfebd7';
      roundRect(ctx, lot.x - 18, lot.y - 14, lot.width + 36, lot.height + 46, 16);
      ctx.fill();
      ctx.strokeStyle = isMine ? '#4f8a6e' : '#b7c8ae';
      ctx.lineWidth = isMine ? 3 : 2;
      ctx.stroke();

      // 집 그림자
      ctx.fillStyle = 'rgba(30, 40, 32, 0.14)';
      roundRect(ctx, lot.x + 8, lot.y + 12, lot.width, lot.height, 12);
      ctx.fill();

      // 외벽
      ctx.fillStyle = '#fffaf0';
      roundRect(ctx, lot.x, lot.y + 42, lot.width, lot.height - 42, 10);
      ctx.fill();
      ctx.strokeStyle = '#d4c6b2';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 지붕
      ctx.fillStyle = house.roofColor || '#e06d53';
      ctx.beginPath();
      ctx.moveTo(lot.x - 10, lot.y + 52);
      ctx.lineTo(lot.x + lot.width / 2, lot.y - 6);
      ctx.lineTo(lot.x + lot.width + 10, lot.y + 52);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 창문 2개
      ctx.fillStyle = '#9dd0ec';
      roundRect(ctx, lot.x + 26, lot.y + 74, 42, 34, 6);
      ctx.fill();
      roundRect(ctx, lot.x + lot.width - 68, lot.y + 74, 42, 34, 6);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(lot.x + 26, lot.y + 74, 42, 34);
      ctx.strokeRect(lot.x + lot.width - 68, lot.y + 74, 42, 34);

      // 현관문
      const doorW = 40;
      const doorH = 54;
      const dx = lot.x + lot.width / 2 - doorW / 2;
      const dy = lot.y + lot.height - doorH;
      ctx.fillStyle = house.isOpen ? '#8b5e3c' : '#5e4b45';
      roundRect(ctx, dx, dy, doorW, doorH, 6);
      ctx.fill();
      ctx.fillStyle = '#f2d06b';
      ctx.beginPath();
      ctx.arc(dx + doorW - 9, dy + 28, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // 대문 앞 발판 하이라이트
      if (highlight) {
        ctx.strokeStyle = '#e06d53';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(lot.doorX, lot.doorY, 26, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 문패 (집 이름 + 공개 상태)
      const label = `${house.isOpen ? '🔓' : '🔒'} ${house.title}`;
      ctx.font = 'bold 12px sans-serif';
      const tw = ctx.measureText(label).width;
      const pillW = tw + 18;
      const px = lot.x + lot.width / 2 - pillW / 2;
      const py = lot.y + lot.height + 8;

      ctx.fillStyle = isMine ? '#4f8a6e' : 'rgba(39, 48, 42, 0.85)';
      roundRect(ctx, px, py, pillW, 22, 11);
      ctx.fill();

      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lot.x + lot.width / 2, py + 11);
    }

    function drawTown(state, animTick) {
      // 잔디 배경
      ctx.fillStyle = '#cfe4c2';
      ctx.fillRect(0, 0, TOWN_CONFIG.width, TOWN_CONFIG.height);

      // 단독 주택가 가로수길(도로)
      ctx.fillStyle = '#e7decb';
      ctx.fillRect(0, 348, TOWN_CONFIG.width, 84); // 북쪽 도로
      ctx.fillRect(0, 768, TOWN_CONFIG.width, 84); // 남쪽 도로
      ctx.fillRect(390, 0, 70, TOWN_CONFIG.height);
      ctx.fillRect(1140, 0, 70, TOWN_CONFIG.height);

      // 도로 중앙 점선
      ctx.strokeStyle = '#fffdf7';
      ctx.lineWidth = 3;
      ctx.setLineDash([16, 14]);
      ctx.beginPath();
      ctx.moveTo(0, 390);
      ctx.lineTo(TOWN_CONFIG.width, 390);
      ctx.moveTo(0, 810);
      ctx.lineTo(TOWN_CONFIG.width, 810);
      ctx.stroke();
      ctx.setLineDash([]);

      // 중앙 공원 광장
      const park = TOWN_CONFIG.park;
      ctx.fillStyle = '#b9d8ad';
      roundRect(ctx, park.x, park.y, park.width, park.height, 30);
      ctx.fill();
      ctx.strokeStyle = '#97bf8b';
      ctx.lineWidth = 3;
      ctx.stroke();

      // 광장 바닥 돌길
      ctx.fillStyle = '#ede5d6';
      ctx.beginPath();
      ctx.arc(park.fountain.x, park.fountain.y, 102, 0, Math.PI * 2);
      ctx.fill();

      // 중앙 분수대
      const f = park.fountain;
      ctx.fillStyle = '#d3cdc0';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#79c2e3';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius - 9, 0, Math.PI * 2);
      ctx.fill();
      // 물결 애니메이션
      const ripple = 14 + Math.sin(animTick * 0.08) * 6;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, ripple, 0, Math.PI * 2);
      ctx.stroke();

      // 공용 오브젝트 (마을 게시판, 공원 벤치)
      for (const obj of TOWN_CONFIG.objects) {
        const isNear = state.activeAction && state.activeAction.objectId === obj.id;
        if (obj.type === 'board') {
          ctx.fillStyle = '#7f5539';
          ctx.fillRect(obj.x - 32, obj.y - 26, 64, 38);
          ctx.fillStyle = '#f5e8cf';
          ctx.fillRect(obj.x - 27, obj.y - 21, 54, 28);
          ctx.fillStyle = '#8d6e63';
          ctx.fillRect(obj.x - 24, obj.y + 12, 6, 12);
          ctx.fillRect(obj.x + 18, obj.y + 12, 6, 12);
          ctx.fillStyle = '#4a3728';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('마을게시판', obj.x, obj.y - 4);
        } else if (obj.type === 'bench') {
          ctx.fillStyle = '#a47148';
          roundRect(ctx, obj.x - 26, obj.y - 10, 52, 20, 5);
          ctx.fill();
          ctx.fillStyle = '#7f5539';
          roundRect(ctx, obj.x - 26, obj.y - 16, 52, 7, 3);
          ctx.fill();
        }
        if (isNear) {
          ctx.strokeStyle = '#e06d53';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(obj.x, obj.y, 34, 0, Math.PI * 2);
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

    function drawHouseInterior(state) {
      const meta = state.houseMeta || {};
      const wp = WALLPAPER_MAP[meta.wallpaperId] || WALLPAPER_MAP.cream;
      const w = HOUSE_INTERIOR.width;
      const h = HOUSE_INTERIOR.height;

      // 바깥 어두운 배경
      ctx.fillStyle = '#333b35';
      ctx.fillRect(-600, -600, w + 1200, h + 1200);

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
      ctx.strokeStyle = '#b9aa95';
      ctx.lineWidth = 4;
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
      // 테이블 위 커피잔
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

      // 현관문 (밖으로 나가기)
      const door = HOUSE_INTERIOR.exitDoor;
      ctx.fillStyle = '#d4a373';
      roundRect(ctx, door.x - 42, door.y - 16, 84, 34, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🚪 현관문', door.x, door.y + 5);

      if (state.activeAction && state.activeAction.type === 'exit_house') {
        ctx.strokeStyle = '#e06d53';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(door.x, door.y, 44, 0, Math.PI * 2);
        ctx.stroke();
      }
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

      const self = state.players.get(state.user.id);
      if (self) {
        camera.x += (self.renderX - camera.x) * 0.14;
        camera.y += (self.renderY - camera.y) * 0.14;
      }

      ctx.clearRect(0, 0, vw, vh);
      ctx.save();
      ctx.translate(vw / 2, vh / 2);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-camera.x, -camera.y);

      if (state.roomId === 'town') {
        drawTown(state, animTick);
      } else {
        drawHouseInterior(state);
      }

      // 탭 이동 목표 마커
      if (state.moveTarget) {
        const pulse = 10 + Math.sin(animTick * 0.2) * 3;
        ctx.strokeStyle = 'rgba(79, 138, 110, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(state.moveTarget.x, state.moveTarget.y, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Y축 정렬하여 아바타 그리기
      const sortedPlayers = Array.from(state.players.values()).sort((a, b) => a.renderY - b.renderY);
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
    }

    resize();
    window.addEventListener('resize', resize);

    return { render, screenToWorld, resize, drawAvatarSprite };
  }

  return { createRenderer, drawAvatarSprite };
})();
