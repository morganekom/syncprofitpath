// SETTINGS — "Your devices": the signed-in user's own sessions
(function () {
    // Used by user Settings (Security tab) and admin Settings (General tab)
    const userTab = document.getElementById('tab-security');
    const tab = userTab || document.getElementById('tab-general');
    if (!tab) return;

    // textContent only: device strings must never run as HTML
    function el(tag, text, css) {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (css) node.style.cssText = css;
        return node;
    }
    function button(label, onClick) {
        const b = el('button', label, 'margin:.4rem 0');
        b.type = 'button';
        b.className = userTab ? 'twofa-disable-btn' : 'refresh-btn';
        b.onclick = onClick;
        return b;
    }
    function deviceName(ua) {
        ua = ua || '';
        const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
            : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Unknown device';
        const browser = /Edg/.test(ua) ? 'Edge' : /OPR/.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
            : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'other app';
        return os + ' · ' + browser;
    }

    const card = el('div', '', 'overflow-wrap:anywhere');
    card.className = userTab ? 'settings-card' : 'settings-section';
    const list = el('div', 'Loading…');
    card.append(el('h3', 'Your devices'),
        el('p', 'Where your account is signed in. Remove any you don’t recognise, then change your password.'),
        list);
    tab.append(card);

    async function load() {
        const { data, error } = await db.rpc('my_sessions');
        if (error) { list.textContent = 'Could not load your devices. Please refresh.'; return; }
        list.textContent = '';
        if (data.some(s => !s.is_current)) {
            list.append(button('Remove all other devices', () => end(null, 'Sign out all your other devices?')));
        }
        data.forEach(s => {
            const row = el('div', '', 'border-top:1px solid #8884;padding:.7rem 0');
            row.append(el('strong', deviceName(s.user_agent) + (s.is_current ? ' (this device)' : '')),
                el('div', 'IP: ' + (s.ip || 'unknown')),
                el('div', 'Last active: ' + new Date(s.last_active).toLocaleString()));
            if (!s.is_current) row.append(button('Remove', () => end(s.session_id, 'Sign out this device?')));
            list.append(row);
        });
    }

    async function end(id, question) {
        if (!confirm(question)) return;
        const { error } = await db.rpc('end_my_sessions', { p_session: id });
        if (error) { alert('Could not remove. Please try again.'); return; }
        load();
    }

    load();
})();
