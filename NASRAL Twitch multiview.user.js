// ==UserScript==
// @name         NASRAL Twitch, Kick, VK - multiview
// @name:ru      НАСРАЛ твич, кик, вк - мультиокно
// @namespace    NASRAL
// @version      10.88
// @description  Multiview
// @description:ru   Мультиокно
// @author       Poradokss
// @match        https://www.twitch.tv/*
// @match        https://player.twitch.tv/*
// @match        https://kick.com/*
// @match        https://player.kick.com/*
// @match        https://live.vkvideo.ru/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=twitch.tv
// @run-at       document-start
// @license      MIT
// @grant        GM_xmlhttpRequest
// @connect      api.live.vkvideo.ru
// @connect      kick.com
// @connect      decapi.me
// @connect      api.ivr.fi
// @connect      ivr.fi
// @downloadURL https://update.greasyfork.org/scripts/608378/NASRAL%20Twitch%2C%20Kick%20-%20multiview.user.js
// @updateURL https://update.greasyfork.org/scripts/608378/NASRAL%20Twitch%2C%20Kick%20-%20multiview.meta.js
// ==/UserScript==

let w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window, d = document;
let $S = s => document.querySelector(s);
let $C = (tag, props = {}, styles = {}) => {
    const s = document.createElement(tag);
    Object.assign(s, props);
    Object.assign(s.style, styles);
    return s;
};

// ==========================================
// Кэш статусов (15 секунд)
// ==========================================
const statusCache = new Map();
const CACHE_TTL = 15000;

function getCachedStatus(key) {
    const entry = statusCache.get(key);
    if (entry && (Date.now() - entry.time < CACHE_TTL)) return entry.status;
    return null;
}

function setCachedStatus(key, status) {
    statusCache.set(key, { status, time: Date.now() });
}

// ==========================================
// Универсальный fetch с таймаутом (fallback)
// ==========================================
async function fetchWithTimeout(resource, options = {}, timeout = 4000) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);
    try {
        const response = await fetch(resource, { ...options, signal: controller.signal });
        clearTimeout(id);
        return response;
    } catch (e) {
        clearTimeout(id);
        throw e;
    }
}

// ==========================================
// GM_xmlhttpRequest для обхода CSP и CORS
// ==========================================
function gmFetch(url, headers = {}) {
    return new Promise((resolve, reject) => {
        if (typeof GM_xmlhttpRequest !== 'function') {
            fetchWithTimeout(url, { headers }).then(resolve).catch(reject);
            return;
        }
        GM_xmlhttpRequest({
            method: 'GET',
            url: url,
            headers: headers,
            timeout: 5000,
            onload: (res) => {
                resolve({
                    ok: res.status >= 200 && res.status < 300,
                    status: res.status,
                    json: () => Promise.resolve(JSON.parse(res.responseText)),
                    text: () => Promise.resolve(res.responseText)
                });
            },
            onerror: reject,
            ontimeout: reject
        });
    });
}

// ==========================================
// Логика внутри iframe (Twitch & Kick с защитой от сброса)
// ==========================================
if (location.hostname.includes('player.kick.com') || location.hostname.includes('player.twitch.tv')) {
    let desiredVolume = 1;

    function applyVolumeToVideo(video) {
        if (!video || video.tagName !== 'VIDEO') return;
        try {
            if (video.muted) video.muted = false;
            if (Math.abs(video.volume - desiredVolume) > 0.001) {
                video.volume = desiredVolume;
            }
        } catch (e) {}
    }

    function applyVolumeToAll() {
        document.querySelectorAll('video').forEach(applyVolumeToVideo);
    }

    document.addEventListener('volumechange', (e) => {
        const v = e.target;
        if (!v || v.tagName !== 'VIDEO') return;
        if (v.muted || Math.abs(v.volume - desiredVolume) > 0.001) {
            applyVolumeToVideo(v);
        }
    }, true);

    new MutationObserver((mutations) => {
        for (const m of mutations) {
            for (const node of m.addedNodes) {
                if (node.nodeType === 1 && (node.tagName === 'VIDEO' || node.querySelector?.('video'))) {
                    applyVolumeToAll();
                    return;
                }
            }
        }
    }).observe(document.documentElement, { childList: true, subtree: true });

    setInterval(applyVolumeToAll, 2500);

    window.addEventListener('message', (e) => {
        if (!e.data) return;
        if (e.data.type === 'setVolume') {
            const v = parseFloat(e.data.volume);
            if (!isNaN(v)) desiredVolume = Math.max(0, Math.min(1, v));
            applyVolumeToAll();
        }
        if (e.data.type === 'togglePlay') {
            const video = document.querySelector('video');
            if (video) video.paused ? video.play() : video.pause();
        }
    });

    applyVolumeToAll();
}

// ==========================================
// Парсер ссылок
// ==========================================
function parseStreamLink(raw) {
    try {
        const cleanRaw = raw.trim();
        const u = new URL(cleanRaw);

        if (u.hostname.includes('twitch.tv')) {
            const m = u.pathname.match(/^\/videos\/(\d+)/);
            if (m) return { platform: 'twitch', type: 'video', id: 'v' + m[1], name: m[1], url: cleanRaw, embedUrl: `https://player.twitch.tv/?video=${m[1]}&parent=${location.hostname}&muted=false&autoplay=true` };
            const ch = u.pathname.split('/').filter(Boolean)[0];
            if (ch && ch !== 'directory') return { platform: 'twitch', type: 'channel', id: ch, name: ch, url: cleanRaw, embedUrl: `https://player.twitch.tv/?channel=${ch}&parent=${location.hostname}&muted=false&autoplay=true` };
        }

        if (u.hostname.includes('kick.com')) {
            const ch = u.pathname.split('/').filter(Boolean)[0];
            if (ch) return { platform: 'kick', type: 'channel', id: ch, name: ch, url: cleanRaw, embedUrl: `https://player.kick.com/${ch}?muted=false&autoplay=true` };
        }

        if (u.hostname.includes('live.vkvideo.ru') || u.hostname.includes('vkvideo.ru')) {
            if (u.pathname.startsWith('/app/embed/')) {
                const embCh = u.pathname.split('/').filter(Boolean)[2] || 'vk';
                return { platform: 'vk', type: 'embed', id: embCh, name: embCh, url: cleanRaw, embedUrl: cleanRaw };
            }
            const ch = u.pathname.split('/').filter(Boolean)[0];
            if (ch && !['app', 'video_ext.php'].includes(ch)) {
                return {
                    platform: 'vk',
                    type: 'channel',
                    id: ch,
                    name: ch,
                    url: cleanRaw,
                    embedUrl: `https://live.vkvideo.ru/app/embed/${ch}?autoplay=true&muted=false&stream_btn=false`
                };
            }
        }

        return { platform: 'external', type: 'embed', id: u.hostname, name: u.hostname, url: cleanRaw, embedUrl: cleanRaw };
    } catch (e) {}
    return null;
}

