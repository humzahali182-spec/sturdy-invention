/* ============================================================
   سكينة — منطق التطبيق الكامل
   ============================================================ */

const STORAGE_KEY = "sakina_state_v1";
let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      s.journals = s.journals || {};
      s.moods = s.moods || {};
      s.meditationLogs = s.meditationLogs || [];
      return s;
    }
  } catch (e) { console.warn("فشل تحميل البيانات", e); }
  return { moods: {}, meditationLogs: [], journals: {} };
}

function saveState({ sync = true } = {}) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (sync) scheduleSync();
}

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const todayKey = (d = new Date()) => d.toISOString().slice(0, 10);
const formatTime = (sec) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
const MOOD_LABELS = ["سيء جداً", "سيء", "عادي", "جيد", "ممتاز"];
const MOOD_COLORS = ["#e53935", "#fb8c00", "#fdd835", "#7cb342", "#43a047"];

const MEDITATIONS = [
  { id: "quick_3", title: "استراحة 3 دقائق", desc: "إعادة تركيز سريعة", minutes: 3, icon: "⏱️", ambient: "🌧️", freq: "440Hz" },
  { id: "breath_5", title: "تنفس عميق", desc: "تحرر من التوتر", minutes: 5, icon: "🫁", ambient: "🌊", freq: "396Hz" },
  { id: "gratitude_5", title: "تمارين الامتنان", desc: "تردد الحب 528Hz", minutes: 5, icon: "🙏", ambient: "🌲", freq: "528Hz" },
  { id: "bodyscan_10", title: "مسح الجسد", desc: "تناغم مع الطبيعة", minutes: 10, icon: "🧘", ambient: "🌲🌧️", freq: "432Hz" },
  { id: "sleep_15", title: "تأمل قبل النوم", desc: "نوم عميق", minutes: 15, icon: "😴", ambient: "🔥", freq: "174Hz" },
];

const JOURNAL_PROMPTS = [
  "ما الشيء الجميل الذي حدث اليوم؟ ✨",
  "ما التحدي الذي واجهته وكيف تعاملت معه؟ 💪",
  "لأي شيء تشعر بالامتنان الآن؟ 🙏",
  "ما الذي أثّر في مزاجك اليوم؟",
  "ما الشيء الذي تريد تجربته غداً؟ 🌱",
  "كيف اعتنيت بنفسك اليوم؟ 💚",
  "ما الدرس الذي تعلمته اليوم؟ 📚",
  "صف لحظة شعرت فيها بالسلام الداخلي 🕊️",
];
const todayPrompt = () => JOURNAL_PROMPTS[new Date().getDate() % JOURNAL_PROMPTS.length];

// PWA
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

// Install button
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  showInstallButton();
});
function showInstallButton() {
  if (document.getElementById("installBtn")) return;
  const btn = document.createElement("button");
  btn.id = "installBtn";
  btn.textContent = "📲 تثبيت التطبيق";
  btn.style.cssText = "position:fixed;bottom:90px;left:50%;transform:translateX(-50%);background:#6366f1;color:#fff;border:none;padding:10px 20px;border-radius:24px;font-size:0.9rem;font-weight:600;box-shadow:0 6px 20px rgba(99,102,241,0.4);cursor:pointer;z-index:30;";
  btn.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    btn.remove();
  });
  document.body.appendChild(btn);
}

// Navigation
function switchView(view) {
  $$(".view").forEach((v) => v.classList.remove("active"));
  $(`#view-${view}`).classList.add("active");
  $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  if (view === "insights") renderInsights();
  if (view === "mood") renderCalendar();
  location.hash = view;
}
$$(".nav-btn").forEach((btn) => btn.addEventListener("click", () => switchView(btn.dataset.view)));
if (location.hash) {
  const v = location.hash.slice(1);
  if (["home", "mood", "meditation", "insights"].includes(v)) switchView(v);
}

// Theme
const themeToggle = $("#themeToggle");
function applyTheme(isDark) {
  document.body.classList.toggle("dark", isDark);
  themeToggle.textContent = isDark ? "☀️" : "🌙";
}
themeToggle.addEventListener("click", () => {
  const isDark = !document.body.classList.contains("dark");
  applyTheme(isDark);
  localStorage.setItem("sakina_theme", isDark ? "dark" : "light");
});
applyTheme(localStorage.getItem("sakina_theme") === "dark");

// Mood
function setMood(level, { note = "", tags = [], exercised = false } = {}) {
  state.moods[todayKey()] = { level, note, tags, exercised, updatedAt: new Date().toISOString() };
  saveState();
  refreshHome();
  renderCalendar();
}
$$("#quickMood .mood-emoji").forEach((btn) => {
  btn.addEventListener("click", () => {
    const level = Number(btn.dataset.mood);
    setMood(level);
    highlightMoodButtons("#quickMood", level);
    $("#todayMoodLabel").textContent = `مزاج اليوم: ${MOOD_LABELS[level - 1]}`;
  });
});
function highlightMoodButtons(sel, level) {
  $$(`${sel} .mood-emoji`).forEach((b) => b.classList.toggle("selected", Number(b.dataset.mood) === level));
}
let selectedDetailMood = null;
const selectedTags = new Set();
$$("#detailMood .mood-emoji").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedDetailMood = Number(btn.dataset.mood);
    highlightMoodButtons("#detailMood", selectedDetailMood);
  });
});
$$("#tagList .tag").forEach((tag) => {
  tag.addEventListener("click", () => {
    const t = tag.dataset.tag;
    if (selectedTags.has(t)) { selectedTags.delete(t); tag.classList.remove("active"); }
    else { selectedTags.add(t); tag.classList.add("active"); }
  });
});
$("#saveMoodBtn").addEventListener("click", () => {
  if (!selectedDetailMood) return alert("اختر مزاجك أولاً 🙂");
  setMood(selectedDetailMood, {
    note: $("#moodNote").value.trim(),
    tags: [...selectedTags],
    exercised: $("#exercised").checked,
  });
  alert("تم الحفظ ✅");
  $("#moodNote").value = "";
  $("#exercised").checked = false;
  selectedTags.clear();
  $$("#tagList .tag").forEach((t) => t.classList.remove("active"));
});

