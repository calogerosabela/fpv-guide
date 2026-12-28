export const DEFAULT_SETTINGS = {
  lang: 'uk',        // 'uk' | 'en'
  theme: 'dark',     // 'dark' | 'light'
  videoMode: 'analog', // 'analog' | 'digital'
  flightMode: 'acro',  // 'acro' | 'angle'
  ratePreset: 'freestyle', // 'beginner' | 'freestyle' | 'lr'
  controlMode: 'touch' // 'touch' | 'gamepad'
};

export const I18N = {
  uk: {
    welcomeTitle: 'FPV 10" Studio',
    welcomeSub: '3D-гайд по збірці, довідник деталей і симулятор польоту Mode 2.',
    btnStartFly: 'Почати політ',
    btnOpenGuide: 'Відкрити 3D-гайд',
    secMode: 'Режим відео та польоту',
    secPrefs: 'Інтерфейс та керування',
    lblLang: 'Мова',
    lblTheme: 'Тема',
    lblPreset: 'Стиль польоту (Rates)',
    lblControl: 'Керування',
    dark: 'Темна',
    light: 'Світла',
    analog: 'Аналог',
    digital: 'Цифра',
    beginner: 'Новачок',
    freestyle: 'Фрістайл',
    lr: '10" LR',
    touch: 'Екранні стіки',
    gamepad: 'Геймпад / RC',
    navHome: 'Головна',
    navGuide: '3D',
    navParts: 'Деталі',
    navFly: 'Політ',
    navCheck: 'Чек-лист'
  },
  en: {
    welcomeTitle: 'FPV 10" Studio',
    welcomeSub: '3D build guide, parts reference, and Mode 2 flight simulator.',
    btnStartFly: 'Start Flying',
    btnOpenGuide: 'Open 3D Guide',
    secMode: 'Video & Flight Mode',
    secPrefs: 'Interface & Controls',
    lblLang: 'Language',
    lblTheme: 'Theme',
    lblPreset: 'Flight Preset (Rates)',
    lblControl: 'Input',
    dark: 'Dark',
    light: 'Light',
    analog: 'Analog',
    digital: 'Digital',
    beginner: 'Beginner',
    freestyle: 'Freestyle',
    lr: '10" LR',
    touch: 'Touch Sticks',
    gamepad: 'Gamepad / RC',
    navHome: 'Home',
    navGuide: '3D',
    navParts: 'Parts',
    navFly: 'Fly',
    navCheck: 'Checklist'
  }
};

const STORAGE_KEY = 'fpv_settings_v1';

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f1f5f9' : '#0b1120');
}
