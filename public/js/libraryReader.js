'use strict';

/**
 * 마실 도서관 리더 & 한국어 감정·다중 목소리 음성 읽어주기(Web Speech TTS) 엔진
 * - ./data/library_books.json 지연 로딩 (초기 앱 구동 메모리 최소화)
 * - 브라우저 15초 발화 끊김 방지용 문장/대사/구절 단위 청크 분할 (<= 150자)
 * - 무료 Web Speech API 기반 다중 목소리 프리셋 + 시스템 한국어 보이스 + 문맥 기반 감정(억양/속도/쉼표) 제어
 */
window.MasilLibrary = (function () {
  const LIBRARY_DATA_URL = './data/library_books.json';
  const MAX_CHUNK_LEN = 148;

  const STORAGE_KEYS = {
    preset: 'masil_lib_voice_preset_v1',
    sysVoice: 'masil_lib_sys_voice_v1',
    expressive: 'masil_lib_expressive_v1'
  };

  const VOICE_PRESETS = [
    {
      id: 'calm',
      icon: '🎙️',
      label: '차분한 낭독',
      description: '안정적이고 또렷한 표준 오디오북 톤',
      basePitch: 1.0,
      rateMul: 1.0,
      emotionScale: 0.9,
      pauseMul: 1.0
    },
    {
      id: 'storyteller',
      icon: '🧸',
      label: '동화 구연',
      description: '다정하고 생동감 있게 이야기를 들려주는 톤',
      basePitch: 1.13,
      rateMul: 0.95,
      emotionScale: 1.2,
      pauseMul: 1.15
    },
    {
      id: 'dramatic',
      icon: '🎭',
      label: '극장 성우',
      description: '대사와 감정의 기복을 극적으로 살리는 연기 톤',
      basePitch: 0.98,
      rateMul: 1.02,
      emotionScale: 1.4,
      pauseMul: 1.22
    },
    {
      id: 'deep',
      icon: '🎩',
      label: '중후한 해설',
      description: '낮고 묵직한 위인전·무협 맞춤형 톤',
      basePitch: 0.80,
      rateMul: 0.93,
      emotionScale: 0.95,
      pauseMul: 1.12
    },
    {
      id: 'bright',
      icon: '✨',
      label: '맑은 동심',
      description: '경쾌하고 밝고 또랑또랑한 톤',
      basePitch: 1.24,
      rateMul: 1.05,
      emotionScale: 1.1,
      pauseMul: 0.95
    },
    {
      id: 'whisper',
      icon: '🌙',
      label: '밤의 시 낭송',
      description: '잔잔하고 여운이 깊게 남는 감성 톤',
      basePitch: 0.91,
      rateMul: 0.87,
      emotionScale: 1.05,
      pauseMul: 1.32
    }
  ];

  const SPEECH_CUE_RE = /(말했다|물었다|대답했다|외쳤다|속삭였다|부탁했다|소리쳤다|투덜댔다|웃으며 말했다|다짐했다|고백했다|명령했다|중얼거렸다|선언했다|답했다|호통쳤다|읊조렸다|적혀 있었다|적혀 있다|불렀다|타이르듯 말했다|묻곤 했다)[.!?…\s]*$/;

  function clamp(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  function readStorage(key, fallback) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const val = window.localStorage.getItem(key);
        return val === null ? fallback : val;
      }
    } catch (_) { /* ignore */ }
    return fallback;
  }

  function writeStorage(key, value) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, String(value));
      }
    } catch (_) { /* ignore */ }
  }

  function getPresetById(id) {
    return VOICE_PRESETS.find((p) => p.id === id) || VOICE_PRESETS[0];
  }

  function sliceLongText(text, maxLen) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    if (clean.length <= maxLen) return [clean];

    const clauses = clean.split(/(?<=[,;·:])\s+/).map((s) => s.trim()).filter(Boolean);
    const out = [];
    let buf = '';

    clauses.forEach((clause) => {
      if (clause.length > maxLen) {
        if (buf) {
          out.push(buf);
          buf = '';
        }
        const words = clause.split(/\s+/);
        let wordBuf = '';
        words.forEach((w) => {
          if (w.length > maxLen) {
            if (wordBuf) {
              out.push(wordBuf);
              wordBuf = '';
            }
            for (let i = 0; i < w.length; i += maxLen - 8) {
              out.push(w.slice(i, i + maxLen - 8));
            }
          } else if (wordBuf && wordBuf.length + w.length + 1 > maxLen) {
            out.push(wordBuf);
            wordBuf = w;
          } else {
            wordBuf = wordBuf ? `${wordBuf} ${w}` : w;
          }
        });
        if (wordBuf) out.push(wordBuf);
      } else if (buf && buf.length + clause.length + 1 > maxLen) {
        out.push(buf);
        buf = clause;
      } else {
        buf = buf ? `${buf} ${clause}` : clause;
      }
    });

    if (buf) out.push(buf);
    return out;
  }

  function splitQuotesAndProse(line) {
    const segments = [];
    const quoteRe = /"([^"]+)"|“([^”]+)”|'([^']+)'|‘([^’]+)’/g;
    let lastIdx = 0;
    let match;

    while ((match = quoteRe.exec(line)) !== null) {
      if (match.index > lastIdx) {
        const before = line.slice(lastIdx, match.index).trim();
        if (before) segments.push({ text: before, explicitQuote: false });
      }
      const quotedText = (match[1] || match[2] || match[3] || match[4] || '').trim();
      if (quotedText) {
        segments.push({ text: quotedText, explicitQuote: true });
      }
      lastIdx = quoteRe.lastIndex;
    }

    if (lastIdx < line.length) {
      const tail = line.slice(lastIdx).trim();
      if (tail) segments.push({ text: tail, explicitQuote: false });
    }
    return segments;
  }

  function analyzeContextSegment(segment, book) {
    const text = String((segment && segment.text) || '');
    const kind = (segment && segment.kind) || 'narration';
    const categoryId = (book && book.categoryId) || '';
    const speakerCtx = String((segment && segment.speakerContext) || '');
    const isDialogue = Boolean(segment && (segment.isQuote || segment.explicitQuote));

    if (kind === 'title') {
      return {
        pitchDelta: 0.02,
        rateDelta: -0.08,
        pauseAfterMs: 440,
        moodLabel: '제목 소개'
      };
    }

    let pitchDelta = 0;
    let rateDelta = 0;
    let pauseAfterMs = 150;
    let moodLabel = '담백한 서사';

    // 장르별 기본 호흡
    if (categoryId === 'romance_poem') {
      pitchDelta -= 0.03;
      rateDelta -= 0.07;
      pauseAfterMs += 60;
      moodLabel = '서정·여운';
    } else if (categoryId === 'folktale') {
      pitchDelta += 0.03;
      rateDelta -= 0.03;
      pauseAfterMs += 30;
      moodLabel = '옛이야기';
    } else if (categoryId === 'martial_arts') {
      pitchDelta -= 0.05;
      rateDelta += 0.01;
      moodLabel = '무협 서사';
    } else if (categoryId === 'comic') {
      pitchDelta += 0.05;
      rateDelta += 0.05;
      pauseAfterMs -= 20;
      moodLabel = '경쾌한 분위기';
    } else if (categoryId === 'kr_biography' || categoryId === 'world_biography') {
      pitchDelta -= 0.02;
      rateDelta -= 0.02;
      moodLabel = '인물 서사';
    }

    // 대화문 및 화자 성향 추론
    if (isDialogue) {
      if (/(아이|소녀|소년|동생|꼬마|아들|딸|제비|강아지|어린)/.test(speakerCtx)) {
        pitchDelta += 0.14;
        rateDelta += 0.03;
        moodLabel = '맑은 대사';
      } else if (/(할머니|할아버지|노인|스승|원로|교장|장로|폐하|왕|선생|문어|어른)/.test(speakerCtx)) {
        pitchDelta -= 0.13;
        rateDelta -= 0.08;
        pauseAfterMs += 60;
        moodLabel = '깊은 목소리 대사';
      } else if (/(속삭|작게|낮게|조용히|비밀|자장가)/.test(speakerCtx)) {
        pitchDelta -= 0.07;
        rateDelta -= 0.12;
        pauseAfterMs += 80;
        moodLabel = '조용한 속삭임';
      } else if (/(소리쳤|외쳤|호통|명령|비명|산적|사냥꾼|놀라)/.test(speakerCtx)) {
        pitchDelta += 0.10;
        rateDelta += 0.10;
        pauseAfterMs += 50;
        moodLabel = '강한 외침';
      } else {
        pitchDelta += 0.07;
        rateDelta += 0.02;
        moodLabel = '인물 대사';
      }
    }

    // 문장 감정/문맥 단서
    const hasExclamation = /[!！]/.test(text);
    const hasQuestion = /[?？]/.test(text);
    const hasEllipsis = /(…|\.\.\.)/.test(text);
    const isTense = /(위험|급히|순간|번쩍|폭발|공격|비명|도망|떨려|전쟁|폭풍|눈보라|칼|검을|습격)/.test(text);
    const isSad = /(눈물|울었|울며|슬프|슬퍼|외로|죽|잃|아프|창백|미안|후회|이별|쓸쓸|그리워|떠났)/.test(text);
    const isWarm = /(웃|미소|따뜻|행복|기뻐|축하|사랑|포근|고맙|반짝|빛났|선물|평화|안아)/.test(text);
    const isHumor = /(오줌|방귀|바지|허리띠|깔깔|킥킥|투덜|어이가 없|황당|배고픔|족발|치킨)/.test(text);

    if (hasExclamation || isTense) {
      pitchDelta += 0.08;
      rateDelta += 0.08;
      pauseAfterMs += 80;
      moodLabel = isDialogue ? '생동감 있는 대사' : '긴장·생동감';
    } else if (hasQuestion) {
      pitchDelta += 0.10;
      rateDelta += 0.01;
      pauseAfterMs += 110;
      moodLabel = isDialogue ? '질문·호기심' : '물음';
    } else if (isSad) {
      pitchDelta -= 0.08;
      rateDelta -= 0.11;
      pauseAfterMs += 150;
      moodLabel = '애틋·슬픔';
    } else if (isHumor) {
      pitchDelta += 0.07;
      rateDelta += 0.05;
      moodLabel = '유쾌한 대목';
    } else if (isWarm) {
      pitchDelta += 0.05;
      rateDelta -= 0.03;
      pauseAfterMs += 40;
      moodLabel = '따뜻한 감성';
    }

    if (hasEllipsis) {
      rateDelta -= 0.07;
      pauseAfterMs += 160;
      if (moodLabel === '담백한 서사') moodLabel = '여운';
    }

    // 발화 도입 문장("...말했다.") 직후에는 잠깐 호흡
    if (SPEECH_CUE_RE.test(text)) {
      pauseAfterMs = Math.max(pauseAfterMs, 210);
    }

    if (segment && segment.isParaEnd) {
      pauseAfterMs += 230;
    }

    return {
      pitchDelta: Number(clamp(pitchDelta, -0.35, 0.35).toFixed(3)),
      rateDelta: Number(clamp(rateDelta, -0.25, 0.25).toFixed(3)),
      pauseAfterMs: clamp(pauseAfterMs, 60, 620),
      moodLabel
    };
  }

  function splitIntoSpeechChunks(book) {
    if (!book || !Array.isArray(book.paragraphs)) return [];

    const chunks = [];
    const titleSeg = {
      paraIndex: -1,
      text: String(book.title || '').trim(),
      kind: 'title',
      isQuote: false,
      isParaEnd: true,
      speakerContext: ''
    };
    chunks.push(Object.assign(titleSeg, analyzeContextSegment(titleSeg, book)));

    book.paragraphs.forEach((para, paraIndex) => {
      const rawLines = String(para || '')
        .split(/\r?\n/)
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter(Boolean);

      if (rawLines.length === 0) return;

      const paraSegments = [];
      let prevSentenceText = '';

      rawLines.forEach((line, lineIdx) => {
        const quoteParts = splitQuotesAndProse(line);
        quoteParts.forEach((part) => {
          if (part.explicitQuote) {
            const subTexts = sliceLongText(part.text, MAX_CHUNK_LEN);
            subTexts.forEach((sub) => {
              paraSegments.push({
                paraIndex,
                text: sub,
                kind: 'dialogue',
                isQuote: true,
                explicitQuote: true,
                isParaEnd: false,
                speakerContext: prevSentenceText
              });
            });
            prevSentenceText = part.text;
          } else {
            const sentences = part.text
              .split(/(?<=[.!?。…])\s+/)
              .map((s) => s.trim())
              .filter(Boolean);

            sentences.forEach((sent) => {
              const followsCue = SPEECH_CUE_RE.test(prevSentenceText) && !SPEECH_CUE_RE.test(sent);
              const startsIndirectQuote = /^라고\s/.test(sent);
              const isInlineDialogue = followsCue && !startsIndirectQuote;
              const subTexts = sliceLongText(sent, MAX_CHUNK_LEN);

              subTexts.forEach((sub) => {
                paraSegments.push({
                  paraIndex,
                  text: sub,
                  kind: isInlineDialogue ? 'dialogue' : 'narration',
                  isQuote: isInlineDialogue,
                  explicitQuote: false,
                  isParaEnd: false,
                  speakerContext: isInlineDialogue ? prevSentenceText : ''
                });
              });
              prevSentenceText = sent;
            });
          }
        });

        if (rawLines.length > 1 && lineIdx < rawLines.length - 1 && paraSegments.length > 0) {
          // 시·운문의 연/행 구분 쉼
          paraSegments[paraSegments.length - 1].isLineBreak = true;
        }
      });

      if (paraSegments.length > 0) {
        paraSegments[paraSegments.length - 1].isParaEnd = true;
        paraSegments.forEach((seg) => {
          const meta = analyzeContextSegment(seg, book);
          if (seg.isLineBreak && !seg.isParaEnd) {
            meta.pauseAfterMs = Math.max(meta.pauseAfterMs, 290);
          }
          chunks.push(Object.assign(seg, meta));
        });
      }
    });

    return chunks;
  }

  function createReader(callbacks) {
    const cb = callbacks || {};
    const onUpdate = cb.onUpdate || function () {};

    const savedPreset = readStorage(STORAGE_KEYS.preset, 'storyteller');
    const initialPreset = getPresetById(savedPreset).id;
    const savedSysVoice = readStorage(STORAGE_KEYS.sysVoice, 'auto');
    const savedExpressive = readStorage(STORAGE_KEYS.expressive, 'true') !== 'false';

    const state = {
      loading: false,
      loaded: false,
      error: '',
      categories: [],
      books: [],
      ttsSupported: typeof window !== 'undefined' && Boolean(window.speechSynthesis) && typeof window.SpeechSynthesisUtterance !== 'undefined',
      ttsBookId: null,
      ttsStatus: 'idle', // 'idle' | 'playing' | 'paused'
      ttsRate: 1.0,
      ttsVoicePreset: initialPreset,
      ttsSystemVoice: savedSysVoice || 'auto',
      ttsExpressive: savedExpressive,
      ttsMoodLabel: '',
      availableVoices: [],
      ttsChunks: [],
      ttsChunkIndex: 0,
      ttsParaIndex: -1
    };

    let ttsToken = 0;
    let pauseTimer = null;
    let rawKoreanVoices = [];

    function scoreKoreanVoice(v) {
      const name = String((v && v.name) || '');
      const lang = String((v && v.lang) || '');
      let score = 0;
      if (/^ko[-_]?KR$/i.test(lang)) score += 30;
      else if (/^ko/i.test(lang)) score += 20;
      if (/natural|online|neural|wavenet|chirp/i.test(name)) score += 40;
      if (/google/i.test(name)) score += 20;
      if (/sunhi|injoon|yuna|sora|heami/i.test(name)) score += 10;
      return score;
    }

    function resolveKoreanVoices() {
      if (!state.ttsSupported) return [];
      try {
        const all = window.speechSynthesis.getVoices() || [];
        const seen = new Set();
        rawKoreanVoices = all
          .filter((v) => v && (/^ko/i.test(v.lang) || /korean|한국/i.test(v.name || '')))
          .filter((v) => {
            const key = v.voiceURI || v.name;
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .sort((a, b) => scoreKoreanVoice(b) - scoreKoreanVoice(a));

        state.availableVoices = rawKoreanVoices.map((v) => ({
          id: v.voiceURI || v.name,
          name: String(v.name || v.voiceURI || '한국어 음성').replace(/Microsoft\s+|Google\s+/i, '').trim(),
          lang: v.lang || 'ko-KR'
        }));

        if (
          state.ttsSystemVoice !== 'auto' &&
          !state.availableVoices.some((v) => v.id === state.ttsSystemVoice)
        ) {
          state.ttsSystemVoice = 'auto';
        }
      } catch (_) {
        rawKoreanVoices = [];
        state.availableVoices = [];
      }
      return rawKoreanVoices;
    }

    function pickActiveVoice() {
      if (rawKoreanVoices.length === 0) resolveKoreanVoices();
      if (rawKoreanVoices.length === 0) return null;
      if (state.ttsSystemVoice && state.ttsSystemVoice !== 'auto') {
        const exact = rawKoreanVoices.find((v) => (v.voiceURI || v.name) === state.ttsSystemVoice);
        if (exact) return exact;
      }
      return rawKoreanVoices[0];
    }

    resolveKoreanVoices();
    if (state.ttsSupported && typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        resolveKoreanVoices();
        onUpdate(getSnapshot());
      });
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

    function clearPauseTimer() {
      if (pauseTimer !== null) {
        clearTimeout(pauseTimer);
        pauseTimer = null;
      }
    }

    function cancelSpeechOnly() {
      ttsToken += 1;
      clearPauseTimer();
      if (state.ttsSupported) {
        try { window.speechSynthesis.cancel(); } catch (_) { /* ignore */ }
      }
    }

    function computeUtteranceConfig(chunk) {
      const preset = getPresetById(state.ttsVoicePreset);
      if (state.ttsExpressive) {
        const scale = preset.emotionScale || 1.0;
        const pitch = clamp(preset.basePitch + (chunk.pitchDelta || 0) * scale, 0.55, 1.85);
        const rate = clamp(state.ttsRate * preset.rateMul + (chunk.rateDelta || 0) * scale, 0.55, 1.9);
        const basePause = Number(chunk.pauseAfterMs) || 140;
        const pauseMs = Math.round((basePause * (preset.pauseMul || 1.0)) / Math.max(0.8, state.ttsRate * 0.92));
        return {
          pitch: Number(pitch.toFixed(2)),
          rate: Number(rate.toFixed(2)),
          pauseMs: clamp(pauseMs, 50, 750),
          moodLabel: chunk.moodLabel || '감정 낭독'
        };
      }
      return {
        pitch: Number(clamp(preset.basePitch, 0.55, 1.85).toFixed(2)),
        rate: Number(clamp(state.ttsRate * preset.rateMul, 0.55, 1.9).toFixed(2)),
        pauseMs: chunk.isParaEnd ? 180 : 0,
        moodLabel: '일정 톤'
      };
    }

    function speakCurrentChunk(token) {
      if (token !== ttsToken || state.ttsStatus !== 'playing') return;
      if (!state.ttsSupported || state.ttsChunkIndex >= state.ttsChunks.length) {
        state.ttsStatus = 'idle';
        state.ttsChunkIndex = 0;
        state.ttsParaIndex = -1;
        state.ttsMoodLabel = '';
        onUpdate(getSnapshot());
        return;
      }

      const chunk = state.ttsChunks[state.ttsChunkIndex];
      const cfg = computeUtteranceConfig(chunk);
      state.ttsParaIndex = chunk.paraIndex;
      state.ttsMoodLabel = cfg.moodLabel;
      onUpdate(getSnapshot());

      try {
        const utter = new window.SpeechSynthesisUtterance(chunk.text);
        utter.lang = 'ko-KR';
        utter.rate = cfg.rate;
        utter.pitch = cfg.pitch;
        const voice = pickActiveVoice();
        if (voice) utter.voice = voice;

        utter.onend = () => {
          if (token !== ttsToken || state.ttsStatus !== 'playing') return;
          state.ttsChunkIndex += 1;
          if (state.ttsChunkIndex >= state.ttsChunks.length) {
            state.ttsStatus = 'idle';
            state.ttsChunkIndex = 0;
            state.ttsParaIndex = -1;
            state.ttsMoodLabel = '';
            onUpdate(getSnapshot());
            return;
          }
          if (cfg.pauseMs > 0) {
            clearPauseTimer();
            onUpdate(getSnapshot());
            pauseTimer = setTimeout(() => {
              pauseTimer = null;
              if (token !== ttsToken || state.ttsStatus !== 'playing') return;
              speakCurrentChunk(token);
            }, cfg.pauseMs);
          } else {
            speakCurrentChunk(token);
          }
        };
        utter.onerror = () => {
          if (token !== ttsToken || state.ttsStatus !== 'playing') return;
          state.ttsStatus = 'idle';
          state.ttsMoodLabel = '';
          onUpdate(getSnapshot());
        };
        window.speechSynthesis.speak(utter);
      } catch (_) {
        state.ttsStatus = 'idle';
        state.ttsMoodLabel = '';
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
      state.ttsMoodLabel = chunks[startIdx].moodLabel || '';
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
      const hadActivity = state.ttsStatus !== 'idle' || state.ttsParaIndex !== -1 || state.ttsMoodLabel !== '';
      cancelSpeechOnly();
      state.ttsStatus = 'idle';
      state.ttsBookId = null;
      state.ttsChunks = [];
      state.ttsChunkIndex = 0;
      state.ttsParaIndex = -1;
      state.ttsMoodLabel = '';
      if (hadActivity) {
        onUpdate(getSnapshot());
      }
    }

    function restartActiveChunkIfPlaying() {
      if (state.ttsStatus === 'playing') {
        cancelSpeechOnly();
        const myToken = ttsToken;
        speakCurrentChunk(myToken);
      } else {
        onUpdate(getSnapshot());
      }
    }

    function setTtsRate(rate) {
      const num = Number(rate);
      if (!Number.isFinite(num) || num < 0.5 || num > 2.0) return;
      state.ttsRate = Number(num.toFixed(1));
      restartActiveChunkIfPlaying();
    }

    function setVoicePreset(presetId) {
      const matched = VOICE_PRESETS.find((p) => p.id === presetId);
      if (!matched) return;
      state.ttsVoicePreset = matched.id;
      writeStorage(STORAGE_KEYS.preset, matched.id);
      restartActiveChunkIfPlaying();
    }

    function setSystemVoice(voiceId) {
      const val = String(voiceId || 'auto');
      state.ttsSystemVoice = val;
      writeStorage(STORAGE_KEYS.sysVoice, val);
      restartActiveChunkIfPlaying();
    }

    function setExpressiveMode(enabled) {
      state.ttsExpressive = Boolean(enabled);
      writeStorage(STORAGE_KEYS.expressive, state.ttsExpressive ? 'true' : 'false');
      restartActiveChunkIfPlaying();
    }

    function getSnapshot() {
      const activePreset = getPresetById(state.ttsVoicePreset);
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
        ttsVoicePreset: activePreset.id,
        ttsVoicePresetObj: activePreset,
        ttsSystemVoice: state.ttsSystemVoice,
        ttsExpressive: state.ttsExpressive,
        ttsMoodLabel: state.ttsMoodLabel,
        availableVoices: state.availableVoices,
        voicePresets: VOICE_PRESETS,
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
      setVoicePreset,
      setSystemVoice,
      setExpressiveMode,
      getSnapshot
    };
  }

  return {
    VOICE_PRESETS,
    createReader,
    splitIntoSpeechChunks,
    analyzeContextSegment
  };
})();
