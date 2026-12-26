// faq.js

const FAQ_CATEGORIES = ['deposits', 'investing', 'withdrawals', 'account'];

function switchTab(tab) {
    document.querySelectorAll('.faq-tab').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.faq-section').forEach(s => s.classList.remove('active'));

    document.getElementById('tab-' + tab).classList.add('active');

    const tabs = document.querySelectorAll('.faq-tab');
    const tabMap = { deposits: 0, investing: 1, withdrawals: 2, account: 3 };
    if (tabs[tabMap[tab]]) tabs[tabMap[tab]].classList.add('active');

    // Close any open items when switching tab
    document.querySelectorAll('.faq-item.open').forEach(item => item.classList.remove('open'));
}

function toggleFaq(item) {
    const isOpen = item.classList.contains('open');
    // Close all others in this section
    item.closest('.faq-section').querySelectorAll('.faq-item.open').forEach(i => i.classList.remove('open'));
    if (!isOpen) item.classList.add('open');
}


// ── LOAD QUESTIONS FROM SUPABASE ──
// Same table as the landing page FAQ (landing_faqs), so one edit in
// Admin > Settings > FAQ updates both places.
async function loadHelpFaqs() {
    const message = (text) => `<div class="faq-empty">${faqEscape(text)}</div>`;

    let rows = null;
    try {
        const { data, error } = await db
            .from('landing_faqs')
            .select('id, question, answer, category, sort_order')
            .eq('is_active', true)
            .not('category', 'is', null)
            .order('sort_order', { ascending: true });
        if (error) throw error;
        rows = data || [];
    } catch (err) {
        console.warn('Help FAQ fetch failed:', err.message);
        FAQ_CATEGORIES.forEach(cat => {
            document.getElementById('tab-' + cat).innerHTML =
                message('We could not load the questions right now. Please refresh, or chat with support.');
        });
        return;
    }

    FAQ_CATEGORIES.forEach(cat => {
        const section = document.getElementById('tab-' + cat);
        const items = rows.filter(r => r.category === cat);

        section.innerHTML = items.length === 0
            ? message('No questions in this section yet. Chat with support and we will help.')
            : items.map(r => `
                <div class="faq-item" onclick="toggleFaq(this)">
                    <div class="faq-q">
                        <span>${faqEscape(r.question)}</span>
                        <i class="uil uil-angle-down"></i>
                    </div>
                    <div class="faq-a">${formatFaqAnswer(r.answer)}</div>
                </div>
            `).join('');
    });
}


// Open to a specific anchor on load (e.g. faq/#withdrawals)
document.addEventListener('DOMContentLoaded', () => {
    const hash = window.location.hash.replace('#', '');
    if (FAQ_CATEGORIES.includes(hash)) switchTab(hash);
    loadHelpFaqs();
});
