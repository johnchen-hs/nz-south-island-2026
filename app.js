/* ==========================================================================
   NZ South Island 16-Day Road Trip PWA — Core Logic
   Zero external dependencies · Web Crypto AES-256-GCM · Offline-first
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    theme: 'nz2026_theme_mode',
    mapApp: 'nz2026_map_app',
    rememberedData: 'nz2026_cached_trip_v1',
    rememberedHash: 'nz2026_cached_hash_v1',
    checks: 'nz2026_checks_v1',
    customItems: 'nz2026_custom_items_v1',
    dayNotes: 'nz2026_day_notes_v1',
    lockboxNotes: 'nz2026_lockbox_notes_v1',
    quickMemo: 'nz2026_quick_memo_v1',
    fxRate: 'nz2026_fx_rate_v1',
    fxMeta: 'nz2026_fx_meta_v1',
    expenses: 'nz2026_expenses_v1',
    weatherCache: 'nz2026_weather_cache_v1',
    geminiKey: 'nz2026_gemini_key_local_v1',
    geminiModel: 'nz2026_gemini_model_v1',
    menuHistory: 'nz2026_menu_history_v1',
    historyLog: 'nz2026_history_guide_log_v1',
    orderCarts: 'nz2026_order_carts_v1',
    customSouvenirs: 'nz2026_custom_souvenirs_v1',
    stayOverrides: 'nz2026_stay_overrides_v1',
    airportTransfer: 'nz2026_airport_transfer_v1'
  };

  const state = {
    trip: null,
    encryptedPayload: null,
    activeTab: 'itinerary',
    activeDayIndex: 0,
    showRouteMap: false,
    bookingSubtab: 'stays',
    foodFilter: '全部',
    checklistSubtab: 'pretrip',
    themeMode: localStorage.getItem(STORAGE_KEYS.theme) || 'auto',
    mapApp: localStorage.getItem(STORAGE_KEYS.mapApp) || 'google',
    checks: loadJSON(STORAGE_KEYS.checks, {}),
    customItems: loadJSON(STORAGE_KEYS.customItems, {}),
    dayNotes: loadJSON(STORAGE_KEYS.dayNotes, {}),
    lockboxNotes: loadJSON(STORAGE_KEYS.lockboxNotes, {}),
    stayOverrides: loadJSON(STORAGE_KEYS.stayOverrides, {}),
    airportTransfer: loadJSON(STORAGE_KEYS.airportTransfer, null),
    quickMemo: loadJSON(STORAGE_KEYS.quickMemo, {
      plate: '',
      fuelType: '91 無鉛汽油（取車確認）',
      insurance: '',
      other: ''
    }),
    fx: {
      expr: '100',
      justEvaluated: false,
      direction: 'nzd2twd',
      rate: parseFloat(localStorage.getItem(STORAGE_KEYS.fxRate)) || 17.9,
      meta: loadJSON(STORAGE_KEYS.fxMeta, {
        updatedAt: '',
        dateLabel: '',
        source: '預設參考匯率',
        manual: false
      }),
      loading: false,
      holiday15: false,
      card2: false
    },
    expenses: loadJSON(STORAGE_KEYS.expenses, []),
    weatherCache: loadJSON(STORAGE_KEYS.weatherCache, {}),
    weatherLoading: false,
    geminiKey: localStorage.getItem(STORAGE_KEYS.geminiKey) || '',
    geminiModel: (() => {
      const saved = localStorage.getItem(STORAGE_KEYS.geminiModel);
      if (!saved) return 'gemini-helium';
      if (saved === 'gemini-4-hydrogen' && !localStorage.getItem('nz2026_helium_migrated_v1')) {
        localStorage.setItem(STORAGE_KEYS.geminiModel, 'gemini-helium');
        localStorage.setItem('nz2026_helium_migrated_v1', '1');
        return 'gemini-helium';
      }
      return saved;
    })(),
    menu: {
      mode: 'translate',
      holiday15: false,
      extraNote: '',
      photos: [],
      loading: false,
      resultText: '',
      errorText: '',
      sectionFilter: 'all',
      expandAll: false,
      expandedDishes: {},
      history: loadJSON(STORAGE_KEYS.menuHistory, [])
    },
    historyGuide: {
      mode: 'architecture',
      locationHint: '',
      extraNote: '',
      photos: [],
      loading: false,
      resultText: '',
      errorText: '',
      speaking: false,
      history: loadJSON(STORAGE_KEYS.historyLog, [])
    },
    bookedMenus: null,
    bookedMenuView: {
      key: '',
      sectionFilter: 'all',
      holiday15: false,
      expandAll: false,
      expandedDishes: {}
    },
    orderCarts: loadJSON(STORAGE_KEYS.orderCarts, {}),
    waiterNotes: {
      share: true,
      medRare: false,
      water: false,
      lessSpicy: false,
      noNuts: false,
      custom: ''
    },
    souvenirs: null,
    souvenirFilter: 'all',
    customSouvenirs: loadJSON(STORAGE_KEYS.customSouvenirs, []),
    storagePersisted: null
  };

  /* ---------- Utilities ---------- */
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore storage quota errors
    }
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
  }

  async function copyText(text, label) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(`已複製 ${label || text}`);
    } catch {
      showToast('複製失敗，請手動選取');
    }
  }

  function buildMapUrl(query) {
    const q = encodeURIComponent(query);
    if (state.mapApp === 'apple') {
      return `https://maps.apple.com/?q=${q}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${q}`;
  }

  /* ---------- Web Crypto Vault (PBKDF2 + AES-256-GCM) ---------- */
  const CryptoVault = {
    async deriveKey(password, saltBytes, iterations) {
      const enc = new TextEncoder();
      const baseKey = await crypto.subtle.importKey(
        'raw',
        enc.encode(password),
        'PBKDF2',
        false,
        ['deriveKey']
      );
      return crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: saltBytes,
          iterations: iterations || 250000,
          hash: 'SHA-256'
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    },

    async encryptObject(obj, password) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const iterations = 600000;
      const key = await this.deriveKey(password, salt, iterations);
      const plaintext = new TextEncoder().encode(JSON.stringify(obj));
      const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
      return {
        initialized: true,
        version: 1,
        alg: 'AES-GCM',
        kdf: 'PBKDF2',
        hash: 'SHA-256',
        iterations,
        salt: bytesToBase64(salt),
        iv: bytesToBase64(iv),
        ct: bytesToBase64(new Uint8Array(cipherBuf)),
        updatedAt: new Date().toISOString()
      };
    },

    async decryptObject(payload, password) {
      const salt = base64ToBytes(payload.salt);
      const iv = base64ToBytes(payload.iv);
      const ct = base64ToBytes(payload.ct);
      const key = await this.deriveKey(password, salt, payload.iterations || 250000);
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      return JSON.parse(new TextDecoder().decode(plainBuf));
    }
  };

  /* ---------- Theme Management (Auto / Lake Light / Dark Sky) ---------- */
  const mediaDark = window.matchMedia('(prefers-color-scheme: dark)');

  function applyTheme(mode) {
    state.themeMode = mode;
    localStorage.setItem(STORAGE_KEYS.theme, mode);
    const resolved = mode === 'auto' ? (mediaDark.matches ? 'dark' : 'light') : mode;
    document.documentElement.setAttribute('data-resolved-theme', resolved);

    const metaTheme = document.getElementById('metaThemeColor');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolved === 'dark' ? '#0B141A' : '#F3F7F6');
    }

    const labelMap = { auto: '自動', light: '湖泊淺', dark: '暗空深' };
    const quickLabel = document.getElementById('quickThemeLabel');
    if (quickLabel) quickLabel.textContent = labelMap[mode] || '自動';
  }

  mediaDark.addEventListener('change', () => {
    if (state.themeMode === 'auto') applyTheme('auto');
  });

  function cycleTheme() {
    const order = ['auto', 'light', 'dark'];
    const next = order[(order.indexOf(state.themeMode) + 1) % order.length];
    applyTheme(next);
    const toastNames = { auto: '主題：跟隨 iPhone 系統', light: '主題：紐西蘭湖泊淺色', dark: '主題：暗空保護區深色' };
    showToast(toastNames[next]);
    if (state.activeTab === 'tools') renderMain();
  }

  /* ---------- Trip Date Helpers ---------- */
  function getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function detectDefaultDayIndex(days) {
    const today = getTodayISO();
    const idx = days.findIndex((d) => d.date === today);
    return idx >= 0 ? idx : 0;
  }

  function getCountdownBadge(meta) {
    const today = new Date(getTodayISO() + 'T00:00:00');
    const start = new Date(meta.startDate + 'T00:00:00');
    const end = new Date(meta.endDate + 'T00:00:00');
    const diffDays = Math.round((start - today) / 86400000);
    if (diffDays > 0) return `距離出發 ${diffDays} 天`;
    if (today >= start && today <= end) {
      const currentDay = Math.round((today - start) / 86400000) + 1;
      return `旅途進行中 · Day ${currentDay}/16`;
    }
    return '16 天精彩回憶';
  }

  /* ---------- Init & Auth ---------- */
  async function loadEncryptedPayload() {
    const notice = document.getElementById('uninitNotice');
    const unlockBtn = document.getElementById('unlockBtn');
    const errBox = document.getElementById('lockError');
    errBox?.classList.add('hidden');

    try {
      let res = null;
      if (navigator.onLine) {
        try {
          res = await fetch(`./trip-data.enc.json?t=${Date.now()}`, { cache: 'no-store' });
        } catch {
          res = null;
        }
      }
      if (!res || !res.ok) {
        res = await fetch('./trip-data.enc.json');
      }
      if (!res || !res.ok) throw new Error('無法讀取行程加密檔');
      const payload = await res.json();
      state.encryptedPayload = payload;

      if (!payload.initialized || !payload.ct) {
        notice?.classList.remove('hidden');
        if (unlockBtn) {
          unlockBtn.disabled = true;
          unlockBtn.style.opacity = '0.5';
        }
        return false;
      }

      notice?.classList.add('hidden');
      if (unlockBtn) {
        unlockBtn.disabled = false;
        unlockBtn.style.opacity = '1';
      }

      // Auto-unlock if previously remembered on this device and matches current ciphertext version
      const savedHash = localStorage.getItem(STORAGE_KEYS.rememberedHash);
      const savedTrip = loadJSON(STORAGE_KEYS.rememberedData, null);
      const payloadSig = `${payload.updatedAt || ''}:${payload.salt || ''}`;
      if (savedTrip && savedHash === payloadSig) {
        openUnlockedApp(savedTrip);
        return true;
      }
      return true;
    } catch (err) {
      // Fallback to remembered local cache when offline
      const savedTrip = loadJSON(STORAGE_KEYS.rememberedData, null);
      if (savedTrip) {
        openUnlockedApp(savedTrip);
        return true;
      }
      showLockError('無法載入行程檔案，請確認網路連線後再試。');
      return false;
    }
  }

  async function requestPersistentStorage() {
    try {
      if (navigator.storage && typeof navigator.storage.persisted === 'function') {
        let granted = await navigator.storage.persisted();
        if (!granted && typeof navigator.storage.persist === 'function') {
          granted = await navigator.storage.persist();
        }
        state.storagePersisted = !!granted;
        if (state.trip && state.activeTab === 'tools') renderMain();
      }
    } catch {
      // Ignore unsupported environments
    }
  }

  async function initApp() {
    applyTheme(state.themeMode);
    registerServiceWorker();
    requestPersistentStorage();
    bindGlobalEvents();

    document.getElementById('reloadEncBtn')?.addEventListener('click', async () => {
      const btn = document.getElementById('reloadEncBtn');
      if (btn) { btn.disabled = true; btn.textContent = '同步中…'; }
      const ok = await loadEncryptedPayload();
      if (btn) { btn.disabled = false; btn.textContent = '🔄 重新同步最新行程檔'; }
      if (ok) showToast('已同步最新加密行程檔，請輸入密碼解鎖！');
      else showToast('仍未讀到新版，請確認網路後再試一次');
    });

    // Support preview mode if host injects window.__PREVIEW_TRIP_DATA__
    if (window.__PREVIEW_TRIP_DATA__) {
      openUnlockedApp(window.__PREVIEW_TRIP_DATA__);
      return;
    }

    await loadEncryptedPayload();
  }

  function showLockError(msg) {
    const el = document.getElementById('lockError');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  /* ---------- Weather Service (Open-Meteo + Offline Cache) ---------- */
  const WeatherService = {
    decodeWmo(code) {
      if (code === 0) return { icon: '☀️', label: '晴朗' };
      if (code === 1 || code === 2) return { icon: '⛅', label: '晴時多雲' };
      if (code === 3) return { icon: '☁️', label: '多雲陰天' };
      if (code === 45 || code === 48) return { icon: '🌫️', label: '有霧' };
      if ([51, 53, 55, 56, 57].includes(code)) return { icon: '🌦️', label: '毛毛雨' };
      if ([61, 63, 65, 66, 67].includes(code)) return { icon: '🌧️', label: '降雨' };
      if ([71, 73, 75, 77, 85, 86].includes(code)) return { icon: '❄️', label: '高海拔降雪' };
      if ([80, 81, 82].includes(code)) return { icon: '🌦️', label: '局部陣雨' };
      if ([95, 96, 99].includes(code)) return { icon: '⛈️', label: '雷雨' };
      return { icon: '🌤️', label: '多雲時晴' };
    },

    getForDay(dayObj) {
      const w = dayObj.weather;
      if (!w) return null;
      const locCache = state.weatherCache[w.locId];
      if (!locCache || !locCache.dailyByDate) return null;
      // Day 1 is overnight flight; show Day 2 landing weather if available
      const lookupDate = dayObj.day === 1 ? (state.trip?.days?.[1]?.date || dayObj.date) : dayObj.date;
      const rec = locCache.dailyByDate[lookupDate];
      if (!rec) return null;
      return { ...rec, fetchedAt: locCache.fetchedAt };
    },

    formatUpdatedTime(iso) {
      if (!iso) return '';
      try {
        const dt = new Date(iso);
        const mm = String(dt.getMonth() + 1).padStart(2, '0');
        const dd = String(dt.getDate()).padStart(2, '0');
        const hh = String(dt.getHours()).padStart(2, '0');
        const mi = String(dt.getMinutes()).padStart(2, '0');
        return `${mm}/${dd} ${hh}:${mi} 更新`;
      } catch {
        return '';
      }
    },

    async prefetchAll(days, force = false) {
      if (!navigator.onLine) {
        if (force) showToast('目前離線，顯示已快取預報／氣候參考');
        return;
      }
      const uniqueLocs = new Map();
      days.forEach((d) => {
        if (d.weather && !uniqueLocs.has(d.weather.locId)) {
          uniqueLocs.set(d.weather.locId, d.weather);
        }
      });

      const now = Date.now();
      const staleMs = 3 * 60 * 60 * 1000; // 3 hours
      const toFetch = [];
      uniqueLocs.forEach((loc, locId) => {
        const existing = state.weatherCache[locId];
        if (force || !existing || !existing.fetchedAt || (now - new Date(existing.fetchedAt).getTime()) > staleMs) {
          toFetch.push(loc);
        }
      });

      if (!toFetch.length) {
        if (force) showToast('預報已是最新');
        return;
      }

      state.weatherLoading = true;
      if (force && state.activeTab === 'itinerary') renderMain();

      let updatedAny = false;
      await Promise.allSettled(
        toFetch.map(async (loc) => {
          const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset&timezone=Pacific%2FAuckland&forecast_days=16`;
          const res = await fetch(url);
          if (!res.ok) return;
          const json = await res.json();
          if (!json.daily || !json.daily.time) return;
          const dailyByDate = {};
          json.daily.time.forEach((dateStr, i) => {
            const sr = (json.daily.sunrise?.[i] || '').slice(11, 16);
            const ss = (json.daily.sunset?.[i] || '').slice(11, 16);
            dailyByDate[dateStr] = {
              code: json.daily.weather_code?.[i],
              tMax: Math.round(json.daily.temperature_2m_max?.[i]),
              tMin: Math.round(json.daily.temperature_2m_min?.[i]),
              rainProb: json.daily.precipitation_probability_max?.[i] ?? 0,
              windMax: Math.round(json.daily.wind_speed_10m_max?.[i] ?? 0),
              uvMax: Math.round((json.daily.uv_index_max?.[i] ?? 0) * 10) / 10,
              sunrise: sr,
              sunset: ss
            };
          });
          state.weatherCache[loc.locId] = {
            fetchedAt: new Date().toISOString(),
            dailyByDate
          };
          updatedAny = true;
        })
      );

      state.weatherLoading = false;
      if (updatedAny) {
        saveJSON(STORAGE_KEYS.weatherCache, state.weatherCache);
        if (force) showToast('已更新南島最新天氣預報（已存離線快取）');
      } else if (force) {
        showToast('暫時無法連線氣象服務，顯示氣候參考');
      }
      if (state.activeTab === 'itinerary') renderMain();
    }
  };

  async function loadBookedMenus() {
    if (state.bookedMenus) return state.bookedMenus;
    if (window.__PREVIEW_BOOKED_MENUS__) {
      state.bookedMenus = window.__PREVIEW_BOOKED_MENUS__;
      return state.bookedMenus;
    }
    try {
      const res = await fetch('./booked-menus.json');
      if (!res || !res.ok) return null;
      const data = await res.json();
      if (data && data.restaurants) {
        state.bookedMenus = data;
        if (state.trip && (state.activeTab === 'food' || state.activeTab === 'itinerary')) {
          renderMain();
        }
      }
      return state.bookedMenus;
    } catch {
      return null;
    }
  }

  function findBookedMenuKey(nameOrTitle) {
    const map = state.bookedMenus?.restaurants;
    if (!map || !nameOrTitle) return null;
    if (map[nameOrTitle]) return nameOrTitle;
    const text = String(nameOrTitle);
    for (const [key, entry] of Object.entries(map)) {
      const kws = Array.isArray(entry.matchKeywords) && entry.matchKeywords.length ? entry.matchKeywords : [key];
      if (kws.some((kw) => kw && text.includes(kw))) return key;
    }
    return null;
  }

  /* ---------- Live FX Service (NZD -> TWD, Free & Offline-Cached) ---------- */
  const FxService = {
    async fetchJsonWithTimeout(url, timeoutMs = 7000) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } finally {
        clearTimeout(timer);
      }
    },

    async fetchLatest(force = false) {
      if (state.fx.loading) return;
      if (!navigator.onLine) {
        if (force) showToast('目前離線，沿用手機已快取匯率');
        return;
      }
      if (!force) {
        if (state.fx.meta?.manual) return;
        const last = state.fx.meta?.updatedAt ? new Date(state.fx.meta.updatedAt).getTime() : 0;
        if (last && Date.now() - last < 6 * 60 * 60 * 1000) return;
      }

      state.fx.loading = true;
      if (state.activeTab === 'tools') renderMain();

      const providers = [
        {
          name: 'ExchangeRate-API',
          url: 'https://open.er-api.com/v6/latest/NZD',
          parse: (j) => ({ rate: Number(j?.rates?.TWD), dateLabel: '' })
        },
        {
          name: 'Currency API (CDN)',
          url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/nzd.min.json',
          parse: (j) => ({ rate: Number(j?.nzd?.twd), dateLabel: j?.date || '' })
        },
        {
          name: 'Currency API (Mirror)',
          url: 'https://latest.currency-api.pages.dev/v1/currencies/nzd.min.json',
          parse: (j) => ({ rate: Number(j?.nzd?.twd), dateLabel: j?.date || '' })
        }
      ];

      let updated = false;
      for (const p of providers) {
        try {
          const json = await this.fetchJsonWithTimeout(p.url);
          const { rate: rawRate, dateLabel } = p.parse(json);
          if (Number.isFinite(rawRate) && rawRate > 5 && rawRate < 50) {
            const rounded = Math.round(rawRate * 100) / 100;
            state.fx.rate = rounded;
            state.fx.meta = {
              updatedAt: new Date().toISOString(),
              dateLabel,
              source: p.name,
              manual: false
            };
            localStorage.setItem(STORAGE_KEYS.fxRate, String(rounded));
            saveJSON(STORAGE_KEYS.fxMeta, state.fx.meta);
            updated = true;
            break;
          }
        } catch {
          // Try next free FX provider
        }
      }

      state.fx.loading = false;
      if (updated) {
        if (force) showToast(`已更新最新匯率：1 NZD ≈ NT$${state.fx.rate.toFixed(2)}`);
      } else if (force) {
        showToast('暫時無法連線匯率服務，沿用目前匯率');
      }
      if (state.activeTab === 'tools') renderMain();
    },

    formatStatusText() {
      const m = state.fx.meta || {};
      if (m.manual) return '手動自訂匯率（點右上更新可抓最新）';
      if (m.updatedAt) {
        return `自動更新 · ${WeatherService.formatUpdatedTime(m.updatedAt)}（離線可用）`;
      }
      return '連網開啟 App 自動抓最新匯率（離線可用）';
    }
  };

  async function loadSouvenirs() {
    if (state.souvenirs) return state.souvenirs;
    if (window.__PREVIEW_SOUVENIRS__) {
      state.souvenirs = window.__PREVIEW_SOUVENIRS__;
      return state.souvenirs;
    }
    try {
      const res = await fetch('./souvenirs.json');
      if (!res || !res.ok) return null;
      const data = await res.json();
      if (data && Array.isArray(data.regions)) {
        state.souvenirs = data;
        if (state.trip && (state.activeTab === 'itinerary' || (state.activeTab === 'checklist' && state.checklistSubtab === 'souvenirs'))) {
          renderMain();
        }
      }
      return state.souvenirs;
    } catch {
      return null;
    }
  }

  function findSouvenirRegionForCity(cityStr) {
    const regions = state.souvenirs?.regions;
    if (!regions || !cityStr) return null;
    const text = String(cityStr);
    let bestReg = null;
    let bestIdx = Infinity;
    for (const reg of regions) {
      if (reg.id === 'supermarket') continue;
      for (const kw of (reg.matchCities || [])) {
        if (!kw) continue;
        const pos = text.indexOf(kw);
        if (pos >= 0 && pos < bestIdx) {
          bestIdx = pos;
          bestReg = reg;
        }
      }
    }
    return bestReg;
  }

  function applyScheduleTimingUpdates(tripData) {
    if (!tripData || !Array.isArray(tripData.days)) return tripData;
    const ensureAlert = (day, marker, type, text) => {
      if (!Array.isArray(day.alerts)) day.alerts = [];
      if (!day.alerts.some((a) => String(a.text || '').includes(marker))) {
        day.alerts.push({ type, text });
      }
    };
    tripData.days.forEach((day) => {
      if (day.day === 2) {
        day.driveTime = '約 15 分';
        day.distance = '7 km';
        ensureAlert(
          day,
          'Horse and Jockey Bar',
          'info',
          '入住＆停車提醒：先至大門地址（與 Horse and Jockey Bar 共用大門）辦 Check-in，拿房卡後再開至 4 Brake St 免費室內停車場入口刷房卡進入（先到先停，停滿改停 Brake St 路邊）；須出示護照＋實體信用卡（不收 Debit Card）做 NZD 200 預授權押金。'
        );
      } else if (day.day === 4) {
        day.distance = '145 km（直達）';
        ensureAlert(
          day,
          '233 km',
          'warn',
          '車程提醒：若象石群＋Clay Cliffs＋Hot Tubs＋普卡基鮭魚全部順遊，總里程約 233 km、純開車約 3–3.5 小時，含停留約 16:30–17:00 才抵 Twizel；建議 Hot Tubs 與 Clay Cliffs 擇一，或鮭魚改隔日從庫克山回程順路吃。'
        );
      } else if (day.day === 5) {
        day.driveTime = '單程約 55 分';
      } else if (day.day === 6) {
        ensureAlert(
          day,
          '三選二',
          'warn',
          '車程提醒：純開車約 2.7 小時，退房至入住間僅剩約 2.3 小時停留，Cromwell／Kawarau Bridge／Gibbston 建議三選二；旺季 Frankton 超市人潮多，至少預留 1 小時採買。'
        );
      } else if (day.day === 11) {
        day.driveTime = '約 3.3 小時';
      } else if (day.day === 14) {
        if (Array.isArray(day.alerts) && day.alerts[0] && String(day.alerts[0].text || '').includes('09:00–16:00')) {
          day.alerts[0] = {
            type: 'info',
            text: '✅ 元旦晚到入住＆停車已確認：櫃檯僅開 09:00–16:00（飯店已註記 18:00–19:00 晚到），抵達後依大門外指示牌按「對講機 (Intercom)」聯繫客服中心協助入住；館內車位已滿，改停門口 Manchester St 路邊（18:00–09:00 免費）、大門前 Southwark St 限時免費車位或鄰近 Wilson Parking。'
          };
        }
        ensureAlert(
          day,
          '全程最長駕駛日',
          'warn',
          '全程最長駕駛日：純開車約 5–5.5 小時，含 Tekapo 午餐與約翰山實際約 17:30–18:00 抵基督城；建議兩人輪流開，中途可在 Fairlie 或 Geraldine 休息。'
        );
      }
    });

    if (Array.isArray(tripData.stays) && tripData.stays.length) {
      const firstStay = tripData.stays[0];
      if (firstStay && !String(firstStay.note || '').includes('4 Brake St')) {
        firstStay.checkin = '14:00–20:00（先至 8 Yaldhurst Rd，與 Horse and Jockey Bar 共用大門辦入住）';
        firstStay.note = '櫃檯 08:00–20:00（逾時請先致電）。先至 8 Yaldhurst Rd 與 Horse and Jockey Bar 共用大門辦入住，拿房卡後再開至 4 Brake St 免費室內停車場入口刷房卡進入（先到先停，停滿改停 Brake St 路邊）；須出示護照＋實體信用卡（不收 Debit Card）做 NZD 200 預授權押金（房費已付清，無須重複刷卡）。';
      }
      const lastStay = tripData.stays[tripData.stays.length - 1];
      if (lastStay && String(lastStay.checkin || '').includes('16:00')) {
        lastStay.room = String(lastStay.room || '').replace('已申請 2 張單人床', '飯店已確認 2 張單人床');
        lastStay.checkin = '14:00 後（元旦 16:00 後晚到：大門外按對講機 Intercom 聯繫客服入住，飯店已註記）';
        lastStay.note = '✅ 飯店已確認兩張單人床並註記 18:00–19:00 晚到：超過 16:00 抵達請依大門外指示牌按「對講機（Intercom）」聯繫客服中心（Call Centre）協助入住；館內車位已滿，改停門口 Manchester St 路邊（18:00–09:00 免費）、大門前 Southwark St 限時免費車位或鄰近 Wilson Parking。';
      }
    }

    if (tripData.carRental && Array.isArray(tripData.carRental.parkingTips)) {
      tripData.carRental.parkingTips = tripData.carRental.parkingTips.map((t) =>
        String(t).replace(
          '館內車位 NZD $25/晚（建議提前預約），或停門口路邊 18:00–09:00 免費。',
          '館內車位已滿，改停門口 Manchester St 路邊（18:00–09:00 免費）、大門前 Southwark St 限時免費車位或附近 Wilson Parking。'
        )
      );
    }

    return tripData;
  }

  function openUnlockedApp(tripData) {
    state.trip = applyScheduleTimingUpdates(tripData);
    state.activeDayIndex = detectDefaultDayIndex(tripData.days);
    document.getElementById('lockScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    const headerStatus = document.getElementById('headerStatus');
    if (headerStatus) {
      const cleanRange = String(tripData.meta.dateRange || '').split('（')[0].trim();
      headerStatus.textContent = `${cleanRange} · ${navigator.onLine ? '已就緒' : '離線模式'}`;
    }
    renderMain();
    loadBookedMenus();
    loadSouvenirs();
    FxService.fetchLatest(false);
    WeatherService.prefetchAll(tripData.days, false);
  }

  function lockApp() {
    localStorage.removeItem(STORAGE_KEYS.rememberedData);
    localStorage.removeItem(STORAGE_KEYS.rememberedHash);
    state.trip = null;
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('lockScreen').classList.remove('hidden');
    const pwdInput = document.getElementById('passwordInput');
    if (pwdInput) pwdInput.value = '';
    showToast('已鎖定並清除本機自動登入');
  }

  const APP_VERSION = 'v28';

  function registerServiceWorker() {
    const badgeText = document.getElementById('offlineText');
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded) return;
        reloaded = true;
        location.reload();
      });
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
          if (badgeText) badgeText.textContent = navigator.onLine ? `離線快取已啟用（${APP_VERSION} · 沒訊號也能開）` : `離線模式運作中（${APP_VERSION}）`;
        })
        .catch(() => {
          if (badgeText) badgeText.textContent = '本機預覽模式';
        });
    } else if (badgeText) {
      badgeText.textContent = navigator.onLine ? '連線中' : '離線模式';
    }
  }

  function bindGlobalEvents() {
    const unlockForm = document.getElementById('unlockForm');
    if (unlockForm) {
      unlockForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pwd = document.getElementById('passwordInput').value;
        const remember = document.getElementById('rememberDevice').checked;
        const errBox = document.getElementById('lockError');
        errBox.classList.add('hidden');

        if (!state.encryptedPayload || !state.encryptedPayload.ct) {
          showLockError('尚未匯入加密行程檔 trip-data.enc.json。');
          return;
        }
        const btn = document.getElementById('unlockBtn');
        btn.disabled = true;
        btn.textContent = '解密中…';
        try {
          const trip = await CryptoVault.decryptObject(state.encryptedPayload, pwd);
          if (remember) {
            saveJSON(STORAGE_KEYS.rememberedData, trip);
            localStorage.setItem(
              STORAGE_KEYS.rememberedHash,
              `${state.encryptedPayload.updatedAt || ''}:${state.encryptedPayload.salt || ''}`
            );
          }
          openUnlockedApp(trip);
        } catch {
          showLockError('密碼錯誤，請確認大小寫與字元後重試。');
        } finally {
          btn.disabled = false;
          btn.textContent = '解鎖行程手冊';
        }
      });
    }

    document.getElementById('quickThemeBtn')?.addEventListener('click', cycleTheme);
    document.getElementById('quickLockBtn')?.addEventListener('click', () => {
      if (window.__PREVIEW_TRIP_DATA__) {
        showToast('預覽模式不需上鎖，正式部署版可一鍵上鎖');
        return;
      }
      lockApp();
    });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        if (!tab) return;
        state.activeTab = tab;
        document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
        renderMain();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    const backdrop = document.getElementById('modalBackdrop');
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal();
      });
    }
  }

  function openModal(html) {
    const backdrop = document.getElementById('modalBackdrop');
    const card = document.getElementById('modalCard');
    card.innerHTML = html;
    backdrop.classList.remove('hidden');
  }

  function stopHistorySpeech() {
    state.historyGuide.speaking = false;
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch {
      // Ignore speech synthesis errors
    }
  }

  function closeModal() {
    stopHistorySpeech();
    document.getElementById('modalBackdrop')?.classList.add('hidden');
  }

  /* ---------- Main Renderer ---------- */
  function renderMain() {
    const root = document.getElementById('mainContent');
    if (!root || !state.trip) return;

    if (state.activeTab === 'itinerary') renderItinerary(root);
    else if (state.activeTab === 'bookings') renderBookings(root);
    else if (state.activeTab === 'food') renderFood(root);
    else if (state.activeTab === 'checklist') renderChecklist(root);
    else if (state.activeTab === 'tools') renderTools(root);

    root.querySelectorAll('.seg-scroll').forEach((el) => enableHorizontalDragAndWheel(el));
  }

  /* ---------- TAB 1: ITINERARY ---------- */
  function renderRouteMapSvg() {
    const stops = state.trip.routeStops;
    const currentDay = state.activeDayIndex;
    return `
      <div class="map-card">
        <div class="card-header" style="margin-bottom:8px;">
          <div>
            <h3 class="card-title" style="font-size:15px;">南島順時針自駕路線圖</h3>
            <p class="card-subtitle">點擊任意城鎮直接跳至該段行程</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="closeMapBtn">收合</button>
        </div>
        <svg class="map-svg" viewBox="0 0 360 330" aria-label="紐西蘭南島順時針自駕路線">
          <!-- Stylized South Island silhouette -->
          <path d="M270 30 L306 54 L318 92 L294 146 L278 188 L244 236 L192 276 L136 306 L74 300 L42 268 L58 228 L104 186 L154 136 L208 82 Z"
                fill="var(--map-land)" stroke="var(--map-land-stroke)" stroke-width="2" />
          <!-- Driving Route Path -->
          <path d="M286 146 Q266 196 236 232 Q210 212 190 188 Q162 222 124 248 Q98 264 70 276 M70 276 Q104 244 140 218 Q182 194 212 174 Q252 160 286 146"
                fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="6 4" stroke-linecap="round" />
          <!-- Milford Sound spur -->
          <path d="M70 276 L56 238" fill="none" stroke="var(--warm)" stroke-width="2.5" stroke-dasharray="3 3" />
          <circle cx="56" cy="238" r="4" fill="var(--warm)" />
          <text x="64" y="236" font-size="9.5" font-weight="700" fill="var(--warm)">米佛峽灣</text>
          ${stops.slice(0, 7).map((s) => {
            const isNear = Math.abs(currentDay - s.dayIndex) <= 1;
            return `
              <g class="map-stop-btn" data-jump-day="${s.dayIndex}">
                <circle cx="${s.x}" cy="${s.y}" r="${isNear ? 8 : 6}" fill="var(--accent)" stroke="var(--surface)" stroke-width="2.5" />
                <text x="${s.x + (s.x > 220 ? -8 : 10)}" y="${s.y + 4}" text-anchor="${s.x > 220 ? 'end' : 'start'}"
                      font-size="11" font-weight="700" fill="var(--text)">${esc(s.name)}</text>
              </g>
            `;
          }).join('')}
        </svg>
        <div class="map-legend">
          ${stops.map((s) => `
            <button type="button" class="map-stop-chip ${state.activeDayIndex === s.dayIndex ? 'active' : ''}" data-jump-day="${s.dayIndex}">
              ${esc(s.name)} · ${esc(s.dates)}
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderItinerary(root) {
    const trip = state.trip;
    const d = trip.days[state.activeDayIndex];
    const dayNoteKey = `day_${d.day}`;
    const noteVal = state.dayNotes[dayNoteKey] || '';
    const daySouvRegion = findSouvenirRegionForCity(d.city);

    root.innerHTML = `
      <section class="trip-hero">
        <div class="hero-top">
          <div>
            <div class="hero-kicker">South Island Road Trip</div>
            <h2 class="hero-title">${esc(trip.meta.title)}</h2>
          </div>
          <span class="hero-badge">${esc(getCountdownBadge(trip.meta))}</span>
        </div>
        <div class="hero-meta-row">
          <button type="button" class="hero-action" id="jumpTodayBtn">📍 跳到今天</button>
          <button type="button" class="hero-action" id="toggleMapBtn">🗺️ ${state.showRouteMap ? '隱藏路線圖' : '南島路線圖'}</button>
          <button type="button" class="hero-action" id="openHistoryHeroBtn">🏛️ 拍建築聽歷史</button>
        </div>
      </section>

      ${state.showRouteMap ? renderRouteMapSvg() : ''}

      <div class="day-strip-wrap">
        <button type="button" class="strip-arrow" id="stripLeftBtn" aria-label="向左滑動日期">‹</button>
        <div class="day-strip" id="dayStrip">
          ${trip.days.map((item, idx) => `
            <button type="button" class="day-pill ${idx === state.activeDayIndex ? 'active' : ''}" data-day-idx="${idx}">
              <span class="day-pill-num">Day ${item.day}</span>
              <span class="day-pill-date">${esc(item.shortDate)}</span>
              <span class="day-pill-city">${esc(item.city.split('（')[0].split(' ')[0])}</span>
            </button>
          `).join('')}
        </div>
        <button type="button" class="strip-arrow" id="stripRightBtn" aria-label="向右滑動日期">›</button>
      </div>

      <article class="card">
        <div class="card-header">
          <div>
            <span class="badge badge-accent">Day ${d.day} · ${esc(d.shortDate)} (${esc(d.weekday)}) · ${esc(d.segment)}</span>
            <h2 class="card-title" style="margin-top:8px;">${esc(d.route)}</h2>
            <p class="card-subtitle">🚗 ${esc(d.driveTime)} ｜ ${esc(d.distance)}</p>
          </div>
        </div>
        <div class="action-chips" style="margin-top:2px; margin-bottom: 12px;">
          <a class="chip-btn" href="${buildMapUrl(d.mapQuery)}" target="_blank" rel="noopener">🧭 導航目的地</a>
          ${daySouvRegion ? `<button type="button" class="chip-btn menu-chip" id="openDaySouvBtn" data-souv-reg="${esc(daySouvRegion.id)}">🎁 ${esc(daySouvRegion.name)}伴手禮</button>` : ''}
          ${state.activeDayIndex > 0 ? `<button type="button" class="chip-btn" id="prevDayBtn">← 前一天</button>` : ''}
          ${state.activeDayIndex < trip.days.length - 1 ? `<button type="button" class="chip-btn" id="nextDayBtn">下一天 →</button>` : ''}
        </div>

        ${renderWeatherPanel(d)}

        ${(d.alerts || []).map((a) => `
          <div class="alert-box alert-${esc(a.type)}">${esc(a.text)}</div>
        `).join('')}

        <div class="section-label">當日已訂行程與重點</div>
        <div class="timeline-list">
          ${getEffectiveDayBooked(d, trip.days.length).map((b) => {
            const menuKey = findBookedMenuKey(b.title);
            const effCode = getEffectiveBookedCode(b);
            return `
            <div class="timeline-item">
              <div class="timeline-time">${esc(b.time)}</div>
              <div class="timeline-body">
                <h4>${esc(b.title)}</h4>
                <p>${esc(b.detail)}</p>
                ${(menuKey || effCode || b.phone || b.address) ? `
                  <div class="action-chips">
                    ${menuKey ? `<button type="button" class="chip-btn menu-chip" data-open-menu="${esc(menuKey)}">📖 看中文菜單</button>` : ''}
                    ${effCode ? `<button type="button" class="chip-btn code-chip" data-copy="${esc(effCode)}">📋 #${esc(effCode)}</button>` : ''}
                    ${b.phone ? `<a class="chip-btn" href="tel:${esc(b.phone)}">📞 撥號</a>` : ''}
                    ${b.address ? `<a class="chip-btn" href="${buildMapUrl(b.address)}" target="_blank" rel="noopener">📍 地圖</a>` : ''}
                  </div>
                ` : ''}
              </div>
            </div>
          `;
          }).join('')}
        </div>

        <div class="section-label">空檔推薦與順遊建議</div>
        <ul class="bullet-list">
          ${d.suggestions.map((s) => `<li>${esc(s)}</li>`).join('')}
        </ul>

        <div class="section-label">周邊超市與推薦美食</div>
        <ul class="bullet-list">
          ${d.foodAndMarkets.map((f) => `<li>${esc(f)}</li>`).join('')}
        </ul>

        <div class="section-label">Day ${d.day} 隨手筆記（自動存於手機）</div>
        <textarea class="note-textarea" id="dayNoteInput" placeholder="例如：停車位號碼、臨時想去的咖啡廳、天氣備案…">${esc(noteVal)}</textarea>
      </article>
    `;

    // Bind itinerary events
    const dayStripEl = document.getElementById('dayStrip');
    const stripLeftBtn = document.getElementById('stripLeftBtn');
    const stripRightBtn = document.getElementById('stripRightBtn');
    const syncStripArrows = () => {
      if (!dayStripEl || !stripLeftBtn || !stripRightBtn) return;
      stripLeftBtn.disabled = dayStripEl.scrollLeft <= 2;
      stripRightBtn.disabled = dayStripEl.scrollLeft + dayStripEl.clientWidth >= dayStripEl.scrollWidth - 2;
    };
    if (dayStripEl) {
      enableHorizontalDragAndWheel(dayStripEl, syncStripArrows);
      stripLeftBtn?.addEventListener('click', () => dayStripEl.scrollBy({ left: -240, behavior: 'smooth' }));
      stripRightBtn?.addEventListener('click', () => dayStripEl.scrollBy({ left: 240, behavior: 'smooth' }));
    }

    root.querySelectorAll('[data-day-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (dayStripEl && dayStripEl.dataset.wasDragged === '1') return;
        state.activeDayIndex = Number(btn.dataset.dayIdx);
        renderItinerary(root);
      });
    });

    root.querySelectorAll('[data-jump-day]').forEach((el) => {
      el.addEventListener('click', () => {
        state.activeDayIndex = Number(el.dataset.jumpDay);
        renderItinerary(root);
      });
    });

    document.getElementById('jumpTodayBtn')?.addEventListener('click', () => {
      const idx = detectDefaultDayIndex(trip.days);
      state.activeDayIndex = idx;
      renderItinerary(root);
      showToast(getTodayISO() < trip.meta.startDate ? '尚未出發，已定位至 Day 1' : `已定位至 Day ${idx + 1}`);
    });

    document.getElementById('toggleMapBtn')?.addEventListener('click', () => {
      state.showRouteMap = !state.showRouteMap;
      renderItinerary(root);
    });

    document.getElementById('openHistoryHeroBtn')?.addEventListener('click', () => {
      const cleanCity = String(d.city || '').replace(/（.*?）/g, '').trim();
      openHistoryGuideModal(cleanCity);
    });

    document.getElementById('openDaySouvBtn')?.addEventListener('click', (e) => {
      const regId = e.currentTarget.dataset.souvReg;
      openSouvenirRegionModal(regId);
    });

    document.getElementById('closeMapBtn')?.addEventListener('click', () => {
      state.showRouteMap = false;
      renderItinerary(root);
    });

    document.getElementById('prevDayBtn')?.addEventListener('click', () => {
      state.activeDayIndex = Math.max(0, state.activeDayIndex - 1);
      renderItinerary(root);
    });

    document.getElementById('nextDayBtn')?.addEventListener('click', () => {
      state.activeDayIndex = Math.min(trip.days.length - 1, state.activeDayIndex + 1);
      renderItinerary(root);
    });

    document.getElementById('refreshWeatherBtn')?.addEventListener('click', () => {
      WeatherService.prefetchAll(trip.days, true);
    });

    document.getElementById('dayNoteInput')?.addEventListener('input', (e) => {
      state.dayNotes[dayNoteKey] = e.target.value;
      saveJSON(STORAGE_KEYS.dayNotes, state.dayNotes);
    });

    bindCopyButtons(root);
    root.querySelectorAll('[data-open-menu]').forEach((btn) => {
      btn.addEventListener('click', () => openBookedMenuModal(btn.dataset.openMenu, true));
    });

    // Keep active day pill centered
    const activePill = root.querySelector('.day-pill.active');
    if (activePill) {
      activePill.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
    }
    setTimeout(syncStripArrows, 50);
  }

  function renderWeatherPanel(dayObj) {
    const w = dayObj.weather;
    if (!w) return '';
    const live = WeatherService.getForDay(dayObj);
    if (live) {
      const { icon, label } = WeatherService.decodeWmo(live.code);
      const rainWarn = live.rainProb >= 40;
      const windWarn = live.windMax >= 35;
      const uvWarn = live.uvMax >= 8;
      const coldWarn = live.tMin <= 10;
      return `
        <div class="weather-panel">
          <div class="weather-head">
            <div class="weather-main">
              <span class="weather-emoji">${icon}</span>
              <div>
                <div class="weather-temp">${esc(w.name)} · ${live.tMin}° ~ ${live.tMax}°C</div>
                <div class="weather-desc">${esc(label)} · 日出 ${esc(live.sunrise)} ／ 日落 ${esc(live.sunset)}</div>
              </div>
            </div>
            <button type="button" class="chip-btn" id="refreshWeatherBtn" ${state.weatherLoading ? 'disabled' : ''}>
              ${state.weatherLoading ? '更新中…' : '🔄 更新'}
            </button>
          </div>
          <div class="weather-metrics">
            <span class="weather-metric-pill ${rainWarn ? 'warn' : ''}">☔ 降雨 ${live.rainProb}%</span>
            <span class="weather-metric-pill ${windWarn ? 'warn' : ''}">💨 風速 ${live.windMax} km/h</span>
            <span class="weather-metric-pill ${uvWarn ? 'warn' : ''}">☀️ UV ${live.uvMax}${uvWarn ? '（強）' : ''}</span>
            ${coldWarn ? `<span class="weather-metric-pill warn">🧥 夜間偏涼</span>` : ''}
          </div>
          <p class="weather-tip">💡 ${esc(w.tip)}</p>
          <div class="weather-foot">
            <span>Open-Meteo 即時預報（${esc(WeatherService.formatUpdatedTime(live.fetchedAt))} · 離線可用）</span>
            <a href="${esc(w.metservice)}" target="_blank" rel="noopener">MetService ↗</a>
          </div>
        </div>
      `;
    }

    return `
      <div class="weather-panel">
        <div class="weather-head">
          <div class="weather-main">
            <span class="weather-emoji">🌤️</span>
            <div>
              <div class="weather-temp">${esc(w.name)} · 夏季均溫 ${esc(w.climateTemp)}</div>
              <div class="weather-desc">${esc(w.climateSun)}</div>
            </div>
          </div>
          <button type="button" class="chip-btn" id="refreshWeatherBtn" ${state.weatherLoading ? 'disabled' : ''}>
            ${state.weatherLoading ? '抓取中…' : '🔄 抓預報'}
          </button>
        </div>
        <p class="weather-tip">💡 ${esc(w.tip)}</p>
        <div class="weather-foot">
          <span>進入未來 16 天預報窗口且連網時自動顯示逐日預報</span>
          <a href="${esc(w.metservice)}" target="_blank" rel="noopener">MetService ↗</a>
        </div>
      </div>
    `;
  }

  /* ---------- Stay Override Helpers ---------- */
  function getEffectiveStay(stay) {
    if (!stay) return stay;
    const ov = state.stayOverrides && state.stayOverrides[stay.id];
    if (!ov || typeof ov !== 'object') return stay;
    return { ...stay, ...ov };
  }

  function findMatchingStayForBooked(bookedItem) {
    if (!bookedItem || !state.trip || !Array.isArray(state.trip.stays)) return null;
    const title = String(bookedItem.title || '').toLowerCase();
    const addr = String(bookedItem.address || '').toLowerCase();
    return state.trip.stays.find((s) => {
      const name = String(s.name || '').toLowerCase();
      if (name && name.length >= 4 && title.includes(name)) return true;
      const sAddr = String(s.address || '').toLowerCase();
      if (addr && sAddr && addr === sAddr && title.includes('入住')) return true;
      return false;
    }) || null;
  }

  function getEffectiveBookedCode(bookedItem) {
    if (!bookedItem) return '';
    const matched = findMatchingStayForBooked(bookedItem);
    if (matched) {
      const eff = getEffectiveStay(matched);
      if (eff && eff.code) return eff.code;
    }
    return bookedItem.code || '';
  }

  function getEffectiveAirportTransfer() {
    if (state.airportTransfer && typeof state.airportTransfer === 'object') {
      return state.airportTransfer;
    }
    if (state.trip && state.trip.airportTransfer && typeof state.trip.airportTransfer === 'object') {
      return state.trip.airportTransfer;
    }
    return null;
  }

  function getEffectiveDayBooked(day, totalDays) {
    const base = Array.isArray(day?.booked) ? day.booked.slice() : [];
    const tr = getEffectiveAirportTransfer();
    if (!tr) return base;
    const cleanPhone = String(tr.phone || '').replace(/[^+\d]/g, '');
    if (day.day === 1) {
      const prependItems = [];
      if (tr.outbound && (tr.outbound.code || tr.outbound.dateTime)) {
        const hasAlready = base.some((b) => String(b.title || '').includes('機場接送') || (tr.outbound.code && b.code === tr.outbound.code));
        if (!hasAlready) {
          const detailParts = [tr.provider, tr.vehicle, tr.outbound.route].filter(Boolean);
          prependItems.push({
            time: tr.outbound.shortTime || '送機',
            title: '🚐 去程機場接送出發',
            detail: detailParts.join(' · ') || '預約專車前往機場',
            code: tr.outbound.code || '',
            phone: cleanPhone || ''
          });
        }
      }
      const fx = tr.fxPickup;
      if (fx && (fx.amount || fx.code || fx.location)) {
        const hasFx = base.some((b) => String(b.title || '').includes('領取外幣') || (fx.code && b.code === fx.code));
        if (!hasFx) {
          const fxPhone = String(fx.phone || '').replace(/[^+\d]/g, '');
          const fxDetails = [fx.location, fx.amount, '⚠️ 務必通關前本人帶護照／身分證領取'].filter(Boolean);
          prependItems.push({
            time: fx.time || '通關前',
            title: '💵 機場領取預約外幣現鈔',
            detail: fxDetails.join(' · '),
            code: fx.code || '',
            phone: fxPhone || ''
          });
        }
      }
      if (prependItems.length) base.unshift(...prependItems);
    }
    if (day.day === totalDays && tr.inbound && (tr.inbound.code || tr.inbound.dateTime)) {
      const hasAlready = base.some((b) => String(b.title || '').includes('機場接機') || (tr.inbound.code && b.code === tr.inbound.code));
      if (!hasAlready) {
        const detailParts = [tr.inbound.dateTime, tr.provider, tr.vehicle, tr.inbound.route].filter(Boolean);
        base.push({
          time: tr.inbound.shortTime || '接機',
          title: '🚐 回程機場接機返家',
          detail: detailParts.join(' · ') || '預約專車接機返家',
          code: tr.inbound.code || '',
          phone: cleanPhone || ''
        });
      }
    }
    return base;
  }

  function getTripForEncryption() {
    const cloned = JSON.parse(JSON.stringify(state.trip || {}));
    if (Array.isArray(cloned.stays)) {
      cloned.stays = cloned.stays.map((s) => getEffectiveStay(s));
    }
    if (Array.isArray(cloned.days) && Array.isArray(cloned.stays)) {
      cloned.days.forEach((day) => {
        if (!Array.isArray(day.booked)) return;
        day.booked.forEach((b) => {
          const effCode = getEffectiveBookedCode(b);
          if (effCode) b.code = effCode;
        });
      });
    }
    const effTransfer = getEffectiveAirportTransfer();
    if (effTransfer) cloned.airportTransfer = effTransfer;
    return cloned;
  }

  function openEditAirportTransferModal() {
    const cur = getEffectiveAirportTransfer() || {
      provider: '',
      phone: '',
      vehicle: '',
      outbound: { dateTime: '', shortTime: '', code: '', route: '' },
      inbound: { dateTime: '', shortTime: '', code: '', route: '' },
      fxPickup: { time: '通關前', amount: '', location: '', code: '', phone: '' },
      note: ''
    };
    const ob = cur.outbound || {};
    const ib = cur.inbound || {};
    const fx = cur.fxPickup || {};

    openModal(`
      <div class="card-header">
        <div>
          <span class="badge badge-accent">🚐 機場接送＆外幣提領（本機儲存）</span>
          <h3 class="card-title" style="margin-top:6px;">✏️ 編輯機場接送與外幣提領</h3>
          <p class="card-subtitle">儲存後會自動同步顯示在「航班頁」與 Day 1／最後一天行程</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="closeTransferModalBtn">關閉</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px; margin-top:10px;">
        <div style="display:grid; grid-template-columns:1.2fr 0.8fr; gap:8px;">
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">🏢 服務廠商 / 權益</label>
            <input type="text" id="trProvider" class="input-field" value="${esc(cur.provider || '')}" placeholder="例如：機場專車廠商／卡友權益" />
          </div>
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">📞 客服電話</label>
            <input type="tel" id="trPhone" class="input-field" value="${esc(cur.phoneDisplay || cur.phone || '')}" placeholder="02-xxxx-xxxx" />
          </div>
        </div>
        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">🚙 車型與行李配置</label>
          <input type="text" id="trVehicle" class="input-field" value="${esc(cur.vehicle || '')}" placeholder="例如：七人座（2 人 · 2 大行李）" />
        </div>
        <div class="section-label" style="margin:2px 0 -4px;">🛫 去程送機</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <input type="text" id="trOutDateTime" class="input-field" value="${esc(ob.dateTime || '')}" placeholder="時間（如 MM/DD HH:MM）" />
          <input type="text" id="trOutCode" class="input-field" value="${esc(ob.code || '')}" placeholder="去程預約單號" autocomplete="off" />
        </div>
        <input type="text" id="trOutRoute" class="input-field" value="${esc(ob.route || '')}" placeholder="去程路線（如 住家 → 桃園機場）" />
        <div class="section-label" style="margin:2px 0 -4px;">🛬 回程接機</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <input type="text" id="trInDateTime" class="input-field" value="${esc(ib.dateTime || '')}" placeholder="時間（如 MM/DD HH:MM）" />
          <input type="text" id="trInCode" class="input-field" value="${esc(ib.code || '')}" placeholder="回程預約單號" autocomplete="off" />
        </div>
        <input type="text" id="trInRoute" class="input-field" value="${esc(ib.route || '')}" placeholder="回程路線（如 桃園機場 → 住家）" />
        <div class="section-label" style="margin:4px 0 -4px;">💵 機場通關前領外幣（選填）</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <input type="text" id="trFxAmount" class="input-field" value="${esc(fx.amount || '')}" placeholder="幣別金額（如 NZD 300）" />
          <input type="text" id="trFxCode" class="input-field" value="${esc(fx.code || '')}" placeholder="銷帳／預約編號" autocomplete="off" />
        </div>
        <div style="display:grid; grid-template-columns:1.3fr 0.7fr; gap:8px;">
          <input type="text" id="trFxLocation" class="input-field" value="${esc(fx.location || '')}" placeholder="提領櫃檯（如 一航 3F 出境大廳）" />
          <input type="tel" id="trFxPhone" class="input-field" value="${esc(fx.phoneDisplay || fx.phone || '')}" placeholder="櫃檯電話" />
        </div>
        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">📝 重要提醒</label>
          <textarea id="trNote" class="input-field" rows="3" style="min-height:72px; resize:vertical;" placeholder="例如：現場須出示信用卡與身分證件、領完行李再通知駕駛進場…">${esc(cur.note || '')}</textarea>
        </div>
        <div style="display:flex; gap:8px; margin-top:2px;">
          <button type="button" class="btn btn-primary" id="saveTransferBtn" style="flex:1;">💾 儲存設定</button>
          ${state.airportTransfer ? `<button type="button" class="btn btn-secondary" id="clearTransferBtn">🗑️ 清除</button>` : ''}
        </div>
      </div>
    `);

    const extractShortTime = (str, fallback) => {
      const m = String(str || '').match(/(\d{1,2}:\d{2})/);
      return m ? m[1] : fallback;
    };

    document.getElementById('closeTransferModalBtn')?.addEventListener('click', closeModal);
    document.getElementById('saveTransferBtn')?.addEventListener('click', () => {
      const phoneRaw = (document.getElementById('trPhone')?.value || '').trim();
      const fxPhoneRaw = (document.getElementById('trFxPhone')?.value || '').trim();
      const outDt = (document.getElementById('trOutDateTime')?.value || '').trim();
      const inDt = (document.getElementById('trInDateTime')?.value || '').trim();
      const fxAmount = (document.getElementById('trFxAmount')?.value || '').trim();
      const fxCode = (document.getElementById('trFxCode')?.value || '').trim();
      const fxLocation = (document.getElementById('trFxLocation')?.value || '').trim();
      const payload = {
        provider: (document.getElementById('trProvider')?.value || '').trim(),
        phone: phoneRaw.replace(/[^+\d]/g, ''),
        phoneDisplay: phoneRaw,
        vehicle: (document.getElementById('trVehicle')?.value || '').trim(),
        outbound: {
          dateTime: outDt,
          shortTime: extractShortTime(outDt, '送機'),
          code: (document.getElementById('trOutCode')?.value || '').trim(),
          route: (document.getElementById('trOutRoute')?.value || '').trim()
        },
        inbound: {
          dateTime: inDt,
          shortTime: extractShortTime(inDt, '接機'),
          code: (document.getElementById('trInCode')?.value || '').trim(),
          route: (document.getElementById('trInRoute')?.value || '').trim()
        },
        fxPickup: (fxAmount || fxCode || fxLocation) ? {
          time: '通關前',
          amount: fxAmount,
          code: fxCode,
          location: fxLocation,
          phone: fxPhoneRaw.replace(/[^+\d]/g, ''),
          phoneDisplay: fxPhoneRaw
        } : null,
        note: (document.getElementById('trNote')?.value || '').trim()
      };
      state.airportTransfer = payload;
      saveJSON(STORAGE_KEYS.airportTransfer, payload);
      closeModal();
      renderCurrentTab();
      showToast('✅ 機場接送與外幣提領資訊已儲存！');
    });

    document.getElementById('clearTransferBtn')?.addEventListener('click', () => {
      state.airportTransfer = null;
      localStorage.removeItem(STORAGE_KEYS.airportTransfer);
      closeModal();
      renderCurrentTab();
      showToast('已清除本機機場接送資料');
    });
  }

  function openEditStayModal(rawStay) {
    const eff = getEffectiveStay(rawStay);
    const hasOverride = !!(state.stayOverrides && state.stayOverrides[rawStay.id]);
    openModal(`
      <div class="card-header">
        <div>
          <span class="badge badge-accent">${esc(eff.city)} · ${esc(eff.platform)}</span>
          <h3 class="card-title" style="margin-top:6px;">✏️ 編輯住宿資訊</h3>
          <p class="card-subtitle">${esc(eff.name)}（${esc(eff.dates)}）</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="closeEditStayBtn">關閉</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px; margin-top:10px;">
        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">📋 訂房確認碼（Confirmation / Ref）</label>
          <input type="text" id="editStayCode" class="input-field" value="${esc(eff.code || '')}" placeholder="例如：ABC123456" autocomplete="off" />
        </div>
        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">🛏️ 房型 / 訂房人備註</label>
          <input type="text" id="editStayRoom" class="input-field" value="${esc(eff.room || '')}" placeholder="例如：雙人房（純房／含早餐）" />
        </div>
        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">💰 費用與付款狀態</label>
          <input type="text" id="editStayCost" class="input-field" value="${esc(eff.cost || '')}" placeholder="例如：NZD 350（已付清）" />
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">🕒 入住時間</label>
            <input type="text" id="editStayCheckin" class="input-field" value="${esc(eff.checkin || '')}" />
          </div>
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">🕙 退房時間</label>
            <input type="text" id="editStayCheckout" class="input-field" value="${esc(eff.checkout || '')}" />
          </div>
        </div>
        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">📝 備忘 / 入住提醒</label>
          <textarea id="editStayNote" class="input-field" rows="3" style="min-height:76px; resize:vertical;">${esc(eff.note || '')}</textarea>
        </div>
        <div class="alert-box alert-info" style="margin:2px 0; font-size:12.5px;">
          💡 儲存後會<strong>立即生效</strong>並同步顯示於當日行程與離線本機；如需同步給同行者，可至「工具 → 匯出本機備份」或「設定／更改解鎖密碼」重新產生加密檔。
        </div>
        <div style="display:flex; gap:8px; margin-top:2px;">
          <button type="button" class="btn btn-primary" id="saveEditStayBtn" style="flex:1;">💾 儲存修改</button>
          ${hasOverride ? `<button type="button" class="btn btn-secondary" id="resetEditStayBtn">↺ 還原預設</button>` : ''}
        </div>
      </div>
    `);

    document.getElementById('closeEditStayBtn')?.addEventListener('click', closeModal);
    document.getElementById('saveEditStayBtn')?.addEventListener('click', () => {
      const updated = {
        code: (document.getElementById('editStayCode')?.value || '').trim(),
        room: (document.getElementById('editStayRoom')?.value || '').trim(),
        cost: (document.getElementById('editStayCost')?.value || '').trim(),
        checkin: (document.getElementById('editStayCheckin')?.value || '').trim(),
        checkout: (document.getElementById('editStayCheckout')?.value || '').trim(),
        note: (document.getElementById('editStayNote')?.value || '').trim()
      };
      state.stayOverrides[rawStay.id] = updated;
      saveJSON(STORAGE_KEYS.stayOverrides, state.stayOverrides);
      closeModal();
      renderCurrentTab();
      showToast('✅ 住宿資訊已更新並儲存到本機！');
    });

    document.getElementById('resetEditStayBtn')?.addEventListener('click', () => {
      delete state.stayOverrides[rawStay.id];
      saveJSON(STORAGE_KEYS.stayOverrides, state.stayOverrides);
      closeModal();
      renderCurrentTab();
      showToast('↺ 已還原這筆住宿的預設資料');
    });
  }

  /* ---------- TAB 2: BOOKINGS ---------- */
  function renderBookings(root) {
    const trip = state.trip;
    const subtabs = [
      { id: 'stays', label: `住宿 (${trip.stays.length})` },
      { id: 'activities', label: `活動 (${trip.activities.length})` },
      { id: 'car', label: '租車＆停車' },
      { id: 'flights', label: '航班' },
      { id: 'emergency', label: '緊急聯絡' }
    ];

    let bodyHtml = '';
    if (state.bookingSubtab === 'stays') {
      bodyHtml = trip.stays.map((rawStay) => {
        const s = getEffectiveStay(rawStay);
        const isEdited = !!(state.stayOverrides && state.stayOverrides[s.id]);
        const lockVal = state.lockboxNotes[s.id] || '';
        return `
          <article class="card">
            <div class="card-header">
              <div>
                <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
                  <span class="badge badge-accent">${esc(s.city)} · ${esc(s.platform)}</span>
                  ${isEdited ? `<span class="badge badge-ok">已本機更新</span>` : ''}
                </div>
                <h3 class="card-title" style="margin-top:6px;">${esc(s.name)}</h3>
                <p class="card-subtitle">${esc(s.dates)}</p>
              </div>
            </div>
            <p style="margin:6px 0; font-size:13.5px; color:var(--text-secondary);">
              <strong>房型：</strong>${esc(s.room)}<br/>
              <strong>入住／退房：</strong>${esc(s.checkin)} ／ ${esc(s.checkout)}<br/>
              ${s.cost ? `<strong>費用：</strong>${esc(s.cost)}<br/>` : ''}
              <strong>地址：</strong>${esc(s.address)}
            </p>
            <div class="alert-box alert-info" style="margin:8px 0;">${esc(s.note)}</div>
            <div class="action-chips">
              ${s.code ? `<button type="button" class="chip-btn code-chip" data-copy="${esc(s.code)}">📋 確認碼 ${esc(s.code)}</button>` : ''}
              <a class="chip-btn" href="${buildMapUrl(s.address)}" target="_blank" rel="noopener">🧭 導航</a>
              ${s.phone ? `<a class="chip-btn" href="tel:${esc(s.phone)}">📞 ${esc(s.phoneDisplay || s.phone)}</a>` : ''}
              ${s.email ? `<button type="button" class="chip-btn" data-copy="${esc(s.email)}">✉️ 複製 Email</button>` : ''}
              <button type="button" class="chip-btn" data-edit-stay="${esc(s.id)}">✏️ ${s.code ? '編輯資訊' : '補填確認碼'}</button>
            </div>
            ${s.hasLockbox ? `
              <div style="margin-top:10px;">
                <label class="section-label" style="display:block; margin:0 0 4px;">🔑 密碼盒 / 自助入住密碼筆記（本機儲存）</label>
                <input type="text" class="input-field" style="min-height:40px; font-size:14px;" data-lockbox="${esc(s.id)}"
                       value="${esc(lockVal)}" placeholder="收到房東密碼或停車位編號後記在這裡…" />
              </div>
            ` : ''}
          </article>
        `;
      }).join('');
    } else if (state.bookingSubtab === 'activities') {
      bodyHtml = trip.activities.map((a) => `
        <article class="card">
          <div class="card-header">
            <div>
              <span class="badge ${a.status === '已確認' ? 'badge-ok' : 'badge-muted'}">${esc(a.status)}</span>
              <h3 class="card-title" style="margin-top:6px;">${esc(a.name)}</h3>
              <p class="card-subtitle">🕒 ${esc(a.dateTime)}</p>
            </div>
          </div>
          <p style="margin:6px 0; font-size:13.5px; color:var(--text-secondary);">
            <strong>地點：</strong>${esc(a.location)}<br/>
            <strong>費用：</strong>${esc(a.cost)}<br/>
            <strong>提醒：</strong>${esc(a.note)}
          </p>
          <div class="action-chips">
            ${a.code ? `<button type="button" class="chip-btn code-chip" data-copy="${esc(a.code)}">📋 #${esc(a.code)}</button>` : ''}
            ${a.extraCode ? `<button type="button" class="chip-btn code-chip" data-copy="${esc(a.extraCode)}">📋 ${esc(a.extraCode)}</button>` : ''}
            <a class="chip-btn" href="${buildMapUrl(a.location)}" target="_blank" rel="noopener">🧭 導航集合點</a>
            ${a.phone ? `<a class="chip-btn" href="tel:${esc(a.phone)}">📞 撥號</a>` : ''}
          </div>
        </article>
      `).join('');
    } else if (state.bookingSubtab === 'car') {
      const c = trip.carRental;
      bodyHtml = `
        <article class="card">
          <div class="card-header">
            <div>
              <span class="badge badge-ok">已確認 · ${esc(c.days)}</span>
              <h3 class="card-title" style="margin-top:6px;">${esc(c.company)}</h3>
              <p class="card-subtitle">${esc(c.vehicle)}</p>
            </div>
          </div>
          <div class="kv-grid" style="margin:10px 0;">
            <div class="kv-box"><div class="k">總費用</div><div class="v">${esc(c.totalCost)}</div></div>
            <div class="kv-box"><div class="k">預訂編號</div><div class="v">#${esc(c.bookingId)}</div></div>
          </div>
          <p style="font-size:13.5px; color:var(--text-secondary); margin:8px 0;">${esc(c.coverage)}</p>
          <div class="action-chips">
            <button type="button" class="chip-btn code-chip" data-copy="${esc(c.bookingId)}">📋 複製編號 #${esc(c.bookingId)}</button>
            ${c.phones.map((p) => `<a class="chip-btn" href="tel:${esc(p.phone)}">📞 ${esc(p.label)} ${esc(p.display)}</a>`).join('')}
            <a class="chip-btn" href="${buildMapUrl(c.returnAddress)}" target="_blank" rel="noopener">🧭 導航還車點</a>
          </div>
        </article>

        <article class="card">
          <h3 class="card-title">🛬 機場取車指引</h3>
          <ol class="bullet-list" style="margin-top:8px;">
            ${c.pickupSteps.map((s) => `<li>${esc(s)}</li>`).join('')}
          </ol>
        </article>

        <article class="card">
          <h3 class="card-title">🔑 市區還車指引</h3>
          <p class="card-subtitle" style="margin-bottom:8px;">${esc(c.returnAddress)}</p>
          <ol class="bullet-list">
            ${c.returnSteps.map((s) => `<li>${esc(s)}</li>`).join('')}
          </ol>
        </article>

        <article class="card">
          <h3 class="card-title">🅿️ 基督城停車實戰備忘</h3>
          <ul class="bullet-list" style="margin-top:8px;">
            ${c.parkingTips.map((s) => `<li>${esc(s)}</li>`).join('')}
          </ul>
        </article>
      `;
    } else if (state.bookingSubtab === 'flights') {
      const f = trip.flights;
      bodyHtml = `
        <article class="card">
          <div class="card-header">
            <div>
              <span class="badge badge-accent">${esc(f.cabin)}</span>
              <h3 class="card-title" style="margin-top:6px;">${esc(f.airline)}</h3>
              <p class="card-subtitle">旅客：${esc(trip.meta.travelers)}</p>
            </div>
            <button type="button" class="chip-btn code-chip" data-copy="${esc(f.pnr)}">📋 ${esc(f.pnr)}</button>
          </div>
          ${f.segments.map((seg) => `
            <div class="flight-leg">
              <div style="display:flex; justify-content:space-between; font-size:12px; color:var(--text-muted); font-weight:700;">
                <span>${esc(seg.leg)} · ${esc(seg.flightNo)}</span>
                <span>座位 ${esc(seg.seat)}</span>
              </div>
              <div class="flight-route">
                <span>${esc(seg.from)}</span>
                <span style="color:var(--accent);">→</span>
                <span>${esc(seg.to)}</span>
              </div>
              <div class="flight-meta">
                <span>起飛：${esc(seg.depart)}</span>
                <span>抵達：${esc(seg.arrive)}</span>
                <span>飛行：${esc(seg.duration)}</span>
              </div>
            </div>
          `).join('')}
        </article>
        ${(() => {
          const tr = getEffectiveAirportTransfer();
          if (!tr) {
            return `
              <article class="card">
                <div class="card-header">
                  <div>
                    <span class="badge badge-muted">本機離線儲存</span>
                    <h3 class="card-title" style="margin-top:6px;">🚐 往返機場接送</h3>
                    <p class="card-subtitle">尚未填入預約單號與接送時間</p>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" id="editAirportTransferBtn">✏️ 填入預約</button>
                </div>
              </article>
            `;
          }
          const ob = tr.outbound || {};
          const ib = tr.inbound || {};
          return `
            <article class="card">
              <div class="card-header">
                <div>
                  <span class="badge badge-ok">已預約 · 往返專車</span>
                  <h3 class="card-title" style="margin-top:6px;">🚐 ${esc(tr.provider || '機場接送')}</h3>
                  ${tr.vehicle ? `<p class="card-subtitle">${esc(tr.vehicle)}</p>` : ''}
                </div>
                <button type="button" class="chip-btn" id="editAirportTransferBtn">✏️ 編輯</button>
              </div>
              ${(ob.dateTime || ob.code) ? `
                <div class="flight-leg">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <span style="font-size:12.5px; font-weight:800; color:var(--accent);">🛫 去程送機 · ${esc(ob.dateTime || '')}</span>
                    ${ob.code ? `<button type="button" class="chip-btn code-chip" data-copy="${esc(ob.code)}" style="padding:2px 8px; font-size:11.5px;">📋 #${esc(ob.code)}</button>` : ''}
                  </div>
                  ${ob.route ? `<div style="font-size:13px; color:var(--text-secondary); margin-top:4px;">${esc(ob.route)}</div>` : ''}
                </div>
              ` : ''}
              ${(ib.dateTime || ib.code) ? `
                <div class="flight-leg">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <span style="font-size:12.5px; font-weight:800; color:var(--accent);">🛬 回程接機 · ${esc(ib.dateTime || '')}</span>
                    ${ib.code ? `<button type="button" class="chip-btn code-chip" data-copy="${esc(ib.code)}" style="padding:2px 8px; font-size:11.5px;">📋 #${esc(ib.code)}</button>` : ''}
                  </div>
                  ${ib.route ? `<div style="font-size:13px; color:var(--text-secondary); margin-top:4px;">${esc(ib.route)}</div>` : ''}
                </div>
              ` : ''}
              ${(() => {
                const fx = tr.fxPickup;
                if (!fx || !(fx.amount || fx.code || fx.location)) return '';
                return `
                  <div class="flight-leg">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                      <span style="font-size:12.5px; font-weight:800; color:var(--warm);">💵 機場領外幣（通關前）· ${esc(fx.amount || '')}</span>
                      ${fx.code ? `<button type="button" class="chip-btn code-chip" data-copy="${esc(fx.code)}" style="padding:2px 8px; font-size:11.5px;">📋 #${esc(fx.code)}</button>` : ''}
                    </div>
                    ${fx.location ? `<div style="font-size:13px; color:var(--text-secondary); margin-top:4px;">${esc(fx.location)}（帶護照／身分證）</div>` : ''}
                    ${fx.phone ? `<div class="action-chips" style="margin-top:6px;"><a class="chip-btn" href="tel:${esc(fx.phone)}">📞 外幣櫃檯 ${esc(fx.phoneDisplay || fx.phone)}</a></div>` : ''}
                  </div>
                `;
              })()}
              ${tr.note ? `<div class="alert-box alert-info" style="margin:8px 0 0;">${esc(tr.note)}</div>` : ''}
              ${tr.phone ? `
                <div class="action-chips" style="margin-top:8px;">
                  <a class="chip-btn" href="tel:${esc(tr.phone)}">📞 客服 ${esc(tr.phoneDisplay || tr.phone)}</a>
                </div>
              ` : ''}
            </article>
          `;
        })()}
      `;
    } else if (state.bookingSubtab === 'emergency') {
      bodyHtml = `
        <article class="card">
          <h3 class="card-title" style="margin-bottom:10px;">🆘 紐西蘭緊急與重要電話</h3>
          ${trip.emergencyContacts.map((e) => `
            <div class="expense-row">
              <div>
                <div style="font-weight:700;">${esc(e.label)}</div>
                <div style="font-size:12px; color:var(--text-muted);">${esc(e.note)}</div>
              </div>
              <a class="btn btn-primary btn-sm" href="tel:${esc(e.phone)}">📞 ${esc(e.display || e.phone)}</a>
            </div>
          `).join('')}
        </article>
        <article class="card">
          <h3 class="card-title">🌐 紐西蘭路況與天氣快捷連結（有訊號時使用）</h3>
          <div class="action-chips" style="margin-top:10px;">
            <a class="chip-btn" href="https://www.journeys.nzta.govt.nz/highway-conditions" target="_blank" rel="noopener">🛣️ NZTA 即時路況</a>
            <a class="chip-btn" href="https://www.metservice.com/towns-cities/locations/queenstown" target="_blank" rel="noopener">🌤️ MetService 天氣</a>
            <a class="chip-btn" href="https://www.doc.govt.nz/parks-and-recreation/places-to-go/canterbury/places/aoraki-mount-cook-national-park/" target="_blank" rel="noopener">⛰️ DOC 庫克山步道狀況</a>
            <a class="chip-btn" href="https://www.travellerdeclaration.govt.nz/" target="_blank" rel="noopener">🛂 NZTD 入境申報</a>
          </div>
        </article>
      `;
    }

    root.innerHTML = `
      <div class="seg-scroll">
        ${subtabs.map((t) => `
          <button type="button" class="seg-btn ${state.bookingSubtab === t.id ? 'active' : ''}" data-subtab="${t.id}">
            ${esc(t.label)}
          </button>
        `).join('')}
      </div>
      ${bodyHtml}
    `;

    root.querySelectorAll('[data-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.bookingSubtab = btn.dataset.subtab;
        renderBookings(root);
      });
    });

    root.querySelectorAll('[data-lockbox]').forEach((input) => {
      input.addEventListener('input', (e) => {
        state.lockboxNotes[input.dataset.lockbox] = e.target.value;
        saveJSON(STORAGE_KEYS.lockboxNotes, state.lockboxNotes);
      });
    });

    root.querySelectorAll('[data-edit-stay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stay = (trip.stays || []).find((x) => x.id === btn.dataset.editStay);
        if (stay) openEditStayModal(stay);
      });
    });

    document.getElementById('editAirportTransferBtn')?.addEventListener('click', openEditAirportTransferModal);

    bindCopyButtons(root);
  }

  const GROCERY_PLAN_STOPS = [
    {
      num: '1️⃣',
      day: 2,
      timeLabel: '下午',
      badge: '輕補',
      tone: 'normal',
      store: 'Church Corner 亞超（三商／Japan Mart）／Pak\'nSave Moorhouse',
      items: '整趟車上大桶飲用水、零食；Day 3–4 早餐（優格／牛奶／水果）。想吃的微波白飯、泡麵、小瓶醬油／胡椒鹽落地第一晚在這買齊！'
    },
    {
      num: '2️⃣',
      day: 4,
      timeLabel: '傍晚',
      badge: '中補',
      tone: 'normal',
      store: 'Four Square Twizel（開至 20:30）或 Mackenzie（開至 21:00）',
      items: '庫克山村物資少，務必買齊 Day 5 早餐（3 分鐘免開火）、胡克谷步道行動糧、Day 5 晚餐自炊食材（湯麵／牛排／青菜）、Day 6 早餐。'
    },
    {
      num: '3️⃣',
      day: 6,
      timeLabel: '下午（進市區前！）',
      badge: '🔥 最重要大補',
      tone: 'urgent',
      store: 'Pak\'nSave Queenstown（Frankton）',
      items: '⚠️ 隔天聖誕節全天強制公休、平安夜人潮多且可能提早打烊！加上 17:00 有已訂晚餐，務必 13:00–14:30 先買完（預留 1 小時）。買齊聖誕節整天三餐（麵包／蛋／咖啡、午餐簡餐或烤雞、晚餐牛排＋配菜＋黑皮諾紅酒＋小罐油鹽）。'
    },
    {
      num: '4️⃣',
      day: 9,
      timeLabel: '下午',
      badge: '輕補',
      tone: 'normal',
      store: 'FreshChoice Te Anau',
      items: 'Day 10 米佛峽灣（沿途無訊號、無商店）車上＆船上水、零食、水果、免加熱早餐。⚠️ 純房飯店通常無微波爐／廚房，勿買需加熱生鮮。'
    },
    {
      num: '5️⃣',
      day: 11,
      dayAlt: 13,
      timeLabel: '下午',
      badge: '輕補',
      tone: 'normal',
      store: 'New World Wanaka',
      items: '瓦納卡段早餐＆水果、跨年等煙火用的紅酒／零食宵夜、隔天長途開車（5.5 小時）提神飲料與點心。'
    },
    {
      num: '🎁',
      day: 15,
      timeLabel: '上午（還車前）',
      badge: '伴手禮',
      tone: 'gift',
      store: 'Pak\'nSave Moorhouse',
      items: '趁提早還車前順路一次採買超市巧克力、餅乾等伴手禮載回飯店。'
    }
  ];

  const MEAL_PLAN_BY_DAY = [
    { day: 1, place: '機上', b: '出發前自理', l: '機場／機上', d: '轉機貴賓室／機上' },
    { day: 2, place: '基督城', b: '機上', l: '取車後簡餐', d: 'Riverside Market 或 Dux Central（免訂）' },
    { day: 3, place: '奧馬魯', b: '市區 Cafe 或超市', l: '沿途或 The Galley Cafe', d: '⚠️ Scott\'s Brewing Co.（免訂，Cucina 週一公休；須在 20:30 企鵝報到前吃完）' },
    { day: 4, place: 'Twizel', b: '奧馬魯 Cafe 或超市', l: '普卡基湖 Mt Cook Alpine Salmon 鮭魚', d: '預計外帶 Jasmine Thai（或小木屋自炊）' },
    { day: 5, place: 'Twizel', tone: 'warn', b: '🍳 超市輕食（07:30 出門）', l: '隱士飯店 Sir Edmund Hillary Cafe（接 13:15 船）', d: '🍳 建議小木屋自炊（熱湯麵／煎牛排）' },
    { day: 6, place: '皇后鎮', tone: 'warn', b: '🍳 超市輕食', l: 'Cromwell 櫻桃＆簡餐／Frankton 順便吃', d: '✅ 17:00 Blue Kanu（已訂）' },
    { day: 7, place: '皇后鎮 🎄', tone: 'urgent', b: '🍳 住宿自炊（店家多休）', l: '🍳 住宿自炊（⚠️ 超市＆餐廳 85% 公休）', d: '🍳 住宿聖誕牛排大餐' },
    { day: 8, place: '皇后鎮', b: '輕食或略過（留胃）', l: '✅ 11:30 箭鎮 Aosta（已訂，早午餐）', d: '✅ 19:00 TSS 蒸汽船＋BBQ（已訂）' },
    { day: 9, place: '蒂阿瑙', b: '預計 09:00 Fergburger＋肉派', l: '同早午餐／沿途點心', d: '✅ 17:00 The Redcliff（已訂）' },
    { day: 10, place: '蒂阿瑙', b: '外帶 Miles Better Pies 肉派', l: '車上／船上吃肉派＆零食（13:05 開船）', d: '預計 Ditto 亞洲刈包／飯碗（免訂）' },
    { day: 11, place: '瓦納卡', b: 'Sandfly Cafe 或超市', l: '沿途 Cardrona Hotel 或瓦納卡輕食', d: '✅ 19:00 Paloma Taqueria（已訂）' },
    { day: 12, place: '瓦納卡', b: 'Scroggin / Federal Diner', l: 'Big Fig（慢煮選盤）或輕食', d: '✅ 18:00 Treehouse Wānaka（已訂）' },
    { day: 13, place: '瓦納卡 🎆', b: 'Scroggin / Federal Diner', l: 'Big Fig 或輕食', d: '✅ 18:00 Francesca Wānaka（已訂；宵夜超市買）' },
    { day: 14, place: '基督城', b: '🍳 超市輕食', l: 'Tekapo 湖畔（Kohan ⚠️ 先查元旦開沒／Greedy Cow／TLV）', d: '速食／超市烤雞／Riverside Market' },
    { day: 15, place: '基督城', b: 'Unknown Chapter / C1', l: 'Riverside Market 或 Little High', d: '✅ 19:00 King of Snake（已訂，假日免加價）' },
    { day: 16, place: '返程', b: '飯店／Cafe', l: '機場貴賓室／機上', d: '轉機貴賓室／機上' }
  ];

  /* ---------- TAB 3: FOOD ---------- */
  function renderFood(root) {
    const trip = state.trip;
    const regions = ['全部', '已訂位 ✅', '米其林/必比登 ⭐', '基督城', '奧馬魯', '特威澤爾/庫克山', '皇后鎮/箭鎮', '蒂阿瑙', '瓦納卡', '蒂卡波湖'];

    const dayLabel = (dayNum) => {
      const found = (trip.days || []).find((d) => Number(d.day) === Number(dayNum));
      if (!found || !found.date) return `Day ${dayNum}`;
      const md = String(found.date).slice(5).replace('-', '/');
      return found.weekday ? `${md} (${found.weekday})` : md;
    };

    const filtered = trip.restaurants.filter((r) => {
      if (state.foodFilter === '全部') return true;
      if (state.foodFilter === '已訂位 ✅') return !!r.booked;
      if (state.foodFilter === '米其林/必比登 ⭐') return !!r.michelin;
      return r.region === state.foodFilter;
    });

    const bookedWithMenu = trip.restaurants
      .filter((r) => r.booked && findBookedMenuKey(r.name))
      .sort((a, b) => {
        const rank = (bt) => {
          const m = String(bt || '').match(/(\d{2})\/(\d{2})/);
          if (!m) return 9999;
          const mo = Number(m[1]);
          const da = Number(m[2]);
          return (mo < 6 ? mo + 12 : mo) * 100 + da;
        };
        return rank(a.bookingTime) - rank(b.bookingTime);
      });

    root.innerHTML = `
      <section class="menu-cta-card">
        <div>
          <h3>📸 拍菜單翻譯（紐西蘭餐酒館專用）</h3>
          <p>${state.geminiKey ? `已就緒 · 使用 ${esc(state.geminiModel)} 原地直翻` : '支援免費 AI Studio Key 原地直翻，或免 Key 跳轉 Gemini App'}</p>
        </div>
        <button type="button" class="menu-cta-btn" id="openMenuTransFoodBtn">開啟翻譯</button>
      </section>

      ${bookedWithMenu.length ? `
        <section class="booked-menus-card">
          <div class="booked-menus-head">
            <h3 class="booked-menus-title">📖 已訂 ${bookedWithMenu.length} 間餐廳・中文菜單搶先看</h3>
            <span class="booked-menus-sub">離線可讀 · 參考用</span>
          </div>
          <div class="seg-scroll" style="margin-bottom:0; padding-bottom:4px;">
            ${bookedWithMenu.map((r) => {
              const menuKey = findBookedMenuKey(r.name);
              const entry = state.bookedMenus.restaurants[menuKey];
              const shortDate = (r.bookingTime || '').split(' ')[0] || '已訂位';
              return `
                <button type="button" class="booked-menu-pill" data-open-menu="${esc(menuKey)}">
                  <span class="booked-menu-pill-date">${esc(shortDate)}${r.michelin ? ' ⭐' : ''}</span>
                  <span class="booked-menu-pill-name">${esc(entry.shortName || r.name)}</span>
                  <span class="booked-menu-pill-city">${esc(entry.city || r.region)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </section>
      ` : ''}

      <details class="card" style="cursor:pointer;">
        <summary style="font-weight:700; font-size:15px; list-style:none; display:flex; justify-content:space-between; align-items:center;">
          <span>🛒 5 次超市補貨計畫（含微波白飯提醒）</span>
          <span style="font-size:12px; color:var(--accent);">展開 ▾</span>
        </summary>
        <div style="margin-top:12px; display:flex; flex-direction:column; gap:8px;">
          ${GROCERY_PLAN_STOPS.map((s) => {
            const when = s.dayAlt ? `${dayLabel(s.day)} 或 ${dayLabel(s.dayAlt)}` : `${dayLabel(s.day)} ${s.timeLabel}`;
            const bg = s.tone === 'urgent' ? 'rgba(220,38,38,0.10)' : s.tone === 'gift' ? 'rgba(22,163,74,0.09)' : 'var(--surface-subtle)';
            const border = s.tone === 'urgent' ? '1px solid rgba(220,38,38,0.35)' : '1px solid var(--border)';
            const badgeBg = s.tone === 'urgent' ? '#dc2626' : s.tone === 'gift' ? '#16a34a' : 'var(--accent)';
            return `
              <div style="padding:10px 12px; border-radius:12px; background:${bg}; border:${border}; font-size:13.5px; line-height:1.5;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px; flex-wrap:wrap;">
                  <strong>${esc(s.num)} ${esc(when)}</strong>
                  <span style="font-size:11px; font-weight:700; color:#fff; background:${badgeBg}; padding:2px 8px; border-radius:999px;">${esc(s.badge)}</span>
                </div>
                <div style="font-weight:600; color:var(--accent); margin-bottom:3px;">📍 ${esc(s.store)}</div>
                <div>${esc(s.items)}</div>
              </div>
            `;
          }).join('')}
          <div style="padding:10px 12px; border-radius:12px; background:rgba(202,138,4,0.10); border:1px solid rgba(202,138,4,0.30); font-size:12.5px; line-height:1.5;">
            <strong>🍚 微波白飯提醒：</strong>商業密封未拆封、常溫純白飯（無肉／蛋／醬料）且有英文標示者原則上可帶，但所有食物皆須誠實申報（未申報罰 NZD 400）。建議直接於第一晚 <strong>Church Corner 亞超</strong>或各大超市買 90 秒常溫微波白飯（約 NZD 2–3.5／盒），省重量免排隊！
          </div>
        </div>
      </details>

      <details class="card" style="cursor:pointer;">
        <summary style="font-weight:700; font-size:15px; list-style:none; display:flex; justify-content:space-between; align-items:center;">
          <span>📅 16 天三餐總覽（早／午／晚）</span>
          <span style="font-size:12px; color:var(--accent);">展開 ▾</span>
        </summary>
        <div style="margin-top:10px; font-size:12.5px; color:var(--text-muted); margin-bottom:8px;">
          ✅ 已訂好 8 餐 ｜ 真正必開火僅聖誕節整天（3 餐）＋建議自炊庫克山日晚餐
        </div>
        <div style="display:flex; flex-direction:column; gap:7px;">
          ${MEAL_PLAN_BY_DAY.map((m) => {
            const bg = m.tone === 'urgent' ? 'rgba(220,38,38,0.10)' : m.tone === 'warn' ? 'rgba(202,138,4,0.10)' : 'var(--surface-subtle)';
            const border = m.tone === 'urgent' ? '1px solid rgba(220,38,38,0.35)' : '1px solid var(--border)';
            return `
              <div style="padding:9px 11px; border-radius:11px; background:${bg}; border:${border}; font-size:13px; line-height:1.45;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                  <strong>${esc(dayLabel(m.day))}</strong>
                  <span style="font-size:12px; color:var(--text-muted); font-weight:600;">${esc(m.place)}</span>
                </div>
                <div><span style="color:var(--text-muted); font-weight:600;">早：</span>${esc(m.b)}</div>
                <div><span style="color:var(--text-muted); font-weight:600;">午：</span>${esc(m.l)}</div>
                <div><span style="color:var(--text-muted); font-weight:600;">晚：</span>${esc(m.d)}</div>
              </div>
            `;
          }).join('')}
        </div>
      </details>

      <details class="card" style="cursor:pointer;">
        <summary style="font-weight:700; font-size:15px; list-style:none; display:flex; justify-content:space-between; align-items:center;">
          <span>🍽️ 自炊、早餐與假日附加費策略備忘</span>
          <span style="font-size:12px; color:var(--accent);">展開 ▾</span>
        </summary>
        <div style="margin-top:12px; display:flex; flex-direction:column; gap:8px;">
          ${trip.diningTips.cookingSummary.map((item) => `
            <div style="padding:10px 12px; border-radius:12px; background:var(--surface-subtle); font-size:13.5px;">
              <strong style="color:var(--accent);">${esc(item.tag)}：</strong>${esc(item.text)}
            </div>
          `).join('')}
        </div>
      </details>

      <div class="seg-scroll">
        ${regions.map((rg) => `
          <button type="button" class="seg-btn ${state.foodFilter === rg ? 'active' : ''}" data-food-filter="${esc(rg)}">
            ${esc(rg)}
          </button>
        `).join('')}
      </div>

      ${filtered.map((r) => {
        const menuKey = findBookedMenuKey(r.name);
        return `
        <article class="card">
          <div class="card-header">
            <div>
              <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:5px;">
                <span class="badge badge-muted">${esc(r.region)}</span>
                ${r.booked ? `<span class="badge badge-ok">✅ 已訂位 ${esc(r.bookingTime || '')}</span>` : ''}
                ${r.michelin ? `<span class="badge badge-warn">⭐ ${esc(r.michelin)}</span>` : ''}
                ${r.walkin ? `<span class="badge badge-accent">免訂位</span>` : ''}
              </div>
              <h3 class="card-title">${esc(r.name)}</h3>
              <p class="card-subtitle">${esc(r.type)} · ${esc(r.rating)} · ${esc(r.price)}</p>
            </div>
          </div>
          <p style="margin:6px 0; font-size:13.5px; color:var(--text-secondary);">${esc(r.note)}</p>
          <div class="action-chips">
            ${menuKey ? `<button type="button" class="chip-btn menu-chip" data-open-menu="${esc(menuKey)}">📖 看中文菜單</button>` : ''}
            ${r.code ? `<button type="button" class="chip-btn code-chip" data-copy="${esc(r.code)}">📋 訂位號 #${esc(r.code)}</button>` : ''}
            ${r.address ? `<a class="chip-btn" href="${buildMapUrl(r.address)}" target="_blank" rel="noopener">🧭 導航</a>` : ''}
            ${r.phone ? `<a class="chip-btn" href="tel:${esc(r.phone)}">📞 電話</a>` : ''}
            ${r.url ? `<a class="chip-btn" href="${esc(r.url)}" target="_blank" rel="noopener">🌐 官網/訂位</a>` : ''}
          </div>
        </article>
      `;
      }).join('')}
    `;

    document.getElementById('openMenuTransFoodBtn')?.addEventListener('click', openMenuTranslatorModal);

    root.querySelectorAll('[data-open-menu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scroller = btn.closest('.seg-scroll');
        if (scroller && scroller.dataset.wasDragged === '1') return;
        openBookedMenuModal(btn.dataset.openMenu, true);
      });
    });

    root.querySelectorAll('[data-food-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.foodFilter = btn.dataset.foodFilter;
        renderFood(root);
      });
    });

    bindCopyButtons(root);
  }

  /* ---------- TAB 4: CHECKLIST & SOUVENIRS ---------- */
  const SOUVENIR_REGION_OPTIONS = [
    { id: 'christchurch', label: '基督城' },
    { id: 'oamaru', label: '奧馬魯' },
    { id: 'mtcook', label: '特威澤爾 / 庫克山' },
    { id: 'queenstown', label: '皇后鎮 / 箭鎮' },
    { id: 'fiordland', label: '蒂阿瑙 / 米佛峽灣' },
    { id: 'wanaka', label: '瓦納卡' },
    { id: 'tekapo', label: '蒂卡波湖' },
    { id: 'supermarket', label: '超市掃貨 🛒' },
    { id: 'other', label: '其他地點' }
  ];

  function getSouvenirRegionLabel(regionId) {
    const found = SOUVENIR_REGION_OPTIONS.find((r) => r.id === regionId);
    return found ? found.label : '';
  }

  function renderSouvenirCardHtml(item, regionLabel = '') {
    const bought = !!state.checks[item.id];
    const twdStr = computeDynamicTwd(item, state.fx.rate, false);
    const highlightWords = ['必買', '限定', '不可帶回', '收藏', '酒類'];
    const tags = Array.isArray(item.tags) ? item.tags : [];
    return `
      <div class="souv-card ${bought ? 'bought' : ''}">
        <div class="souv-top">
          <label class="souv-check-wrap">
            <input type="checkbox" data-souv-check="${esc(item.id)}" ${bought ? 'checked' : ''} />
            <div style="min-width:0; flex:1;">
              ${regionLabel ? `<span class="badge badge-muted" style="margin-bottom:4px;">${esc(regionLabel)}</span>` : ''}
              <div class="souv-name">${esc(item.name)}</div>
              ${item.enName ? `<div class="souv-en">${esc(item.enName)}</div>` : ''}
            </div>
          </label>
          ${(item.priceNzd || twdStr) ? `
            <div class="menu-dish-price">
              ${item.priceNzd ? `<span class="nzd">${esc(item.priceNzd)}</span>` : ''}
              ${twdStr ? `<span class="twd">${esc(twdStr)}</span>` : ''}
            </div>
          ` : ''}
        </div>
        ${tags.length ? `
          <div class="menu-dish-tags">
            ${tags.map((t) => {
              const isHi = highlightWords.some((w) => String(t).includes(w));
              return `<span class="menu-dish-tag ${isHi ? 'highlight' : ''}">${esc(t)}</span>`;
            }).join('')}
          </div>
        ` : ''}
        ${item.desc ? `<div class="menu-dish-desc">${esc(item.desc)}</div>` : ''}
        <div class="souv-where">🏪 哪裡買：${esc(item.where || '')}</div>
        ${item.mapQuery ? `
          <div class="action-chips" style="margin-top:6px;">
            <a class="chip-btn" href="${buildMapUrl(item.mapQuery)}" target="_blank" rel="noopener">🧭 導航去買</a>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderCustomSouvenirCardHtml(item) {
    const bought = !!state.checks[item.id];
    const regLabel = getSouvenirRegionLabel(item.regionId);
    const locDisplay = item.location && regLabel && item.regionId !== 'other' && !item.location.includes(regLabel.split(' ')[0])
      ? `${regLabel} · ${item.location}`
      : (item.location || regLabel || '未指定地點');
    const navQuery = item.location ? `${item.location} New Zealand` : '';

    return `
      <div class="souv-card ${bought ? 'bought' : ''}" style="border-left: 3.5px solid var(--warm);">
        <div class="souv-top">
          <label class="souv-check-wrap">
            <input type="checkbox" data-souv-check="${esc(item.id)}" ${bought ? 'checked' : ''} />
            <div style="min-width:0; flex:1;">
              <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:4px;">
                <span class="badge badge-accent">📍 ${esc(locDisplay)}</span>
                ${item.recipient ? `<span class="badge badge-warn">🎁 給：${esc(item.recipient)}</span>` : ''}
              </div>
              <div class="souv-name">${esc(item.name)}</div>
            </div>
          </label>
        </div>
        ${item.note ? `<div class="menu-dish-desc">📝 ${esc(item.note)}</div>` : ''}
        <div class="action-chips" style="margin-top:8px;">
          ${navQuery ? `<a class="chip-btn" href="${buildMapUrl(navQuery)}" target="_blank" rel="noopener">🧭 導航</a>` : ''}
          <button type="button" class="chip-btn" data-edit-csouv="${esc(item.id)}">✏️ 編輯</button>
          <button type="button" class="chip-btn" data-del-csouv="${esc(item.id)}">🗑️ 刪除</button>
        </div>
      </div>
    `;
  }

  function openCustomSouvenirModal(editId = null, presetRegionId = null, onDone = null) {
    const existing = editId ? state.customSouvenirs.find((i) => i.id === editId) : null;
    const defaultReg = existing?.regionId
      || (presetRegionId && SOUVENIR_REGION_OPTIONS.some((r) => r.id === presetRegionId) ? presetRegionId : '')
      || (state.souvenirFilter && state.souvenirFilter !== 'all' && state.souvenirFilter !== 'custom' ? state.souvenirFilter : 'christchurch');

    openModal(`
      <div class="card-header" style="margin-bottom:8px;">
        <div>
          <h3 class="card-title">${existing ? '✏️ 編輯伴手禮' : '💝 新增想買的伴手禮'}</h3>
          <p class="card-subtitle">存在手機本機離線可用，也可透過「工具」備份檔分享同步</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="closeModalBtn">關閉</button>
      </div>

      <form id="customSouvForm" style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">📍 地點（所屬城鎮＋店名／詳細地點）</label>
          <select id="csRegionSelect" class="select-field" style="margin-bottom:6px;">
            ${SOUVENIR_REGION_OPTIONS.map((r) => `
              <option value="${esc(r.id)}" ${defaultReg === r.id ? 'selected' : ''}>${esc(r.label)}</option>
            `).join('')}
          </select>
          <input type="text" id="csLocationInput" class="input-field" style="min-height:40px; font-size:14px;"
                 value="${esc(existing?.location || '')}" placeholder="選填詳細地點／店名（例：Chemist Warehouse、箭鎮糖果店…）" />
        </div>

        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">🎁 品項 *</label>
          <input type="text" id="csNameInput" class="input-field" style="min-height:40px; font-size:14px;"
                 value="${esc(existing?.name || '')}" placeholder="例如：麥盧卡蜂蜜 UMF15+ 2罐、薰衣草護手霜…" required />
        </div>

        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">👤 給誰</label>
          <input type="text" id="csRecipientInput" class="input-field" style="min-height:40px; font-size:14px;"
                 value="${esc(existing?.recipient || '')}" placeholder="例如：媽媽、同事、好友、自己…" />
        </div>

        <div>
          <label class="section-label" style="display:block; margin:0 0 4px;">📝 Note 備註</label>
          <textarea id="csNoteInput" class="note-textarea" style="min-height:70px;"
                    placeholder="例如：口味、數量、預算、記得放託運…">${esc(existing?.note || '')}</textarea>
        </div>

        <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:4px;">
          <button type="submit" class="btn btn-primary btn-sm" style="flex:1;">
            ${existing ? '💾 儲存修改' : '✅ 加入伴手禮清單'}
          </button>
          ${!existing ? `<button type="button" class="btn btn-secondary btn-sm" id="csSaveAndMoreBtn">＋ 存完繼續加</button>` : ''}
        </div>
      </form>
    `);

    document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);
    document.getElementById('csNameInput')?.focus();

    const saveItem = (keepOpen) => {
      const regionId = document.getElementById('csRegionSelect')?.value || 'other';
      const location = (document.getElementById('csLocationInput')?.value || '').trim();
      const name = (document.getElementById('csNameInput')?.value || '').trim();
      const recipient = (document.getElementById('csRecipientInput')?.value || '').trim();
      const note = (document.getElementById('csNoteInput')?.value || '').trim();

      if (!name) {
        showToast('請輸入伴手禮「品項」名稱');
        document.getElementById('csNameInput')?.focus();
        return false;
      }

      if (existing) {
        existing.regionId = regionId;
        existing.location = location;
        existing.name = name;
        existing.recipient = recipient;
        existing.note = note;
        showToast(`✅ 已更新：${name}`);
      } else {
        state.customSouvenirs.unshift({
          id: `cs_${Date.now()}`,
          regionId,
          location,
          name,
          recipient,
          note
        });
        showToast(`✅ 已加入伴手禮：${name}`);
      }

      saveJSON(STORAGE_KEYS.customSouvenirs, state.customSouvenirs);

      if (keepOpen) {
        document.getElementById('csNameInput').value = '';
        document.getElementById('csRecipientInput').value = '';
        document.getElementById('csNoteInput').value = '';
        document.getElementById('csNameInput')?.focus();
        if (state.activeTab === 'checklist') renderMain();
      } else {
        if (typeof onDone === 'function') onDone();
        else {
          closeModal();
          renderMain();
        }
      }
      return true;
    };

    document.getElementById('customSouvForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      saveItem(false);
    });

    document.getElementById('csSaveAndMoreBtn')?.addEventListener('click', () => {
      saveItem(true);
    });
  }

  /* ---------- Export Helpers (CSV & Formatted Text / Share) ---------- */
  function toCsv(rows) {
    return '\uFEFF' + rows
      .map((r) => r.map((x) => `"${String(x == null ? '' : x).replace(/"/g, '""')}"`).join(','))
      .join('\n');
  }

  async function shareTextNative(title, text, fallbackLabel = '清單文字') {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    copyText(text, fallbackLabel);
  }

  function buildExpensesExportText() {
    const rate = Number(state.fx.rate) || 17.9;
    const totalNzd = state.expenses.reduce((sum, e) => sum + (Number(e.nzd) || 0), 0);
    const totalTwd = totalNzd * rate;
    const lines = [
      `🧾 旅途記帳明細（共 ${state.expenses.length} 筆）`,
      `匯率參考：1 NZD ≈ NT$ ${rate}`,
      '──────────'
    ];
    state.expenses.forEach((e, idx) => {
      const nzd = Number(e.nzd) || 0;
      const twd = Math.round(nzd * rate);
      lines.push(`${idx + 1}. ${e.date || ''}｜${e.desc || ''} — NZ$ ${nzd.toFixed(2)}（≈ NT$ ${twd.toLocaleString()}）`);
    });
    lines.push('──────────');
    lines.push(`💰 總計：NZ$ ${totalNzd.toFixed(2)} ≈ NT$ ${Math.round(totalTwd).toLocaleString()}`);
    lines.push(`👥 2 人均分：每人 ≈ NT$ ${Math.round(totalTwd / 2).toLocaleString()}`);
    return lines.join('\n');
  }

  function buildExpensesCsv() {
    const rate = Number(state.fx.rate) || 17.9;
    const totalNzd = state.expenses.reduce((sum, e) => sum + (Number(e.nzd) || 0), 0);
    const totalTwd = totalNzd * rate;
    const rows = [['時間', '項目', '金額 (NZD)', '匯率', '約合台幣 (TWD)', '2人均分 (TWD)']];
    state.expenses.forEach((e) => {
      const nzd = Number(e.nzd) || 0;
      const twd = Math.round(nzd * rate);
      rows.push([e.date || '', e.desc || '', nzd.toFixed(2), rate, twd, Math.round(twd / 2)]);
    });
    rows.push([]);
    rows.push(['總計', `共 ${state.expenses.length} 筆`, totalNzd.toFixed(2), rate, Math.round(totalTwd), Math.round(totalTwd / 2)]);
    return toCsv(rows);
  }

  function collectSouvenirsForExport(scope = 'mine') {
    const customItems = (state.customSouvenirs || []).map((item) => {
      const regLabel = getSouvenirRegionLabel(item.regionId) || '其他地點';
      return {
        source: '自行新增',
        bought: !!state.checks[item.id],
        region: regLabel,
        location: item.location || '',
        name: item.name || '',
        recipient: item.recipient || '',
        note: item.note || '',
        price: ''
      };
    });

    const builtInRegions = (state.souvenirs && Array.isArray(state.souvenirs.regions)) ? state.souvenirs.regions : [];
    const builtInItems = builtInRegions.flatMap((reg) =>
      (reg.items || []).map((item) => ({
        source: '推薦清單',
        bought: !!state.checks[item.id],
        region: reg.name || '',
        location: item.where || '',
        name: item.name || '',
        recipient: '',
        note: item.desc || '',
        price: item.priceNzd || ''
      }))
    );

    if (scope === 'custom') return customItems;
    if (scope === 'bought') return [...customItems, ...builtInItems].filter((x) => x.bought);
    if (scope === 'all') return [...customItems, ...builtInItems];
    // default 'mine': all custom items + any bought built-in items
    return [...customItems, ...builtInItems.filter((x) => x.bought)];
  }

  function buildSouvenirsExportText(scope = 'mine') {
    const items = collectSouvenirsForExport(scope);
    const scopeNames = {
      mine: '我的伴手禮清單（自訂＋已買）',
      custom: '自行新增伴手禮清單',
      bought: '已買伴手禮清單',
      all: '完整伴手禮清單'
    };
    const boughtNum = items.filter((x) => x.bought).length;
    const lines = [
      `🎁 ${scopeNames[scope] || '伴手禮清單'}（共 ${items.length} 項 · 已買 ${boughtNum} 項）`,
      '──────────'
    ];
    if (!items.length) {
      lines.push('（目前這個範圍沒有項目）');
      return lines.join('\n');
    }

    // Group by recipient when any item has a recipient, otherwise flat list
    const withRec = items.filter((x) => x.recipient);
    const withoutRec = items.filter((x) => !x.recipient);

    const fmtItem = (x) => {
      const box = x.bought ? '✅' : '⬜';
      const locParts = [x.region, x.location].filter(Boolean);
      const loc = locParts.length ? `（${locParts.join(' · ')}）` : '';
      const extra = [];
      if (x.price) extra.push(x.price);
      if (x.note) extra.push(x.note);
      const tail = extra.length ? `\n   └ ${extra.join('｜')}` : '';
      return `${box} ${x.name}${loc}${tail}`;
    };

    if (withRec.length) {
      const grouped = new Map();
      withRec.forEach((x) => {
        const key = x.recipient.trim();
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(x);
      });
      grouped.forEach((list, rec) => {
        lines.push(`👤 給：${rec}`);
        list.forEach((x) => lines.push(fmtItem(x)));
        lines.push('');
      });
    }

    if (withoutRec.length) {
      if (withRec.length) lines.push('📌 自用 / 未填對象');
      withoutRec.forEach((x) => lines.push(fmtItem(x)));
    }

    return lines.join('\n').trim();
  }

  function buildSouvenirsCsv(scope = 'mine') {
    const items = collectSouvenirsForExport(scope);
    const rows = [['來源', '購買狀態', '城鎮分類', '地點 / 店名', '品項', '給誰', '參考價', 'Note']];
    items.forEach((x) => {
      rows.push([
        x.source,
        x.bought ? '已買' : '未買',
        x.region,
        x.location,
        x.name,
        x.recipient,
        x.price,
        x.note
      ]);
    });
    return toCsv(rows);
  }

  function openExportSouvenirsModal(initialScope = 'mine') {
    let scope = initialScope;
    const renderBody = () => {
      const items = collectSouvenirsForExport(scope);
      const boughtNum = items.filter((x) => x.bought).length;
      const previewText = buildSouvenirsExportText(scope);
      const canShare = typeof navigator.share === 'function';

      openModal(`
        <div class="card-header" style="margin-bottom:8px;">
          <div>
            <span class="badge badge-accent">🎁 伴手禮資料輸出</span>
            <h3 class="card-title" style="margin-top:6px;">📤 匯出／複製伴手禮清單</h3>
            <p class="card-subtitle">支援 Excel / Google 試算表（CSV）與 LINE 純文字格式</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="closeExportSouvBtn">關閉</button>
        </div>

        <div class="section-label" style="margin-top:4px;">選擇輸出範圍</div>
        <div class="seg-scroll" style="margin-bottom:8px;">
          <button type="button" class="seg-btn ${scope === 'mine' ? 'active' : ''}" data-exp-scope="mine">我的清單（自訂＋已買）</button>
          <button type="button" class="seg-btn ${scope === 'custom' ? 'active' : ''}" data-exp-scope="custom">僅自行新增</button>
          <button type="button" class="seg-btn ${scope === 'bought' ? 'active' : ''}" data-exp-scope="bought">只看已買 ✅</button>
          <button type="button" class="seg-btn ${scope === 'all' ? 'active' : ''}" data-exp-scope="all">全部推薦＋自訂</button>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin:4px 0 6px; font-size:12.5px; color:var(--text-muted);">
          <span>共 <strong>${items.length}</strong> 項（已買 ${boughtNum} · 未買 ${items.length - boughtNum}）</span>
          <span>會自動依「👤 給誰」分組</span>
        </div>

        <textarea class="code-output" readonly style="min-height:170px; font-size:13px; line-height:1.55;">${esc(previewText)}</textarea>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px;">
          <button type="button" class="btn btn-primary btn-sm" id="copySouvTextBtn" ${items.length ? '' : 'disabled'}>📋 複製純文字</button>
          <button type="button" class="btn btn-secondary btn-sm" id="downloadSouvCsvBtn" ${items.length ? '' : 'disabled'}>📊 匯出 CSV</button>
        </div>
        ${canShare ? `
          <button type="button" class="btn btn-secondary btn-sm" id="shareSouvTextBtn" style="width:100%; margin-top:8px;" ${items.length ? '' : 'disabled'}>
            📤 直接分享到 LINE / 備忘錄
          </button>
        ` : ''}
      `);

      document.getElementById('closeExportSouvBtn')?.addEventListener('click', closeModal);
      document.querySelectorAll('[data-exp-scope]').forEach((btn) => {
        btn.addEventListener('click', () => {
          scope = btn.dataset.expScope;
          renderBody();
        });
      });
      document.getElementById('copySouvTextBtn')?.addEventListener('click', () => {
        copyText(previewText, '伴手禮清單');
      });
      document.getElementById('downloadSouvCsvBtn')?.addEventListener('click', () => {
        const stamp = getTodayISO().replace(/-/g, '');
        downloadFile(`nz2026-souvenirs-${stamp}.csv`, buildSouvenirsCsv(scope), 'text/csv;charset=utf-8');
        showToast('✅ 已匯出伴手禮 CSV（Excel / 試算表可直接開啟）');
      });
      document.getElementById('shareSouvTextBtn')?.addEventListener('click', () => {
        shareTextNative('伴手禮清單', previewText, '伴手禮清單');
      });
    };
    renderBody();
  }

  function openSouvenirRegionModal(regionId) {
    const data = state.souvenirs;
    if (!data || !Array.isArray(data.regions)) {
      showToast('伴手禮指南載入中，請稍候再試');
      loadSouvenirs();
      return;
    }
    const reg = data.regions.find((r) => r.id === regionId) || data.regions[0];
    if (!reg) return;

    const customForReg = state.customSouvenirs.filter((i) => i.regionId === reg.id);

    openModal(`
      <div class="card-header" style="margin-bottom:8px;">
        <div>
          <span class="badge badge-accent">🎁 當地伴手禮推薦 · 離線可查</span>
          <h3 class="card-title" style="margin-top:6px;">${esc(reg.name)}</h3>
          <p class="card-subtitle">${esc(reg.vibe || '')}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="closeModalBtn">關閉</button>
      </div>
      <div style="margin-top:8px;">
        ${customForReg.length ? `
          <div class="menu-section-head" style="margin-top:0;">
            <span>💝 自行新增（${esc(reg.name)}）</span>
            <span style="font-size:11.5px; opacity:0.75;">${customForReg.length} 項</span>
          </div>
          ${customForReg.map((item) => renderCustomSouvenirCardHtml(item)).join('')}
          <div class="menu-section-head"><span>⭐ 當地推薦參考</span></div>
        ` : ''}
        ${(reg.items || []).map((item) => renderSouvenirCardHtml(item)).join('')}
      </div>
      <div class="booked-menu-footer-cta">
        <button type="button" class="btn btn-primary btn-sm" id="addRegCustomSouvBtn">
          ＋ 新增「${esc(reg.name)}」想買的伴手禮
        </button>
        <button type="button" class="btn btn-secondary btn-sm" id="jumpAllSouvenirsBtn">
          🎁 查看全南島伴手禮＆超市掃貨清單 →
        </button>
      </div>
    `);

    const card = document.getElementById('modalCard');
    document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);
    card?.querySelectorAll('[data-souv-check]').forEach((cb) => {
      cb.addEventListener('change', () => {
        state.checks[cb.dataset.souvCheck] = cb.checked;
        saveJSON(STORAGE_KEYS.checks, state.checks);
        openSouvenirRegionModal(regionId);
      });
    });
    card?.querySelectorAll('[data-edit-csouv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openCustomSouvenirModal(btn.dataset.editCsouv, reg.id, () => openSouvenirRegionModal(regionId));
      });
    });
    card?.querySelectorAll('[data-del-csouv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delCsouv;
        state.customSouvenirs = state.customSouvenirs.filter((i) => i.id !== id);
        delete state.checks[id];
        saveJSON(STORAGE_KEYS.customSouvenirs, state.customSouvenirs);
        saveJSON(STORAGE_KEYS.checks, state.checks);
        openSouvenirRegionModal(regionId);
      });
    });
    document.getElementById('addRegCustomSouvBtn')?.addEventListener('click', () => {
      openCustomSouvenirModal(null, reg.id, () => openSouvenirRegionModal(regionId));
    });
    document.getElementById('jumpAllSouvenirsBtn')?.addEventListener('click', () => {
      closeModal();
      state.activeTab = 'checklist';
      state.checklistSubtab = 'souvenirs';
      state.souvenirFilter = 'all';
      document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === 'checklist'));
      renderMain();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  const LUGGAGE_STRATEGY_GUIDE = [
    {
      tag: '🧳 託運主力：2 個 29 吋大箱（SUV 自駕黃金配置）',
      text: '放進中型 SUV 後車廂約佔 7–8 成，剛好留空間放超市採買與隨身包，且蓋得上後車廂遮物簾（停車防盜關鍵，避免行李露在後座）。跨城換宿或樓梯房型每人一顆最剛好。去程建議只裝 6–7 分滿（衣物帶 5–6 天份輪洗），健行鞋直接穿腳上搭機最省空間；出發前量一下長＋寬＋高總和是否 ≤ 158 cm。'
    },
    {
      tag: '🛍️ 回程防買爆密技：箱內塞 1 個折疊軟質大旅行袋',
      text: '摺疊收在箱內幾乎不佔位；回程伴手禮買多時，把衣服、外套等不怕摔物品裝軟袋多託運 1 件，蜂蜜／酒類／玻璃罐與保健品全部用衣服包妥放 29 吋硬殼箱最安全。'
    },
    {
      tag: '🎒 隨身主力：每人 1 個 18–25L 輕量後背包（勝過硬殼登機箱）',
      text: '軟包好塞後車廂縫隙不搶後座，且搭機＋健行／搭船（步道、冰川船、峽灣遊船、看企鵝）一包兩用，方便裝水壺、防風外套、防曬、防沙蠅液、望遠鏡／相機與行動電源（選防潑水材質更佳）。'
    },
    {
      tag: '👜 搭配小包＆絕對要手提隨身清單（勿丟託運）',
      text: '每人配 1 個隨身小斜背包／腰包（逛街吃飯超輕便，搭機可塞進後背包）。務必隨身手提：護照、台灣＋國際駕照正本、主駕駛實體信用卡、行動電源／相機鋰電池、鋰電池款電動牙刷本體、≤100ml 透明液體袋、原包裝常備藥、薄外套＋一套備用貼身衣物。'
    }
  ];

  const CLOTHING_PACKING_GUIDE = [
    {
      tag: '🧥 外層外套（最重要！）',
      text: '防風防水衝鋒衣 × 1（連帽，擋雨＋海風＋峽灣水霧）＋ 輕羽絨外套 × 1（冷時套裡面）。'
    },
    {
      tag: '👕 中層＆內層上衣（每人 · 5–6 天份）',
      text: '薄長袖／衛衣／刷毛 × 2–3（早晚單穿或內搭，車上留 1 件防曬擋冷氣）；短袖 × 4–5（其中 2 件排汗衫給健行日，其餘開車／市區穿一般純棉即可）。'
    },
    {
      tag: '👖 下身褲裝＆晚餐穿搭',
      text: '長褲 × 2–3（含 1 條好走健行褲）＋ 短褲 × 1–2（皇后鎮／瓦納卡白天熱時穿）。晚餐帶 1 套 Smart Casual（襯衫／針織衫／洋裝，乾淨俐落即可，免西裝領帶）。'
    },
    {
      tag: '🧦 貼身、鞋子＆配件',
      text: '內衣褲／襪子 × 6 天份（含 1–2 雙厚運動襪／羊毛襪）＋ 睡衣 × 1；防水健行鞋／止滑鞋 × 1（直接穿腳上搭機，出發前刷乾淨鞋底過海關）＋ 拖鞋／涼鞋 × 1；墨鏡、遮陽帽（防風繩佳）、毛帽、薄手套、頸圍／圍巾。'
    },
    {
      tag: '🥶 4 個最需要全副武裝的時段',
      text: '① 奧馬魯企鵝看台（夜風濕冷約 8°C，羽絨＋防水衝鋒衣＋毛帽＋手套）｜② 庫克山健行＆塔斯曼冰川船（三層穿齊，搭船戴毛帽手套）｜③ 米佛峽灣遊船（瀑布水霧必穿防水連帽外套，手機注意防水）｜④ 蒸汽船回程＆跨年夜湖畔（夜間約 10°C，帶羽絨或防風外套）。'
    },
    {
      tag: '🧺 洗衣＆選配提醒',
      text: '沿途多間連住住宿皆有洗衣機，衣服帶 5–6 天份中途洗 1–2 次最省空間。若有泡湯／下湖玩水再帶泳衣 × 1；另有手機防水袋或雨傘可選配。'
    }
  ];

  function buildMergedPretripChecklist(rawPretrip) {
    const byId = {};
    ((rawPretrip && rawPretrip.groups) || []).forEach((g) => {
      (g.items || []).forEach((item) => {
        if (item && item.id) byId[item.id] = item;
      });
    });

    const pick = (id, fallbackText) => ({
      id,
      text: (byId[id] && byId[id].text) || fallbackText
    });

    const preConfirmItems = [
      pick('p1', 'NZeTA 電子旅行授權 + IVL 保育稅（出發前至少 72 小時透過官方 App 申請）'),
      pick('p6', '旅平險／海外醫療險（備份保單與急難電話）'),
      pick('p7', '雙網 eSIM 方案（存好 QR Code、起飛前掃描）'),
      pick('q1', 'NZTD 紐西蘭旅客申報表（起飛前 24 小時線上提交）'),
      {
        id: 'p5',
        text: `飛機選位確認（偏好靠窗）＆ ${(byId.p5 && byId.p5.text) || '活動票券離線備份（存 Wallet／截圖）'}`
      }
    ];

    if (byId.p8 || byId.p9) {
      const p8Text = byId.p8 ? '✅ 元旦晚到入住（大門外按對講機 Intercom）與兩張單人床已確認（館內車位滿，改停路邊／Southwark St／Wilson Parking）' : '';
      const mergedNote = [p8Text, byId.p9 && byId.p9.text].filter(Boolean).join('；');
      preConfirmItems.push({ id: 'p8', text: mergedNote });
    }
    preConfirmItems.push({ id: 'pk_fx', text: '桃園機場通關前領取預約外幣現鈔（帶本人護照／身分證；兩人分開放，Clay Cliffs 誠實箱／水果攤／咖啡肉派等小額優先付現，大額刷卡，後段基督城伴手禮花完避免帶回）' });
    preConfirmItems.push({ id: 'pk_map', text: '下載南島離線地圖（Google Maps / Maps.me）' });

    return {
      id: 'pretrip',
      title: '行前、檢疫與打包總清單',
      subtitle: '依「出發前辦妥 → 入境檢疫 → 隨身包 → 3C 車用 → 託運衣物 → 洗漱舒緩」整理，零重複可逐項打勾',
      luggageGuide: LUGGAGE_STRATEGY_GUIDE,
      clothingGuide: CLOTHING_PACKING_GUIDE,
      groups: [
        {
          name: '1️⃣ 出發前辦妥＆行前確認',
          items: preConfirmItems
        },
        {
          name: '2️⃣ 嚴格入境檢疫檢查（打包最後複查）',
          items: [
            pick('q2', '零違禁品確認：無肉類／肉鬆／含肉泡麵、無新鮮蔬果、無蜂蜜蜂膠、無蛋類與生堅果（違者罰 NZD 400 起）'),
            pick('q3', '食物誠實申報：凡攜帶任何食物／零食，NZTD 入境卡 Food 一律勾選 Yes'),
            { id: 'q4', text: '健行鞋底刷洗乾淨：徹底清除泥土並於入境卡勾選戶外裝備（建議直接穿腳上搭機）' },
            { id: 'q5', text: '藥品與酵素原包裝過海關：常備藥、暈車藥、酵素（應對麩質／奶類）先保留完整原廠包裝與英文處方／仿單申報，入境紐西蘭後再分裝成一天份' }
          ]
        },
        {
          name: '3️⃣ 隨身包必放（絕對不可託運！）',
          items: [
            { id: 'pk_bag_0', text: '隨身包組：18–25L 輕量後背包 ×2 ＋ 隨身小斜背包 ×2' },
            { id: 'p2', text: '證件與取車命脈：護照正本（效期 6 個月以上）、台灣駕照正本 ＋ 國際駕照正本、主駕駛實體凸字信用卡' },
            { id: 'g5', text: '鋰電池＆貴重 3C：行動電源、相機與電池、望遠鏡（看黃眼企鵝）、AirTag（托運箱與隨身包各放）、手機掛繩' },
            { id: 'pk_pre_4', text: '登機液體＆機上舒適：透明夾鏈袋（≤ 100ml 乳液／保養品）、充氣頸枕、拖鞋、薄外套、一套備用貼身換洗衣' },
            { id: 'pk_bag_1', text: '隨身乾燥＆日常小物：護唇膏、護手霜（南島極乾）、衛生紙、獨立包裝口罩、耳塞、眼藥水' }
          ]
        },
        {
          name: '4️⃣ 3C 電源與自駕車用（⚠️ 確認 100–240V）',
          items: [
            { id: 'g1', text: '八字型電源轉接頭（Type I，230V）＋ 多孔充電頭與充電線' },
            { id: 'g6', text: '自駕導航組：手機車架 ＋ 車用充電線' },
            { id: 'pk_bag_7', text: '其他 3C 週邊：訊號盒、遙控器（確認變壓器標示 100–240V）' }
          ]
        },
        {
          name: '5️⃣ 託運衣物、防曬與戶外裝備（每人 5–6 天份）',
          items: [
            { id: 'pk_clo_7', text: '行李箱配置：2×29 吋箱（去程裝 6–7 分滿、三邊總和 ≤ 158 cm）＋ 折疊備用大軟袋 1 個（回程裝伴手禮）' },
            { id: 'g4', text: '外層外套（必帶）：防風防水連帽衝鋒衣 ×1 ＋ 輕羽絨外套 ×1（擋雨、海風、冰川船與峽灣水霧）' },
            { id: 'pk_clo_2', text: '上衣：薄長袖／衛衣／刷毛 ×2–3、短袖 ×4–5（其中 2 件排汗衫給健行日，其餘一般短袖即可）' },
            { id: 'pk_clo_8', text: '褲裝＆晚餐穿搭：長褲 ×2–3（含 1 健行褲）、短褲 ×1–2、Smart Casual 1 套（餐廳晚餐用）' },
            { id: 'pk_clo_9', text: '貼身＆鞋襪：內衣褲／襪子 ×6 天份（含 1–2 雙厚襪／羊毛襪）、睡衣 ×1、防水健行鞋 ×1、拖鞋／涼鞋 ×1' },
            { id: 'pk_clo_10', text: '保暖＆防曬配件：墨鏡、遮陽帽（防風繩佳）、高係數防曬乳、毛帽、薄手套、頸圍／圍巾' },
            { id: 'pk_clo_11', text: '選配：泳衣 ×1（泡湯／下湖用）、手機防水袋或雨傘（峽灣甲板＆雨天用）' },
            { id: 'pk_clo_1', text: '水壺／保溫瓶（必帶！紐西蘭自來水可生飲，搭船可裝熱水）' },
            { id: 'pk_clo_6', text: '收納與洗衣：旅行毛巾、衣架（Airbnb 晾衣用）、裝髒衣塑膠袋、小真空壓縮袋' }
          ]
        },
        {
          name: '6️⃣ 洗漱保養、健行舒緩與雜物',
          items: [
            { id: 'pk_hyg_1', text: '潔牙清潔：電動牙刷（確認 100–240V）、牙膏、獨立包裝牙線' },
            { id: 'pk_bty_1', text: '美妝保養：粉底液與彩妝、個人保濕保養品、面膜、隱形眼鏡與保養液' },
            { id: 'g3', text: '防蚊與個人清潔：含 DEET 或 Picaridin 防蚊／防沙蠅液（米佛峽灣必備）、消毒液、除臭噴霧、小香水' },
            { id: 'pk_med_1', text: '健行舒緩：痠痛貼布、按腳器（確認 100–240V，走完胡克谷／Mt Iron 救星）' },
            { id: 'pk_misc_2', text: '車上＆雜物小物：隨身小垃圾袋（自駕車上必備）、紙膠帶與紙' }
          ]
        }
      ]
    };
  }

  function renderChecklist(root) {
    const trip = state.trip;
    if (state.checklistSubtab === 'packing') state.checklistSubtab = 'pretrip';
    // Migrate any legacy custom items created under 'packing' into 'pretrip'
    if (Array.isArray(state.customItems.packing) && state.customItems.packing.length) {
      state.customItems.pretrip = [...(state.customItems.pretrip || []), ...state.customItems.packing];
      delete state.customItems.packing;
      saveJSON(STORAGE_KEYS.customItems, state.customItems);
    }

    const isSouvenirsTab = state.checklistSubtab === 'souvenirs';

    const clShortMap = { pretrip: '行前＆打包', xmas: '超市大採買', carreturn: '還車檢查' };
    const subtabBarHtml = `
      <div class="seg-scroll">
        ${trip.checklists.map((c) => `
          <button type="button" class="seg-btn ${!isSouvenirsTab && state.checklistSubtab === c.id ? 'active' : ''}" data-cl-id="${esc(c.id)}">
            ${esc(clShortMap[c.id] || c.title.split('（')[0])}
          </button>
        `).join('')}
        <button type="button" class="seg-btn ${isSouvenirsTab ? 'active' : ''}" data-cl-id="souvenirs">
          🎁 景點伴手禮
        </button>
      </div>
    `;

    if (isSouvenirsTab) {
      const data = state.souvenirs;
      if (!data || !Array.isArray(data.regions)) {
        root.innerHTML = `${subtabBarHtml}<article class="card"><p class="card-subtitle">伴手禮清單載入中…</p></article>`;
        loadSouvenirs();
        root.querySelectorAll('[data-cl-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.checklistSubtab = btn.dataset.clId;
            renderChecklist(root);
          });
        });
        return;
      }

      const allBuiltIn = data.regions.flatMap((r) => r.items || []);
      const customList = state.customSouvenirs || [];
      const totalCount = allBuiltIn.length + customList.length;
      const boughtCount =
        allBuiltIn.filter((i) => state.checks[i.id]).length +
        customList.filter((i) => state.checks[i.id]).length;
      const customBoughtCount = customList.filter((i) => state.checks[i.id]).length;
      const hasOtherCustom = customList.some((i) => i.regionId === 'other');

      const isCustomOnly = state.souvenirFilter === 'custom';
      const isOtherOnly = state.souvenirFilter === 'other';
      const shownRegions = (isCustomOnly || isOtherOnly)
        ? []
        : (state.souvenirFilter === 'all'
          ? data.regions
          : data.regions.filter((r) => r.id === state.souvenirFilter));

      root.innerHTML = `
        ${subtabBarHtml}

        <section class="menu-cta-card" style="margin-bottom:10px;">
          <div>
            <h3>💝 手動新增想買的伴手禮</h3>
            <p>可記錄「地點、品項、給誰、Note」${customList.length ? ` · 目前自訂 ${customList.length} 項（已買 ${customBoughtCount}）` : ''}</p>
          </div>
          <button type="button" class="menu-cta-btn" id="openAddCustomSouvBtn">＋ 新增</button>
        </section>

        <details class="card" style="cursor:pointer;">
          <summary style="font-weight:700; font-size:14.5px; list-style:none; display:flex; justify-content:space-between; align-items:center;">
            <span>🛂 返台海關＆伴手禮打包避雷提醒</span>
            <span style="font-size:12px; color:var(--accent);">展開 ▾</span>
          </summary>
          <div style="margin-top:10px; display:flex; flex-direction:column; gap:8px;">
            ${(data.customsTips || []).map((t) => `
              <div style="padding:9px 11px; border-radius:11px; background:var(--surface-subtle); font-size:13px; line-height:1.5;">
                <strong style="color:var(--accent);">${esc(t.tag)}：</strong>${esc(t.text)}
              </div>
            `).join('')}
          </div>
        </details>

        <div class="seg-scroll" id="souvRegionTabs">
          <button type="button" class="seg-btn ${state.souvenirFilter === 'all' ? 'active' : ''}" data-souv-filter="all">
            全部 (${totalCount})
          </button>
          <button type="button" class="seg-btn ${isCustomOnly ? 'active' : ''}" data-souv-filter="custom">
            💝 自行新增 (${customList.length})
          </button>
          ${data.regions.map((r) => `
            <button type="button" class="seg-btn ${state.souvenirFilter === r.id ? 'active' : ''}" data-souv-filter="${esc(r.id)}">
              ${esc(r.name)}
            </button>
          `).join('')}
          ${hasOtherCustom ? `
            <button type="button" class="seg-btn ${isOtherOnly ? 'active' : ''}" data-souv-filter="other">
              其他地點
            </button>
          ` : ''}
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin:0 2px 10px; font-size:12.5px; color:var(--text-muted);">
          <span>勾選即可記錄「已買」，匯率 1 NZD ≈ NT$${esc(state.fx.rate)}</span>
          <div style="display:flex; align-items:center; gap:6px;">
            <span class="badge badge-ok">已買 ${boughtCount} / ${totalCount}</span>
            <button type="button" class="chip-btn" id="openExportSouvBtn" style="padding:4px 10px; font-size:12px;">📤 匯出清單</button>
          </div>
        </div>

        ${(state.souvenirFilter === 'all' || isCustomOnly || isOtherOnly) ? (() => {
          const listToShow = isOtherOnly ? customList.filter((i) => i.regionId === 'other') : customList;
          if (!listToShow.length && !isCustomOnly) return '';
          return `
            <div class="menu-section-head" style="margin-top:8px;">
              <span>💝 ${isOtherOnly ? '其他地點（自行新增）' : '自行新增的伴手禮清單'}</span>
              <span style="font-size:11.5px; opacity:0.75;">${listToShow.length} 項</span>
            </div>
            ${listToShow.length
              ? listToShow.map((item) => renderCustomSouvenirCardHtml(item)).join('')
              : `<article class="card"><p class="card-subtitle" style="margin:0;">還沒有手動新增的伴手禮，點上方「＋ 新增」就可以記下地點、品項、給誰和 Note 囉！</p></article>`}
          `;
        })() : ''}

        ${shownRegions.map((reg) => {
          const regCustoms = state.souvenirFilter === 'all' ? [] : customList.filter((i) => i.regionId === reg.id);
          return `
            <div class="menu-section-head" style="margin-top:10px;">
              <span>📍 ${esc(reg.name)}</span>
              <span style="font-size:11.5px; opacity:0.75;">${regCustoms.length + (reg.items || []).length} 項</span>
            </div>
            <p style="margin:0 2px 9px; font-size:12.5px; color:var(--text-secondary);">${esc(reg.vibe || '')}</p>
            ${regCustoms.map((item) => renderCustomSouvenirCardHtml(item)).join('')}
            ${(reg.items || []).map((item) => renderSouvenirCardHtml(item)).join('')}
          `;
        }).join('')}
      `;

      root.querySelectorAll('.seg-scroll').forEach((el) => enableHorizontalDragAndWheel(el));

      document.getElementById('openAddCustomSouvBtn')?.addEventListener('click', () => {
        openCustomSouvenirModal(null, null);
      });

      document.getElementById('openExportSouvBtn')?.addEventListener('click', () => {
        const defaultScope = state.souvenirFilter === 'custom' ? 'custom' : 'mine';
        openExportSouvenirsModal(defaultScope);
      });

      root.querySelectorAll('[data-cl-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.checklistSubtab = btn.dataset.clId;
          renderChecklist(root);
        });
      });

      root.querySelectorAll('[data-souv-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const scroller = btn.closest('.seg-scroll');
          if (scroller && scroller.dataset.wasDragged === '1') return;
          state.souvenirFilter = btn.dataset.souvFilter;
          renderChecklist(root);
        });
      });

      root.querySelectorAll('[data-souv-check]').forEach((cb) => {
        cb.addEventListener('change', () => {
          state.checks[cb.dataset.souvCheck] = cb.checked;
          saveJSON(STORAGE_KEYS.checks, state.checks);
          renderChecklist(root);
        });
      });

      root.querySelectorAll('[data-edit-csouv]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openCustomSouvenirModal(btn.dataset.editCsouv);
        });
      });

      root.querySelectorAll('[data-del-csouv]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.delCsouv;
          const target = state.customSouvenirs.find((i) => i.id === id);
          state.customSouvenirs = state.customSouvenirs.filter((i) => i.id !== id);
          delete state.checks[id];
          saveJSON(STORAGE_KEYS.customSouvenirs, state.customSouvenirs);
          saveJSON(STORAGE_KEYS.checks, state.checks);
          showToast(target ? `已刪除：${target.name}` : '已刪除自訂伴手禮');
          renderChecklist(root);
        });
      });
      return;
    }

    const rawList = trip.checklists.find((c) => c.id === state.checklistSubtab) || trip.checklists[0];
    const list = rawList && rawList.id === 'pretrip' ? buildMergedPretripChecklist(rawList) : rawList;
    const customs = state.customItems[list.id] || [];
    const allBuiltIn = list.groups.flatMap((g) => g.items);
    const totalCount = allBuiltIn.length + customs.length;
    const doneCount =
      allBuiltIn.filter((i) => state.checks[i.id]).length +
      customs.filter((i) => state.checks[i.id]).length;
    const remainCount = totalCount - doneCount;
    const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

    root.innerHTML = `
      ${subtabBarHtml}

      ${Array.isArray(list.luggageGuide) && list.luggageGuide.length ? `
        <details class="card" style="cursor:pointer;">
          <summary style="font-weight:700; font-size:14.5px; list-style:none; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div>
              <div>🧳 行李箱＋隨身行李黃金配置建議</div>
              <div style="font-size:12px; font-weight:500; color:var(--text-muted); margin-top:2px;">2×29 吋（裝 6–7 分滿）＋ 折疊備用袋 ＋ 2 後背包 ＋ 2 小斜背</div>
            </div>
            <span style="font-size:12px; color:var(--accent); flex-shrink:0;">展開 ▾</span>
          </summary>
          <div style="margin-top:10px; display:flex; flex-direction:column; gap:8px;">
            ${list.luggageGuide.map((g) => `
              <div style="padding:10px 12px; border-radius:11px; background:var(--surface-subtle); font-size:13px; line-height:1.55;">
                <div style="font-weight:700; color:var(--accent); margin-bottom:3px;">${esc(g.tag)}</div>
                <div style="color:var(--text-secondary);">${esc(g.text)}</div>
              </div>
            `).join('')}
          </div>
        </details>
      ` : ''}

      ${Array.isArray(list.clothingGuide) && list.clothingGuide.length ? `
        <details class="card" style="cursor:pointer;">
          <summary style="font-weight:700; font-size:14.5px; list-style:none; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div>
              <div>🧥 盛夏洋蔥式穿衣指南（每人 · 5–6 天份）</div>
              <div style="font-size:12px; font-weight:500; color:var(--text-muted); margin-top:2px;">衝鋒衣＋輕羽絨＋長袖 2–3＋短袖 4–5＋4 大全副武裝時段</div>
            </div>
            <span style="font-size:12px; color:var(--accent); flex-shrink:0;">展開 ▾</span>
          </summary>
          <div style="margin-top:10px; display:flex; flex-direction:column; gap:8px;">
            ${list.clothingGuide.map((g) => `
              <div style="padding:10px 12px; border-radius:11px; background:var(--surface-subtle); font-size:13px; line-height:1.55;">
                <div style="font-weight:700; color:var(--accent); margin-bottom:3px;">${esc(g.tag)}</div>
                <div style="color:var(--text-secondary);">${esc(g.text)}</div>
              </div>
            `).join('')}
          </div>
        </details>
      ` : ''}

      <article class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${esc(list.title)}</h2>
            ${list.subtitle ? `<p class="card-subtitle">${esc(list.subtitle)}</p>` : ''}
          </div>
          <span class="badge badge-accent">${doneCount} / ${totalCount} (${pct}%)</span>
        </div>
        <div class="progress-bar-wrap">
          <div class="progress-bar-fill" style="width:${pct}%"></div>
        </div>
        ${remainCount > 0 ? `
          <div class="action-chips" style="margin-top:8px; margin-bottom:2px;">
            <button type="button" class="chip-btn" id="copyUncheckedClBtn">📋 複製未完成項目（剩 ${remainCount} 項）</button>
          </div>
        ` : `
          <div class="alert-box alert-info" style="margin:8px 0 2px; border-left-color:var(--ok);">🎉 這份清單已經全部打勾完成！</div>
        `}

        ${list.groups.map((g) => `
          <div class="section-label">${esc(g.name)}</div>
          <div>
            ${g.items.map((item) => {
              const checked = !!state.checks[item.id];
              return `
                <label class="check-item ${checked ? 'done' : ''}">
                  <input type="checkbox" data-check-id="${esc(item.id)}" ${checked ? 'checked' : ''} />
                  <span class="check-text">${esc(item.text)}</span>
                </label>
              `;
            }).join('')}
          </div>
        `).join('')}

        ${customs.length ? `
          <div class="section-label">自訂新增項目</div>
          <div>
            ${customs.map((item) => {
              const checked = !!state.checks[item.id];
              return `
                <div class="check-item ${checked ? 'done' : ''}">
                  <input type="checkbox" data-check-id="${esc(item.id)}" ${checked ? 'checked' : ''} />
                  <span class="check-text">${esc(item.text)}</span>
                  <button type="button" class="chip-btn" data-del-custom="${esc(item.id)}" style="padding:2px 8px;">✕</button>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}

        <form id="addCheckForm" style="display:flex; gap:8px; margin-top:14px;">
          <input type="text" id="newCheckInput" class="input-field" style="min-height:40px; font-size:14px;" placeholder="自行新增清單項目…" />
          <button type="submit" class="btn btn-primary btn-sm" style="flex-shrink:0;">＋ 新增</button>
        </form>
      </article>
    `;

    root.querySelectorAll('.seg-scroll').forEach((el) => enableHorizontalDragAndWheel(el));

    document.getElementById('copyUncheckedClBtn')?.addEventListener('click', () => {
      const lines = [`${list.title} — 待完成項目（剩 ${remainCount} / ${totalCount}）`, '──────────'];
      list.groups.forEach((g) => {
        const pending = g.items.filter((i) => !state.checks[i.id]);
        if (!pending.length) return;
        lines.push(g.name);
        pending.forEach((i) => lines.push(`⬜ ${i.text}`));
        lines.push('');
      });
      const pendingCustom = customs.filter((i) => !state.checks[i.id]);
      if (pendingCustom.length) {
        lines.push('自訂新增項目');
        pendingCustom.forEach((i) => lines.push(`⬜ ${i.text}`));
      }
      copyText(lines.join('\n').trim(), '未完成清單');
    });

    root.querySelectorAll('[data-cl-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.checklistSubtab = btn.dataset.clId;
        renderChecklist(root);
      });
    });

    root.querySelectorAll('[data-check-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        state.checks[cb.dataset.checkId] = cb.checked;
        saveJSON(STORAGE_KEYS.checks, state.checks);
        renderChecklist(root);
      });
    });

    root.querySelectorAll('[data-del-custom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delCustom;
        state.customItems[list.id] = (state.customItems[list.id] || []).filter((i) => i.id !== id);
        delete state.checks[id];
        saveJSON(STORAGE_KEYS.customItems, state.customItems);
        saveJSON(STORAGE_KEYS.checks, state.checks);
        renderChecklist(root);
      });
    });

    document.getElementById('addCheckForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('newCheckInput');
      const text = input.value.trim();
      if (!text) return;
      if (!state.customItems[list.id]) state.customItems[list.id] = [];
      state.customItems[list.id].push({ id: `c_${Date.now()}`, text });
      saveJSON(STORAGE_KEYS.customItems, state.customItems);
      renderChecklist(root);
    });
  }

  /* ---------- TAB 5: TOOLS & SETTINGS ---------- */
  function evalCalcExpr(rawExpr) {
    const cleaned = String(rawExpr || '').replace(/\s+/g, '').replace(/[+\-*/.]+$/, '');
    if (!cleaned) return 0;
    const tokens = [];
    let i = 0;
    while (i < cleaned.length) {
      const ch = cleaned[i];
      const isUnaryMinus = ch === '-' && (tokens.length === 0 || typeof tokens[tokens.length - 1] === 'string');
      if ((ch >= '0' && ch <= '9') || ch === '.' || isUnaryMinus) {
        let numStr = isUnaryMinus ? '-' : '';
        if (isUnaryMinus) i++;
        while (i < cleaned.length && ((cleaned[i] >= '0' && cleaned[i] <= '9') || cleaned[i] === '.')) {
          numStr += cleaned[i++];
        }
        const n = Number(numStr);
        if (!Number.isFinite(n)) return null;
        tokens.push(n);
      } else if ('+-*/'.includes(ch)) {
        tokens.push(ch);
        i++;
      } else {
        return null;
      }
    }
    if (!tokens.length || typeof tokens[0] !== 'number') return null;

    // Pass 1: * and /
    const pass1 = [tokens[0]];
    for (let idx = 1; idx < tokens.length; idx += 2) {
      const op = tokens[idx];
      const rhs = tokens[idx + 1];
      if (typeof rhs !== 'number') break;
      if (op === '*') {
        pass1[pass1.length - 1] *= rhs;
      } else if (op === '/') {
        if (rhs === 0) return null;
        pass1[pass1.length - 1] /= rhs;
      } else {
        pass1.push(op, rhs);
      }
    }

    // Pass 2: + and -
    let result = pass1[0];
    for (let idx = 1; idx < pass1.length; idx += 2) {
      const op = pass1[idx];
      const rhs = pass1[idx + 1];
      if (typeof rhs !== 'number') break;
      result = op === '+' ? result + rhs : result - rhs;
    }

    if (!Number.isFinite(result)) return null;
    return Math.round(result * 1e6) / 1e6;
  }

  function formatCalcExprPretty(expr) {
    return String(expr || '0')
      .replace(/\*/g, ' × ')
      .replace(/\//g, ' ÷ ')
      .replace(/\+/g, ' + ')
      .replace(/([\d.])-/g, '$1 − ');
  }

  function formatCalcNumber(num) {
    if (!Number.isFinite(num)) return '0';
    const rounded = Math.round(num * 10000) / 10000;
    return String(rounded);
  }

  function calcFx() {
    const val = evalCalcExpr(state.fx.expr);
    if (val === null) {
      return { error: true, base: 0, finalNzd: 0, twd: 0, mult: 1 };
    }
    const rate = state.fx.rate > 0 ? state.fx.rate : 17.9;
    if (state.fx.direction === 'twd2nzd') {
      const twd = val;
      const finalNzd = twd / rate;
      return { error: false, base: val, finalNzd, twd, mult: 1 };
    }
    let mult = 1;
    if (state.fx.holiday15) mult *= 1.15;
    if (state.fx.card2) mult *= 1.02;
    const finalNzd = val * mult;
    const twd = finalNzd * rate;
    return { error: false, base: val, finalNzd, twd, mult };
  }

  function handleFxCalcKey(key) {
    const fx = state.fx;
    const ops = '+-*/';
    let expr = String(fx.expr || '0');

    if (key === 'C') {
      fx.expr = '0';
      fx.justEvaluated = false;
      return;
    }

    if (key === 'BS') {
      fx.justEvaluated = false;
      expr = expr.slice(0, -1);
      fx.expr = !expr || expr === '-' ? '0' : expr;
      return;
    }

    if (key === '=') {
      const evaluated = evalCalcExpr(expr);
      if (evaluated === null) {
        showToast('算式有誤（不可除以 0）');
        return;
      }
      fx.expr = formatCalcNumber(evaluated);
      fx.justEvaluated = true;
      return;
    }

    if (ops.includes(key)) {
      fx.justEvaluated = false;
      if (ops.includes(expr.slice(-1))) {
        fx.expr = expr.slice(0, -1) + key;
      } else if (expr.endsWith('.')) {
        fx.expr = expr.slice(0, -1) + key;
      } else if (expr.length < 32) {
        fx.expr = expr + key;
      }
      return;
    }

    if (key === '.') {
      if (fx.justEvaluated) {
        fx.expr = '0.';
        fx.justEvaluated = false;
        return;
      }
      const lastSegment = expr.split(/[+\-*/]/).pop() || '';
      if (lastSegment.includes('.')) return;
      if (lastSegment === '') {
        fx.expr = expr + '0.';
      } else if (expr.length < 32) {
        fx.expr = expr + '.';
      }
      return;
    }

    // Digits '0'..'9'
    if (fx.justEvaluated) {
      fx.expr = key;
      fx.justEvaluated = false;
      return;
    }
    if (expr === '0') {
      fx.expr = key;
      return;
    }
    const lastSeg = expr.split(/[+\-*/]/).pop() || '';
    if (lastSeg === '0') {
      fx.expr = expr.slice(0, -1) + key;
      return;
    }
    if (expr.length < 32) {
      fx.expr = expr + key;
    }
  }

  function renderTools(root) {
    const res = calcFx();
    const isNzd2Twd = state.fx.direction === 'nzd2twd';
    const hasOp = /[+\-*/]/.test(String(state.fx.expr || '').replace(/^-/, ''));
    const totalNzd = state.expenses.reduce((sum, e) => sum + (Number(e.nzd) || 0), 0);
    const totalTwd = totalNzd * state.fx.rate;

    root.innerHTML = `
      <!-- Theme & Navigation Settings -->
      <article class="card">
        <h3 class="card-title">🎨 外觀與導航偏好</h3>
        <p class="card-subtitle" style="margin-bottom:10px;">支援「紐西蘭湖泊淺色」、「暗空深色」或自動跟隨 iPhone 系統</p>
        <div class="theme-seg">
          <button type="button" class="theme-opt ${state.themeMode === 'auto' ? 'active' : ''}" data-set-theme="auto">自動跟隨</button>
          <button type="button" class="theme-opt ${state.themeMode === 'light' ? 'active' : ''}" data-set-theme="light">湖泊淺色</button>
          <button type="button" class="theme-opt ${state.themeMode === 'dark' ? 'active' : ''}" data-set-theme="dark">暗空深色</button>
        </div>
        <div style="margin-top:12px;">
          <div class="section-label" style="margin-top:0;">一鍵導航預設開啟</div>
          <div class="theme-seg" style="grid-template-columns: repeat(2, 1fr);">
            <button type="button" class="theme-opt ${state.mapApp === 'google' ? 'active' : ''}" data-set-map="google">Google Maps</button>
            <button type="button" class="theme-opt ${state.mapApp === 'apple' ? 'active' : ''}" data-set-map="apple">Apple 地圖</button>
          </div>
        </div>
      </article>

      <!-- Currency Calculator & Auto FX -->
      <article class="card">
        <div class="card-header" style="margin-bottom:8px;">
          <div>
            <h3 class="card-title">💱 紐幣 ↔ 台幣計算機</h3>
            <p class="card-subtitle">支援加減乘除即時換算、自動更新匯率（離線可用）</p>
          </div>
          <button type="button" class="chip-btn" id="refreshFxBtn" ${state.fx.loading ? 'disabled' : ''}>
            ${state.fx.loading ? '更新中…' : '🔄 更新匯率'}
          </button>
        </div>

        <div class="fx-rate-bar">
          <div class="fx-rate-inline">
            <span>1 NZD =</span>
            <input type="number" step="0.01" id="fxRateInput" class="fx-rate-input" value="${esc(state.fx.rate)}" aria-label="紐幣對台幣匯率" />
            <span>TWD</span>
          </div>
          <span class="badge badge-muted" id="fxSourceBadge">${esc(state.fx.meta?.manual ? '手動匯率' : '自動同步')}</span>
        </div>
        <div class="fx-rate-meta">
          <span id="fxMetaText">${esc(FxService.formatStatusText())}</span>
        </div>

        <div class="fx-calc-screen">
          <div class="fx-calc-top">
            <button type="button" class="fx-dir-btn" id="toggleFxDirBtn">
              ⇄ ${isNzd2Twd ? 'NZD → TWD' : 'TWD → NZD'}
            </button>
            <div class="fx-calc-expr" id="fxExprText">${esc(formatCalcExprPretty(state.fx.expr))}</div>
          </div>

          <div class="fx-calc-io">
            <div>
              <div class="fx-calc-primary" id="fxPrimaryVal">
                ${res.error ? '無法除以 0' : (isNzd2Twd ? `NZ$ ${res.base.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : `NT$ ${Math.round(res.twd).toLocaleString()}`)}
              </div>
              <div class="fx-calc-sub" id="fxSubVal">
                ${!res.error && isNzd2Twd && res.mult > 1 ? `含附加費 NZ$ ${res.finalNzd.toFixed(2)}` : (hasOp && !res.error ? '即時算式小計' : '點下方按鍵輸入金額或算式')}
              </div>
            </div>
            <div class="fx-calc-converted">
              <div class="fx-big" id="fxConvertedVal">
                ${res.error ? '—' : (isNzd2Twd ? `NT$ ${Math.round(res.twd).toLocaleString()}` : `NZ$ ${res.finalNzd.toFixed(2)}`)}
              </div>
              <div class="fx-calc-split" id="fxSplitVal">
                ${!res.error && Math.abs(res.twd) > 0 ? `2人均分 ≈ NT$ ${Math.round(res.twd / 2).toLocaleString()} / 人` : ''}
              </div>
            </div>
          </div>
        </div>

        <div class="toggle-pills" style="margin-top:0;">
          ${isNzd2Twd ? `
            <button type="button" class="seg-btn ${state.fx.holiday15 ? 'active' : ''}" id="toggleHoliday15">+15% 假日費</button>
            <button type="button" class="seg-btn ${state.fx.card2 ? 'active' : ''}" id="toggleCard2">+2% 刷卡</button>
          ` : ''}
          <button type="button" class="seg-btn" id="fxToExpenseBtn">➕ 帶入下方記帳</button>
        </div>

        <div class="fx-keypad" id="fxKeypad" role="group" aria-label="匯率計算機按鍵">
          <button type="button" class="fx-key fx-key-fn" data-calc="C">C</button>
          <button type="button" class="fx-key fx-key-fn" data-calc="BS" aria-label="退格">⌫</button>
          <button type="button" class="fx-key fx-key-op" data-calc="/">÷</button>
          <button type="button" class="fx-key fx-key-op" data-calc="*">×</button>

          <button type="button" class="fx-key" data-calc="7">7</button>
          <button type="button" class="fx-key" data-calc="8">8</button>
          <button type="button" class="fx-key" data-calc="9">9</button>
          <button type="button" class="fx-key fx-key-op" data-calc="-">−</button>

          <button type="button" class="fx-key" data-calc="4">4</button>
          <button type="button" class="fx-key" data-calc="5">5</button>
          <button type="button" class="fx-key" data-calc="6">6</button>
          <button type="button" class="fx-key fx-key-op" data-calc="+">+</button>

          <button type="button" class="fx-key" data-calc="1">1</button>
          <button type="button" class="fx-key" data-calc="2">2</button>
          <button type="button" class="fx-key" data-calc="3">3</button>
          <button type="button" class="fx-key fx-key-eq" data-calc="=">=</button>

          <button type="button" class="fx-key fx-key-zero" data-calc="0">0</button>
          <button type="button" class="fx-key" data-calc=".">.</button>
        </div>
      </article>

      <!-- Simple Expense Tracker -->
      <article class="card">
        <div class="card-header" style="margin-bottom:8px;">
          <div>
            <h3 class="card-title">🧾 旅途簡易記帳（本機離線）</h3>
            <p class="card-subtitle">累計 NZ$ ${totalNzd.toFixed(1)} ≈ NT$ ${Math.round(totalTwd).toLocaleString()}（每人約 NT$ ${Math.round(totalTwd / 2).toLocaleString()}）</p>
          </div>
        </div>
        ${state.expenses.length ? `
          <div class="action-chips" style="margin-top:0; margin-bottom:10px;">
            <button type="button" class="chip-btn" id="copyExpTextBtn">📋 複製明細（貼 LINE）</button>
            <button type="button" class="chip-btn" id="exportCsvBtn">📊 匯出 CSV</button>
            ${typeof navigator.share === 'function' ? `<button type="button" class="chip-btn" id="shareExpTextBtn">📤 分享</button>` : ''}
          </div>
        ` : ''}
        <form id="expenseForm" style="display:grid; grid-template-columns: 1fr 1.2fr auto; gap:8px; margin-bottom:10px;">
          <input type="number" step="any" id="expNzd" class="input-field" style="min-height:40px; font-size:14px;" placeholder="NZD 金額" required />
          <input type="text" id="expDesc" class="input-field" style="min-height:40px; font-size:14px;" placeholder="項目（如加油/烤雞）" required />
          <button type="submit" class="btn btn-primary btn-sm">記一筆</button>
        </form>
        ${state.expenses.length ? state.expenses.slice().reverse().map((ex) => `
          <div class="expense-row">
            <div>
              <strong>${esc(ex.desc)}</strong>
              <div style="font-size:11.5px; color:var(--text-muted);">${esc(ex.date)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <div style="text-align:right;">
                <div style="font-weight:700;">NZ$ ${Number(ex.nzd).toFixed(2)}</div>
                <div style="font-size:11.5px; color:var(--text-muted);">≈ NT$ ${Math.round(ex.nzd * state.fx.rate).toLocaleString()}</div>
              </div>
              <button type="button" class="chip-btn" data-del-exp="${esc(ex.id)}" style="padding:2px 7px;">✕</button>
            </div>
          </div>
        `).join('') : '<p style="font-size:13px; color:var(--text-muted); margin:6px 0 0;">尚無記帳紀錄，旅途中買油、超市、停車費可隨手記在這裡。</p>'}
      </article>

      <!-- Quick Vehicle & Travel Memos -->
      <article class="card">
        <h3 class="card-title">📝 車輛與重要備忘（本機儲存）</h3>
        <div style="display:flex; flex-direction:column; gap:10px; margin-top:10px;">
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">租車車牌號碼</label>
            <input type="text" class="input-field" style="min-height:40px; font-size:14px;" data-memo="plate" value="${esc(state.quickMemo.plate)}" placeholder="取車後記在這裡（繳停車費常用）" />
          </div>
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">油種備忘</label>
            <input type="text" class="input-field" style="min-height:40px; font-size:14px;" data-memo="fuelType" value="${esc(state.quickMemo.fuelType)}" />
          </div>
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">旅平險保單編號 / 急難電話</label>
            <input type="text" class="input-field" style="min-height:40px; font-size:14px;" data-memo="insurance" value="${esc(state.quickMemo.insurance)}" placeholder="保單號與 24h 海外急難專線" />
          </div>
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">其他備忘</label>
            <textarea class="note-textarea" data-memo="other" placeholder="任何想隨時查的備註…">${esc(state.quickMemo.other)}</textarea>
          </div>
        </div>
      </article>

      <!-- Gemini AI Settings (Menu Translator & Architecture/City History Guide) -->
      <article class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">✨ AI 拍照助手設定（Gemini）</h3>
            <p class="card-subtitle">支援「拍菜單翻譯」與「拍建築／城市聽歷史」，Key 只存本機</p>
          </div>
          <div style="display:flex; gap:6px; flex-shrink:0;">
            <button type="button" class="btn btn-primary btn-sm" id="openMenuTransToolsBtn">📸 菜單</button>
            <button type="button" class="btn btn-secondary btn-sm" id="openHistoryToolsBtn">🏛️ 歷史</button>
          </div>
        </div>
        <div class="alert-box alert-info" style="margin-bottom:10px; font-size:12.5px;">
          💡 請到 <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="font-weight:700; text-decoration:underline;">Google AI Studio</a> 選<strong>「未綁定計費（Free tier）」的免費專案</strong>建立 Key，即可 0 元使用 <code>gemini-helium</code>（若不填 Key 也能使用免 Key 模式跳轉 Gemini App）。
        </div>
        <div style="display:flex; flex-direction:column; gap:10px;">
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">Gemini API Key（本機儲存）</label>
            <input type="password" id="geminiKeyInput" class="input-field" style="min-height:40px; font-size:14px;" value="${esc(state.geminiKey)}" placeholder="貼上 AIza... 開頭的免費 API Key" autocomplete="off" />
          </div>
          <div>
            <label class="section-label" style="display:block; margin:0 0 4px;">主用模型（塞車時會自動切換備援模型）</label>
            <select id="geminiModelSelect" class="select-field">
              <option value="gemini-helium" ${state.geminiModel === 'gemini-helium' ? 'selected' : ''}>gemini-helium（🆕 最新推薦首選 · 更快更省 Token）</option>
              <option value="gemini-4-hydrogen" ${state.geminiModel === 'gemini-4-hydrogen' ? 'selected' : ''}>gemini-4-hydrogen（前代主力 · 塞車自動備援）</option>
              <option value="gemini-3.8-flash" ${state.geminiModel === 'gemini-3.8-flash' ? 'selected' : ''}>gemini-3.8-flash（高速穩定主力）</option>
              <option value="gemini-3.5-flash-lite" ${state.geminiModel === 'gemini-3.5-flash-lite' ? 'selected' : ''}>gemini-3.5-flash-lite（極速輕量 · 最不易塞車）</option>
              <option value="gemini-3.6-flash" ${state.geminiModel === 'gemini-3.6-flash' ? 'selected' : ''}>gemini-3.6-flash（穩定備援）</option>
            </select>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <button type="button" class="btn btn-primary btn-sm" id="saveGeminiKeyBtn">💾 儲存本機設定</button>
            <button type="button" class="btn btn-secondary btn-sm" id="testGeminiKeyBtn">🧪 測試連線</button>
            ${state.geminiKey ? `<button type="button" class="btn btn-danger btn-sm" id="clearGeminiKeyBtn">清除 Key</button>` : ''}
          </div>
          <div id="geminiTestMsg" style="font-size:12.5px;"></div>
        </div>
      </article>

      <!-- Security, Persistent Storage & Backup Management -->
      <article class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">🔐 隱私安全、備份與版本管理</h3>
            <p class="card-subtitle">目前版本：${APP_VERSION} · 所有行程以 AES-256-GCM 加密</p>
          </div>
          ${state.storagePersisted === true ? `<span class="badge badge-ok">🛡️ 永久儲存保護中</span>` : ''}
        </div>
        <p class="card-subtitle" style="margin-bottom:10px;">
          ${state.storagePersisted === true
            ? '已向系統申請「永久儲存保護」，主畫面 PWA 豁免 Safari 7 天清除規則。'
            : '主畫面 PWA 豁免 Safari 7 天清除規則；也可隨時匯出本機備份檔存到 iPhone 檔案／iCloud。'}
        </p>
        <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <button type="button" class="btn btn-secondary btn-sm" id="exportLocalBackupBtn">💾 匯出本機備份</button>
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            📥 還原備份檔
            <input type="file" id="importLocalBackupInput" accept=".json,application/json" class="hidden" />
          </label>
        </div>
        <p style="margin:0 0 12px; font-size:11.5px; color:var(--text-muted); line-height:1.45;">
          備份檔包含：筆記、密碼盒備忘、清單與伴手禮勾選、記帳、點餐單與 AI 歷史紀錄（<strong>不含密碼與 API Key</strong>，可安心存於 iCloud 或分享給旅伴同步進度）。
        </p>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" id="forceUpdateAppBtn">🔄 檢查並更新 App</button>
          <button type="button" class="btn btn-primary btn-sm" id="openChangePwdBtn">🔑 更改密碼</button>
          <button type="button" class="btn btn-danger btn-sm" id="lockNowBtn">🔒 立即上鎖</button>
        </div>
      </article>
    `;

    // Bind tool events
    root.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTheme(btn.dataset.setTheme);
        renderTools(root);
      });
    });

    root.querySelectorAll('[data-set-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mapApp = btn.dataset.setMap;
        localStorage.setItem(STORAGE_KEYS.mapApp, state.mapApp);
        renderTools(root);
        showToast(`導航已切換為 ${state.mapApp === 'apple' ? 'Apple 地圖' : 'Google Maps'}`);
      });
    });

    const updateFxCalcDisplay = () => {
      const r = calcFx();
      const n2t = state.fx.direction === 'nzd2twd';
      const exprHasOp = /[+\-*/]/.test(String(state.fx.expr || '').replace(/^-/, ''));
      const exprEl = document.getElementById('fxExprText');
      const primEl = document.getElementById('fxPrimaryVal');
      const subEl = document.getElementById('fxSubVal');
      const convEl = document.getElementById('fxConvertedVal');
      const splitEl = document.getElementById('fxSplitVal');
      if (exprEl) exprEl.textContent = formatCalcExprPretty(state.fx.expr);
      if (primEl) {
        primEl.textContent = r.error
          ? '無法除以 0'
          : (n2t
            ? `NZ$ ${r.base.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
            : `NT$ ${Math.round(r.twd).toLocaleString()}`);
      }
      if (subEl) {
        subEl.textContent = !r.error && n2t && r.mult > 1
          ? `含附加費 NZ$ ${r.finalNzd.toFixed(2)}`
          : (exprHasOp && !r.error ? '即時算式小計' : '點下方按鍵輸入金額或算式');
      }
      if (convEl) {
        convEl.textContent = r.error
          ? '—'
          : (n2t ? `NT$ ${Math.round(r.twd).toLocaleString()}` : `NZ$ ${r.finalNzd.toFixed(2)}`);
      }
      if (splitEl) {
        splitEl.textContent = !r.error && Math.abs(r.twd) > 0
          ? `2人均分 ≈ NT$ ${Math.round(r.twd / 2).toLocaleString()} / 人`
          : '';
      }
    };

    document.getElementById('refreshFxBtn')?.addEventListener('click', () => {
      FxService.fetchLatest(true);
    });

    document.getElementById('fxRateInput')?.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (val > 0) {
        state.fx.rate = val;
        state.fx.meta = { ...(state.fx.meta || {}), manual: true };
        localStorage.setItem(STORAGE_KEYS.fxRate, String(val));
        saveJSON(STORAGE_KEYS.fxMeta, state.fx.meta);
        const badge = document.getElementById('fxSourceBadge');
        const metaEl = document.getElementById('fxMetaText');
        if (badge) badge.textContent = '手動匯率';
        if (metaEl) metaEl.textContent = FxService.formatStatusText();
        updateFxCalcDisplay();
      }
    });

    document.getElementById('toggleFxDirBtn')?.addEventListener('click', () => {
      state.fx.direction = state.fx.direction === 'nzd2twd' ? 'twd2nzd' : 'nzd2twd';
      state.fx.justEvaluated = true;
      renderTools(root);
    });

    document.getElementById('toggleHoliday15')?.addEventListener('click', () => {
      state.fx.holiday15 = !state.fx.holiday15;
      renderTools(root);
    });

    document.getElementById('toggleCard2')?.addEventListener('click', () => {
      state.fx.card2 = !state.fx.card2;
      renderTools(root);
    });

    document.getElementById('fxToExpenseBtn')?.addEventListener('click', () => {
      const r = calcFx();
      if (r.error || r.finalNzd <= 0) {
        showToast('請先計算出大於 0 的金額');
        return;
      }
      const nzdInput = document.getElementById('expNzd');
      const descInput = document.getElementById('expDesc');
      if (nzdInput) nzdInput.value = r.finalNzd.toFixed(2);
      showToast(`已帶入 NZ$ ${r.finalNzd.toFixed(2)} 至下方記帳`);
      descInput?.focus();
    });

    root.querySelectorAll('[data-calc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        handleFxCalcKey(btn.dataset.calc);
        updateFxCalcDisplay();
      });
    });

    document.getElementById('expenseForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const nzd = parseFloat(document.getElementById('expNzd').value);
      const desc = document.getElementById('expDesc').value.trim();
      if (!nzd || !desc) return;
      state.expenses.push({
        id: `e_${Date.now()}`,
        nzd,
        desc,
        date: new Date().toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      });
      saveJSON(STORAGE_KEYS.expenses, state.expenses);
      renderTools(root);
    });

    root.querySelectorAll('[data-del-exp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.expenses = state.expenses.filter((e) => e.id !== btn.dataset.delExp);
        saveJSON(STORAGE_KEYS.expenses, state.expenses);
        renderTools(root);
      });
    });

    document.getElementById('exportCsvBtn')?.addEventListener('click', () => {
      const stamp = getTodayISO().replace(/-/g, '');
      downloadFile(`nz2026-expenses-${stamp}.csv`, buildExpensesCsv(), 'text/csv;charset=utf-8');
      showToast('✅ 已匯出記帳明細 CSV（含總計與均分）');
    });

    document.getElementById('copyExpTextBtn')?.addEventListener('click', () => {
      copyText(buildExpensesExportText(), '記帳明細');
    });

    document.getElementById('shareExpTextBtn')?.addEventListener('click', () => {
      shareTextNative('旅途記帳明細', buildExpensesExportText(), '記帳明細');
    });

    root.querySelectorAll('[data-memo]').forEach((el) => {
      el.addEventListener('input', () => {
        state.quickMemo[el.dataset.memo] = el.value;
        saveJSON(STORAGE_KEYS.quickMemo, state.quickMemo);
      });
    });

    document.getElementById('openMenuTransToolsBtn')?.addEventListener('click', openMenuTranslatorModal);
    document.getElementById('openHistoryToolsBtn')?.addEventListener('click', () => {
      const curDay = state.trip?.days?.[state.activeDayIndex];
      const cleanCity = curDay ? String(curDay.city || '').replace(/（.*?）/g, '').trim() : '';
      openHistoryGuideModal(cleanCity);
    });
    document.getElementById('saveGeminiKeyBtn')?.addEventListener('click', () => {
      const key = (document.getElementById('geminiKeyInput')?.value || '').trim();
      const model = document.getElementById('geminiModelSelect')?.value || 'gemini-helium';
      state.geminiKey = key;
      state.geminiModel = model;
      localStorage.setItem(STORAGE_KEYS.geminiKey, key);
      localStorage.setItem(STORAGE_KEYS.geminiModel, model);
      showToast(key ? `已儲存在本機（模型：${model}）` : '已更新模型設定');
      renderTools(root);
    });
    document.getElementById('clearGeminiKeyBtn')?.addEventListener('click', () => {
      state.geminiKey = '';
      localStorage.removeItem(STORAGE_KEYS.geminiKey);
      showToast('已清除本機 Gemini API Key');
      renderTools(root);
    });
    document.getElementById('testGeminiKeyBtn')?.addEventListener('click', async () => {
      const key = (document.getElementById('geminiKeyInput')?.value || state.geminiKey || '').trim();
      const model = document.getElementById('geminiModelSelect')?.value || state.geminiModel;
      const msgEl = document.getElementById('geminiTestMsg');
      if (!key) {
        if (msgEl) { msgEl.style.color = 'var(--danger)'; msgEl.textContent = '請先貼上 Gemini API Key 再測試。'; }
        return;
      }
      if (msgEl) { msgEl.style.color = 'var(--text-muted)'; msgEl.textContent = `連線測試 ${model} 中…`; }
      try {
        await callGeminiMenuApi(key, model, '請用繁體中文簡短回覆「連線成功」四個字。', []);
        state.geminiKey = key;
        state.geminiModel = model;
        localStorage.setItem(STORAGE_KEYS.geminiKey, key);
        localStorage.setItem(STORAGE_KEYS.geminiModel, model);
        if (msgEl) { msgEl.style.color = 'var(--ok)'; msgEl.textContent = `✅ ${model} 連線成功！已自動儲存於本機。`; }
      } catch (err) {
        if (msgEl) { msgEl.style.color = 'var(--danger)'; msgEl.textContent = `❌ ${err.message}`; }
      }
    });

    document.getElementById('forceUpdateAppBtn')?.addEventListener('click', async () => {
      if (!navigator.onLine) {
        showToast('目前離線，請連網後再檢查更新');
        return;
      }
      showToast('正在檢查並下載最新版本…');
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
      } catch {
        // Proceed to reload regardless
      }
      location.reload();
    });

    document.getElementById('exportLocalBackupBtn')?.addEventListener('click', () => {
      const backup = {
        backupType: 'nz2026_local_backup',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: {
          themeMode: state.themeMode,
          mapApp: state.mapApp,
          checks: state.checks,
          customItems: state.customItems,
          dayNotes: state.dayNotes,
          lockboxNotes: state.lockboxNotes,
          stayOverrides: state.stayOverrides,
          airportTransfer: state.airportTransfer,
          quickMemo: state.quickMemo,
          fxRate: state.fx.rate,
          fxMeta: state.fx.meta,
          expenses: state.expenses,
          orderCarts: state.orderCarts,
          customSouvenirs: state.customSouvenirs,
          menuHistory: state.menu.history,
          historyLog: state.historyGuide.history
        }
      };
      const stamp = getTodayISO().replace(/-/g, '');
      downloadFile(`nz2026-backup-${stamp}.json`, JSON.stringify(backup, null, 2), 'application/json');
      showToast('✅ 已匯出本機備份檔（不含密碼與 API Key）');
    });

    document.getElementById('importLocalBackupInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || parsed.backupType !== 'nz2026_local_backup' || !parsed.data) {
          throw new Error('這不是本 App 的備份檔案格式');
        }
        const d = parsed.data;
        if (d.themeMode) applyTheme(d.themeMode);
        if (d.mapApp === 'google' || d.mapApp === 'apple') {
          state.mapApp = d.mapApp;
          localStorage.setItem(STORAGE_KEYS.mapApp, d.mapApp);
        }
        if (d.checks && typeof d.checks === 'object') {
          state.checks = d.checks;
          saveJSON(STORAGE_KEYS.checks, state.checks);
        }
        if (d.customItems && typeof d.customItems === 'object') {
          state.customItems = d.customItems;
          saveJSON(STORAGE_KEYS.customItems, state.customItems);
        }
        if (d.dayNotes && typeof d.dayNotes === 'object') {
          state.dayNotes = d.dayNotes;
          saveJSON(STORAGE_KEYS.dayNotes, state.dayNotes);
        }
        if (d.lockboxNotes && typeof d.lockboxNotes === 'object') {
          state.lockboxNotes = d.lockboxNotes;
          saveJSON(STORAGE_KEYS.lockboxNotes, state.lockboxNotes);
        }
        if (d.stayOverrides && typeof d.stayOverrides === 'object') {
          state.stayOverrides = d.stayOverrides;
          saveJSON(STORAGE_KEYS.stayOverrides, state.stayOverrides);
        }
        if (d.airportTransfer && typeof d.airportTransfer === 'object') {
          state.airportTransfer = d.airportTransfer;
          saveJSON(STORAGE_KEYS.airportTransfer, state.airportTransfer);
        }
        if (d.quickMemo && typeof d.quickMemo === 'object') {
          state.quickMemo = { ...state.quickMemo, ...d.quickMemo };
          saveJSON(STORAGE_KEYS.quickMemo, state.quickMemo);
        }
        if (typeof d.fxRate === 'number' && d.fxRate > 0) {
          state.fx.rate = d.fxRate;
          localStorage.setItem(STORAGE_KEYS.fxRate, String(d.fxRate));
        }
        if (d.fxMeta && typeof d.fxMeta === 'object') {
          state.fx.meta = d.fxMeta;
          saveJSON(STORAGE_KEYS.fxMeta, state.fx.meta);
        }
        if (Array.isArray(d.expenses)) {
          state.expenses = d.expenses;
          saveJSON(STORAGE_KEYS.expenses, state.expenses);
        }
        if (d.orderCarts && typeof d.orderCarts === 'object') {
          state.orderCarts = d.orderCarts;
          saveJSON(STORAGE_KEYS.orderCarts, state.orderCarts);
        }
        if (Array.isArray(d.customSouvenirs)) {
          state.customSouvenirs = d.customSouvenirs;
          saveJSON(STORAGE_KEYS.customSouvenirs, state.customSouvenirs);
        }
        if (Array.isArray(d.menuHistory)) {
          state.menu.history = d.menuHistory.slice(0, 10);
          saveJSON(STORAGE_KEYS.menuHistory, state.menu.history);
        }
        if (Array.isArray(d.historyLog)) {
          state.historyGuide.history = d.historyLog.slice(0, 10);
          saveJSON(STORAGE_KEYS.historyLog, state.historyGuide.history);
        }
        showToast('✅ 本機備份已還原完成！');
        renderTools(root);
      } catch (err) {
        showToast(`還原失敗：${err.message || '檔案格式錯誤'}`);
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('openChangePwdBtn')?.addEventListener('click', openPasswordEncryptModal);
    document.getElementById('lockNowBtn')?.addEventListener('click', () => {
      if (window.__PREVIEW_TRIP_DATA__) {
        showToast('預覽模式不需上鎖，正式網站版可一鍵上鎖');
        return;
      }
      lockApp();
    });
  }

  /* ---------- AI Menu Translator (Gemini 4 Hydrogen + Zero-Key Gemini App Mode) ---------- */
  function compressImageToJpeg(file, maxEdge = 1400, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('讀取照片失敗'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('照片格式無法解析'));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxEdge || height > maxEdge) {
            if (width >= height) {
              height = Math.round((height * maxEdge) / width);
              width = maxEdge;
            } else {
              width = Math.round((width * maxEdge) / height);
              height = maxEdge;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const base64 = dataUrl.split(',')[1];
          resolve({ name: file.name || 'menu.jpg', dataUrl, base64, mimeType: 'image/jpeg' });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function buildMenuPrompt(mode, extraNote, rate, includeHoliday15) {
    const fxLine = includeHoliday15
      ? `匯率以 1 NZD ≈ NT$${rate} 計算，並請「加上 15% 紐西蘭國定假日附加費」估算實付台幣（標註含假日費）。`
      : `匯率以 1 NZD ≈ NT$${rate} 計算，每道菜旁請括號標出約略台幣價格（例：NZ$38 ≈ NT$680）。`;

    const nzContext =
      `你是一位熟悉紐西蘭南島餐酒館的繁體中文美食嚮導。` +
      `請留意紐澳用語（例如 Entrée 是前菜不是主菜、Mains 是主餐、Kumara 是紐西蘭地瓜、Venison 是鹿肉、Paua 是鮑魚、Whitebait 是銀魚、GF 無麩質、DF 無乳製品、V 蛋奶素、VG 純素）。${fxLine}`;

    let task = '';
    if (mode === 'recommend') {
      task =
        `請讀這張紐西蘭餐廳菜單照片：\n` +
        `1. 先依分類快速列出重點菜色：**英文原名｜繁中翻譯｜價格（含台幣換算）**，並用一句白話解釋關鍵食材與烹調方式。\n` +
        `2. 針對「2 位成人」規劃 1～2 套最推薦、份量剛剛好且不易踩雷的點餐組合（前菜＋主餐＋配菜），說明推薦理由。`;
    } else if (mode === 'wine') {
      task =
        `請讀這張紐西蘭酒單／飲品單照片：\n` +
        `1. 依類型（紅酒 Pinot Noir / 白酒 Sauvignon Blanc / 氣泡酒 / 精釀啤酒 / 調酒）整理：**原酒名與產區｜繁中風味白話解說（酸度、果香、單寧、甜度）｜單杯或整瓶價格（含台幣換算）**。\n` +
        `2. 推薦 2～3 款最適合搭配牛排／羊排／海鮮的必試紐西蘭在地酒款。`;
    } else {
      task =
        `請將這張紐西蘭餐廳菜單照片逐項翻譯成台灣習慣的繁體中文：\n` +
        `- 按菜單原分類整理，格式：**英文原名** — 繁體中文翻譯（NZD 原價 ≈ 約 NT$ 台幣）\n` +
        `- 每道菜下方用簡短一句白話解釋主要食材、醬汁、生熟度或特色（有 GF/DF/V 標記或辣度／生食請註明）。\n` +
        `- 最後用 2～3 句總結這份菜單的招牌必點菜色。`;
    }

    const noteLine = extraNote && extraNote.trim()
      ? `\n\n旅客額外需求／忌口：${extraNote.trim()}`
      : '';

    return `${nzContext}\n\n${task}${noteLine}`;
  }

  const MENU_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
      summaryTitle: { type: 'STRING' },
      summary: { type: 'STRING' },
      combos: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            totalPrice: { type: 'STRING' },
            reason: { type: 'STRING' },
            picks: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  role: { type: 'STRING' },
                  zhName: { type: 'STRING' },
                  enName: { type: 'STRING' },
                  price: { type: 'STRING' }
                },
                required: ['role', 'zhName']
              }
            }
          },
          required: ['name', 'picks', 'reason']
        }
      },
      sections: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            items: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  zhName: { type: 'STRING' },
                  enName: { type: 'STRING' },
                  priceNzd: { type: 'STRING' },
                  priceTwd: { type: 'STRING' },
                  tags: { type: 'ARRAY', items: { type: 'STRING' } },
                  desc: { type: 'STRING' }
                },
                required: ['zhName', 'desc']
              }
            }
          },
          required: ['title', 'items']
        }
      }
    },
    required: ['sections']
  };

  function buildMenuJsonPrompt(mode, extraNote, rate, includeHoliday15) {
    const fxLine = includeHoliday15
      ? `匯率以 1 NZD ≈ NT$${rate} 計算，並「加上 15% 紐西蘭國定假日附加費」估算實付台幣（priceTwd 標註如「約 NT$780 含假日費」）。`
      : `匯率以 1 NZD ≈ NT$${rate} 計算（priceTwd 標註如「約 NT$680」）。`;

    const modeInstruction =
      mode === 'recommend'
        ? `任務（2人點餐推薦模式）：
1. 請務必填寫 combos 陣列，規劃 2 套最適合「2 位成人」共享、份量剛剛好且不踩雷的推薦套餐組合（每套列出 picks：前菜 / 主餐 / 配菜 / 甜點，附單品價格、totalPrice 總價含台幣換算、以及簡短 reason 推薦理由）。
2. summaryTitle 寫「👫 2人點餐小建議」，summary 只寫 1～2 句精簡提醒（不要把套餐清單塞在 summary 裡）。
3. sections 陣列仍完整分類列出菜單各品項（zhName 簡潔繁中菜名、enName 英文原名、價格、tags、desc 白話食材說明）。`
        : mode === 'wine'
          ? `任務（酒單解說模式）：
1. 請在 combos 陣列規劃 1～2 組推薦酒款搭配（例如「配牛排／羊排推薦」與「配海鮮／清爽推薦」，picks 列出推薦酒名與單杯/瓶價）。
2. summaryTitle 寫「🍷 選酒速覽」，summary 寫 1～2 句這張酒單特色。
3. sections 陣列依酒類整理各酒款，desc 用白話說明酸度、果香、單寧、甜度與口感。`
          : `任務（菜單翻譯模式）：
1. 請在 sections 陣列將菜單所有品項逐一分類翻譯成台灣習慣的繁體中文（zhName 只放精簡菜名，食材與烹調白話說明放 desc，不可混在一起）。
2. summaryTitle 寫「⭐ 招牌必點速覽」，summary 用 2 句精簡總結招牌菜；combos 可留空陣列 []。`;

    const noteLine = extraNote && extraNote.trim()
      ? `\n旅客額外需求／忌口：${extraNote.trim()}`
      : '';

    return `你是熟悉紐西蘭南島餐酒館的繁體中文美食嚮導。請留意紐澳用語（Entrée 是前菜不是主菜、Mains 是主餐、Kumara 紐西蘭地瓜、Venison 鹿肉、Paua 鮑魚、Whitebait 銀魚、GF 無麩質、DF 無乳製品、V 蛋奶素、VG 純素）。${fxLine}

${modeInstruction}${noteLine}

請嚴格依照指定的 JSON Schema 輸出繁體中文結果。`;
  }

  const GEMINI_FALLBACK_CHAIN = [
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash'
  ];

  async function callSingleGeminiModel(apiKey, model, promptText, photos, expectJson = false, customSchema = null) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const parts = [{ text: promptText }];
    (photos || []).forEach((p) => {
      parts.push({ inlineData: { mimeType: p.mimeType || 'image/jpeg', data: p.base64 } });
    });

    const body = {
      contents: [{ role: 'user', parts }]
    };

    const genCfg = {};
    // Gemini Helium & Gemini 4 models default to HIGH thinking; use LOW for fast, cost-efficient replies
    if (model === 'gemini-helium' || model.startsWith('gemini-4')) {
      genCfg.thinkingConfig = { thinkingLevel: 'LOW' };
    }
    if (expectJson) {
      genCfg.responseMimeType = 'application/json';
      genCfg.responseSchema = customSchema || MENU_RESPONSE_SCHEMA;
    }
    if (Object.keys(genCfg).length) {
      body.generationConfig = genCfg;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(body)
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const apiMsg = json?.error?.message || `HTTP ${res.status}`;
      const err = new Error(apiMsg);
      err.status = res.status;
      err.apiMsg = apiMsg;
      throw err;
    }

    const candidate = json?.candidates?.[0];
    const text = (candidate?.content?.parts || [])
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('\n')
      .trim();

    if (!text) {
      const err = new Error('模型未回傳文字結果，請重拍更清晰的照片試試。');
      err.status = 200;
      err.retryable = true;
      throw err;
    }
    return text;
  }

  function isGeminiFallbackableError(err) {
    const status = err?.status || 0;
    const msg = String(err?.apiMsg || err?.message || '').toLowerCase();
    if ([404, 429, 500, 502, 503, 504].includes(status)) return true;
    if (/high demand|overloaded|unavailable|capacity|quota|try again|resource_exhausted/.test(msg)) return true;
    return !!err?.retryable;
  }

  async function callGeminiMenuApi(apiKey, model, promptText, photos, expectJson = false, customSchema = null) {
    const primary = model || 'gemini-4-hydrogen';
    const candidates = [primary, ...GEMINI_FALLBACK_CHAIN.filter((m) => m !== primary)];
    let lastErr = null;

    for (const candidateModel of candidates) {
      try {
        const text = await callSingleGeminiModel(apiKey, candidateModel, promptText, photos, expectJson, customSchema);
        if (candidateModel !== primary) {
          showToast(`⚡ ${primary} 目前塞車，已自動改用 ${candidateModel} 完成！`);
        }
        return text;
      } catch (err) {
        lastErr = err;
        const status = err?.status || 0;
        const msgLower = String(err?.apiMsg || err?.message || '').toLowerCase();
        if (status === 400 && msgLower.includes('api key')) {
          throw new Error('API Key 格式無效，請重新檢查貼上的內容。');
        }
        if (status === 403) {
          throw new Error(`權限被拒絕（403）：請確認此 Key 允許呼叫 Generative Language API 與本網址。(${err.apiMsg || err.message})`);
        }
        if (!isGeminiFallbackableError(err)) {
          throw new Error(`Gemini 呼叫失敗：${err.apiMsg || err.message}`);
        }
      }
    }

    // Final brief retry on the highest-throughput lite model if all models hit temporary spike
    try {
      await new Promise((r) => setTimeout(r, 1500));
      const retryModel = 'gemini-3.5-flash-lite';
      const text = await callSingleGeminiModel(apiKey, retryModel, promptText, photos, expectJson, customSchema);
      showToast(`⚡ 主模型尖峰塞車，已自動改用 ${retryModel} 完成！`);
      return text;
    } catch (finalErr) {
      const msg = finalErr?.apiMsg || lastErr?.apiMsg || lastErr?.message || '伺服器忙碌';
      throw new Error(`Google 伺服器目前全線尖峰塞車（已自動嘗試多組備援模型仍忙碌）。請等 10～20 秒重按一次，或先點下方「複製指令並開啟 Gemini App」使用！(${msg})`);
    }
  }

  function parseMenuJson(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    const cleaned = rawText
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx < 0 || endIdx <= startIdx) return null;
    try {
      const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
      if (parsed && (Array.isArray(parsed.sections) || Array.isArray(parsed.combos))) return parsed;
    } catch {
      return null;
    }
    return null;
  }

  function computeDynamicTwd(item, fxRate, holiday15) {
    if (item.priceTwd) return item.priceTwd;
    if (!fxRate) return '';
    const mult = holiday15 ? 1.15 : 1;
    const suffix = holiday15 ? ' 含假日費' : '';
    if (typeof item.nzdValue === 'number') {
      const twd = Math.round(item.nzdValue * mult * fxRate);
      return `約 NT$${twd.toLocaleString()}${suffix}`;
    }
    if (Array.isArray(item.nzdRange) && item.nzdRange.length === 2) {
      const lo = Math.round(item.nzdRange[0] * mult * fxRate);
      const hi = Math.round(item.nzdRange[1] * mult * fxRate);
      return `約 NT$${lo.toLocaleString()}–${hi.toLocaleString()}${suffix}`;
    }
    return '';
  }

  /* ---------- Interactive Menu Order Cart & Waiter English Card ---------- */
  let activeMenuItemLookup = {};
  let activeMenuComboLookup = [];

  function extractUnitNzd(item) {
    if (!item) return 0;
    if (typeof item.nzdValue === 'number' && Number.isFinite(item.nzdValue)) return item.nzdValue;
    if (Array.isArray(item.nzdRange) && typeof item.nzdRange[0] === 'number') return item.nzdRange[0];
    const str = String(item.priceNzd || item.price || '');
    const m = str.match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0 && n < 5000) return n;
    }
    return 0;
  }

  function getOrderCart(cartKey) {
    if (!cartKey) return [];
    const list = state.orderCarts[cartKey];
    return Array.isArray(list) ? list : [];
  }

  function getCartQty(cartKey, dishId) {
    const found = getOrderCart(cartKey).find((i) => i.id === dishId);
    return found ? found.qty : 0;
  }

  function setCartItemDelta(cartKey, itemObj, delta) {
    if (!cartKey || !itemObj || !itemObj.id) return;
    const list = getOrderCart(cartKey).slice();
    const idx = list.findIndex((i) => i.id === itemObj.id);
    if (idx >= 0) {
      const nextQty = list[idx].qty + delta;
      if (nextQty <= 0) list.splice(idx, 1);
      else list[idx] = { ...list[idx], qty: nextQty };
    } else if (delta > 0) {
      list.push({
        id: itemObj.id,
        enName: itemObj.enName || itemObj.zhName || '',
        zhName: itemObj.zhName || itemObj.enName || '',
        unitNzd: itemObj.unitNzd || 0,
        priceLabel: itemObj.priceLabel || '',
        qty: delta
      });
    }
    state.orderCarts[cartKey] = list;
    saveJSON(STORAGE_KEYS.orderCarts, state.orderCarts);
  }

  function addComboToCart(cartKey, combo) {
    if (!cartKey || !combo || !Array.isArray(combo.picks)) return;
    combo.picks.forEach((p) => {
      const id = p.enName || p.zhName;
      if (!id) return;
      setCartItemDelta(cartKey, {
        id,
        enName: p.enName || p.zhName,
        zhName: p.zhName || p.enName,
        unitNzd: extractUnitNzd(p),
        priceLabel: p.price || (typeof p.nzdValue === 'number' ? `NZ$${p.nzdValue}` : '')
      }, 1);
    });
    showToast(`已將「${combo.name || '推薦組合'}」加入點餐單`);
  }

  function clearOrderCart(cartKey) {
    if (!cartKey) return;
    state.orderCarts[cartKey] = [];
    saveJSON(STORAGE_KEYS.orderCarts, state.orderCarts);
  }

  function calcCartTotals(cartKey, holiday15) {
    const list = getOrderCart(cartKey);
    const totalQty = list.reduce((s, i) => s + (i.qty || 0), 0);
    const baseNzd = list.reduce((s, i) => s + (i.unitNzd || 0) * (i.qty || 0), 0);
    const hasUnknownPrice = list.some((i) => !(i.unitNzd > 0));
    const mult = holiday15 ? 1.15 : 1;
    const finalNzd = Math.round(baseNzd * mult * 100) / 100;
    const twd = Math.round(finalNzd * (state.fx.rate || 17.9));
    return { list, totalQty, baseNzd, finalNzd, twd, hasUnknownPrice };
  }

  function renderOrderFloatingBar(cartKey, holiday15) {
    const { totalQty, finalNzd, twd, hasUnknownPrice } = calcCartTotals(cartKey, holiday15);
    if (!totalQty) return '';
    const priceText = finalNzd > 0
      ? `約 NZ$${finalNzd.toFixed(1)}（NT$${twd.toLocaleString()}${holiday15 ? ' 含假日費' : ''}${hasUnknownPrice ? '＋時價' : ''}）`
      : '含時價品項 · 點擊檢視原文點餐單';
    return `
      <div class="order-float-bar">
        <div class="order-float-info">
          <div class="order-float-title">🛒 已選 ${totalQty} 道菜</div>
          <div class="order-float-sub">${esc(priceText)}</div>
        </div>
        <button type="button" class="order-float-btn" id="openWaiterOrderBtn">🗣️ 給店員看／記帳</button>
      </div>
    `;
  }

  function bindMenuOrderEvents(container, cartKey, onUpdate, onOpenWaiter) {
    if (!container || !cartKey) return;
    container.querySelectorAll('[data-cart-add]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = activeMenuItemLookup[btn.dataset.cartAdd];
        if (!item) return;
        setCartItemDelta(cartKey, item, 1);
        onUpdate();
      });
    });
    container.querySelectorAll('[data-cart-inc]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = activeMenuItemLookup[btn.dataset.cartInc];
        if (!item) return;
        setCartItemDelta(cartKey, item, 1);
        onUpdate();
      });
    });
    container.querySelectorAll('[data-cart-dec]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const item = activeMenuItemLookup[btn.dataset.cartDec];
        if (!item) return;
        setCartItemDelta(cartKey, item, -1);
        onUpdate();
      });
    });
    container.querySelectorAll('[data-cart-combo]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const combo = activeMenuComboLookup[Number(btn.dataset.cartCombo)];
        if (!combo) return;
        addComboToCart(cartKey, combo);
        onUpdate();
      });
    });
    container.querySelector('#openWaiterOrderBtn')?.addEventListener('click', onOpenWaiter);
  }

  function bindMenuExpandEvents(container, expandedMap) {
    if (!container || !expandedMap) return;
    container.querySelectorAll('[data-dish-card]').forEach((cardEl) => {
      cardEl.addEventListener('click', (e) => {
        if (e.target.closest('button, a, input, label')) return;
        const key = cardEl.dataset.dishCard;
        const isNowOpen = cardEl.classList.toggle('expanded');
        if (isNowOpen) expandedMap[key] = true;
        else delete expandedMap[key];
      });
    });
  }

  const WAITER_NOTE_OPTIONS = [
    { key: 'share', zh: '🍽️ 一起分享', en: "We'll share everything, please." },
    { key: 'medRare', zh: '🥩 五分熟', en: 'Medium-Rare for steak / lamb / venison, please.' },
    { key: 'water', zh: '💧 要免費水', en: 'Could we also have some tap water, please?' },
    { key: 'lessSpicy', zh: '🌶️ 微辣/醬另放', en: 'Less spicy / spicy sauce on the side if possible, please.' },
    { key: 'noNuts', zh: '🥜 不要堅果', en: 'No nuts, please.' }
  ];

  function buildWaiterEnglishText(cartList, notesObj) {
    const lines = ['Hi! We would like to order (for 2 people):', ''];
    cartList.forEach((item) => {
      lines.push(`- ${item.qty} × ${item.enName || item.zhName}`);
    });
    const activeNotes = WAITER_NOTE_OPTIONS
      .filter((opt) => notesObj[opt.key])
      .map((opt) => opt.en);
    if (notesObj.custom && notesObj.custom.trim()) {
      activeNotes.push(notesObj.custom.trim());
    }
    if (activeNotes.length) {
      lines.push('');
      lines.push('Notes:');
      activeNotes.forEach((n) => lines.push(`• ${n}`));
    }
    lines.push('');
    lines.push('Thank you!');
    return lines.join('\n');
  }

  function openWaiterOrderModal(ctx, preserveScroll = false) {
    const prevScroll = preserveScroll ? (document.getElementById('modalCard')?.scrollTop || 0) : 0;
    const { cartKey, restaurantName, onBack } = ctx;
    const totals = calcCartTotals(cartKey, ctx.holiday15);

    if (!totals.list.length) {
      showToast('點餐單目前是空的');
      if (typeof onBack === 'function') onBack();
      return;
    }

    const wn = state.waiterNotes;
    const activeEnNotes = [
      ...WAITER_NOTE_OPTIONS.filter((opt) => wn[opt.key]).map((opt) => opt.en),
      ...(wn.custom && wn.custom.trim() ? [wn.custom.trim()] : [])
    ];
    const defaultExpDesc = `${restaurantName || '紐西蘭餐廳'} 用餐（${totals.totalQty}道）`;
    const defaultExpNzd = totals.finalNzd > 0 ? totals.finalNzd.toFixed(2) : '';

    openModal(`
      <div class="card-header" style="margin-bottom:8px;">
        <div>
          <h3 class="card-title">🗣️ 給店員看・英文原文點餐卡</h3>
          <p class="card-subtitle">直接把螢幕轉給店員看就能點餐 · 下方支援一鍵記帳</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="waiterBackBtn">← 返回</button>
      </div>

      <div style="display:flex; flex-direction:column; gap:11px;">
        <!-- High-Contrast Waiter Card -->
        <div class="waiter-card">
          <div class="waiter-greeting">Hi! We'd like to order:</div>
          <div class="waiter-sub">For 2 people · ${totals.totalQty} ${totals.totalQty > 1 ? 'items' : 'item'}</div>
          <div class="waiter-list">
            ${totals.list.map((item) => `
              <div class="waiter-item">
                <span class="waiter-qty">${item.qty}×</span>
                <div style="min-width:0; flex:1;">
                  <div class="waiter-en">${esc(item.enName || item.zhName)}</div>
                  ${item.zhName && item.zhName !== item.enName ? `<div class="waiter-zh">${esc(item.zhName)}${item.unitNzd > 0 ? ` · NZ$${(item.unitNzd * item.qty).toFixed(1)}` : (item.priceLabel ? ` · ${esc(item.priceLabel)}` : '')}</div>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
          ${activeEnNotes.length ? `
            <div class="waiter-notes-box">
              ${activeEnNotes.map((n) => `<div>• ${esc(n)}</div>`).join('')}
            </div>
          ` : ''}
        </div>

        <!-- Quick English Request Chips (for user) -->
        <div>
          <div class="section-label" style="margin:0 0 6px;">快速加上英文備註（會顯示在上方點餐卡）</div>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${WAITER_NOTE_OPTIONS.map((opt) => `
              <button type="button" class="seg-btn ${wn[opt.key] ? 'active' : ''}" data-wn-toggle="${opt.key}" style="padding:5px 10px; font-size:12px;">
                ${esc(opt.zh)}
              </button>
            `).join('')}
          </div>
          <input type="text" id="waiterCustomNoteInput" class="input-field" style="min-height:38px; font-size:13.5px; margin-top:7px;"
                 value="${esc(wn.custom || '')}" placeholder="自訂英文備註（例：No coriander, please.）" />
        </div>

        <!-- Quick Quantity Adjust -->
        <details style="border-radius:12px; background:var(--surface-subtle); padding:9px 11px;">
          <summary style="cursor:pointer; font-size:13px; font-weight:700; color:var(--text-secondary);">
            ✏️ 調整份數或刪除品項（共 ${totals.totalQty} 道）
          </summary>
          <div style="margin-top:8px; display:flex; flex-direction:column; gap:7px;">
            ${totals.list.map((item, idx) => `
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:13px;">
                <div style="min-width:0; flex:1;">
                  <strong>${esc(item.zhName || item.enName)}</strong>
                  <div style="font-size:11.5px; color:var(--text-muted);">${esc(item.enName)}</div>
                </div>
                <div class="order-stepper">
                  <button type="button" class="order-step-btn" data-w-dec="${idx}" aria-label="減少">−</button>
                  <span class="order-step-qty">${item.qty}</span>
                  <button type="button" class="order-step-btn" data-w-inc="${idx}" aria-label="增加">＋</button>
                </div>
              </div>
            `).join('')}
          </div>
        </details>

        <!-- Copy English Order -->
        <button type="button" class="btn btn-secondary btn-sm" id="copyWaiterEnBtn">
          📋 複製純英文點餐文字
        </button>

        <!-- One-Tap Expense Logger -->
        <div class="order-expense-box">
          <div style="display:flex; align-items:baseline; justify-content:space-between; gap:8px;">
            <strong style="font-size:14px; color:var(--accent);">🧾 一鍵存入旅途記帳</strong>
            <span style="font-size:12.5px; font-weight:700; color:var(--text);">
              ${totals.finalNzd > 0 ? `約 NT$${totals.twd.toLocaleString()}（每人 NT$${Math.round(totals.twd / 2).toLocaleString()}）` : '請填實付 NZD'}
            </span>
          </div>
          <label class="checkbox-row" style="padding:0; font-size:12.5px;">
            <input type="checkbox" id="waiterHolidayCb" ${ctx.holiday15 ? 'checked' : ''} />
            <span>含 +15% 假日附加費（目前匯率 ${esc(state.fx.rate)}）</span>
          </label>
          <div style="display:grid; grid-template-columns: 0.9fr 1.3fr; gap:7px;">
            <input type="number" step="any" id="waiterExpNzd" class="input-field" style="min-height:40px; font-size:14px;"
                   value="${esc(defaultExpNzd)}" placeholder="實付 NZD（可改含酒水）" />
            <input type="text" id="waiterExpDesc" class="input-field" style="min-height:40px; font-size:14px;"
                   value="${esc(defaultExpDesc)}" placeholder="記帳項目名稱" />
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="recordOrderExpenseBtn">
            🧾 一鍵記帳（同步至「工具」記帳本）
          </button>
        </div>

        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" id="waiterBackBottomBtn" style="flex:1;">← 返回加點</button>
          <button type="button" class="btn btn-danger btn-sm" id="clearWaiterCartBtn" style="flex:1;">🗑️ 清空點餐單</button>
        </div>
      </div>
    `);

    const card = document.getElementById('modalCard');
    if (card) card.scrollTop = prevScroll;

    const goBack = () => {
      if (typeof onBack === 'function') onBack();
      else closeModal();
    };
    document.getElementById('waiterBackBtn')?.addEventListener('click', goBack);
    document.getElementById('waiterBackBottomBtn')?.addEventListener('click', goBack);

    card?.querySelectorAll('[data-wn-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.wnToggle;
        wn[k] = !wn[k];
        openWaiterOrderModal(ctx, true);
      });
    });

    document.getElementById('waiterCustomNoteInput')?.addEventListener('input', (e) => {
      wn.custom = e.target.value;
    });
    document.getElementById('waiterCustomNoteInput')?.addEventListener('change', () => {
      openWaiterOrderModal(ctx, true);
    });

    card?.querySelectorAll('[data-w-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = totals.list[Number(btn.dataset.wDec)];
        if (item) {
          setCartItemDelta(cartKey, item, -1);
          openWaiterOrderModal(ctx, true);
        }
      });
    });

    card?.querySelectorAll('[data-w-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = totals.list[Number(btn.dataset.wInc)];
        if (item) {
          setCartItemDelta(cartKey, item, 1);
          openWaiterOrderModal(ctx, true);
        }
      });
    });

    document.getElementById('copyWaiterEnBtn')?.addEventListener('click', () => {
      copyText(buildWaiterEnglishText(totals.list, wn), '英文點餐文字');
    });

    document.getElementById('waiterHolidayCb')?.addEventListener('change', (e) => {
      ctx.holiday15 = e.target.checked;
      openWaiterOrderModal(ctx, true);
    });

    document.getElementById('recordOrderExpenseBtn')?.addEventListener('click', () => {
      const nzdVal = parseFloat(document.getElementById('waiterExpNzd')?.value);
      const descVal = (document.getElementById('waiterExpDesc')?.value || '').trim() || defaultExpDesc;
      if (!nzdVal || nzdVal <= 0) {
        showToast('請輸入大於 0 的實付 NZD 金額');
        document.getElementById('waiterExpNzd')?.focus();
        return;
      }
      state.expenses.push({
        id: `e_${Date.now()}`,
        nzd: nzdVal,
        desc: descVal,
        date: new Date().toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      });
      saveJSON(STORAGE_KEYS.expenses, state.expenses);
      if (state.activeTab === 'tools') renderMain();
      const twdEst = Math.round(nzdVal * (state.fx.rate || 17.9));
      showToast(`✅ 已記帳：${descVal} NZ$${nzdVal.toFixed(2)}（≈ NT$${twdEst.toLocaleString()}）`);
      const btn = document.getElementById('recordOrderExpenseBtn');
      if (btn) btn.textContent = '✅ 已存入記帳本（可再次記帳）';
    });

    document.getElementById('clearWaiterCartBtn')?.addEventListener('click', () => {
      clearOrderCart(cartKey);
      showToast('已清空這家餐廳的點餐單');
      goBack();
    });
  }

  function renderMenuData(data, opts = {}) {
    const fxRate = opts.fxRate || 0;
    const holiday15 = !!opts.holiday15;
    const mult = holiday15 ? 1.15 : 1;
    const sectionFilter = opts.sectionFilter || 'all';
    const cartKey = opts.cartKey || '';
    const expandAll = !!opts.expandAll;
    const expandedDishes = opts.expandedDishes || {};
    const highlightWords = ['招牌', '必點', '推薦', '米其林', '生食', '微辣', '辣'];
    let html = '';

    if (cartKey) {
      activeMenuItemLookup = {};
      activeMenuComboLookup = [];
    }

    const showSummary = sectionFilter === 'all' || sectionFilter === 'combos';
    const showCombos = (sectionFilter === 'all' || sectionFilter === 'combos') && Array.isArray(data.combos) && data.combos.length;

    if (showSummary && data.summary && typeof data.summary === 'string' && data.summary.trim()) {
      html += `
        <div class="menu-summary-box">
          <div class="menu-summary-title">${esc(data.summaryTitle || '⭐ 菜單重點速覽')}</div>
          <div>${renderSimpleMarkdown(data.summary)}</div>
        </div>
      `;
    }

    if (showCombos) {
      html += `
        <div class="menu-section-head">
          <span>👫 推薦搭配組合</span>
          <span style="font-size:11.5px; opacity:0.75;">${data.combos.length} 套</span>
        </div>
        <div class="menu-combo-list">
          ${data.combos.map((c, cIdx) => {
            if (cartKey) activeMenuComboLookup[cIdx] = c;
            let totalStr = c.totalPrice || '';
            if (!totalStr && typeof c.totalNzd === 'number' && fxRate) {
              const finalNzd = Math.round(c.totalNzd * mult * 10) / 10;
              const twd = Math.round(c.totalNzd * mult * fxRate);
              totalStr = `約 NZ$${finalNzd}（NT$${twd.toLocaleString()}）`;
            }
            return `
            <div class="menu-combo-card">
              <div class="menu-combo-head">
                <div class="menu-combo-name">${esc(c.name || '推薦組合')}</div>
                ${totalStr ? `<div class="menu-combo-total">${esc(totalStr)}</div>` : ''}
              </div>
              <div class="menu-combo-picks">
                ${(c.picks || []).map((p) => {
                  let pickPrice = p.price || '';
                  if (!pickPrice && typeof p.nzdValue === 'number') {
                    const twd = fxRate ? Math.round(p.nzdValue * mult * fxRate) : 0;
                    pickPrice = twd ? `NZ$${p.nzdValue} ≈ NT$${twd.toLocaleString()}` : `NZ$${p.nzdValue}`;
                  }
                  return `
                  <div class="menu-combo-pick">
                    <div class="menu-combo-pick-left">
                      <span class="menu-combo-role">${esc(p.role || '推薦')}</span>
                      <div>
                        <div class="menu-combo-dish-zh">${esc(p.zhName || p.enName || '')}</div>
                        ${p.enName && p.enName !== p.zhName ? `<div class="menu-combo-dish-en">${esc(p.enName)}</div>` : ''}
                      </div>
                    </div>
                    ${pickPrice ? `<div class="menu-combo-pick-price">${esc(pickPrice)}</div>` : ''}
                  </div>
                `;
                }).join('')}
              </div>
              ${c.reason ? `<div class="menu-combo-reason">💡 ${esc(c.reason)}</div>` : ''}
              ${cartKey && Array.isArray(c.picks) && c.picks.length ? `
                <div style="margin-top:9px; display:flex; justify-content:flex-end;">
                  <button type="button" class="order-add-btn" data-cart-combo="${cIdx}">🛒 整套加入點餐單</button>
                </div>
              ` : ''}
            </div>
          `;
          }).join('')}
        </div>
      `;
    }

    const sectionsToRender = (data.sections || [])
      .map((sec, idx) => ({ sec, idx }))
      .filter(({ idx }) => sectionFilter === 'all' || sectionFilter === `sec_${idx}`);

    let dishSeq = 0;
    html += sectionsToRender.map(({ sec, idx: secIdx }) => `
      <div class="menu-section-head">
        <span>${esc(sec.title || '品項')}</span>
        <span style="font-size:11.5px; opacity:0.75;">${(sec.items || []).length} 項</span>
      </div>
      <div class="menu-dish-list compact">
        ${(sec.items || []).map((item, itemIdx) => {
          const twdStr = computeDynamicTwd(item, fxRate, holiday15);
          const hasPrice = !!(item.priceNzd || twdStr);
          const tags = Array.isArray(item.tags) ? item.tags.filter(Boolean) : [];
          const dishId = item.enName || item.zhName || `dish_${dishSeq}`;
          const dishCardKey = `s${secIdx}_i${itemIdx}`;
          const lookupKey = `d_${dishSeq++}`;
          const qty = cartKey ? getCartQty(cartKey, dishId) : 0;
          const hiTag = tags.find((t) => highlightWords.some((w) => String(t).includes(w)));
          const hasDetail = !!(item.desc || tags.length || (item.enName && item.enName !== item.zhName));
          const isExpanded = expandAll || !!expandedDishes[dishCardKey];

          if (cartKey) {
            activeMenuItemLookup[lookupKey] = {
              id: dishId,
              enName: item.enName || item.zhName || '',
              zhName: item.zhName || item.enName || '',
              unitNzd: extractUnitNzd(item),
              priceLabel: item.priceNzd || ''
            };
          }
          return `
            <div class="menu-dish-card compact ${qty > 0 ? 'selected' : ''} ${isExpanded ? 'expanded' : ''}" data-dish-card="${dishCardKey}">
              <div class="menu-dish-row">
                <div class="menu-dish-row-left">
                  <div class="menu-dish-zh-line">
                    <span class="menu-dish-zh">${esc(item.zhName || item.enName || '')}</span>
                    ${hiTag ? `<span class="menu-dish-mini-badge">${esc(hiTag)}</span>` : ''}
                  </div>
                  ${item.enName && item.enName !== item.zhName ? `<div class="menu-dish-en">${esc(item.enName)}</div>` : ''}
                </div>
                <div class="menu-dish-row-right">
                  ${hasPrice ? `
                    <div class="menu-dish-price">
                      ${item.priceNzd ? `<span class="nzd">${esc(item.priceNzd)}</span>` : ''}
                      ${twdStr ? `<span class="twd">${esc(twdStr)}</span>` : ''}
                    </div>
                  ` : ''}
                  ${cartKey ? (qty > 0 ? `
                    <div class="order-stepper mini">
                      <button type="button" class="order-step-btn" data-cart-dec="${lookupKey}" aria-label="減少份數">−</button>
                      <span class="order-step-qty">${qty}</span>
                      <button type="button" class="order-step-btn" data-cart-inc="${lookupKey}" aria-label="增加份數">＋</button>
                    </div>
                  ` : `
                    <button type="button" class="order-mini-add" data-cart-add="${lookupKey}" aria-label="加入點餐單">＋</button>
                  `) : ''}
                  ${hasDetail ? `<span class="menu-dish-chev" aria-hidden="true">▾</span>` : ''}
                </div>
              </div>
              ${hasDetail ? `
                <div class="menu-dish-detail">
                  ${tags.length ? `
                    <div class="menu-dish-tags">
                      ${tags.map((t) => {
                        const isHi = highlightWords.some((w) => String(t).includes(w));
                        return `<span class="menu-dish-tag ${isHi ? 'highlight' : ''}">${esc(t)}</span>`;
                      }).join('')}
                    </div>
                  ` : ''}
                  ${item.desc ? `<div class="menu-dish-desc">${esc(item.desc)}</div>` : ''}
                  ${cartKey ? `
                    <div class="menu-order-row" style="margin-top:8px; padding-top:6px;">
                      <span style="font-size:11.5px; color:${qty > 0 ? 'var(--accent)' : 'var(--text-muted)'}; font-weight:${qty > 0 ? '700' : '500'};">
                        ${qty > 0 ? `✓ 已加入英文點餐單（${qty} 份）` : '點右側加入英文點餐單'}
                      </span>
                      ${qty > 0 ? `
                        <div class="order-stepper">
                          <button type="button" class="order-step-btn" data-cart-dec="${lookupKey}" aria-label="減少份數">−</button>
                          <span class="order-step-qty">${qty}</span>
                          <button type="button" class="order-step-btn" data-cart-inc="${lookupKey}" aria-label="增加份數">＋</button>
                        </div>
                      ` : `
                        <button type="button" class="order-add-btn" data-cart-add="${lookupKey}">＋ 點餐</button>
                      `}
                    </div>
                  ` : ''}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `).join('');

    return html;
  }

  function renderMenuOutput(rawText, opts = {}) {
    const data = parseMenuJson(rawText);
    if (!data) {
      return renderSimpleMarkdown(rawText);
    }
    return renderMenuData(data, opts);
  }

  function openBookedMenuModal(restaurantKey, resetState = true) {
    const entry = state.bookedMenus?.restaurants?.[restaurantKey];
    if (!entry) {
      showToast('菜單載入中，請稍候再試');
      loadBookedMenus();
      return;
    }

    const prevScroll = resetState ? 0 : (document.getElementById('modalCard')?.scrollTop || 0);
    const tripRest = state.trip?.restaurants?.find((r) => r.name === restaurantKey);
    const bookingTime = tripRest?.bookingTime || '';
    const cartKey = `booked:${restaurantKey}`;

    if (resetState || state.bookedMenuView.key !== restaurantKey) {
      const isPublicHoliday = bookingTime.includes('12/26') || bookingTime.includes('01/01');
      state.bookedMenuView = {
        key: restaurantKey,
        sectionFilter: 'all',
        holiday15: isPublicHoliday,
        expandAll: false,
        expandedDishes: {}
      };
    }

    const view = state.bookedMenuView;
    const filterTabs = [
      { id: 'all', label: '全部類別' },
      ...(Array.isArray(entry.combos) && entry.combos.length ? [{ id: 'combos', label: '👫 2人推薦' }] : []),
      ...(entry.sections || []).map((sec, idx) => ({
        id: `sec_${idx}`,
        label: String(sec.title || `分類 ${idx + 1}`).split('(')[0].trim()
      }))
    ];
    const cartTotals = calcCartTotals(cartKey, view.holiday15);

    openModal(`
      <div class="card-header" style="margin-bottom:8px;">
        <div>
          <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:5px;">
            <span class="badge badge-accent">${esc(entry.city || '')}</span>
            ${bookingTime ? `<span class="badge badge-ok">✅ 已訂位 ${esc(bookingTime)}</span>` : ''}
            ${tripRest?.michelin ? `<span class="badge badge-warn">⭐ ${esc(tripRest.michelin)}</span>` : ''}
          </div>
          <h3 class="card-title">📖 ${esc(restaurantKey)}</h3>
          <p class="card-subtitle">${esc(entry.cuisine || '')}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="closeModalBtn">關閉</button>
      </div>

      <div style="display:flex; flex-direction:column; gap:10px;">
        <div class="alert-box alert-info" style="margin:0; font-size:12.5px;">
          📌 <strong>參考菜單（點菜色看詳情，點 ＋ 加入點餐）：</strong>${esc(entry.sourceNote || '整理自官網與近期菜單，實際菜色與價格請以現場季節菜單為準。')}
        </div>

        <div class="booked-menu-toolbar">
          <label class="checkbox-row" style="padding:0; font-size:12.5px;">
            <input type="checkbox" id="bookedMenuHolidayCb" ${view.holiday15 ? 'checked' : ''} />
            <span>+15% 假日費試算（匯率 ${esc(state.fx.rate)}）</span>
          </label>
          ${entry.menuUrl ? `<a class="chip-btn" href="${esc(entry.menuUrl)}" target="_blank" rel="noopener" style="padding:3px 9px;">🌐 官網原菜單 ↗</a>` : ''}
        </div>

        <div class="seg-scroll" id="bookedMenuSecTabs" style="margin-bottom:0; padding-bottom:4px;">
          ${filterTabs.map((t) => `
            <button type="button" class="seg-btn ${view.sectionFilter === t.id ? 'active' : ''}" data-bm-sec="${esc(t.id)}">
              ${esc(t.label)}
            </button>
          `).join('')}
        </div>

        <div class="menu-view-bar">
          <span>💡 點任一菜色展開詳細介紹與標籤</span>
          <button type="button" class="chip-btn" id="bmToggleExpandBtn" style="padding:3px 9px; font-size:11.5px;">
            ${view.expandAll ? '📁 全部收合' : '📂 全部展開'}
          </button>
        </div>

        <div class="menu-result-box" style="margin-top:0;">
          ${renderMenuData(entry, {
            fxRate: state.fx.rate,
            holiday15: view.holiday15,
            sectionFilter: view.sectionFilter,
            cartKey,
            expandAll: view.expandAll,
            expandedDishes: view.expandedDishes
          })}
        </div>

        <div class="booked-menu-footer-cta" style="${cartTotals.totalQty ? 'padding-bottom:14px;' : ''}">
          <button type="button" class="btn btn-secondary btn-sm" id="jumpToLiveTranslateBtn">
            📸 現場菜單有換季或新菜？點此拍照即時翻譯
          </button>
        </div>

        ${renderOrderFloatingBar(cartKey, view.holiday15)}
      </div>
    `);

    const card = document.getElementById('modalCard');
    if (card) card.scrollTop = prevScroll;

    document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);

    const secTabsEl = document.getElementById('bookedMenuSecTabs');
    if (secTabsEl) enableHorizontalDragAndWheel(secTabsEl);

    card?.querySelectorAll('[data-bm-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (secTabsEl && secTabsEl.dataset.wasDragged === '1') return;
        view.sectionFilter = btn.dataset.bmSec;
        openBookedMenuModal(restaurantKey, false);
      });
    });

    document.getElementById('bmToggleExpandBtn')?.addEventListener('click', () => {
      view.expandAll = !view.expandAll;
      view.expandedDishes = {};
      openBookedMenuModal(restaurantKey, false);
    });

    document.getElementById('bookedMenuHolidayCb')?.addEventListener('change', (e) => {
      view.holiday15 = e.target.checked;
      openBookedMenuModal(restaurantKey, false);
    });

    document.getElementById('jumpToLiveTranslateBtn')?.addEventListener('click', () => {
      openMenuTranslatorModal();
    });

    bindMenuExpandEvents(card, view.expandedDishes);
    bindMenuOrderEvents(
      card,
      cartKey,
      () => openBookedMenuModal(restaurantKey, false),
      () => openWaiterOrderModal({
        cartKey,
        restaurantName: restaurantKey,
        holiday15: view.holiday15,
        onBack: () => openBookedMenuModal(restaurantKey, false)
      })
    );
  }

  function formatMenuPlainText(rawText) {
    const data = parseMenuJson(rawText);
    if (!data) return rawText;
    const lines = [];
    if (data.summary) {
      lines.push(`${data.summaryTitle || '⭐ 菜單重點速覽'}`);
      lines.push(data.summary);
      lines.push('');
    }
    if (Array.isArray(data.combos) && data.combos.length) {
      lines.push('【推薦搭配組合】');
      data.combos.forEach((c) => {
        lines.push(`★ ${c.name || ''}${c.totalPrice ? `（${c.totalPrice}）` : ''}`);
        (c.picks || []).forEach((p) => {
          lines.push(`  - [${p.role || '推薦'}] ${p.zhName || ''}${p.enName ? ` (${p.enName})` : ''}${p.price ? ` · ${p.price}` : ''}`);
        });
        if (c.reason) lines.push(`  理由：${c.reason}`);
        lines.push('');
      });
    }
    (data.sections || []).forEach((sec) => {
      lines.push(`【${sec.title || '品項'}】`);
      (sec.items || []).forEach((item) => {
        const price = [item.priceNzd, item.priceTwd].filter(Boolean).join(' / ');
        const tags = Array.isArray(item.tags) && item.tags.length ? ` [${item.tags.join('・')}]` : '';
        lines.push(`• ${item.zhName || ''}${item.enName ? ` (${item.enName})` : ''}${price ? ` — ${price}` : ''}${tags}`);
        if (item.desc) lines.push(`  說明：${item.desc}`);
      });
      lines.push('');
    });
    return lines.join('\n').trim();
  }

  function renderSimpleMarkdown(mdText) {
    const lines = esc(mdText).split('\n');
    let html = '';
    let inList = false;

    const inlineFmt = (s) =>
      s
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) {
        if (inList) { html += '</ul>'; inList = false; }
        continue;
      }
      if (/^#{1,4}\s+/.test(line)) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h4>${inlineFmt(line.replace(/^#{1,4}\s+/, ''))}</h4>`;
        continue;
      }
      if (/^[-*•]\s+/.test(line)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${inlineFmt(line.replace(/^[-*•]\s+/, ''))}</li>`;
        continue;
      }
      if (/^\d+\.\s+/.test(line)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${inlineFmt(line)}</li>`;
        continue;
      }
      if (inList) { html += '</ul>'; inList = false; }
      html += `<p>${inlineFmt(line)}</p>`;
    }
    if (inList) html += '</ul>';
    return html;
  }

  function openMenuTranslatorModal(preserveScroll = false) {
    const prevScroll = preserveScroll === true ? (document.getElementById('modalCard')?.scrollTop || 0) : 0;
    const m = state.menu;
    const aiCartKey = 'ai_current';
    const modes = [
      { id: 'translate', label: '🍽️ 菜單翻譯＋台幣' },
      { id: 'recommend', label: '👫 2人點餐推薦' },
      { id: 'wine', label: '🍷 酒單解說' }
    ];
    const hasKey = !!state.geminiKey;
    const parsedResult = m.resultText ? parseMenuJson(m.resultText) : null;
    const aiSections = parsedResult && Array.isArray(parsedResult.sections) ? parsedResult.sections : [];
    const aiHasCombos = parsedResult && Array.isArray(parsedResult.combos) && parsedResult.combos.length > 0;
    const aiFilterTabs = parsedResult ? [
      { id: 'all', label: '全部類別' },
      ...(aiHasCombos ? [{ id: 'combos', label: '👫 2人推薦' }] : []),
      ...aiSections.map((sec, idx) => ({
        id: `sec_${idx}`,
        label: String(sec.title || `分類 ${idx + 1}`).split('(')[0].trim()
      }))
    ] : [];
    if (m.sectionFilter !== 'all' && !aiFilterTabs.some((t) => t.id === m.sectionFilter)) {
      m.sectionFilter = 'all';
    }

    openModal(`
      <div class="card-header">
        <div>
          <h3 class="card-title">📸 紐西蘭菜單 AI 翻譯</h3>
          <p class="card-subtitle">匯率 1 NZD ≈ NT$${esc(state.fx.rate)} · ${hasKey ? `模型 ${esc(state.geminiModel)}` : '未填 API Key（可使用免 Key 模式）'}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="closeModalBtn">關閉</button>
      </div>

      <div style="display:flex; flex-direction:column; gap:10px;">
        <div class="seg-scroll" style="margin-bottom:0; padding-bottom:4px;">
          ${modes.map((item) => `
            <button type="button" class="seg-btn ${m.mode === item.id ? 'active' : ''}" data-menu-mode="${item.id}">
              ${esc(item.label)}
            </button>
          `).join('')}
        </div>

        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
          <label class="checkbox-row" style="padding:0; font-size:13px;">
            <input type="checkbox" id="menuHolidayCb" ${m.holiday15 ? 'checked' : ''} />
            <span>含 +15% 假日附加費試算（12/26・01/01）</span>
          </label>
        </div>

        <input
          type="text"
          id="menuExtraInput"
          class="input-field"
          style="min-height:40px; font-size:14px;"
          value="${esc(m.extraNote)}"
          placeholder="選填備註（例如：不吃生蠔、想找不辣、配黑皮諾…）"
        />

        <!-- Mode A: In-app Photo Upload & Gemini API -->
        <div class="menu-upload-row">
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            📷 直接拍照
            <input type="file" id="menuCamInput" accept="image/*" capture="environment" class="hidden" />
          </label>
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            🖼️ 相簿選圖（最多3張）
            <input type="file" id="menuAlbumInput" accept="image/*" multiple class="hidden" />
          </label>
        </div>

        ${m.photos.length ? `
          <div class="menu-thumb-grid">
            ${m.photos.map((p, idx) => `
              <div class="menu-thumb">
                <img src="${p.dataUrl}" alt="菜單照片 ${idx + 1}" />
                <button type="button" class="menu-thumb-del" data-del-photo="${idx}" aria-label="移除照片">✕</button>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${hasKey ? `
          <button type="button" class="btn btn-primary" id="runMenuTranslateBtn" ${m.loading ? 'disabled' : ''}>
            ${m.loading ? '✨ Gemini 正在解讀菜單（約 3–6 秒）…' : `✨ 立即翻譯（${m.photos.length} 張照片）`}
          </button>
        ` : `
          <details style="border-radius:12px; background:var(--surface-subtle); padding:10px 12px; font-size:13px;">
            <summary style="cursor:pointer; font-weight:700; color:var(--accent);">🔑 想在這裡原地直翻？點此快速貼上免費 AI Studio Key</summary>
            <div style="margin-top:8px; display:flex; flex-direction:column; gap:8px;">
              <div style="font-size:12px; color:var(--text-secondary);">
                到 <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="text-decoration:underline;">Google AI Studio</a> 選<strong>無計費免費專案</strong>建 Key（只存手機本機，絕不上 GitHub）：
              </div>
              <div style="display:flex; gap:6px;">
                <input type="password" id="inlineGeminiKey" class="input-field" style="min-height:38px; font-size:13.5px;" placeholder="貼上 AIza... Key" />
                <button type="button" class="btn btn-primary btn-sm" id="saveInlineKeyBtn" style="flex-shrink:0;">儲存</button>
              </div>
            </div>
          </details>
        `}

        <div class="menu-divider">或免 API Key 直接用自己的 Gemini App</div>

        <button type="button" class="btn btn-secondary btn-sm" id="copyPromptOpenGeminiBtn">
          📋 複製紐西蘭菜單指令並開啟 Gemini App ↗
        </button>

        ${m.errorText ? `<div class="lock-error">${esc(m.errorText)}</div>` : ''}

        ${m.resultText ? `
          <div class="menu-result-box">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; padding-bottom:8px; border-bottom:1px solid var(--border);">
              <strong style="color:var(--accent); font-size:13.5px;">✨ 翻譯結果（點菜看詳情 · ＋ 點餐）</strong>
              <button type="button" class="chip-btn" id="copyMenuResultBtn">📋 複製結果</button>
            </div>
            ${aiFilterTabs.length > 2 ? `
              <div class="seg-scroll" id="aiMenuSecTabs" style="margin-bottom:6px; padding-bottom:4px;">
                ${aiFilterTabs.map((t) => `
                  <button type="button" class="seg-btn ${m.sectionFilter === t.id ? 'active' : ''}" data-ai-sec="${esc(t.id)}">
                    ${esc(t.label)}
                  </button>
                `).join('')}
              </div>
            ` : ''}
            ${aiSections.length ? `
              <div class="menu-view-bar">
                <span>💡 點任一菜色展開詳細介紹與標籤</span>
                <button type="button" class="chip-btn" id="aiToggleExpandBtn" style="padding:3px 9px; font-size:11.5px;">
                  ${m.expandAll ? '📁 全部收合' : '📂 全部展開'}
                </button>
              </div>
            ` : ''}
            ${renderMenuOutput(m.resultText, {
              fxRate: state.fx.rate,
              holiday15: m.holiday15,
              sectionFilter: m.sectionFilter,
              cartKey: aiCartKey,
              expandAll: m.expandAll,
              expandedDishes: m.expandedDishes
            })}
          </div>
        ` : ''}

        ${m.history.length ? `
          <details style="margin-top:4px;">
            <summary style="cursor:pointer; font-size:13px; font-weight:700; color:var(--text-muted);">
              🕘 最近翻譯紀錄（${m.history.length} 筆 · 離線可重看）
            </summary>
            <div style="margin-top:8px; display:flex; flex-direction:column; gap:8px;">
              ${m.history.map((h, i) => `
                <div style="padding:10px 12px; border-radius:12px; background:var(--surface-subtle); font-size:13px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <strong>${esc(h.title)}</strong>
                    <div style="display:flex; gap:6px;">
                      <button type="button" class="chip-btn" data-load-hist="${i}">查看</button>
                      <button type="button" class="chip-btn" data-del-hist="${i}">✕</button>
                    </div>
                  </div>
                  <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">${esc(h.time)} · ${esc(h.model)}</div>
                </div>
              `).join('')}
            </div>
          </details>
        ` : ''}

        ${m.resultText ? renderOrderFloatingBar(aiCartKey, m.holiday15) : ''}
      </div>
    `);

    const card = document.getElementById('modalCard');
    if (card) card.scrollTop = prevScroll;
    document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);

    card.querySelectorAll('[data-menu-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        m.mode = btn.dataset.menuMode;
        openMenuTranslatorModal(true);
      });
    });

    const aiSecTabsEl = document.getElementById('aiMenuSecTabs');
    if (aiSecTabsEl) enableHorizontalDragAndWheel(aiSecTabsEl);
    card.querySelectorAll('[data-ai-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (aiSecTabsEl && aiSecTabsEl.dataset.wasDragged === '1') return;
        m.sectionFilter = btn.dataset.aiSec;
        openMenuTranslatorModal(true);
      });
    });

    document.getElementById('aiToggleExpandBtn')?.addEventListener('click', () => {
      m.expandAll = !m.expandAll;
      m.expandedDishes = {};
      openMenuTranslatorModal(true);
    });

    document.getElementById('menuHolidayCb')?.addEventListener('change', (e) => {
      m.holiday15 = e.target.checked;
      if (m.resultText) openMenuTranslatorModal(true);
    });

    document.getElementById('menuExtraInput')?.addEventListener('input', (e) => {
      m.extraNote = e.target.value;
    });

    const handleFiles = async (fileList) => {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      const remaining = Math.max(0, 3 - m.photos.length);
      if (remaining === 0) {
        showToast('最多同時選取 3 張照片，請先刪除舊圖');
        return;
      }
      m.errorText = '';
      showToast('正在壓縮最佳化照片…');
      for (const f of files.slice(0, remaining)) {
        try {
          const compressed = await compressImageToJpeg(f);
          m.photos.push(compressed);
        } catch (err) {
          m.errorText = err.message || '照片處理失敗';
        }
      }
      openMenuTranslatorModal(false);
    };

    document.getElementById('menuCamInput')?.addEventListener('change', (e) => handleFiles(e.target.files));
    document.getElementById('menuAlbumInput')?.addEventListener('change', (e) => handleFiles(e.target.files));

    card.querySelectorAll('[data-del-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        m.photos.splice(Number(btn.dataset.delPhoto), 1);
        openMenuTranslatorModal(true);
      });
    });

    document.getElementById('saveInlineKeyBtn')?.addEventListener('click', () => {
      const val = (document.getElementById('inlineGeminiKey')?.value || '').trim();
      if (!val) { showToast('請先貼上 API Key'); return; }
      state.geminiKey = val;
      localStorage.setItem(STORAGE_KEYS.geminiKey, val);
      showToast('已儲存 API Key 至本機！');
      openMenuTranslatorModal(false);
    });

    document.getElementById('runMenuTranslateBtn')?.addEventListener('click', async () => {
      if (!m.photos.length) {
        m.errorText = '請先拍照或從相簿選擇至少 1 張菜單照片！';
        openMenuTranslatorModal(false);
        return;
      }
      if (!navigator.onLine) {
        m.errorText = '目前處於離線狀態，無法呼叫 Gemini API（請待有訊號或連上餐廳 Wi-Fi 後再試）。';
        openMenuTranslatorModal(false);
        return;
      }
      m.loading = true;
      m.errorText = '';
      openMenuTranslatorModal(false);

      try {
        const prompt = buildMenuJsonPrompt(m.mode, m.extraNote, state.fx.rate, m.holiday15);
        const text = await callGeminiMenuApi(state.geminiKey, state.geminiModel, prompt, m.photos, true);
        m.resultText = text;
        m.sectionFilter = 'all';
        m.expandAll = false;
        m.expandedDishes = {};
        clearOrderCart(aiCartKey);
        const modeTitleMap = { translate: '菜單翻譯', recommend: '2人點餐推薦', wine: '酒單解說' };
        const label = m.extraNote.trim() ? `${modeTitleMap[m.mode]} · ${m.extraNote.trim().slice(0, 14)}` : modeTitleMap[m.mode];
        m.history.unshift({
          title: label,
          time: new Date().toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
          model: state.geminiModel,
          text
        });
        m.history = m.history.slice(0, 10);
        saveJSON(STORAGE_KEYS.menuHistory, m.history);
      } catch (err) {
        m.errorText = err.message || '翻譯失敗，請稍後再試。';
      } finally {
        m.loading = false;
        openMenuTranslatorModal(false);
      }
    });

    document.getElementById('copyPromptOpenGeminiBtn')?.addEventListener('click', async () => {
      const prompt = buildMenuPrompt(m.mode, m.extraNote, state.fx.rate, m.holiday15);
      await copyText(prompt, '紐西蘭菜單翻譯指令（請到 Gemini App 拍照＋貼上）');
      setTimeout(() => {
        window.open('https://gemini.google.com/app', '_blank', 'noopener');
      }, 350);
    });

    document.getElementById('copyMenuResultBtn')?.addEventListener('click', () => {
      copyText(formatMenuPlainText(m.resultText), '菜單翻譯結果');
    });

    if (m.resultText) {
      const curDay = state.trip?.days?.[state.activeDayIndex];
      const cityLabel = curDay ? String(curDay.city || '').replace(/（.*?）/g, '').trim() : '';
      const defaultRestName = cityLabel ? `${cityLabel}餐廳` : '紐西蘭餐廳';
      bindMenuExpandEvents(card, m.expandedDishes);
      bindMenuOrderEvents(
        card,
        aiCartKey,
        () => openMenuTranslatorModal(true),
        () => openWaiterOrderModal({
          cartKey: aiCartKey,
          restaurantName: defaultRestName,
          holiday15: m.holiday15,
          onBack: () => openMenuTranslatorModal(true)
        })
      );
    }

    card.querySelectorAll('[data-load-hist]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = m.history[Number(btn.dataset.loadHist)];
        if (item) {
          m.resultText = item.text;
          m.errorText = '';
          m.sectionFilter = 'all';
          m.expandAll = false;
          m.expandedDishes = {};
          clearOrderCart(aiCartKey);
          openMenuTranslatorModal(false);
        }
      });
    });

    card.querySelectorAll('[data-del-hist]').forEach((btn) => {
      btn.addEventListener('click', () => {
        m.history.splice(Number(btn.dataset.delHist), 1);
        saveJSON(STORAGE_KEYS.menuHistory, m.history);
        openMenuTranslatorModal();
      });
    });
  }

  /* ---------- AI Architecture & City History Guide (Gemini Vision + Voice) ---------- */
  const HISTORY_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING' },
      enTitle: { type: 'STRING' },
      location: { type: 'STRING' },
      era: { type: 'STRING' },
      style: { type: 'STRING' },
      hook: { type: 'STRING' },
      historyStory: { type: 'STRING' },
      watchPoints: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            detail: { type: 'STRING' }
          },
          required: ['title', 'detail']
        }
      },
      funFacts: { type: 'ARRAY', items: { type: 'STRING' } },
      photoTip: { type: 'STRING' }
    },
    required: ['title', 'hook', 'historyStory']
  };

  function buildHistoryPrompt(mode, locationHint, extraNote) {
    const locLine = locationHint && locationHint.trim()
      ? `拍攝地點提示：紐西蘭南島「${locationHint.trim()}」。`
      : '拍攝地點提示：紐西蘭南島。';
    const noteLine = extraNote && extraNote.trim()
      ? `\n旅客特別想問：${extraNote.trim()}`
      : '';

    let task = '';
    if (mode === 'city') {
      task =
        '請擔任專業的紐西蘭歷史與城市文化導覽員，根據照片中的街景、港口、老街或城鎮風貌，用生動有趣的台灣繁體中文介紹：\n' +
        '1. 這座城市／街區的歷史由來（涵蓋毛利起源、歐洲拓荒、淘金熱、畜牧業或地震重建等關鍵轉折）。\n' +
        '2. 照片裡藏著哪些值得現場細看的城市細節（招牌、石材、街道格局、自然地景）。\n' +
        '3. 1～2 個讓人印象深刻的在地冷知識或順遊建議。';
    } else if (mode === 'plaque') {
      task =
        '請擔任專業博物館導覽員，讀懂照片中的英文解說牌、歷史碑文、紀念雕像或毛利圖騰：\n' +
        '1. 用自然好懂的台灣繁體中文整理碑文核心內容（不要生硬機翻）。\n' +
        '2. 補充這段事件或人物在紐西蘭南島歷史中的意義與背景故事。\n' +
        '3. 點出 1～2 個延伸冷知識或現場觀察重點。';
    } else {
      task =
        '請擔任專業建築史學家與紐西蘭文化導覽員，根據照片中的建築物或地標，用生動好讀的台灣繁體中文導覽：\n' +
        '1. 辨識建築名稱（含英文或毛利語名）、建造年代與建築風格（例如哥德復興式、奧馬魯維多利亞石灰岩、淘金時期街屋、石造教堂等）。\n' +
        '2. 用說故事的方式講解這棟建築與這座城鎮的歷史故事。\n' +
        '3. 列出 2～4 個旅人「現場抬頭必看」的建築細節（拱門、石材、屋頂、彩繪玻璃或周圍景觀）。\n' +
        '4. 分享 1～2 則有趣的冷知識與拍照／參觀小建議。';
    }

    return `${locLine}\n若無法百分百確認單一建築的精確名稱，請誠實說明，並就照片可見的建築風格、石材特徵與當地歷史進行有深度的導覽，切勿編造不存在的年份。\n\n${task}${noteLine}`;
  }

  function buildHistoryJsonPrompt(mode, locationHint, extraNote) {
    const base = buildHistoryPrompt(mode, locationHint, extraNote);
    return `${base}

請嚴格依照指定的 JSON Schema 輸出繁體中文結果：
- title：吸睛的中文地標／主題名稱
- enTitle：英文原名或毛利語名（若無可留空）
- location：城鎮與區域
- era：所屬年代或歷史時期（例：1880s 維多利亞時期）
- style：建築風格或景觀類型
- hook：1～2 句像博物館語音導覽開場白的精華亮點
- historyStory：2～3 段流暢有故事感的歷史解說（段落間以換行分隔）
- watchPoints：2～4 個現場必看細節（title 簡短標題 + detail 觀察重點）
- funFacts：1～3 則在地冷知識或趣聞
- photoTip：1 句拍照取景或順遊建議`;
  }

  function parseHistoryJson(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    const cleaned = rawText
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx < 0 || endIdx <= startIdx) return null;
    try {
      const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
      if (parsed && (parsed.title || parsed.historyStory)) return parsed;
    } catch {
      return null;
    }
    return null;
  }

  function renderHistoryOutput(rawText) {
    const data = parseHistoryJson(rawText);
    if (!data) {
      return renderSimpleMarkdown(rawText);
    }

    const storyParas = String(data.historyStory || '')
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    return `
      <div class="hist-hero-box">
        <h3 class="hist-title">${esc(data.title || '歷史導覽')}</h3>
        ${data.enTitle ? `<p class="hist-en-title">${esc(data.enTitle)}</p>` : ''}
        <div class="hist-meta-row">
          ${data.location ? `<span class="hist-meta-pill">📍 ${esc(data.location)}</span>` : ''}
          ${data.era ? `<span class="hist-meta-pill">⏳ ${esc(data.era)}</span>` : ''}
          ${data.style ? `<span class="hist-meta-pill">🏛️ ${esc(data.style)}</span>` : ''}
        </div>
      </div>

      ${data.hook ? `<div class="hist-hook">✨ ${esc(data.hook)}</div>` : ''}

      ${storyParas.length ? `
        <div class="menu-section-head"><span>📜 歷史故事</span></div>
        <div class="hist-story-box">
          ${storyParas.map((p) => `<p>${esc(p)}</p>`).join('')}
        </div>
      ` : ''}

      ${Array.isArray(data.watchPoints) && data.watchPoints.length ? `
        <div class="menu-section-head">
          <span>👀 現場必看細節</span>
          <span style="font-size:11.5px; opacity:0.75;">${data.watchPoints.length} 項</span>
        </div>
        <div>
          ${data.watchPoints.map((w) => `
            <div class="hist-watch-card">
              <div class="hist-watch-title">${esc(w.title || '細節')}</div>
              <div class="hist-watch-detail">${esc(w.detail || '')}</div>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${Array.isArray(data.funFacts) && data.funFacts.length ? `
        <div class="menu-section-head"><span>💡 冷知識與私房趣聞</span></div>
        <div>
          ${data.funFacts.map((f) => `<div class="hist-fact-box">• ${esc(f)}</div>`).join('')}
        </div>
      ` : ''}

      ${data.photoTip ? `
        <div class="alert-box alert-info" style="margin:8px 0 0; font-size:13px;">
          📷 <strong>取景／順遊建議：</strong>${esc(data.photoTip)}
        </div>
      ` : ''}
    `;
  }

  function formatHistoryPlainText(rawText) {
    const data = parseHistoryJson(rawText);
    if (!data) return rawText;
    const lines = [];
    if (data.title) lines.push(`${data.title}${data.enTitle ? ` (${data.enTitle})` : ''}`);
    const meta = [data.location, data.era, data.style].filter(Boolean).join(' · ');
    if (meta) lines.push(meta);
    lines.push('');
    if (data.hook) {
      lines.push(data.hook);
      lines.push('');
    }
    if (data.historyStory) {
      lines.push('【歷史故事】');
      lines.push(data.historyStory);
      lines.push('');
    }
    if (Array.isArray(data.watchPoints) && data.watchPoints.length) {
      lines.push('【現場必看細節】');
      data.watchPoints.forEach((w) => lines.push(`• ${w.title}：${w.detail}`));
      lines.push('');
    }
    if (Array.isArray(data.funFacts) && data.funFacts.length) {
      lines.push('【冷知識】');
      data.funFacts.forEach((f) => lines.push(`• ${f}`));
      lines.push('');
    }
    if (data.photoTip) lines.push(`【建議】${data.photoTip}`);
    return lines.join('\n').trim();
  }

  function toggleHistorySpeech(rawText) {
    const hg = state.historyGuide;
    if (!('speechSynthesis' in window)) {
      showToast('此瀏覽器不支援語音朗讀');
      return;
    }
    if (hg.speaking) {
      stopHistorySpeech();
      const btn = document.getElementById('speakHistoryBtn');
      if (btn) btn.textContent = '🔊 朗讀導覽';
      return;
    }
    const text = formatHistoryPlainText(rawText).replace(/[•【】]/g, ' ');
    if (!text) return;
    stopHistorySpeech();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'zh-TW';
    utter.rate = 1.02;
    const voices = window.speechSynthesis.getVoices?.() || [];
    const twVoice = voices.find((v) => /zh[-_]?TW/i.test(v.lang)) || voices.find((v) => /zh/i.test(v.lang));
    if (twVoice) utter.voice = twVoice;

    hg.speaking = true;
    const btn = document.getElementById('speakHistoryBtn');
    if (btn) btn.textContent = '⏹️ 停止朗讀';
    utter.onend = () => {
      hg.speaking = false;
      const b = document.getElementById('speakHistoryBtn');
      if (b) b.textContent = '🔊 朗讀導覽';
    };
    utter.onerror = () => {
      hg.speaking = false;
      const b = document.getElementById('speakHistoryBtn');
      if (b) b.textContent = '🔊 朗讀導覽';
    };
    window.speechSynthesis.speak(utter);
  }

  function openHistoryGuideModal(presetLocation = null) {
    const hg = state.historyGuide;
    if (typeof presetLocation === 'string' && presetLocation.trim()) {
      hg.locationHint = presetLocation.trim();
    } else if (!hg.locationHint && state.trip?.days?.[state.activeDayIndex]) {
      hg.locationHint = String(state.trip.days[state.activeDayIndex].city || '').replace(/（.*?）/g, '').trim();
    }

    const modes = [
      { id: 'architecture', label: '🏛️ 建築與歷史' },
      { id: 'city', label: '🚶 城市街景故事' },
      { id: 'plaque', label: '🗿 碑文／展牌解讀' }
    ];
    const hasKey = !!state.geminiKey;

    openModal(`
      <div class="card-header">
        <div>
          <h3 class="card-title">🏛️ AI 拍建築／城市聽歷史</h3>
          <p class="card-subtitle">${hasKey ? `模型 ${esc(state.geminiModel)} · 拍張照就能聽在地歷史導覽` : '未填 API Key（可使用免 Key 模式跳轉 Gemini App）'}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="closeModalBtn">關閉</button>
      </div>

      <div style="display:flex; flex-direction:column; gap:10px;">
        <div class="seg-scroll" id="histModeTabs" style="margin-bottom:0; padding-bottom:4px;">
          ${modes.map((item) => `
            <button type="button" class="seg-btn ${hg.mode === item.id ? 'active' : ''}" data-hist-mode="${item.id}">
              ${esc(item.label)}
            </button>
          `).join('')}
        </div>

        <input
          type="text"
          id="histLocInput"
          class="input-field"
          style="min-height:40px; font-size:14px;"
          value="${esc(hg.locationHint)}"
          placeholder="目前城鎮／景點提示（例如：奧馬魯、箭鎮、基督城… 辨識更準）"
        />

        <input
          type="text"
          id="histExtraInput"
          class="input-field"
          style="min-height:40px; font-size:14px;"
          value="${esc(hg.extraNote)}"
          placeholder="選填提問（例如：這棟是什麼石材？跟地震或淘金有關嗎？）"
        />

        <div class="menu-upload-row">
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            📷 拍建築／街景
            <input type="file" id="histCamInput" accept="image/*" capture="environment" class="hidden" />
          </label>
          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
            🖼️ 相簿選圖（最多3張）
            <input type="file" id="histAlbumInput" accept="image/*" multiple class="hidden" />
          </label>
        </div>

        ${hg.photos.length ? `
          <div class="menu-thumb-grid">
            ${hg.photos.map((p, idx) => `
              <div class="menu-thumb">
                <img src="${p.dataUrl}" alt="景點照片 ${idx + 1}" />
                <button type="button" class="menu-thumb-del" data-del-hphoto="${idx}" aria-label="移除照片">✕</button>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${hasKey ? `
          <button type="button" class="btn btn-primary" id="runHistoryGuideBtn" ${hg.loading ? 'disabled' : ''}>
            ${hg.loading ? '✨ Gemini 正在翻閱紐西蘭史料（約 3–6 秒）…' : `✨ 開始歷史導覽（${hg.photos.length} 張照片）`}
          </button>
        ` : `
          <div class="alert-box alert-info" style="margin:0; font-size:12.5px;">
            💡 若已在「工具」填好免費 AI Studio API Key，這裡可直接原地辨識；沒填 Key 也能點下方按鈕用自己的 Gemini App。
          </div>
        `}

        <div class="menu-divider">或免 API Key 直接用自己的 Gemini App</div>

        <button type="button" class="btn btn-secondary btn-sm" id="copyHistPromptOpenGeminiBtn">
          📋 複製歷史導覽指令並開啟 Gemini App ↗
        </button>

        ${hg.errorText ? `<div class="lock-error">${esc(hg.errorText)}</div>` : ''}

        ${hg.resultText ? `
          <div class="menu-result-box">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-bottom:10px; padding-bottom:8px; border-bottom:1px solid var(--border);">
              <strong style="color:var(--accent); font-size:13.5px;">🏛️ 歷史導覽解說</strong>
              <div style="display:flex; gap:6px;">
                <button type="button" class="chip-btn menu-chip" id="speakHistoryBtn">${hg.speaking ? '⏹️ 停止朗讀' : '🔊 朗讀導覽'}</button>
                <button type="button" class="chip-btn" id="copyHistoryResultBtn">📋 複製</button>
              </div>
            </div>
            ${renderHistoryOutput(hg.resultText)}
          </div>
        ` : ''}

        ${hg.history.length ? `
          <details style="margin-top:4px;">
            <summary style="cursor:pointer; font-size:13px; font-weight:700; color:var(--text-muted);">
              🕘 最近導覽紀錄（${hg.history.length} 筆 · 離線可重看）
            </summary>
            <div style="margin-top:8px; display:flex; flex-direction:column; gap:8px;">
              ${hg.history.map((h, i) => `
                <div style="padding:10px 12px; border-radius:12px; background:var(--surface-subtle); font-size:13px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <strong>${esc(h.title)}</strong>
                    <div style="display:flex; gap:6px;">
                      <button type="button" class="chip-btn" data-load-hlog="${i}">查看</button>
                      <button type="button" class="chip-btn" data-del-hlog="${i}">✕</button>
                    </div>
                  </div>
                  <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">${esc(h.time)} · ${esc(h.location || h.model)}</div>
                </div>
              `).join('')}
            </div>
          </details>
        ` : ''}
      </div>
    `);

    const card = document.getElementById('modalCard');
    document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);

    const histModeTabs = document.getElementById('histModeTabs');
    if (histModeTabs) enableHorizontalDragAndWheel(histModeTabs);

    card?.querySelectorAll('[data-hist-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        hg.mode = btn.dataset.histMode;
        openHistoryGuideModal();
      });
    });

    document.getElementById('histLocInput')?.addEventListener('input', (e) => {
      hg.locationHint = e.target.value;
    });

    document.getElementById('histExtraInput')?.addEventListener('input', (e) => {
      hg.extraNote = e.target.value;
    });

    const handleHistFiles = async (fileList) => {
      const files = Array.from(fileList || []);
      if (!files.length) return;
      const remaining = Math.max(0, 3 - hg.photos.length);
      if (remaining === 0) {
        showToast('最多同時選取 3 張照片，請先刪除舊圖');
        return;
      }
      hg.errorText = '';
      showToast('正在壓縮最佳化照片…');
      for (const f of files.slice(0, remaining)) {
        try {
          const compressed = await compressImageToJpeg(f);
          hg.photos.push(compressed);
        } catch (err) {
          hg.errorText = err.message || '照片處理失敗';
        }
      }
      openHistoryGuideModal();
    };

    document.getElementById('histCamInput')?.addEventListener('change', (e) => handleHistFiles(e.target.files));
    document.getElementById('histAlbumInput')?.addEventListener('change', (e) => handleHistFiles(e.target.files));

    card?.querySelectorAll('[data-del-hphoto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        hg.photos.splice(Number(btn.dataset.delHphoto), 1);
        openHistoryGuideModal();
      });
    });

    document.getElementById('runHistoryGuideBtn')?.addEventListener('click', async () => {
      if (!hg.photos.length) {
        hg.errorText = '請先拍攝或選擇至少 1 張建築、街景或碑文照片！';
        openHistoryGuideModal();
        return;
      }
      if (!navigator.onLine) {
        hg.errorText = '目前處於離線狀態，無法呼叫 Gemini API（請待有訊號後再試，下方可離線重看過去導覽紀錄）。';
        openHistoryGuideModal();
        return;
      }
      stopHistorySpeech();
      hg.loading = true;
      hg.errorText = '';
      openHistoryGuideModal();

      try {
        const prompt = buildHistoryJsonPrompt(hg.mode, hg.locationHint, hg.extraNote);
        const text = await callGeminiMenuApi(state.geminiKey, state.geminiModel, prompt, hg.photos, true, HISTORY_RESPONSE_SCHEMA);
        hg.resultText = text;
        const parsed = parseHistoryJson(text);
        const title = parsed?.title || (hg.locationHint ? `${hg.locationHint} 歷史導覽` : '南島歷史導覽');
        hg.history.unshift({
          title,
          location: parsed?.location || hg.locationHint || '',
          time: new Date().toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
          model: state.geminiModel,
          text
        });
        hg.history = hg.history.slice(0, 10);
        saveJSON(STORAGE_KEYS.historyLog, hg.history);
      } catch (err) {
        hg.errorText = err.message || '辨識失敗，請稍後再試。';
      } finally {
        hg.loading = false;
        openHistoryGuideModal();
      }
    });

    document.getElementById('copyHistPromptOpenGeminiBtn')?.addEventListener('click', async () => {
      const prompt = buildHistoryPrompt(hg.mode, hg.locationHint, hg.extraNote);
      await copyText(prompt, '建築歷史導覽指令（請到 Gemini App 拍照＋貼上）');
      setTimeout(() => {
        window.open('https://gemini.google.com/app', '_blank', 'noopener');
      }, 350);
    });

    document.getElementById('speakHistoryBtn')?.addEventListener('click', () => {
      toggleHistorySpeech(hg.resultText);
    });

    document.getElementById('copyHistoryResultBtn')?.addEventListener('click', () => {
      copyText(formatHistoryPlainText(hg.resultText), '建築歷史導覽內容');
    });

    card?.querySelectorAll('[data-load-hlog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopHistorySpeech();
        const item = hg.history[Number(btn.dataset.loadHlog)];
        if (item) {
          hg.resultText = item.text;
          hg.errorText = '';
          openHistoryGuideModal();
        }
      });
    });

    card?.querySelectorAll('[data-del-hlog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        hg.history.splice(Number(btn.dataset.delHlog), 1);
        saveJSON(STORAGE_KEYS.historyLog, hg.history);
        openHistoryGuideModal();
      });
    });
  }

  /* ---------- Password Re-Encrypt Modal (Zero-Knowledge) ---------- */
  function evalPasswordStrength(pwd) {
    if (!pwd) return { color: 'var(--text-muted)', text: '建議至少 10 碼以上，混合英文大小寫＋數字／符號' };
    const hasLower = /[a-z]/.test(pwd);
    const hasUpper = /[A-Z]/.test(pwd);
    const hasDigit = /\d/.test(pwd);
    const hasSym = /[^a-zA-Z0-9]/.test(pwd);
    const types = [hasLower, hasUpper, hasDigit, hasSym].filter(Boolean).length;
    if (pwd.length < 8 || (pwd.length <= 8 && types === 1)) {
      return { color: 'var(--danger)', text: '🔴 密碼偏弱：容易被離線暴力猜出，建議改 10 碼以上英數混合' };
    }
    if (pwd.length >= 10 && types >= 3) {
      return { color: 'var(--ok)', text: '🟢 強密碼（搭配 60 萬次 PBKDF2 + AES-256，極難破解！）' };
    }
    if (pwd.length >= 12 && types >= 2) {
      return { color: 'var(--ok)', text: '🟢 強密碼（長度充足＋60 萬次 PBKDF2 保護）' };
    }
    return { color: 'var(--warm)', text: '🟡 中等強度：再多加幾碼英文大小寫或符號會更安全' };
  }

  function openPasswordEncryptModal() {
    openModal(`
      <div class="card-header">
        <div>
          <h3 class="card-title">🔑 設定／更改解鎖密碼</h3>
          <p class="card-subtitle">本機 AES-256-GCM + 60 萬次 PBKDF2 加密，密碼絕不外傳</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="closeModalBtn">關閉</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px; margin-top:8px;">
        <input type="password" id="newPwd1" class="input-field" placeholder="輸入新密碼（建議 10 碼以上大小寫英數）" autocomplete="new-password" />
        <div id="pwdStrengthHint" style="font-size:12px; font-weight:700; color:var(--text-muted); margin-top:-4px;">
          建議至少 10 碼以上，混合英文大小寫＋數字／符號
        </div>
        <input type="password" id="newPwd2" class="input-field" placeholder="再次輸入新密碼確認" autocomplete="new-password" />
        <button type="button" class="btn btn-primary" id="genEncBtn">產生高強度加密檔 trip-data.enc.json</button>
        <div id="encErr" class="lock-error hidden"></div>
        <div id="encResultWrap" class="hidden" style="display:flex; flex-direction:column; gap:8px; margin-top:4px;">
          <div class="alert-box alert-info" style="margin:0;">
            ✅ <strong>加密完成（60 萬次 PBKDF2 + AES-256）！</strong><br/>
            請點下方「複製密文 JSON」，再到 GitHub 專案打開 <code>trip-data.enc.json</code> → 點右上鉛筆編輯 → 全選覆蓋貼上 → Commit，等約 1 分鐘後回 App 重新輸入新密碼解鎖即可！
          </div>
          <textarea id="encOutput" class="code-output" readonly></textarea>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-primary btn-sm" id="copyEncBtn" style="flex:1;">📋 複製密文 JSON</button>
            <button type="button" class="btn btn-secondary btn-sm" id="downloadEncBtn" style="flex:1;">⬇️ 下載檔案</button>
          </div>
        </div>
      </div>
    `);

    document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);
    let lastJsonStr = '';

    document.getElementById('newPwd1')?.addEventListener('input', (e) => {
      const hint = document.getElementById('pwdStrengthHint');
      if (!hint) return;
      const st = evalPasswordStrength(e.target.value);
      hint.style.color = st.color;
      hint.textContent = st.text;
    });

    document.getElementById('genEncBtn')?.addEventListener('click', async () => {
      const p1 = document.getElementById('newPwd1').value;
      const p2 = document.getElementById('newPwd2').value;
      const errEl = document.getElementById('encErr');
      errEl.classList.add('hidden');

      if (!p1 || p1.length < 6) {
        errEl.textContent = '請輸入至少 6 碼以上的密碼（強烈建議 10 碼以上英數混合）。';
        errEl.classList.remove('hidden');
        return;
      }
      if (p1 !== p2) {
        errEl.textContent = '兩次輸入的密碼不一致，請重新確認。';
        errEl.classList.remove('hidden');
        return;
      }

      const btn = document.getElementById('genEncBtn');
      btn.disabled = true;
      btn.textContent = '本機 60 萬次 PBKDF2 + AES-256 加密中…';
      try {
        const encrypted = await CryptoVault.encryptObject(getTripForEncryption(), p1);
        lastJsonStr = JSON.stringify(encrypted, null, 2);
        document.getElementById('encOutput').value = lastJsonStr;
        document.getElementById('encResultWrap').classList.remove('hidden');
        showToast('高強度加密檔產生成功！');
      } catch (err) {
        errEl.textContent = '加密失敗：' + (err.message || err);
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = '產生高強度加密檔 trip-data.enc.json';
      }
    });

    document.getElementById('downloadEncBtn')?.addEventListener('click', () => {
      if (lastJsonStr) downloadFile('trip-data.enc.json', lastJsonStr, 'application/json');
    });

    document.getElementById('copyEncBtn')?.addEventListener('click', () => {
      if (lastJsonStr) copyText(lastJsonStr, '加密檔 JSON');
    });
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function enableHorizontalDragAndWheel(el, onScrollCallback) {
    if (!el) return;
    let isDown = false;
    let startX = 0;
    let startScrollLeft = 0;
    let dragged = false;

    el.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    }, { passive: false });

    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      isDown = true;
      dragged = false;
      el.dataset.wasDragged = '0';
      startX = e.pageX;
      startScrollLeft = el.scrollLeft;
      el.classList.add('dragging');
    });

    const stopDrag = () => {
      if (!isDown) return;
      isDown = false;
      el.classList.remove('dragging');
      if (dragged) {
        setTimeout(() => { el.dataset.wasDragged = '0'; }, 40);
      }
    };

    window.addEventListener('mouseup', stopDrag);
    el.addEventListener('mouseleave', stopDrag);

    el.addEventListener('mousemove', (e) => {
      if (!isDown) return;
      const dx = e.pageX - startX;
      if (Math.abs(dx) > 5) {
        dragged = true;
        el.dataset.wasDragged = '1';
      }
      if (dragged) {
        e.preventDefault();
        el.scrollLeft = startScrollLeft - dx;
      }
    });

    if (onScrollCallback) {
      el.addEventListener('scroll', onScrollCallback, { passive: true });
    }
  }

  function bindCopyButtons(container) {
    container.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', () => copyText(btn.dataset.copy, btn.dataset.copy));
    });
  }

  // Expose helper for standalone preview/encryptor wrapper
  window.__NZ_APP__ = {
    CryptoVault,
    openPasswordEncryptModal,
    applyTheme
  };

  document.addEventListener('DOMContentLoaded', initApp);
})();