// Journal
function initJournal() {
  $("#journalPrompt").textContent = todayPrompt();
  const saved = state.journals[todayKey()];
  if (saved) {
    $("#journalInput").value = saved.text;
    $("#journalStatus").textContent = `✅ محفوظة — ${new Date(saved.savedAt).toLocaleTimeString("ar")}`;
  }
}
$("#saveJournalBtn").addEventListener("click", () => {
  const text = $("#journalInput").value.trim();
  if (!text) return alert("اكتب شيئاً أولاً ✍️");
  state.journals[todayKey()] = { text, savedAt: new Date().toISOString() };
  saveState();
  $("#journalStatus").textContent = `✅ تم الحفظ — ${new Date().toLocaleTimeString("ar")}`;
});

// Home
function refreshHome() {
  const hour = new Date().getHours();
  $("#greetingText").textContent = hour < 12 ? "صباح الخير ☀️" : hour < 18 ? "مساء الخير 🌤️" : "مساء الخير 🌙";
  const today = state.moods[todayKey()];
  if (today) {
    highlightMoodButtons("#quickMood", today.level);
    $("#todayMoodLabel").textContent = `مزاج اليوم: ${MOOD_LABELS[today.level - 1]}`;
  } else {
    highlightMoodButtons("#quickMood", null);
    $("#todayMoodLabel").textContent = "لم تسجّل مزاجك بعد";
  }
  const last7 = lastNDays(7).map((k) => state.moods[k]).filter(Boolean);
  $("#avgMood").textContent = last7.length
    ? (last7.reduce((s, m) => s + m.level, 0) / last7.length).toFixed(1)
    : "—";
  $("#streakDays").textContent = computeStreak();
  const weekAgo = Date.now() - 7 * 86400000;
  $("#meditationCount").textContent = state.meditationLogs.filter((l) => new Date(l.at).getTime() >= weekAgo).length;
}
function lastNDays(n) {
  const arr = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    arr.push(todayKey(d));
  }
  return arr;
}
function computeStreak() {
  let streak = 0, d = new Date();
  while (state.moods[todayKey(d)]) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}

