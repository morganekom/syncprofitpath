// supabase.js — shared client for all pages
const SUPABASE_URL = 'https://syqdwottzrhpclnvzdmz.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN5cWR3b3R0enJocGNsbnZ6ZG16Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc2MzQyMzAsImV4cCI6MjA5MzIxMDIzMH0.YCVOAparA-_MxBrn-O_pXdZgdeFpPXGUeWdu1TkeMz0';

// ── SECURITY: everything read from the database is turned into plain text ──
// Pages build HTML from this data, so characters that could start code are
// swapped for look-alikes before any page sees them. Do not remove.
function cleanText(v) {
    if (typeof v === 'string') {
        const s = v.replace(/</g, '‹').replace(/>/g, '›').replace(/"/g, '”')
            .replace(/'/g, '’').replace(/`/g, '’').replace(/&(?=#|quot;|apos;)/gi, '＆');
        const link = s.replace(/[\u0000-\u0020]/g, '');
        return /^(javascript:|vbscript:|data:text\/html)/i.test(link) ? 'blocked-' + s : s;
    }
    if (Array.isArray(v)) return v.map(cleanText);
    if (v && typeof v === 'object') {
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cleanText(x)]));
    }
    return v;
}

async function safeFetch(input, init) {
    const res  = await fetch(input, init);
    const url  = typeof input === 'string' ? input : (input.url || String(input));
    const data = /\/rest\/v1\/|\/storage\/v1\/object\/list\//.test(url);
    const auth = /\/auth\/v1\/(token|user|signup|verify)/.test(url);
    if ((!data && !auth) || !(res.headers.get('content-type') || '').includes('json')) return res;

    const text = await res.clone().text();
    if (!text) return res;
    let body = JSON.parse(text);

    if (data) body = cleanText(body);
    else {
        // Login replies: clean only the profile details the user typed
        [body, body.user].forEach(u => {
            if (u && u.user_metadata) u.user_metadata = cleanText(u.user_metadata);
        });
    }

    const headers = new Headers(res.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    return new Response(JSON.stringify(body), { status: res.status, statusText: res.statusText, headers });
}

const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { fetch: safeFetch } });