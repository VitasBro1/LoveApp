/* =========================================================
   «Наше время вместе» — логика приложения (vanilla JS)
   Все данные хранятся в localStorage. Комментарии на русском.
   ========================================================= */

'use strict';

/* ---------- Ключи localStorage ---------- */
const STORAGE = {
  start: 'nv_start_date',   // timestamp начала отношений
  guy: 'nv_photo_guy',      // base64 фото парня
  girl: 'nv_photo_girl',    // base64 фото девушки
  theme: 'nv_theme',        // 'romance' | 'night'
  music: 'nv_music',        // '1' | '0' — должно ли музыка играть
  musicName: 'nv_music_name' // имя загруженного трека
};

const DAY_MS = 24 * 60 * 60 * 1000;

/* IndexedDB для аудио: localStorage слишком мал для mp3 */
const DB_NAME = 'our-time-db';
const DB_STORE = 'audio';
let audioUrl = null;      // object URL для Blob из IndexedDB
let audioLoaded = false;  // загружен ли трек

/* Небольшая цитата/комплимент — показывается случайно */
const QUOTES = [
  'Ты — моё любимое «насовсем». ❤️',
  'С тобой даже обычный вторник становится праздником.',
  'Я не считаю дни. Я просто каждый день выбираю тебя. 💗',
  'Твоя улыбка — моё любимое место в мире.',
  'Мы не просто вместе. Мы — команда. 💞',
  'Если бы можно было сохранить момент — я бы сохранил этот.',
  'Ты делаешь мою обычную жизнь сказкой. ✨',
  'Любовь — это когда «я» и «ты» вдруг стали «мы».',
  'Обнимаю тебя мысленно прямо сейчас. 🤍',
  'Спасибо, что ты есть. Просто спасибо. 🌸',
  'Ты — лучшее, что случилось со мной.',
  'Наше время вместе — моя любимая статья в календаре. 📖',
  'Даже когда рядом тихо — с тобой хорошо. 💕',
  'Я бы снова выбрал тебя. И ещё раз. И ещё. ❤️'
];

/* ---------- Удобные ссылки на элементы ---------- */
const $ = (id) => document.getElementById(id);

const els = {
  onboarding: $('onboarding'),
  app: $('app'),
  welcome: $('welcome'),

  startDateInput: $('startDateInput'),
  startBtn: $('startBtn'),
  startDateLabel: $('startDateLabel'),
  editDateBtn: $('editDateBtn'),

  themeBtn: $('themeBtn'),
  musicBtn: $('musicBtn'),
  musicHint: $('musicHint'),
  changeMusicBtn: $('changeMusicBtn'),
  musicFile: $('musicFile'),
  bgMusic: $('bgMusic'),
  settingsBtn: $('settingsBtn'),
  installBtn: $('installBtn'),

  guyBtn: $('guyBtn'), girlBtn: $('girlBtn'),
  guyFile: $('guyFile'), girlFile: $('girlFile'),
  guyImg: $('guyImg'), girlImg: $('girlImg'),
  guyPlaceholder: $('guyPlaceholder'), girlPlaceholder: $('girlPlaceholder'),

  daysBig: $('daysBig'),
  daysValue: $('daysValue'),
  hoursValue: $('hoursValue'),
  minutesValue: $('minutesValue'),
  secondsValue: $('secondsValue'),

  sendHeartBtn: $('sendHeartBtn'),
  floatingLayer: $('floatingLayer'),
  burstLayer: $('burstLayer'),

  monthsValue: $('monthsValue'),
  monthsWord: $('monthsWord'),
  annivDate: $('annivDate'),
  annivDays: $('annivDays'),

  quoteText: $('quoteText'),
  nextQuoteBtn: $('nextQuoteBtn'),

  settingsModal: $('settingsModal'),
  editDateInput: $('editDateInput'),
  saveDateBtn: $('saveDateBtn'),

  installModal: $('installModal'),
  installNowBtn: $('installNowBtn'),

  toast: $('toast')
};

