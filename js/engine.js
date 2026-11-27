/**
 * engine.js — 認知科學記憶排程、真人語音、隨機閃卡、單字反記憶與每日通知引擎 (v7.0)
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'kana-keiko-v3';
  const SESSION_KEY = 'kana-keiko-continuity';
  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  const INTERVALS = [0, 10 * MIN, 12 * HOUR, 1 * DAY, 3 * DAY, 7 * DAY, 21 * DAY];
  const MAX_LEVEL = 6;

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function yesterdayStr() {
    const d = new Date(Date.now() - DAY);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function defaultState() {
    return {
      version: 7,
      cards: {},
      doneLessons: [],
      streak: 0,
      lastStudyDate: '',
      todayDate: todayStr(),
      todayCount: 0,
      dailyGoal: 15,
      lastSavedAt: 0,
      lastNotifiedDate: '',
      settings: {
        autoSpeak: true,
        soundFx: true,
        autoAdvanceQuiz: true,
        speechSpeed: 'normal', // 'normal' | 'slow'
        fontStyle: 'gothic',   // 'gothic' | 'mincho'
        theme: 'light',        // 'light' | 'dark'
        hideChartRomaji: false,
        pictoOverlay: true,
        homeMode: 'plan7',     // 'plan7' | 'lessons'
        reminderEnabled: false,
        reminderTime: '21:00'
      }
    };
  }

  let storageAvailable = true;
  let state = defaultState();
  let saveListeners = [];
  let speechStageListeners = [];
  let reminderListeners = [];
  let reminderIntervalId = null;
  let reminderExactTimeoutId = null;

  function checkStorage() {
    try {
      const k = '__kana_probe__';
      localStorage.setItem(k, '1');
      const ok = localStorage.getItem(k) === '1';
      localStorage.removeItem(k);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function migrateLegacyProgress(target) {
    try {
      ['kana-keiko', 'kana-keiko-v2', 'kana-keiko-v1'].forEach(key => {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        const src = (parsed && parsed.profiles && parsed.active && parsed.profiles[parsed.active])
          ? parsed.profiles[parsed.active].data
          : (parsed && parsed.cards ? parsed : null);
        if (src && src.cards) {
          Object.entries(src.cards).forEach(([id, c]) => {
            if (!target.cards[id] && window.KanaDB.BY_ID[id]) {
              target.cards[id] = {
                level: Math.min(MAX_LEVEL, Math.max(1, c.l || 1)),
                due: c.d || Date.now(),
                seen: c.n || 1,
                ok: Math.max(0, (c.n || 1) - (c.w || 0)),
                fail: c.w || 0,
                last: Date.now()
              };
            }
          });
          if (Array.isArray(src.done)) {
            src.done.forEach(lid => {
              if (!target.doneLessons.includes(lid)) target.doneLessons.push(lid);
            });
          }
          if ((src.streak || 0) > target.streak) target.streak = src.streak;
        }
      });
    } catch (_) {}
  }

  function load() {
    storageAvailable = checkStorage();
    if (!storageAvailable) {
      state = defaultState();
      return;
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = Object.assign(defaultState(), parsed);
        state.settings = Object.assign(defaultState().settings, parsed.settings || {});
      } else {
        state = defaultState();
        migrateLegacyProgress(state);
        save(true);
      }
    } catch (_) {
      state = defaultState();
    }

    const t = todayStr();
    if (state.todayDate !== t) {
      state.todayDate = t;
      state.todayCount = 0;
      if (state.lastStudyDate && state.lastStudyDate !== t && state.lastStudyDate !== yesterdayStr()) {
        state.streak = 0;
      }
      save(true);
    }

    syncAppBadge();
    startReminderScheduler();
  }

  function save(silent) {
    if (!storageAvailable) return;
    try {
      state.lastSavedAt = Date.now();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      syncAppBadge();
      if (!silent) {
        saveListeners.forEach(fn => { try { fn(state.lastSavedAt); } catch (_) {} });
      }
    } catch (_) {}
  }

  function onSave(fn) { saveListeners.push(fn); }
  function onSpeechStage(fn) { speechStageListeners.push(fn); }
  function onReminderDue(fn) { reminderListeners.push(fn); }

  function emitSpeechStage(stage, item) {
    speechStageListeners.forEach(fn => { try { fn(stage, item || null); } catch (_) {} });
  }

  // ==================== 桌面圖示紅點徽章 ====================
  function syncAppBadge() {
    if (typeof navigator === 'undefined' || !('setAppBadge' in navigator)) return;
    try {
      const now = Date.now();
      let due = 0;
      Object.entries(state.cards).forEach(([id, c]) => {
        if (window.KanaDB && window.KanaDB.BY_ID[id] && c.due <= now) due++;
      });
      const goalRemaining = Math.max(0, (state.dailyGoal || 15) - (state.todayCount || 0));
      if (state.settings.reminderEnabled && (due > 0 || goalRemaining > 0)) {
        navigator.setAppBadge(due > 0 ? due : 1).catch(() => {});
      } else {
        navigator.clearAppBadge().catch(() => {});
      }
    } catch (_) {}
  }

  // ==================== 每日練習通知系統 ====================
  function getNotificationSupport() {
    const hasWeb = typeof window !== 'undefined' && 'Notification' in window;
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || (typeof navigator !== 'undefined' && navigator.standalone === true);
    return {
      webNotification: hasWeb,
      permission: hasWeb ? Notification.permission : 'unsupported',
      isIOS,
      isStandalone
    };
  }

  function buildReminderPayload(isTest) {
    const stats = getOverviewStats();
    const nextDay = getActiveSevenDayItem();
    if (isTest) {
      return {
        title: '五十音 · 每日練習提醒已開啟',
        body: `每天 ${state.settings.reminderTime} 將提醒你推進「${nextDay.badge}：${nextDay.title}」`,
        tag: 'kana-reminder-test'
      };
    }
    if (stats.dueCount > 0) {
      return {
        title: '五十音 · 3 分鐘黃金複習時間',
        body: `有 ${stats.dueCount} 個假名到達最佳記憶點，用圖像諧音閃卡 2 分鐘鞏固！`,
        tag: 'kana-daily-' + todayStr()
      };
    }
    return {
      title: `五十音 · ${nextDay.badge}`,
      body: `今天花 3 分鐘完成「${nextDay.title}」，邊寫邊唸記憶最牢！`,
      tag: 'kana-daily-' + todayStr()
    };
  }

  async function sendPracticeNotification(opts = {}) {
    const isTest = !!opts.isTest;
    const payload = buildReminderPayload(isTest);
    let shownNative = false;

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && typeof reg.showNotification === 'function') {
            await reg.showNotification(payload.title, {
              body: payload.body,
              icon: 'icons/icon-192.png',
              badge: 'icons/favicon-64.png',
              tag: payload.tag,
              renotify: true,
              vibrate: [120, 60, 120],
              data: { url: './?action=daily' }
            });
            shownNative = true;
          }
        }
        if (!shownNative) {
          const n = new Notification(payload.title, {
            body: payload.body,
            icon: 'icons/icon-192.png',
            tag: payload.tag
          });
          n.onclick = () => {
            try { window.focus(); } catch (_) {}
            n.close();
            reminderListeners.forEach(fn => { try { fn({ ...payload, clicked: true }); } catch (_) {} });
          };
          shownNative = true;
        }
      } catch (_) {}
    }

    if (!isTest) {
      reminderListeners.forEach(fn => { try { fn({ ...payload, shownNative }); } catch (_) {} });
    }
    return { shownNative, ...payload };
  }

  function parseTimeHM(timeStr) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || '21:00').trim());
    if (!m) return { h: 21, min: 0 };
    return {
      h: Math.min(23, Math.max(0, parseInt(m[1], 10))),
      min: Math.min(59, Math.max(0, parseInt(m[2], 10)))
    };
  }

  function scheduleNextExactTick() {
    if (reminderExactTimeoutId) {
      clearTimeout(reminderExactTimeoutId);
      reminderExactTimeoutId = null;
    }
    if (!state.settings.reminderEnabled || typeof window === 'undefined') return;
    const { h, min } = parseTimeHM(state.settings.reminderTime);
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, min, 2, 0);
    if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
    const waitMs = Math.min(24 * HOUR, Math.max(1000, target.getTime() - now.getTime()));
    reminderExactTimeoutId = setTimeout(() => {
      checkDailyReminderTick();
      scheduleNextExactTick();
    }, waitMs);
  }

  function checkDailyReminderTick() {
    if (!state.settings.reminderEnabled) return;
    const t = todayStr();
    if (state.todayDate !== t) {
      state.todayDate = t;
      state.todayCount = 0;
    }
    if (state.lastNotifiedDate === t) return;
    if (state.todayCount >= state.dailyGoal) return;

    const { h, min } = parseTimeHM(state.settings.reminderTime);
    const now = new Date();
    if (now.getHours() * 60 + now.getMinutes() >= h * 60 + min) {
      state.lastNotifiedDate = t;
      save(true);
      sendPracticeNotification({ isTest: false });
    }
  }

  function startReminderScheduler() {
    if (typeof window === 'undefined') return;
    if (reminderIntervalId) clearInterval(reminderIntervalId);
    scheduleNextExactTick();
    if (state.settings.reminderEnabled) {
      setTimeout(checkDailyReminderTick, 1200);
      reminderIntervalId = setInterval(checkDailyReminderTick, 30 * 1000);
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkDailyReminderTick();
        syncAppBadge();
      }
    });
  }

  async function requestAndEnableReminder(timeStr) {
    if (timeStr) state.settings.reminderTime = timeStr;
    state.settings.reminderEnabled = true;
    let permission = 'unsupported';
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        permission = Notification.permission;
        if (permission === 'default') permission = await Notification.requestPermission();
      } catch (_) {}
    }
    const { h, min } = parseTimeHM(state.settings.reminderTime);
    const now = new Date();
    if (now.getHours() * 60 + now.getMinutes() < h * 60 + min && state.lastNotifiedDate === todayStr()) {
      state.lastNotifiedDate = '';
    }
    save(false);
    startReminderScheduler();
    return { permission, time: state.settings.reminderTime };
  }

  function disableReminder() {
    state.settings.reminderEnabled = false;
    if (reminderIntervalId) { clearInterval(reminderIntervalId); reminderIntervalId = null; }
    if (reminderExactTimeoutId) { clearTimeout(reminderExactTimeoutId); reminderExactTimeoutId = null; }
    save(false);
  }

  function buildICSContent(timeStr, appUrl) {
    const { h, min } = parseTimeHM(timeStr);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, min, 0);
    if (start.getTime() <= now.getTime()) start.setDate(start.getDate() + 1);
    const pad2 = n => String(n).padStart(2, '0');
    const fmtLocal = d => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;
    const fmtUTC = d => `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
    const end = new Date(start.getTime() + 5 * MIN);
    const cleanUrl = appUrl || 'https://ellencheng503.github.io/kana-keiko/?action=daily';

    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//KanaKeiko//Daily Practice Reminder//ZH',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:kana-keiko-daily-${h}${pad2(min)}@ellencheng503.github.io`,
      `DTSTAMP:${fmtUTC(now)}`,
      `DTSTART:${fmtLocal(start)}`,
      `DTEND:${fmtLocal(end)}`,
      'RRULE:FREQ=DAILY',
      'SUMMARY:🇯🇵 五十音 · 每日 3 分鐘圖像諧音練習',
      `DESCRIPTION:點開連結立即開始今日 3 分鐘五十音圖像記憶與單字反記憶練習：\\n${cleanUrl}`,
      `URL:${cleanUrl}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT0M',
      'ACTION:DISPLAY',
      'DESCRIPTION:五十音 · 今日 3 分鐘練習時間到囉！',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');
  }

  function downloadCalendarReminderICS(timeStr, appUrl) {
    const ics = buildICSContent(timeStr || state.settings.reminderTime, appUrl);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kana-daily-reminder.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function getGoogleCalendarReminderUrl(timeStr, appUrl) {
    const { h, min } = parseTimeHM(timeStr || state.settings.reminderTime);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, min, 0);
    if (start.getTime() <= now.getTime()) start.setDate(start.getDate() + 1);
    const end = new Date(start.getTime() + 5 * MIN);
    const pad2 = n => String(n).padStart(2, '0');
    const fmtUTC = d => `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}00Z`;
    const cleanUrl = appUrl || 'https://ellencheng503.github.io/kana-keiko/?action=daily';
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: '🇯🇵 五十音 · 每日 3 分鐘圖像諧音練習',
      dates: `${fmtUTC(start)}/${fmtUTC(end)}`,
      details: `點開連結開始今日 3 分鐘五十音圖像記憶與單字反記憶：\n${cleanUrl}`,
      recur: 'RRULE:FREQ=DAILY'
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  }

  // ==================== Continuity 快照 ====================
  function saveContinuitySession(snapshot) {
    if (!storageAvailable) return;
    try {
      if (!snapshot) localStorage.removeItem(SESSION_KEY);
      else localStorage.setItem(SESSION_KEY, JSON.stringify({ ...snapshot, savedAt: Date.now() }));
    } catch (_) {}
  }

  function getContinuitySession() {
    if (!storageAvailable) return null;
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const snap = JSON.parse(raw);
      if (!snap || (Date.now() - (snap.savedAt || 0)) > 2 * DAY) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return snap;
    } catch (_) {
      return null;
    }
  }

  function clearContinuitySession() {
    if (!storageAvailable) return;
    try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
  }

  // ==================== SRS 排程與王可樂 7 天進度計算 ====================
  function touchStudyActivity(incrementCount = 1) {
    const t = todayStr();
    if (state.todayDate !== t) {
      state.todayDate = t;
      state.todayCount = 0;
    }
    state.todayCount += incrementCount;
    if (state.lastStudyDate !== t) {
      state.streak = (state.lastStudyDate === yesterdayStr()) ? state.streak + 1 : 1;
      state.lastStudyDate = t;
    }
  }

  function markIntroduced(itemId) {
    if (!state.cards[itemId]) {
      state.cards[itemId] = { level: 1, due: Date.now() + INTERVALS[1], seen: 0, ok: 0, fail: 0, last: Date.now() };
      touchStudyActivity(0);
      save(false);
    }
  }

  function recordAnswer(itemId, isCorrect) {
    const now = Date.now();
    let c = state.cards[itemId];
    if (!c) c = state.cards[itemId] = { level: 1, due: now, seen: 0, ok: 0, fail: 0, last: now };
    c.seen += 1;
    c.last = now;
    if (isCorrect) {
      c.ok += 1;
      c.level = Math.min(MAX_LEVEL, (c.level || 0) + 1);
      c.due = now + INTERVALS[c.level];
    } else {
      c.fail += 1;
      c.level = Math.max(1, (c.level || 1) - 2);
      c.due = now + 5 * MIN;
    }
    touchStudyActivity(1);
    save(false);
    return c;
  }

  function markLessonComplete(lessonId) {
    if (lessonId && !state.doneLessons.includes(lessonId)) {
      state.doneLessons.push(lessonId);
    }
    touchStudyActivity(0);
    save(false);
  }

  function getCard(itemId) { return state.cards[itemId] || null; }

  function getWeaknessScore(item) {
    const c = state.cards[item.id];
    if (!c) return 0;
    const errRate = c.seen > 0 ? (c.fail / c.seen) : 0;
    const overdueDays = c.due <= Date.now() ? Math.min(7, (Date.now() - c.due) / DAY + 1) : 0;
    const unmastered = MAX_LEVEL - c.level;
    return errRate * 10 + unmastered * 1.6 + overdueDays * 1.4 + (c.fail >= 2 ? 2.5 : 0);
  }

  function getSevenDayStatus() {
    return window.KanaDB.SEVEN_DAY_PLAN.map(d => {
      if (d.specialMode === 'day5-blitz') {
        const isDone = state.doneLessons.includes('day5-blitz');
        return { ...d, isDone, doneSub: isDone ? 1 : 0, totalSub: 1 };
      }
      const doneSub = d.lessonIds.filter(lid => state.doneLessons.includes(lid)).length;
      return {
        ...d,
        isDone: doneSub === d.lessonIds.length,
        doneSub,
        totalSub: d.lessonIds.length
      };
    });
  }

  function getActiveSevenDayItem() {
    const list = getSevenDayStatus();
    return list.find(d => !d.isDone) || list[0];
  }

  function getOverviewStats() {
    const allCards = Object.entries(state.cards);
    let stageNew = 0, stageShort = 0, stageMid = 0, stageLong = 0;
    let dueCount = 0, totalSeen = 0, totalOk = 0;
    const now = Date.now();

    allCards.forEach(([id, c]) => {
      if (!window.KanaDB.BY_ID[id]) return;
      if (c.level <= 1) stageNew++;
      else if (c.level <= 3) stageShort++;
      else if (c.level <= 5) stageMid++;
      else stageLong++;

      if (c.due <= now) dueCount++;
      totalSeen += c.seen || 0;
      totalOk += c.ok || 0;
    });

    const learnedItems = window.KanaDB.ITEMS.filter(it => !!state.cards[it.id]);
    const weakItems = learnedItems
      .map(it => ({ item: it, score: getWeaknessScore(it), card: state.cards[it.id] }))
      .sort((a, b) => b.score - a.score);

    const hiraBaseLearned = window.KanaDB.ITEMS.filter(it => it.script === 'h' && it.set === 'base' && state.cards[it.id]).length;
    const kataBaseLearned = window.KanaDB.ITEMS.filter(it => it.script === 'k' && it.set === 'base' && state.cards[it.id]).length;

    return {
      learnedCount: learnedItems.length,
      dueCount,
      stageNew,
      stageShort,
      stageMid,
      stageLong,
      accuracy: totalSeen > 0 ? Math.round((totalOk / totalSeen) * 100) : null,
      totalReviews: totalSeen,
      streak: state.streak,
      todayCount: state.todayCount,
      dailyGoal: state.dailyGoal,
      doneLessonsCount: state.doneLessons.filter(id => !!window.KanaDB.LESSON_BY_ID[id]).length,
      totalLessonsCount: window.KanaDB.ALL_LESSONS.length,
      hiraBaseLearned,
      hiraBaseTotal: 46,
      kataBaseLearned,
      kataBaseTotal: 46,
      weakItems,
      lastSavedAt: state.lastSavedAt
    };
  }

  function getNextRecommendedLesson() {
    for (const lesson of window.KanaDB.ALL_LESSONS) {
      if (!state.doneLessons.includes(lesson.id)) return lesson;
    }
    return window.KanaDB.ALL_LESSONS[0];
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function getSmartDistractors(target, contextChars = [], count = 3) {
    const picked = [];
    const usedRomaji = new Set([target.romaji]);
    const usedKana = new Set([target.kana]);

    const tryAdd = (cand) => {
      if (!cand || picked.length >= count) return;
      if (usedKana.has(cand.kana) || usedRomaji.has(cand.romaji)) return;
      usedKana.add(cand.kana);
      usedRomaji.add(cand.romaji);
      picked.push(cand);
    };

    shuffle(target.confusables || []).forEach(k => {
      const cand = window.KanaDB.BY_KANA[k];
      if (cand && cand.script === target.script) tryAdd(cand);
    });
    shuffle(contextChars).forEach(tryAdd);

    const learnedSame = window.KanaDB.ITEMS.filter(
      it => it.script === target.script && it.set === target.set && state.cards[it.id]
    );
    shuffle(learnedSame).forEach(tryAdd);

    const fallback = window.KanaDB.ITEMS.filter(
      it => it.script === target.script && it.set === target.set
    );
    shuffle(fallback).forEach(tryAdd);
    return picked;
  }

  function makeQuestion(item, type, contextPool) {
    const distractors = getSmartDistractors(item, contextPool, 3);
    const choices = shuffle([item, ...distractors]);
    let wordMasked = null;
    if (type === 'word-fill' && item.word && item.word[0]) {
      wordMasked = item.word[0].replace(item.kana, '＿');
    }
    return { item, type, choices, wordMasked, retried: false };
  }

  /**
   * 科學化提取測驗組卷（降低純羅馬字依賴，優先強化「聽音辨字」＋「單字填空反記憶」＋「平片假名對應」）
   */
  function buildQuizDeck(targetItems, mode = 'lesson') {
    const questions = [];
    const pool = targetItems.slice();

    if (mode === 'lesson') {
      // 第一輪：聽真人發音直接選假名（建立聲音→字形反射，不經羅馬字翻譯！）
      const round1 = shuffle(pool).map((item) => makeQuestion(item, 'audio-to-kana', pool));
      // 第二輪：真實單字缺字反記憶（無單字時搭配平片對應或發音辨識）
      const round2 = shuffle(pool).map((item, idx) => {
        const hasWord = item.word && item.word[0] && item.word[0].includes(item.kana) && item.word[0].length > 1;
        if (hasWord) return makeQuestion(item, 'word-fill', pool);
        return makeQuestion(item, idx % 2 === 0 ? 'kana-to-romaji' : 'pair-match', pool);
      });
      questions.push(...round1, ...round2);
      if (questions.length > 2 && questions[round1.length - 1].item.id === questions[round1.length].item.id) {
        const last = questions.pop();
        questions.splice(round1.length, 0, last);
      }
    } else if (mode === 'confusable') {
      shuffle(pool).slice(0, 14).forEach((item, idx) => {
        questions.push(makeQuestion(item, idx % 2 === 0 ? 'audio-to-kana' : 'kana-to-romaji', pool));
      });
    } else {
      pool.forEach((item, idx) => {
        const hasWord = item.word && item.word[0] && item.word[0].includes(item.kana) && item.word[0].length > 1;
        const types = ['audio-to-kana', 'kana-to-romaji', 'pair-match'];
        if (hasWord) types.unshift('word-fill');
        questions.push(makeQuestion(item, types[idx % types.length], pool));
      });
    }
    return questions;
  }

  /**
   * 建構「無羅馬字真實單字／日本菜單反記憶挑戰」題組
   */
  function buildWordReverseDeck(filterMode = 'all', maxCount = 10) {
    const allWords = window.KanaDB.WORD_DRILL_POOL || [];
    let candidates = allWords;
    if (filterMode === 'menu') {
      candidates = allWords.filter(w => w.isMenu);
    } else if (typeof filterMode === 'number') {
      candidates = allWords.filter(w => w.day === filterMode);
    } else {
      // 優先挑選符合目前進度的單字
      const activeDay = getActiveSevenDayItem().day;
      const unlocked = allWords.filter(w => w.day <= Math.max(2, activeDay));
      candidates = unlocked.length >= 6 ? unlocked : allWords.slice(0, 12);
    }

    const picked = shuffle(candidates).slice(0, maxCount);
    return picked.map(target => {
      const others = shuffle(allWords.filter(w => w.zh !== target.zh && w.jp !== target.jp)).slice(0, 3);
      const choices = shuffle([target, ...others]);
      return { target, choices };
    });
  }

  /**
   * 建構「打散順序隨機閃卡池」（破除只會照 あいうえお 順序背誦的盲點）
   */
  function getRandomFlashcardPool(poolMode = 'learned-or-day1', count = 15) {
    if (poolMode === 'hira-all') {
      return shuffle(window.KanaDB.ITEMS.filter(it => it.script === 'h' && it.set === 'base')).slice(0, count);
    }
    if (poolMode === 'kata-all') {
      return shuffle(window.KanaDB.ITEMS.filter(it => it.script === 'k' && it.set === 'base')).slice(0, count);
    }
    if (poolMode === 'confuse') {
      return shuffle(window.KanaDB.ITEMS.filter(it => it.confusables.length > 0 && it.set === 'base')).slice(0, count);
    }
    const learned = window.KanaDB.ITEMS.filter(it => !!state.cards[it.id]);
    if (learned.length >= 5) {
      return shuffle(learned).slice(0, count);
    }
    // 新手尚未累積字卡時，自動抽取 Day 1 (あ行＋か行) 10 字打散練習
    const day1Ids = ['hb0', 'hb1'];
    const day1Chars = day1Ids.flatMap(id => (window.KanaDB.LESSON_BY_ID[id] ? window.KanaDB.LESSON_BY_ID[id].chars : []));
    return shuffle(day1Chars);
  }

  function getSmartReviewItems(maxCount = 12) {
    const learned = window.KanaDB.ITEMS.filter(it => !!state.cards[it.id]);
    if (learned.length === 0) return [];
    const ranked = learned
      .map(it => ({ it, w: getWeaknessScore(it) }))
      .sort((a, b) => b.w - a.w)
      .slice(0, maxCount)
      .map(x => x.it);

    const out = [...ranked];
    const seen = new Set(out.map(x => x.id));
    ranked.slice(0, 4).forEach(it => {
      (it.confusables || []).forEach(ck => {
        const twin = window.KanaDB.BY_KANA[ck];
        if (twin && state.cards[twin.id] && !seen.has(twin.id) && out.length < maxCount + 3) {
          seen.add(twin.id);
          out.push(twin);
        }
      });
    });
    return shuffle(out);
  }

  // ==================== 真人感神經網路日語語音引擎 ====================
  const AUDIO_CACHE = new Map();
  let currentSpeechToken = 0;
  let activeAudioEl = null;
  let pauseTimerId = null;
  let jpVoice = null;

  function initVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const scan = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      const jaVoices = voices.filter(v => /^ja([-_]|$)/i.test(v.lang));
      jpVoice =
        jaVoices.find(v => /natural|online|neural/i.test(v.name)) ||
        jaVoices.find(v => /google|kyoko|o-ren|siri|hattori/i.test(v.name)) ||
        jaVoices.find(v => !/compact|haruka/i.test(v.name)) ||
        jaVoices[0] ||
        null;
    };
    scan();
    if (window.speechSynthesis.onvoiceschanged !== undefined) window.speechSynthesis.onvoiceschanged = scan;
    setTimeout(scan, 400);
    setTimeout(scan, 1500);
  }

  function getPlaybackSpeed() { return state.settings.speechSpeed === 'slow' ? 0.78 : 0.96; }
  function getInterWordPauseMs() { return state.settings.speechSpeed === 'slow' ? 1050 : 750; }

  function stopSpeech() {
    currentSpeechToken += 1;
    if (pauseTimerId) { clearTimeout(pauseTimerId); pauseTimerId = null; }
    if (activeAudioEl) {
      try {
        activeAudioEl.onended = null;
        activeAudioEl.onerror = null;
        activeAudioEl.pause();
        activeAudioEl.currentTime = 0;
      } catch (_) {}
      activeAudioEl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    emitSpeechStage(null, null);
  }

  function preloadAudioUrl(url) {
    if (!url || typeof Audio === 'undefined') return null;
    if (AUDIO_CACHE.has(url)) return AUDIO_CACHE.get(url);
    const a = new Audio();
    a.preload = 'auto';
    a.src = url;
    if (AUDIO_CACHE.size > 90) AUDIO_CACHE.delete(AUDIO_CACHE.keys().next().value);
    AUDIO_CACHE.set(url, a);
    return a;
  }

  function preloadLessonAudio(items) {
    if (!Array.isArray(items)) return;
    items.forEach(it => {
      if (!it) return;
      if (it.kanaAudio) preloadAudioUrl(it.kanaAudio);
      if (it.wordAudio) preloadAudioUrl(it.wordAudio);
      if (it.audio) preloadAudioUrl(it.audio);
    });
  }

  function playMp3Once(url, token) {
    return new Promise((resolve) => {
      if (!url || typeof Audio === 'undefined' || token !== currentSpeechToken) {
        resolve(false);
        return;
      }
      try {
        const audio = preloadAudioUrl(url);
        if (!audio) { resolve(false); return; }
        audio.pause();
        audio.currentTime = 0;
        const speed = getPlaybackSpeed();
        audio.playbackRate = speed;
        if ('preservesPitch' in audio) audio.preservesPitch = true;
        if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
        if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = true;

        activeAudioEl = audio;
        let settled = false;
        const done = (ok) => {
          if (settled) return;
          settled = true;
          audio.onended = null;
          audio.onerror = null;
          if (activeAudioEl === audio) activeAudioEl = null;
          resolve(ok);
        };
        audio.onended = () => done(true);
        audio.onerror = () => done(false);
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') playPromise.catch(() => done(false));
      } catch (_) {
        resolve(false);
      }
    });
  }

  function fallbackBrowserSpeakOne(text, token) {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text || token !== currentSpeechToken) {
        resolve(false);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ja-JP';
        if (jpVoice) u.voice = jpVoice;
        u.rate = state.settings.speechSpeed === 'slow' ? 0.65 : 0.78;
        u.volume = 1;
        u.onend = () => resolve(true);
        u.onerror = () => resolve(false);
        window.speechSynthesis.speak(u);
      } catch (_) {
        resolve(false);
      }
    });
  }

  function waitPause(ms, token) {
    return new Promise((resolve) => {
      if (token !== currentSpeechToken) { resolve(false); return; }
      pauseTimerId = setTimeout(() => {
        pauseTimerId = null;
        resolve(token === currentSpeechToken);
      }, ms);
    });
  }

  async function speakKanaOnly(item) {
    if (!item) return;
    stopSpeech();
    const token = currentSpeechToken;
    emitSpeechStage('kana', item);
    const ok = await playMp3Once(item.kanaAudio, token);
    if (!ok && token === currentSpeechToken) await fallbackBrowserSpeakOne(item.kana, token);
    if (token === currentSpeechToken) emitSpeechStage(null, null);
  }

  async function speakWordOnly(item) {
    if (!item || !item.word || !item.word[0]) return;
    stopSpeech();
    const token = currentSpeechToken;
    emitSpeechStage('word', item);
    const ok = await playMp3Once(item.wordAudio, token);
    if (!ok && token === currentSpeechToken) await fallbackBrowserSpeakOne(item.word[0], token);
    if (token === currentSpeechToken) emitSpeechStage(null, null);
  }

  async function speak(text) {
    if (!text) return;
    stopSpeech();
    const token = currentSpeechToken;
    const wordUrl = window.KanaDB && window.KanaDB.getWordAudioUrl ? window.KanaDB.getWordAudioUrl(text) : null;
    const ok = await playMp3Once(wordUrl, token);
    if (!ok && token === currentSpeechToken) await fallbackBrowserSpeakOne(text, token);
  }

  async function speakItem(item, withWord = true) {
    if (!item) return;
    stopSpeech();
    const token = currentSpeechToken;

    emitSpeechStage('kana', item);
    const okKana = await playMp3Once(item.kanaAudio, token);
    if (!okKana && token === currentSpeechToken) await fallbackBrowserSpeakOne(item.kana, token);
    if (token !== currentSpeechToken) return;

    const shouldSpeakWord = withWord && item.word && item.word[0] && item.kana !== 'を' && item.kana !== 'ヲ';
    if (!shouldSpeakWord) {
      emitSpeechStage(null, null);
      return;
    }

    emitSpeechStage('pause', item);
    const alive = await waitPause(getInterWordPauseMs(), token);
    if (!alive || token !== currentSpeechToken) return;

    emitSpeechStage('word', item);
    const okWord = await playMp3Once(item.wordAudio, token);
    if (!okWord && token === currentSpeechToken) await fallbackBrowserSpeakOne(item.word[0], token);
    if (token === currentSpeechToken) emitSpeechStage(null, null);
  }

  async function speakSequence(items, onStep) {
    if (!Array.isArray(items) || !items.length) return;
    stopSpeech();
    const token = currentSpeechToken;
    preloadLessonAudio(items);

    for (let i = 0; i < items.length; i++) {
      if (token !== currentSpeechToken) break;
      const it = items[i];
      if (onStep) { try { onStep(it, i); } catch (_) {} }
      emitSpeechStage('kana', it);
      const ok = await playMp3Once(it.kanaAudio, token);
      if (!ok && token === currentSpeechToken) await fallbackBrowserSpeakOne(it.kana, token);
      if (token !== currentSpeechToken) break;
      if (i < items.length - 1) {
        const cont = await waitPause(state.settings.speechSpeed === 'slow' ? 420 : 260, token);
        if (!cont) break;
      }
    }
    if (token === currentSpeechToken) {
      if (onStep) { try { onStep(null, -1); } catch (_) {} }
      emitSpeechStage(null, null);
    }
  }

  let audioCtx = null;
  function playTone(type) {
    if (!state.settings.soundFx || typeof window === 'undefined') return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      if (type === 'correct') {
        [587.33, 880.0].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + i * 0.065);
          gain.gain.setValueAtTime(0.001, now + i * 0.065);
          gain.gain.exponentialRampToValueAtTime(0.075, now + i * 0.065 + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 0.22);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + i * 0.065);
          osc.stop(now + i * 0.065 + 0.24);
        });
      } else if (type === 'wrong') {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.linearRampToValueAtTime(190, now + 0.16);
        gain.gain.setValueAtTime(0.065, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.22);
      } else if (type === 'complete') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + i * 0.075);
          gain.gain.setValueAtTime(0.001, now + i * 0.075);
          gain.gain.exponentialRampToValueAtTime(0.085, now + i * 0.075 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.075 + 0.34);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + i * 0.075);
          osc.stop(now + i * 0.075 + 0.36);
        });
      }
      if (navigator.vibrate) navigator.vibrate(type === 'wrong' ? [18, 25, 18] : 8);
    } catch (_) {}
  }

  function generateSyncCode() {
    const compact = { d: state.doneLessons, s: state.streak, l: state.lastStudyDate, c: {} };
    Object.entries(state.cards).forEach(([id, v]) => {
      compact.c[id] = [v.level, Math.round((v.due - Date.now()) / MIN), v.seen, v.ok, v.fail];
    });
    const bytes = new TextEncoder().encode(JSON.stringify(compact));
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return 'KANA4-' + btoa(bin);
  }

  function restoreFromSyncCode(codeStr) {
    const clean = String(codeStr || '').trim();
    if (!clean.startsWith('KANA4-')) return false;
    const bin = atob(clean.slice(6));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const compact = JSON.parse(new TextDecoder().decode(bytes));
    if (!compact || typeof compact.c !== 'object') return false;

    const next = defaultState();
    next.settings = Object.assign({}, state.settings);
    next.doneLessons = Array.isArray(compact.d) ? compact.d : [];
    next.streak = compact.s || 0;
    next.lastStudyDate = compact.l || '';
    const now = Date.now();
    Object.entries(compact.c).forEach(([id, arr]) => {
      if (Array.isArray(arr) && window.KanaDB.BY_ID[id]) {
        next.cards[id] = {
          level: arr[0] || 1,
          due: now + (arr[1] || 0) * MIN,
          seen: arr[2] || 1,
          ok: arr[3] || 0,
          fail: arr[4] || 0,
          last: now
        };
      }
    });
    state = next;
    save(false);
    return true;
  }

  function exportBackupJSON() {
    const payload = JSON.stringify(state, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kana-progress-${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function importBackupJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (parsed && parsed.cards && typeof parsed.cards === 'object') {
      state = Object.assign(defaultState(), parsed);
      state.settings = Object.assign(defaultState().settings, parsed.settings || {});
      save(false);
      return true;
    }
    return false;
  }

  function resetAllProgress() {
    const keepSettings = Object.assign({}, state.settings);
    state = defaultState();
    state.settings = keepSettings;
    clearContinuitySession();
    save(false);
  }

  initVoices();

  window.KanaEngine = {
    MAX_LEVEL,
    load,
    save,
    onSave,
    onSpeechStage,
    onReminderDue,
    saveContinuitySession,
    getContinuitySession,
    clearContinuitySession,
    isStorageWorking: () => storageAvailable,
    getState: () => state,
    getSettings: () => state.settings,
    updateSetting: (k, v) => {
      state.settings[k] = v;
      save(true);
      if (k === 'reminderEnabled' || k === 'reminderTime') startReminderScheduler();
    },
    getNotificationSupport,
    requestAndEnableReminder,
    disableReminder,
    sendPracticeNotification,
    buildICSContent,
    downloadCalendarReminderICS,
    getGoogleCalendarReminderUrl,
    markIntroduced,
    recordAnswer,
    markLessonComplete,
    getCard,
    getWeaknessScore,
    getSevenDayStatus,
    getActiveSevenDayItem,
    getOverviewStats,
    getNextRecommendedLesson,
    getSmartDistractors,
    buildQuizDeck,
    buildWordReverseDeck,
    getRandomFlashcardPool,
    getSmartReviewItems,
    stopSpeech,
    preloadLessonAudio,
    speak,
    speakKanaOnly,
    speakWordOnly,
    speakItem,
    speakSequence,
    playTone,
    generateSyncCode,
    restoreFromSyncCode,
    exportBackupJSON,
    importBackupJSON,
    resetAllProgress
  };
})();
