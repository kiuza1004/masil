'use strict';

/**
 * 마실 음악방 오디오 스트리밍 엔진
 * - 단일 HTMLAudioElement 재사용 + 곡 전환 시 기존 버퍼 해제로 메모리(RAM) 누적 방지
 * - 혼자 듣기(다중 선택 순차재생) / 동네 전체 듣기(1곡 재생 + 1인 1곡 예약) / 동네 음악 차단 지원
 */
window.MasilMusicPlayer = (function () {
  const { MUSIC_REPO_CONFIG } = window.MasilWorld;
  const musicStats = window.MasilMusicStats;
  const AUDIO_EXT_RE = /\.(mp3|m4a|ogg|wav|aac|flac)$/i;

  function createPlayer(callbacks) {
    const cb = callbacks || {};
    const onUpdate = cb.onUpdate || function () {};
    const emitSocket = cb.emitSocket || function () {};

    const audio = new Audio();
    audio.preload = 'metadata';

    const state = {
      userId: null,
      catalog: [],
      catalogLoading: false,
      catalogError: '',
      // 혼자 듣기 상태
      soloSelectedIds: new Set(),
      soloQueue: [],
      soloIndex: 0,
      soloLoop: true,
      mode: 'idle', // 'idle' | 'solo' | 'town'
      isPlaying: false,
      needsTapToResume: false,
      // 동네 전체 음악 상태
      townState: { rev: 0, current: null, queue: [] },
      activeTownPlayId: null,
      blockTownMusic: false,
      musicLedger: musicStats ? musicStats.createEmptyLedger() : { hearts: {}, deletedSongs: {} }
    };

    function isSongDeleted(songId) {
      return Boolean(songId && state.musicLedger && state.musicLedger.deletedSongs && state.musicLedger.deletedSongs[String(songId)]);
    }

    function getActiveCatalog() {
      return state.catalog.filter((s) => s && !isSongDeleted(s.id));
    }

    let playGen = 0;
    let pendingSeekSec = 0;
    let pendingPlayGen = 0;

    function unloadAudio() {
      playGen += 1;
      pendingSeekSec = 0;
      pendingPlayGen = 0;
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch (_) { /* ignore */ }
      state.isPlaying = false;
    }

    audio.addEventListener('loadedmetadata', () => {
      if (pendingPlayGen !== playGen) return;
      if (Number.isFinite(pendingSeekSec) && pendingSeekSec > 1 && Number.isFinite(audio.duration) && pendingSeekSec < audio.duration - 1) {
        try { audio.currentTime = pendingSeekSec; } catch (_) { /* ignore */ }
      }
      if (state.mode === 'town' && state.townState.current && Number.isFinite(audio.duration)) {
        emitSocket('music:duration', {
          playId: state.townState.current.playId,
          durationSec: Math.round(audio.duration)
        });
      }
    });

    function blockKey() {
      return `masil_block_town_music_${state.userId || 'guest'}`;
    }

    function setUser(userId) {
      state.userId = userId || null;
      state.blockTownMusic = userId ? localStorage.getItem(blockKey()) === '1' : false;
      onUpdate(getSnapshot());
    }

    function resolveSongUrl(rawUrl) {
      const s = String(rawUrl || '').trim();
      if (/^https?:\/\//i.test(s)) return s;
      const base = MUSIC_REPO_CONFIG.pagesBase.replace(/\/+$/, '');
      const cleanPath = s.replace(/^\.\//, '').replace(/^\/+/, '');
      return `${base}/${cleanPath}`;
    }

    function toTitleFromPath(filePath) {
      const file = String(filePath || '').split('/').pop() || '';
      const base = file.replace(AUDIO_EXT_RE, '');
      return base.replace(/^\d+[_-\s]*/, '').replace(/[_-]+/g, ' ').trim() || file;
    }

    async function fetchCatalog(forceRefresh) {
      if (state.catalogLoading) return state.catalog;
      if (state.catalog.length > 0 && !forceRefresh) return state.catalog;

      state.catalogLoading = true;
      state.catalogError = '';
      onUpdate(getSnapshot());

      try {
        const cacheBust = Math.floor(Date.now() / 15000);
        const res = await fetch(`${MUSIC_REPO_CONFIG.catalogUrl}?v=${cacheBust}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data && data.songs) ? data.songs : [];
          state.catalog = list
            .filter((s) => s && s.url)
            .map((s) => ({
              id: String(s.id || s.file || s.url),
              title: String(s.title || toTitleFromPath(s.file || s.url)),
              file: String(s.file || ''),
              url: resolveSongUrl(s.url)
            }));
          state.catalogLoading = false;
          onUpdate(getSnapshot());
          return state.catalog;
        }
      } catch (_) { /* fallback to GitHub API */ }

      // songs.json이 아직 없거나 갱신 전일 때 GitHub API로 직접 음원 파일 탐색
      try {
        const apiUrl = `https://api.github.com/repos/${MUSIC_REPO_CONFIG.owner}/${MUSIC_REPO_CONFIG.repo}/git/trees/main?recursive=1`;
        const res = await fetch(apiUrl, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const tree = Array.isArray(data && data.tree) ? data.tree : [];
          state.catalog = tree
            .filter((item) => item.type === 'blob' && AUDIO_EXT_RE.test(item.path))
            .map((item) => ({
              id: item.path.replace(/[^a-zA-Z0-9_-]/g, '_'),
              title: toTitleFromPath(item.path),
              file: item.path,
              url: `https://raw.githubusercontent.com/${MUSIC_REPO_CONFIG.owner}/${MUSIC_REPO_CONFIG.repo}/main/${item.path.split('/').map(encodeURIComponent).join('/')}`
            }));
          state.catalogLoading = false;
          onUpdate(getSnapshot());
          return state.catalog;
        }
      } catch (_) { /* ignore */ }

      state.catalogLoading = false;
      state.catalogError = '음원 목록을 불러오지 못했습니다. masil-music 저장소에 MP3와 Pages 배포 상태를 확인해 주세요.';
      onUpdate(getSnapshot());
      return state.catalog;
    }

    function playUrl(url, seekSec) {
      unloadAudio();
      const gen = playGen;
      pendingSeekSec = Number(seekSec) || 0;
      pendingPlayGen = gen;
      state.needsTapToResume = false;
      audio.src = url;

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.then(() => {
          if (gen !== playGen) return;
          state.isPlaying = true;
          state.needsTapToResume = false;
          onUpdate(getSnapshot());
        }).catch(() => {
          if (gen !== playGen) return;
          // 모바일 브라우저 자동재생 제한 시 1회 터치 재개 버튼 표시
          state.isPlaying = false;
          state.needsTapToResume = true;
          onUpdate(getSnapshot());
        });
      } else {
        state.isPlaying = true;
        onUpdate(getSnapshot());
      }
    }

    // ===== 혼자 듣기 (다중 선택 + 순차 재생) =====
    function toggleSelectSong(songId) {
      if (state.soloSelectedIds.has(songId)) {
        state.soloSelectedIds.delete(songId);
      } else {
        state.soloSelectedIds.add(songId);
      }
      onUpdate(getSnapshot());
    }

    function selectAllSongs(selectAll) {
      state.soloSelectedIds.clear();
      if (selectAll) {
        getActiveCatalog().forEach((s) => state.soloSelectedIds.add(s.id));
      }
      onUpdate(getSnapshot());
    }

    function setSoloLoop(loop) {
      state.soloLoop = Boolean(loop);
      onUpdate(getSnapshot());
    }

    function startSoloPlaylist(customIds) {
      const ids = Array.isArray(customIds) ? new Set(customIds) : state.soloSelectedIds;
      const list = getActiveCatalog().filter((s) => ids.has(s.id));
      if (list.length === 0) return false;

      state.soloQueue = list.slice();
      state.soloIndex = 0;
      state.mode = 'solo';
      state.activeTownPlayId = null;
      playUrl(state.soloQueue[0].url, 0);
      onUpdate(getSnapshot());
      return true;
    }

    function nextSoloTrack() {
      if (state.mode !== 'solo' || state.soloQueue.length === 0) return;
      if (state.soloIndex + 1 < state.soloQueue.length) {
        state.soloIndex += 1;
        playUrl(state.soloQueue[state.soloIndex].url, 0);
      } else if (state.soloLoop) {
        state.soloIndex = 0;
        playUrl(state.soloQueue[0].url, 0);
      } else {
        stopSolo();
      }
      onUpdate(getSnapshot());
    }

    function prevSoloTrack() {
      if (state.mode !== 'solo' || state.soloQueue.length === 0) return;
      state.soloIndex = state.soloIndex > 0 ? state.soloIndex - 1 : state.soloQueue.length - 1;
      playUrl(state.soloQueue[state.soloIndex].url, 0);
      onUpdate(getSnapshot());
    }

    function stopSolo() {
      if (state.mode === 'solo') {
        unloadAudio();
        state.mode = 'idle';
        state.soloQueue = [];
        state.soloIndex = 0;
        state.needsTapToResume = false;
        syncTownPlayback();
        onUpdate(getSnapshot());
      }
    }

    function togglePlayPause() {
      if (state.mode === 'idle') return;
      if (audio.paused) {
        if (state.mode === 'town' && state.townState.current) {
          const elapsed = Math.max(0, (Date.now() - state.townState.current.startedAt) / 1000);
          if (Number.isFinite(audio.duration) && elapsed < audio.duration - 1) {
            try { audio.currentTime = elapsed; } catch (_) { /* ignore */ }
          }
        }
        audio.play().then(() => {
          state.isPlaying = true;
          state.needsTapToResume = false;
          onUpdate(getSnapshot());
        }).catch(() => {});
      } else {
        audio.pause();
        state.isPlaying = false;
        onUpdate(getSnapshot());
      }
    }

    // ===== 동네 전체 음악 & 차단 기능 =====
    function setTownBlocked(blocked) {
      state.blockTownMusic = Boolean(blocked);
      if (state.userId) {
        localStorage.setItem(blockKey(), state.blockTownMusic ? '1' : '0');
      }
      if (state.blockTownMusic) {
        if (state.mode === 'town') {
          unloadAudio();
          state.mode = 'idle';
          state.activeTownPlayId = null;
          state.needsTapToResume = false;
        }
      } else if (state.mode === 'idle') {
        syncTownPlayback();
      }
      onUpdate(getSnapshot());
    }

    function syncTownPlayback() {
      const cur = state.townState.current;
      // 혼자 듣기 중이거나 동네 음악 차단 중이면 동네 음악 재생 안 함
      if (state.mode === 'solo' || state.blockTownMusic) {
        if (state.mode === 'town') {
          unloadAudio();
          state.mode = 'idle';
          state.activeTownPlayId = null;
        }
        return;
      }

      if (!cur || !cur.song || !cur.song.url) {
        if (state.mode === 'town') {
          unloadAudio();
          state.mode = 'idle';
          state.activeTownPlayId = null;
          state.needsTapToResume = false;
        }
        return;
      }

      if (state.mode === 'town' && state.activeTownPlayId === cur.playId) {
        return;
      }

      state.mode = 'town';
      state.activeTownPlayId = cur.playId;
      const elapsedSec = Math.max(0, (Date.now() - (cur.startedAt || Date.now())) / 1000);
      playUrl(resolveSongUrl(cur.song.url), elapsedSec);
    }

    function handleTownMusicState(nextState) {
      const prevCur = state.townState.current;
      let nextCur = (nextState && nextState.current) ? { ...nextState.current } : null;
      if (nextCur) {
        if (prevCur && prevCur.playId === nextCur.playId && Number.isFinite(prevCur.startedAt)) {
          nextCur.startedAt = prevCur.startedAt;
        } else if (Number.isFinite(Number(nextCur.elapsedMs))) {
          nextCur.startedAt = Date.now() - Math.max(0, Number(nextCur.elapsedMs));
        }
      }
      state.townState = {
        rev: (nextState && nextState.rev) || 0,
        current: nextCur,
        queue: Array.isArray(nextState && nextState.queue) ? nextState.queue.slice() : []
      };
      syncTownPlayback();
      onUpdate(getSnapshot());
    }

    audio.addEventListener('ended', () => {
      if (state.mode === 'solo') {
        nextSoloTrack();
      } else if (state.mode === 'town' && state.townState.current) {
        const endedId = state.townState.current.playId;
        unloadAudio();
        state.mode = 'idle';
        state.activeTownPlayId = null;
        emitSocket('music:ended', { playId: endedId });
        onUpdate(getSnapshot());
      }
    });

    audio.addEventListener('error', () => {
      if (state.mode === 'solo') {
        // 깨진 곡 건너뛰기
        if (state.soloQueue.length > 1) {
          nextSoloTrack();
        } else {
          stopSolo();
        }
      } else if (state.mode === 'town') {
        unloadAudio();
        state.mode = 'idle';
        state.activeTownPlayId = null;
        onUpdate(getSnapshot());
      }
    });

    function handleMusicLedger(nextLedger) {
      state.musicLedger = musicStats ? musicStats.cloneLedger(nextLedger) : { hearts: {}, deletedSongs: {} };
      for (const sid of Array.from(state.soloSelectedIds)) {
        if (isSongDeleted(sid)) state.soloSelectedIds.delete(sid);
      }
      if (state.mode === 'solo' && state.soloQueue.length > 0) {
        const currentSolo = state.soloQueue[state.soloIndex];
        state.soloQueue = state.soloQueue.filter((s) => s && !isSongDeleted(s.id));
        if (state.soloQueue.length === 0) {
          unloadAudio();
          state.mode = 'idle';
          state.soloIndex = 0;
          syncTownPlayback();
        } else if (currentSolo && isSongDeleted(currentSolo.id)) {
          state.soloIndex = state.soloIndex >= state.soloQueue.length ? 0 : state.soloIndex;
          playUrl(state.soloQueue[state.soloIndex].url, 0);
        } else if (currentSolo) {
          const nextIdx = state.soloQueue.findIndex((s) => s.id === currentSolo.id);
          state.soloIndex = nextIdx >= 0 ? nextIdx : 0;
        }
      }
      onUpdate(getSnapshot());
    }

    function getSnapshot() {
      const activeCatalog = getActiveCatalog();
      const soloCurrent = state.mode === 'solo' && state.soloQueue[state.soloIndex]
        ? state.soloQueue[state.soloIndex]
        : null;
      return {
        catalog: activeCatalog,
        rawCatalogCount: state.catalog.length,
        catalogLoading: state.catalogLoading,
        catalogError: state.catalogError,
        soloSelectedIds: state.soloSelectedIds,
        soloQueue: state.soloQueue,
        soloIndex: state.soloIndex,
        soloLoop: state.soloLoop,
        soloCurrent,
        mode: state.mode,
        isPlaying: state.isPlaying,
        needsTapToResume: state.needsTapToResume,
        townState: state.townState,
        blockTownMusic: state.blockTownMusic,
        musicLedger: state.musicLedger
      };
    }

    function resetOnLogout() {
      unloadAudio();
      state.mode = 'idle';
      state.soloSelectedIds.clear();
      state.soloQueue = [];
      state.soloIndex = 0;
      state.activeTownPlayId = null;
      state.townState = { rev: 0, current: null, queue: [] };
      state.musicLedger = musicStats ? musicStats.createEmptyLedger() : { hearts: {}, deletedSongs: {} };
      state.needsTapToResume = false;
      state.blockTownMusic = false;
      state.userId = null;
      onUpdate(getSnapshot());
    }

    return {
      setUser,
      fetchCatalog,
      toggleSelectSong,
      selectAllSongs,
      setSoloLoop,
      startSoloPlaylist,
      nextSoloTrack,
      prevSoloTrack,
      stopSolo,
      togglePlayPause,
      setTownBlocked,
      handleTownMusicState,
      handleMusicLedger,
      getSnapshot,
      resetOnLogout
    };
  }

  return { createPlayer };
})();
