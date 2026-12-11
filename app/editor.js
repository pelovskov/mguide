/*
 * Redigeringsside for guide.json (tekster, indstillinger og steder).
 * Ældre guides med en separat steder.json flettes automatisk ind ved indlæsning.
 * Kører udelukkende i browseren: intet skrives på serveren. Kladder gemmes i
 * localStorage, og færdige filer hentes ned og uploades manuelt.
 */
(function () {
    'use strict';

    // ---------- Tilstand ----------
    const S = { mappe: '', guide: null, steder: null, server: null };   // S.steder er det samme array som S.guide.steder
    // S.server = { version } når guide-mappen har en opsat gem.php; version = den udgave, redigeringen bygger på
    let aendret = false;
    let fane = 'generelt';
    let aktivSted = -1;
    const aabne = new WeakMap();      // liste -> Set af åbne indeks
    let titelOpdaterere = [];         // funktioner der genberegner element-titler

    const $ = id => document.getElementById(id);

    function el(tag, attr = {}, boern = []) {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(attr)) {
            if (v == null || v === false) continue;
            if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
            else if (k === 'text') e.textContent = v;
            else if (k === 'html') e.innerHTML = v;
            else e.setAttribute(k, v === true ? '' : v);
        }
        (Array.isArray(boern) ? boern : [boern]).forEach(b => b != null && b !== false && e.append(b));
        return e;
    }

    // ---------- Stier i objekter ----------
    function hent(obj, sti) { return sti.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }
    function saet(obj, sti, v) {
        const dele = sti.split('.');
        let o = obj;
        for (let i = 0; i < dele.length - 1; i++) {
            if (typeof o[dele[i]] !== 'object' || o[dele[i]] === null) o[dele[i]] = {};
            o = o[dele[i]];
        }
        const sidste = dele[dele.length - 1];
        if (v === '' || v === undefined || (typeof v === 'number' && isNaN(v))) delete o[sidste];
        else o[sidste] = v;
    }

    const gyldigUrl = u => { if (!u) return true; try { return ['http:', 'https:'].includes(new URL(u, location.href).protocol); } catch (e) { return false; } };
    const nyId = p => p + Date.now().toString(16) + Math.random().toString(16).slice(2, 6);

    // ---------- Kladde / status ----------
    const mappeUrl = m => new URL('../guides/' + encodeURIComponent(m) + '/', location.href).href;
    const kladdeNoegle = m => 'mguide-kladde:' + mappeUrl(m);

    function gemKladde() {
        if (!S.mappe || !S.guide) return;
        try {
            localStorage.setItem(kladdeNoegle(S.mappe), JSON.stringify({ guide: S.guide, tid: new Date().toISOString(), aendret, basis: S.server ? S.server.version : null }));
        } catch (e) { visStatus('Kunne ikke gemme kladde: ' + e.message); }
    }

    function markerAendret() {
        aendret = true;
        gemKladde();
        visStatus();
        titelOpdaterere.forEach(fn => fn());
        if (fane === 'steder') byggFaner();
    }

    function visStatus(tekst) {
        const s = $('status');
        if (tekst) { s.textContent = tekst; s.className = ''; return; }
        s.textContent = aendret ? 'Ikke gemt (kladde gemt i browseren)' : (S.mappe ? 'Mappe: ' + S.mappe : '');
        s.className = aendret ? 'aendret' : '';
    }

    window.addEventListener('beforeunload', e => {
        if (aendret) { e.preventDefault(); e.returnValue = ''; }
    });

    // ---------- Indlæsning ----------
    async function hentJson(url) {
        const r = await fetch(url, { cache: 'no-cache' });
        if (!r.ok) throw new Error(url.split('/').pop() + ': HTTP ' + r.status);
        return r.json();
    }

    function saetData(guide, steder, mappe, kilde, basis) {
        S.guide = guide || {};
        // Steder ligger i guide.json. En separat liste (ældre steder.json) flettes ind.
        if (!Array.isArray(S.guide.steder)) S.guide.steder = Array.isArray(steder) ? steder : [];
        if (S.guide.kort) delete S.guide.kort.data;
        S.steder = S.guide.steder;
        S.mappe = mappe || S.mappe;
        $('mappe').value = S.mappe;
        aendret = false;
        aktivSted = -1;
        const omsat = migrerHtml(S.guide);
        if (omsat) {
            aendret = true;
            kilde = `${omsat} tekstfelt(er) er omsat fra HTML til Markdown – tjek dem og gem.`;
            gemKladde();
        }
        visStatus(kilde);
        byggFaner();
        tegn();
        tjekServer(S.mappe, basis);
    }

    function tilbydKladde(mappe) {
        let k = null;
        try { k = JSON.parse(localStorage.getItem(kladdeNoegle(mappe))); } catch (e) { }
        const harAendringer = k && (k.aendret === true || (k.aendret && (k.aendret.guide || k.aendret.steder)));
        if (!harAendringer) return false;
        const tid = new Date(k.tid).toLocaleString('da-DK');
        if (!confirm(`Der findes en kladde med ugemte ændringer fra ${tid}.\n\nOK = fortsæt med kladden\nAnnuller = brug filerne fra serveren`)) return false;
        saetData(k.guide, k.steder, mappe, 'Kladde indlæst', k.basis || null);
        aendret = true;
        visStatus();
        return true;
    }

    async function hentFraServer() {
        const m = $('mappe').value.trim();
        if (!/^[\w-]+$/.test(m)) { alert('Skriv navnet på guide-mappen (kun bogstaver, tal, - og _).'); return; }
        if (aendret && !confirm('Du har ugemte ændringer. Vil du hente en anden guide alligevel?')) return;
        if (tilbydKladde(m)) return;
        try {
            const guide = await hentJson(mappeUrl(m) + 'guide.json');
            let steder = null, kilde = 'Hentet fra server';
            if (!Array.isArray(guide.steder)) {
                // Ældre guide: stederne ligger i en separat fil
                try {
                    steder = await hentJson(mappeUrl(m) + (guide.kort && guide.kort.data || 'steder.json'));
                    kilde = 'Hentet – steder.json er flettet ind. Gem guide.json for at samle alt i én fil.';
                } catch (e) { steder = []; }
            }
            saetData(guide, steder, m, kilde);
            if (steder && steder.length) { aendret = true; gemKladde(); }
            history.replaceState(null, '', '?guide=' + encodeURIComponent(m));
        } catch (e) {
            alert('Kunne ikke hente guiden: ' + e.message);
        }
    }

    async function nyFraSkabelon() {
        if (aendret && !confirm('Du har ugemte ændringer. Vil du starte en ny guide alligevel?')) return;
        const m = (prompt('Navn på den nye guide-mappe (fx himmelev):', '') || '').trim();
        if (!m) return;
        if (!/^[\w-]+$/.test(m)) { alert('Brug kun bogstaver, tal, - og _.'); return; }
        try {
            const g = await hentJson('../guides/_skabelon/guide.json');
            saetData(g, null, m, 'Ny guide fra skabelon');
            aendret = true;
            gemKladde();
            visStatus();
        } catch (e) { alert('Kunne ikke hente skabelonen: ' + e.message); }
    }

    function aabnFiler(ev) {
        const filer = [...ev.target.files];
        ev.target.value = '';
        if (!filer.length) return;
        Promise.all(filer.map(f => f.text().then(t => ({ navn: f.name, data: JSON.parse(t) }))))
            .then(res => {
                let guide = S.guide, steder = null;
                res.forEach(r => { if (Array.isArray(r.data)) steder = r.data; else guide = r.data; });
                if (!guide) guide = {};
                if (steder) delete guide.steder;   // en åbnet steder.json erstatter stederne
                const m = $('mappe').value.trim() || S.mappe || prompt('Hvilken guide-mappe hører filerne til? (bruges til forhåndsvisning og kladde)', '') || '';
                saetData(guide, steder, m.trim(), 'Åbnet: ' + res.map(r => r.navn).join(', '));
                if (steder) { aendret = true; gemKladde(); visStatus(); }
            })
            .catch(e => alert('Filen kunne ikke læses som JSON: ' + e.message));
    }

    // ---------- Gem / forhåndsvis ----------
    function download(navn, data) {
        const blob = new Blob([JSON.stringify(data, null, 4) + '\n'], { type: 'application/json' });
        const a = el('a', { href: URL.createObjectURL(blob), download: navn });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }

    // Den færdige guide.json, klar til at gemme (null hvis brugeren fortryder pga. fejl)
    function lavGemData() {
        if (!S.guide) return null;
        const fejl = S.steder.map((st, i) => [i, stedFejl(st, i)]).filter(([, f]) => f);
        if (fejl.length && !confirm(`${fejl.length} sted(er) har fejl, fx:\n\n` +
            fejl.slice(0, 5).map(([i, f]) => `• ${S.steder[i].navn || '(uden navn)'}: ${f}`).join('\n') + '\n\nGem alligevel?')) return null;
        const data = JSON.parse(JSON.stringify(S.guide));
        data.steder.forEach(k => {
            ['lat', 'lng'].forEach(x => { if (k[x] !== undefined && k[x] !== '') k[x] = Number(k[x]); });
        });
        if (data.kort) delete data.kort.data;
        migrerHtml(data);   // HTML skrevet direkte i et felt gemmes som Markdown
        return data;
    }

    function gemGuide() {
        const data = lavGemData();
        if (!data) return;
        download('guide.json', data);
        aendret = false; gemKladde(); visStatus();
    }

    // ---------- Gem på serveren (gem.php i guide-mappen) ----------
    let husketKodeord = null;   // kun i hukommelsen, glemmes når siden lukkes eller der skiftes guide
    let husketTil = '';

    async function tjekServer(mappe, basis) {
        S.server = null;
        $('gem-server').hidden = true;
        if (!mappe) return;
        if (husketTil !== mappe) { husketKodeord = null; husketTil = mappe; }
        // Fortæl i statuslinjen, hvorfor "Gem på serveren" ikke kan bruges (ingen besked, hvis der ingen gem.php er)
        const hvorfor = tekst => { if (mappe === S.mappe) visStatus('Gem på serveren ikke tilgængelig: ' + tekst); };
        let r;
        try {
            r = await fetch(mappeUrl(mappe) + 'gem.php?status', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        } catch (e) { return hvorfor('kunne ikke kontakte gem.php (' + e.message + ').'); }
        if (r.status === 404) return;   // ingen gem.php i mappen – kun download
        const tekst = await r.text();
        let j = null;
        try { j = JSON.parse(tekst); } catch (e) { }
        if (!r.ok) return hvorfor(`gem.php svarede med fejl ${r.status}` + (j && j.fejl ? ': ' + j.fejl : tekst.trim() ? ': ' + tekst.trim().slice(0, 80) : '.'));
        if (!j) return hvorfor(/<\?php/.test(tekst) ? 'PHP kører ikke på serveren (gem.php vises som tekst).' : 'gem.php svarede ikke som forventet.');
        if (mappe !== S.mappe) return;
        if (j.opsat !== true) return hvorfor('gem.php er ikke sat op – åbn ' + mappeUrl(mappe) + 'gem.php for at vælge kodeord.');
        S.server = { version: basis || j.version || '' };
        $('gem-server').hidden = false;
    }

    function spoergKodeord(fejltekst) {
        return new Promise(ok => {
            const dlg = $('kode-dialog');
            const inp = $('kode-input');
            $('kode-fejl').textContent = fejltekst || '';
            $('kode-fejl').hidden = !fejltekst;
            $('kode-guide').textContent = S.mappe;
            inp.value = '';
            const luk = v => { dlg.close(); ok(v); };
            $('kode-form').onsubmit = e => { e.preventDefault(); if (inp.value) luk({ kodeord: inp.value, husk: $('kode-husk').checked }); };
            $('kode-annuller').onclick = () => luk(null);
            dlg.oncancel = e => { e.preventDefault(); luk(null); };
            dlg.showModal();
            inp.focus();
        });
    }

    async function gemPaaServer() {
        if (!S.server) return;
        const data = lavGemData();
        if (!data) return;
        const indhold = JSON.stringify(data, null, 4) + '\n';
        let basis = S.server.version;
        let fejltekst = '';
        const knap = $('gem-server');

        for (let forsoeg = 0; forsoeg < 6; forsoeg++) {
            let kodeord = husketKodeord, husk = true;
            if (!kodeord) {
                const svar = await spoergKodeord(fejltekst);
                if (!svar) { visStatus(); return; }
                ({ kodeord, husk } = svar);
            }
            knap.disabled = true; visStatus('Gemmer på serveren …');
            let r, j = {};
            try {
                r = await fetch(mappeUrl(S.mappe) + 'gem.php', {
                    method: 'POST', cache: 'no-store',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ kodeord, indhold, basis })
                });
                try { j = await r.json(); } catch (e) { }
            } catch (e) {
                knap.disabled = false; visStatus('Kunne ikke nå serveren: ' + e.message); return;
            } finally { knap.disabled = false; }

            if (r.ok && j.ok) {
                husketKodeord = husk ? kodeord : null;
                S.server.version = j.version;
                aendret = false; gemKladde();
                visStatus('Gemt på serveren kl. ' + new Date().toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' }));
                return;
            }
            if (r.status === 401) { husketKodeord = null; fejltekst = j.fejl || 'Forkert kodeord.'; continue; }
            if (r.status === 409) {
                if (!confirm('Guiden er ændret på serveren, siden du hentede den – måske har en anden gemt i mellemtiden.\n\n' +
                    'OK = overskriv alligevel med din udgave (den anden udgave gemmes som sikkerhedskopi på serveren)\n' +
                    'Annuller = gem ikke nu. Dine ændringer ligger stadig som kladde her i browseren.')) { visStatus(); return; }
                basis = j.version || null;
                husketKodeord = kodeord;   // kodeordet var rigtigt
                continue;
            }
            husketKodeord = null;
            visStatus('Ikke gemt: ' + (j.fejl || ('serverfejl ' + r.status)));
            alert('Guiden blev ikke gemt på serveren.\n\n' + (j.fejl || ('Serverfejl ' + r.status)) + '\n\nDu kan stadig bruge "Gem guide.json" og lægge filen op selv.');
            return;
        }
    }

    function forhaandsvis() {
        if (!S.guide) return;
        if (!S.mappe) { alert('Angiv guide-mappen først (feltet øverst).'); return; }
        gemKladde();
        window.open(mappeUrl(S.mappe) + '?kladde', 'mguide-vis');
    }

    // ---------- Felter ----------
    /**
     * Et redigerbart felt bundet til obj[sti].
     * type: text | textarea | html | url | billede | farve | tal | check | valg
     */
    function felt(obj, sti, label, type = 'text', opt = {}) {
        const vaerdi = hent(obj, sti);
        let input, ekstra = null;

        const opdater = v => { saet(obj, sti, v); if (opt.efter) opt.efter(v); markerAendret(); };

        switch (type) {
            case 'textarea': {
                input = el('textarea', { rows: opt.rows || null });
                input.value = vaerdi ?? '';
                input.addEventListener('input', () => opdater(input.value));
                break;
            }
            case 'markdown': {
                const ta = el('textarea', { class: 'md', rows: opt.rows || 6 });
                ta.value = vaerdi ?? '';
                const vis = el('div', { class: 'md-vis' });
                const tegnVis = () => {
                    vis.innerHTML = ta.value.trim() ? window.mguideMarkdown.tilHtml(ta.value) : '<em class="tom-tekst">(tom)</em>';
                };
                tegnVis();
                ta.addEventListener('input', () => { tegnVis(); opdater(ta.value); });
                input = el('div', { class: 'md-felt' }, [mdKnapper(ta), ta]);
                ekstra = el('div', {}, [
                    el('small', { class: 'md-hjaelp', html: '<code>**fed**</code> <code>*kursiv*</code> <code>[tekst](https://…)</code> <code>- punkt</code> <code>## Overskrift</code> <code>&gt; boks</code> · Tom linje = nyt afsnit' }),
                    el('div', { class: 'md-vis-titel', text: 'Sådan ser det ud:' }),
                    vis
                ]);
                break;
            }
            case 'farve': {
                const tekst = el('input', { type: 'text', placeholder: '#rrggbb' });
                const vaelger = el('input', { type: 'color', 'aria-label': label + ' (farvevælger)' });
                tekst.value = vaerdi || '';
                vaelger.value = /^#[0-9a-f]{6}$/i.test(vaerdi || '') ? vaerdi : '#000000';
                vaelger.addEventListener('input', () => { tekst.value = vaelger.value; opdater(vaelger.value); });
                tekst.addEventListener('input', () => {
                    if (/^#[0-9a-f]{6}$/i.test(tekst.value)) vaelger.value = tekst.value;
                    opdater(tekst.value.trim());
                });
                input = el('div', { class: 'farve' }, [vaelger, tekst]);
                break;
            }
            case 'tal': {
                input = el('input', { type: 'number', step: opt.step || 'any' });
                input.value = vaerdi ?? '';
                input.addEventListener('input', () => opdater(input.value === '' ? '' : Number(input.value)));
                break;
            }
            case 'check': {
                input = el('input', { type: 'checkbox' });
                input.checked = !!vaerdi;
                input.addEventListener('change', () => opdater(input.checked));
                return el('label', { class: 'felt check' + (opt.bred ? ' bred' : '') }, [input, el('span', { text: label })]);
            }
            case 'valg': {
                input = el('select');
                (opt.valg || []).forEach(([v, t]) => input.append(el('option', { value: v, text: t })));
                if (vaerdi != null && ![...input.options].some(o => o.value === vaerdi)) input.append(el('option', { value: vaerdi, text: vaerdi + ' (ukendt)' }));
                input.value = vaerdi ?? (opt.valg && opt.valg[0] ? opt.valg[0][0] : '');
                input.addEventListener('change', () => opdater(input.value));
                break;
            }
            default: { // text, url, billede
                input = el('input', { type: type === 'text' ? 'text' : 'url', placeholder: opt.placeholder || null, spellcheck: type === 'text' ? null : 'false' });
                input.value = vaerdi ?? '';
                if (type === 'billede') {
                    ekstra = el('img', { class: 'thumb', alt: '' });
                    const vis = () => { const ok = input.value && gyldigUrl(input.value); ekstra.style.display = ok ? '' : 'none'; if (ok) ekstra.src = input.value; };
                    ekstra.onerror = () => { ekstra.style.display = 'none'; };
                    input.addEventListener('change', vis); vis();
                }
                const tjek = () => input.classList.toggle('ugyldig', type !== 'text' && !gyldigUrl(input.value.trim()));
                input.addEventListener('input', () => { tjek(); opdater(input.value.trim() === '' ? '' : (type === 'text' ? input.value : input.value.trim())); });
                tjek();
            }
        }
        if (opt.data) Object.entries(opt.data).forEach(([k, v]) => input.dataset[k] = v);
        return el(type === 'markdown' ? 'div' : 'label', { class: 'felt' + (opt.bred || type === 'markdown' || type === 'textarea' ? ' bred' : '') }, [
            el('span', { text: label }), input, opt.hjaelp ? el('small', { text: opt.hjaelp }) : null, ekstra
        ]);
    }

    // ---------- Markdown-hjælp ----------
    function mdKnapper(ta) {
        const skift = (fn) => e => {
            e.preventDefault();
            const a = ta.selectionStart, b = ta.selectionEnd, v = ta.value;
            const [ny, selA, selB] = fn(v.slice(0, a), v.slice(a, b), v.slice(b));
            ta.value = ny; ta.focus(); ta.setSelectionRange(selA, selB);
            ta.dispatchEvent(new Event('input'));
        };
        const omkrans = (pre, post, tom) => skift((foer, valgt, efter) => {
            const t = valgt || tom;
            return [foer + pre + t + post + efter, foer.length + pre.length, foer.length + pre.length + t.length];
        });
        const linjer = (praefiks) => skift((foer, valgt, efter) => {
            const start = foer.lastIndexOf('\n') + 1;
            const blok = foer.slice(start) + (valgt || '');
            const ny = blok.split('\n').map((l, i) => (typeof praefiks === 'function' ? praefiks(i) : praefiks) + l.replace(/^(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s?)/, '')).join('\n');
            const v = foer.slice(0, start) + ny + efter;
            return [v, start, start + ny.length];
        });
        const link = (billede) => skift((foer, valgt, efter) => {
            const url = (prompt(billede ? 'Adresse (URL) på billedet:' : 'Adresse (URL) til linket:', 'https://') || '').trim();
            if (!url || url === 'https://') return [foer + valgt + efter, foer.length, foer.length + valgt.length];
            const t = valgt || (billede ? 'Billedtekst' : 'linktekst');
            const md = (billede ? '!' : '') + '[' + t + '](' + url + ')';
            return [foer + md + efter, foer.length + (billede ? 2 : 1), foer.length + (billede ? 2 : 1) + t.length];
        });
        const knap = (tekst, titel, fn) => el('button', { type: 'button', class: 'lille', title: titel, 'aria-label': titel, html: tekst, onclick: fn });
        return el('div', { class: 'md-knapper' }, [
            knap('<b>B</b>', 'Fed', omkrans('**', '**', 'fed tekst')),
            knap('<i>K</i>', 'Kursiv', omkrans('*', '*', 'kursiv tekst')),
            knap('Overskrift', 'Overskrift', linjer('## ')),
            knap('• Punkter', 'Punktliste', linjer('- ')),
            knap('1. Numre', 'Nummereret liste', linjer(i => (i + 1) + '. ')),
            knap('❝ Boks', 'Fremhævet boks', linjer('> ')),
            knap('🔗 Link', 'Indsæt link', link(false)),
            knap('🖼 Billede', 'Indsæt billede', link(true))
        ]);
    }

    // Omsæt ældre HTML-indhold til Markdown
    function htmlTilMd(html) {
        const doc = new DOMParser().parseFromString(String(html), 'text/html');
        const BLOK = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|HR|SECTION|TABLE)$/;
        const inl = n => {
            if (n.nodeType === 3) return n.textContent.replace(/\s+/g, ' ');
            if (n.nodeType !== 1) return '';
            const indre = () => [...n.childNodes].map(inl).join('');
            switch (n.tagName) {
                case 'STRONG': case 'B': { const t = indre().trim(); return t ? '**' + t + '**' : ''; }
                case 'EM': case 'I': { const t = indre().trim(); return t ? '*' + t + '*' : ''; }
                case 'CODE': return '`' + n.textContent + '`';
                case 'BR': return '\n';
                case 'A': return '[' + indre().trim() + '](' + (n.getAttribute('href') || '') + ')';
                case 'IMG': return '![' + (n.getAttribute('alt') || '') + '](' + (n.getAttribute('src') || '') + ')';
                default: return indre();
            }
        };
        const blokke = parent => {
            const ud = []; let buf = '';
            const flush = () => { const t = buf.replace(/[ \t]*\n[ \t]*/g, '\n').trim(); if (t) ud.push(t); buf = ''; };
            [...parent.childNodes].forEach(n => {
                if (n.nodeType !== 1 || !BLOK.test(n.tagName)) { buf += inl(n); return; }
                flush();
                const t = n.tagName;
                if (/^H[1-6]$/.test(t)) ud.push('#'.repeat(+t[1]) + ' ' + inl(n).trim());
                else if (t === 'HR') ud.push('---');
                else if (t === 'UL' || t === 'OL') ud.push([...n.children].filter(li => li.tagName === 'LI')
                    .map((li, i) => (t === 'OL' ? (i + 1) + '. ' : '- ') + inl(li).trim().replace(/\n/g, '\n  ')).join('\n'));
                else if (t === 'BLOCKQUOTE' || (t === 'DIV' && n.classList.contains('boks')))
                    ud.push(blokke(n).split('\n').map(l => l ? '> ' + l : '>').join('\n'));
                else if (t === 'DIV' || t === 'SECTION') { const indre = blokke(n); if (indre) ud.push(indre); }
                else { const p = inl(n).replace(/[ \t]*\n[ \t]*/g, '\n').trim(); if (p) ud.push(p); }
            });
            flush();
            return ud.join('\n\n');
        };
        return blokke(doc.body).replace(/\n{3,}/g, '\n\n').trim();
    }

    // Find felter med ældre HTML og omsæt dem. Returnerer antal omsatte felter.
    function migrerHtml(G) {
        let n = 0;
        const tjek = (obj, k) => { if (obj && typeof obj[k] === 'string' && window.mguideMarkdown.erHtml(obj[k])) { obj[k] = htmlTilMd(obj[k]); n++; } };
        tjek(G.fakta, 'intro');
        ((G.fakta && G.fakta.punkter) || []).forEach(p => tjek(p, 'svar'));
        (G.sider || []).forEach(sd => tjek(sd, 'indhold'));
        (G.steder || []).forEach(st => tjek(st, 'beskrivelse'));
        return n;
    }

    const sektion = (titel, hjaelp, boern) => el('section', { class: 'sektion' }, [
        el('h2', { text: titel }), hjaelp ? el('p', { class: 'hjaelp', text: hjaelp }) : null, ...boern
    ]);
    const felter = boern => el('div', { class: 'felter' }, boern);

    // ---------- Lister ----------
    function liste(arr, { titel, advarsel, indhold, ny, nyTekst, onAaben, filter }) {
        if (!aabne.has(arr)) aabne.set(arr, new Set());
        const aaben = aabne.get(arr);
        const wrap = el('div', { class: 'liste' });

        arr.forEach((item, i) => {
            if (filter && !filter(item)) return;
            const erAaben = aaben.has(i);
            const titelEl = el('span', { class: 'titel' });
            const advEl = el('span', { class: 'advarsel' });
            const opd = () => {
                titelEl.innerHTML = '';
                titelEl.append(titel(item, i) || el('em', { text: '(uden titel)' }));
                advEl.textContent = advarsel ? (advarsel(item, i) || '') : '';
            };
            opd(); titelOpdaterere.push(opd);

            const flyt = (d, e) => {
                e.stopPropagation();
                const j = i + d; if (j < 0 || j >= arr.length) return;
                [arr[i], arr[j]] = [arr[j], arr[i]];
                aaben.clear(); if (erAaben) aaben.add(j);
                if (onAaben && erAaben) onAaben(j);
                markerAendret(); tegn();
            };
            const top = el('div', {
                class: 'element-top', role: 'button', tabindex: '0', 'aria-expanded': String(erAaben),
                onclick: () => { erAaben ? aaben.delete(i) : aaben.add(i); if (onAaben) onAaben(erAaben ? -1 : i); tegn(); },
                onkeydown: e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.currentTarget.click(); } }
            }, [
                el('span', { text: erAaben ? '▾' : '▸', 'aria-hidden': 'true' }), titelEl, advEl,
                el('button', { class: 'lille', title: 'Flyt op', 'aria-label': 'Flyt op', text: '↑', disabled: i === 0, onclick: e => flyt(-1, e) }),
                el('button', { class: 'lille', title: 'Flyt ned', 'aria-label': 'Flyt ned', text: '↓', disabled: i === arr.length - 1, onclick: e => flyt(1, e) }),
                el('button', {
                    class: 'lille fare', text: 'Slet', onclick: e => {
                        e.stopPropagation();
                        if (!confirm('Slet "' + (titelEl.textContent || 'element') + '"?')) return;
                        arr.splice(i, 1); aaben.clear(); if (onAaben) onAaben(-1);
                        markerAendret(); tegn();
                    }
                })
            ]);
            wrap.append(el('div', { class: 'element' + (erAaben ? ' aktiv' : '') }, [top, erAaben ? el('div', { class: 'element-krop' }, indhold(item, i)) : null]));
        });

        const bund = el('div', { class: 'liste-bund' }, [
            el('button', {
                text: nyTekst || '+ Tilføj', onclick: () => {
                    arr.push(ny()); aaben.clear(); aaben.add(arr.length - 1);
                    if (onAaben) onAaben(arr.length - 1);
                    markerAendret(); tegn();
                }
            })
        ]);
        return el('div', {}, [wrap, bund]);
    }

    // ---------- Faner ----------
    const FANER = [
        ['generelt', 'Generelt'], ['forside', 'Forside'], ['menu', 'Menu & sider'],
        ['kort', 'Kort'], ['fakta', 'Fakta'], ['medier', 'Lyd & Galleri'], ['steder', 'Steder']
    ];

    function byggFaner() {
        $('faner').replaceChildren(...FANER.map(([id, navn]) => el('button', {
            role: 'tab', 'aria-selected': String(id === fane), text: navn + (id === 'steder' && S.steder ? ` (${S.steder.length})` : ''),
            onclick: () => { fane = id; byggFaner(); tegn(); }
        })));
    }

    function tegn() {
        titelOpdaterere = [];
        if (stederKort) { stederKort.remove(); stederKort = null; }
        if (!S.guide) return;
        const G = S.guide;
        const ind = $('indhold');
        const scroll = window.scrollY;
        ind.replaceChildren(...(TEGN[fane] || (() => []))(G));
        window.scrollTo(0, scroll);
        if (fane === 'steder') initStederKort();
    }

    const TEGN = {
        generelt: G => [
            sektion('Navn og logo', null, [felter([
                felt(G, 'navn', 'Områdets navn'),
                felt(G, 'sideTitel', 'Titel i browserfanen'),
                felt(G, 'logo.bogstav', 'Logo-bogstav', 'text', { hjaelp: 'Ét bogstav i den farvede firkant' }),
                felt(G, 'logo.tekst', 'Logo-tekst'),
                felt(G, 'logo.fremhaevet', 'Logo, fremhævet ord', 'text', { hjaelp: 'Vises i primærfarven, fx "Guiden"' })
            ])]),
            sektion('Farver', null, [felter([
                felt(G, 'farver.primaer', 'Primær (knapper, fremhævning)', 'farve'),
                felt(G, 'farver.moerk', 'Mørk (tekst, kortvindue)', 'farve'),
                felt(G, 'farver.info', 'Info (tekstsider, kortets sidepanel)', 'farve'),
                felt(G, 'farver.fakta', 'Fakta', 'farve'),
                felt(G, 'farver.medier', 'Lyd & Galleri', 'farve')
            ])]),
            sektion('Footer', null, [felter([
                felt(G, 'footer.linje1', 'Linje 1'),
                felt(G, 'footer.linje2', 'Linje 2')
            ])])
        ],

        forside: G => [
            sektion('Topbillede (hero)', null, [felter([
                felt(G, 'hero.billede', 'Baggrundsbillede (URL)', 'billede', { bred: true }),
                felt(G, 'hero.overskrift', 'Overskrift, linje 1'),
                felt(G, 'hero.fremhaevet', 'Overskrift, linje 2 (fremhævet)'),
                felt(G, 'hero.tekst', 'Indledning', 'textarea', { rows: 3 })
            ])])
        ],

        menu: G => {
            G.menu = G.menu || []; G.sider = G.sider || [];
            const maal = () => [['kort', 'Kortet'], ['fakta', 'Fakta'], ['medier', 'Lyd & Galleri'],
                ...G.sider.filter(s => s.id).map(s => [s.id, 'Side: ' + (s.titel || s.id)])];
            return [
                sektion('Menupunkter', 'Vises i toppen af forsiden og i mobilmenuen.', [liste(G.menu, {
                    titel: m => m.tekst ? `${m.tekst} → ${m.aabn || '?'}` : '',
                    indhold: m => felter([felt(m, 'tekst', 'Tekst'), felt(m, 'aabn', 'Åbner', 'valg', { valg: maal() })]),
                    ny: () => ({ tekst: 'Nyt punkt', aabn: 'kort' }), nyTekst: '+ Tilføj menupunkt'
                })]),
                sektion('Tekstsider', 'Sider som "Om" og "Kontakt". Id bruges i menuen og i direkte links (fx …/#om).', [liste(G.sider, {
                    titel: s => s.titel ? `${s.titel}` : '',
                    advarsel: (s, i) => !/^[\w-]+$/.test(s.id || '') ? 'Ugyldigt id' :
                        G.sider.findIndex(x => x.id === s.id) !== i ? 'Id bruges to gange' :
                        ['kort', 'fakta', 'medier', 'link'].includes(s.id) ? 'Id er reserveret' : '',
                    indhold: s => felter([
                        felt(s, 'id', 'Id', 'text', { hjaelp: 'Kun bogstaver, tal, - og _' }),
                        felt(s, 'titel', 'Titel'),
                        felt(s, 'indhold', 'Indhold', 'markdown', { rows: 10 })
                    ]),
                    ny: () => ({ id: 'side' + (G.sider.length + 1), titel: 'Ny side', indhold: '## Overskrift\n\nTekst.' }),
                    nyTekst: '+ Tilføj side'
                })])
            ];
        },

        kort: G => [
            sektion('Kortet på forsiden', null, [felter([
                felt(G, 'kort.titel', 'Titel'), felt(G, 'kort.knap', 'Knaptekst'),
                felt(G, 'kort.tekst', 'Tekst', 'textarea', { rows: 2 })
            ])]),
            sektion('Kortvinduet', null, [felter([
                felt(G, 'kort.vinduesTitel', 'Vinduets titel'),
                felt(G, 'kort.overskrift', 'Sidepanel, overskrift'),
                felt(G, 'kort.underoverskrift', 'Sidepanel, undertitel')
            ])])
        ],

        fakta: G => {
            G.fakta = G.fakta || {}; G.fakta.punkter = G.fakta.punkter || [];
            return [
                sektion('Fakta-kortet', null, [felter([
                    felt(G, 'fakta.titel', 'Titel'), felt(G, 'fakta.knap', 'Knaptekst'),
                    felt(G, 'fakta.vinduesTitel', 'Vinduets titel'),
                    felt(G, 'fakta.sektionsTitel', 'Overskrift over spørgsmålene', 'text', { placeholder: 'Hvad vil du vide?' }),
                    felt(G, 'fakta.tekst', 'Tekst', 'textarea', { rows: 2 }),
                    felt(G, 'fakta.intro', 'Intro øverst i vinduet (valgfri)', 'markdown', { rows: 3 })
                ])]),
                sektion('Spørgsmål og svar', 'Fire tilfældige spørgsmål vises på forsiden.', [liste(G.fakta.punkter, {
                    titel: p => p.spoergsmaal || '',
                    advarsel: p => !p.svar ? 'Mangler svar' : '',
                    indhold: p => felter([felt(p, 'spoergsmaal', 'Spørgsmål', 'text', { bred: true }), felt(p, 'svar', 'Svar', 'markdown')]),
                    ny: () => ({ spoergsmaal: '', svar: '' }), nyTekst: '+ Tilføj spørgsmål'
                })])
            ];
        },

        medier: G => {
            G.medier = G.medier || {}; G.medier.links = G.medier.links || [];
            return [
                sektion('Lyd & Galleri-kortet', null, [felter([
                    felt(G, 'medier.titel', 'Titel'), felt(G, 'medier.knap', 'Knaptekst'),
                    felt(G, 'medier.vinduesTitel', 'Vinduets titel'),
                    felt(G, 'medier.tekst', 'Tekst', 'textarea', { rows: 2 })
                ])]),
                sektion('Links', 'Fx et galleri eller en singlefile.html med lydfortællinger. "Åbn i ny fane" fra: vises i et vindue inde i guiden (kræver at siden tillader det – sider på dit eget webhotel virker).', [liste(G.medier.links, {
                    titel: l => l.titel ? `${l.titel}` : '',
                    advarsel: l => !l.url ? 'Mangler URL' : !gyldigUrl(l.url) ? 'Ugyldig URL' : '',
                    indhold: l => felter([
                        felt(l, 'titel', 'Titel'),
                        felt(l, 'type', 'Ikon', 'valg', { valg: [['galleri', 'Galleri'], ['lyd', 'Lyd'], ['video', 'Video'], ['link', 'Link']] }),
                        felt(l, 'url', 'URL', 'url', { bred: true }),
                        felt(l, 'tekst', 'Tekst', 'textarea', { rows: 2 }),
                        felt(l, 'knap', 'Knaptekst (valgfri)'),
                        felt(l, 'farve', 'Farve (valgfri)', 'farve'),
                        felt(l, 'nyFane', 'Åbn i ny fane', 'check')
                    ]),
                    ny: () => ({ type: 'link', titel: 'Nyt link', tekst: '', url: '', nyFane: false }), nyTekst: '+ Tilføj link'
                })])
            ];
        },

        steder: () => {
            const sted = S.steder;
            const typer = [...new Set(sted.map(s => s.type).filter(Boolean))].sort();
            const soeg = el('input', { class: 'soeg', type: 'search', placeholder: 'Filtrer steder…', value: stedFilter });
            soeg.addEventListener('input', () => { stedFilter = soeg.value; tegn(); const s = document.querySelector('.soeg'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); });
            return [
                sektion('Steder på kortet', null, [
                    el('div', { id: 'steder-kort' }),
                    el('p', { class: 'kort-hjaelp', text: 'Åbn et sted i listen, og klik på kortet eller træk i markøren for at placere det. Klik på en markør for at åbne stedet.' }),
                    el('div', { class: 'liste-bund', style: 'margin:0 0 .75rem' }, [soeg]),
                    el('datalist', { id: 'typer' }, typer.map(t => el('option', { value: t }))),
                    liste(sted, {
                        filter: s => !stedFilter || JSON.stringify(s).toLowerCase().includes(stedFilter.toLowerCase()),
                        titel: s => s.navn ? el('span', {}, [document.createTextNode(s.navn + ' '), el('em', { text: s.type || '' })]) : '',
                        advarsel: (s, i) => stedFejl(s, i),
                        onAaben: i => { aktivSted = i; },
                        indhold: (s, i) => [felter([
                            felt(s, 'navn', 'Navn'),
                            typeFelt(s),
                            felt(s, 'beskrivelse', 'Beskrivelse', 'markdown', { rows: 4 }),
                            adresseFelt(s, i),
                            felt(s, 'lat', 'Breddegrad (lat)', 'tal', { data: { sted: i, k: 'lat' }, efter: () => flytMarkoer(i) }),
                            felt(s, 'lng', 'Længdegrad (lng)', 'tal', { data: { sted: i, k: 'lng' }, efter: () => flytMarkoer(i) }),
                            felt(s, 'aabningstider', 'Åbningstider'),
                            felt(s, 'hjemmeside', 'Hjemmeside', 'url'),
                            felt(s, 'billed_url', 'Billede (URL)', 'billede', { bred: true }),
                            felt(s, 'id', 'Id', 'text', { hjaelp: 'Unikt. Ændres normalt ikke – det bruges i delingslinket.' }),
                            delingsFelt(s)
                        ])],
                        ny: () => {
                            const c = stederKort ? stederKort.getCenter() : null;
                            return { id: nyId('sted_'), navn: '', type: '', beskrivelse: '', adresse: '', lat: c ? +c.lat.toFixed(6) : '', lng: c ? +c.lng.toFixed(6) : '' };
                        },
                        nyTekst: '+ Tilføj sted'
                    })
                ])
            ];
        }
    };

    // ---------- Steder ----------
    let stedFilter = '';
    let stederKort = null, markoerer = [];

    function stedFejl(s, i) {
        if (!s.navn) return 'Mangler navn';
        const lat = parseFloat(s.lat), lng = parseFloat(s.lng);
        if (isNaN(lat) || isNaN(lng)) return 'Mangler position';
        if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return 'Ugyldig position';
        if (!s.id) return 'Mangler id';
        if (S.steder.findIndex(x => x.id === s.id) !== i) return 'Id bruges to gange';
        if (!gyldigUrl(s.hjemmeside) || !gyldigUrl(s.billed_url)) return 'Ugyldig URL';
        return '';
    }

    function typeFelt(s) {
        const f = felt(s, 'type', 'Kategori', 'text', { hjaelp: 'Bruges som filter på kortet. Vælg en eksisterende eller skriv en ny.' });
        f.querySelector('input').setAttribute('list', 'typer');
        return f;
    }

    // Direkte link til stedet på kortet – til QR-koder og SMS
    function delingsFelt(s) {
        const url = () => S.mappe && s.id ? mappeUrl(S.mappe) + '#sted=' + encodeURIComponent(s.id) : '';
        const input = el('input', { type: 'text', readonly: true, spellcheck: 'false' });
        input.value = url() || '(angiv guide-mappe og id)';
        input.addEventListener('focus', () => input.select());
        const knap = el('button', {
            type: 'button', text: 'Kopiér', onclick: async e => {
                e.preventDefault();
                const u = url(); if (!u) return;
                try { await navigator.clipboard.writeText(u); knap.textContent = '✓ Kopieret'; }
                catch (err) { input.focus(); input.select(); knap.textContent = 'Tryk Ctrl+C'; }
                setTimeout(() => { knap.textContent = 'Kopiér'; }, 2000);
            }
        });
        const raekke = el('div', { class: 'link-raekke' }, [input, knap]);
        return el('div', { class: 'felt bred' }, [
            el('span', { text: 'Delingslink (til QR-kode eller SMS)' }), raekke,
            el('small', { text: 'Åbner guiden direkte på dette sted. Virker, når guide.json er gemt og uploadet.' })
        ]);
    }

    function adresseFelt(s, i) {
        const f = felt(s, 'adresse', 'Adresse');
        const input = f.querySelector('input');
        const fundne = el('div', { class: 'fundne' });
        const knap = el('button', {
            type: 'button', text: 'Find på kort', onclick: async e => {
                e.preventDefault();
                const q = input.value.trim(); if (!q) return;
                knap.disabled = true; fundne.replaceChildren(el('small', { text: 'Søger…' }));
                try {
                    const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=dk&q=' + encodeURIComponent(q), { headers: { 'Accept-Language': 'da' } });
                    const res = await r.json();
                    fundne.replaceChildren(...(res.length ? res.map(x => el('button', {
                        type: 'button', text: x.display_name, onclick: ev => {
                            ev.preventDefault(); saetPosition(i, +(+x.lat).toFixed(6), +(+x.lon).toFixed(6), true); fundne.replaceChildren();
                        }
                    })) : [el('small', { text: 'Ingen resultater.' })]));
                } catch (err) { fundne.replaceChildren(el('small', { text: 'Opslag fejlede: ' + err.message })); }
                knap.disabled = false;
            }
        });
        const raekke = el('div', { class: 'adr-raekke' });
        input.replaceWith(raekke);
        raekke.append(input, knap);
        f.append(fundne, el('small', { text: 'Adresseopslag via OpenStreetMap (Nominatim).' }));
        return f;
    }

    function saetPosition(i, lat, lng, zoom) {
        const s = S.steder[i]; if (!s) return;
        s.lat = lat; s.lng = lng;
        document.querySelectorAll(`[data-sted="${i}"]`).forEach(inp => { inp.value = inp.dataset.k === 'lat' ? lat : lng; });
        markerAendret();
        flytMarkoer(i);
        if (zoom && stederKort) stederKort.setView([lat, lng], Math.max(stederKort.getZoom(), 17));
    }

    function flytMarkoer(i) {
        const s = S.steder[i], m = markoerer[i];
        const lat = parseFloat(s && s.lat), lng = parseFloat(s && s.lng);
        if (!stederKort || isNaN(lat) || isNaN(lng)) return;
        if (m) { m.setLatLng([lat, lng]); return; }
        // Nyt sted fik først nu en gyldig position: tilføj en trækbar markør
        const ny = L.marker([lat, lng], { draggable: true, zIndexOffset: 1000, title: s.navn || '' }).addTo(stederKort);
        ny.on('dragend', () => { const p = ny.getLatLng(); saetPosition(i, +p.lat.toFixed(6), +p.lng.toFixed(6)); });
        markoerer[i] = ny;
    }

    function initStederKort() {
        const div = $('steder-kort');
        if (!div || typeof L === 'undefined') { if (div) div.textContent = 'Kortet kunne ikke indlæses.'; return; }
        stederKort = L.map(div);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(stederKort);
        markoerer = [];
        const punkter = [];
        S.steder.forEach((s, i) => {
            const lat = parseFloat(s.lat), lng = parseFloat(s.lng);
            if (isNaN(lat) || isNaN(lng)) return;
            const aktiv = i === aktivSted;
            const m = L.marker([lat, lng], { draggable: aktiv, opacity: aktivSted < 0 || aktiv ? 1 : 0.55, zIndexOffset: aktiv ? 1000 : 0, title: s.navn || '' }).addTo(stederKort);
            if (aktiv) m.on('dragend', () => { const p = m.getLatLng(); saetPosition(i, +p.lat.toFixed(6), +p.lng.toFixed(6)); });
            else m.on('click', () => { const a = aabne.get(S.steder); a.clear(); a.add(i); aktivSted = i; tegn(); });
            markoerer[i] = m;
            punkter.push([lat, lng]);
        });
        stederKort.on('click', e => {
            if (aktivSted < 0 || !S.steder[aktivSted]) return;
            saetPosition(aktivSted, +e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6));
        });
        const a = S.steder[aktivSted];
        if (a && !isNaN(parseFloat(a.lat))) stederKort.setView([parseFloat(a.lat), parseFloat(a.lng)], 17);
        else if (punkter.length) stederKort.fitBounds(punkter, { padding: [30, 30], maxZoom: 17 });
        else stederKort.setView([56.0, 10.5], 7);
    }

    // ---------- Start ----------
    $('hent').addEventListener('click', hentFraServer);
    $('mappe').addEventListener('keydown', e => { if (e.key === 'Enter') hentFraServer(); });
    $('filer').addEventListener('change', aabnFiler);
    $('ny').addEventListener('click', nyFraSkabelon);
    $('gem-guide').addEventListener('click', gemGuide);
    $('gem-server').addEventListener('click', gemPaaServer);
    $('vis').addEventListener('click', forhaandsvis);
    document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (S.server) gemPaaServer(); else gemGuide(); }
    });

    // markdown.js skal ligge i samme mappe som editor.html – ellers kan teksterne ikke læses
    if (!window.mguideMarkdown) {
        const url = new URL('markdown.js', location.href).href;
        $('indhold').replaceChildren(el('div', { class: 'fejlboks' }, [
            el('strong', { text: 'Filen markdown.js mangler. ' }),
            document.createTextNode('Redigeringssiden kan ikke bruges uden den. Læg app/markdown.js op i samme mappe som editor.html, ' +
                'og genindlæs siden (Ctrl+Shift+R). Tjek: '),
            el('a', { href: url, target: '_blank', rel: 'noopener', text: url })
        ]));
        ['hent', 'ny', 'gem-guide', 'gem-server', 'vis'].forEach(id => { if ($(id)) $(id).disabled = true; });
        $('filer').disabled = true;
        return;
    }

    const start = new URLSearchParams(location.search).get('guide');
    if (start) { $('mappe').value = start; hentFraServer(); }
})();
