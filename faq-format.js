// ================================================================
// faq-format.js — shared by the landing page and the Help & FAQ page
//
// FAQ answers are stored as plain text in the landing_faqs table.
// This turns that text into safe HTML. Everything is escaped first,
// so nothing typed in the admin panel can inject markup.
//
// What admins can type in an answer:
//   **bold text**            -> semi-bold emphasis
//   - item                   -> bullet list (one "- " per line)
//   [label](https://...)     -> link (http/https only)
//   blank line               -> new paragraph
//   single line break        -> line break
// ================================================================

function faqEscape(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function faqInline(escaped) {
    return escaped
        .replace(/\*\*([^*\n]+?)\*\*/g, '<strong class="faq-strong">$1</strong>')
        .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
            '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

function formatFaqAnswer(text) {
    const lines = faqEscape(text).split(/\r?\n/);
    const blocks = [];
    let para = [];
    let list = null;

    const flushPara = () => { if (para.length) { blocks.push('<p>' + para.join('<br>') + '</p>'); para = []; } };
    const flushList = () => { if (list) { blocks.push('<ul>' + list.map(li => '<li>' + li + '</li>').join('') + '</ul>'); list = null; } };

    lines.forEach(line => {
        const bullet = line.match(/^\s*[-•]\s+(.*)$/);
        if (bullet) {
            flushPara();
            (list = list || []).push(faqInline(bullet[1]));
        } else if (line.trim() === '') {
            flushPara();
            flushList();
        } else {
            flushList();
            para.push(faqInline(line.trim()));
        }
    });
    flushPara();
    flushList();
    return blocks.join('');
}
