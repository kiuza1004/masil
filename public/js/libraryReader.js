'use strict';

/**
 * 마실 도서관 리더 & 한국어 음성 읽어주기(Web Speech TTS) 엔진
 * - ./data/library_books.json 지연 로딩 (초기 앱 구동 메모리 최소화)
 * - 브라우저 15초 발화 끊김 방지용 문장/문단 단위 청크 분할 재생 및 현재 읽는 문단 추적
 */
window.MasilLibrary = (function () {
  const LIBRARY_DATA_URL = './data/library_books.json';

  function splitIntoSpeechChunks(book) {
    if (!book || !Array.isArray(book.paragraphs)) return [];
    const chunks = [{ paraIndex: -1, text: book.title }];

    book.paragraphs.forEach((para, paraIndex) => {
      const normalized = String(para || '').replace(/\s+/g, ' ').trim();
      if (!normalized) return;

      const rawSentences = normalized
        .split(/(?<=[.!?。…])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);

      let buf = '';
      rawSentences.forEach((sent) => {
        if (sent.length > 150) {
          if (buf) {
            chunks.push({ paraIndex, text: buf });
            buf = '';
          }
          for (let i = 0; i < sent.length; i += 140) {
            chunks.push({ paraIndex, text: sent.slice(i, i + 140) });
          }
        } else if (buf && buf.length + sent.length + 1 > 150) {
          chunks.push({ paraIndex, text: buf });
          buf = sent;
        } else {
          buf = buf ? `${buf} ${sent}` : sent;
        }
      });

      if (buf) {
        chunks.push({ paraIndex, text: buf });
      }
    });

    return chunks;
  }

  function createReader(callbacks) {
    const cb = callbacks || {};
    const onUpdate = cb.onUpdate || function () {};

    const state = {
      loading: false,
      loaded: false,
      error: '',
      categories: [],
      books: [],
      ttsSupported: typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function',
      ttsBookId: null,
      ttsStatus: 'idle', // 'idle' | 'playing' | 'paused'
      ttsRate: 1.0,
      ttsChunks: [],
      ttsChunkIndex: 0,
      ttsParaIndex: -1
    };

    let ttsToken = 0;
    let koreanVoice = null;

    function resolveKoreanVoice() {
      if (!state.ttsSupported) return null;
      try {
        const voices = window.speechSynthesis.getVoices() || [];
        koreanVoice = voices.find((v) => /^ko/i.test(v.lang)) || voices.find((v) => /korean/i.test(v.name || '')) || null;
      } catch (_) {
        koreanVoice = null;
      }
      return koreanVoice;
    }

    if (state.ttsSupported && typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', resolveKoreanVoice);
    }

    async function fetchCatalog(force) {
      if (state.loading) return state.books;
      if (state.loaded && !force) return state.books;

      state.loading = true;
      state.error = '';
      onUpdate(getSnapshot());

      try {
        const res = await fetch(LIBRARY_DATA_URL, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        state.categories = Array.isArray(data && data.categories) ? data.categories : [];
        state.books = Array.isArray(data && data.books) ? data.books : [];
        state.loaded = true;
        state.loading = false;
        onUpdate(getSnapshot());
        return state.books;
      } catch (err) {
        state.loading = false;
        state.error = '도서 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
        onUpdate(getSnapshot());
        return state.books;
      }
    }

    function cancelSpeechOnly() {
      ttsToken += 1;
      if (state.ttsSupported) {
        try { window.speechSynthesis.cancel(); } catch (_) { /* ignore */ }
      }
    }

    function speakCurrentChunk(token) {
      if (token !== ttsToken || state.ttsStatus !== 'playing') return;
      if (!state.ttsSupported || state.ttsChunkIndex >= state.ttsChunks.length) {
        state.ttsStatus = 'idle';
        state.ttsChunkIndex = 0;
        state.ttsParaIndex = -1;
        onUpdate(getSnapshot());
        return;
      }

      const chunk = state.ttsChunks[state.ttsChunkIndex];
      state.ttsParaIndex = chunk.paraIndex;
      onUpdate(getSnapshot());

      try {
        const utter = new window.SpeechSynthesisUtterance(chunk.text);
        utter.lang = 'ko-KR';
        utter.rate = state.ttsRate;
        const voice = koreanVoice || resolveKoreanVoice();
        if (voice) utter.voice = voice;

        utter.onend = () => {
          if (token !== ttsToken || state.ttsStatus !== 'playing') return;
          state.ttsChunkIndex += 1;
          speakCurrentChunk(token);
        };
        utter.onerror = () => {
          if (token !== ttsToken || state.ttsStatus !== 'playing') return;
          state.ttsStatus = 'idle';
          onUpdate(getSnapshot());
        };
        window.speechSynthesis.speak(utter);
      } catch (_) {
        state.ttsStatus = 'idle';
        onUpdate(getSnapshot());
      }
    }

    function startReading(book, startParaIndex) {
      if (!book || !state.ttsSupported) return false;
      cancelSpeechOnly();

      const chunks = splitIntoSpeechChunks(book);
      if (chunks.length === 0) return false;

      let startIdx = 0;
      if (Number.isInteger(startParaIndex) && startParaIndex >= 0) {
        const foundIdx = chunks.findIndex((c) => c.paraIndex >= startParaIndex);
        if (foundIdx >= 0) startIdx = foundIdx;
      }

      state.ttsBookId = book.id;
      state.ttsChunks = chunks;
      state.ttsChunkIndex = startIdx;
      state.ttsParaIndex = chunks[startIdx].paraIndex;
      state.ttsStatus = 'playing';

      const myToken = ttsToken;
      onUpdate(getSnapshot());
      speakCurrentChunk(myToken);
      return true;
    }

    function pauseReading() {
      if (state.ttsStatus !== 'playing') return;
      cancelSpeechOnly();
      state.ttsStatus = 'paused';
      onUpdate(getSnapshot());
    }

    function resumeReading(book) {
      if (!state.ttsSupported) return false;
      if (state.ttsStatus === 'paused' && state.ttsBookId && (!book || book.id === state.ttsBookId) && state.ttsChunks.length > 0) {
        cancelSpeechOnly();
        state.ttsStatus = 'playing';
        const myToken = ttsToken;
        onUpdate(getSnapshot());
        speakCurrentChunk(myToken);
        return true;
      }
      if (book) return startReading(book);
      return false;
    }

    function stopReading() {
      const hadActivity = state.ttsStatus !== 'idle' || state.ttsParaIndex !== -1;
      cancelSpeechOnly();
      state.ttsStatus = 'idle';
      state.ttsBookId = null;
      state.ttsChunks = [];
      state.ttsChunkIndex = 0;
      state.ttsParaIndex = -1;
      if (hadActivity) {
        onUpdate(getSnapshot());
      }
    }

    function setTtsRate(rate) {
      const num = Number(rate);
      if (!Number.isFinite(num) || num < 0.5 || num > 2.0) return;
      state.ttsRate = Number(num.toFixed(1));
      if (state.ttsStatus === 'playing') {
        cancelSpeechOnly();
        const myToken = ttsToken;
        speakCurrentChunk(myToken);
      } else {
        onUpdate(getSnapshot());
      }
    }

    function getSnapshot() {
      return {
        loading: state.loading,
        loaded: state.loaded,
        error: state.error,
        categories: state.categories,
        books: state.books,
        ttsSupported: state.ttsSupported,
        ttsBookId: state.ttsBookId,
        ttsStatus: state.ttsStatus,
        ttsRate: state.ttsRate,
        ttsParaIndex: state.ttsParaIndex,
        ttsChunkIndex: state.ttsChunkIndex,
        ttsTotalChunks: state.ttsChunks.length
      };
    }

    return {
      fetchCatalog,
      startReading,
      pauseReading,
      resumeReading,
      stopReading,
      setTtsRate,
      getSnapshot
    };
  }

  return { createReader, splitIntoSpeechChunks };
})();