/* Состояние приложения в памяти */
const state = {
  start: null,          // Date
  theme: 'romance',
  music: false,
  lastQuoteIndex: -1
};

let timerId = null;
let toastTimer = null;
let deferredPrompt = null; // событие beforeinstallprompt для Android

/* =========================================================
   Утилиты
   ========================================================= */

/* localStorage может быть запрещён (приватный режим) — не даём упасть */
function safeGet(key) {
  try { return localStorage.getItem(key); } catch (_) { return null; }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (_) {
    toast('Не хватает места в памяти телефона');
    return false;
  }
}

function parseStoredDate(raw) {
  if (!raw) return null;
  const timestamp = Number(raw);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

/* Дата для <input type="datetime-local"> с учётом местного часового пояса */
function toLocalInputValue(date) {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return shifted.toISOString().slice(0, 16);
}

function formatDate(date) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'long', year: 'numeric'
  }).format(date);
}

function formatShortDate(date) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'long'
  }).format(date);
}

/* Русские склонения для «день/дня/дней» и «месяц/месяца/месяцев» */
function plural(n, one, few, many) {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/* Дата n-й месячной годовщины (31 января → 28/29 февраля) */
function anniversaryDate(start, monthsAhead) {
  const year = start.getFullYear();
  const month = start.getMonth() + monthsAhead;
  const targetYear = year + Math.floor(month / 12);
  const targetMonth = ((month % 12) + 12) % 12;
  const day = Math.min(start.getDate(), daysInMonth(targetYear, targetMonth));
  return new Date(targetYear, targetMonth, day, 0, 0, 0, 0);
}

/* Сколько полных календарных месяцев уже вместе */
function monthsTogether(start, now) {
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  const anchorDay = Math.min(start.getDate(), daysInMonth(now.getFullYear(), now.getMonth()));
  if (now.getDate() < anchorDay) months -= 1;
  return Math.max(0, months);
}

/* Ближайшая месячная годовщина (сегодняшняя считается пройденной после 00:00) */
function nextAnniversary(start, now) {
  const completed = monthsTogether(start, now);
  const candidate = anniversaryDate(start, completed + 1);
  return candidate > now ? candidate : anniversaryDate(start, completed + 2);
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 2600);
}

/* Плавная анимация цифр: перезапускаем CSS-анимацию только при изменении */
function setAnimated(el, value) {
  const text = String(value);
  if (el.textContent === text) return;
  el.textContent = text;
  el.classList.remove('tick');
  void el.offsetWidth; // принудительный reflow для перезапуска анимации
  el.classList.add('tick');
}

/* =========================================================
   Тема и музыка
   ========================================================= */

function applyTheme(theme) {
  state.theme = theme === 'night' ? 'night' : 'romance';
  document.documentElement.dataset.theme = state.theme;

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const iosMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  const isNight = state.theme === 'night';

  if (themeMeta) themeMeta.setAttribute('content', isNight ? '#171428' : '#ff6b8a');
  if (iosMeta) iosMeta.setAttribute('content', isNight ? 'black-translucent' : 'default');

  els.themeBtn.textContent = isNight ? '☀️' : '🌙';
  els.themeBtn.title = isNight ? 'Включить романтику' : 'Включить ночь';
  els.themeBtn.setAttribute('aria-label', els.themeBtn.title);
}

/* =========================================================
   Музыка: загрузка файла в IndexedDB и воспроизведение
   ========================================================= */

