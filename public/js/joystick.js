'use strict';

/**
 * 모바일 터치 가상 조이스틱 + PC 키보드 입력 통합 컨트롤러
 */
window.MasilJoystick = (function () {
  function createController(zoneEl, knobEl) {
    const state = {
      active: false,
      pointerId: null,
      dx: 0,
      dy: 0,
      keys: { up: false, down: false, left: false, right: false }
    };

    const maxRadius = 36;

    function updateKnob(clientX, clientY) {
      const rect = zoneEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let vx = clientX - cx;
      let vy = clientY - cy;
      const dist = Math.hypot(vx, vy);
      if (dist > maxRadius) {
        vx = (vx / dist) * maxRadius;
        vy = (vy / dist) * maxRadius;
      }
      knobEl.style.transform = `translate(${vx}px, ${vy}px)`;
      state.dx = dist > 6 ? vx / maxRadius : 0;
      state.dy = dist > 6 ? vy / maxRadius : 0;
    }

    function resetKnob() {
      state.active = false;
      state.pointerId = null;
      state.dx = 0;
      state.dy = 0;
      knobEl.style.transform = 'translate(0px, 0px)';
    }

    zoneEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.active = true;
      state.pointerId = e.pointerId;
      if (zoneEl.setPointerCapture) {
        try { zoneEl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      }
      updateKnob(e.clientX, e.clientY);
    });

    zoneEl.addEventListener('pointermove', (e) => {
      if (!state.active || e.pointerId !== state.pointerId) return;
      e.preventDefault();
      updateKnob(e.clientX, e.clientY);
    });

    zoneEl.addEventListener('pointerup', (e) => {
      if (e.pointerId === state.pointerId) resetKnob();
    });

    zoneEl.addEventListener('pointercancel', (e) => {
      if (e.pointerId === state.pointerId) resetKnob();
    });

    function isTyping() {
      const el = document.activeElement;
      return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
    }

    window.addEventListener('keydown', (e) => {
      if (isTyping()) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') state.keys.up = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') state.keys.down = true;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = true;
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') state.keys.up = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') state.keys.down = false;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') state.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = false;
    });

    function getVector() {
      let vx = state.dx;
      let vy = state.dy;
      if (vx === 0 && vy === 0) {
        if (state.keys.left) vx -= 1;
        if (state.keys.right) vx += 1;
        if (state.keys.up) vy -= 1;
        if (state.keys.down) vy += 1;
        const len = Math.hypot(vx, vy);
        if (len > 1) {
          vx /= len;
          vy /= len;
        }
      }
      return { vx, vy };
    }

    return { getVector, resetKnob };
  }

  return { createController };
})();