// Calendar
function renderCalendar() {
  const container = $("#calendar");
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const startWeekday = new Date(y, m, 1).getDay();
  let html = "";
  ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"].forEach((d) => {
    html += `<div class="cal-day" style="background:transparent;font-size:0.65rem;color:var(--muted)">${d}</div>`;
  });
  for (let i = 0; i < startWeekday; i++) html += `<div></div>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(y, m, day), key = todayKey(date), entry = state.moods[key];
    const classes = ["cal-day"];
    if (entry) classes.push("has-mood");
    if (key === todayKey()) classes.push("today");
    const bg = entry ? `style="background:${MOOD_COLORS[entry.level - 1]}"` : "";
    html += `<div class="${classes.join(" ")}" ${bg}>${day}</div>`;
  }
  container.innerHTML = html;
}

// ============ Presets ============
const CUSTOM_PRESETS_KEY = "sakina_custom_presets";
function getCustomPresets() {
  try { return JSON.parse(localStorage.getItem(CUSTOM_PRESETS_KEY) || "[]"); } catch (e) { return []; }
}
function saveCustomPresets(list) { localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(list)); }

function renderPresets() {
  const grid = $("#presetsGrid");
  if (!grid) return;
  grid.innerHTML = Object.entries(AUDIO_PRESETS).map(([key, p]) => `
    <div class="preset-card" data-preset="${key}">
      <span class="preset-icon">${p.icon}</span>
      <span class="preset-name">${p.name}</span>
    </div>`).join("");
  grid.querySelectorAll(".preset-card").forEach((card) => {
    card.addEventListener("click", () => {
      grid.querySelectorAll(".preset-card").forEach((c) => c.classList.remove("active"));
      card.classList.add("active");
      const presetKey = card.dataset.preset;
      const preset = AUDIO_PRESETS[presetKey];
      if (!preset) return;
      openPlayerWithSession({
        session: { id: "preset_" + presetKey, title: `${preset.icon} ${preset.name}`, minutes: 10 },
        playFn: () => AudioEngine.playPreset(presetKey),
      });
    });
  });
  renderCustomPresets();
}

function renderCustomPresets() {
  const container = $("#customPresetsList");
  if (!container) return;
  const customs = getCustomPresets();
  if (!customs.length) { container.innerHTML = ""; return; }
  container.innerHTML = customs.map((p, idx) => `
    <div class="custom-preset-item">
      <span class="cp-name">${p.name}</span>
      <div class="cp-actions">
        <button class="cp-action-btn" data-play="${idx}" title="تشغيل">▶️</button>
        <button class="cp-action-btn" data-edit="${idx}" title="إعادة تسمية">✏️</button>
        <button class="cp-action-btn" data-delete="${idx}" title="حذف">🗑️</button>
      </div>
    </div>`).join("");
  container.querySelectorAll("[data-play]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = customs[Number(btn.dataset.play)];
      AudioEngine.setMasterVolume(p.prefs.master);
      AudioEngine.setToneVolume(p.prefs.tone);
      AudioEngine.setAmbientVolume(p.prefs.ambient);
      openPlayerWithSession({
        session: { id: "custom_" + p.name, title: `💾 ${p.name}`, minutes: 10 },
        playFn: () => AudioEngine.playSession(p.config),
      });
    });
  });
  container.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.edit);
      const name = prompt("اسم جديد للـ Preset:", customs[idx].name);
      if (name && name.trim()) {
        customs[idx].name = name.trim();
        saveCustomPresets(customs);
        renderCustomPresets();
      }
    });
  });
  container.querySelectorAll("[data-delete]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.delete);
      if (confirm(`حذف Preset "${customs[idx].name}"؟`)) {
        customs.splice(idx, 1);
        saveCustomPresets(customs);
        renderCustomPresets();
      }
    });
  });
}

$("#saveCustomPresetBtn")?.addEventListener("click", () => {
  const name = prompt("اسم الـ Preset المخصص (مثلاً: 'مسائي'):");
  if (!name || !name.trim()) return;
  const freqStr = prompt("التردد الأساسي (Hz) — اتركه فارغاً لاستخدام 432:", "432");
  const freq = freqStr ? parseFloat(freqStr) : 432;
  if (isNaN(freq) || freq < 20 || freq > 2000) { alert("تردد غير صالح (20-2000 Hz)"); return; }
  const custom = {
    name: name.trim(),
    prefs: {
      master: AudioEngine.getPref("master", 0.8),
      tone: AudioEngine.getPref("tone", 0.7),
      ambient: AudioEngine.getPref("ambient", 0.6),
    },
    config: {
      frequencies: [
        { freq, gain: 0.12, type: "sine" },
        { freq: freq * 1.5, gain: 0.045, type: "sine" },
        { freq: freq * 2, gain: 0.02, type: "triangle" },
      ],
      ambient: [{ type: "rain", gain: 0.1 }],
    },
  };
  const list = getCustomPresets();
  list.push(custom);
  saveCustomPresets(list);
  renderCustomPresets();
  alert(`✅ تم حفظ Preset "${custom.name}"`);
});

// ============ Frequencies ============
const FAVORITES_KEY = "sakina_favorite_freqs";
function getFavorites() { try { return JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]"); } catch (e) { return []; } }
function saveFavorites(list) { localStorage.setItem(FAVORITES_KEY, JSON.stringify(list)); }
function toggleFavorite(freq) {
  const favs = getFavorites();
  const idx = favs.indexOf(freq);
  if (idx >= 0) favs.splice(idx, 1);
  else favs.push(freq);
  saveFavorites(favs);
}

function renderFrequencyLibrary() {
  const grid = $("#freqGrid");
  if (!grid) return;
  const favorites = getFavorites();
  grid.innerHTML = SOLFEGGIO_LIBRARY.map((f) => {
    const isFav = favorites.includes(f.freq);
    return `
    <div class="freq-card" data-freq="${f.freq}">
      <button class="fav-btn ${isFav ? "active" : ""}" data-fav="${f.freq}" title="إضافة للمفضلة">${isFav ? "⭐" : "☆"}</button>
      <h4>${f.name}</h4>
      <p>${f.desc}</p>
      <span class="mood-badge">${f.mood}</span>
    </div>`;
  }).join("");
  grid.querySelectorAll(".freq-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.classList.contains("fav-btn")) return;
      grid.querySelectorAll(".freq-card").forEach((c) => c.classList.remove("active"));
      card.classList.add("active");
      const freq = Number(card.dataset.freq);
      const info = SOLFEGGIO_LIBRARY.find((f) => f.freq === freq);
      if (!info) return;
      openPlayerWithSession({
        session: { id: "freq_" + freq, title: `🎵 ${info.name}`, minutes: 5 },
        playFn: () => AudioEngine.playFrequency(freq, "rain"),
      });
    });
  });
  grid.querySelectorAll(".fav-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const freq = Number(btn.dataset.fav);
      toggleFavorite(freq);
      renderFrequencyLibrary();
      renderFavorites();
    });
  });
}

function renderFavorites() {
  const container = $("#favoritesList");
  if (!container) return;
  const favs = getFavorites();
  if (!favs.length) {
    container.innerHTML = `<p class="muted">لم تضف أي تردد للمفضلة بعد — اضغط ⭐ على أي تردد</p>`;
    return;
  }
  container.innerHTML = favs.map((freq) => {
    const info = SOLFEGGIO_LIBRARY.find((f) => f.freq === freq);
    const name = info ? info.name : `${freq} Hz`;
    return `
    <div class="fav-item" data-freq="${freq}">
      <span class="fav-freq">⭐ ${name}</span>
      <button class="fav-remove" data-remove="${freq}" title="إزالة">✕</button>
    </div>`;
  }).join("");
  container.querySelectorAll(".fav-item").forEach((item) => {
    item.addEventListener("click", (e) => {
      if (e.target.classList.contains("fav-remove")) return;
      const freq = Number(item.dataset.freq);
      const info = SOLFEGGIO_LIBRARY.find((f) => f.freq === freq);
      openPlayerWithSession({
        session: { id: "fav_" + freq, title: `⭐ ${info ? info.name : freq + " Hz"}`, minutes: 5 },
        playFn: () => AudioEngine.playFrequency(freq, "rain"),
      });
    });
  });
  container.querySelectorAll(".fav-remove").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const freq = Number(btn.dataset.remove);
      toggleFavorite(freq);
      renderFrequencyLibrary();
      renderFavorites();
    });
  });
}

$("#playCustomFreqBtn")?.addEventListener("click", () => {
  const val = parseFloat($("#customFreqInput").value);
  if (!val || val < 20 || val > 2000) return alert("أدخل تردداً بين 20 و 2000 Hz");
  openPlayerWithSession({
    session: { id: "custom_freq", title: `🎵 تردد مخصص: ${val} Hz`, minutes: 5 },
    playFn: () => AudioEngine.playCustomFrequency(val, "rain"),
  });
});

// ============ Player ============
let playerInterval = null, playerState = null;
const playerModal = $("#playerModal");

function openPlayerWithSession({ session, playFn }) {
  playerState = { session, remaining: session.minutes * 60 };
  $("#playerTitle").textContent = session.title;
  $("#playerTimer").textContent = formatTime(playerState.remaining);
  $("#playerPhase").textContent = "شهيق...";
  $("#recordStatus").textContent = "";
  $("#recordBtn").textContent = "🎼 حفظ الجلسة كملف صوتي";
  $("#recordBtn").classList.remove("recording");
  resetSleepTimerUI();
  playerModal.classList.remove("hidden");
  syncSlidersFromPrefs();
  if (playFn) playFn().catch((e) => console.warn("فشل الصوت:", e));
  setTimeout(() => AudioEngine.startVUMeter($("#vuMeter"), currentVUStyle, currentVUTheme), 300);
  runBreathingCycle();
  runTimer();
}

function startMeditation(id) {
  const session = MEDITATIONS.find((m) => m.id === id);
  if (!session) return;
  openPlayerWithSession({
    session,
    playFn: () => {
      const config = SESSION_CONFIGS[id];
      if (config) return AudioEngine.playSession(config);
      return Promise.resolve();
    },
  });
}

function runBreathingCycle() {
  const circle = $("#breathingCircle");
  const label = $("#playerPhase");
  if (!playerState) return;
  circle.classList.remove("inhale", "exhale");
  circle.classList.add("inhale");
  label.textContent = "شهيق...";
  playerState.breathTimeout = setTimeout(() => {
    if (!playerState) return;
    circle.classList.remove("inhale");
    circle.classList.add("exhale");
    label.textContent = "زفير...";
    playerState.breathTimeout = setTimeout(() => { if (playerState) runBreathingCycle(); }, 4000);
  }, 4000);
}

function runTimer() {
  clearInterval(playerInterval);
  playerInterval = setInterval(() => {
    if (!playerState) return;
    playerState.remaining--;
    $("#playerTimer").textContent = formatTime(Math.max(0, playerState.remaining));
    if (playerState.remaining <= 0) finishMeditation(true);
  }, 1000);
}

async function finishMeditation(completed) {
  if (!playerState) return;
  if (AudioEngine.recorder) {
    const result = await AudioEngine.stopRecording();
    if (result) downloadRecording(result.blob, result.ext, playerState.session.id);
  }
  clearInterval(playerInterval);
  clearTimeout(playerState.breathTimeout);
  AudioEngine.fadeOut(2);
  AudioEngine.stopVUMeter();
  resetSleepTimerUI();
  if (completed) {
    state.meditationLogs.push({
      id: playerState.session.id,
      at: new Date().toISOString(),
      minutes: playerState.session.minutes,
    });
    saveState();
    refreshHome();
    showNotification("أحسنت! 🧘", `أكملت جلسة "${playerState.session.title}"`);
  }
  playerState = null;
  playerModal.classList.add("hidden");
}

$("#closePlayer").addEventListener("click", () => finishMeditation(false));
$("#finishPlayer").addEventListener("click", () => finishMeditation(true));

// ============ Audio Controls ============
function syncSlidersFromPrefs() {
  const prefs = {
    master: AudioEngine.getPref("master", 0.8),
    tone: AudioEngine.getPref("tone", 0.7),
    ambient: AudioEngine.getPref("ambient", 0.6),
  };
  $("#volMaster").value = prefs.master;
  $("#volTone").value = prefs.tone;
  $("#volAmbient").value = prefs.ambient;
  $("#volMasterVal").textContent = `${Math.round(prefs.master * 100)}%`;
  $("#volToneVal").textContent = `${Math.round(prefs.tone * 100)}%`;
  $("#volAmbientVal").textContent = `${Math.round(prefs.ambient * 100)}%`;
}
$("#volMaster").addEventListener("input", (e) => {
  const v = parseFloat(e.target.value);
  $("#volMasterVal").textContent = `${Math.round(v * 100)}%`;
  AudioEngine.setMasterVolume(v);
});
$("#volTone").addEventListener("input", (e) => {
  const v = parseFloat(e.target.value);
  $("#volToneVal").textContent = `${Math.round(v * 100)}%`;
  AudioEngine.setToneVolume(v);
});
$("#volAmbient").addEventListener("input", (e) => {
  const v = parseFloat(e.target.value);
  $("#volAmbientVal").textContent = `${Math.round(v * 100)}%`;
  AudioEngine.setAmbientVolume(v);
});

// ============ Recording ============
function downloadRecording(blob, ext, sessionId) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `sakina-${sessionId}-${todayKey()}.${ext}`;
  a.click();
  URL.revokeObjectURL(url);
}
$("#recordBtn").addEventListener("click", async () => {
  const btn = $("#recordBtn");
  const status = $("#recordStatus");
  if (AudioEngine.recorder) {
    const result = await AudioEngine.stopRecording();
    if (result) {
      downloadRecording(result.blob, result.ext, playerState?.session?.id || "session");
      status.textContent = `✅ تم حفظ الملف (${(result.blob.size / 1024 / 1024).toFixed(2)} MB)`;
    }
    btn.textContent = "🎼 حفظ الجلسة كملف صوتي";
    btn.classList.remove("recording");
  } else {
    const ok = AudioEngine.startRecording();
    if (!ok) { status.textContent = "❌ المتصفح لا يدعم التسجيل"; return; }
    btn.textContent = "⏹️ إيقاف التسجيل وحفظ الملف";
    btn.classList.add("recording");
    status.textContent = "🔴 جارٍ التسجيل...";
  }
});

// ============ Sleep Timer ============
let sleepTimerId = null, sleepTimerEnd = null, sleepTimerInterval = null;
function resetSleepTimerUI() {
  clearTimeout(sleepTimerId);
  clearInterval(sleepTimerInterval);
  sleepTimerId = null; sleepTimerEnd = null; sleepTimerInterval = null;
  $$(".sleep-btn").forEach((b) => b.classList.remove("active"));
  $$(".sleep-btn").forEach((b) => { if (b.dataset.min === "0") b.classList.add("active"); });
  $("#sleepTimerStatus").textContent = "";
}
function startSleepTimer(minutes) {
  clearTimeout(sleepTimerId);
  clearInterval(sleepTimerInterval);
  sleepTimerId = null; sleepTimerInterval = null;
  if (!minutes || minutes <= 0) { $("#sleepTimerStatus").textContent = ""; return; }
  const ms = minutes * 60 * 1000;
  sleepTimerEnd = Date.now() + ms;
  sleepTimerInterval = setInterval(() => {
    const remaining = Math.max(0, Math.ceil((sleepTimerEnd - Date.now()) / 1000));
    if (remaining <= 0) {
      clearInterval(sleepTimerInterval);
      $("#sleepTimerStatus").textContent = "⏰ جارٍ الإيقاف التلقائي...";
      finishMeditation(false);
      return;
    }
    const mm = Math.floor(remaining / 60);
    const ss = remaining % 60;
    $("#sleepTimerStatus").textContent = `⏰ إيقاف تلقائي خلال ${mm}:${String(ss).padStart(2, "0")}`;
  }, 1000);
  sleepTimerId = setTimeout(() => finishMeditation(false), ms);
  $("#sleepTimerStatus").textContent = `⏰ إيقاف تلقائي بعد ${minutes} دقيقة`;
}
$$(".sleep-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    $$(".sleep-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    startSleepTimer(Number(btn.dataset.min));
  });
});

// ============ VU Theme & Style ============
let currentVUTheme = localStorage.getItem("sakina_vu_theme") || "default";
let currentVUStyle = localStorage.getItem("sakina_vu_style") || "waveform";

function updateVUThemeButtons() {
  $$(".vu-theme-btn").forEach((b) => b.classList.toggle("active", b.dataset.theme === currentVUTheme));
  $$(".vu-style-btn").forEach((b) => b.classList.toggle("active", b.dataset.style === currentVUStyle));
}
$$(".vu-theme-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentVUTheme = btn.dataset.theme;
    localStorage.setItem("sakina_vu_theme", currentVUTheme);
    updateVUThemeButtons();
    if (AudioEngine.isPlaying) AudioEngine.startVUMeter($("#vuMeter"), currentVUStyle, currentVUTheme);
  });
});
$$(".vu-style-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentVUStyle = btn.dataset.style;
    localStorage.setItem("sakina_vu_style", currentVUStyle);
    updateVUThemeButtons();
    if (AudioEngine.isPlaying) AudioEngine.startVUMeter($("#vuMeter"), currentVUStyle, currentVUTheme);
  });
});
updateVUThemeButtons();

// ============ Playlist ============
function renderPlaylistQueue() {
  const container = $("#playlistQueue");
  if (!container) return;
  if (!PlaylistManager.queue.length) {
    container.innerHTML = `<p class="muted">لا توجد جلسات — أضف جلسات من الأسفل</p>`;
    $("#playlistPlayBtn").disabled = true;
    return;
  }
  $("#playlistPlayBtn").disabled = false;
  container.innerHTML = PlaylistManager.queue.map((s, idx) => `
    <div class="queue-item ${idx === PlaylistManager.currentIndex ? "active" : ""}" data-idx="${idx}">
      <span><span class="qi-icon">${s.icon || "🎵"}</span>${s.title} <small style="color:var(--muted)">(${s.minutes} د)</small></span>
      <div class="qi-controls">
        <button class="qi-btn" data-play="${idx}" title="تشغيل من هنا">▶️</button>
        <button class="qi-btn" data-remove="${idx}" title="إزالة">✕</button>
      </div>
    </div>`).join("");
  container.querySelectorAll("[data-play]").forEach((btn) => {
    btn.addEventListener("click", () => {
      PlaylistManager.skipTo(Number(btn.dataset.play));
      PlaylistManager.play();
    });
  });
  container.querySelectorAll("[data-remove]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.remove);
      PlaylistManager.queue.splice(idx, 1);
      if (PlaylistManager.currentIndex >= idx && PlaylistManager.currentIndex > 0) PlaylistManager.currentIndex--;
      renderPlaylistQueue();
    });
  });
}

$("#playlistAddBtn")?.addEventListener("click", () => {
  const items = [];
  MEDITATIONS.forEach((m) => {
    items.push({ id: m.id, title: m.title, icon: m.icon, minutes: m.minutes, config: SESSION_CONFIGS[m.id] });
  });
  SOLFEGGIO_LIBRARY.forEach((f) => {
    items.push({ id: "freq_" + f.freq, title: f.name, icon: "🎵", minutes: 5, freq: f.freq, ambientType: "rain" });
  });
  PlaylistManager.queue = items;
  PlaylistManager.currentIndex = 0;
  renderPlaylistQueue();
});
$("#playlistClearBtn")?.addEventListener("click", () => {
  PlaylistManager.stop();
  PlaylistManager.queue = [];
  renderPlaylistQueue();
  $("#playlistProgress").classList.add("hidden");
});
$("#playlistPlayBtn")?.addEventListener("click", () => { if (PlaylistManager.queue.length) PlaylistManager.play(); });
$("#playlistPrev")?.addEventListener("click", () => PlaylistManager.prev());
$("#playlistNext")?.addEventListener("click", () => PlaylistManager.next());
$("#playlistStop")?.addEventListener("click", () => {
  PlaylistManager.stop();
  $("#playlistProgress").classList.add("hidden");
});
$("#playlistPause")?.addEventListener("click", () => {
  if (AudioEngine.isPlaying) {
    AudioEngine.fadeOut(0.5);
    $("#playlistPause").textContent = "▶️";
  } else {
    PlaylistManager.playCurrent();
    $("#playlistPause").textContent = "⏸️";
  }
});

window.addEventListener("playlist:playing", (e) => {
  const { session } = e.detail;
  $("#playlistProgress").classList.remove("hidden");
  $("#nowPlayingTitle").textContent = `🎶 ${session.title}`;
  $("#progressFill").style.width = "0%";
  renderPlaylistQueue();
});
window.addEventListener("playlist:progress", (e) => {
  const { elapsed, duration } = e.detail;
  $("#progressFill").style.width = `${Math.min(100, (elapsed / duration) * 100)}%`;
});
window.addEventListener("playlist:stopped", () => {
  $("#playlistProgress").classList.add("hidden");
  $("#nowPlayingTitle").textContent = "—";
  renderPlaylistQueue();
});

function renderMeditationList() {
  $("#meditationList").innerHTML = MEDITATIONS.map((m) => `
    <div class="session-card" data-start="${m.id}">
      <div class="session-icon">${m.icon}</div>
      <div class="session-info">
        <h4>${m.title}</h4>
        <p>${m.desc} • ${m.ambient} • ${m.freq}</p>
      </div>
      <span class="session-duration">${m.minutes} د</span>
    </div>`).join("");
  $$(".session-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.classList.contains("add-to-playlist")) return;
      startMeditation(card.dataset.start);
    });
  });
  addPlaylistButtonsToSessions();
}

function addPlaylistButtonsToSessions() {
  $$(".session-card").forEach((card) => {
    if (card.querySelector(".add-to-playlist")) return;
    const id = card.dataset.start;
    const session = MEDITATIONS.find((m) => m.id === id);
    if (!session) return;
    const btn = document.createElement("button");
    btn.className = "add-to-playlist";
    btn.title = "إضافة للقائمة";
    btn.textContent = "➕";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      PlaylistManager.add({
        id: session.id,
        title: session.title,
        icon: session.icon,
        minutes: session.minutes,
        config: SESSION_CONFIGS[session.id],
      });
      renderPlaylistQueue();
    });
    card.appendChild(btn);
  });
}

// ============ Notifications ============
async function requestNotificationPermission() {
  if (!("Notification" in window)) { alert("المتصفح لا يدعم الإشعارات"); return false; }
  if (Notification.permission === "granted") return true;
  return (await Notification.requestPermission()) === "granted";
}
function showNotification(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const opts = { body, icon: "assets/icon-192.png", dir: "rtl", lang: "ar" };
  if (navigator.serviceWorker?.controller) navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, opts));
  else new Notification(title, opts);
}

const reminderEnabled = $("#reminderEnabled");
const reminderTime = $("#reminderTime");
const reminderStatus = $("#reminderStatus");
function loadReminderSettings() {
  reminderEnabled.checked = localStorage.getItem("sakina_reminder_on") === "1";
  reminderTime.value = localStorage.getItem("sakina_reminder_time") || "20:00";
  updateReminderStatus();
}
function updateReminderStatus() {
  reminderStatus.textContent = reminderEnabled.checked
    ? `🔔 مفعّل — يومياً الساعة ${reminderTime.value}`
    : "التذكير غير مفعّل";
}
reminderEnabled.addEventListener("change", async () => {
  if (reminderEnabled.checked) {
    if (!(await requestNotificationPermission())) { reminderEnabled.checked = false; return alert("يجب السماح بالإشعارات"); }
    localStorage.setItem("sakina_reminder_on", "1");
    scheduleReminder();
  } else {
    localStorage.setItem("sakina_reminder_on", "0");
    clearTimeout(window._reminderTimer);
  }
  updateReminderStatus();
});
reminderTime.addEventListener("change", () => {
  localStorage.setItem("sakina_reminder_time", reminderTime.value);
  if (reminderEnabled.checked) scheduleReminder();
  updateReminderStatus();
});
$("#testReminderBtn").addEventListener("click", async () => {
  if (!(await requestNotificationPermission())) return alert("لم يُسمح بالإشعارات");
  showNotification("🧘 سكينة", "هذا تذكير تجريبي — كيف حالك الآن؟");
});
function scheduleReminder() {
  clearTimeout(window._reminderTimer);
  if (!reminderEnabled.checked) return;
  const [hh, mm] = reminderTime.value.split(":").map(Number);
  const now = new Date(), target = new Date();
  target.setHours(hh, mm, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  window._reminderTimer = setTimeout(() => {
    if (!state.moods[todayKey()]) showNotification("كيف تشعر اليوم؟ 🌤️", "سجّل مزاجك في سكينة");
    else showNotification("🧘 وقت التأمل", "خذ استراحة قصيرة لتهدئة ذهنك");
    scheduleReminder();
  }, target - now);
}

// ============ Export ============
function downloadBlob(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
$("#exportJson").addEventListener("click", () => downloadBlob(`sakina-export-${todayKey()}.json`, JSON.stringify(state, null, 2), "application/json"));
$("#exportCsv").addEventListener("click", () => {
  const rows = [["date", "mood_level", "mood_label", "note", "tags", "exercised"]];
  Object.entries(state.moods).sort((a, b) => a[0].localeCompare(b[0])).forEach(([date, m]) => {
    rows.push([date, m.level, MOOD_LABELS[m.level - 1], `"${(m.note || "").replace(/"/g, '""')}"`, `"${(m.tags || []).join(";")}"`, m.exercised ? "yes" : "no"]);
  });
  const journalEntries = Object.entries(state.journals);
  if (journalEntries.length) {
    rows.push([]);
    rows.push(["journal_date", "journal_text"]);
    journalEntries.forEach(([date, j]) => rows.push([date, `"${(j.text || "").replace(/"/g, '""').replace(/\n/g, " ")}"`]));
  }
  const csv = "\uFEFF" + rows.map((r) => r.join(",")).join("\n");
  downloadBlob(`sakina-export-${todayKey()}.csv`, csv, "text/csv;charset=utf-8");
});