// ==========================================
// Проверка онлайн-статуса
// ==========================================
async function checkStreamLiveStatus(info) {
    if (!info) return false;
    const cacheKey = `${info.platform}:${info.name}`;
    const cached = getCachedStatus(cacheKey);
    if (cached !== null) return cached;

    if (info.type === 'video') {
        setCachedStatus(cacheKey, true);
        return true;
    }

    let result = false;
    if (info.platform === 'kick') {
        try {
            const res = await gmFetch(`https://kick.com/api/v2/channels/${info.name}`);
            const data = await res.json();
            result = Boolean(data?.livestream);
        } catch (e) {}
    } else if (info.platform === 'twitch') {
        try {
            const res = await gmFetch(`https://api.ivr.fi/v2/twitch/user?login=${info.name}`);
            const data = await res.json();
            result = Boolean(data && data[0] && data[0].stream !== null);
        } catch (e) {
            try {
                const res = await gmFetch(`https://decapi.me/twitch/uptime/${info.name}`);
                const text = await res.text();
                result = Boolean(text && !/offline|does not exist|not found|error/i.test(text));
            } catch (err) {}
        }
    } else if (info.platform === 'vk') {
        try {
            const res = await gmFetch(`https://api.live.vkvideo.ru/v1/blog/${info.name}/public_video_stream`, {
                'Origin': 'https://live.vkvideo.ru',
                'Referer': 'https://live.vkvideo.ru/',
                'X-App': 'streams_web'
            });
            if (res.ok) {
                const data = await res.json();
                result = Boolean(data?.is_live || data?.isOnline || data?.live || data?.live === 1 || data?.stream?.is_live || data?.stream?.isOnline || data?.live_status === 'started' || data?.data?.is_live);
            }
        } catch (e) {}
    } else {
        result = true;
    }

    setCachedStatus(cacheKey, result);
    return result;
}

