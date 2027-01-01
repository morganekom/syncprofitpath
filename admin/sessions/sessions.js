// ADMIN / SESSIONS — list and remove login sessions
let allSessions = [];
const openAccounts = new Set();

document.addEventListener('DOMContentLoaded', loadSessions);

async function loadSessions() {
    const summary = document.getElementById('sessSummary');
    const rows = [];
    // The API returns at most 1000 rows at a time
    for (let from = 0; ; from += 1000) {
        const { data, error } = await db.rpc('admin_list_sessions')
            .order('last_active', { ascending: false }).order('session_id').range(from, from + 999);
        if (error) { summary.textContent = 'Could not load sessions: ' + error.message; return; }
        rows.push(...data);
        if (data.length < 1000) break;
    }
    allSessions = rows;
    renderSessions();
}

function deviceName(ua = '') {
    ua = ua || '';
    const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
        : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Unknown device';
    const browser = /Edg/.test(ua) ? 'Edge' : /OPR/.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
        : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'other app';
    return os + ' · ' + browser;
}

// textContent only: names and device strings come from users and must never run as HTML
function el(tag, text, css) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (css) node.style.cssText = css;
    return node;
}

function removeButton(label, onClick) {
    const b = el('button', label, 'margin:.4rem 0');
    b.className = 'refresh-btn';
    b.onclick = onClick;
    return b;
}

function renderSessions() {
    const q = document.getElementById('sessSearch').value.trim().toLowerCase();
    const groups = new Map();
    allSessions.forEach(s => {
        if (!groups.has(s.user_id)) groups.set(s.user_id, []);
        groups.get(s.user_id).push(s);
    });
    document.getElementById('sessSummary').textContent =
        allSessions.length + ' sessions across ' + groups.size + ' accounts';

    const list = document.getElementById('sessList');
    list.textContent = '';
    groups.forEach((items, userId) => {
        const u = items[0];
        if (q && !((u.full_name || '') + ' ' + u.email).toLowerCase().includes(q)) return;

        const box = el('details', '', 'border:1px solid #8884;border-radius:.8rem;padding:.9rem;margin-bottom:.7rem;overflow-wrap:anywhere');
        box.open = openAccounts.has(userId);
        box.ontoggle = () => box.open ? openAccounts.add(userId) : openAccounts.delete(userId);
        box.append(el('summary', u.email + (u.role === 'admin' ? ' (admin)' : '') + ' — ' + items.length));
        box.append(removeButton('Remove all for this account',
            () => endSessions(null, userId, 'Sign ' + u.email + ' out everywhere?')));

        items.forEach(s => {
            const row = el('div', '', 'border-top:1px solid #8884;padding:.7rem 0');
            row.append(el('strong', deviceName(s.user_agent) + (s.is_current ? ' (this device)' : '')));
            row.append(el('div', 'IP: ' + (s.ip || 'unknown')));
            row.append(el('div', 'Signed in: ' + new Date(s.created_at).toLocaleString()));
            row.append(el('div', 'Last active: ' + new Date(s.last_active).toLocaleString()));
            if (!s.is_current) row.append(removeButton('Remove',
                () => endSessions(s.session_id, null, 'Remove this session?')));
            box.append(row);
        });
        list.append(box);
    });
}

async function endSessions(sessionId, userId, question) {
    if (!confirm(question)) return;
    const { data, error } = await db.rpc('admin_end_sessions', { p_session: sessionId, p_user: userId });
    if (error) { alert('Could not remove: ' + error.message); return; }
    alert('Removed ' + data + ' session(s).');
    loadSessions();
}