// ============ Cloud Sync (mood) ============
const syncStatus = $("#syncStatus");
const syncMessage = $("#syncMessage");
let syncDebounce = null;
function scheduleSync() {
  if (!window.SUPABASE_CONFIG?.enabled) return;
  clearTimeout(syncDebounce);
  syncDebounce = setTimeout(() => { window.SupabaseClient.push(state); }, 3000);
}
function updateSyncStatusUI() {
  if (window.SUPABASE_CONFIG?.enabled) {
    syncStatus.classList.add("online");
    syncMessage.textContent = "✅ متصلة بـ Supabase";
  } else {
    syncMessage.textContent = "غير مُهيّأة — عدّل supabase-config.js";
  }
}
$("#syncPush").addEventListener("click", async () => {
  if (!window.SUPABASE_CONFIG?.enabled) return alert("المزامنة غير مُهيّأة");
  syncMessage.textContent = "⏳ جارٍ الرفع...";
  const res = await window.SupabaseClient.push(state);
  syncMessage.textContent = res.ok ? "✅ تم الرفع" : `❌ فشل (${res.status})`;
});
$("#syncPull").addEventListener("click", async () => {
  if (!window.SUPABASE_CONFIG?.enabled) return alert("المزامنة غير مُهيّأة");
  syncMessage.textContent = "⏳ جارٍ السحب...";
  const remote = await window.SupabaseClient.pull();
  if (!remote) { syncMessage.textContent = "لا توجد بيانات سحابية"; return; }
  if (confirm("سيتم استبدال بياناتك المحلية. متابعة؟")) {
    state = { moods: {}, meditationLogs: [], journals: {}, ...remote };
    saveState({ sync: false });
    refreshHome();
    renderCalendar();
    initJournal();
    syncMessage.textContent = "✅ تم السحب";
  }
});

