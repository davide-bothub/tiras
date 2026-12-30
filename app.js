(() => {
  'use strict';

  const STORAGE_KEY = 'tiras_pwa_v1';
  const TARGET_SCORE = 150;
  const MAX_HISTORY = 50;
  const DEFAULT_BEARD_DAYS = 5;

  const MONTHS_TR = [
    'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
    'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'
  ];

  // DOM elemanları
  const replaceAlert = document.getElementById('replaceAlert');
  const scoreValue = document.getElementById('scoreValue');
  const progressTrack = document.getElementById('progressTrack');
  const progressFill = document.getElementById('progressFill');
  const remainingText = document.getElementById('remainingText');
  const lastShaveText = document.getElementById('lastShaveText');
  const shaveBtn = document.getElementById('shaveBtn');
  const undoBtn = document.getElementById('undoBtn');
  const pastShaveBtn = document.getElementById('pastShaveBtn');
  const manualScoreBtn = document.getElementById('manualScoreBtn');
  const changeBladeBtn = document.getElementById('changeBladeBtn');
  const exportBtn = document.getElementById('exportBtn');
  const importBtn = document.getElementById('importBtn');
  const importFileInput = document.getElementById('importFileInput');
  const toastEl = document.getElementById('toast');

  // Modallar
  const firstShaveModal = document.getElementById('firstShaveModal');
  const firstBeardDaysInput = document.getElementById('firstBeardDaysInput');
  const firstShaveError = document.getElementById('firstShaveError');
  const confirmFirstShaveBtn = document.getElementById('confirmFirstShaveBtn');

  const pastShaveModal = document.getElementById('pastShaveModal');
  const pastDateInput = document.getElementById('pastDateInput');
  const pastBeardDaysGroup = document.getElementById('pastBeardDaysGroup');
  const pastBeardDaysInput = document.getElementById('pastBeardDaysInput');
  const pastPreviewText = document.getElementById('pastPreviewText');
  const pastShaveError = document.getElementById('pastShaveError');
  const confirmPastShaveBtn = document.getElementById('confirmPastShaveBtn');

  const manualScoreModal = document.getElementById('manualScoreModal');
  const manualScoreInput = document.getElementById('manualScoreInput');
  const manualScoreError = document.getElementById('manualScoreError');
  const confirmManualScoreBtn = document.getElementById('confirmManualScoreBtn');

  const changeBladeModal = document.getElementById('changeBladeModal');
  const confirmChangeBladeBtn = document.getElementById('confirmChangeBladeBtn');

  let toastTimer = null;

  // Tarih yardımcıları (saat dilimi / yaz saati kayması olmadan takvim günü hesabı)
  function getTodayStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function isValidDateStr(str) {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      return false;
    }
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  }

  function toUtcDayMs(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }

  function diffCalendarDays(fromStr, toStr) {
    const msPerDay = 86400000;
    return Math.round((toUtcDayMs(toStr) - toUtcDayMs(fromStr)) / msPerDay);
  }

  function calculatePointsForDate(lastDateStr, targetDateStr) {
    const diff = diffCalendarDays(lastDateStr, targetDateStr);
    return diff <= 0 ? 1 : diff;
  }

  function formatDateTurkish(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const base = `${d} ${MONTHS_TR[m - 1]} ${y}`;
    const today = getTodayStr();
    const diff = diffCalendarDays(dateStr, today);

    if (diff === 0) return `${base} (Bugün)`;
    if (diff === 1) return `${base} (Dün)`;
    if (diff > 1) return `${base} (${diff} gün önce)`;
    return base;
  }

  // Durum yönetimi
  function createDefaultState() {
    return {
      score: 0,
      lastShaveDate: null,
      history: []
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);

      const score = Number.isInteger(parsed.score) && parsed.score >= 0 ? parsed.score : 0;
      const lastShaveDate = isValidDateStr(parsed.lastShaveDate) ? parsed.lastShaveDate : null;
      const history = Array.isArray(parsed.history)
        ? parsed.history
            .filter(
              (item) =>
                item &&
                Number.isInteger(item.score) &&
                item.score >= 0 &&
                (item.lastShaveDate === null || isValidDateStr(item.lastShaveDate))
            )
            .slice(-MAX_HISTORY)
        : [];

      return { score, lastShaveDate, history };
    } catch {
      return createDefaultState();
    }
  }

  let state = loadState();

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function pushUndoSnapshot() {
    state.history.push({
      score: state.score,
      lastShaveDate: state.lastShaveDate
    });
    if (state.history.length > MAX_HISTORY) {
      state.history.shift();
    }
  }

  // Arayüz yardımcıları
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2400);
  }

  function openModal(modal) {
    modal.classList.remove('hidden');
  }

  function closeAllModals() {
    [firstShaveModal, pastShaveModal, manualScoreModal, changeBladeModal].forEach((m) => {
      m.classList.add('hidden');
    });
  }

  function render() {
    const score = state.score;
    const reachedLimit = score >= TARGET_SCORE;
    const percent = Math.min(100, Math.round((score / TARGET_SCORE) * 100));

    scoreValue.textContent = String(score);
    progressFill.style.width = `${percent}%`;
    progressFill.classList.toggle('limit-reached', reachedLimit);
    progressTrack.setAttribute('aria-valuenow', String(Math.min(score, TARGET_SCORE)));

    replaceAlert.classList.toggle('hidden', !reachedLimit);

    if (reachedLimit) {
      const over = score - TARGET_SCORE;
      remainingText.textContent = over === 0 ? 'Hedef doldu' : `Hedef ${over} puan aşıldı`;
    } else {
      remainingText.textContent = `Kalan: ${TARGET_SCORE - score} puan`;
    }

    if (state.lastShaveDate) {
      lastShaveText.textContent = formatDateTurkish(state.lastShaveDate);
      const todayPoints = calculatePointsForDate(state.lastShaveDate, getTodayStr());
      shaveBtn.textContent = `Tıraş oldum (+${todayPoints})`;
    } else {
      lastShaveText.textContent = 'Henüz kayıt yok';
      shaveBtn.textContent = 'Tıraş oldum';
    }

    undoBtn.disabled = state.history.length === 0;
  }

  // Ana tıraş işlemi
  shaveBtn.addEventListener('click', () => {
    if (!state.lastShaveDate) {
      firstBeardDaysInput.value = String(DEFAULT_BEARD_DAYS);
      firstShaveError.classList.add('hidden');
      openModal(firstShaveModal);
      firstBeardDaysInput.focus();
      firstBeardDaysInput.select();
      return;
    }

    const today = getTodayStr();
    const points = calculatePointsForDate(state.lastShaveDate, today);

    pushUndoSnapshot();
    state.score += points;
    state.lastShaveDate = today;
    saveState();
    render();
    showToast(`+${points} puan eklendi`);
  });

  // İlk tıraş onayı
  confirmFirstShaveBtn.addEventListener('click', () => {
    const val = Number(firstBeardDaysInput.value);
    if (!Number.isInteger(val) || val < 1 || val > 365) {
      firstShaveError.textContent = '1 ile 365 arasında bir tam sayı gir.';
      firstShaveError.classList.remove('hidden');
      return;
    }

    pushUndoSnapshot();
    state.score += val;
    state.lastShaveDate = getTodayStr();
    saveState();
    closeAllModals();
    render();
    showToast(`+${val} puan eklendi`);
  });

  // Son işlemi geri al
  undoBtn.addEventListener('click', () => {
    if (state.history.length === 0) return;
    const prev = state.history.pop();
    state.score = prev.score;
    state.lastShaveDate = prev.lastShaveDate;
    saveState();
    render();
    showToast('Son işlem geri alındı');
  });

  // Geçmiş tarihli tıraş ekle
  function updatePastPreview() {
    pastShaveError.classList.add('hidden');
    const selected = pastDateInput.value;
    const today = getTodayStr();

    if (!isValidDateStr(selected)) {
      pastPreviewText.textContent = 'Bir tarih seç.';
      return;
    }
    if (selected > today) {
      pastPreviewText.textContent = '';
      pastShaveError.textContent = 'Gelecek tarihli tıraş eklenemez.';
      pastShaveError.classList.remove('hidden');
      return;
    }
    if (state.lastShaveDate && selected < state.lastShaveDate) {
      pastPreviewText.textContent = '';
      pastShaveError.textContent = 'Son tıraş tarihinden daha eski bir tarih seçilemez.';
      pastShaveError.classList.remove('hidden');
      return;
    }

    if (state.lastShaveDate) {
      const pts = calculatePointsForDate(state.lastShaveDate, selected);
      pastPreviewText.textContent = `Bu tarih için +${pts} puan eklenecek.`;
    } else {
      pastPreviewText.textContent = 'İlk kayıt olarak seçilen tarih işlenecek.';
    }
  }

  pastShaveBtn.addEventListener('click', () => {
    const today = getTodayStr();
    pastDateInput.max = today;

    if (state.lastShaveDate) {
      pastDateInput.min = state.lastShaveDate;
      pastBeardDaysGroup.classList.add('hidden');
    } else {
      pastDateInput.removeAttribute('min');
      pastBeardDaysInput.value = String(DEFAULT_BEARD_DAYS);
      pastBeardDaysGroup.classList.remove('hidden');
    }

    pastDateInput.value = today;
    updatePastPreview();
    openModal(pastShaveModal);
  });

  pastDateInput.addEventListener('input', updatePastPreview);

  confirmPastShaveBtn.addEventListener('click', () => {
    const selected = pastDateInput.value;
    const today = getTodayStr();

    if (!isValidDateStr(selected)) {
      pastShaveError.textContent = 'Geçerli bir tarih seç.';
      pastShaveError.classList.remove('hidden');
      return;
    }
    if (selected > today) {
      pastShaveError.textContent = 'Gelecek tarihli tıraş eklenemez.';
      pastShaveError.classList.remove('hidden');
      return;
    }
    if (state.lastShaveDate && selected < state.lastShaveDate) {
      pastShaveError.textContent = 'Son tıraş tarihinden daha eski bir tarih seçilemez.';
      pastShaveError.classList.remove('hidden');
      return;
    }

    let points = 0;
    if (state.lastShaveDate) {
      points = calculatePointsForDate(state.lastShaveDate, selected);
    } else {
      const beardVal = Number(pastBeardDaysInput.value);
      if (!Number.isInteger(beardVal) || beardVal < 1 || beardVal > 365) {
        pastShaveError.textContent = 'Sakal günü için 1 ile 365 arasında tam sayı gir.';
        pastShaveError.classList.remove('hidden');
        return;
      }
      points = beardVal;
    }

    pushUndoSnapshot();
    state.score += points;
    state.lastShaveDate = selected;
    saveState();
    closeAllModals();
    render();
    showToast(`+${points} puan eklendi`);
  });

  // Başlangıç puanını elle girme
  manualScoreBtn.addEventListener('click', () => {
    manualScoreInput.value = String(state.score);
    manualScoreError.classList.add('hidden');
    openModal(manualScoreModal);
    manualScoreInput.focus();
    manualScoreInput.select();
  });

  confirmManualScoreBtn.addEventListener('click', () => {
    const val = Number(manualScoreInput.value);
    if (!Number.isInteger(val) || val < 0 || val > 9999) {
      manualScoreError.textContent = '0 veya daha büyük bir tam sayı gir.';
      manualScoreError.classList.remove('hidden');
      return;
    }

    pushUndoSnapshot();
    state.score = val;
    saveState();
    closeAllModals();
    render();
    showToast(`Puan ${val} olarak ayarlandı`);
  });

  // Jileti değiştirdim
  changeBladeBtn.addEventListener('click', () => {
    openModal(changeBladeModal);
  });

  confirmChangeBladeBtn.addEventListener('click', () => {
    pushUndoSnapshot();
    state.score = 0;
    saveState();
    closeAllModals();
    render();
    showToast('Jilet sıfırlandı');
  });

  // Yedek al (JSON)
  exportBtn.addEventListener('click', () => {
    const payload = {
      app: 'Tıraş',
      version: 1,
      exportedAt: new Date().toISOString(),
      score: state.score,
      lastShaveDate: state.lastShaveDate,
      history: state.history
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tiras-yedek-${getTodayStr()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Yedek dosyası indirildi');
  });

  // Geri yükle (JSON)
  importBtn.addEventListener('click', () => {
    importFileInput.value = '';
    importFileInput.click();
  });

  importFileInput.addEventListener('change', (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (
          !data ||
          typeof data !== 'object' ||
          !Number.isInteger(data.score) ||
          data.score < 0 ||
          (data.lastShaveDate !== null && !isValidDateStr(data.lastShaveDate))
        ) {
          showToast('Geçersiz yedek dosyası');
          return;
        }

        pushUndoSnapshot();
        state.score = data.score;
        state.lastShaveDate = data.lastShaveDate;
        saveState();
        render();
        showToast('Yedek geri yüklendi');
      } catch {
        showToast('Dosya okunamadı');
      }
    };
    reader.readAsText(file);
  });

  // Modal kapatma olayları
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });

  [firstShaveModal, pastShaveModal, manualScoreModal, changeBladeModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAllModals();
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllModals();
  });

  // Uygulama arka plandan öne gelince gün değişimini güncelle
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      render();
    }
  });

  // Service Worker kaydı ve önbellek güncelleme yönetimi
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      const hadController = Boolean(navigator.serviceWorker.controller);

      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update();
        })
        .catch(() => {});

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController) {
          window.location.reload();
        }
      });
    });
  }

  render();
})();
