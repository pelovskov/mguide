/*
 * Lille, sikker Markdown-oversætter til guiderne.
 *
 * Understøtter:
 *   # Overskrift, ## Underoverskrift, ### ...
 *   **fed**, *kursiv*, _kursiv_, `kode`
 *   [linktekst](https://...), ![billedtekst](https://...billede.jpg)
 *   - punkt / * punkt, 1. nummereret punkt
 *   > fremhævet boks (citat)
 *   --- vandret streg
 *   Tom linje = nyt afsnit. Enkelt linjeskift = linjeskift.
 *
 * Al HTML i teksten escapes, så indholdet kan ikke ødelægge siden eller køre kode.
 * Ældre indhold skrevet i HTML (starter med et tag som <p>) vises som før.
 */
(function () {
    'use strict';

    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const unesc = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

    // Tillad http(s), mailto, tel og relative links
    function sikkerUrl(url) {
        const u = unesc(url).trim();
        if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
        if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return '';      // anden protokol, fx javascript:
        return u;
    }

    function inline(tekst) {
        const gemte = [];
        const gem = html => '\u0000' + (gemte.push(html) - 1) + '\u0000';
        let s = esc(tekst);

        // Kode først, så stjerner i kode ikke tolkes
        s = s.replace(/`([^`]+)`/g, (m, k) => gem('<code>' + k + '</code>'));
        // Billeder og links (gemmes, så URL'er ikke tolkes som kursiv)
        s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, url) => {
            const u = sikkerUrl(url);
            return u ? gem(`<img src="${esc(u)}" alt="${alt}" loading="lazy">`) : m;
        });
        s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, url) => {
            const u = sikkerUrl(url);
            if (!u) return m;
            const ekstern = /^https?:/i.test(u);
            return gem(`<a href="${esc(u)}"${ekstern ? ' target="_blank" rel="noopener"' : ''}>`) + txt + gem('</a>');
        });
        // Fed og kursiv
        s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
        s = s.replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>');
        s = s.replace(/\*(?=\S)([^*]*?\S)\*/g, '<em>$1</em>');
        s = s.replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?=[^\w]|$)/g, '$1<em>$2</em>');

        return s.replace(/\u0000(\d+)\u0000/g, (m, i) => gemte[i]);
    }

    function tilHtml(md) {
        const linjer = String(md || '').replace(/\r\n?/g, '\n').split('\n');
        const ud = [];
        let afsnit = [], liste = null;   // liste = { type: 'ul'|'ol', punkter: [] }

        const lukAfsnit = () => { if (afsnit.length) { ud.push('<p>' + afsnit.map(inline).join('<br>') + '</p>'); afsnit = []; } };
        const lukListe = () => {
            if (liste) { ud.push(`<${liste.type}>` + liste.punkter.map(p => '<li>' + p.map(inline).join('<br>') + '</li>').join('') + `</${liste.type}>`); liste = null; }
        };
        const lukAlt = () => { lukAfsnit(); lukListe(); };

        for (let i = 0; i < linjer.length; i++) {
            const l = linjer[i];
            let m;
            if (!l.trim()) { lukAlt(); continue; }

            if ((m = l.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) {
                lukAlt(); ud.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue;
            }
            if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { lukAlt(); ud.push('<hr>'); continue; }
            if (/^\s{0,3}>/.test(l)) {
                lukAlt();
                const indre = [];
                while (i < linjer.length && /^\s{0,3}>/.test(linjer[i])) { indre.push(linjer[i].replace(/^\s{0,3}>\s?/, '')); i++; }
                i--;
                ud.push('<blockquote>' + tilHtml(indre.join('\n')) + '</blockquote>');
                continue;
            }
            if ((m = l.match(/^\s{0,3}([-*+]|\d+[.)])\s+(.*)$/))) {
                const type = /\d/.test(m[1]) ? 'ol' : 'ul';
                lukAfsnit();
                if (liste && liste.type !== type) lukListe();
                if (!liste) liste = { type, punkter: [] };
                liste.punkter.push([m[2]]);
                continue;
            }
            if (liste && /^\s{2,}\S/.test(l)) {       // indrykket fortsættelse af et punkt
                liste.punkter[liste.punkter.length - 1].push(l.trim());
                continue;
            }
            lukListe();
            afsnit.push(l.trim());
        }
        lukAlt();
        return ud.join('\n');
    }

    // Ældre indhold skrevet direkte i HTML
    const erHtml = s => /^\s*<(p|h[1-6]|div|ul|ol|blockquote|img|table|br|strong|em|b|i|a|span|section)\b/i.test(String(s || ''));

    // Til visning: Markdown → HTML, eller ældre HTML som den er
    const vis = s => (erHtml(s) ? String(s) : tilHtml(s));

    window.mguideMarkdown = { tilHtml, erHtml, vis, inline };
})();
