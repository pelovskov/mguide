/*
 * Redigeringsside for guide.json og steder.json.
 * Kører udelukkende i browseren: intet skrives på serveren. Kladder gemmes i
 * localStorage, og færdige filer hentes ned og uploades manuelt.
 */
(function () {
    'use strict';

    // ---------- Tilstand ----------
    const S = { mappe: '', guide: null, steder: null };
    const aendret = { guide: false, steder: false };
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
            localStorage.setItem(kladdeNoegle(S.mappe), JSON.stringify({ guide: S.guide, steder: S.steder || [], tid: new Date().toISOString(), aendret }));
        } catch (e) { visStatus('Kunne ikke gemme kladde: ' + e.message); }
    }

    function markerAendret() {
        const f = fane === 'steder' ? 'steder' : 'guide';
        aendret[f] = true;
        gemKladde();
        visStatus();
        titelOpdaterere.forEach(fn => fn());
        if (fane === 'steder') byggFaner();
    }

    function visStatus(tekst) {
        const s = $('status');
        if (tekst) { s.textContent = tekst; s.className = ''; return; }
        const dele = [];
        if (aendret.guide) dele.push('guide.json');
        if (aendret.steder) dele.push('steder.json');
        s.textContent = dele.length ? 'Ikke gemt: ' + dele.join(', ') + ' (kladde gemt i browseren)' : (S.mappe ? 'Mappe: ' + S.mappe : '');
        s.className = dele.length ? 'aendret' : '';
    }

    window.addEventListener('beforeunload', e => {
        if (aendret.guide || aendret.steder) { e.preventDefault(); e.returnValue = ''; }
    });

    // ---------- Indlæsning ----------
    async function hentJson(url) {
        const r = await fetch(url, { cache: 'no-cache' });
        if (!r.ok) throw new Error(url.split('/').pop() + ': HTTP ' + r.status);
        return r.json();
    }

    function saetData(guide, steder, mappe, kilde) {
        S.guide = guide || {};
        S.steder = Array.isArray(steder) ? steder : [];
        S.mappe = mappe || S.mappe;
        $('mappe').value = S.mappe;
        aendret.guide = aendret.steder = false;
        aktivSted = -1;
        visStatus(kilde);
        byggFaner();
        tegn();
    }

    function tilbydKladde(mappe) {
        let k = null;
        try { k = JSON.parse(localStorage.getItem(kladdeNoegle(mappe))); } catch (e) { }
        if (!k || !(k.aendret && (k.aendret.guide || k.aendret.steder))) return false;
        const tid = new Date(k.tid).toLocaleString('da-DK');
        if (!confirm(`Der findes en kladde med ugemte ændringer fra ${tid}.\n\nOK = fortsæt med kladden\nAnnuller = brug filerne fra serveren`)) return false;
        saetData(k.guide, k.steder, mappe, 'Kladde indlæst');
        Object.assign(aendret, k.aendret);
        visStatus();
        return true;
    }

    async function hentFraServer() {
        const m = $('mappe').value.trim();
        if (!/^[\w-]+$/.test(m)) { alert('Skriv navnet på guide-mappen (kun bogstaver, tal, - og _).'); return; }
        if ((aendret.guide || aendret.steder) && !confirm('Du har ugemte ændringer. Vil du hente en anden guide alligevel?')) return;
        if (tilbydKladde(m)) return;
        try {
            const guide = await hentJson(mappeUrl(m) + 'guide.json');
            let steder = [];
            try { steder = await hentJson(mappeUrl(m) + (guide.kort && guide.kort.data || 'steder.json')); }
            catch (e) { alert('Stederne kunne ikke hentes (' + e.message + '). Du starter med en tom liste.'); }
            saetData(guide, steder, m, 'Hentet fra server');
            history.replaceState(null, '', '?guide=' + encodeURIComponent(m));
        } catch (e) {
            alert('Kunne ikke hente guiden: ' + e.message);
        }
    }

    async function nyFraSkabelon() {
        if ((aendret.guide || aendret.steder) && !confirm('Du har ugemte ændringer. Vil du starte en ny guide alligevel?')) return;
        const m = (prompt('Navn på den nye guide-mappe (fx himmelev):', '') || '').trim();
        if (!m) return;
        if (!/^[\w-]+$/.test(m)) { alert('Brug kun bogstaver, tal, - og _.'); return; }
        try {
            const [g, s] = await Promise.all([hentJson('../guides/_skabelon/guide.json'), hentJson('../guides/_skabelon/steder.json')]);
            saetData(g, s, m, 'Ny guide fra skabelon');
            aendret.guide = aendret.steder = true;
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
                let guide = S.guide, steder = S.steder;
                res.forEach(r => { if (Array.isArray(r.data)) steder = r.data; else guide = r.data; });
                if (!guide) guide = {};
                const m = $('mappe').value.trim() || S.mappe || prompt('Hvilken guide-mappe hører filerne til? (bruges til forhåndsvisning og kladde)', '') || '';
                saetData(guide, steder, m.trim(), 'Åbnet: ' + res.map(r => r.navn).join(', '));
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

    function gemGuide() {
        if (!S.guide) return;
        download('guide.json', S.guide);
        aendret.guide = false; gemKladde(); visStatus();
    }

    function gemSteder() {
        if (!S.steder) return;
        const fejl = S.steder.map((s, i) => [i, stedFejl(s, i)]).filter(([, f]) => f);
        if (fejl.length && !confirm(`${fejl.length} sted(er) har fejl, fx:\n\n` +
            fejl.slice(0, 5).map(([i, f]) => `• ${S.steder[i].navn || '(uden navn)'}: ${f}`).join('\n') + '\n\nGem alligevel?')) return;
        const ren = S.steder.map(s => {
            const k = { ...s };
            ['lat', 'lng'].forEach(x => { if (k[x] !== undefined && k[x] !== '') k[x] = Number(k[x]); });
            return k;
        });
        download((S.guide && S.guide.kort && S.guide.kort.data) || 'steder.json', ren);
        aendret.steder = false; gemKladde(); visStatus();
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
            case 'textarea':
            case 'html': {
                input = el('textarea', { class: type === 'html' ? 'html' : null, rows: opt.rows || null });
                input.value = vaerdi ?? '';
                if (type === 'html') {
                    ekstra = el('div', { class: 'html-vis', html: vaerdi || '<em style="color:#94a3b8">(tom)</em>' });
                    input.addEventListener('input', () => { ekstra.innerHTML = input.value || '<em style="color:#94a3b8">(tom)</em>'; });
                }
                input.addEventListener('input', () => opdater(input.value));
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
        return el('label', { class: 'felt' + (opt.bred || type === 'html' || type === 'textarea' ? ' bred' : '') }, [
            el('span', { text: label }), input, opt.hjaelp ? el('small', { text: opt.hjaelp }) : null, ekstra
        ]);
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
                sektion('Tekstsider', 'Sider som "Om" og "Kontakt". Id bruges i menuen og i direkte links (fx …/#om). Indholdet er HTML.', [liste(G.sider, {
                    titel: s => s.titel ? `${s.titel}` : '',
                    advarsel: (s, i) => !/^[\w-]+$/.test(s.id || '') ? 'Ugyldigt id' :
                        G.sider.findIndex(x => x.id === s.id) !== i ? 'Id bruges to gange' :
                        ['kort', 'fakta', 'medier', 'link'].includes(s.id) ? 'Id er reserveret' : '',
                    indhold: s => felter([
                        felt(s, 'id', 'Id', 'text', { hjaelp: 'Kun bogstaver, tal, - og _' }),
                        felt(s, 'titel', 'Titel'),
                        felt(s, 'indhold', 'Indhold (HTML)', 'html')
                    ]),
                    ny: () => ({ id: 'side' + (G.sider.length + 1), titel: 'Ny side', indhold: '<h2>Overskrift</h2><p>Tekst.</p>' }),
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
                felt(G, 'kort.underoverskrift', 'Sidepanel, undertitel'),
                felt(G, 'kort.data', 'Stedfil', 'text', { placeholder: 'steder.json', hjaelp: 'Normalt steder.json' })
            ])]),
            sektion('Startvisning', 'Lad felterne stå tomme, så zoomer kortet automatisk så alle steder ses.', [felter([
                felt(G, 'kort.center.0', 'Center, breddegrad (lat)', 'tal', { efter: rydCenter }),
                felt(G, 'kort.center.1', 'Center, længdegrad (lng)', 'tal', { efter: rydCenter }),
                felt(G, 'kort.zoom', 'Zoom (1–19)', 'tal', { step: 1 })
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
                    felt(G, 'fakta.intro', 'Intro øverst i vinduet (HTML, valgfri)', 'html')
                ])]),
                sektion('Spørgsmål og svar', 'Fire tilfældige spørgsmål vises på forsiden. Svar er HTML.', [liste(G.fakta.punkter, {
                    titel: p => p.spoergsmaal || '',
                    advarsel: p => !p.svar ? 'Mangler svar' : '',
                    indhold: p => felter([felt(p, 'spoergsmaal', 'Spørgsmål', 'text', { bred: true }), felt(p, 'svar', 'Svar (HTML)', 'html')]),
                    ny: () => ({ spoergsmaal: '', svar: '<p></p>' }), nyTekst: '+ Tilføj spørgsmål'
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
                            felt(s, 'beskrivelse', 'Beskrivelse', 'textarea', { rows: 3 }),
                            adresseFelt(s, i),
                            felt(s, 'lat', 'Breddegrad (lat)', 'tal', { data: { sted: i, k: 'lat' }, efter: () => flytMarkoer(i) }),
                            felt(s, 'lng', 'Længdegrad (lng)', 'tal', { data: { sted: i, k: 'lng' }, efter: () => flytMarkoer(i) }),
                            felt(s, 'aabningstider', 'Åbningstider'),
                            felt(s, 'hjemmeside', 'Hjemmeside', 'url'),
                            felt(s, 'billed_url', 'Billede (URL)', 'billede', { bred: true }),
                            felt(s, 'id', 'Id', 'text', { hjaelp: 'Unikt. Ændres normalt ikke.' })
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

    // Hold kort.center som [lat, lng] – eller fjern det, hvis begge felter er tomme
    function rydCenter() {
        const k = S.guide.kort;
        if (!k || !k.center) return;
        const c = [k.center[0], k.center[1]];
        if (c[0] === undefined && c[1] === undefined) delete k.center;
        else k.center = c;
    }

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
    $('gem-steder').addEventListener('click', gemSteder);
    $('vis').addEventListener('click', forhaandsvis);
    document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (fane === 'steder') gemSteder(); else gemGuide(); }
    });

    const start = new URLSearchParams(location.search).get('guide');
    if (start) { $('mappe').value = start; hentFraServer(); }
})();