// ============ Sync Preferences ============
$("#syncPrefsPush")?.addEventListener("click", async () => {
  if (!SyncManager.isEnabled()) return alert("المزامنة غير مُهيّأة");
  $("#syncPrefsStatus").textContent = "⏳ جارٍ الرفع...";
  const res = await SyncManager.push();
  $("#syncPrefsStatus").textContent = res.ok ? "✅ تم الرفع" : `❌ فشل (${res.status})`;
});
$("#syncPrefsPull")?.addEventListener("click", async () => {
  if (!SyncManager.isEnabled()) return alert("المزامنة غير مُهيّأة");
  $("#syncPrefsStatus").textContent = "⏳ جارٍ السحب...";
  const remote = await SyncManager.pull();
  if (!remote) { $("#syncPrefsStatus").textContent = "لا توجد بيانات سحابية"; return; }
  if (confirm("سيتم استبدال تفضيلاتك المحلية بالسحابية. متابعة؟")) {
    SyncManager.saveLocal({ favorites: remote.favorites, custom_presets: remote.custom_presets, audio_prefs: remote.audio_prefs });
    renderPresets(); renderFrequencyLibrary(); renderFavorites(); syncSlidersFromPrefs();
    $("#syncPrefsStatus").textContent = "✅ تم السحب";
  }
});
$("#syncPrefsMerge")?.addEventListener("click", async () => {
  if (!SyncManager.isEnabled()) return alert("المزامنة غير مُهيّأة");
  $("#syncPrefsStatus").textContent = "🔄 جارٍ الدمج...";
  const res = await SyncManager.sync();
  renderPresets(); renderFrequencyLibrary(); renderFavorites(); syncSlidersFromPrefs();
  $("#syncPrefsStatus").textContent = `✅ تم الدمج (${res.merged})`;
});

