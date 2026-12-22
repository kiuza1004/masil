'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MasilMusicStats = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
  const ADMIN_ID = 'kss_admin';

  function sanitizeId(raw) {
    return String(raw || '').trim().toLowerCase();
  }

  function toKstParts(ts) {
    const safeTs = Number.isFinite(Number(ts)) ? Number(ts) : Date.now();
    const d = new Date(safeTs + KST_OFFSET_MS);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      dayOfWeek: d.getUTCDay(), // 0=Sun, 1=Mon, ..., 6=Sat
      dateKey: d.toISOString().slice(0, 10)
    };
  }

  function getKstDateKey(ts) {
    return toKstParts(ts).dateKey;
  }

  function shiftDateKey(dateKey, deltaDays) {
    const parts = String(dateKey || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
      return getKstDateKey();
    }
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + (Number(deltaDays) || 0)));
    return dt.toISOString().slice(0, 10);
  }

  function getPeriodRanges(ts) {
    const kst = toKstParts(ts);
    const todayKey = kst.dateKey;
    const yesterdayKey = shiftDateKey(todayKey, -1);

    // 월요일(0) ~ 일요일(6) 기준
    const offsetFromMonday = (kst.dayOfWeek + 6) % 7;
    const thisWeekStartKey = shiftDateKey(todayKey, -offsetFromMonday);
    const prevWeekStartKey = shiftDateKey(thisWeekStartKey, -7);
    const prevWeekEndKey = shiftDateKey(thisWeekStartKey, -1);

    // 1일 ~ 말일 기준
    const mm = String(kst.month).padStart(2, '0');
    const thisMonthStartKey = `${kst.year}-${mm}-01`;
    const prevMonthLastDate = new Date(Date.UTC(kst.year, kst.month - 1, 0));
    const prevMonthEndKey = prevMonthLastDate.toISOString().slice(0, 10);
    const prevMonthStartKey = `${prevMonthEndKey.slice(0, 8)}01`;

    return {
      todayKey,
      kst,
      announcedDaily: {
        kind: 'daily',
        startKey: yesterdayKey,
        endKey: yesterdayKey,
        announcedDateKey: todayKey,
        title: `전일 일간 TOP 10 (${yesterdayKey})`,
        scheduleLabel: '매일 00:00 KST · 전일 기준 발표'
      },
      announcedWeekly: {
        kind: 'weekly',
        startKey: prevWeekStartKey,
        endKey: prevWeekEndKey,
        announcedDateKey: thisWeekStartKey,
        title: `전주 주간 TOP 10 (${prevWeekStartKey} ~ ${prevWeekEndKey})`,
        scheduleLabel: '매주 월요일 00:00 KST · 월~일 기준 발표'
      },
      announcedMonthly: {
        kind: 'monthly',
        startKey: prevMonthStartKey,
        endKey: prevMonthEndKey,
        announcedDateKey: thisMonthStartKey,
        title: `전월 월간 TOP 10 (${prevMonthStartKey.slice(0, 7)})`,
        scheduleLabel: '매월 1일 00:00 KST · 1일~말일 기준 발표'
      },
      liveDaily: {
        kind: 'live_daily',
        startKey: todayKey,
        endKey: todayKey,
        title: `오늘 실시간 (${todayKey})`
      },
      liveWeekly: {
        kind: 'live_weekly',
        startKey: thisWeekStartKey,
        endKey: todayKey,
        title: `이번 주 실시간 (${thisWeekStartKey} ~ ${todayKey})`
      },
      liveMonthly: {
        kind: 'live_monthly',
        startKey: thisMonthStartKey,
        endKey: todayKey,
        title: `이번 달 실시간 (${thisMonthStartKey} ~ ${todayKey})`
      }
    };
  }

  function createEmptyLedger() {
    return {
      hearts: {},
      deletedSongs: {}
    };
  }

  function cloneLedger(raw) {
    const out = createEmptyLedger();
    if (!raw || typeof raw !== 'object') return out;
    if (raw.hearts && typeof raw.hearts === 'object') {
      for (const [dateKey, dayMap] of Object.entries(raw.hearts)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !dayMap || typeof dayMap !== 'object') continue;
        const cleanDay = {};
        for (const [uid, vote] of Object.entries(dayMap)) {
          const cleanUid = sanitizeId(uid);
          if (!cleanUid || !vote || (!vote.songId && !vote.cancelled)) continue;
          const givenAt = Number(vote.givenAt) || 0;
          const updatedAt = Number(vote.updatedAt) || givenAt;
          const cancelled = Boolean(vote.cancelled || !vote.songId);
          cleanDay[cleanUid] = {
            songId: cancelled ? '' : String(vote.songId),
            songTitle: cancelled ? '' : String(vote.songTitle || '').slice(0, 80),
            userName: String(vote.userName || cleanUid).slice(0, 24),
            givenAt: cancelled ? 0 : givenAt,
            updatedAt,
            cancelled
          };
        }
        if (Object.keys(cleanDay).length > 0) {
          out.hearts[dateKey] = cleanDay;
        }
      }
    }
    if (raw.deletedSongs && typeof raw.deletedSongs === 'object') {
      for (const [songId, del] of Object.entries(raw.deletedSongs)) {
        if (!songId || !del || typeof del !== 'object') continue;
        const by = sanitizeId(del.deletedBy);
        if (by && by !== ADMIN_ID) continue;
        out.deletedSongs[String(songId)] = {
          songId: String(del.songId || songId),
          file: String(del.file || ''),
          title: String(del.title || '').slice(0, 80),
          deletedAt: Number(del.deletedAt) || Date.now(),
          deletedBy: ADMIN_ID
        };
      }
    }
    return out;
  }

  function mergeMusicLedger(target, incoming) {
    if (!target || typeof target !== 'object') return false;
    if (!target.hearts || typeof target.hearts !== 'object') target.hearts = {};
    if (!target.deletedSongs || typeof target.deletedSongs !== 'object') target.deletedSongs = {};
    if (!incoming || typeof incoming !== 'object') return false;

    let changed = false;

    if (incoming.hearts && typeof incoming.hearts === 'object') {
      for (const [dateKey, dayMap] of Object.entries(incoming.hearts)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !dayMap || typeof dayMap !== 'object') continue;
        if (!target.hearts[dateKey]) target.hearts[dateKey] = {};
        const localDay = target.hearts[dateKey];
        for (const [uid, rawVote] of Object.entries(dayMap)) {
          const cleanUid = sanitizeId(uid);
          if (!cleanUid || !rawVote || (!rawVote.songId && !rawVote.cancelled)) continue;
          const givenAt = Number(rawVote.givenAt) || 0;
          const updatedAt = Number(rawVote.updatedAt) || givenAt;
          const cancelled = Boolean(rawVote.cancelled || !rawVote.songId);
          const nextVote = {
            songId: cancelled ? '' : String(rawVote.songId),
            songTitle: cancelled ? '' : String(rawVote.songTitle || '').slice(0, 80),
            userName: String(rawVote.userName || cleanUid).slice(0, 24),
            givenAt: cancelled ? 0 : givenAt,
            updatedAt,
            cancelled
          };
          const existing = localDay[cleanUid];
          if (!existing) {
            localDay[cleanUid] = nextVote;
            changed = true;
          } else {
            const prevUpdated = Number(existing.updatedAt) || Number(existing.givenAt) || 0;
            if (nextVote.updatedAt > prevUpdated) {
              localDay[cleanUid] = nextVote;
              changed = true;
            }
          }
        }
      }
    }

    if (incoming.deletedSongs && typeof incoming.deletedSongs === 'object') {
      for (const [songId, rawDel] of Object.entries(incoming.deletedSongs)) {
        if (!songId || !rawDel || typeof rawDel !== 'object') continue;
        if (sanitizeId(rawDel.deletedBy) !== ADMIN_ID) continue;
        const key = String(songId);
        if (!target.deletedSongs[key]) {
          target.deletedSongs[key] = {
            songId: String(rawDel.songId || key),
            file: String(rawDel.file || ''),
            title: String(rawDel.title || '').slice(0, 80),
            deletedAt: Number(rawDel.deletedAt) || Date.now(),
            deletedBy: ADMIN_ID
          };
          changed = true;
        }
      }
    }

    return changed;
  }

  function buildCatalogLookup(catalog) {
    const map = new Map();
    if (Array.isArray(catalog)) {
      catalog.forEach((s) => {
        if (s && s.id) map.set(String(s.id), s);
      });
    }
    return map;
  }

  function aggregateHeartsInRange(ledger, startKey, endKey, catalog) {
    const deleted = (ledger && ledger.deletedSongs) || {};
    const heartsByDay = (ledger && ledger.hearts) || {};
    const catalogMap = catalog instanceof Map ? catalog : buildCatalogLookup(catalog);
    const hasCatalog = catalogMap.size > 0;
    const agg = new Map();

    for (const [dateKey, dayMap] of Object.entries(heartsByDay)) {
      if (startKey && dateKey < startKey) continue;
      if (endKey && dateKey > endKey) continue;
      if (!dayMap) continue;
      for (const vote of Object.values(dayMap)) {
        if (!vote || vote.cancelled || !vote.songId) continue;
        const sid = String(vote.songId);
        if (deleted[sid]) continue;
        const catSong = catalogMap.get(sid);
        if (hasCatalog && !catSong) continue;

        let entry = agg.get(sid);
        if (!entry) {
          entry = {
            songId: sid,
            title: (catSong && catSong.title) || vote.songTitle || sid,
            file: (catSong && catSong.file) || '',
            hearts: 0,
            firstHeartAt: Number(vote.givenAt) || Number.MAX_SAFE_INTEGER
          };
          agg.set(sid, entry);
        }
        entry.hearts += 1;
        const gt = Number(vote.givenAt) || 0;
        if (gt > 0 && gt < entry.firstHeartAt) {
          entry.firstHeartAt = gt;
        }
      }
    }

    // 하트를 못 받은(0개) 곡 제외 후 최대 10위까지 반환
    return Array.from(agg.values())
      .filter((item) => item.hearts > 0)
      .sort((a, b) => {
        if (b.hearts !== a.hearts) return b.hearts - a.hearts;
        if (a.firstHeartAt !== b.firstHeartAt) return a.firstHeartAt - b.firstHeartAt;
        return String(a.title).localeCompare(String(b.title), 'ko');
      })
      .slice(0, 10)
      .map((item, idx) => ({
        rank: idx + 1,
        songId: item.songId,
        title: item.title,
        file: item.file,
        hearts: item.hearts
      }));
  }

  function computeChartTop10(ledger, startKey, endKey, catalog) {
    return aggregateHeartsInRange(ledger, startKey, endKey, catalog);
  }

  function computeTitleRankMap(ledger, catalog) {
    const top10 = aggregateHeartsInRange(ledger, null, null, catalog);
    const rankMap = {};
    top10.forEach((item) => {
      rankMap[item.songId] = item.rank;
    });
    return rankMap;
  }

  function computePopularityMap(ledger, catalog) {
    const deleted = (ledger && ledger.deletedSongs) || {};
    const heartsByDay = (ledger && ledger.hearts) || {};
    const map = {};

    if (Array.isArray(catalog)) {
      catalog.forEach((s) => {
        if (s && s.id && !deleted[s.id]) {
          map[String(s.id)] = { songId: String(s.id), title: s.title, hearts: 0 };
        }
      });
    }

    for (const dayMap of Object.values(heartsByDay)) {
      if (!dayMap || typeof dayMap !== 'object') continue;
      for (const vote of Object.values(dayMap)) {
        if (!vote || vote.cancelled || !vote.songId) continue;
        const sid = String(vote.songId);
        if (deleted[sid]) continue;
        if (!map[sid]) {
          map[sid] = { songId: sid, title: vote.songTitle || sid, hearts: 0 };
        }
        map[sid].hearts += 1;
      }
    }

    return map;
  }

  function getUserTodayHeart(ledger, userId, ts) {
    const cleanUid = sanitizeId(userId);
    if (!cleanUid || !ledger || !ledger.hearts) return null;
    const todayKey = getKstDateKey(ts);
    const dayMap = ledger.hearts[todayKey];
    const vote = dayMap && dayMap[cleanUid];
    if (!vote || vote.cancelled || !vote.songId) return null;
    return {
      dateKey: todayKey,
      ...vote
    };
  }

  function buildStatsSnapshot(ledger, catalog, ts) {
    const safeLedger = ledger || createEmptyLedger();
    const ranges = getPeriodRanges(ts);
    const catalogMap = buildCatalogLookup(catalog);

    return {
      todayKey: ranges.todayKey,
      kst: ranges.kst,
      announced: {
        daily: {
          ...ranges.announcedDaily,
          items: computeChartTop10(safeLedger, ranges.announcedDaily.startKey, ranges.announcedDaily.endKey, catalogMap)
        },
        weekly: {
          ...ranges.announcedWeekly,
          items: computeChartTop10(safeLedger, ranges.announcedWeekly.startKey, ranges.announcedWeekly.endKey, catalogMap)
        },
        monthly: {
          ...ranges.announcedMonthly,
          items: computeChartTop10(safeLedger, ranges.announcedMonthly.startKey, ranges.announcedMonthly.endKey, catalogMap)
        }
      },
      live: {
        daily: {
          ...ranges.liveDaily,
          items: computeChartTop10(safeLedger, ranges.liveDaily.startKey, ranges.liveDaily.endKey, catalogMap)
        },
        weekly: {
          ...ranges.liveWeekly,
          items: computeChartTop10(safeLedger, ranges.liveWeekly.startKey, ranges.liveWeekly.endKey, catalogMap)
        },
        monthly: {
          ...ranges.liveMonthly,
          items: computeChartTop10(safeLedger, ranges.liveMonthly.startKey, ranges.liveMonthly.endKey, catalogMap)
        }
      },
      popularityBySongId: computePopularityMap(safeLedger, catalog),
      rankBySongId: computeTitleRankMap(safeLedger, catalogMap)
    };
  }

  return {
    ADMIN_ID,
    sanitizeId,
    toKstParts,
    getKstDateKey,
    shiftDateKey,
    getPeriodRanges,
    createEmptyLedger,
    cloneLedger,
    mergeMusicLedger,
    computeChartTop10,
    computeTitleRankMap,
    computePopularityMap,
    getUserTodayHeart,
    buildStatsSnapshot
  };
});