/* Открываем (или создаём) базу для аудио */
function openMusicDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DB_STORE)) {
        request.result.createObjectStore(DB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveAudioBlob(blob) {
  const db = await openMusicDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(blob, 'bgm');
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function loadAudioBlob() {
  const db = await openMusicDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const request = tx.objectStore(DB_STORE).get('bgm');
    request.onsuccess = () => { db.close(); resolve(request.result || null); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}

/* Создаём объектный URL и показываем имя трека */
function applyAudioSource(blob) {
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = URL.createObjectURL(blob);
  els.bgMusic.src = audioUrl;
  audioLoaded = true;
}

/* Кнопка 🎵 и подсказка отражают реальное состояние плеера */
function updateMusicUI() {
  const playing = audioLoaded && !els.bgMusic.paused;
  const name = safeGet(STORAGE.musicName) || 'моя музыка';

  els.musicBtn.textContent = playing ? '🎶' : '🎵';
  els.musicBtn.classList.toggle('active', playing);
  els.musicBtn.setAttribute('aria-pressed', String(playing));
  els.musicHint.textContent = audioLoaded ? `${playing ? '🎶' : '🎵'} ${name}` : '🎵 добавьте свой mp3';
  els.musicHint.title = audioLoaded ? name : 'Выбрать аудиофайл';
  els.changeMusicBtn.hidden = !audioLoaded;
}

/* Выбор файла → сохранение в IndexedDB → автозапуск */
async function saveMusic(file) {
  const isAudio = file && (
    file.type.startsWith('audio/') || /\.(mp3|m4a|ogg|wav|aac)$/i.test(file.name)
  );

  if (!isAudio) {
    toast('Выбери аудиофайл 🎵');
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    toast('Файл больше 8 МБ — выбери поменьше');
    return;
  }

  try {
    await saveAudioBlob(file);
    safeSet(STORAGE.musicName, file.name.replace(/\.[^.]+$/, ''));
    applyAudioSource(file);

    state.music = true;
    safeSet(STORAGE.music, '1');

    try {
      await els.bgMusic.play();
      toast('Музыка загружена и играет 🎶');
    } catch (_) {
      toast('Музыка загружена. Нажми 🎵, чтобы включить');
    }
    updateMusicUI();
  } catch (_) {
    toast('Не удалось сохранить музыку');
  }
}

/* Клик по 🎵: если трека нет — выбор файла, иначе play/pause */
async function toggleMusic() {
  if (!audioLoaded) {
    els.musicFile.click();
    return;
  }

  if (els.bgMusic.paused) {
    try {
      await els.bgMusic.play();
      state.music = true;
      toast('Музыка играет 🎶');
    } catch (_) {
      state.music = false;
      toast('Браузер заблокировал звук — нажми ещё раз');
    }
  } else {
    els.bgMusic.pause();
    state.music = false;
    toast('Музыка выключена');
  }

  safeSet(STORAGE.music, state.music ? '1' : '0');
  updateMusicUI();
}

/* Восстанавливаем трек после перезапуска приложения */
async function initMusic() {
  try {
    const blob = await loadAudioBlob();
    if (blob) applyAudioSource(blob);

    if (blob && safeGet(STORAGE.music) === '1') {
      try {
        await els.bgMusic.play();
        state.music = true;
      } catch (_) {
        // Автозапуск со звуком браузеры часто блокируют — ждём нажатия
        state.music = false;
      }
    } else {
      state.music = false;
    }
    updateMusicUI();
  } catch (_) {
    updateMusicUI();
  }
}

/* =========================================================
   Фотографии: выбор, сжатие через canvas, сохранение base64
   ========================================================= */

/* Читаем файл и уменьшаем до maxSize по длинной стороне */
async function compressImage(file, maxSize = 800, quality = 0.78) {
  let source = null;

  // createImageBitmap учитывает EXIF-поворот фотографий с iPhone
  if ('createImageBitmap' in window) {
    try {
      source = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (_) {
      source = null;
    }
  }

  // Fallback для браузеров без createImageBitmap
  if (!source) {
    source = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Не удалось прочитать изображение'));
      };
      img.src = url;
    });
  }

  try {
    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    const scale = Math.min(1, maxSize / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Белый фон: JPEG не поддерживает прозрачность
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);

    // WebP меньше по размеру, если браузер его поддерживает
    const webp = canvas.toDataURL('image/webp', quality);
    const dataUrl = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality);
    return dataUrl;
  } finally {
    if (typeof source.close === 'function') source.close();
  }
}

function applyPhoto(slot, dataUrl) {
  const img = slot === 'guy' ? els.guyImg : els.girlImg;
  const placeholder = slot === 'guy' ? els.guyPlaceholder : els.girlPlaceholder;

  if (dataUrl) {
    img.src = dataUrl;
    img.hidden = false;
    placeholder.hidden = true;
  } else {
    img.removeAttribute('src');
    img.hidden = true;
    placeholder.hidden = false;
  }
}

/* Пытаемся сохранить фото; если не влезло — повторяем с меньшим качеством */
async function savePhoto(slot, file) {
  if (!file || !file.type.startsWith('image/')) {
    toast('Выбери файл-картинку 🖼️');
    return;
  }

  try {
    let data = await compressImage(file, 800, 0.78);
    let saved = safeSet(STORAGE[slot], data);

    if (!saved) {
      data = await compressImage(file, 640, 0.58);
      saved = safeSet(STORAGE[slot], data);
    }

    if (saved) {
      applyPhoto(slot, data);
      toast('Фото сохранено ❤️');
    }
  } catch (_) {
    toast('Не удалось обработать фото');
  }
}

function loadPhotos() {
  applyPhoto('guy', safeGet(STORAGE.guy));
  applyPhoto('girl', safeGet(STORAGE.girl));
}

/* =========================================================
   Счётчик, месяцы, годовщина, достижения
   ========================================================= */

function updateTime() {
  if (!state.start) return;

  const diff = Math.max(0, Date.now() - state.start.getTime());
  const totalSeconds = Math.floor(diff / 1000);

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  setAnimated(els.daysBig, days);
  setAnimated(els.daysValue, days);
  setAnimated(els.hoursValue, hours);
  setAnimated(els.minutesValue, minutes);
  setAnimated(els.secondsValue, seconds);
}

function updateDates() {
  if (!state.start) return;
  const now = new Date();

  els.startDateLabel.textContent = formatDate(state.start);

  const months = monthsTogether(state.start, now);
  els.monthsValue.textContent = String(months);
  els.monthsWord.textContent = plural(months, 'месяц', 'месяца', 'месяцев');

  const next = nextAnniversary(state.start, now);
  const daysLeft = Math.max(0, Math.ceil((next.getTime() - now.getTime()) / DAY_MS));
  els.annivDate.textContent = formatShortDate(next);
  els.annivDays.textContent = `через ${daysLeft} ${plural(daysLeft, 'день', 'дня', 'дней')} 💗`;
}

function renderAchievement(id, achieved, progress, note) {
  const item = $(`${id}Item`);
  const status = $(`${id}Status`);
  const bar = $(`${id}Bar`);
  if (!item || !status || !bar) return;

  item.classList.toggle('unlocked', achieved);
  status.textContent = achieved ? 'получено 🎉' : note;
  bar.style.width = `${Math.max(0, Math.min(100, progress))}%`;
}

function updateAchievements() {
  if (!state.start) return;

  const now = Date.now();
  const elapsed = Math.max(0, now - state.start.getTime());

  /* 100 и 500 дней */
  [100, 500].forEach((target) => {
    const targetMs = target * DAY_MS;
    const remaining = Math.max(0, Math.ceil((targetMs - elapsed) / DAY_MS));
    renderAchievement(
      `ach${target}`,
      elapsed >= targetMs,
      (elapsed / targetMs) * 100,
      `ещё ${remaining} ${plural(remaining, 'день', 'дня', 'дней')}`
    );
  });

  /* 1 год — по календарю, а не «365 дней» (високосные года) */
  const yearDate = anniversaryDate(state.start, 12);
  const achieved = now >= yearDate.getTime();
  const remaining = Math.max(0, Math.ceil((yearDate.getTime() - now) / DAY_MS));
  renderAchievement(
    'achYear',
    achieved,
    (elapsed / Math.max(1, yearDate.getTime() - state.start.getTime())) * 100,
    `ещё ${remaining} ${plural(remaining, 'день', 'дня', 'дней')}`
  );
}

function updateAll() {
  updateTime();
  updateDates();
  updateAchievements();
}

/* =========================================================
   Цитаты, сердечки, приветствие
   ========================================================= */

function showRandomQuote() {
  let index = Math.floor(Math.random() * QUOTES.length);
  // Стараемся не повторять предыдущую цитату подряд
  if (QUOTES.length > 1 && index === state.lastQuoteIndex) {
    index = (index + 1) % QUOTES.length;
  }
  state.lastQuoteIndex = index;
  els.quoteText.textContent = QUOTES[index];
}

/* Фон: медленно поднимающиеся сердечки и лепестки */
function buildFloatingHearts() {
  const symbols = ['❤️', '💕', '🌸', '💗', '✨'];
  const count = window.innerWidth < 380 ? 10 : 15;

  for (let i = 0; i < count; i += 1) {
    const item = document.createElement('span');
    item.className = 'float-item';
    item.textContent = symbols[Math.floor(Math.random() * symbols.length)];
    item.style.left = `${Math.random() * 100}vw`;
    item.style.setProperty('--size', `${12 + Math.random() * 18}px`);
    item.style.setProperty('--duration', `${14 + Math.random() * 13}s`);
    item.style.setProperty('--delay', `${-Math.random() * 22}s`);
    item.style.setProperty('--drift', `${Math.random() * 140 - 70}px`);
    els.floatingLayer.appendChild(item);
  }
}

/* Кнопка «Отправить сердечко»: разлёт + вибрация */
function sendHearts() {
  if ('vibrate' in navigator) {
    navigator.vibrate([25, 35, 55]);
  }

  const rect = els.sendHeartBtn.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const total = 16;

  for (let i = 0; i < total; i += 1) {
    const heart = document.createElement('span');
    heart.className = 'burst-heart';
    heart.textContent = i % 4 === 0 ? '💕' : '❤️';

    const angle = (Math.PI * 2 * i) / total + (Math.random() * 0.5 - 0.25);
    const distance = 90 + Math.random() * 150;

    heart.style.setProperty('--left', `${centerX}px`);
    heart.style.setProperty('--top', `${centerY}px`);
    heart.style.setProperty('--tx', `${Math.cos(angle) * distance}px`);
    heart.style.setProperty('--ty', `${Math.sin(angle) * distance - 40}px`);
    heart.style.setProperty('--rot', `${Math.random() * 140 - 70}deg`);
    heart.style.setProperty('--duration', `${900 + Math.random() * 500}ms`);

    els.burstLayer.appendChild(heart);
    heart.addEventListener('animationend', () => heart.remove(), { once: true });
    setTimeout(() => heart.remove(), 1900); // страховка, если анимация не сработала
  }

  toast('Сердечко отправлено ❤️');
}

function playWelcome() {
  els.welcome.hidden = false;
  els.welcome.classList.remove('leaving');

  const finish = () => {
    els.welcome.classList.add('leaving');
    setTimeout(() => {
      els.welcome.hidden = true;
      els.welcome.classList.remove('leaving');
    }, 550);
  };

  const timer = setTimeout(finish, 2600);
  els.welcome.onclick = () => {
    clearTimeout(timer);
    finish();
  };
}

/* =========================================================
   Экраны и модалки
   ========================================================= */

function showApp(isFirstTime = false) {
  els.onboarding.hidden = true;
  els.app.hidden = false;
  loadPhotos();
  showRandomQuote();
  updateAll();

  clearInterval(timerId);
  timerId = setInterval(updateTime, 1000); // живой отсчёт каждую секунду

  if (isFirstTime) playWelcome();
}

function openModal(modal) {
  modal.hidden = false;
}

function closeModal(modal) {
  modal.hidden = true;
}

function openSettings() {
  els.editDateInput.value = toLocalInputValue(state.start || new Date());
  els.editDateInput.max = toLocalInputValue(new Date());
  openModal(els.settingsModal);
  setTimeout(() => els.editDateInput.focus(), 50);
}

function saveEditedDate() {
  const raw = els.editDateInput.value;
  const timestamp = raw ? new Date(raw).getTime() : NaN;

  if (!Number.isFinite(timestamp) || timestamp > Date.now()) {
    toast('Проверь дату: она не может быть в будущем');
    return;
  }

  safeSet(STORAGE.start, String(timestamp));
  state.start = new Date(timestamp);
  closeModal(els.settingsModal);
  updateAll();
  toast('Дата обновлена ❤️');
}

/* =========================================================
   Регистрация Service Worker (офлайн)
   ========================================================= */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .catch((error) => console.warn('Service Worker не зарегистрирован:', error));
  });
}

