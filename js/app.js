/**
 * app.js — 五十音 · 圖像諧音科學記憶 主控制器 (v7.0)
 * 完整實踐「王可樂圖像諧音一週學習安排」×「NativeCamp 四大練習法」×「雙重編碼認知心理學」：
 * 1. 彩色圖像諧音插畫卡 (Pictographs) ＋ 假名字形重疊透視 ＋ 漢字草書/偏旁字源
 * 2. 成套手口並用書寫法：① 描寫邊寫邊唸 → ② 遮住底字默寫 → ③ 筆跡結構核對
 * 3. 隨機無羅馬字翻面閃卡 (Flashcard Deck)：破除「只會照 あいうえお 順序背」與「依賴羅馬字」兩大盲點
 * 4. 單字與日本菜單反記憶實戰：不看羅馬字直接拼讀真實日文單字與餐廳菜單
 * 5. 每日練習推播通知 ＋ 手機系統行事曆 (.ics / Google Calendar) 鎖屏必響雙保險
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const RING_CIRCUMFERENCE = 144.51;
  const LIVE_DAILY_URL = 'https://ellencheng503.github.io/kana-keiko/?action=daily';

  const ICON_SPEAKER_LG = `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
  const ICON_SPEAKER_SM = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
  const ICON_CHECK_SM = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`;
  const ICON_CHECK_LG = `<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`;

  const UI = {
    activeTab: 'home',
    selectedChapterIdx: 0,
    chartScript: 'h',
    chartSet: 'base',

    // 手寫工作坊
    writePoolType: 'current',
    writeBlindMode: false,
    writeList: [],
    writeIdx: 0,

    // 課堂內嵌描寫／默寫切換
    learnBlindMode: false,

    // 微課程／測驗／單字反記憶階段
    session: null,

    // 隨機抽認閃卡狀態
    flash: {
      poolMode: 'learned',
      deck: [],
      idx: 0,
      flipped: false
    }
  };

  let learnPad = null;
  let dojoPad = null;
  let toastTimer = null;
  let autoNextTimer = null;

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    window.KanaEngine.load();
    applyUserSettings();

    if (!window.KanaEngine.isStorageWorking()) {
      $('storageAlert').classList.remove('hidden');
    }

    window.KanaEngine.onSave(() => {
      const pill = $('saveStatusPill');
      const txt = $('saveStatusText');
      if (!pill || !txt) return;
      pill.classList.add('saving');
      txt.textContent = '已記憶';
      setTimeout(() => pill.classList.remove('saving'), 550);
    });

    window.KanaEngine.onSpeechStage((stage, item) => {
      const encodeKanaBtn = $('btnEncodeKanaOnly');
      const encodeWordBtn = $('btnEncodeWordOnly');
      if (encodeKanaBtn) encodeKanaBtn.classList.toggle('is-speaking', stage === 'kana');
      if (encodeWordBtn) encodeWordBtn.classList.toggle('is-speaking', stage === 'word');

      const sheetWordBtn = document.getElementById('btnSheetWordOnly');
      if (sheetWordBtn) sheetWordBtn.classList.toggle('is-speaking', stage === 'word');
      document.querySelectorAll('#detailSheetContent .font-box').forEach(el => {
        el.classList.toggle('is-speaking', stage === 'kana');
      });

      document.querySelectorAll('.hero-kana-pill').forEach(el => {
        el.classList.toggle('playing', !!(stage && item && el.dataset.kanaId === item.id));
      });
    });

    window.KanaEngine.onReminderDue((info) => {
      showInAppReminderBanner(info.title, info.body);
      if (info.clicked) launchSmartDailyAction();
    });

    learnPad = window.KanaPad.create($('learnTraceCanvas'), {
      showGhost: true,
      onStrokeChange: (cur, exp) => {
        $('learnTraceStrokes').textContent = exp ? `${cur}/${exp}畫` : `${cur}畫`;
      }
    });

    dojoPad = window.KanaPad.create($('dojoCanvas'), {
      showGhost: true,
      onStrokeChange: (cur, exp) => {
        $('dojoStrokeInfo').textContent = exp ? `筆畫 ${cur} / ${exp}` : `筆畫 ${cur}`;
      }
    });

    const nextLesson = window.KanaEngine.getNextRecommendedLesson();
    const chIdx = window.KanaDB.CHAPTERS.findIndex(ch => ch.lessons.some(l => l.id === nextLesson.id));
    UI.selectedChapterIdx = chIdx >= 0 ? chIdx : 0;

    bindGlobalEvents();
    refreshAllViews();
    loadWritePool('current');
    window.KanaEngine.preloadLessonAudio(nextLesson.chars);

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js?v=7.0').catch(() => {});
      navigator.serviceWorker.addEventListener('message', (ev) => {
        if (ev.data && ev.data.type === 'START_DAILY_SESSION') launchSmartDailyAction();
      });
    }

    handleDeepLinkAction();
  }

  function handleDeepLinkAction() {
    try {
      const params = new URLSearchParams(window.location.search);
      const action = params.get('action');
      if (!action) return;
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      setTimeout(() => {
        if (action === 'daily') launchSmartDailyAction();
        else if (action === 'review') openFlashcardModal('learned');
        else if (action === 'write') switchTab('write');
      }, 180);
    } catch (_) {}
  }

  function launchSmartDailyAction() {
    $('inAppPushBanner').classList.add('hidden');
    closeReminderSheet();
    closePrefsSheet();
    closeDetailSheet();

    const snap = window.KanaEngine.getContinuitySession();
    if (snap && Array.isArray(snap.learnCharIds) && snap.learnCharIds.length > 0) {
      resumeContinuitySession();
      return;
    }

    const activeDay = window.KanaEngine.getActiveSevenDayItem();
    startDayPlanAction(activeDay);
  }

  function showInAppReminderBanner(title, body) {
    $('inAppPushTitle').textContent = title || '五十音 · 今日 3 分鐘圖像記憶';
    $('inAppPushBody').textContent = body || '趁現在花 3 分鐘邊寫邊唸，記憶最牢固！';
    $('inAppPushBanner').classList.remove('hidden');
    window.KanaEngine.playTone('correct');
  }

  function applyUserSettings() {
    const settings = window.KanaEngine.getSettings();
    const isDark = settings.theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    $('iconMoon').classList.toggle('hidden', isDark);
    $('iconSun').classList.toggle('hidden', !isDark);

    const isMincho = settings.fontStyle === 'mincho';
    document.body.classList.toggle('font-mincho', isMincho);

    const remBtn = $('btnOpenReminder');
    const remLabel = $('navReminderLabel');
    if (settings.reminderEnabled) {
      remBtn.classList.add('active');
      remLabel.textContent = settings.reminderTime || '21:00';
    } else {
      remBtn.classList.remove('active');
      remLabel.textContent = '提醒';
    }

    const hideRom = !!settings.hideChartRomaji;
    $('btnToggleChartRomaji').classList.toggle('active', hideRom);
    $('chartRomajiToggleLabel').textContent = hideRom ? '已遮拼音（點字揭曉）' : '遮拼音自測';
    $('gojuonGrid').classList.toggle('mask-romaji', hideRom);

    syncSegmentedActive('prefFontSeg', settings.fontStyle || 'gothic');
    syncSegmentedActive('prefSpeedSeg', settings.speechSpeed || 'normal');
    syncSegmentedActive('prefAutoNextSeg', settings.autoAdvanceQuiz !== false ? 'on' : 'off');
    syncSegmentedActive('prefSoundSeg', settings.soundFx !== false ? 'on' : 'off');
  }

  function syncSegmentedActive(containerId, activeVal) {
    const box = $(containerId);
    if (!box) return;
    box.querySelectorAll('.seg-opt').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.val === activeVal);
    });
  }

  function showToast(msg) {
    const el = $('appToast');
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function formatWordHighlight(item) {
    if (!item.word) return `<strong lang="ja">${escapeHtml(item.kana)}</strong> · ${escapeHtml(item.romaji)}`;
    const [jp, rom, zh] = item.word;
    if (!jp) return escapeHtml(zh);
    const idx = jp.indexOf(item.kana);
    let jpHtml = escapeHtml(jp);
    if (idx >= 0) {
      jpHtml = escapeHtml(jp.slice(0, idx))
        + `<span class="hl">${escapeHtml(item.kana)}</span>`
        + escapeHtml(jp.slice(idx + item.kana.length));
    }
    return `<span lang="ja">${jpHtml}</span> · ${escapeHtml(rom)}（${escapeHtml(zh)}）`;
  }

  async function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  // ==================== Continuity 斷點續學 ====================
  function persistContinuitySnapshot() {
    const s = UI.session;
    if (!s || s.phase === 'result' || s.mode === 'word-reverse') {
      if (s && s.phase === 'result') window.KanaEngine.clearContinuitySession();
      return;
    }
    const effectiveQIdx = s.phase === 'quiz' && s.answeredCurrent ? s.qIdx + 1 : s.qIdx;
    if (s.phase === 'quiz' && effectiveQIdx >= s.questions.length) {
      window.KanaEngine.clearContinuitySession();
      return;
    }
    window.KanaEngine.saveContinuitySession({
      mode: s.mode,
      lessonIds: s.lessonIds || (s.lesson ? [s.lesson.id] : []),
      title: s.title,
      phase: s.phase,
      learnCharIds: (s.learnChars || []).map(c => c.id),
      learnIdx: s.learnIdx || 0,
      qIdx: effectiveQIdx,
      correctFirstTry: s.correctFirstTry || 0,
      totalInitialQuestions: s.totalInitialQuestions || 0,
      combo: s.combo || 0,
      questions: (s.questions || []).map(q => ({
        itemId: q.item.id,
        type: q.type,
        choiceIds: q.choices.map(c => c.id),
        wordMasked: q.wordMasked || null,
        retried: !!q.retried
      }))
    });
  }

  function resumeContinuitySession() {
    const snap = window.KanaEngine.getContinuitySession();
    if (!snap) return;
    const learnChars = (snap.learnCharIds || []).map(id => window.KanaDB.BY_ID[id]).filter(Boolean);
    if (!learnChars.length) {
      window.KanaEngine.clearContinuitySession();
      renderHomeView();
      return;
    }
    window.KanaEngine.preloadLessonAudio(learnChars);

    const questions = (snap.questions || [])
      .map(q => {
        const item = window.KanaDB.BY_ID[q.itemId];
        const choices = (q.choiceIds || []).map(cid => window.KanaDB.BY_ID[cid]).filter(Boolean);
        if (!item || choices.length < 2) return null;
        return { item, type: q.type, choices, wordMasked: q.wordMasked, retried: !!q.retried };
      })
      .filter(Boolean);

    const lids = Array.isArray(snap.lessonIds) ? snap.lessonIds : (snap.lessonId ? [snap.lessonId] : []);
    UI.session = {
      mode: snap.mode || 'lesson',
      lessonIds: lids,
      lesson: lids[0] ? window.KanaDB.LESSON_BY_ID[lids[0]] : null,
      title: snap.title || '練習',
      phase: snap.phase === 'quiz' && questions.length ? 'quiz' : 'learn',
      learnChars,
      learnIdx: Math.min(Math.max(0, snap.learnIdx || 0), learnChars.length - 1),
      questions,
      qIdx: Math.min(Math.max(0, snap.qIdx || 0), Math.max(0, questions.length - 1)),
      correctFirstTry: snap.correctFirstTry || 0,
      totalInitialQuestions: snap.totalInitialQuestions || questions.length,
      combo: snap.combo || 0,
      answeredCurrent: false
    };

    $('sessionOverlay').classList.remove('hidden');
    $('sessionResultBody').classList.add('hidden');
    if (UI.session.phase === 'learn') {
      $('sessionLearnBody').classList.remove('hidden');
      $('sessionQuizBody').classList.add('hidden');
      renderLearnStep();
    } else {
      $('sessionLearnBody').classList.add('hidden');
      $('sessionQuizBody').classList.remove('hidden');
      renderCurrentQuizQuestion();
    }
  }

  // ==================== 全域事件綁定 ====================
  function bindGlobalEvents() {
    $('btnInAppPushStart').addEventListener('click', launchSmartDailyAction);
    $('btnInAppPushClose').addEventListener('click', () => $('inAppPushBanner').classList.add('hidden'));

    $('btnOpenReminder').addEventListener('click', openReminderSheet);
    $('btnHomeSetupReminder').addEventListener('click', openReminderSheet);
    $('btnStatsConfigReminder').addEventListener('click', openReminderSheet);

    $('btnOpenPrefs').addEventListener('click', openPrefsSheet);
    $('btnPrefsClose').addEventListener('click', closePrefsSheet);
    $('prefsSheetBackdrop').addEventListener('click', e => {
      if (e.target.id === 'prefsSheetBackdrop') closePrefsSheet();
    });

    $('btnThemeToggle').addEventListener('click', () => {
      const cur = window.KanaEngine.getSettings().theme;
      window.KanaEngine.updateSetting('theme', cur === 'dark' ? 'light' : 'dark');
      applyUserSettings();
      if (dojoPad) dojoPad.redraw();
      if (learnPad) learnPad.redraw();
    });

    $('prefFontSeg').addEventListener('click', e => {
      const b = e.target.closest('[data-val]');
      if (!b) return;
      window.KanaEngine.updateSetting('fontStyle', b.dataset.val);
      applyUserSettings();
      if (dojoPad) dojoPad.redraw();
      if (learnPad) learnPad.redraw();
      showToast(b.dataset.val === 'mincho' ? '已切換為明體（書籍菜單字形）' : '已切換為黑體（手機招牌字形）');
    });

    $('prefSpeedSeg').addEventListener('click', e => {
      const b = e.target.closest('[data-val]');
      if (!b) return;
      window.KanaEngine.updateSetting('speechSpeed', b.dataset.val);
      applyUserSettings();
      showToast(b.dataset.val === 'slow' ? '已切換為慢速分解語音' : '已切換為標準自然語速');
    });

    $('prefAutoNextSeg').addEventListener('click', e => {
      const b = e.target.closest('[data-val]');
      if (!b) return;
      window.KanaEngine.updateSetting('autoAdvanceQuiz', b.dataset.val === 'on');
      applyUserSettings();
      showToast(b.dataset.val === 'on' ? '測驗答對將自動滑入下一題' : '已改為每題手動點擊繼續');
    });

    $('prefSoundSeg').addEventListener('click', e => {
      const b = e.target.closest('[data-val]');
      if (!b) return;
      window.KanaEngine.updateSetting('soundFx', b.dataset.val === 'on');
      applyUserSettings();
    });

    // 每日練習通知面板
    $('btnReminderClose').addEventListener('click', closeReminderSheet);
    $('reminderSheetBackdrop').addEventListener('click', e => {
      if (e.target.id === 'reminderSheetBackdrop') closeReminderSheet();
    });
    $('reminderPresets').addEventListener('click', e => {
      const chip = e.target.closest('[data-time]');
      if (!chip) return;
      $('reminderTimeInput').value = chip.dataset.time;
      syncPresetChips(chip.dataset.time);
    });
    $('reminderTimeInput').addEventListener('input', () => syncPresetChips($('reminderTimeInput').value));

    $('btnSaveReminder').addEventListener('click', async () => {
      const chosenTime = $('reminderTimeInput').value || '21:00';
      const res = await window.KanaEngine.requestAndEnableReminder(chosenTime);
      applyUserSettings();
      refreshAllViews();
      renderReminderSheetState();
      if (res.permission === 'granted') {
        await window.KanaEngine.sendPracticeNotification({ isTest: true });
        showToast(`已開啟每日 ${chosenTime} 練習推播通知`);
      } else {
        showToast(`已設定每日 ${chosenTime} 提醒（手機推薦搭配下方鬧鐘）`);
      }
    });

    $('btnTestReminder').addEventListener('click', async () => {
      const chosenTime = $('reminderTimeInput').value || '21:00';
      await window.KanaEngine.requestAndEnableReminder(chosenTime);
      applyUserSettings();
      refreshAllViews();
      renderReminderSheetState();
      const sent = await window.KanaEngine.sendPracticeNotification({ isTest: true });
      if (sent.shownNative) showToast('已發送系統測試通知！請查看螢幕上方或通知中心');
      else {
        showInAppReminderBanner(sent.title, sent.body);
        showToast('已顯示提醒預覽（手機鎖屏推薦點下方加入手機鬧鐘）');
      }
    });

    $('btnDisableReminder').addEventListener('click', () => {
      window.KanaEngine.disableReminder();
      applyUserSettings();
      refreshAllViews();
      renderReminderSheetState();
      showToast('已關閉每日練習提醒');
    });

    $('btnAddAppleICS').addEventListener('click', () => {
      const chosenTime = $('reminderTimeInput').value || '21:00';
      window.KanaEngine.updateSetting('reminderTime', chosenTime);
      window.KanaEngine.updateSetting('reminderEnabled', true);
      applyUserSettings();
      refreshAllViews();
      window.KanaEngine.downloadCalendarReminderICS(chosenTime, LIVE_DAILY_URL);
      showToast('已產生每日提醒檔，請在跳出視窗點「加入」');
    });

    $('btnAddGoogleCal').addEventListener('click', () => {
      const chosenTime = $('reminderTimeInput').value || '21:00';
      window.KanaEngine.updateSetting('reminderTime', chosenTime);
      window.KanaEngine.updateSetting('reminderEnabled', true);
      applyUserSettings();
      refreshAllViews();
      window.open(window.KanaEngine.getGoogleCalendarReminderUrl(chosenTime, LIVE_DAILY_URL), '_blank', 'noopener');
    });

    // 底部 4 分頁
    document.querySelectorAll('.ios-tab').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    $('btnContinuityResume').addEventListener('click', resumeContinuitySession);
    $('btnContinuityDismiss').addEventListener('click', () => {
      window.KanaEngine.clearContinuitySession();
      renderHomeView();
    });

    // 首頁主行動與四大科學特訓
    $('btnHeroStart').addEventListener('click', () => {
      const activeDay = window.KanaEngine.getActiveSevenDayItem();
      startDayPlanAction(activeDay);
    });

    $('btnFlashcardBlitz').addEventListener('click', () => openFlashcardModal('learned'));
    $('btnWordReverseBlitz').addEventListener('click', () => startWordReverseSession('all', '單字＆日本菜單反記憶'));
    $('btnConfusableBlitz').addEventListener('click', startConfusableBlitz);
    $('btnSmartReview').addEventListener('click', () => {
      const items = window.KanaEngine.getSmartReviewItems(12);
      if (items.length < 3) {
        showToast('先學完 Day 1 前幾個字，即會啟動遺忘曲線複習！');
        startDayPlanAction(window.KanaEngine.getActiveSevenDayItem());
        return;
      }
      startQuizOnlySession(items, 'review', '艾賓浩斯弱點複習');
    });

    $('homePlanSwitch').addEventListener('click', e => {
      const btn = e.target.closest('[data-plan]');
      if (!btn) return;
      window.KanaEngine.updateSetting('homeMode', btn.dataset.plan);
      renderHomeView();
    });

    // 五十音表控制與遮拼音自測開關
    $('btnToggleChartRomaji').addEventListener('click', () => {
      const cur = !!window.KanaEngine.getSettings().hideChartRomaji;
      window.KanaEngine.updateSetting('hideChartRomaji', !cur);
      applyUserSettings();
      showToast(!cur ? '已遮住羅馬拼音！先在心裡唸，點字卡即可聽音核對' : '已恢復顯示羅馬拼音');
    });

    $('chartScriptTabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-script]');
      if (!btn) return;
      window.KanaEngine.stopSpeech();
      UI.chartScript = btn.dataset.script;
      $('chartScriptTabs').querySelectorAll('.seg-opt').forEach(b => b.classList.toggle('active', b === btn));
      renderGojuonChart();
    });

    $('chartSetTabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-set]');
      if (!btn) return;
      window.KanaEngine.stopSpeech();
      UI.chartSet = btn.dataset.set;
      $('chartSetTabs').querySelectorAll('.seg-opt').forEach(b => b.classList.toggle('active', b === btn));
      renderGojuonChart();
    });

    // 手寫分頁（① 描寫 -> ② 默寫 -> ③ 核對）
    $('writePoolTabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-pool]');
      if (!btn) return;
      $('writePoolTabs').querySelectorAll('.seg-opt').forEach(b => b.classList.toggle('active', b === btn));
      loadWritePool(btn.dataset.pool);
    });
    $('btnModeTrace').addEventListener('click', () => setWriteBlindMode(false));
    $('btnModeBlind').addEventListener('click', () => setWriteBlindMode(true));

    const playCurrentWriteAudio = () => {
      const it = UI.writeList[UI.writeIdx];
      if (it) window.KanaEngine.speakItem(it, true);
    };
    $('btnWriteSpeak').addEventListener('click', playCurrentWriteAudio);
    $('btnWriteTargetAudio').addEventListener('click', playCurrentWriteAudio);
    $('btnWritePeek').addEventListener('click', () => {
      const it = UI.writeList[UI.writeIdx];
      if (it) openKanaDetailSheet(it);
    });

    $('btnDojoUndo').addEventListener('click', () => dojoPad.undo());
    $('btnDojoClear').addEventListener('click', () => {
      dojoPad.clear();
      $('dojoVerdict').classList.add('hidden');
    });
    $('btnDojoCheck').addEventListener('click', evaluateDojoWriting);
    $('btnWritePrev').addEventListener('click', () => {
      if (!UI.writeList.length) return;
      UI.writeIdx = (UI.writeIdx - 1 + UI.writeList.length) % UI.writeList.length;
      renderDojoCurrent();
    });
    $('btnWriteNext').addEventListener('click', () => {
      if (!UI.writeList.length) return;
      UI.writeIdx = (UI.writeIdx + 1) % UI.writeList.length;
      renderDojoCurrent();
    });

    // 進度與同步
    $('btnDrillWeakest').addEventListener('click', () => {
      const items = window.KanaEngine.getSmartReviewItems(10);
      if (items.length < 2) {
        showToast('完成第 1 課後即可啟動弱點專項練習');
        return;
      }
      startQuizOnlySession(items, 'review', '弱點專項練習');
    });

    $('btnCopySyncCode').addEventListener('click', async () => {
      const code = window.KanaEngine.generateSyncCode();
      const copied = await copyTextSafe(code);
      if (copied) showToast('已複製進度同步碼，可貼至另一台裝置');
      else {
        $('syncCodeInput').value = code;
        $('syncModalBackdrop').classList.remove('hidden');
        $('syncCodeInput').focus();
        $('syncCodeInput').select();
      }
    });

    $('btnPasteSyncCode').addEventListener('click', () => {
      $('syncCodeInput').value = '';
      $('syncModalBackdrop').classList.remove('hidden');
      setTimeout(() => $('syncCodeInput').focus(), 50);
    });
    $('btnSyncCancel').addEventListener('click', () => $('syncModalBackdrop').classList.add('hidden'));
    $('syncModalBackdrop').addEventListener('click', e => {
      if (e.target.id === 'syncModalBackdrop') $('syncModalBackdrop').classList.add('hidden');
    });
    $('btnSyncConfirm').addEventListener('click', () => {
      const raw = $('syncCodeInput').value.trim();
      if (!raw) { showToast('請先貼上 KANA4- 開頭的同步碼'); return; }
      try {
        if (window.KanaEngine.restoreFromSyncCode(raw)) {
          window.KanaEngine.clearContinuitySession();
          $('syncModalBackdrop').classList.add('hidden');
          refreshAllViews();
          loadWritePool(UI.writePoolType);
          showToast('進度已成功同步至此裝置');
        } else showToast('同步碼格式不正確');
      } catch (_) {
        showToast('同步碼無法解析');
      }
    });

    $('btnExportBackup').addEventListener('click', () => {
      window.KanaEngine.exportBackupJSON();
      showToast('已下載進度備份檔 (.json)');
    });
    $('btnImportBackup').addEventListener('click', () => $('fileImportInput').click());
    $('fileImportInput').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          if (window.KanaEngine.importBackupJSON(reader.result)) {
            window.KanaEngine.clearContinuitySession();
            applyUserSettings();
            refreshAllViews();
            loadWritePool(UI.writePoolType);
            showToast('進度備份已還原');
          } else showToast('備份檔格式不正確');
        } catch (_) {
          showToast('無法讀取該備份檔');
        }
      };
      reader.readAsText(file);
    });

    $('btnResetProgress').addEventListener('click', () => {
      if (confirm('確定要重置所有學習紀錄嗎？')) {
        window.KanaEngine.resetAllProgress();
        refreshAllViews();
        loadWritePool('current');
        showToast('學習紀錄已重置');
      }
    });

    // 課堂學習卡事件（含彩色插畫字形重疊切換、描寫/默寫切換）
    $('btnSessionClose').addEventListener('click', closeSessionOverlay);
    $('btnSkipToQuiz').addEventListener('click', () => {
      if (UI.session && UI.session.learnChars) {
        beginQuizPhase(UI.session.learnChars, 'lesson');
      }
    });

    $('btnPictoToggle').addEventListener('click', () => {
      if (!UI.session || UI.session.phase !== 'learn') return;
      const cur = window.KanaEngine.getSettings().pictoOverlay !== false;
      window.KanaEngine.updateSetting('pictoOverlay', !cur);
      const item = UI.session.learnChars[UI.session.learnIdx];
      renderLearnPictograph(item);
    });

    $('btnEncodeKanaOnly').addEventListener('click', () => {
      if (UI.session && UI.session.phase === 'learn') {
        window.KanaEngine.speakKanaOnly(UI.session.learnChars[UI.session.learnIdx]);
      }
    });
    $('btnEncodeWordOnly').addEventListener('click', () => {
      if (UI.session && UI.session.phase === 'learn') {
        const it = UI.session.learnChars[UI.session.learnIdx];
        if (it.word && it.word[0]) window.KanaEngine.speakWordOnly(it);
        else window.KanaEngine.speakKanaOnly(it);
      }
    });
    $('btnEncodeSpeak').addEventListener('click', () => {
      if (UI.session && UI.session.phase === 'learn') {
        window.KanaEngine.speakItem(UI.session.learnChars[UI.session.learnIdx], true);
      }
    });

    $('btnLearnModeTrace').addEventListener('click', () => setLearnBlindMode(false));
    $('btnLearnModeBlind').addEventListener('click', () => setLearnBlindMode(true));

    $('btnLearnTraceUndo').addEventListener('click', () => {
      learnPad.undo();
      $('learnTraceVerdict').classList.add('hidden');
    });
    $('btnLearnTraceClear').addEventListener('click', () => {
      learnPad.clear();
      $('learnTraceVerdict').classList.add('hidden');
    });
    $('btnLearnTraceCheck').addEventListener('click', evaluateLearnTrace);

    $('btnLearnPrev').addEventListener('click', () => {
      if (!UI.session || UI.session.learnIdx <= 0) return;
      UI.session.learnIdx--;
      renderLearnStep();
    });
    $('btnLearnNext').addEventListener('click', () => {
      if (!UI.session) return;
      if (UI.session.learnIdx < UI.session.learnChars.length - 1) {
        UI.session.learnIdx++;
        renderLearnStep();
      } else {
        beginQuizPhase(UI.session.learnChars, 'lesson');
      }
    });

    $('btnQuizHint').addEventListener('click', showQuizEtymologyHint);
    $('btnFbSpeak').addEventListener('click', () => {
      if (!UI.session || !UI.session.currentQuestion) return;
      const q = UI.session.currentQuestion;
      if (q.target) window.KanaEngine.speak(q.target.jp);
      else if (q.item) window.KanaEngine.speakItem(q.item, true);
    });
    $('btnQuizContinue').addEventListener('click', nextQuizStep);
    $('btnResultHome').addEventListener('click', closeSessionOverlay);
    $('btnResultNextAction').addEventListener('click', () => {
      closeSessionOverlay();
      const activeDay = window.KanaEngine.getActiveSevenDayItem();
      startDayPlanAction(activeDay);
    });

    // 隨機抽認閃卡事件
    $('btnFlashClose').addEventListener('click', closeFlashcardModal);
    $('flashPoolTabs').addEventListener('click', e => {
      const b = e.target.closest('[data-fpool]');
      if (!b) return;
      $('flashPoolTabs').querySelectorAll('.seg-opt').forEach(el => el.classList.toggle('active', el === b));
      loadFlashDeck(b.dataset.fpool);
    });
    $('btnFlashPeekPicto').addEventListener('click', e => {
      e.stopPropagation();
      const item = UI.flash.deck[UI.flash.idx];
      if (!item) return;
      $('flashFrontPicto').innerHTML = window.KanaPictographs.renderSVG(item, false);
      $('flashFrontPicto').classList.remove('hidden');
      $('btnFlashPeekPicto').classList.add('hidden');
    });
    $('flashcardStage').addEventListener('click', (e) => {
      if (e.target.closest('#btnFlashReplay') || e.target.closest('#btnFlashPeekPicto')) return;
      if (!UI.flash.flipped) flipCurrentFlashcard();
    });
    $('btnFlashFlip').addEventListener('click', flipCurrentFlashcard);
    $('btnFlashReplay').addEventListener('click', e => {
      e.stopPropagation();
      const item = UI.flash.deck[UI.flash.idx];
      if (item) window.KanaEngine.speakItem(item, true);
    });
    $('btnFlashAgain').addEventListener('click', () => answerFlashcard(false));
    $('btnFlashGood').addEventListener('click', () => answerFlashcard(true));

    // Bottom sheet close
    $('btnSheetClose').addEventListener('click', closeDetailSheet);
    $('detailSheetBackdrop').addEventListener('click', e => {
      if (e.target.id === 'detailSheetBackdrop') closeDetailSheet();
    });

    document.addEventListener('keydown', handleKeyboardShortcuts);
    window.addEventListener('resize', () => {
      if (UI.activeTab === 'write' && dojoPad) dojoPad.resize();
      if (UI.session && UI.session.phase === 'learn' && learnPad) learnPad.resize();
    });
  }

  function handleKeyboardShortcuts(e) {
    if (!$('flashcardOverlay').classList.contains('hidden')) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!UI.flash.flipped) flipCurrentFlashcard();
        else answerFlashcard(true);
      } else if (UI.flash.flipped && e.key === 'ArrowLeft') {
        e.preventDefault();
        answerFlashcard(false);
      } else if (UI.flash.flipped && e.key === 'ArrowRight') {
        e.preventDefault();
        answerFlashcard(true);
      }
      return;
    }

    if (!UI.session || $('sessionOverlay').classList.contains('hidden')) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

    const s = UI.session;
    if (s.phase === 'learn') {
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        $('btnLearnNext').click();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        $('btnLearnPrev').click();
      } else if (e.key === ' ') {
        e.preventDefault();
        $('btnEncodeSpeak').click();
      }
    } else if (s.phase === 'quiz') {
      if (!s.answeredCurrent && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        const tiles = $('quizChoicesGrid').querySelectorAll('.choice-tile');
        if (tiles[idx]) {
          e.preventDefault();
          tiles[idx].click();
        }
      } else if (s.answeredCurrent && (e.key === 'Enter' || e.key === 'ArrowRight' || e.key === ' ')) {
        e.preventDefault();
        nextQuizStep();
      }
    }
  }

  // ==================== 每日提醒與偏好面板 ====================
  function openReminderSheet() {
    const settings = window.KanaEngine.getSettings();
    const t = settings.reminderTime || '21:00';
    $('reminderTimeInput').value = t;
    syncPresetChips(t);
    renderReminderSheetState();
    $('reminderSheetBackdrop').classList.remove('hidden');
  }
  function closeReminderSheet() { $('reminderSheetBackdrop').classList.add('hidden'); }
  function syncPresetChips(timeVal) {
    $('reminderPresets').querySelectorAll('.preset-chip').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.time === timeVal);
    });
  }
  function renderReminderSheetState() {
    const settings = window.KanaEngine.getSettings();
    const sup = window.KanaEngine.getNotificationSupport();
    const noteEl = $('reminderPermissionStatus');
    $('btnDisableReminder').classList.toggle('hidden', !settings.reminderEnabled);
    $('btnSaveReminder').textContent = settings.reminderEnabled ? '更新提醒時間' : '開啟每日推播通知';

    if (sup.isIOS && !sup.isStandalone) {
      noteEl.innerHTML = '提示：iPhone Safari 建議點下方<strong>「加入 iPhone 鬧鐘 (.ics)」</strong>，鎖屏或關閉網頁也會 100% 每天準時響鈴！';
    } else if (sup.permission === 'granted' && settings.reminderEnabled) {
      noteEl.innerHTML = `✅ 系統推播已啟用 · 將於每天 <strong>${escapeHtml(settings.reminderTime)}</strong> 準時提醒`;
    } else if (sup.permission === 'denied') {
      noteEl.innerHTML = '⚠️ 瀏覽器通知權限目前關閉，可直接點下方加入手機行事曆鬧鐘確保每天提醒。';
    } else {
      noteEl.textContent = '開啟後將於指定時段跳出通知；搭配下方手機行事曆鬧鐘可確保鎖屏必響。';
    }
  }

  function openPrefsSheet() { applyUserSettings(); $('prefsSheetBackdrop').classList.remove('hidden'); }
  function closePrefsSheet() { $('prefsSheetBackdrop').classList.add('hidden'); }

  function switchTab(tabId) {
    window.KanaEngine.stopSpeech();
    UI.activeTab = tabId;
    document.querySelectorAll('.ios-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.ios-page').forEach(p => p.classList.toggle('active', p.id === `page-${tabId}`));
    $('mainScroll').scrollTop = 0;

    if (tabId === 'home') renderHomeView();
    if (tabId === 'chart') renderGojuonChart();
    if (tabId === 'write') setTimeout(() => dojoPad.resize(), 30);
    if (tabId === 'stats') renderStatsView();
  }

  function refreshAllViews() {
    const stats = window.KanaEngine.getOverviewStats();
    $('headerStreak').textContent = `${stats.streak} 天`;
    renderHomeView();
    renderGojuonChart();
    renderStatsView();
  }

  // ==================== TAB 1：渲染王可樂 7 天計畫與學習首頁 ====================
  function renderHomeView() {
    const stats = window.KanaEngine.getOverviewStats();
    const state = window.KanaEngine.getState();
    const settings = window.KanaEngine.getSettings();
    const daysStatus = window.KanaEngine.getSevenDayStatus();
    const activeDay = window.KanaEngine.getActiveSevenDayItem();
    const doneDaysCount = daysStatus.filter(d => d.isDone).length;

    $('headerStreak').textContent = `${stats.streak} 天`;
    $('courseDoneSummary').textContent = `7 天計畫已完成 ${doneDaysCount} / 7`;

    // Continuity 橫幅
    const snap = window.KanaEngine.getContinuitySession();
    if (snap && Array.isArray(snap.learnCharIds) && snap.learnCharIds.length > 0) {
      $('continuityBanner').classList.remove('hidden');
      $('continuityTitle').textContent = `接續「${snap.title || '上次練習'}」`;
      $('continuitySub').textContent = snap.phase === 'learn'
        ? `圖像與描寫 · 第 ${Math.min((snap.learnIdx || 0) + 1, snap.learnCharIds.length)} / ${snap.learnCharIds.length} 字`
        : `提取測驗 · 第 ${Math.min((snap.qIdx || 0) + 1, Math.max(1, (snap.questions || []).length))} / ${Math.max(1, (snap.questions || []).length)} 題`;
    } else {
      $('continuityBanner').classList.add('hidden');
    }

    // 圓環進度
    const goalRatio = Math.min(1, stats.todayCount / Math.max(1, stats.dailyGoal));
    const ringEl = $('dailyRingCircle');
    ringEl.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    ringEl.style.strokeDashoffset = String((RING_CIRCUMFERENCE * (1 - goalRatio)).toFixed(2));
    $('dailyGoalBadge').textContent = `${stats.todayCount}/${stats.dailyGoal}`;

    // Hero 卡片綁定當前 Day 任務
    $('heroGoalStatus').textContent = `${activeDay.badge} · 圖像諧音 × 邊寫邊唸`;
    $('heroLessonTitle').textContent = activeDay.title;
    $('heroLessonDesc').textContent = activeDay.focus;
    $('btnHeroStartLabel').textContent = activeDay.specialMode === 'day5-blitz'
      ? '開始 Day 5 隨機打散總驗收'
      : `開始 Day ${activeDay.day} 圖像記憶課`;

    // Hero 假名預覽列
    const previewChars = activeDay.lessonIds.length
      ? activeDay.lessonIds.flatMap(id => (window.KanaDB.LESSON_BY_ID[id] ? window.KanaDB.LESSON_BY_ID[id].chars : [])).slice(0, 6)
      : window.KanaEngine.getRandomFlashcardPool('hira-all', 6);

    const strip = $('heroKanaStrip');
    strip.innerHTML = '';
    previewChars.forEach(it => {
      const btn = document.createElement('button');
      btn.className = 'hero-kana-pill';
      btn.dataset.kanaId = it.id;
      btn.title = '點選試聽真人發音';
      btn.innerHTML = `<span class="k" lang="ja">${escapeHtml(it.kana)}</span><span class="r">${escapeHtml(it.romaji)}</span>`;
      btn.addEventListener('click', () => window.KanaEngine.speakItem(it, true));
      strip.appendChild(btn);
    });

    $('homeHiraCount').textContent = `${stats.hiraBaseLearned} / ${stats.hiraBaseTotal}`;
    $('homeHiraBar').style.width = `${Math.round((stats.hiraBaseLearned / stats.hiraBaseTotal) * 100)}%`;
    $('homeKataCount').textContent = `${stats.kataBaseLearned} / ${stats.kataBaseTotal}`;
    $('homeKataBar').style.width = `${Math.round((stats.kataBaseLearned / stats.kataBaseTotal) * 100)}%`;

    // 每日提醒卡片
    if (settings.reminderEnabled) {
      $('homeReminderTitle').textContent = `每日 ${settings.reminderTime} 練習提醒已開啟`;
      $('homeReminderSub').textContent = '點擊可調整時間或加入手機鎖屏必響鬧鐘';
      $('btnHomeSetupReminder').textContent = '調整';
    } else {
      $('homeReminderTitle').textContent = '開啟每日練習通知提醒';
      $('homeReminderSub').textContent = '每天固定時段跳通知，7 天穩穩記熟五十音';
      $('btnHomeSetupReminder').textContent = '設定';
    }

    // 智慧複習紅點
    const dueBadge = $('dueBadgeCount');
    if (stats.dueCount > 0) {
      dueBadge.textContent = stats.dueCount;
      dueBadge.classList.remove('hidden');
      $('smartReviewSub').textContent = `${stats.dueCount} 字到達黃金複習點`;
    } else {
      dueBadge.classList.add('hidden');
      $('smartReviewSub').textContent = stats.learnedCount > 0
        ? `已學 ${stats.learnedCount} 字 · 隨時鞏固`
        : '艾賓浩斯到期排程';
    }

    // 切換「7 天破關計畫」與「38 堂微課程」
    const isPlan7 = settings.homeMode !== 'lessons';
    $('homePlanSwitch').querySelectorAll('[data-plan]').forEach(b => {
      b.classList.toggle('active', b.dataset.plan === (isPlan7 ? 'plan7' : 'lessons'));
    });
    $('sevenDayContainer').classList.toggle('hidden', !isPlan7);
    $('allLessonsContainer').classList.toggle('hidden', isPlan7);

    if (isPlan7) {
      renderSevenDayStack(daysStatus, activeDay);
    } else {
      renderAllLessonsList(state);
    }
  }

  function renderSevenDayStack(daysStatus, activeDay) {
    const box = $('sevenDayContainer');
    box.innerHTML = '';

    daysStatus.forEach(d => {
      const card = document.createElement('div');
      card.className = 'day-plan-card'
        + (d.day === activeDay.day && !d.isDone ? ' is-active-day' : '')
        + (d.isDone ? ' is-done-day' : '');

      const wordsHtml = d.unlockWords.map(w =>
        `<button class="day-word-chip" data-word-jp="${escapeHtml(w.jp)}" title="點選聽真人單字發音"><span lang="ja">${escapeHtml(w.jp)}</span><small>${escapeHtml(w.zh)}</small></button>`
      ).join('');

      const progLabel = d.isDone
        ? '✓ 已完成'
        : (d.specialMode ? '綜合實戰' : `進度 ${d.doneSub} / ${d.totalSub} 單元`);

      card.innerHTML = `
        <div class="day-card-top">
          <span class="day-badge">${escapeHtml(d.badge)}</span>
          <span class="day-prog-txt">${progLabel}</span>
        </div>
        <div class="day-card-title">${escapeHtml(d.title)}</div>
        <p class="day-card-focus">${escapeHtml(d.focus)}</p>
        <div class="day-words-strip">
          <div class="day-words-head">🎯 透過單字反記憶（點單字直接聽音，不靠羅馬字！）</div>
          <div class="day-word-chips">${wordsHtml}</div>
        </div>
        <div class="day-card-actions">
          <button class="day-btn-main" data-act="start">${d.isDone ? '複習本日圖像課' : (d.specialMode ? '開始隨機抽考驗收' : `開始 Day ${d.day} 課程`)}</button>
          <button class="day-btn-word" data-act="word-quiz">單字反記憶測驗</button>
        </div>
      `;

      card.querySelectorAll('[data-word-jp]').forEach(wb => {
        wb.addEventListener('click', () => window.KanaEngine.speak(wb.dataset.wordJp));
      });
      card.querySelector('[data-act="start"]').addEventListener('click', () => startDayPlanAction(d));
      card.querySelector('[data-act="word-quiz"]').addEventListener('click', () => {
        startWordReverseSession(d.day, `Day ${d.day} 單字反記憶驗收`);
      });

      box.appendChild(card);
    });
  }

  function startDayPlanAction(dayObj) {
    if (dayObj.specialMode === 'day5-blitz') {
      // Day 5：平假名 46 字打散隨機測驗
      const hiraPool = window.KanaEngine.getRandomFlashcardPool('hira-all', 14);
      startQuizOnlySession(hiraPool, 'confusable', 'Day 5 平假名打散隨機總驗收', ['day5-blitz']);
      return;
    }
    const state = window.KanaEngine.getState();
    // 優先進入該天尚未完成的第 1 個子單元；若全完成則合併複習整天假名
    const nextLid = dayObj.lessonIds.find(lid => !state.doneLessons.includes(lid));
    if (nextLid && window.KanaDB.LESSON_BY_ID[nextLid]) {
      startGuidedLesson(window.KanaDB.LESSON_BY_ID[nextLid]);
    } else {
      const combinedChars = dayObj.lessonIds.flatMap(lid => window.KanaDB.LESSON_BY_ID[lid].chars);
      startGuidedMultiLesson(dayObj.lessonIds, `${dayObj.badge} · ${dayObj.title}`, combinedChars, dayObj.focus);
    }
  }

  function renderAllLessonsList(state) {
    const nextLesson = window.KanaEngine.getNextRecommendedLesson();
    const chTabs = $('chapterTabs');
    chTabs.innerHTML = '';
    window.KanaDB.CHAPTERS.forEach((ch, idx) => {
      const doneInCh = ch.lessons.filter(l => state.doneLessons.includes(l.id)).length;
      const btn = document.createElement('button');
      btn.className = 'seg-opt' + (idx === UI.selectedChapterIdx ? ' active' : '');
      btn.textContent = `${ch.title} ${doneInCh}/${ch.lessons.length}`;
      btn.addEventListener('click', () => {
        UI.selectedChapterIdx = idx;
        renderHomeView();
      });
      chTabs.appendChild(btn);
    });

    const activeChapter = window.KanaDB.CHAPTERS[UI.selectedChapterIdx] || window.KanaDB.CHAPTERS[0];
    $('chapterSubtitle').textContent = activeChapter.subtitle;

    const listEl = $('lessonList');
    listEl.innerHTML = '';
    activeChapter.lessons.forEach((lesson) => {
      const globalNum = window.KanaDB.ALL_LESSONS.indexOf(lesson) + 1;
      const isDone = state.doneLessons.includes(lesson.id);
      const isNext = !isDone && lesson.id === nextLesson.id;

      let sumLevel = 0;
      lesson.chars.forEach(c => {
        const card = window.KanaEngine.getCard(c.id);
        if (card) sumLevel += card.level;
      });
      const masteryPct = Math.round((sumLevel / (lesson.chars.length * window.KanaEngine.MAX_LEVEL)) * 100);
      const kanaPreview = lesson.chars.map(c => c.kana).join('  ');

      const rowEl = document.createElement('div');
      rowEl.className = 'ios-list-row' + (isDone ? ' is-done' : '') + (isNext ? ' is-next' : '');
      rowEl.innerHTML = `
        <div class="row-status-badge">${isDone ? ICON_CHECK_SM : globalNum}</div>
        <div class="row-main">
          <div class="row-title-line">
            <span class="row-title">${escapeHtml(lesson.title)}</span>
            ${masteryPct > 0 ? `<span class="row-pct">${masteryPct}%</span>` : ''}
          </div>
          <div class="row-kanas" lang="ja">${escapeHtml(kanaPreview)}</div>
        </div>
        <div class="row-actions">
          <button class="row-pill-quiz" data-action="quiz">測驗</button>
          <button class="row-pill-learn" data-action="learn">${isDone ? '複習' : '學習'}</button>
        </div>
      `;

      rowEl.addEventListener('click', (e) => {
        if (e.target.closest('[data-action="quiz"]')) {
          startQuizOnlySession(lesson.chars, 'lesson', `${lesson.title} 測驗`, [lesson.id]);
          return;
        }
        startGuidedLesson(lesson);
      });

      listEl.appendChild(rowEl);
    });
  }

  // ==================== 隨機抽認翻面閃卡 (Flashcard Deck) ====================
  function openFlashcardModal(poolMode = 'learned') {
    window.KanaEngine.stopSpeech();
    $('flashcardOverlay').classList.remove('hidden');
    $('flashPoolTabs').querySelectorAll('[data-fpool]').forEach(b => {
      b.classList.toggle('active', b.dataset.fpool === poolMode);
    });
    loadFlashDeck(poolMode);
  }

  function closeFlashcardModal() {
    window.KanaEngine.stopSpeech();
    $('flashcardOverlay').classList.add('hidden');
    refreshAllViews();
  }

  function loadFlashDeck(poolMode) {
    UI.flash.poolMode = poolMode;
    UI.flash.deck = window.KanaEngine.getRandomFlashcardPool(poolMode, 15);
    UI.flash.idx = 0;
    window.KanaEngine.preloadLessonAudio(UI.flash.deck.slice(0, 6));
    renderCurrentFlashcard();
  }

  function renderCurrentFlashcard() {
    const f = UI.flash;
    if (f.idx >= f.deck.length) {
      window.KanaEngine.playTone('complete');
      showToast('🎉 太棒了！本輪隨機抽認字卡全部通關！');
      closeFlashcardModal();
      return;
    }

    const item = f.deck[f.idx];
    f.flipped = false;

    const pct = Math.round(((f.idx + 1) / f.deck.length) * 100);
    $('flashProgressBar').style.width = `${pct}%`;
    $('flashStepLabel').textContent = `${f.idx + 1} / ${f.deck.length}`;

    $('flashFrontView').classList.remove('hidden');
    $('flashBackView').classList.add('hidden');
    $('flashActionFront').classList.remove('hidden');
    $('flashActionBack').classList.add('hidden');

    $('flashFrontKana').textContent = item.kana;
    $('flashFrontPicto').classList.add('hidden');
    $('btnFlashPeekPicto').classList.remove('hidden');
  }

  function flipCurrentFlashcard() {
    const f = UI.flash;
    const item = f.deck[f.idx];
    if (!item) return;
    f.flipped = true;

    $('flashFrontView').classList.add('hidden');
    $('flashBackView').classList.remove('hidden');
    $('flashActionFront').classList.add('hidden');
    $('flashActionBack').classList.remove('hidden');

    $('flashBackPicto').innerHTML = window.KanaPictographs.renderSVG(item, true);
    $('flashBackKana').textContent = item.kana;
    $('flashBackRomaji').textContent = item.romaji;
    $('flashBackHook').textContent = item.mnemo ? item.mnemo[0] : (item.lore ? `漢字來源：${item.lore[0]}` : `對應：${item.pair}`);
    $('flashBackWord').innerHTML = formatWordHighlight(item);
    $('flashBackStory').innerHTML = item.mnemo
      ? `${escapeHtml(item.mnemo[1])}${item.lore ? `<br><small style="color:var(--sys-label-2)">字源：源自漢字「${escapeHtml(item.lore[0])}」— ${escapeHtml(item.lore[1])}</small>` : ''}`
      : (item.lore ? `源自漢字「${escapeHtml(item.lore[0])}」：${escapeHtml(item.lore[1])}` : '結合單字發音一起記最牢固！');

    window.KanaEngine.speakItem(item, true);
  }

  function answerFlashcard(isGood) {
    const f = UI.flash;
    const item = f.deck[f.idx];
    if (!item) return;

    window.KanaEngine.recordAnswer(item.id, isGood);
    window.KanaEngine.playTone(isGood ? 'correct' : 'wrong');

    if (!isGood) {
      // 有點卡：排入 3 張後再次抽考，確保當場記熟
      const insertAt = Math.min(f.deck.length, f.idx + 4);
      f.deck.splice(insertAt, 0, item);
    }

    f.idx++;
    renderCurrentFlashcard();
  }

  // ==================== 易混淆特訓與單字反記憶實戰 ====================
  function startConfusableBlitz() {
    const state = window.KanaEngine.getState();
    let pool = window.KanaDB.ITEMS.filter(it => it.confusables.length > 0 && state.cards[it.id]);
    if (pool.length < 6) {
      const classicKanas = ['あ', 'お', 'き', 'さ', 'ち', 'は', 'ほ', 'ま', 'る', 'ろ', 'ぬ', 'め', 'シ', 'ツ', 'ソ', 'ン'];
      pool = classicKanas.map(k => window.KanaDB.BY_KANA[k]).filter(Boolean);
    }
    startQuizOnlySession(pool, 'confusable', '易混淆雙胞胎對決');
  }

  function startWordReverseSession(filterMode, title) {
    clearAutoNextTimer();
    const deck = window.KanaEngine.buildWordReverseDeck(filterMode, 10);
    window.KanaEngine.preloadLessonAudio(deck.map(d => d.target));

    UI.session = {
      mode: 'word-reverse',
      lessonIds: [],
      lesson: null,
      title,
      phase: 'quiz',
      learnChars: [],
      questions: deck,
      qIdx: 0,
      correctFirstTry: 0,
      totalInitialQuestions: deck.length,
      combo: 0,
      answeredCurrent: false
    };

    $('sessionOverlay').classList.remove('hidden');
    $('sessionLearnBody').classList.add('hidden');
    $('sessionResultBody').classList.add('hidden');
    $('sessionQuizBody').classList.remove('hidden');

    renderCurrentQuizQuestion();
  }

  // ==================== 全螢幕圖像記憶微課程 ====================
  function clearAutoNextTimer() {
    if (autoNextTimer) {
      clearTimeout(autoNextTimer);
      autoNextTimer = null;
    }
  }

  function startGuidedLesson(lesson) {
    startGuidedMultiLesson([lesson.id], lesson.title, lesson.chars, lesson.tip);
  }

  function startGuidedMultiLesson(lessonIds, title, chars, tipText) {
    clearAutoNextTimer();
    window.KanaEngine.preloadLessonAudio(chars);

    UI.session = {
      mode: 'lesson',
      lessonIds,
      lesson: lessonIds[0] ? window.KanaDB.LESSON_BY_ID[lessonIds[0]] : null,
      tipText: tipText || null,
      title,
      phase: 'learn',
      learnChars: chars,
      learnIdx: 0,
      questions: [],
      qIdx: 0,
      correctFirstTry: 0,
      totalInitialQuestions: 0,
      combo: 0,
      answeredCurrent: false
    };

    $('sessionOverlay').classList.remove('hidden');
    $('sessionLearnBody').classList.remove('hidden');
    $('sessionQuizBody').classList.add('hidden');
    $('sessionResultBody').classList.add('hidden');

    renderLearnStep();
  }

  function startQuizOnlySession(items, quizMode, title, lessonIds = []) {
    clearAutoNextTimer();
    window.KanaEngine.preloadLessonAudio(items);

    UI.session = {
      mode: quizMode,
      lessonIds: Array.isArray(lessonIds) ? lessonIds : (lessonIds ? [lessonIds] : []),
      lesson: null,
      title,
      phase: 'quiz',
      learnChars: items,
      learnIdx: 0,
      questions: [],
      qIdx: 0,
      correctFirstTry: 0,
      totalInitialQuestions: 0,
      combo: 0,
      answeredCurrent: false
    };

    $('sessionOverlay').classList.remove('hidden');
    $('sessionLearnBody').classList.add('hidden');
    $('sessionResultBody').classList.add('hidden');
    beginQuizPhase(items, quizMode === 'confusable' ? 'confusable' : (quizMode === 'lesson' ? 'lesson' : 'review'));
  }

  function closeSessionOverlay() {
    clearAutoNextTimer();
    window.KanaEngine.stopSpeech();
    if (UI.session && UI.session.phase !== 'result') persistContinuitySnapshot();
    UI.session = null;
    $('sessionOverlay').classList.add('hidden');
    refreshAllViews();
    loadWritePool(UI.writePoolType);
  }

  function renderLearnPictograph(item) {
    const overlayOn = window.KanaEngine.getSettings().pictoOverlay !== false;
    $('encodePictoBox').innerHTML = window.KanaPictographs.renderSVG(item, overlayOn);
    const hasCustom = window.KanaPictographs.hasCustomOverlay(item);
    $('pictoOverlayLabel').textContent = hasCustom
      ? (overlayOn ? '點圖切換：字形重疊 開' : '點圖切換：純看插畫')
      : '結構視覺記憶卡';
  }

  function setLearnBlindMode(isBlind) {
    UI.learnBlindMode = isBlind;
    $('btnLearnModeTrace').classList.toggle('active', !isBlind);
    $('btnLearnModeBlind').classList.toggle('active', isBlind);
    learnPad.clear();
    learnPad.setGhost(!isBlind);
    $('learnTraceVerdict').classList.add('hidden');
    if (isBlind) showToast('遮字默寫模式：邊在心裡唸發音、邊憑記憶寫出來！');
  }

  function renderLearnStep() {
    const s = UI.session;
    if (!s) return;
    const item = s.learnChars[s.learnIdx];
    window.KanaEngine.markIntroduced(item.id);
    $('learnScrollInner').scrollTop = 0;

    const totalSteps = s.learnChars.length * 2;
    const pct = Math.round(((s.learnIdx + 1) / totalSteps) * 100);
    $('sessionProgressBar').style.width = `${pct}%`;
    $('sessionStepLabel').textContent = `${s.learnIdx + 1} / ${s.learnChars.length}`;

    const tipToShow = s.tipText || (s.lesson && s.lesson.tip);
    if (s.learnIdx === 0 && tipToShow) {
      $('lessonTipBanner').textContent = tipToShow;
      $('lessonTipBanner').classList.remove('hidden');
    } else {
      $('lessonTipBanner').classList.add('hidden');
    }

    // 渲染左半「彩色圖像諧音插畫」
    renderLearnPictograph(item);

    // 渲染右半假名與漢字來源
    $('encodeKana').textContent = item.kana;
    $('encodeRomaji').textContent = item.romaji;

    const originLabelEl = $('encodeEtymBox').querySelector('.origin-label');
    if (item.lore) {
      $('encodeKanji').textContent = item.lore[0];
      if (originLabelEl) originLabelEl.textContent = item.script === 'h' ? '漢字草書演化' : '漢字偏旁借字';
    } else {
      $('encodeKanji').textContent = item.pair;
      if (originLabelEl) originLabelEl.textContent = '對應平片假名';
    }
    $('encodePairTag').textContent = item.script === 'h' ? `片假名 ${item.pair}` : `平假名 ${item.pair}`;

    // 王可樂風格圖像諧音金句卡
    if (item.mnemo) {
      $('encodeHarmonicBox').classList.remove('hidden');
      $('encodeHarmonicHook').textContent = `💡 圖像諧音：${item.mnemo[0]}`;
      $('encodeHarmonicStory').textContent = item.mnemo[1];
    } else if (item.set === 'daku') {
      $('encodeHarmonicBox').classList.remove('hidden');
      $('encodeHarmonicHook').textContent = `💡 免背新字形：加點變音 (${item.romaji})`;
      $('encodeHarmonicStory').textContent = '清音右上加兩點「゛」或小圈「゜」，直接沿用原本清音字形！';
    } else {
      $('encodeHarmonicBox').classList.remove('hidden');
      $('encodeHarmonicHook').textContent = `💡 單拍合成拗音：${item.kana} (${item.romaji})`;
      $('encodeHarmonicStory').textContent = 'い段假名＋縮小一半的 ゃ/ゅ/ょ，一口氣連成單一拍發音！';
    }

    $('encodeWordDisplay').innerHTML = formatWordHighlight(item);
    $('learnTraceVerdict').classList.add('hidden');

    let cuesHtml = '';
    if (item.lore) {
      cuesHtml += `<div class="cue-row"><span class="cue-tag">字源脈絡</span><span>${escapeHtml(item.lore[1])}</span></div>`;
    }
    if (item.contrastTip) {
      cuesHtml += `<div class="cue-row warn"><span class="cue-tag">防混關鍵</span><span>${escapeHtml(item.contrastTip)}</span></div>`;
    }
    $('encodeCues').innerHTML = cuesHtml;

    $('btnLearnPrev').disabled = s.learnIdx === 0;
    $('btnLearnNext').textContent = s.learnIdx === s.learnChars.length - 1 ? '進入隨機抽考 →' : '下一個 →';

    // 預設每字先從「① 描寫邊唸」開始
    UI.learnBlindMode = false;
    $('btnLearnModeTrace').classList.add('active');
    $('btnLearnModeBlind').classList.remove('active');

    persistContinuitySnapshot();

    setTimeout(() => {
      learnPad.setTarget(item, true);
    }, 25);

    if (window.KanaEngine.getSettings().autoSpeak) {
      setTimeout(() => {
        if (UI.session && UI.session.phase === 'learn' && UI.session.learnChars[UI.session.learnIdx] === item) {
          window.KanaEngine.speakItem(item, true);
        }
      }, 140);
    }
  }

  function evaluateLearnTrace() {
    if (!UI.session || UI.session.phase !== 'learn') return;
    const item = UI.session.learnChars[UI.session.learnIdx];
    if (!item) return;

    const res = window.KanaPad.recognize(learnPad, item);
    const fb = $('learnTraceVerdict');
    fb.classList.remove('hidden', 'ok', 'retry');

    if (res.empty) {
      fb.classList.add('hidden');
      showToast('請先用手指在格線中寫出假名');
      return;
    }

    if (res.passed) {
      window.KanaEngine.playTone('correct');
      fb.classList.add('ok');
      if (!UI.learnBlindMode) {
        fb.innerHTML = `✓ 描寫準確（契合度 ${res.scorePct}%）！試試點上方<strong>「② 遮字默寫」</strong>挑戰不看底字寫一次！`;
      } else {
        window.KanaEngine.recordAnswer(item.id, true);
        fb.textContent = `🎉 默寫成功（契合度 ${res.scorePct}%）！手眼腦肌肉記憶已建立！`;
      }
    } else {
      window.KanaEngine.playTone('wrong');
      learnPad.setGhost(true);
      fb.classList.add('retry');
      fb.textContent = `位置略偏（契合度 ${res.scorePct}%），已顯示藍色底字供對照再寫一次`;
    }
  }

  // ==================== 階段 B：科學提取測驗與單字反記憶實戰 ====================
  function beginQuizPhase(items, deckMode) {
    const s = UI.session;
    if (!s) return;
    clearAutoNextTimer();
    window.KanaEngine.stopSpeech();
    s.phase = 'quiz';
    s.questions = window.KanaEngine.buildQuizDeck(items, deckMode);
    s.qIdx = 0;
    s.totalInitialQuestions = s.questions.length;
    s.correctFirstTry = 0;
    s.combo = 0;

    $('sessionLearnBody').classList.add('hidden');
    $('sessionResultBody').classList.add('hidden');
    $('sessionQuizBody').classList.remove('hidden');

    renderCurrentQuizQuestion();
  }

  function renderCurrentQuizQuestion() {
    clearAutoNextTimer();
    const s = UI.session;
    if (!s || s.qIdx >= s.questions.length) {
      finishSession();
      return;
    }

    const q = s.questions[s.qIdx];
    s.currentQuestion = q;
    s.answeredCurrent = false;

    const baseOffset = s.mode === 'lesson' ? 50 : 0;
    const span = s.mode === 'lesson' ? 50 : 100;
    const pct = baseOffset + Math.round((s.qIdx / Math.max(1, s.questions.length)) * span);
    $('sessionProgressBar').style.width = `${Math.min(98, pct)}%`;
    $('sessionStepLabel').textContent = `${s.qIdx + 1} / ${s.questions.length}`;

    $('quizFeedbackDrawer').classList.add('hidden');
    $('quizQuickOkBar').classList.add('hidden');
    $('quizHintBox').classList.add('hidden');

    if (s.combo >= 2) {
      $('quizComboPill').textContent = `連續答對 ${s.combo}`;
      $('quizComboPill').classList.remove('hidden');
    } else {
      $('quizComboPill').classList.add('hidden');
    }

    const stim = $('quizStimulusCard');
    const grid = $('quizChoicesGrid');
    grid.innerHTML = '';

    // 專屬模式：無羅馬字真實單字／日本菜單反記憶
    if (s.mode === 'word-reverse') {
      $('btnQuizHint').classList.add('hidden');
      $('quizTypeBadge').textContent = q.target.isMenu ? '日本餐廳菜單實戰 · 無羅馬字認讀' : '透過單字反記憶 · 無羅馬字認讀';
      stim.innerHTML = `
        <div class="q-instruction">不看羅馬拼音，試著唸出這個日文單字並選出意思</div>
        <div class="q-word-box" lang="ja">${escapeHtml(q.target.jp)}</div>
        <button class="ios-pill-btn" id="btnWordReverseListen" style="margin-top: 8px;">🔊 聽真人發音提示</button>
      `;
      stim.querySelector('#btnWordReverseListen').addEventListener('click', () => {
        window.KanaEngine.speak(q.target.jp);
      });

      q.choices.forEach(choice => {
        const btn = document.createElement('button');
        btn.className = 'choice-tile romaji-choice';
        btn.textContent = choice.zh;
        btn.addEventListener('click', () => handleWordReverseSelect(choice, btn));
        grid.appendChild(btn);
      });
      return;
    }

    $('btnQuizHint').classList.remove('hidden');
    const item = q.item;

    if (q.type === 'audio-to-kana') {
      const wordClue = item.word && item.word[2] ? `單字線索：${escapeHtml(item.word[2])}` : '點選按鈕可重播發音';
      $('quizTypeBadge').textContent = q.retried ? '錯題重測 · 聽音直覺選字' : '擺脫羅馬字 · 聽真人發音選假名';
      stim.innerHTML = `
        <div class="q-instruction">聽日語發音，直接反射選出假名</div>
        <button class="q-audio-btn" id="btnStimAudioReplay" aria-label="重播發音">${ICON_SPEAKER_LG}</button>
        <div class="q-word-sub">${wordClue}</div>
      `;
      stim.querySelector('#btnStimAudioReplay').addEventListener('click', () => window.KanaEngine.speakItem(item, true));
      setTimeout(() => window.KanaEngine.speakItem(item, true), 110);
    } else if (q.type === 'word-fill') {
      const [, , zh] = item.word;
      $('quizTypeBadge').textContent = '單字反記憶 · 聽單字補齊假名';
      stim.innerHTML = `
        <div class="q-instruction">聽發音，選出缺少的假名完成「${escapeHtml(zh)}」</div>
        <div class="q-word-box" lang="ja">${escapeHtml(q.wordMasked)}</div>
        <button class="ios-pill-btn" id="btnWordFillReplay" style="margin-top:6px;">🔊 重聽單字</button>
      `;
      stim.querySelector('#btnWordFillReplay').addEventListener('click', () => window.KanaEngine.speakWordOnly(item));
      setTimeout(() => window.KanaEngine.speakWordOnly(item), 110);
    } else if (q.type === 'pair-match') {
      const targetScriptName = item.script === 'h' ? '平假名' : '片假名';
      $('quizTypeBadge').textContent = '平片假名配對 · 同音轉換';
      stim.innerHTML = `
        <div class="q-instruction">選出與下列假名發音相同的「${targetScriptName}」</div>
        <div class="q-giant-kana" lang="ja">${escapeHtml(item.pair)}</div>
      `;
    } else {
      $('quizTypeBadge').textContent = q.retried ? '錯題重測 · 看字反應讀音' : '隨機抽認 · 看字反應讀音';
      stim.innerHTML = `
        <div class="q-instruction">看到這個假名，立刻選出它的發音</div>
        <div class="q-giant-kana" lang="ja">${escapeHtml(item.kana)}</div>
      `;
    }

    const showRomajiOnButton = q.type === 'kana-to-romaji';
    q.choices.forEach(choice => {
      const btn = document.createElement('button');
      btn.className = 'choice-tile' + (showRomajiOnButton ? ' romaji-choice' : '');
      if (!showRomajiOnButton) btn.setAttribute('lang', 'ja');
      btn.textContent = showRomajiOnButton ? choice.romaji : choice.kana;
      btn.addEventListener('click', () => handleChoiceSelect(choice, btn));
      grid.appendChild(btn);
    });

    persistContinuitySnapshot();
  }

  function showQuizEtymologyHint() {
    const s = UI.session;
    if (!s || !s.currentQuestion || !s.currentQuestion.item) return;
    const it = s.currentQuestion.item;
    const box = $('quizHintBox');
    box.innerHTML = `
      <div style="display:flex; align-items:center; gap:12px;">
        <div style="width:76px; height:76px; flex-shrink:0;">${window.KanaPictographs.renderSVG(it, false)}</div>
        <div>
          <strong style="color:var(--harmonic-title);">${escapeHtml(it.mnemo ? it.mnemo[0] : (it.lore ? `漢字「${it.lore[0]}」` : it.pair))}</strong>
          <div style="font-size:12.5px; margin-top:2px;">${escapeHtml(it.mnemo ? it.mnemo[1] : (it.lore ? it.lore[1] : ''))}</div>
        </div>
      </div>
    `;
    box.classList.remove('hidden');
    $('btnQuizHint').classList.add('hidden');
  }

  function handleWordReverseSelect(chosenWord, btnEl) {
    const s = UI.session;
    if (!s || s.answeredCurrent) return;
    s.answeredCurrent = true;

    const q = s.currentQuestion;
    const target = q.target;
    const isCorrect = chosenWord.jp === target.jp;
    const autoNext = window.KanaEngine.getSettings().autoAdvanceQuiz !== false;

    Array.from($('quizChoicesGrid').children).forEach((b, idx) => {
      const c = q.choices[idx];
      if (c.jp === target.jp) b.classList.add('correct');
      else if (b === btnEl && !isCorrect) b.classList.add('wrong');
      b.disabled = true;
    });

    // 將單字中每個已收錄假名記錄一次提取練習
    Array.from(target.jp).forEach(ch => {
      const kItem = window.KanaDB.BY_KANA[ch];
      if (kItem) window.KanaEngine.recordAnswer(kItem.id, isCorrect);
    });

    window.KanaEngine.playTone(isCorrect ? 'correct' : 'wrong');
    setTimeout(() => window.KanaEngine.speak(target.jp), 100);

    if (isCorrect) {
      if (!q.retried) s.correctFirstTry++;
      s.combo++;
      if (autoNext) {
        $('quizQuickOkText').textContent = `✓ 看懂了！ ${target.jp} (${target.rom}) ＝ ${target.zh}`;
        $('quizQuickOkBar').classList.remove('hidden');
        autoNextTimer = setTimeout(() => nextQuizStep(), 1200);
      } else {
        const drawer = $('quizFeedbackDrawer');
        drawer.classList.remove('hidden', 'is-ok', 'is-bad');
        drawer.classList.add('is-ok');
        $('fbTitle').textContent = `✓ ${target.jp} ＝ ${target.zh}`;
        $('fbDetail').textContent = `發音：${target.rom}`;
      }
    } else {
      s.combo = 0;
      const drawer = $('quizFeedbackDrawer');
      drawer.classList.remove('hidden', 'is-ok', 'is-bad');
      drawer.classList.add('is-bad');
      $('fbTitle').textContent = `${target.jp} (${target.rom}) 是「${target.zh}」`;
      const breakdown = Array.from(target.jp).map(ch => {
        const ki = window.KanaDB.BY_KANA[ch];
        return ki ? `${ch}(${ki.romaji})` : ch;
      }).join(' ＋ ');
      $('fbDetail').innerHTML = `逐字拆解：<strong>${escapeHtml(breakdown)}</strong>`;
      if (!q.retried) {
        s.questions.push({ ...q, choices: q.choices.slice().sort(() => Math.random() - 0.5), retried: true });
      }
    }
  }

  function handleChoiceSelect(chosenItem, btnEl) {
    const s = UI.session;
    if (!s || s.answeredCurrent) return;
    s.answeredCurrent = true;

    const q = s.currentQuestion;
    const target = q.item;
    const isCorrect = chosenItem.id === target.id;
    const showRomajiOnButton = q.type === 'kana-to-romaji';
    const autoNext = window.KanaEngine.getSettings().autoAdvanceQuiz !== false;

    Array.from($('quizChoicesGrid').children).forEach((b, idx) => {
      const cItem = q.choices[idx];
      if (cItem.id === target.id) b.classList.add('correct');
      else if (b === btnEl && !isCorrect) b.classList.add('wrong');
      b.disabled = true;
    });

    window.KanaEngine.recordAnswer(target.id, isCorrect);
    window.KanaEngine.playTone(isCorrect ? 'correct' : 'wrong');
    $('btnQuizHint').classList.add('hidden');
    $('quizHintBox').classList.add('hidden');

    if (isCorrect) {
      if (!q.retried) s.correctFirstTry++;
      s.combo++;
      if (autoNext) {
        setTimeout(() => window.KanaEngine.speakKanaOnly(target), 80);
        const hookTxt = target.mnemo ? ` · ${target.mnemo[0]}` : '';
        $('quizQuickOkText').textContent = `✓ 正確！ ${target.kana} (${target.romaji})${hookTxt}`;
        $('quizQuickOkBar').classList.remove('hidden');
        autoNextTimer = setTimeout(() => nextQuizStep(), 1080);
      } else {
        setTimeout(() => window.KanaEngine.speakItem(target, true), 120);
        const drawer = $('quizFeedbackDrawer');
        drawer.classList.remove('hidden', 'is-ok', 'is-bad');
        drawer.classList.add('is-ok');
        $('fbTitle').textContent = `正確 · ${target.kana} (${target.romaji})`;
        $('fbDetail').innerHTML = formatWordHighlight(target);
      }
    } else {
      s.combo = 0;
      setTimeout(() => window.KanaEngine.speakItem(target, true), 140);
      const drawer = $('quizFeedbackDrawer');
      drawer.classList.remove('hidden', 'is-ok', 'is-bad');
      drawer.classList.add('is-bad');
      const wrongLabel = showRomajiOnButton
        ? `${chosenItem.romaji}（${chosenItem.kana}）`
        : `${chosenItem.kana}（${chosenItem.romaji}）`;
      $('fbTitle').textContent = `正解為「${target.kana} (${target.romaji})」`;

      let fixHtml = `
        <div style="display:flex; align-items:center; gap:11px; margin-top:4px;">
          <div style="width:72px; height:72px; flex-shrink:0;">${window.KanaPictographs.renderSVG(target, true)}</div>
          <div>
            <div>剛才選了 <strong>${escapeHtml(wrongLabel)}</strong></div>
            ${target.mnemo ? `<div style="color:var(--harmonic-title); font-weight:700;">💡 ${escapeHtml(target.mnemo[0])}</div>` : ''}
            <div style="font-size:12.5px;">${escapeHtml(target.contrastTip || (target.mnemo ? target.mnemo[1] : ''))}</div>
          </div>
        </div>
      `;
      $('fbDetail').innerHTML = fixHtml;
      $('btnQuizContinue').textContent = '記住畫面了，繼續';

      if (!q.retried) {
        s.questions.push({ ...q, choices: q.choices.slice().sort(() => Math.random() - 0.5), retried: true });
      }
    }

    persistContinuitySnapshot();
  }

  function nextQuizStep() {
    clearAutoNextTimer();
    const s = UI.session;
    if (!s) return;
    window.KanaEngine.stopSpeech();
    s.qIdx++;
    renderCurrentQuizQuestion();
  }

  function finishSession() {
    clearAutoNextTimer();
    const s = UI.session;
    if (!s) return;
    window.KanaEngine.stopSpeech();
    s.phase = 'result';

    window.KanaEngine.clearContinuitySession();
    if (Array.isArray(s.lessonIds) && s.lessonIds.length) {
      s.lessonIds.forEach(lid => window.KanaEngine.markLessonComplete(lid));
    } else if (s.lesson) {
      window.KanaEngine.markLessonComplete(s.lesson.id);
    }
    window.KanaEngine.playTone('complete');

    $('sessionProgressBar').style.width = '100%';
    $('sessionStepLabel').textContent = '完成';
    $('sessionLearnBody').classList.add('hidden');
    $('sessionQuizBody').classList.add('hidden');
    $('sessionResultBody').classList.remove('hidden');

    const acc = s.totalInitialQuestions > 0
      ? Math.round((s.correctFirstTry / s.totalInitialQuestions) * 100)
      : 100;

    $('resultEmoji').innerHTML = ICON_CHECK_LG;
    $('resultHeadline').textContent = `完成「${s.title}」`;
    $('resultSubtitle').textContent = '圖像記憶與測驗紀錄已寫入艾賓浩斯長期排程';
    $('resAccVal').textContent = `${acc}%`;

    if (s.mode === 'word-reverse') {
      $('resCountVal').textContent = `${s.totalInitialQuestions} 詞`;
      $('resultCharsList').innerHTML = s.questions
        .filter(q => !q.retried)
        .map(q => `<span class="char-chip" lang="ja">${escapeHtml(q.target.jp)}<small>${escapeHtml(q.target.zh)}</small></span>`)
        .join('');
    } else {
      const uniqueItems = Array.from(new Set(s.learnChars));
      $('resCountVal').textContent = `${uniqueItems.length} 字`;
      $('resultCharsList').innerHTML = uniqueItems.map(it => {
        const c = window.KanaEngine.getCard(it.id);
        const lv = c ? c.level : 1;
        return `<span class="char-chip" lang="ja">${escapeHtml(it.kana)}<small>Lv.${lv}</small></span>`;
      }).join('');
    }
  }

  // ==================== TAB 2：五十音圖＋遮拼音自測＋促音長音專區 ====================
  function renderGojuonChart() {
    const container = $('gojuonGrid');
    container.innerHTML = '';

    // 促音 (っ/ッ) 與長音 (ー) 專區（NativeCamp 2.5 完整收錄）
    if (UI.chartSet === 'rules') {
      $('chartLegendBar').classList.add('hidden');
      window.KanaDB.SPECIAL_RULES.forEach(rule => {
        const card = document.createElement('div');
        card.className = 'rule-card';
        const exHtml = rule.examples.map(ex => `
          <button class="rule-ex-btn" data-rule-jp="${escapeHtml(ex.jp)}">
            <strong lang="ja">🔊 ${escapeHtml(ex.jp)}</strong>
            <span>${escapeHtml(ex.rom)} · ${escapeHtml(ex.zh)}</span>
          </button>
        `).join('');
        card.innerHTML = `
          <span class="rule-symbol-badge" lang="ja">${escapeHtml(rule.symbol)}</span>
          <div class="rule-title">${escapeHtml(rule.title)}</div>
          <p class="rule-desc">${escapeHtml(rule.desc)}</p>
          <div class="rule-ex-grid">${exHtml}</div>
        `;
        card.querySelectorAll('[data-rule-jp]').forEach(b => {
          b.addEventListener('click', () => window.KanaEngine.speak(b.dataset.ruleJp));
        });
        container.appendChild(card);
      });
      return;
    }

    $('chartLegendBar').classList.remove('hidden');
    const rows = window.KanaDB.ROWS[UI.chartSet];
    const isYoon = UI.chartSet === 'yoon';
    container.classList.toggle('mask-romaji', !!window.KanaEngine.getSettings().hideChartRomaji);

    rows.forEach(([rowLabel, cells]) => {
      const rowBlock = document.createElement('div');
      rowBlock.className = 'gojuon-row-block';

      const rowItems = [];
      const rowCellMap = new Map();

      const head = document.createElement('div');
      head.className = 'gojuon-row-head';
      head.innerHTML = `
        <span class="gojuon-row-label">${escapeHtml(rowLabel)}</span>
        <button class="row-play-btn" type="button">▶ 整行連播</button>
      `;

      const subGrid = document.createElement('div');
      subGrid.className = 'gojuon-grid' + (isYoon ? ' cols-3' : '');

      cells.forEach(cell => {
        if (!cell) {
          const empty = document.createElement('div');
          empty.className = 'kana-cell empty';
          subGrid.appendChild(empty);
          return;
        }
        const kana = UI.chartScript === 'h' ? cell[0] : cell[1];
        const item = window.KanaDB.BY_KANA[kana];
        if (!item) return;

        rowItems.push(item);

        const card = window.KanaEngine.getCard(item.id);
        let stageCls = '';
        if (card) {
          if (card.level <= 2) stageCls = ' stage-1';
          else if (card.level <= 4) stageCls = ' stage-2';
          else stageCls = ' stage-3';
        }

        const btn = document.createElement('button');
        btn.className = 'kana-cell' + stageCls;
        btn.innerHTML = `
          ${item.lore ? `<span class="cell-etym">${escapeHtml(item.lore[0])}</span>` : ''}
          <span class="cell-k" lang="ja">${escapeHtml(item.kana)}</span>
          <span class="cell-r">${escapeHtml(item.romaji)}</span>
          <span class="cell-dot"></span>
        `;
        btn.addEventListener('click', () => openKanaDetailSheet(item));
        subGrid.appendChild(btn);
        rowCellMap.set(item.id, btn);
      });

      head.querySelector('.row-play-btn').addEventListener('click', () => {
        document.querySelectorAll('.kana-cell.is-playing-cell').forEach(el => el.classList.remove('is-playing-cell'));
        window.KanaEngine.speakSequence(rowItems, (curItem) => {
          document.querySelectorAll('.kana-cell.is-playing-cell').forEach(el => el.classList.remove('is-playing-cell'));
          if (curItem && rowCellMap.has(curItem.id)) {
            rowCellMap.get(curItem.id).classList.add('is-playing-cell');
          }
        });
      });

      rowBlock.appendChild(head);
      rowBlock.appendChild(subGrid);
      container.appendChild(rowBlock);
    });
  }

  function openKanaDetailSheet(item) {
    window.KanaEngine.speakItem(item, true);
    const card = window.KanaEngine.getCard(item.id);
    const lvLabel = !card ? '尚未學習' : `記憶階段 Lv.${card.level} / 6 · 答對 ${card.ok} 次`;

    let confHtml = '';
    if (item.confusables && item.confusables.length) {
      const pills = item.confusables.map(ck => {
        const twin = window.KanaDB.BY_KANA[ck];
        if (!twin) return '';
        return `<button class="cand-pill" data-twin="${escapeHtml(twin.kana)}" lang="ja">${escapeHtml(twin.kana)} (${escapeHtml(twin.romaji)})</button>`;
      }).join('');
      confHtml = `
        <div style="background: var(--sys-orange-soft); border-radius: 14px; padding: 12px 14px; margin-bottom: 14px; font-size: 13px; line-height: 1.5;">
          <div><strong>易混淆字形對比：</strong>${escapeHtml(item.contrastTip || '留意筆畫收尾差異')}</div>
          <div class="verdict-cands">${pills}</div>
        </div>
      `;
    }

    const box = $('detailSheetContent');
    box.innerHTML = `
      <div style="padding-right: 36px; margin-bottom: 6px;">
        <span class="ios-eyebrow">${escapeHtml(lvLabel)}</span>
        <div style="font-size: 13px; color: var(--sys-label-2);">對應平片假名：<strong lang="ja">${escapeHtml(item.pair)}</strong></div>
      </div>

      <div class="sheet-font-compare">
        <div style="width:112px; height:112px;">${window.KanaPictographs.renderSVG(item, true)}</div>
        <button class="font-box" data-speak-kana="1">
          <span class="f-label">黑體（招牌）</span>
          <span class="f-gothic" lang="ja">${escapeHtml(item.kana)}</span>
        </button>
        <button class="font-box" data-speak-kana="1">
          <span class="f-label">明體（菜單）</span>
          <span class="f-mincho" lang="ja">${escapeHtml(item.kana)}</span>
        </button>
      </div>

      ${item.mnemo ? `
        <div class="harmonic-mnemo-box">
          <div class="harmonic-hook">💡 圖像諧音：${escapeHtml(item.mnemo[0])}</div>
          <div class="harmonic-story">${escapeHtml(item.mnemo[1])}</div>
        </div>
      ` : ''}

      <div class="audio-split-bar" style="margin-bottom: 12px;">
        <button class="ios-audio-main" id="btnSheetWordOnly" title="單獨聽單字發音">
          <div class="audio-icon-circle">${ICON_SPEAKER_SM}</div>
          <div class="audio-word-body">
            <strong>${escapeHtml(item.romaji)}</strong> · ${formatWordHighlight(item)}
          </div>
        </button>
        <button class="audio-seq-btn" id="btnSheetSpeak">連讀</button>
      </div>

      <div class="ios-spec-list">
        ${item.lore ? `<div class="cue-row"><span class="cue-tag">漢字字源</span><span>源自「<strong>${escapeHtml(item.lore[0])}</strong>」：${escapeHtml(item.lore[1])}</span></div>` : ''}
      </div>
      ${confHtml}

      <button class="ios-btn-primary" id="btnSheetGoWrite">
        前往手寫練習描寫 → 默寫「${escapeHtml(item.kana)}」
      </button>
    `;

    box.querySelectorAll('[data-speak-kana]').forEach(b => {
      b.addEventListener('click', () => window.KanaEngine.speakKanaOnly(item));
    });
    box.querySelector('#btnSheetWordOnly').addEventListener('click', () => {
      if (item.word && item.word[0]) window.KanaEngine.speakWordOnly(item);
      else window.KanaEngine.speakKanaOnly(item);
    });
    box.querySelector('#btnSheetSpeak').addEventListener('click', () => window.KanaEngine.speakItem(item, true));
    box.querySelectorAll('[data-twin]').forEach(b => {
      b.addEventListener('click', () => {
        const twin = window.KanaDB.BY_KANA[b.dataset.twin];
        if (twin) openKanaDetailSheet(twin);
      });
    });
    box.querySelector('#btnSheetGoWrite').addEventListener('click', () => {
      closeDetailSheet();
      UI.writeList = [item, ...window.KanaDB.ITEMS.filter(x => x.script === item.script && x.set === item.set && x.id !== item.id)];
      UI.writeIdx = 0;
      switchTab('write');
      renderDojoCurrent();
    });

    $('detailSheetBackdrop').classList.remove('hidden');
  }

  function closeDetailSheet() {
    window.KanaEngine.stopSpeech();
    $('detailSheetBackdrop').classList.add('hidden');
  }

  // ==================== TAB 3：手寫工作坊（① 描寫 → ② 默寫 → ③ 核對） ====================
  function loadWritePool(poolType) {
    UI.writePoolType = poolType;
    if (poolType === 'current') {
      const activeDay = window.KanaEngine.getActiveSevenDayItem();
      const chars = activeDay.lessonIds.flatMap(lid => (window.KanaDB.LESSON_BY_ID[lid] ? window.KanaDB.LESSON_BY_ID[lid].chars : []));
      UI.writeList = chars.length ? chars : window.KanaEngine.getNextRecommendedLesson().chars.slice();
    } else if (poolType === 'h-base') {
      UI.writeList = window.KanaDB.ITEMS.filter(it => it.script === 'h' && it.set === 'base');
    } else if (poolType === 'k-base') {
      UI.writeList = window.KanaDB.ITEMS.filter(it => it.script === 'k' && it.set === 'base');
    } else if (poolType === 'confuse') {
      const classic = ['あ', 'お', 'き', 'さ', 'ち', 'は', 'ほ', 'ま', 'る', 'ろ', 'ぬ', 'め', 'シ', 'ツ', 'ソ', 'ン', 'ク', 'ワ', 'タ'];
      UI.writeList = classic.map(k => window.KanaDB.BY_KANA[k]).filter(Boolean);
    }
    UI.writeIdx = 0;
    window.KanaEngine.preloadLessonAudio(UI.writeList.slice(0, 6));
    renderDojoCurrent();
  }

  function setWriteBlindMode(isBlind) {
    UI.writeBlindMode = isBlind;
    $('btnModeTrace').classList.toggle('active', !isBlind);
    $('btnModeBlind').classList.toggle('active', isBlind);
    dojoPad.clear();
    dojoPad.setGhost(!isBlind);
    $('dojoVerdict').classList.add('hidden');
  }

  function renderDojoCurrent() {
    if (!UI.writeList.length) return;
    const item = UI.writeList[UI.writeIdx];
    $('writeRomaji').textContent = item.romaji;
    $('writeWordInfo').textContent = item.word && item.word[0]
      ? `${item.word[0]} · ${item.word[2]}`
      : (item.script === 'h' ? '平假名' : '片假名');
    $('dojoEtymHint').textContent = item.mnemo ? `口訣：${item.mnemo[0]}` : (item.lore ? `字源：${item.lore[0]}` : `對應：${item.pair}`);
    $('writePosText').textContent = `${UI.writeIdx + 1} / ${UI.writeList.length}`;
    $('dojoVerdict').classList.add('hidden');

    dojoPad.setTarget(item, !UI.writeBlindMode);
  }

  function evaluateDojoWriting() {
    const item = UI.writeList[UI.writeIdx];
    if (!item) return;

    const res = window.KanaPad.recognize(dojoPad, item);
    const box = $('dojoVerdict');
    box.classList.remove('hidden', 'ok', 'retry');

    if (res.empty) {
      box.classList.add('hidden');
      showToast('請先用手指在畫布中寫出假名');
      return;
    }

    const strokeNote = (res.expectedStrokes && res.strokeCount !== res.expectedStrokes)
      ? `（標準筆順為 ${res.expectedStrokes} 畫，目前為 ${res.strokeCount} 畫）`
      : `（${res.strokeCount} 畫筆順吻合）`;

    if (res.passed) {
      window.KanaEngine.recordAnswer(item.id, true);
      window.KanaEngine.playTone('correct');
      setTimeout(() => window.KanaEngine.speakItem(item, true), 140);
      dojoPad.setGhost(true);
      box.classList.add('ok');

      if (!UI.writeBlindMode) {
        box.innerHTML = `
          <div><strong>✓ 描寫通過（契合度 ${res.scorePct}%）</strong> ${escapeHtml(strokeNote)}</div>
          <div style="margin-top: 8px; display: flex; gap: 14px;">
            <button class="ios-text-btn" id="btnSwitchToBlindNow">進階挑戰：遮住底字默寫 1 次 →</button>
            <button class="ios-text-btn muted" id="btnVerdictNext">下一字</button>
          </div>
        `;
        box.querySelector('#btnSwitchToBlindNow').addEventListener('click', () => setWriteBlindMode(true));
        box.querySelector('#btnVerdictNext').addEventListener('click', () => {
          UI.writeIdx = (UI.writeIdx + 1) % UI.writeList.length;
          renderDojoCurrent();
        });
      } else {
        box.innerHTML = `
          <div><strong>🎉 默寫核對成功（契合度 ${res.scorePct}%）！</strong> ${escapeHtml(strokeNote)}</div>
          <div style="margin-top: 8px;">
            <button class="ios-text-btn" id="btnVerdictNext">太強了！繼續下一字 →</button>
          </div>
        `;
        box.querySelector('#btnVerdictNext').addEventListener('click', () => {
          setWriteBlindMode(false);
          UI.writeIdx = (UI.writeIdx + 1) % UI.writeList.length;
          renderDojoCurrent();
        });
      }
    } else {
      window.KanaEngine.playTone('wrong');
      dojoPad.setGhost(true);
      box.classList.add('retry');

      const topGuess = res.best && res.best.item.id !== item.id
        ? `筆跡較接近「<strong lang="ja">${escapeHtml(res.best.item.kana)} (${escapeHtml(res.best.item.romaji)})</strong>」`
        : '字形比例稍微偏移';
      const tip = item.contrastTip ? `<div style="margin-top: 4px;">提示：${escapeHtml(item.contrastTip)}</div>` : '';
      const candsHtml = res.top3.map(r =>
        `<span class="cand-pill" lang="ja">${escapeHtml(r.item.kana)} ${Math.round(Math.min(99, r.score * 124))}%</span>`
      ).join('');

      box.innerHTML = `
        <div>${topGuess} ${escapeHtml(strokeNote)}</div>
        ${tip}
        <div class="verdict-cands">${candsHtml}</div>
        <div style="margin-top: 10px; display: flex; gap: 14px;">
          <button class="ios-text-btn" id="btnRetryWrite">清除重寫</button>
          <button class="ios-text-btn muted" id="btnForcePass">標記為通過</button>
        </div>
      `;
      box.querySelector('#btnRetryWrite').addEventListener('click', () => {
        dojoPad.clear();
        dojoPad.setGhost(!UI.writeBlindMode);
        box.classList.add('hidden');
      });
      box.querySelector('#btnForcePass').addEventListener('click', () => {
        window.KanaEngine.recordAnswer(item.id, true);
        UI.writeIdx = (UI.writeIdx + 1) % UI.writeList.length;
        renderDojoCurrent();
        showToast('已記錄通過');
      });
    }
  }

  // ==================== TAB 4：進度統計 ====================
  function renderStatsView() {
    const stats = window.KanaEngine.getOverviewStats();
    const settings = window.KanaEngine.getSettings();

    $('statLearnedTotal').textContent = stats.learnedCount;
    $('statAccTotal').textContent = stats.accuracy !== null ? `${stats.accuracy}%` : '--%';
    $('statReviewsTotal').textContent = stats.totalReviews;

    if (settings.reminderEnabled) {
      $('statsReminderSummary').innerHTML = `已開啟每日 <strong>${escapeHtml(settings.reminderTime || '21:00')}</strong> 練習提醒。點擊右上角可調整時段或加入手機行事曆雙保險。`;
    } else {
      $('statsReminderSummary').textContent = '尚未開啟每日提醒。設定固定練習時段可大幅提升長期記憶留存率。';
    }

    const maxBase = Math.max(1, stats.learnedCount);
    const stages = [
      { label: '初識 (10分)', count: stats.stageNew, cls: '' },
      { label: '短期 (1天)', count: stats.stageShort, cls: 'indigo' },
      { label: '鞏固 (3-7天)', count: stats.stageMid, cls: 'indigo' },
      { label: '長期 (21天+)', count: stats.stageLong, cls: 'green' }
    ];

    $('memoryStageBars').innerHTML = stages.map(st => {
      const w = stats.learnedCount > 0 ? Math.round((st.count / maxBase) * 100) : 0;
      return `
        <div class="mem-row">
          <span>${st.label}</span>
          <div class="ios-track"><div class="ios-fill ${st.cls}" style="width:${w}%"></div></div>
          <strong>${st.count} 字</strong>
        </div>
      `;
    }).join('');

    const weakBox = $('weakListContainer');
    if (stats.weakItems.length === 0) {
      weakBox.innerHTML = `<span class="ios-caption">完成單元測驗後，系統將自動標記需要強化的假名。</span>`;
    } else {
      weakBox.innerHTML = '';
      stats.weakItems.slice(0, 8).forEach(({ item, card }) => {
        const btn = document.createElement('button');
        btn.className = 'weak-chip';
        btn.innerHTML = `
          <span class="wk" lang="ja">${escapeHtml(item.kana)}</span>
          <span class="wr">${escapeHtml(item.romaji)} · Lv.${card.level}</span>
        `;
        btn.addEventListener('click', () => openKanaDetailSheet(item));
        weakBox.appendChild(btn);
      });
    }
  }
})();