// ============ Insights ============
function renderInsights() { drawMoodChart(); renderSmartInsights(); }
function drawMoodChart() {
  const canvas = $("#moodChart");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = 180 * dpr;
  ctx.scale(dpr, dpr);
  const W = rect.width, H = 180, pad = 24;
  ctx.clearRect(0, 0, W, H);
  const days = lastNDays(7);
  const values = days.map((k) => state.moods[k]?.level ?? null);
  ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue("--border");
  ctx.lineWidth = 1;
  for (let i = 1; i <= 5; i++) {
    const y = H - pad - ((i - 1) / 4) * (H - pad * 2);
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
  }
  const stepX = (W - pad * 2) / (days.length - 1);
  const points = [];
  values.forEach((v, i) => {
    if (v == null) return;
    const x = pad + i * stepX;
    const y = H - pad - ((v - 1) / 4) * (H - pad * 2);
    points.push({ x, y, v });
  });
  if (points.length > 1) {
    ctx.strokeStyle = "#6366f1"; ctx.lineWidth = 2.5;
    ctx.beginPath();
    points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.stroke();
  }
  points.forEach((p) => {
    ctx.fillStyle = MOOD_COLORS[p.v - 1];
    ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
  });
  ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--muted");
  ctx.font = "11px sans-serif";
  ctx.textAlign = "center";
  const dayNames = ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
  days.forEach((k, i) => ctx.fillText(dayNames[new Date(k).getDay()], pad + i * stepX, H - 6));
}

