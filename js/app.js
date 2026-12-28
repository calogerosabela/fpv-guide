import { PARTS_DATA, PART_CATEGORIES, CHECKLIST_ITEMS } from './parts-data.js';
import { createDroneScene } from './scene-3d.js';
import { createFlightSim } from './sim-mode2.js';
import { loadSettings, saveSettings, applyTheme, I18N } from './settings.js';

let settings = loadSettings();
let currentMode = settings.videoMode || 'analog';
let activeTab = 'home';
let selectedPartId = null;
let partCategory = 'all';
let partQuery = '';

const guideContainer = document.getElementById('guide-canvas');
const simContainer = document.getElementById('sim-canvas');
const hudEl = document.getElementById('sim-hud');

const droneScene = createDroneScene(guideContainer, (partId) => {
  selectedPartId = partId;
  droneScene.highlightPart(partId);
  renderMiniCard(partId);
});

const flightSim = createFlightSim(simContainer, hudEl);

function renderMiniCard(partId) {
  const titleEl = document.getElementById('mini-title');
  const descEl = document.getElementById('mini-desc');
  if (!partId || !PARTS_DATA[partId]) {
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
  if (!row) return;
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
  if (!el) return;
  const done = CHECKLIST_ITEMS.filter((item) => Boolean(saved[item.id])).length;
  el.textContent = `Виконано: ${done} / ${CHECKLIST_ITEMS.length}`;
}

function renderChecklist() {
  const listEl = document.getElementById('checklist-list');
  const saved = JSON.parse(localStorage.getItem('fpv_checklist_v1') || '{}');
  listEl.innerHTML = '';

  CHECKLIST_ITEMS.forEach(item => {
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
      localStorage.setItem('fpv_checklist_v1', JSON.stringify(saved));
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
  setText('t-lbl-lang', t.lblLang);
  setText('t-lbl-theme', t.lblTheme);
  setText('t-lbl-preset', t.lblPreset);
  setText('t-lbl-control', t.lblControl);
  setText('t-nav-home', t.navHome);

  document.querySelectorAll('.seg-btn[data-setting]').forEach((btn) => {
    const key = btn.dataset.setting;
    const val = btn.dataset.val;
    btn.classList.toggle('active', settings[key] === val);
  });

  const flightBtn = document.getElementById('btn-flight-mode');
  if (flightBtn) {
    flightBtn.textContent = settings.flightMode === 'angle' ? 'Режим: ANGLE' : 'Режим: ACRO';
  }

  window.setMode(settings.videoMode || 'analog');
}

window.updateSetting = (key, val) => {
  settings[key] = val;
  saveSettings(settings);
  if (key === 'flightMode' && typeof flightSim.toggleFlightMode === 'function') {
    flightSim.toggleFlightMode();
  }
  applyAllSettings();
};

window.onSearchParts = (val) => {
  partQuery = val || '';
  renderPartsList();
};

window.resetChecklist = () => {
  localStorage.removeItem('fpv_checklist_v1');
  renderChecklist();
};

window.setMode = (mode) => {
  currentMode = mode;
  settings.videoMode = mode;
  saveSettings(settings);
  const isDigital = mode === 'digital';
  document.documentElement.style.setProperty('--accent', isDigital ? '#38bdf8' : '#f59e0b');
  document.getElementById('btn-analog').className = `mode-btn ${!isDigital ? 'active analog' : ''}`;
  document.getElementById('btn-digital').className = `mode-btn ${isDigital ? 'active digital' : ''}`;

  droneScene.setMode(mode);
  renderMiniCard(selectedPartId);
  renderFilters();
  renderPartsList();
};

window.toggleExplode = () => {
  const isExploded = droneScene.toggleExplode();
  document.getElementById('btn-explode').textContent = isExploded ? 'Зібрати' : 'Розібрати';
};

window.toggleWires = () => {
  const shown = droneScene.toggleWires();
  const btn = document.getElementById('btn-wires');
  if (btn) btn.textContent = shown ? 'Лінії: ВКЛ' : 'Лінії: ВИКЛ';
};

window.resetCamera = () => {
  droneScene.resetCamera();
};

window.resetSim = () => {
  flightSim.reset();
};

window.toggleSimCamera = () => {
  const mode = flightSim.toggleCameraMode();
  const btn = document.getElementById('btn-cam-mode');
  if (btn) btn.textContent = mode === 'fpv' ? 'Камера: FPV' : 'Камера: Ззаду';
};

window.toggleFlightMode = () => {
  const mode = flightSim.toggleFlightMode();
  settings.flightMode = mode;
  saveSettings(settings);
  const btn = document.getElementById('btn-flight-mode');
  if (btn) btn.textContent = mode === 'angle' ? 'Режим: ANGLE' : 'Режим: ACRO';
  applyAllSettings();
};

window.switchTab = (tab) => {
  activeTab = tab;
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.dataset.page === tab));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));

  if (tab === 'guide') droneScene.resize();
  if (tab === 'fly') flightSim.resize();
};

function loop() {
  requestAnimationFrame(loop);
  if (activeTab === 'guide') droneScene.update();
  if (activeTab === 'fly') flightSim.update();
}

renderMiniCard(null);
renderFilters();
renderPartsList();
renderChecklist();
applyAllSettings();
droneScene.resize();
flightSim.resize();
loop();
