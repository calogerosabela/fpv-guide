import { PARTS_DATA, CHECKLIST_ITEMS } from './parts-data.js';
import { createDroneScene } from './scene-3d.js';
import { createFlightSim } from './sim-mode2.js';

let currentMode = 'analog';
let activeTab = 'guide';
let selectedPartId = null;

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
    descEl.textContent = 'Натисни на деталь у 3D-сцені, щоб побачити її роль.';
    return;
  }
  const info = PARTS_DATA[partId][currentMode];
  titleEl.textContent = info.title;
  descEl.textContent = info.desc;
}

function renderPartsList() {
  const listEl = document.getElementById('parts-list');
  listEl.innerHTML = '';
  Object.entries(PARTS_DATA).forEach(([id, item]) => {
    const info = item[currentMode];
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
    });
    listEl.appendChild(label);
  });
}

window.setMode = (mode) => {
  currentMode = mode;
  const isDigital = mode === 'digital';
  document.documentElement.style.setProperty('--accent', isDigital ? '#38bdf8' : '#f59e0b');
  document.getElementById('btn-analog').className = `mode-btn ${!isDigital ? 'active analog' : ''}`;
  document.getElementById('btn-digital').className = `mode-btn ${isDigital ? 'active digital' : ''}`;

  droneScene.setMode(mode);
  renderMiniCard(selectedPartId);
  renderPartsList();
};

window.toggleExplode = () => {
  const isExploded = droneScene.toggleExplode();
  document.getElementById('btn-explode').textContent = isExploded ? 'Зібрати' : 'Розібрати';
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
renderPartsList();
renderChecklist();
droneScene.resize();
flightSim.resize();
loop();
