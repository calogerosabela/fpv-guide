import { PARTS_DATA, PART_CATEGORIES, CHECKLIST_ITEMS } from './parts-data.js';
import { createDroneScene } from './scene-3d.js';
import { createFlightSim } from './sim-mode2.js';

const SETTINGS_KEY = 'fpv_settings_v1';
const CHECKLIST_KEY = 'fpv_checklist_v1';

const DEFAULT_SETTINGS = {
  lang: 'uk',
  theme: 'dark',
  videoMode: 'analog',
  flightMode: 'acro',
  ratePreset: 'freestyle',
  controlMode: 'touch'
};

const I18N = {
  uk: {
    welcomeTitle: 'FPV 10" Studio',
    welcomeSub: '3D-гайд по збірці, довідник деталей і симулятор польоту Mode 2.',
    btnStartFly: 'Почати політ',
    btnOpenGuide: 'Відкрити 3D-гайд',
    secMode: 'Режим відео та польоту',
    secPrefs: 'Інтерфейс та керування',
    lblVideo: 'Відеосистема',
    lblFlight: 'Режим польоту',
    lblPreset: 'Стиль польоту (Rates)',
    lblLang: 'Мова',
    lblTheme: 'Тема',
    lblControl: 'Керування',
    navHome: 'Головна'
  },
  en: {
    welcomeTitle: 'FPV 10" Studio',
    welcomeSub: '3D build guide, parts reference, and Mode 2 flight simulator.',
    btnStartFly: 'Start Flying',
    btnOpenGuide: 'Open 3D Guide',
    secMode: 'Video & Flight Mode',
    secPrefs: 'Interface & Controls',
    lblVideo: 'Video System',
    lblFlight: 'Flight Mode',
    lblPreset: 'Flight Preset (Rates)',
    lblLang: 'Language',
    lblTheme: 'Theme',
    lblControl: 'Input',
    navHome: 'Home'
  }
};

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {}
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f1f5f9' : '#0b1120');
}

let settings = loadSettings();
let currentMode = settings.videoMode || 'analog';
let activeTab = 'home';
let selectedPartId = null;
let partCategory = 'all';
let partQuery = '';

// Базові обробники одразу, щоб UI не "мертвів" навіть при проблемах 3D/симулятора
window.switchTab = (tab) => {
  activeTab = tab;
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.dataset.page === tab));
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));

  if (tab === 'guide' && droneScene?.resize) droneScene.resize();
  if (tab === 'fly' && flightSim?.resize) flightSim.resize();
};

const guideContainer = document.getElementById('guide-canvas');
const simContainer = document.getElementById('sim-canvas');
const hudEl = document.getElementById('sim-hud');

let droneScene = null;
let flightSim = null;

try {
  droneScene = createDroneScene(guideContainer, (partId) => {
    selectedPartId = partId;
    droneScene.highlightPart(partId);
    renderMiniCard(partId);
  });
} catch (err) {
  console.warn('3D scene init error:', err);
}

try {
  flightSim = createFlightSim(simContainer, hudEl);
} catch (err) {
  console.warn('Flight sim init error:', err);
}

function renderMiniCard(partId) {
  const titleEl = document.getElementById('mini-title');
  const descEl = document.getElementById('mini-desc');
  if (!titleEl || !descEl) return;
  if (!partId || !PARTS_DATA?.[partId]) {
    titleEl.textContent = currentMode === 'digital' ? '10" FPV (Цифра)' : '10" FPV (Аналог)';
    descEl.textContent = 'Натисни на деталь у 3D-сцені, щоб побачити її роль і зв’язки.';
    return;
  }
  const info = PARTS_DATA[partId][currentMode];
  titleEl.textContent = info.title;
  descEl.textContent = `${info.desc} · ${info.pinout}`;
}

function renderFilters() {
  const row = document.getElementById('parts-filters');
  if (!row || !PART_CATEGORIES) return;
  row.innerHTML = '';
  PART_CATEGORIES.forEach((cat) => {
    const btn = document.createElement('button');
    btn.className = `filter-btn ${partCategory === cat.id ? 'active' : ''}`;
    btn.textContent = cat.label;
    btn.onclick = () => {
      partCategory = cat.id;
      renderFilters();
      renderPartsList();
    };
    row.appendChild(btn);
  });
}

function renderPartsList() {
  const listEl = document.getElementById('parts-list');
  if (!listEl || !PARTS_DATA) return;
  listEl.innerHTML = '';
  const q = partQuery.trim().toLowerCase();

  Object.entries(PARTS_DATA).forEach(([id, item]) => {
    if (partCategory !== 'all' && item.category !== partCategory) return;
    const info = item[currentMode];
    const hay = `${item.label} ${info.title} ${info.desc} ${info.pinout} ${info.spec} ${info.warn}`.toLowerCase();
    if (q && !hay.includes(q)) return;

    const card = document.createElement('div');
    card.className = 'part-card';
    card.innerHTML = `
      <h3>${info.title}</h3>
      <p>${info.desc}</p>
      <div class="meta"><strong>Підключення:</strong> ${info.pinout}</div>
      <div class="meta"><strong>Характеристики:</strong> ${info.spec}</div>
      <div class="warn">⚠ ${info.warn}</div>
    `;
    listEl.appendChild(card);
  });

  if (!listEl.children.length) {
    listEl.innerHTML = '<div class="meta" style="text-align:center; padding:18px 0;">Нічого не знайдено.</div>';
  }
}