function renderSmartInsights() {
  const list = $("#insightsList");
  const entries = Object.entries(state.moods);
  if (!entries.length) { list.innerHTML = `<li>سجّل مزاجك لبضعة أيام لتحصل على رؤى ذكية ✨</li>`; return; }
  const insights = [];
  const byWeekday = {};
  entries.forEach(([d, m]) => { const wd = new Date(d).getDay(); (byWeekday[wd] = byWeekday[wd] || []).push(m.level); });
  let bestDay = null, bestAvg = 0;
  for (const [wd, arr] of Object.entries(byWeekday)) {
    const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
    if (arr.length >= 2 && avg > bestAvg) { bestAvg = avg; bestDay = Number(wd); }
  }
  const dayNames = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  if (bestDay !== null) insights.push(`📅 مزاجك أفضل أيام <b>${dayNames[bestDay]}</b> (متوسط ${bestAvg.toFixed(1)}/5)`);
  const withEx = entries.filter(([, m]) => m.exercised).map(([, m]) => m.level);
  const withoutEx = entries.filter(([, m]) => !m.exercised).map(([, m]) => m.level);
  if (withEx.length && withoutEx.length) {
    const a1 = withEx.reduce((a, b) => a + b, 0) / withEx.length;
    const a2 = withoutEx.reduce((a, b) => a + b, 0) / withoutEx.length;
    if (a1 - a2 > 0.3) insights.push(`🏃 الرياضة ترفع مزاجك بمقدار <b>${(a1 - a2).toFixed(1)}</b> نقطة`);
  }
  const tagMoods = {};
  entries.forEach(([, m]) => (m.tags || []).forEach((t) => (tagMoods[t] = tagMoods[t] || []).push(m.level)));
  const tagAvgs = Object.entries(tagMoods).filter(([, arr]) => arr.length >= 2)
    .map(([t, arr]) => ({ tag: t, avg: arr.reduce((a, b) => a + b, 0) / arr.length }))
    .sort((a, b) => b.avg - a.avg);
  if (tagAvgs.length && tagAvgs[0].avg >= 3.5) insights.push(`🏷️ وسم <b>${tagAvgs[0].tag}</b> يرتبط بأعلى مزاج لديك (متوسط ${tagAvgs[0].avg.toFixed(1)})`);
  if (entries.length >= 5) {
    const sorted = [...entries].sort((a, b) => a[0].localeCompare(b[0]));
    const avg = (arr) => arr.reduce((s, [, m]) => s + m.level, 0) / arr.length;
    const a1 = avg(sorted.slice(0, 3));
    const a2 = avg(sorted.slice(-3));
    if (a2 - a1 > 0.5) insights.push(`📈 تحسّن ملحوظ في مزاجك مؤخراً (+${(a2 - a1).toFixed(1)})`);
    else if (a1 - a2 > 0.5) insights.push(`📉 مزاجك يميل للانخفاض (-${(a1 - a2).toFixed(1)}). خذ استراحة 🫁`);
  }
  if (!insights.length) insights.push("استمر في التسجيل! سنجمع المزيد من البيانات لنعطيك رؤى أدق ✨");
  list.innerHTML = insights.map((i) => `<li>${i}</li>`).join("");
}