/* =========================================================
   Привязка событий
   ========================================================= */

function bindEvents() {
  /* Онбординг */
  els.startDateInput.max = toLocalInputValue(new Date());
  els.startBtn.addEventListener('click', () => {
    const raw = els.startDateInput.value;
    const timestamp = raw ? new Date(raw).getTime() : NaN;

    if (!Number.isFinite(timestamp)) {
      toast('Выбери дату и время ❤️');
      return;
    }
    if (timestamp > Date.now()) {
      toast('Дата не может быть в будущем');
      return;
    }

    safeSet(STORAGE.start, String(timestamp));
    state.start = new Date(timestamp);
    showApp(true);
  });

  /* Дата: шестерёнка и карандаш */
  els.settingsBtn.addEventListener('click', openSettings);
  els.editDateBtn.addEventListener('click', openSettings);
  els.saveDateBtn.addEventListener('click', saveEditedDate);

  /* Тема и музыка */
  els.themeBtn.addEventListener('click', () => {
    const next = state.theme === 'night' ? 'romance' : 'night';
    applyTheme(next);
    safeSet(STORAGE.theme, next);
    toast(next === 'night' ? 'Ночь наступила 🌙' : 'Романтика включена 🌸');
  });

  /* Музыка: выбор файла, play/pause и смена трека */
  els.musicBtn.addEventListener('click', toggleMusic);
  els.musicHint.addEventListener('click', toggleMusic);
  els.changeMusicBtn.addEventListener('click', () => els.musicFile.click());
  els.musicFile.addEventListener('change', (event) => {
    const file = event.target.files && event.target.files[0];
    if (file) saveMusic(file);
    event.target.value = ''; // позволяет выбрать тот же файл повторно
  });
  els.bgMusic.addEventListener('play', updateMusicUI);
  els.bgMusic.addEventListener('pause', updateMusicUI);

  /* Фото */
  [['guy', els.guyBtn, els.guyFile], ['girl', els.girlBtn, els.girlFile]].forEach(([slot, button, input]) => {
    button.addEventListener('click', () => input.click());
    input.addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) savePhoto(slot, file);
      event.target.value = ''; // позволяет выбрать тот же файл повторно
    });
  });

  /* Сердечки, цитаты */
  els.sendHeartBtn.addEventListener('click', sendHearts);
  els.nextQuoteBtn.addEventListener('click', showRandomQuote);

  /* Установка */
  els.installBtn.addEventListener('click', () => openModal(els.installModal));

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    els.installNowBtn.hidden = false; // появится только в поддерживаемых браузерах
  });

  els.installNowBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
    deferredPrompt = null;
    els.installNowBtn.hidden = true;
    if (choice && choice.outcome === 'accepted') toast('Устанавливаем приложение ❤️');
  });

  window.addEventListener('appinstalled', () => {
    els.installNowBtn.hidden = true;
    toast('Приложение установлено ❤️');
  });

  /* Закрытие модалок по фону, крестику и Escape */
  document.querySelectorAll('.modal').forEach((modal) => {
    modal.addEventListener('click', (event) => {
      if (event.target.hasAttribute('data-close')) closeModal(modal);
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      document.querySelectorAll('.modal:not([hidden])').forEach(closeModal);
    }
  });
}

/* =========================================================
   Запуск
   ========================================================= */

function init() {
  state.theme = safeGet(STORAGE.theme) || 'romance';
  applyTheme(state.theme);

  state.start = parseStoredDate(safeGet(STORAGE.start));

  buildFloatingHearts();
  bindEvents();
  initMusic(); // асинхронно восстановим трек из IndexedDB
  registerServiceWorker();

  if (state.start) {
    showApp(false);
  } else {
    els.onboarding.hidden = false;
    els.app.hidden = true;
  }
}

init();
