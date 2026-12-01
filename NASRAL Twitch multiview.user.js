// ==UserScript==
// @name         NASRAL Twitch, Kick - Мультиокно (multiview)
// @name:ru      НАСРАЛ твич, кик - мультиокно
// @namespace    NASRAL
// @version      10.6.1
// @description  Adds Multiview features for Twitch & Kick. ( Мультипросмотр твича и кика )
// @description:ru   Мультиокно для Twitch & Kick.
// @author       Poradokss
// @match        https://www.twitch.tv/*
// @match        https://player.twitch.tv/*
// @match        https://kick.com/*
// @match        https://player.kick.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=twitch.tv
// @run-at       document-start
// @license      MIT
// ==/UserScript==

let w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window, d = document;
let $S = s => document.querySelector(s), $SA = s => document.querySelectorAll(s);
let $C = (tag, props = {}, styles = {}) => {
    const s = document.createElement(tag);
    Object.assign(s, props);
    Object.assign(s.style, styles);
    return s;
};

// ==========================================
// Слушатель команд (внутри iframe Twitch и Kick)
// ==========================================
if (location.hostname.includes('player.kick.com') || location.hostname.includes('player.twitch.tv')) {
    window.addEventListener('message', (e) => {
        if (e.data) {
            if (e.data.type === 'setVolume') {
                const video = document.querySelector('video');
                if (video) video.volume = parseFloat(e.data.volume);
            }
            if (e.data.type === 'togglePlay') {
                const video = document.querySelector('video');
                if (video) {
                    if (video.paused) video.play();
                    else video.pause();
                }
            }
        }
    });
}

// ==========================================
// Парсер ссылок (Twitch & Kick)
// ==========================================
function parseStreamLink(raw) {
    try {
        const u = new URL(raw.trim());
        if (u.hostname.includes('twitch.tv')) {
            const m = u.pathname.match(/^\/videos\/(\d+)/);
            if (m) return { platform: 'twitch', type: 'video', id: 'v' + m[1], name: m[1], url: raw.trim() };
            const ch = u.pathname.split('/').filter(Boolean)[0];
            if (ch && ch !== 'directory') return { platform: 'twitch', type: 'channel', id: ch, name: ch, url: `https://www.twitch.tv/${ch}` };
        }
        if (u.hostname.includes('kick.com')) {
            const ch = u.pathname.split('/').filter(Boolean)[0];
            if (ch) return { platform: 'kick', type: 'channel', id: ch, name: ch, url: `https://kick.com/${ch}` };
        }
    } catch (e) {}
    return null;
}