// ============ Keyboard Shortcuts ============
document.addEventListener("keydown", (e) => {
  const tag = e.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || e.target.isContentEditable) return;

  if (e.code === "Space") {
    e.preventDefault();
    if (playerModal.classList.contains("hidden")) {
      if (PlaylistManager.queue.length && !PlaylistManager.isPlaying) PlaylistManager.play();
      else if (PlaylistManager.isPlaying) PlaylistManager.stop();
    } else {
      if (AudioEngine.isPlaying) {
        AudioEngine.fadeOut(0.5);
        $("#playlistPause").textContent = "▶️";
      } else {
        const config = SESSION_CONFIGS[playerState?.session?.id];
        if (config) AudioEngine.playSession(config);
        $("#playlistPause").textContent = "⏸️";
      }
    }
    return;
  }
  if (e.code === "Escape") {
    if (!playerModal.classList.contains("hidden")) finishMeditation(false);
    return;
  }
  const views = ["home", "mood", "meditation", "insights"];
  const currentView = views.find((v) => $(`#view-${v}`).classList.contains("active"));
  if (e.code === "ArrowRight" && currentView) {
    const idx = views.indexOf(currentView);
    if (idx < views.length - 1) switchView(views[idx + 1]);
    return;
  }
  if (e.code === "ArrowLeft" && currentView) {
    const idx = views.indexOf(currentView);
    if (idx > 0) switchView(views[idx - 1]);
    return;
  }
  if (["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"].includes(e.code)) {
    const level = Number(e.code.slice(-1));
    if ($("#view-home").classList.contains("active")) {
      setMood(level);
      highlightMoodButtons("#quickMood", level);
      $("#todayMoodLabel").textContent = `مزاج اليوم: ${MOOD_LABELS[level - 1]}`;
    }
    return;
  }
  if (e.code === "KeyN") { const s = MEDITATIONS.find((m) => m.id === "sleep_15"); if (s) startMeditation("sleep_15"); return; }
  if (e.code === "KeyR") { const s = MEDITATIONS.find((m) => m.id === "quick_3"); if (s) startMeditation("quick_3"); return; }
  if (e.code === "KeyM") {
    if (AudioEngine.masterGain) {
      const current = AudioEngine.masterGain.gain.value;
      AudioEngine.setMasterVolume(current > 0 ? 0 : 0.8);
      syncSlidersFromPrefs();
    }
    return;
  }
});

// ============ Init ============
renderMeditationList();
renderCalendar();
refreshHome();
initJournal();
loadReminderSettings();
updateSyncStatusUI();
if (reminderEnabled.checked) scheduleReminder();
renderPresets();
renderFrequencyLibrary();
renderFavorites();
updateVUThemeButtons();
renderPlaylistQueue();