function updateCheckProgress(saved) {
  const el = document.getElementById('check-progress');
  if (!el || !CHECKLIST_ITEMS) return;
  const done = CHECKLIST_ITEMS.filter((item) => Boolean(saved[item.id])).length;
  el.textContent = `Виконано: ${done} / ${CHECKLIST_ITEMS.length}`;
}

function renderChecklist() {
  const listEl = document.getElementById('checklist-list');
  if (!listEl || !CHECKLIST_ITEMS) return;
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(CHECKLIST_KEY) || '{}');
  } catch {}
  listEl.innerHTML = '';

  CHECKLIST_ITEMS.forEach((item) => {
    const checked = Boolean(saved[item.id]);
    const label = document.createElement('label');
    label.className = `check-item ${checked ? 'done' : ''}`;
    label.innerHTML = `
      <input type="checkbox" ${checked ? 'checked' : ''} />
      <div>
        <span class="check-title">${item.title}</span>
        <span class="check-desc">${item.desc}</span>
      </div>
    `;
    const input = label.querySelector('input');
    input.addEventListener('change', () => {
      saved[item.id] = input.checked;
      localStorage.setItem(CHECKLIST_KEY, JSON.stringify(saved));
      label.classList.toggle('done', input.checked);
      updateCheckProgress(saved);
    });
    listEl.appendChild(label);
  });

  updateCheckProgress(saved);
}

function applyAllSettings() {
  applyTheme(settings.theme);
  const t = I18N[settings.lang] || I18N.uk;

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText('t-welcome-title', t.welcomeTitle);
  setText('t-welcome-sub', t.welcomeSub);
  setText('t-btn-fly', t.btnStartFly);
  setText('t-btn-guide', t.btnOpenGuide);
  setText('t-sec-mode', t.secMode);
  setText('t-sec-prefs', t.secPrefs);
  setText('t-lbl-video', t.lblVideo);
  setText('t-lbl-flight', t.lblFlight);
  setText('t-lbl-preset', t.lblPreset);
  setText('t-lbl-lang', t.lblLang);
  setText('t-lbl-theme', t.lblTheme);
  setText('t-lbl-control', t.lblControl);
  setText('t-nav-home', t.navHome);

  document.querySelectorAll('.seg-btn[data-setting]').forEach((btn) => {
    btn.classList.toggle('active', settings[btn.dataset.setting] === btn.dataset.val);
  });

  const flightBtn = document.getElementById('btn-flight-mode');
  if (flightBtn) {
    flightBtn.textContent = settings.flightMode === 'angle' ? 'Режим: ANGLE' : 'Режим: ACRO';
  }

  const isDigital = settings.videoMode === 'digital';
  currentMode = isDigital ? 'digital' : 'analog';
  document.documentElement.style.setProperty('--accent', isDigital ? '#38bdf8' : '#f59e0b');
  const analogBtn = document.getElementById('btn-analog');
  const digitalBtn = document.getElementById('btn-digital');
  if (analogBtn) analogBtn.className = `mode-btn ${!isDigital ? 'active analog' : ''}`;
  if (digitalBtn) digitalBtn.className = `mode-btn ${isDigital ? 'active digital' : ''}`;

  if (droneScene?.setMode) droneScene.setMode(currentMode);
  renderMiniCard(selectedPartId);
  renderFilters();
  renderPartsList();
}

window.updateSetting = (key, val) => {
  settings[key] = val;
  saveSettings(settings);

  if (key === 'flightMode' && flightSim?.toggleFlightMode) {
    // Синхронізуємо стан симулятора без зайвих перемикань
    const current = flightSim.toggleFlightMode();
    if (current !== val) flightSim.toggleFlightMode();
  }
  applyAllSettings();
};

window.onSearchParts = (val) => {
  partQuery = val || '';
  renderPartsList();
};

window.resetChecklist = () => {
  localStorage.removeItem(CHECKLIST_KEY);
  renderChecklist();
};

window.setMode = (mode) => {
  settings.videoMode = mode;
  saveSettings(settings);
  applyAllSettings();
};

window.toggleExplode = () => {
  if (!droneScene?.toggleExplode) return;
  const isExploded = droneScene.toggleExplode();
  document.getElementById('btn-explode').textContent = isExploded ? 'Зібрати' : 'Розібрати';
};

window.toggleWires = () => {
  if (!droneScene?.toggleWires) return;
  const shown = droneScene.toggleWires();
  const btn = document.getElementById('btn-wires');
  if (btn) btn.textContent = shown ? 'Лінії: ВКЛ' : 'Лінії: ВИКЛ';
};

window.resetCamera = () => droneScene?.resetCamera?.();
window.resetSim = () => flightSim?.reset?.();

window.toggleSimCamera = () => {
  if (!flightSim?.toggleCameraMode) return;
  const mode = flightSim.toggleCameraMode();
  const btn = document.getElementById('btn-cam-mode');
  if (btn) btn.textContent = mode === 'fpv' ? 'Камера: FPV' : 'Камера: Ззаду';
};

window.toggleFlightMode = () => {
  if (!flightSim?.toggleFlightMode) return;
  const mode = flightSim.toggleFlightMode();
  settings.flightMode = mode;
  saveSettings(settings);
  applyAllSettings();
};

function loop() {
  requestAnimationFrame(loop);
  if (activeTab === 'guide') droneScene?.update?.();
  if (activeTab === 'fly') flightSim?.update?.();
}

renderChecklist();
applyAllSettings();
droneScene?.resize?.();
flightSim?.resize?.();
loop();