// ==========================================
// Отдельная страница Multi View (Новая вкладка)
// ==========================================
function buildStandaloneMultiView() {
    d.body.innerHTML = '';
    d.body.style.background = '#18181b';
    d.body.style.margin = '0';
    d.body.style.overflowY = 'auto';
    d.body.style.fontFamily = 'Inter, sans-serif';

    let links = [];
    try {
        links = JSON.parse(localStorage.getItem('grmp_mv_streams') || '[]');
    } catch (e) {
        links = [];
    }

    // ВЕРХНЯЯ ПАНЕЛЬ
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

    const nasralBtn = $C('button', { innerText: 'NASRAL', title: 'Добавить участников с сортировкой (онлайн в начале, оффлайн в конце)' }, {
        ...btnStyle, background: '#e91916', color: '#fff', fontWeight: '900', letterSpacing: '0.5px'
    });

    const nasralStreams = [
        "https://kick.com/maddyson",
        "https://www.twitch.tv/mistafaker",
        "https://www.twitch.tv/Dawgonosik",
        "https://kick.com/gladvalakaspwnz",
        "https://www.twitch.tv/viktorzu",
        "https://www.twitch.tv/charmy_games",
        "https://www.twitch.tv/melharucos",
        "https://www.twitch.tv/lasqa",
        "https://www.twitch.tv/karmikkoala",
        "https://www.twitch.tv/nenormova",
        "https://kick.com/ozon689games3",
        "https://kick.com/vjlinktopgamer",
        "https://www.twitch.tv/praden",
        "https://www.twitch.tv/arrowwoods",
        "https://www.twitch.tv/alinarinrin"
    ];

    async function checkStreamLiveStatus(info) {
        if (info.platform === 'kick') {
            try {
                let res = await fetch(`https://kick.com/api/v2/channels/${info.name}`);
                let data = await res.json();
                if (data && data.livestream && data.livestream.is_live) return true;
            } catch (e) {
                try {
                    let res = await fetch(`https://kick.com/api/v1/channels/${info.name}`);
                    let data = await res.json();
                    if (data && data.livestream) return true;
                } catch (err) {}
            }
        } else if (info.platform === 'twitch') {
            try {
                let res = await fetch(`https://decapi.me/twitch/uptime/${info.name}`);
                let text = await res.text();
                if (text && !text.toLowerCase().includes('offline') && !text.toLowerCase().includes('does not exist') && !text.toLowerCase().includes('not found')) {
                    return true;
                }
            } catch (e) {}
        }
        return false;
    }

    nasralBtn.addEventListener('click', async () => {
        nasralBtn.innerText = '⏳ Проверка...';
        nasralBtn.disabled = true;

        const currentChannels = Array.from(container.querySelectorAll('.grmp-mv-window')).map(win => {
            const info = parseStreamLink(win.dataset.url);
            return info ? `${info.platform}:${info.id.toLowerCase()}` : '';
        }).filter(Boolean);

        const missingStreams = [];
        for (const url of nasralStreams) {
            const info = parseStreamLink(url);
            if (info) {
                const key = `${info.platform}:${info.id.toLowerCase()}`;
                if (!currentChannels.includes(key)) {
                    missingStreams.push({ url, info });
                }
            }
        }

        if (missingStreams.length > 0) {
            const statusPromises = missingStreams.map(async item => {
                const isLive = await checkStreamLiveStatus(item.info);
                return { ...item, isLive };
            });

            const results = await Promise.all(statusPromises);
            results.sort((a, b) => (b.isLive === true) - (a.isLive === true));

            results.forEach(item => {
                createWindow(item.url);
            });

            updateStorage();
            updateActiveList();
        }

        nasralBtn.innerText = 'NASRAL';
        nasralBtn.disabled = false;
    });

    const refreshKickBtn = $C('button', { innerText: '🔄 КИК', title: 'Обновить все окна Kick' }, { ...btnStyle, background: '#198754', color: '#fff' });
    refreshKickBtn.addEventListener('click', () => {
        container.querySelectorAll('.grmp-mv-window').forEach(win => {
            if (win.dataset.platform === 'kick') {
                const iframe = win.querySelector('iframe');
                if (iframe) iframe.src = iframe.src;
            }
        });
    });

    const refreshTwitchBtn = $C('button', { innerText: '🔄 Твич', title: 'Обновить все окна Twitch' }, { ...btnStyle, background: '#772ce8', color: '#fff' });
    refreshTwitchBtn.addEventListener('click', () => {
        container.querySelectorAll('.grmp-mv-window').forEach(win => {
            if (win.dataset.platform === 'twitch') {
                const iframe = win.querySelector('iframe');
                if (iframe) iframe.src = iframe.src;
            }
        });
    });

    const closeOfflineTopBtn = $C('button', { innerText: '🗑️ Оффлайн', title: 'Закрыть все оффлайн-стримы' }, { ...btnStyle, background: '#e55353', color: '#fff' });
    closeOfflineTopBtn.addEventListener('click', () => {
        container.querySelectorAll('.grmp-mv-window').forEach(win => {
            if (win.dataset.status === 'offline') {
                if (focusedWindow === win) removeFocus();
                win.remove();
            }
        });
        updateStorage();
        updateActiveList();
    });

    const settingsBtn = $C('button', { innerText: '⚙️ Настройки' }, { ...btnStyle, background: '#2a2a2d', color: '#fff', border: '1px solid #444' });

    const gridSelect = $C('select', {}, {
        height: '24px', background: '#333', color: '#ccc', border: '1px solid #444',
        borderRadius: '4px', fontSize: '12px', cursor: 'pointer', outline: 'none'
    });
    ['Auto', '2x2', '3x3', '4x4', '5x5'].forEach(g => {
        gridSelect.appendChild($C('option', { value: g, innerText: g }));
    });

    const masterVolWrap = $C('div', {}, { display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '5px', color: '#ccc', fontSize: '12px' });
    const muteIcon = $C('span', { innerText: '🔊', title: 'Вкл/Выкл общую громкость' }, { cursor: 'pointer', userSelect: 'none', fontSize: '14px' });
    masterVolWrap.appendChild(muteIcon);

    const masterVolSlider = $C('input', { type: 'range', min: '0', max: '1', step: '0.01', value: '1', title: 'Общая громкость' }, {
        width: '60px', cursor: 'pointer', accentColor: '#9147ff'
    });
    masterVolWrap.appendChild(masterVolSlider);

    let lastMasterVolume = '1';
    function updateMasterIcon() {
        muteIcon.innerText = masterVolSlider.value === '0' ? '🔇' : '🔊';
    }

    function applyMasterVolume() {
        const masterVal = parseFloat(masterVolSlider.value);
        updateMasterIcon();
        container.querySelectorAll('.grmp-mv-window').forEach(win => {
            if (isFocusMuteActive && focusedWindow && focusedWindow !== win) return;
            const iframe = win.querySelector('iframe');
            const slider = win.querySelector('.grmp-vol-container input[type="range"]');
            const winMute = win.dataset.muted === 'true';
            if (iframe && slider) {
                const vol = winMute ? 0 : (parseFloat(slider.value) * masterVal);
                iframe.contentWindow.postMessage({ type: 'setVolume', volume: vol }, '*');
            }
        });
    }

    muteIcon.addEventListener('click', () => {
        if (masterVolSlider.value !== '0') {
            lastMasterVolume = masterVolSlider.value;
            masterVolSlider.value = '0';
        } else {
            masterVolSlider.value = lastMasterVolume > 0 ? lastMasterVolume : '1';
        }
        applyMasterVolume();
    });

    masterVolSlider.addEventListener('input', applyMasterVolume);

    const clearBtn = $C('button', { innerText: 'Очистить' }, { ...btnStyle, background: '#e55353', color: '#fff' });
    const closeBtn = $C('button', { innerText: 'Закрыть' }, { ...btnStyle, background: '#444', color: '#fff' });

    let isNasralEnabled = localStorage.getItem('grmp_nasral_btn') === 'true';
    let isRefreshKickEnabled = localStorage.getItem('grmp_ref_kick') === 'true';
    let isRefreshTwitchEnabled = localStorage.getItem('grmp_ref_twitch') === 'true';
    let isCloseOfflineBtnEnabled = localStorage.getItem('grmp_close_offline_btn') === 'true';
    let isFullscreenChatEnabled = JSON.parse(localStorage.getItem('grmp_fs_chat') || 'false');

    function rebuildHeader() {
        header.innerHTML = '';
        header.appendChild(input);
        header.appendChild(addBtn);
        header.appendChild(listBtn);
        header.appendChild(activeListBtn);

        if (isNasralEnabled) {
            header.appendChild(nasralBtn);
        }
        if (isRefreshKickEnabled) {
            header.appendChild(refreshKickBtn);
        }
        if (isRefreshTwitchEnabled) {
            header.appendChild(refreshTwitchBtn);
        }
        if (isCloseOfflineBtnEnabled) {
            header.appendChild(closeOfflineTopBtn);
        }

        header.appendChild(settingsBtn);
        header.appendChild(gridSelect);
        header.appendChild(masterVolWrap);

        const rightGroup = $C('div', {}, { display: 'flex', alignItems: 'center', gap: '8px', marginLeft: 'auto' });
        rightGroup.appendChild(clearBtn);
        rightGroup.appendChild(closeBtn);
        header.appendChild(rightGroup);
    }

    d.body.appendChild(header);

    // МЕНЮ НАСТРОЕК
    const settingsPanel = $C('div', {}, {
        display: 'none', position: 'fixed', top: '42px', left: '380px', width: '310px',
        background: '#222', border: '1px solid #444', borderRadius: '8px',
        flexDirection: 'column', padding: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.5)', zIndex: '5000',
        color: '#fff', fontSize: '12px', gap: '10px'
    });

    let isFocusMuteActive = JSON.parse(localStorage.getItem('grmp_focus_mute') || 'false');

    const focusMuteLabel = $C('label', {}, { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' });
    const focusMuteCheckbox = $C('input', { type: 'checkbox', checked: isFocusMuteActive }, { cursor: 'pointer' });
    focusMuteLabel.appendChild(focusMuteCheckbox);
    focusMuteLabel.appendChild($C('span', { innerText: 'Заглушать остальные окна при увеличении' }));
    settingsPanel.appendChild(focusMuteLabel);

    focusMuteCheckbox.addEventListener('change', () => {
        isFocusMuteActive = focusMuteCheckbox.checked;
        localStorage.setItem('grmp_focus_mute', JSON.stringify(isFocusMuteActive));
    });

    const fsChatLabel = $C('label', {}, { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' });
    const fsChatCheckbox = $C('input', { type: 'checkbox', checked: isFullscreenChatEnabled }, { cursor: 'pointer' });
    fsChatLabel.appendChild(fsChatCheckbox);
    fsChatLabel.appendChild($C('span', { innerText: 'Чат в полноэкранном режиме' }));
    settingsPanel.appendChild(fsChatLabel);

    fsChatCheckbox.addEventListener('change', () => {
        isFullscreenChatEnabled = fsChatCheckbox.checked;
        localStorage.setItem('grmp_fs_chat', JSON.stringify(isFullscreenChatEnabled));
    });

    const nasralToggleLabel = $C('label', {}, { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' });
    const nasralToggleCheckbox = $C('input', { type: 'checkbox', checked: isNasralEnabled }, { cursor: 'pointer' });
    nasralToggleLabel.appendChild(nasralToggleCheckbox);
    nasralToggleLabel.appendChild($C('span', { innerText: 'Участники NASRAL 2026' }));
    settingsPanel.appendChild(nasralToggleLabel);

    nasralToggleCheckbox.addEventListener('change', () => {
        isNasralEnabled = nasralToggleCheckbox.checked;
        localStorage.setItem('grmp_nasral_btn', isNasralEnabled);
        rebuildHeader();
    });

    const refKickLabel = $C('label', {}, { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' });
    const refKickCheckbox = $C('input', { type: 'checkbox', checked: isRefreshKickEnabled }, { cursor: 'pointer' });
    refKickLabel.appendChild(refKickCheckbox);
    refKickLabel.appendChild($C('span', { innerText: 'Кнопка обновления КИК' }));
    settingsPanel.appendChild(refKickLabel);

    refKickCheckbox.addEventListener('change', () => {
        isRefreshKickEnabled = refKickCheckbox.checked;
        localStorage.setItem('grmp_ref_kick', isRefreshKickEnabled);
        rebuildHeader();
    });

    const refTwitchLabel = $C('label', {}, { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' });
    const refTwitchCheckbox = $C('input', { type: 'checkbox', checked: isRefreshTwitchEnabled }, { cursor: 'pointer' });
    refTwitchLabel.appendChild(refTwitchCheckbox);
    refTwitchLabel.appendChild($C('span', { innerText: 'Кнопка обновления Твич' }));
    settingsPanel.appendChild(refTwitchLabel);

    refTwitchCheckbox.addEventListener('change', () => {
        isRefreshTwitchEnabled = refTwitchCheckbox.checked;
        localStorage.setItem('grmp_ref_twitch', isRefreshTwitchEnabled);
        rebuildHeader();
    });

    const closeOfflineLabel = $C('label', {}, { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' });
    const closeOfflineCheckbox = $C('input', { type: 'checkbox', checked: isCloseOfflineBtnEnabled }, { cursor: 'pointer' });
    closeOfflineLabel.appendChild(closeOfflineCheckbox);
    closeOfflineLabel.appendChild($C('span', { innerText: 'Кнопка закрытия оффлайна' }));
    settingsPanel.appendChild(closeOfflineLabel);

    closeOfflineCheckbox.addEventListener('change', () => {
        isCloseOfflineBtnEnabled = closeOfflineCheckbox.checked;
        localStorage.setItem('grmp_close_offline_btn', isCloseOfflineBtnEnabled);
        rebuildHeader();
    });

    d.body.appendChild(settingsPanel);
    rebuildHeader();

    // ВЫПАДАЮЩАЯ ПАНЕЛЬ АКТИВНОГО СПИСКА
    const activeListPanel = $C('div', {}, {
        display: 'none', position: 'fixed', top: '42px', right: '20px', width: '340px',
        maxHeight: 'calc(100vh - 60px)', overflowY: 'auto', background: '#222',
        border: '1px solid #444', borderRadius: '8px', flexDirection: 'column',
        boxShadow: '0 4px 12px rgba(0,0,0,0.5)', zIndex: '5000'
    });
    d.body.appendChild(activeListPanel);

    // КОНТЕЙНЕР ОКОН
    const container = $C('div', { className: 'grid-mode grid-auto' }, {
        paddingTop: '36px', minHeight: '100vh', boxSizing: 'border-box', position: 'relative'
    });
    d.body.appendChild(container);

    // ЧАТ ДЛЯ ПОЛНОЭКРАННОГО РЕЖИМА
    const fsChatContainer = $C('div', {}, {
        display: 'none', position: 'fixed', top: '2vh', right: '2vw', width: '340px', height: '96vh',
        background: '#0f0f13', zIndex: '2147483647', borderRadius: '8px', overflow: 'hidden', border: '1px solid #2a2a2d'
    });
    d.body.appendChild(fsChatContainer);

    // МОДАЛЬНОЕ ОКНО СПИСКА
    const listModal = $C('div', {}, {
        position: 'fixed', top: '0', left: '0', right: '0', bottom: '0',
        background: 'rgba(0,0,0,0.8)', display: 'none', alignItems: 'center',
        justifyContent: 'center', zIndex: '10000'
    });
    const listModalContent = $C('div', {}, {
        background: '#222', padding: '20px', borderRadius: '8px',
        display: 'flex', flexDirection: 'column', gap: '10px', width: '500px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
    });
    const listTextarea = $C('textarea', { placeholder: 'Вставьте ссылки (каждую с новой строки)' }, {
        width: '100%', height: '65vh', minHeight: '350px', background: '#111', color: '#fff',
        border: '1px solid #444', borderRadius: '4px', padding: '8px', boxSizing: 'border-box', resize: 'vertical'
    });
    const listBtnRow = $C('div', {}, { display: 'flex', gap: '10px', justifyContent: 'flex-end' });
    const listCancelBtn = $C('button', { innerText: 'Отмена' }, { padding: '8px 16px', background: '#444', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' });
    const listAddBtn = $C('button', { innerText: 'Добавить всё' }, { padding: '8px 16px', background: '#9147ff', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' });

    listBtnRow.appendChild(listCancelBtn);
    listBtnRow.appendChild(listAddBtn);
    listModalContent.appendChild($C('div', { innerText: 'Добавить списком' }, { color: '#fff', fontWeight: 'bold', marginBottom: '5px' }));
    listModalContent.appendChild(listTextarea);
    listModalContent.appendChild(listBtnRow);
    listModal.appendChild(listModalContent);
    d.body.appendChild(listModal);

    let focusedWindow = null;
    let backdrop = null;
    let isActiveListOpen = false;
    let isSettingsOpen = false;

    function updateStorage() {
        const urls = Array.from(container.querySelectorAll('.grmp-mv-window'))
            .map(win => win.dataset.url).filter(Boolean);
        localStorage.setItem('grmp_mv_streams', JSON.stringify(urls));
    }

    async function updateActiveList() {
        activeListPanel.innerHTML = '';
        const wins = container.querySelectorAll('.grmp-mv-window');

        if (wins.length === 0) {
            activeListPanel.appendChild($C('div', { innerText: 'Нет активных окон' }, { padding: '10px', color: '#666', fontSize: '12px', fontStyle: 'italic', textAlign: 'center' }));
            return;
        }

        const closeOfflineBtn = $C('button', { innerText: '🗑️ Закрыть оффлайн' }, {
            width: 'calc(100% - 16px)', margin: '8px', padding: '6px', background: '#e55353', color: '#fff',
            border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold'
        });
        closeOfflineBtn.addEventListener('click', () => {
            wins.forEach(win => {
                if (win.dataset.status === 'offline') {
                    if (focusedWindow === win) removeFocus();
                    win.remove();
                }
            });
            updateStorage();
            updateActiveList();
        });
        activeListPanel.appendChild(closeOfflineBtn);

        wins.forEach(win => {
            const platform = win.dataset.platform;
            const channel = win.dataset.channel;
            const iframe = win.querySelector('iframe');
            const winSlider = win.querySelector('.grmp-vol-container input[type="range"]');
            const streamInfo = parseStreamLink(win.dataset.url);

            const item = $C('div', {}, { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderBottom: '1px solid #333', color: '#ccc', fontSize: '12px', gap: '8px' });

            const infoWrap = $C('div', {}, { display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', flex: '1' });
            const statusDot = $C('span', { innerText: '●', title: 'Проверка...' }, { color: '#666', fontSize: '12px', flexShrink: '0' });

            // Название / ник стримера кликабельно и открывает канал в новой вкладке
            const titleSpan = $C('span', { innerText: win.dataset.title, title: 'Открыть канал на сайте' }, {
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer', color: '#efeff1'
            });
            titleSpan.addEventListener('mouseenter', () => { titleSpan.style.color = '#bf94ff'; titleSpan.style.textDecoration = 'underline'; });
            titleSpan.addEventListener('mouseleave', () => { titleSpan.style.color = '#efeff1'; titleSpan.style.textDecoration = 'none'; });
            titleSpan.addEventListener('click', e => {
                e.stopPropagation();
                if (streamInfo && streamInfo.url) {
                    window.open(streamInfo.url, '_blank');
                }
            });

            infoWrap.appendChild(statusDot);
            infoWrap.appendChild(titleSpan);
            item.appendChild(infoWrap);

            if (platform === 'kick') {
                fetch(`https://kick.com/api/v2/channels/${channel}`)
                    .then(res => res.json())
                    .then(data => {
                        if (data && data.livestream && data.livestream.is_live) {
                            statusDot.style.color = '#2ecc71';
                            statusDot.title = 'ONLINE';
                            win.dataset.status = 'online';
                        } else {
                            statusDot.style.color = '#7f8c8d';
                            statusDot.title = 'OFFLINE';
                            win.dataset.status = 'offline';
                        }
                    })
                    .catch(() => {
                        fetch(`https://kick.com/api/v1/channels/${channel}`)
                            .then(res => res.json())
                            .then(data => {
                                if (data && data.livestream) {
                                    statusDot.style.color = '#2ecc71';
                                    statusDot.title = 'ONLINE';
                                    win.dataset.status = 'online';
                                } else {
                                    statusDot.style.color = '#7f8c8d';
                                    statusDot.title = 'OFFLINE';
                                    win.dataset.status = 'offline';
                                }
                            }).catch(() => {
                                statusDot.style.color = '#7f8c8d';
                                statusDot.title = 'OFFLINE';
                                win.dataset.status = 'offline';
                            });
                    });
            } else if (platform === 'twitch') {
                fetch(`https://decapi.me/twitch/uptime/${channel}`)
                    .then(res => res.text())
                    .then(text => {
                        if (text && !text.toLowerCase().includes('offline') && !text.toLowerCase().includes('does not exist') && !text.toLowerCase().includes('not found')) {
                            statusDot.style.color = '#2ecc71';
                            statusDot.title = 'ONLINE';
                            win.dataset.status = 'online';
                        } else {
                            statusDot.style.color = '#7f8c8d';
                            statusDot.title = 'OFFLINE';
                            win.dataset.status = 'offline';
                        }
                    })
                    .catch(() => {
                        statusDot.style.color = '#7f8c8d';
                        statusDot.title = 'OFFLINE';
                        win.dataset.status = 'offline';
                    });
            }

            const actions = $C('div', {}, { display: 'flex', gap: '6px', alignItems: 'center' });

            const listVolSlider = $C('input', { type: 'range', min: '0', max: '1', step: '0.01', value: winSlider ? winSlider.value : '1', title: 'Громкость стрима' }, {
                width: '55px', cursor: 'pointer'
            });
            listVolSlider.addEventListener('input', e => {
                e.stopPropagation();
                const val = parseFloat(e.target.value);
                if (winSlider) winSlider.value = val;

                if (val === 0) {
                    win.dataset.muted = 'true';
                    const muteBtn = win.querySelector('.grmp-win-mute-btn');
                    if (muteBtn) muteBtn.innerText = '🔇';
                } else {
                    win.dataset.muted = 'false';
                    const muteBtn = win.querySelector('.grmp-win-mute-btn');
                    if (muteBtn) muteBtn.innerText = '🔊';
                }

                if (isFocusMuteActive && focusedWindow && focusedWindow !== win) return;
                const masterVal = parseFloat(masterVolSlider.value);
                if (iframe) {
                    iframe.contentWindow.postMessage({ type: 'setVolume', volume: val * masterVal }, '*');
                }
            });
            listVolSlider.addEventListener('click', e => e.stopPropagation());
            listVolSlider.addEventListener('mousedown', e => e.stopPropagation());

            const refBtn = $C('button', { innerText: '🔄', title: 'Обновить' }, { background: 'transparent', border: 'none', color: '#ccc', cursor: 'pointer', fontSize: '14px' });
            refBtn.addEventListener('click', e => { e.stopPropagation(); if (iframe) iframe.src = iframe.src; });

            const delBtn = $C('button', { innerText: '✕', title: 'Закрыть' }, { background: 'transparent', border: 'none', color: '#ff5555', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' });
            delBtn.addEventListener('click', e => {
                e.stopPropagation();
                if (focusedWindow === win) removeFocus();
                win.remove(); updateStorage(); updateActiveList();
            });

            actions.appendChild(listVolSlider);
            actions.appendChild(refBtn);
            actions.appendChild(delBtn);
            item.appendChild(actions);
            activeListPanel.appendChild(item);
        });
    }

    // СТИЛИ
    if (!d.getElementById('grmp-mv-styles')) {
        const style = $C('style', { id: 'grmp-mv-styles' }, {});
        style.textContent = `
            .grid-mode { display: grid; gap: 2px; align-content: start; align-items: start; width: 100%; }
            .grid-auto { grid-template-columns: repeat(auto-fill, minmax(400px, 1fr)); }
            .grid-2x2 { grid-template-columns: repeat(2, 1fr); }
            .grid-3x3 { grid-template-columns: repeat(3, 1fr); }
            .grid-4x4 { grid-template-columns: repeat(4, 1fr); }
            .grid-5x5 { grid-template-columns: repeat(5, 1fr); }

            .grmp-mv-window { background: #000; overflow: hidden; box-sizing: border-box; display: flex; flex-direction: column; position: relative; width: 100% !important; height: auto !important; aspect-ratio: 16/9; transform: translateZ(0); will-change: transform; }
            .grmp-mv-window.focused { position: fixed !important; top: 2vh !important; left: 2vw !important; width: 96vw !important; height: 96vh !important; max-height: none !important; z-index: 2147483647 !important; box-shadow: 0 0 50px rgba(0,0,0,1); aspect-ratio: auto; }
            .grmp-mv-window.focused.with-chat { width: calc(96vw - 356px) !important; left: 2vw !important; }

            .grmp-top-controls { position: absolute; top: 6px; left: 8px; right: 8px; display: flex; justify-content: space-between; align-items: center; z-index: 20; opacity: 0; transition: opacity 0.2s; pointer-events: none; }
            .grmp-mv-window:hover:not(.focused) .grmp-top-controls { opacity: 1; pointer-events: auto; }
            .grmp-mv-window.focused .grmp-top-controls { display: none !important; }

            .grmp-icon-btn { background: transparent; border: none; color: #fff; cursor: pointer; padding: 4px; font-size: 14px; display: flex; align-items: center; justify-content: center; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.9)); transition: transform 0.1s; }
            .grmp-icon-btn:hover { transform: scale(1.15); }
            .grmp-close-btn:hover { color: #ff5555; }

            .grmp-vol-container { position: absolute; bottom: 10px; left: 10px; z-index: 20; display: flex; align-items: center; gap: 6px; background: transparent; padding: 4px; opacity: 0; transition: opacity 0.2s; }
            .grmp-mv-window:hover .grmp-vol-container, .grmp-mv-window.focused .grmp-vol-container { opacity: 1; }

            .grmp-vol-container input[type="range"], input[type="range"] { width: 70px; height: 4px; cursor: pointer; accent-color: #9147ff; background: #555; border-radius: 2px; outline: none; appearance: none; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.8)); }
            .grmp-vol-container input[type="range"]::-webkit-slider-thumb, input[type="range"]::-webkit-slider-thumb { appearance: none; width: 12px; height: 12px; border-radius: 50%; background: #fff; cursor: pointer; }

            .grmp-play-btn, .grmp-win-mute-btn, .grmp-chat-toggle-btn { background: transparent; border: none; color: #fff; cursor: pointer; font-size: 14px; padding: 0; display: flex; align-items: center; justify-content: center; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.8)); transition: transform 0.1s; user-select: none; }
            .grmp-play-btn:hover, .grmp-win-mute-btn:hover, .grmp-chat-toggle-btn:hover { transform: scale(1.15); }

            .grmp-focus-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: transparent; z-index: 10; cursor: pointer; }
            .grmp-backdrop { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.85); z-index: 2147483646; }
        `;
        d.head.appendChild(style);
    }

    function removeFocus() {
        if (focusedWindow) {
            focusedWindow.classList.remove('focused', 'with-chat');
            focusedWindow = null;
        }
        if (backdrop) { backdrop.remove(); backdrop = null; }
        closeChat();
        if (isFocusMuteActive) applyMasterVolume();
    }

    function closeChat() {
        fsChatContainer.style.display = 'none';
        fsChatContainer.innerHTML = '';
        if (focusedWindow) focusedWindow.classList.remove('with-chat');
    }

    function openChatForWindow(win) {
        win.classList.add('with-chat');
        const platform = win.dataset.platform;
        const channel = win.dataset.channel;
        let chatUrl = '';

        if (platform === 'twitch') {
            chatUrl = `https://www.twitch.tv/embed/${channel}/chat?parent=${location.hostname}&darkpopout`;
        } else if (platform === 'kick') {
            chatUrl = `https://kick.com/popout/${channel}/chat`;
        }

        if (chatUrl) {
            fsChatContainer.innerHTML = `<iframe src="${chatUrl}" frameborder="0" width="100%" height="100%"></iframe>`;
            fsChatContainer.style.display = 'block';
        }
    }

    function setFocused(win) {
        if (focusedWindow) removeFocus();
        focusedWindow = win;
        win.classList.add('focused');

        if (isFullscreenChatEnabled) {
            openChatForWindow(win);
        }

        backdrop = $C('div', { className: 'grmp-backdrop' });
        d.body.appendChild(backdrop);
        backdrop.addEventListener('click', e => { e.stopPropagation(); removeFocus(); });

        if (isFocusMuteActive) {
            const masterVal = parseFloat(masterVolSlider.value);
            container.querySelectorAll('.grmp-mv-window').forEach(w => {
                const iframe = w.querySelector('iframe');
                const slider = w.querySelector('.grmp-vol-container input[type="range"]');
                const winMute = w.dataset.muted === 'true';
                if (iframe && slider) {
                    const targetVol = (w === win && !winMute) ? (parseFloat(slider.value) * masterVal) : 0;
                    iframe.contentWindow.postMessage({ type: 'setVolume', volume: targetVol }, '*');
                }
            });
        }
    }

    function createWindow(url) {
        const info = parseStreamLink(url);
        if (!info) return null;

        const wrapper = $C('div', { className: 'grmp-mv-window' });
        wrapper.dataset.url = url;
        wrapper.dataset.platform = info.platform;
        wrapper.dataset.channel = info.name;
        wrapper.dataset.muted = 'false';
        wrapper.dataset.status = 'unknown';
        wrapper.dataset.title = (info.platform === 'kick' ? '🟢 [KICK] ' : '🟣 [TW] ') + info.id;

        let iframeUrl = info.platform === 'twitch' ?
            `https://player.twitch.tv/?${info.type === 'video' ? 'video=' + info.id + (info.time ? '&time=' + info.time : '') : 'channel=' + info.id}&parent=${location.hostname}` :
            `https://player.kick.com/${info.id}`;

        const iframe = $C('iframe', { src: iframeUrl, frameborder: '0', allowfullscreen: 'true', scrolling: 'no' }, { width: '100%', height: '100%', border: '0', flex: '1' });
        wrapper.appendChild(iframe);

        const topControls = $C('div', { className: 'grmp-top-controls' });
        const refreshBtn = $C('button', { className: 'grmp-icon-btn', innerText: '🔄', title: 'Обновить' });
        refreshBtn.addEventListener('click', e => { e.stopPropagation(); iframe.src = iframe.src; });

        const closeBtn = $C('button', { className: 'grmp-icon-btn grmp-close-btn', innerText: '✕', title: 'Закрыть' });
        closeBtn.addEventListener('click', e => {
            e.stopPropagation();
            if (focusedWindow === wrapper) removeFocus();
            wrapper.remove(); updateStorage(); updateActiveList();
        });

        topControls.appendChild(refreshBtn);
        topControls.appendChild(closeBtn);
        wrapper.appendChild(topControls);

        const volContainer = $C('div', { className: 'grmp-vol-container' });

        const playBtn = $C('button', { className: 'grmp-play-btn', innerText: '⏸️', title: 'Пауза / Плей' });
        let isPlaying = true;
        playBtn.addEventListener('click', e => {
            e.stopPropagation();
            isPlaying = !isPlaying;
            playBtn.innerText = isPlaying ? '⏸️' : '▶️';
            iframe.contentWindow.postMessage({ type: 'togglePlay' }, '*');
        });
        playBtn.addEventListener('mousedown', e => e.stopPropagation());

        const winMuteBtn = $C('button', { className: 'grmp-win-mute-btn', innerText: '🔊', title: 'Вкл/Выкл звук окна' });
        let lastWinVolume = '1';

        winMuteBtn.addEventListener('click', e => {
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

            if (isFocusMuteActive && focusedWindow && focusedWindow !== wrapper) return;
            const masterVal = parseFloat(masterVolSlider.value);
            const finalVol = wrapper.dataset.muted === 'true' ? 0 : (parseFloat(slider.value) * masterVal);
            iframe.contentWindow.postMessage({ type: 'setVolume', volume: finalVol }, '*');
        });
        winMuteBtn.addEventListener('mousedown', e => e.stopPropagation());

        const volSlider = $C('input', { type: 'range', min: '0', max: '1', step: '0.01', value: '1', title: 'Громкость' });

        const chatToggleBtn = $C('button', { className: 'grmp-chat-toggle-btn', innerText: '💬', title: 'Открыть/Закрыть чат' });
        chatToggleBtn.addEventListener('click', e => {
            e.stopPropagation();
            if (fsChatContainer.style.display === 'block') {
                closeChat();
            } else {
                openChatForWindow(wrapper);
            }
        });
        chatToggleBtn.addEventListener('mousedown', e => e.stopPropagation());

        volContainer.appendChild(playBtn);
        volContainer.appendChild(winMuteBtn);
        volContainer.appendChild(volSlider);
        volContainer.appendChild(chatToggleBtn);
        wrapper.appendChild(volContainer);

        volSlider.addEventListener('input', e => {
            e.stopPropagation();
            if (parseFloat(e.target.value) === 0) {
                wrapper.dataset.muted = 'true';
                winMuteBtn.innerText = '🔇';
            } else {
                wrapper.dataset.muted = 'false';
                winMuteBtn.innerText = '🔊';
            }

            if (isFocusMuteActive && focusedWindow && focusedWindow !== wrapper) return;
            const masterVal = parseFloat(masterVolSlider.value);
            iframe.contentWindow.postMessage({ type: 'setVolume', volume: parseFloat(e.target.value) * masterVal }, '*');
        });
        volSlider.addEventListener('click', e => e.stopPropagation());
        volSlider.addEventListener('mousedown', e => e.stopPropagation());

        const overlay = $C('div', { className: 'grmp-focus-overlay' });
        overlay.addEventListener('click', e => {
            e.stopPropagation();
            if (focusedWindow === wrapper) { removeFocus(); return; }
            if (!focusedWindow) setFocused(wrapper);
        });
        wrapper.appendChild(overlay);

        container.appendChild(wrapper);
        return wrapper;
    }

    function updateGridLayout() {
        removeFocus();
        const val = gridSelect.value;
        container.className = `grid-mode ${val === 'Auto' ? 'grid-auto' : 'grid-' + val.toLowerCase()}`;
    }

    gridSelect.addEventListener('change', updateGridLayout);

    activeListBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (isSettingsOpen) { isSettingsOpen = false; settingsPanel.style.display = 'none'; }
        isActiveListOpen = !isActiveListOpen;
        activeListPanel.style.display = isActiveListOpen ? 'flex' : 'none';
        if (isActiveListOpen) updateActiveList();
    });

    settingsBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (isActiveListOpen) { isActiveListOpen = false; activeListPanel.style.display = 'none'; }
        isSettingsOpen = !isSettingsOpen;
        settingsPanel.style.display = isSettingsOpen ? 'flex' : 'none';
    });

    d.addEventListener('click', e => {
        if (isActiveListOpen && !activeListPanel.contains(e.target) && e.target !== activeListBtn) { isActiveListOpen = false; activeListPanel.style.display = 'none'; }
        if (isSettingsOpen && !settingsPanel.contains(e.target) && e.target !== settingsBtn) { isSettingsOpen = false; settingsPanel.style.display = 'none'; }
    });

    clearBtn.addEventListener('click', () => { removeFocus(); container.innerHTML = ''; updateStorage(); updateActiveList(); });
    addBtn.addEventListener('click', () => { if (input.value.trim()) { createWindow(input.value.trim()); updateStorage(); updateGridLayout(); updateActiveList(); input.value = ''; } });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') addBtn.click(); });

    listBtn.addEventListener('click', () => { listModal.style.display = 'flex'; listTextarea.focus(); });
    listCancelBtn.addEventListener('click', () => { listModal.style.display = 'none'; });
    listAddBtn.addEventListener('click', () => {
        const urls = listTextarea.value.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
        if (urls.length) {
            urls.forEach(u => createWindow(u));
            updateStorage(); updateGridLayout(); updateActiveList();
            listTextarea.value = ''; listModal.style.display = 'none';
        }
    });

    closeBtn.addEventListener('click', () => window.close());
    links.forEach(l => createWindow(l));
    updateGridLayout();
    updateActiveList();
}

function openMultiView() {
    window.open('https://www.twitch.tv/directory?grmp_mv=true', '_blank');
}

// ==========================================
// Кнопка NASRAL на Twitch
// ==========================================
function addTriggerBtn() {
    const parent = $S('.top-nav__prime');
    if (!parent) return;

    const trigger = $C('div', { title: 'Открыть мультиокно', role: 'button', tabIndex: 0, innerText: 'NASRAL' }, {
        cursor: 'pointer', padding: '8px 16px', background: '#e91916', color: '#fff',
        borderRadius: '4px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        marginRight: '12px', userSelect: 'none', fontWeight: '900', fontSize: '14px',
        letterSpacing: '1px', textShadow: '0 1px 2px rgba(0,0,0,0.5)', boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
    });
    parent.before(trigger);
    trigger.addEventListener('click', e => { e.stopPropagation(); openMultiView(); });
}

// ==========================================
// Точка входа
// ==========================================
if (location.search.includes('grmp_mv=true')) {
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', buildStandaloneMultiView);
    else buildStandaloneMultiView();
} else {
    if (location.hostname.includes('twitch.tv')) {
        w.onload = () => { addTriggerBtn(); };
    }
}