// ==========================================
// Страница Multi View
// ==========================================
function buildStandaloneMultiView() {
    if (!d.body) {
        d.documentElement.innerHTML = '<body></body>';
    } else {
        d.body.innerHTML = '';
    }

    Object.assign(d.body.style, { background: '#18181b', margin: '0', overflowY: 'auto', fontFamily: 'Inter, sans-serif' });

    let links = [];
    try { links = JSON.parse(localStorage.getItem('grmp_mv_streams') || '[]'); } catch (e) {}

    const savedGrid = localStorage.getItem('grmp_grid') || 'Auto';
    const gridClass = savedGrid === 'Auto' ? 'grid-auto' : 'grid-' + savedGrid.toLowerCase();

    const header = $C('div', {}, {
        position: 'fixed', top: '0', left: '0', right: '0', height: '36px',
        background: '#18181b', borderBottom: '1px solid #2a2a2d', display: 'flex',
        alignItems: 'center', padding: '0 10px', gap: '8px', zIndex: '1000'
    });

    const input = $C('input', { placeholder: 'Добавить стрим (URL)' }, {
        width: '180px', height: '24px', padding: '0 8px', boxSizing: 'border-box', borderRadius: '4px',
        border: '1px solid #444', background: '#222', color: '#fff', outline: 'none', fontSize: '12px'
    });

    const btnStyle = {
        height: '24px', padding: '0 10px', borderRadius: '4px', border: 'none',
        cursor: 'pointer', fontSize: '12px', fontWeight: 'bold', display: 'flex',
        alignItems: 'center', justifyContent: 'center', flexShrink: 0
    };

    const addBtn = $C('button', { innerText: '+' }, { ...btnStyle, background: '#9147ff', color: '#fff', fontSize: '18px', padding: '0 8px', lineHeight: '1' });
    const listBtn = $C('button', { innerText: 'Списком' }, { ...btnStyle, background: '#2a2a2d', color: '#fff', border: '1px solid #444' });
    const activeListBtn = $C('button', { innerText: 'Активные' }, { ...btnStyle, background: '#2a2a2d', color: '#fff', border: '1px solid #444' });

    const eventIconBtn = $C('a', { href: 'https://nasral.pro/', target: '_blank', title: 'Главный сайт эвента NASRAL' }, {
        ...btnStyle, background: '#0d6efd', color: '#fff', textDecoration: 'none', display: 'inline-flex', gap: '4px', alignItems: 'center'
    });
    eventIconBtn.innerHTML = '❄️ Эвент';

    const nasralBtn = $C('button', { innerText: 'УЧАСТНИКИ', title: 'Запустить стримеров' }, {
        ...btnStyle, background: '#e91916', color: '#fff', fontWeight: '900', letterSpacing: '0.5px'
    });

    const nasralStreams = [
        "https://www.twitch.tv/mistafaker", "https://kick.com/maddyson",
        [ "https://www.twitch.tv/Dawgonosik", "https://kick.com/Dawgonosik" ],
        [ "https://kick.com/vjlinktopgamer", "https://www.twitch.tv/vjlinktopgamer" ],
        "https://kick.com/gladvalakaspwnz", "https://www.twitch.tv/viktorzu",
        [ "https://www.twitch.tv/charmy_games", "https://kick.com/charmy-games", "https://live.vkvideo.ru/charmygames" ],
        [ "https://www.twitch.tv/melharucos", "https://live.vkvideo.ru/melharucos" ],
        "https://www.twitch.tv/lasqa", "https://www.twitch.tv/karmikkoala",
        "https://www.twitch.tv/nenormova", "https://kick.com/ozon689games3",
        "https://www.twitch.tv/praden",
        [ "https://www.twitch.tv/arrowwoods", "https://live.vkvideo.ru/arrowwoods" ],
        [ "https://www.twitch.tv/alinarinrin", "https://kick.com/AlinaRin", "https://live.vkvideo.ru/alinarinrin" ],
        "https://www.twitch.tv/dunduk"
    ];

    nasralBtn.addEventListener('click', async () => {
        nasralBtn.innerText = '⏳';
        nasralBtn.disabled = true;
        const currentUrls = Array.from(container.querySelectorAll('.grmp-mv-window')).map(win => win.dataset.url);

        const tasks = nasralStreams.map(async (item) => {
            for (const rawUrl of (Array.isArray(item) ? item : [item])) {
                const info = parseStreamLink(rawUrl);
                if (info && await checkStreamLiveStatus(info)) return rawUrl;
            }
            return null;
        });

        (await Promise.all(tasks)).filter(Boolean).forEach(url => {
            if (!currentUrls.includes(url)) createWindow(url);
        });

        updateStorage();
        updateActiveList();
        nasralBtn.innerText = 'УЧАСТНИКИ';
        nasralBtn.disabled = false;
    });

    const makeRefreshBtn = (text, bg, platform) => {
        const btn = $C('button', { innerText: text }, { ...btnStyle, background: bg, color: '#fff' });
        btn.addEventListener('click', () => {
            container.querySelectorAll('.grmp-mv-window').forEach(win => {
                if (win.dataset.platform === platform) {
                    const iframe = win.querySelector('iframe');
                    if (iframe) { iframe.src = iframe.src; applyVolumeToWindow(win); }
                }
            });
        });
        return btn;
    };

    const refreshKickBtn = makeRefreshBtn('🔄 КИК', '#198754', 'kick');
    const refreshTwitchBtn = makeRefreshBtn('🔄 Твич', '#772ce8', 'twitch');
    const refreshVkBtn = makeRefreshBtn('🔄 ВК', '#0077ff', 'vk');

    const closeOfflineTopBtn = $C('button', { innerText: '🗑️ Оффлайн' }, { ...btnStyle, background: '#e55353', color: '#fff' });
    closeOfflineTopBtn.addEventListener('click', () => {
        container.querySelectorAll('.grmp-mv-window').forEach(win => {
            if (win.dataset.status === 'offline') {
                if (focusedWindow === win) removeFocus();
                win.remove();
            }
        });
        updateStorage(); updateActiveList();
    });

    const settingsBtn = $C('button', { innerText: '⚙️ Настройки' }, { ...btnStyle, background: '#2a2a2d', color: '#fff', border: '1px solid #444' });

    const gridSelect = $C('select', {}, {
        height: '24px', background: '#333', color: '#ccc', border: '1px solid #444',
        borderRadius: '4px', fontSize: '12px', cursor: 'pointer', outline: 'none'
    });
    ['Auto', '2x2', '3x3', '4x4', '5x5'].forEach(g => gridSelect.appendChild($C('option', { value: g, innerText: g })));
    gridSelect.value = savedGrid;

    const masterVolWrap = $C('div', {}, { display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '5px', color: '#ccc', fontSize: '12px' });
    const muteIcon = $C('span', { innerText: '🔊', title: 'Вкл/Выкл звук' }, { cursor: 'pointer', userSelect: 'none', fontSize: '14px' });
    masterVolWrap.appendChild(muteIcon);

    const masterVolSlider = $C('input', { type: 'range', min: '0', max: '1', step: '0.01', value: '1' }, { width: '50px', cursor: 'pointer', accentColor: '#9147ff' });
    masterVolWrap.appendChild(masterVolSlider);

    const masterVolText = $C('span', { innerText: '100%' }, { fontSize: '11px', minWidth: '28px', textAlign: 'right' });
    masterVolWrap.appendChild(masterVolText);

    let lastMasterVolume = '1';
    function applyMasterVolume() {
        const val = parseFloat(masterVolSlider.value);
        muteIcon.innerText = val === 0 ? '🔇' : '🔊';
        masterVolText.innerText = Math.round(val * 100) + '%';
        container.querySelectorAll('.grmp-mv-window').forEach(win => applyVolumeToWindow(win));
    }

    function applyVolumeToWindow(win) {
        if (win.dataset.platform === 'vk') return;
        const iframe = win.querySelector('iframe');
        const slider = win.querySelector('.grmp-vol-container input[type="range"]');
        if (!iframe || !slider) return;

        const vol = (win.dataset.muted === 'true') ? 0 : (parseFloat(slider.value) * (win === focusedWindow ? 1 : parseFloat(masterVolSlider.value)));
        const finalVol = (isFocusMuteActive && focusedWindow && win !== focusedWindow) ? 0 : vol;

        try {
            iframe.contentWindow.postMessage({ type: 'setVolume', volume: finalVol }, '*');
        } catch (e) {}
    }

    muteIcon.addEventListener('click', () => {
        if (masterVolSlider.value !== '0') { lastMasterVolume = masterVolSlider.value; masterVolSlider.value = '0'; }
        else { masterVolSlider.value = lastMasterVolume > 0 ? lastMasterVolume : '1'; }
        applyMasterVolume();
    });
    masterVolSlider.addEventListener('input', applyMasterVolume);

    const clearBtn = $C('button', { innerText: 'Очистить' }, { ...btnStyle, background: '#e55353', color: '#fff' });
    const closeBtn = $C('button', { innerText: 'Закрыть' }, { ...btnStyle, background: '#444', color: '#fff' });

    let isNasralEnabled = localStorage.getItem('grmp_nasral_btn') === 'true';
    let isRefreshKickEnabled = localStorage.getItem('grmp_ref_kick') === 'true';
    let isRefreshTwitchEnabled = localStorage.getItem('grmp_ref_twitch') === 'true';
    let isRefreshVkEnabled = localStorage.getItem('grmp_ref_vk') === 'true';
    let isCloseOfflineBtnEnabled = localStorage.getItem('grmp_close_offline_btn') === 'true';
    let isEventBtnEnabled = localStorage.getItem('grmp_event_btn') !== 'false';
    let isClearBtnEnabled = localStorage.getItem('grmp_clear_btn') !== 'false';
    let isFocusZoomEnabled = localStorage.getItem('grmp_focus_zoom') !== 'false';
    let isFullscreenChatEnabled = JSON.parse(localStorage.getItem('grmp_fs_chat') || 'false');
    let isFocusMuteActive = JSON.parse(localStorage.getItem('grmp_focus_mute') || 'false');

    function rebuildHeader() {
        header.innerHTML = '';
        header.append(input, addBtn, listBtn, activeListBtn);
        if (isEventBtnEnabled) header.appendChild(eventIconBtn);
        if (isNasralEnabled) header.appendChild(nasralBtn);
        if (isRefreshKickEnabled) header.appendChild(refreshKickBtn);
        if (isRefreshTwitchEnabled) header.appendChild(refreshTwitchBtn);
        if (isRefreshVkEnabled) header.appendChild(refreshVkBtn);
        if (isCloseOfflineBtnEnabled) header.appendChild(closeOfflineTopBtn);
        header.append(gridSelect, masterVolWrap);

        const rightGroup = $C('div', {}, { display: 'flex', alignItems: 'center', gap: '8px', marginLeft: 'auto' });
        if (isClearBtnEnabled) rightGroup.appendChild(clearBtn);
        rightGroup.append(settingsBtn, closeBtn);
        header.appendChild(rightGroup);
    }
    d.body.appendChild(header);

    const settingsPanel = $C('div', {}, {
        display: 'none', position: 'fixed', top: '42px', width: '310px',
        background: '#222', border: '1px solid #444', borderRadius: '8px',
        flexDirection: 'column', padding: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.5)', zIndex: '5000',
        color: '#fff', fontSize: '12px', gap: '10px'
    });

    const createCheckbox = (text, val, cb) => {
        const lbl = $C('label', {}, { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' });
        const chk = $C('input', { type: 'checkbox', checked: val }, { cursor: 'pointer' });
        chk.addEventListener('change', () => cb(chk.checked));
        lbl.append(chk, $C('span', { innerText: text }));
        return lbl;
    };

    const sectionTitle = (text) => {
        return $C('div', { innerText: text }, { fontWeight: 'bold', color: '#9147ff', marginTop: '6px', borderBottom: '1px solid #333', paddingBottom: '3px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' });
    };

    settingsPanel.append(
        sectionTitle('Основные настройки'),
        createCheckbox('Заглушать остальные окна при увеличении', isFocusMuteActive, v => { isFocusMuteActive = v; localStorage.setItem('grmp_focus_mute', v); }),
        createCheckbox('Чат в полноэкранном режиме', isFullscreenChatEnabled, v => { isFullscreenChatEnabled = v; localStorage.setItem('grmp_fs_chat', v); }),
        createCheckbox('Увеличение по клику (Фулскрин)', isFocusZoomEnabled, v => {
            isFocusZoomEnabled = v;
            localStorage.setItem('grmp_focus_zoom', v);
            container.querySelectorAll('.grmp-focus-overlay').forEach(el => el.style.pointerEvents = v ? 'auto' : 'none');
        }),
        sectionTitle('Кнопки'),
        createCheckbox('Эвент (nasral.pro)', isEventBtnEnabled, v => { isEventBtnEnabled = v; localStorage.setItem('grmp_event_btn', v); rebuildHeader(); }),
        createCheckbox('Участники NASRAL', isNasralEnabled, v => { isNasralEnabled = v; localStorage.setItem('grmp_nasral_btn', v); rebuildHeader(); }),
        createCheckbox('Обновление КИК', isRefreshKickEnabled, v => { isRefreshKickEnabled = v; localStorage.setItem('grmp_ref_kick', v); rebuildHeader(); }),
        createCheckbox('Обновление Твич', isRefreshTwitchEnabled, v => { isRefreshTwitchEnabled = v; localStorage.setItem('grmp_ref_twitch', v); rebuildHeader(); }),
        createCheckbox('Обновление ВК', isRefreshVkEnabled, v => { isRefreshVkEnabled = v; localStorage.setItem('grmp_ref_vk', v); rebuildHeader(); }),
        createCheckbox('Закрытие оффлайна', isCloseOfflineBtnEnabled, v => { isCloseOfflineBtnEnabled = v; localStorage.setItem('grmp_close_offline_btn', v); rebuildHeader(); }),
        createCheckbox('Очистить', isClearBtnEnabled, v => { isClearBtnEnabled = v; localStorage.setItem('grmp_clear_btn', v); rebuildHeader(); })
    );
    d.body.appendChild(settingsPanel);
    rebuildHeader();

    const activeListPanel = $C('div', {}, {
        display: 'none', position: 'fixed', top: '42px', right: '20px', width: '340px',
        maxHeight: 'calc(100vh - 60px)', overflowY: 'auto', background: '#222',
        border: '1px solid #444', borderRadius: '8px', flexDirection: 'column', boxShadow: '0 4px 12px rgba(0,0,0,0.5)', zIndex: '5000'
    });
    d.body.appendChild(activeListPanel);

    const container = $C('div', { className: `grid-mode ${gridClass}` }, { paddingTop: '36px', minHeight: '100vh', boxSizing: 'border-box', position: 'relative' });
    d.body.appendChild(container);

    const fsChatContainer = $C('div', {}, {
        display: 'none', position: 'fixed', top: '2vh', right: '5px', width: '395px', height: '96vh',
        background: '#0f0f13', zIndex: '2147483647', borderRadius: '8px', overflow: 'hidden', border: '1px solid #2a2a2d'
    });
    d.body.appendChild(fsChatContainer);

    const listModal = $C('div', {}, { position: 'fixed', inset: '0', background: 'rgba(0,0,0,0.8)', display: 'none', alignItems: 'center', justifyContent: 'center', zIndex: '10000' });
    const listModalContent = $C('div', {}, { background: '#222', padding: '20px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '10px', width: '500px' });
    const listTextarea = $C('textarea', { placeholder: 'Ссылки (каждую с новой строки)' }, { width: '100%', height: '65vh', background: '#111', color: '#fff', border: '1px solid #444', borderRadius: '4px', padding: '8px', boxSizing: 'border-box', resize: 'vertical' });
    const listBtnRow = $C('div', {}, { display: 'flex', gap: '10px', justifyContent: 'flex-end' });
    const listCancelBtn = $C('button', { innerText: 'Отмена' }, { padding: '8px 16px', background: '#444', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' });
    const listAddBtn = $C('button', { innerText: 'Добавить всё' }, { padding: '8px 16px', background: '#9147ff', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' });
    listBtnRow.append(listCancelBtn, listAddBtn);
    listModalContent.append($C('div', { innerText: 'Добавить списком' }, { color: '#fff', fontWeight: 'bold' }), listTextarea, listBtnRow);
    listModal.appendChild(listModalContent);
    d.body.appendChild(listModal);

    listModal.addEventListener('click', (e) => {
        if (e.target === listModal) listModal.style.display = 'none';
    });

    let focusedWindow = null;
    let backdrop = null;
    let kickChatWindows = {};

    function updateStorage() {
        const urls = Array.from(container.querySelectorAll('.grmp-mv-window')).map(win => win.dataset.url).filter(Boolean);
        localStorage.setItem('grmp_mv_streams', JSON.stringify(urls));
    }

    async function updateActiveList() {
        activeListPanel.innerHTML = '';
        const wins = container.querySelectorAll('.grmp-mv-window');
        if (wins.length === 0) {
            activeListPanel.appendChild($C('div', { innerText: 'Нет активных окон' }, { padding: '10px', color: '#666', fontSize: '12px', textAlign: 'center' }));
            return;
        }

        const topRow = $C('div', {}, { display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '8px 10px 4px 10px', gap: '8px' });
        
        let onlineCount = 0;
        wins.forEach(w => { if (w.dataset.status === 'online') onlineCount++; });
        
        const counterSpan = $C('span', { innerText: `🟢 Онлайн: ${onlineCount} / ${wins.length}` }, { color: '#2ecc71', fontWeight: 'bold', fontSize: '12px' });
        
        const closeOfflineBtn = $C('button', { innerText: '🗑️ Закрыть оффлайн' }, { padding: '5px 10px', background: '#e55353', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '11px' });
        closeOfflineBtn.onclick = () => {
            wins.forEach(win => { if (win.dataset.status === 'offline') { if (focusedWindow === win) removeFocus(); win.remove(); } });
            updateStorage(); updateActiveList();
        };

        topRow.append(counterSpan, closeOfflineBtn);
        activeListPanel.appendChild(topRow);

        wins.forEach(win => {
            const iframe = win.querySelector('iframe');
            const winSlider = win.querySelector('.grmp-vol-container input[type="range"]');
            const streamInfo = parseStreamLink(win.dataset.url);
            const winId = win.dataset.wid;

            const item = $C('div', {}, { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderBottom: '1px solid #333', color: '#ccc', fontSize: '12px', gap: '8px' });
            const statusDot = $C('span', { innerText: '●' }, { color: win.dataset.status === 'online' ? '#2ecc71' : win.dataset.status === 'offline' ? '#e55353' : '#666' });
            const titleSpan = $C('span', { innerText: win.dataset.title }, { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer', color: '#efeff1', flex: '1' });
            titleSpan.onclick = () => streamInfo?.url && window.open(streamInfo.url, '_blank');

            checkStreamLiveStatus(streamInfo).then(isLive => {
                win.dataset.status = isLive ? 'online' : 'offline';
                statusDot.style.color = isLive ? '#2ecc71' : '#e55353';
                let curOnline = 0;
                container.querySelectorAll('.grmp-mv-window').forEach(w => { if (w.dataset.status === 'online') curOnline++; });
                counterSpan.innerText = `🟢 Онлайн: ${curOnline} / ${container.querySelectorAll('.grmp-mv-window').length}`;
            });

            const actions = $C('div', {}, { display: 'flex', gap: '6px', alignItems: 'center' });
            if (win.dataset.platform !== 'vk') {
                const listVolSlider = $C('input', { type: 'range', min: '0', max: '1', step: '0.01', value: winSlider ? winSlider.value : '1' }, { width: '55px', cursor: 'pointer' });
                listVolSlider.dataset.wid = winId;
                listVolSlider.oninput = e => {
                    const val = parseFloat(e.target.value);
                    if (winSlider) winSlider.value = val;
                    win.dataset.muted = val === 0 ? 'true' : 'false';
                    const muteBtn = win.querySelector('.grmp-win-mute-btn');
                    if (muteBtn) muteBtn.innerText = val === 0 ? '🔇' : '🔊';
                    applyVolumeToWindow(win);
                };
                actions.appendChild(listVolSlider);
            }

            const refBtn = $C('button', { innerText: '🔄' }, { background: 'transparent', border: 'none', color: '#ccc', cursor: 'pointer' });
            refBtn.onclick = () => { if (iframe) { iframe.src = iframe.src; applyVolumeToWindow(win); } };

            const delBtn = $C('button', { innerText: '✕' }, { background: 'transparent', border: 'none', color: '#ff5555', cursor: 'pointer', fontWeight: 'bold' });
            delBtn.onclick = () => {
                if (focusedWindow === win) removeFocus();
                if (kickChatWindows[winId] && !kickChatWindows[winId].closed) kickChatWindows[winId].close();
                delete kickChatWindows[winId];
                win.remove(); updateStorage(); updateActiveList();
            };

            actions.append(refBtn, delBtn);
            item.append(statusDot, titleSpan, actions);
            activeListPanel.appendChild(item);
        });
    }

    if (!d.getElementById('grmp-mv-styles')) {
        const style = $C('style', { id: 'grmp-mv-styles' }, {});
        style.textContent = `
            .grid-mode { display: grid; gap: 2px; align-content: start; align-items: start; width: 100%; }
            .grid-auto { grid-template-columns: repeat(auto-fill, minmax(400px, 1fr)); }
            .grid-2x2 { grid-template-columns: repeat(2, 1fr); }
            .grid-3x3 { grid-template-columns: repeat(3, 1fr); }
            .grid-4x4 { grid-template-columns: repeat(4, 1fr); }
            .grid-5x5 { grid-template-columns: repeat(5, 1fr); }
            .grmp-mv-window { background: #000; overflow: hidden; box-sizing: border-box; display: flex; flex-direction: column; position: relative; width: 100% !important; height: auto !important; aspect-ratio: 16/9; cursor: grab; }
            .grmp-mv-window:active { cursor: grabbing; }
            .grmp-mv-window.dragging { opacity: 0.4; border: 2px dashed #9147ff; }
            .grmp-mv-window.drag-over { border-top: 4px solid #9147ff; }
            .grmp-mv-window.focused { position: fixed !important; top: 2vh !important; left: 2vw !important; width: 96vw !important; height: 96vh !important; z-index: 2147483647 !important; aspect-ratio: auto; cursor: default; }
            .grmp-mv-window.focused.with-chat, .grmp-mv-window.focused.with-chat-kick { width: calc(96vw - 410px) !important; }
            .grmp-top-controls { position: absolute; top: 6px; left: 8px; right: 8px; display: flex; justify-content: space-between; z-index: 20; opacity: 0; transition: opacity 0.2s; pointer-events: none; }
            .grmp-mv-window:hover:not(.focused) .grmp-top-controls { opacity: 1; pointer-events: auto; }
            .grmp-mv-window.focused .grmp-top-controls { display: none !important; }
            .grmp-icon-btn { background: transparent; border: none; color: #fff; cursor: pointer; padding: 4px; font-size: 14px; pointer-events: auto; }
            .grmp-vol-container { position: absolute; bottom: 10px; left: 10px; z-index: 20; display: flex; align-items: center; gap: 6px; opacity: 0; transition: opacity 0.2s; background: rgba(0,0,0,0.6); padding: 4px 8px; border-radius: 4px; pointer-events: auto; }
            .grmp-mv-window:hover .grmp-vol-container, .grmp-mv-window.focused .grmp-vol-container { opacity: 1; }
            input[type="range"] { width: 70px; height: 4px; cursor: pointer; accent-color: #9147ff; background: #555; border-radius: 2px; outline: none; appearance: none; }
            input[type="range"]::-webkit-slider-thumb { appearance: none; width: 12px; height: 12px; border-radius: 50%; background: #fff; cursor: pointer; }
            .grmp-play-btn, .grmp-win-mute-btn, .grmp-chat-toggle-btn { background: transparent; border: none; color: #fff; cursor: pointer; font-size: 14px; padding: 0; user-select: none; }
            .grmp-focus-overlay { position: absolute; inset: 0; background: transparent; z-index: 10; cursor: pointer; }
            .grmp-focus-overlay.vk-overlay { bottom: 50px; }
            .grmp-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.85); z-index: 2147483646; }
        `;
        d.head.appendChild(style);
    }

    function removeFocus() {
        if (focusedWindow) {
            const winId = focusedWindow.dataset.wid;
            if (kickChatWindows[winId] && !kickChatWindows[winId].closed) kickChatWindows[winId].close();
            delete kickChatWindows[winId];
            focusedWindow.classList.remove('focused', 'with-chat', 'with-chat-kick');
            const prevFocused = focusedWindow;
            focusedWindow = null;
            applyVolumeToWindow(prevFocused);
        }
        if (backdrop) { backdrop.remove(); backdrop = null; }
        closeChat();
        applyMasterVolume();
    }

    function closeChat() {
        fsChatContainer.style.display = 'none';
        fsChatContainer.innerHTML = '';
        Object.keys(kickChatWindows).forEach(winId => {
            if (kickChatWindows[winId] && !kickChatWindows[winId].closed) kickChatWindows[winId].close();
            delete kickChatWindows[winId];
        });
        container.querySelectorAll('.grmp-mv-window').forEach(w => w.classList.remove('with-chat', 'with-chat-kick'));
    }

    function toggleChatForWindow(win) {
        const platform = win.dataset.platform;
        const channel = win.dataset.channel;
        const winId = win.dataset.wid;

        if (platform === 'twitch') {
            if (fsChatContainer.style.display === 'block') {
                closeChat();
            } else {
                win.classList.add('with-chat');
                fsChatContainer.innerHTML = '';
                const chatIframe = $C('iframe', {
                    src: `https://www.twitch.tv/embed/${encodeURIComponent(channel)}/chat?parent=${location.hostname}&darkpopout`,
                    frameborder: '0',
                    width: '100%',
                    height: '100%'
                });
                fsChatContainer.appendChild(chatIframe);
                fsChatContainer.style.display = 'block';
            }
        } else if (platform === 'kick') {
            if (kickChatWindows[winId] && !kickChatWindows[winId].closed) {
                kickChatWindows[winId].close();
                delete kickChatWindows[winId];
                win.classList.remove('with-chat-kick');
            } else {
                win.classList.add('with-chat-kick');
                const pWidth = 400;
                const pHeight = Math.round(window.innerHeight * 0.90);
                const pTop = Math.round((window.screenY ?? 0) + (window.outerHeight - window.innerHeight) + (window.innerHeight * 0.06));
                const pLeft = Math.round((window.screenX ?? 0) + window.outerWidth - pWidth - 15);

                kickChatWindows[winId] = window.open(
                    `https://kick.com/popout/${encodeURIComponent(channel)}/chat`,
                    `kick_chat_${channel}`,
                    `width=${pWidth},height=${pHeight},left=${pLeft},top=${pTop},resizable,scrollbars=yes`
                );
            }
        }
    }

    function setFocused(win) {
        if (!isFocusZoomEnabled) return;
        if (focusedWindow && focusedWindow !== win) removeFocus();
        focusedWindow = win;
        win.classList.add('focused');
        if (isFullscreenChatEnabled) toggleChatForWindow(win);
        applyVolumeToWindow(win);

        if (!backdrop) {
            backdrop = $C('div', { className: 'grmp-backdrop' });
            backdrop.onclick = () => removeFocus();
            d.body.appendChild(backdrop);
        }

        if (isFocusMuteActive) container.querySelectorAll('.grmp-mv-window').forEach(w => applyVolumeToWindow(w));
    }

    function createWindow(url) {
        const info = parseStreamLink(url);
        if (!info) return null;

        const exists = Array.from(container.querySelectorAll('.grmp-mv-window')).some(w => w.dataset.url === url);
        if (exists) return null;

        const winId = 'win_' + Math.random().toString(36).substr(2, 9);
        const wrapper = $C('div', { className: 'grmp-mv-window' }, { draggable: 'true' });
        wrapper.dataset.url = url;
        wrapper.dataset.platform = info.platform;
        wrapper.dataset.channel = info.name;
        wrapper.dataset.wid = winId;
        wrapper.dataset.muted = 'false';
        wrapper.dataset.status = 'unknown';
        wrapper.dataset.title = (info.platform === 'kick' ? '🟢 [KICK] ' : info.platform === 'twitch' ? '🟣 [TW] ' : info.platform === 'vk' ? '🔵 [VK] ' : '🌐 [WEB] ') + info.id;

        let draggedItem = null;

        wrapper.addEventListener('dragstart', (e) => {
            if (wrapper.classList.contains('focused')) {
                e.preventDefault();
                return;
            }
            draggedItem = wrapper;
            e.dataTransfer.effectAllowed = 'move';
            setTimeout(() => wrapper.classList.add('dragging'), 0);
        });

        wrapper.addEventListener('dragend', () => {
            wrapper.classList.remove('dragging');
            container.querySelectorAll('.grmp-mv-window').forEach(w => w.classList.remove('drag-over'));
            draggedItem = null;
            updateStorage();
            updateActiveList();
        });

        wrapper.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
        });

        wrapper.addEventListener('dragenter', (e) => {
            e.preventDefault();
            if (draggedItem && draggedItem !== wrapper) {
                wrapper.classList.add('drag-over');
            }
        });

        wrapper.addEventListener('dragleave', () => {
            wrapper.classList.remove('drag-over');
        });

        wrapper.addEventListener('drop', (e) => {
            e.preventDefault();
            wrapper.classList.remove('drag-over');
            if (draggedItem && draggedItem !== wrapper) {
                const allWindows = Array.from(container.querySelectorAll('.grmp-mv-window'));
                const draggedIdx = allWindows.indexOf(draggedItem);
                const targetIdx = allWindows.indexOf(wrapper);

                if (draggedIdx < targetIdx) {
                    container.insertBefore(draggedItem, wrapper.nextSibling);
                } else {
                    container.insertBefore(draggedItem, wrapper);
                }
            }
        });

        checkStreamLiveStatus(info).then(isLive => {
            wrapper.dataset.status = isLive ? 'online' : 'offline';
        });

        const iframe = $C('iframe', { src: info.embedUrl, frameborder: '0', allowfullscreen: 'true', scrolling: 'no', allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture' }, { width: '100%', height: '100%', border: '0', flex: '1' });
        wrapper.appendChild(iframe);

        iframe.onload = () => {
            setTimeout(() => applyVolumeToWindow(wrapper), 500);
            if (info.platform === 'kick') setTimeout(() => applyVolumeToWindow(wrapper), 1500);
        };

        const topControls = $C('div', { className: 'grmp-top-controls' });
        const refreshBtn = $C('button', { className: 'grmp-icon-btn', innerText: '🔄' });
        refreshBtn.onclick = e => { e.stopPropagation(); iframe.src = iframe.src; applyVolumeToWindow(wrapper); };

        const closeBtn = $C('button', { className: 'grmp-icon-btn', innerText: '✕' }, { color: '#ff5555' });
        closeBtn.onclick = e => {
            e.stopPropagation();
            if (focusedWindow === wrapper) removeFocus();
            if (kickChatWindows[winId] && !kickChatWindows[winId].closed) kickChatWindows[winId].close();
            delete kickChatWindows[winId];
            wrapper.remove(); updateStorage(); updateActiveList();
        };
        topControls.append(refreshBtn, closeBtn);
        wrapper.appendChild(topControls);

        if (info.platform !== 'vk') {
            const volContainer = $C('div', { className: 'grmp-vol-container' });
            const playBtn = $C('button', { className: 'grmp-play-btn', innerText: '⏸️' });
            let isPlaying = true;
            playBtn.onclick = e => {
                e.stopPropagation();
                isPlaying = !isPlaying;
                playBtn.innerText = isPlaying ? '⏸️' : '▶️';
                try { iframe.contentWindow.postMessage({ type: 'togglePlay' }, '*'); } catch (e) {}
            };

            const winMuteBtn = $C('button', { className: 'grmp-win-mute-btn', innerText: '🔊' });
            let lastWinVolume = '1';
            const volSlider = $C('input', { type: 'range', min: '0', max: '1', step: '0.01', value: '1' });

            winMuteBtn.onclick = e => {
                e.stopPropagation();
                const isMuted = wrapper.dataset.muted === 'true';
                if (!isMuted) {
                    lastWinVolume = volSlider.value;
                    volSlider.value = '0';
                    wrapper.dataset.muted = 'true';
                    winMuteBtn.innerText = '🔇';
                } else {
                    volSlider.value = lastWinVolume > 0 ? lastWinVolume : '1';
                    wrapper.dataset.muted = 'false';
                    winMuteBtn.innerText = '🔊';
                }
                const activeListSlider = activeListPanel.querySelector(`input[data-wid="${winId}"]`);
                if (activeListSlider) activeListSlider.value = volSlider.value;
                applyVolumeToWindow(wrapper);
            };

            volSlider.oninput = e => {
                e.stopPropagation();
                const val = parseFloat(e.target.value);
                const activeListSlider = activeListPanel.querySelector(`input[data-wid="${winId}"]`);
                if (activeListSlider) activeListSlider.value = val;
                wrapper.dataset.muted = val === 0 ? 'true' : 'false';
                winMuteBtn.innerText = val === 0 ? '🔇' : '🔊';
                applyVolumeToWindow(wrapper);
            };

            volContainer.append(playBtn, winMuteBtn, volSlider);
            if (['twitch', 'kick'].includes(info.platform) && info.type === 'channel') {
                const chatToggleBtn = $C('button', { className: 'grmp-chat-toggle-btn', innerText: '💬' });
                chatToggleBtn.onclick = e => { e.stopPropagation(); toggleChatForWindow(wrapper); };
                volContainer.appendChild(chatToggleBtn);
            }
            wrapper.appendChild(volContainer);
        }

        const overlay = $C('div', { className: 'grmp-focus-overlay' + (info.platform === 'vk' ? ' vk-overlay' : '') }, {
            pointerEvents: isFocusZoomEnabled ? 'auto' : 'none'
        });
        overlay.onclick = e => {
            e.stopPropagation();
            if (!isFocusZoomEnabled) return;
            if (focusedWindow === wrapper) removeFocus();
            else if (!focusedWindow) setFocused(wrapper);
        };
        wrapper.appendChild(overlay);

        container.appendChild(wrapper);
        return wrapper;
    }

    gridSelect.onchange = () => {
        removeFocus();
        const val = gridSelect.value;
        localStorage.setItem('grmp_grid', val);
        container.className = `grid-mode ${val === 'Auto' ? 'grid-auto' : 'grid-' + val.toLowerCase()}`;
    };

    activeListPanel.onclick = e => e.stopPropagation();
    activeListBtn.onclick = e => {
        e.stopPropagation();
        activeListPanel.style.display = activeListPanel.style.display === 'flex' ? 'none' : 'flex';
        if (activeListPanel.style.display === 'flex') updateActiveList();
    };

    settingsBtn.onclick = e => {
        e.stopPropagation();
        // Динамически проверяем: если окно «Активные» открыто, сдвигаем настройки влево
        if (activeListPanel.style.display === 'flex') {
            settingsPanel.style.right = '370px';
        } else {
            settingsPanel.style.right = '40px';
        }
        settingsPanel.style.display = settingsPanel.style.display === 'flex' ? 'none' : 'flex';
    };

    d.onclick = e => {
        if (!activeListPanel.contains(e.target) && e.target !== activeListBtn) activeListPanel.style.display = 'none';
        if (!settingsPanel.contains(e.target) && e.target !== settingsBtn) settingsPanel.style.display = 'none';
    };

    clearBtn.onclick = () => { removeFocus(); container.innerHTML = ''; updateStorage(); updateActiveList(); };
    addBtn.onclick = () => { if (input.value.trim()) { createWindow(input.value.trim()); updateStorage(); updateActiveList(); input.value = ''; } };
    input.onkeydown = e => { if (e.key === 'Enter') addBtn.click(); };

    listBtn.onclick = () => { listModal.style.display = 'flex'; listTextarea.focus(); };
    listCancelBtn.onclick = () => { listModal.style.display = 'none'; };
    listAddBtn.onclick = () => {
        const urls = listTextarea.value.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
        if (urls.length) {
            urls.forEach(u => createWindow(u));
            updateStorage(); updateActiveList();
            listTextarea.value = ''; listModal.style.display = 'none';
        }
    };

    closeBtn.onclick = () => window.close();
    links.forEach(l => createWindow(l));
    updateActiveList();
}

function openMultiView() { window.open('https://www.twitch.tv/directory?grmp_mv=true', '_blank'); }

function addTriggerBtn() {
    const parent = $S('.top-nav__prime');
    if (!parent || $S('.grmp-trigger-btn')) return;
    const trigger = $C('div', { className: 'grmp-trigger-btn', title: 'Открыть мультиокно', innerText: 'NASRAL' }, {
        cursor: 'pointer', padding: '8px 16px', background: '#e91916', color: '#fff',
        borderRadius: '4px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        marginRight: '12px', userSelect: 'none', fontWeight: '900', fontSize: '14px', letterSpacing: '1px'
    });
    trigger.onclick = e => { e.stopPropagation(); openMultiView(); };
    parent.before(trigger);
}

if (location.search.includes('grmp_mv=true')) {
    if (d.readyState === 'loading') {
        d.addEventListener('DOMContentLoaded', buildStandaloneMultiView);
    } else {
        buildStandaloneMultiView();
    }
} else if (location.hostname.includes('twitch.tv')) {
    w.addEventListener('load', addTriggerBtn, { once: true });
    setTimeout(addTriggerBtn, 2000);
}
