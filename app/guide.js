/*
 * Forsiden for en guide. Læser guide.json fra samme mappe som siden og bygger
 * nav, hero, de tre emner (Kort, Fakta, Medier), spørgsmålssektionen,
 * tekstsiderne og footeren.
 *
 * Felterne fakta.intro, fakta-svar og siders "indhold" skrives i Markdown
 * (se markdown.js). Alle andre tekstfelter indsættes som ren tekst.
 */
(function () {
    'use strict';

    // Indlæs markdown.js fra samme mappe som dette script (app/)
    const SCRIPT_URL = document.currentScript && document.currentScript.src;
    function hentMarkdown() {
        if (window.mguideMarkdown) return Promise.resolve();
        return new Promise(ok => {
            const s = document.createElement('script');
            s.src = new URL('markdown.js', SCRIPT_URL || location.href).href;
            s.onload = s.onerror = () => ok();
            document.head.append(s);
        });
    }
    // Markdown → HTML (falder tilbage til escapet tekst, hvis markdown.js ikke kunne hentes)
    const md = s => window.mguideMarkdown ? window.mguideMarkdown.vis(s || '')
        : String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));


    const IKONER = {
        kort: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
        fakta: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
        medier: '<rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>',
        galleri: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
        lyd: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>',
        video: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>',
        link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
        burger: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
        opdater: '<path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>'
    };

    const svg = (navn, str = 36) =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="${str}" height="${str}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IKONER[navn] || IKONER.link}</svg>`;

    // Opretter et element: el('div', {class: 'x', onclick: fn}, [børn eller tekst])
    function el(tag, attr = {}, boern = []) {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(attr)) {
            if (v == null) continue;
            if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
            else if (k === 'html') e.innerHTML = v;
            else if (k === 'text') e.textContent = v;
            else e.setAttribute(k, v);
        }
        (Array.isArray(boern) ? boern : [boern]).forEach(b => b != null && e.append(b));
        return e;
    }

    // Tillad kun http(s) og relative links (ingen javascript: o.l.)
    function sikkerUrl(url) {
        if (!url) return '';
        try {
            const u = new URL(url, location.href);
            return ['http:', 'https:'].includes(u.protocol) ? u.href : '';
        } catch (e) { return ''; }
    }

    let G = null;          // indholdet af guide.json
    let modaler = {};      // id -> modal-element

    // ---------- Modaler ----------
    function lavModal(id, { titel, farve, hoej, krop }) {
        const titelEl = el('h2', { id: `modal-${id}-titel`, text: titel || '' });
        const boks = el('div', { class: 'modal-boks' + (hoej ? ' hoej' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titelEl.id }, [
            el('div', { class: 'modal-top', style: farve ? `--top:${farve}` : null }, [
                titelEl,
                el('button', { class: 'luk', 'aria-label': 'Luk', onclick: lukModal, text: '✕' })
            ]),
            krop
        ]);
        boks.addEventListener('click', e => e.stopPropagation());
        const m = el('div', { class: 'modal', id: `modal-${id}`, onclick: lukModal }, boks);
        m._titel = titelEl;
        document.body.append(m);
        modaler[id] = m;
        return m;
    }

    function aabn(id, ekstra) {
        lukModal(null, true);
        const m = modaler[id];
        if (!m) return;
        if (id === 'kort') {
            // ekstra = id på et sted, der skal vises med det samme (fra et delingslink #sted=...)
            const q = new URLSearchParams();
            if (typeof ekstra === 'string' && ekstra) q.set('sted', ekstra);
            if (KLADDE) q.set('kladde', '');
            const qs = q.toString().replace(/=$|=(?=&)/g, '');
            m.querySelector('iframe').src = 'kort.html' + (qs ? '?' + qs : '');
        }
        if (id === 'link') {
            m._titel.textContent = ekstra.titel;
            m.querySelector('iframe').src = ekstra.url;
        }
        m.classList.add('aaben');
        document.body.style.overflow = 'hidden';
        if (id === 'fakta') visFakta(ekstra);
        m.querySelector('.luk').focus();
        const nyHash = id === 'kort' && typeof ekstra === 'string' && ekstra ? '#sted=' + encodeURIComponent(ekstra) : '#' + id;
        if (id !== 'link' && location.hash !== nyHash) history.replaceState(null, '', nyHash);
    }

    function lukModal(e, stille) {
        Object.values(modaler).forEach(m => {
            m.classList.remove('aaben');
            const f = m.querySelector('iframe');
            if (f) f.src = 'about:blank';
        });
        document.body.style.overflow = '';
        if (!stille && location.hash) history.replaceState(null, '', location.pathname + location.search);
    }

    // ---------- Fakta ----------
    function visFakta(indeks) {
        const items = modaler.fakta.querySelectorAll('details');
        items.forEach((d, i) => { d.open = (i === indeks); });
        if (indeks != null && items[indeks]) {
            setTimeout(() => items[indeks].scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
        }
    }

    function visSpoergsmaal() {
        const box = document.getElementById('spoergsmaal');
        const punkter = (G.fakta && G.fakta.punkter) || [];
        const valgt = punkter.map((p, i) => [p, i]).sort(() => 0.5 - Math.random()).slice(0, 4);
        box.replaceChildren(...valgt.map(([p, i]) =>
            el('button', { class: 'spm', onclick: () => aabn('fakta', i) }, [
                el('span', { class: 'spm-ikon', text: '✦', 'aria-hidden': 'true' }),
                el('span', { text: p.spoergsmaal })
            ])
        ));
    }

    // ---------- Opbygning ----------
    function byg() {
        const f = G.farver || {};
        const map = { primaer: '--primaer', primaerMoerk: '--primaer-moerk', moerk: '--moerk', info: '--info', fakta: '--fakta', medier: '--medie' };
        for (const [k, v] of Object.entries(map)) if (f[k]) document.documentElement.style.setProperty(v, f[k]);
        document.title = G.sideTitel || G.titel || 'Guide';

        const menuPunkter = G.menu || [];
        const menuKnap = (p, mobil) => el('button', {
            text: p.tekst,
            onclick: () => { if (mobil) mobilmenu.classList.remove('aaben'); aabn(p.aabn); }
        });

        // Mobilmenu
        const mobilmenu = el('div', { id: 'mobilmenu' }, [
            el('button', { class: 'luk-mobil', 'aria-label': 'Luk menu', text: '✕', onclick: () => mobilmenu.classList.remove('aaben') }),
            ...menuPunkter.map(p => menuKnap(p, true))
        ]);

        // Nav
        const nav = el('nav', { class: 'nav' }, [
            el('a', { class: 'logo', href: location.pathname }, [
                el('span', { class: 'logo-maerke', text: G.logo?.bogstav || (G.navn || 'G')[0], 'aria-hidden': 'true' }),
                el('span', { class: 'logo-tekst brand' }, [
                    document.createTextNode((G.logo?.tekst || G.navn || '') + ' '),
                    el('span', { text: G.logo?.fremhaevet || 'Guiden' })
                ])
            ]),
            el('div', { class: 'menu' }, menuPunkter.map(p => menuKnap(p, false))),
            el('button', { class: 'burger', 'aria-label': 'Åbn menu', html: svg('burger', 32), onclick: () => mobilmenu.classList.add('aaben') })
        ]);

        // Hero
        const h = G.hero || {};
        const billede = sikkerUrl(h.billede);
        const hero = el('header', {
            class: 'hero',
            style: billede ? `background-image:linear-gradient(rgba(0,0,0,.6),rgba(0,0,0,.6)),url("${billede}")` : null
        }, [
            el('h1', { class: 'brand' }, [
                document.createTextNode(h.overskrift || ''),
                el('br'),
                el('span', { class: 'fremhaevet', text: h.fremhaevet || '' })
            ]),
            el('p', { text: h.tekst || '' })
        ]);

        // De tre emner
        const emne = (id, data, farveVar) => data && el('div', {
            class: 'emne', role: 'button', tabindex: '0', style: `--farve:var(${farveVar})`,
            onclick: () => aabn(id),
            onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aabn(id); } }
        }, [
            el('div', { class: 'emne-ikon', html: svg(id) }),
            el('h3', { text: data.titel }),
            el('p', { text: data.tekst }),
            el('span', { class: 'knap', text: data.knap || 'Åbn' })
        ]);

        const main = el('main', {}, [
            el('div', { class: 'emner' }, [
                emne('kort', G.kort, '--primaer'),
                emne('fakta', G.fakta, '--fakta'),
                emne('medier', G.medier, '--medie')
            ])
        ]);

        if (G.fakta && (G.fakta.punkter || []).length) {
            main.append(el('section', { class: 'spoergsmaal-sektion' }, [
                el('h2', { class: 'brand', text: G.fakta.sektionsTitel || 'Hvad vil du vide?' }),
                el('div', { id: 'spoergsmaal' }),
                el('button', { class: 'nye-forslag', onclick: visSpoergsmaal }, [
                    el('span', { html: svg('opdater', 20) }),
                    el('span', { text: 'Nye forslag' })
                ]),
                el('div', { class: 'glow a' }),
                el('div', { class: 'glow b' })
            ]));
        }

        const footer = el('footer', {}, [
            el('p', { class: 'f1', text: G.footer?.linje1 || '' }),
            el('p', { class: 'f2', text: G.footer?.linje2 || '' })
        ]);

        document.body.replaceChildren(mobilmenu, nav, hero, main, footer);

        // ----- Modaler -----
        if (G.kort) {
            lavModal('kort', { titel: G.kort.vinduesTitel || G.kort.titel, hoej: true, krop: el('iframe', { title: G.kort.titel, src: 'about:blank', allow: 'web-share; clipboard-write; geolocation' }) });
        }
        lavModal('link', { titel: '', hoej: true, krop: el('iframe', { title: 'Indhold', src: 'about:blank' }) });

        if (G.fakta) {
            const liste = el('div', { class: 'fakta-liste' }, (G.fakta.punkter || []).map(p =>
                el('details', {}, [
                    el('summary', { text: p.spoergsmaal }),
                    el('div', { class: 'fakta-svar', html: md(p.svar) })
                ])
            ));
            const intro = G.fakta.intro ? el('div', { class: 'tekst', style: 'margin-bottom:2rem', html: md(G.fakta.intro) }) : null;
            lavModal('fakta', { titel: G.fakta.vinduesTitel || G.fakta.titel, farve: 'var(--fakta)', krop: el('div', { class: 'modal-krop', style: 'background:#f1f3f5' }, [intro, liste]) });
        }

        if (G.medier) {
            const kort = (G.medier.links || []).map(l => {
                const url = sikkerUrl(l.url);
                const farve = l.farve ? `--farve:${l.farve}` : null;
                const indhold = [
                    el('div', { class: 'emne-ikon', html: svg(l.type || 'link', 32) }),
                    el('h4', { class: 'brand', text: l.titel }),
                    el('p', { text: l.tekst || '' }),
                    el('span', { class: 'knap', text: l.knap || (l.nyFane ? 'Åbn i ny fane' : 'Åbn') })
                ];
                if (l.nyFane) {
                    return el('a', { class: 'medie', href: url, target: '_blank', rel: 'noopener', style: farve }, indhold);
                }
                return el('button', { class: 'medie', style: farve, onclick: () => aabn('link', { titel: l.titel, url }) }, indhold);
            });
            lavModal('medier', {
                titel: G.medier.vinduesTitel || G.medier.titel, farve: 'var(--medie)',
                krop: el('div', { class: 'modal-krop', style: 'background:#f1f3f5' }, el('div', { class: 'medie-grid' }, kort))
            });
        }

        (G.sider || []).forEach(s => {
            lavModal(s.id, { titel: s.titel, farve: 'var(--info)', krop: el('div', { class: 'modal-krop' }, el('div', { class: 'tekst', html: md(s.indhold) })) });
        });

        if (document.getElementById('spoergsmaal')) visSpoergsmaal();

        // Direkte link til et vindue, fx guide/#kort eller #om (godt til QR-koder)
        // Direkte link til et sted på kortet: …/#sted=<id> (til QR-koder og SMS)
        const fraHash = () => {
            const h = location.hash.slice(1);
            if (h.startsWith('sted=')) { if (modaler.kort) aabn('kort', decodeURIComponent(h.slice(5))); return; }
            if (modaler[h] && h !== 'link') aabn(h);
        };
        fraHash();
        window.addEventListener('hashchange', fraHash);
        document.addEventListener('keydown', e => { if (e.key === 'Escape') lukModal(); });
    }

    // Forhåndsvisning fra redigeringssiden: ?kladde læser en kladde fra denne browsers localStorage
    const KLADDE = new URLSearchParams(location.search).has('kladde');
    function hentKladde() {
        try { return JSON.parse(localStorage.getItem('mguide-kladde:' + new URL('.', location.href).href)); }
        catch (e) { return null; }
    }

    hentMarkdown().then(() => KLADDE && hentKladde()
        ? hentKladde().guide
        : fetch('guide.json', { cache: 'no-cache' })
            .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }))
        .then(data => {
            G = data; byg();
            if (KLADDE) document.body.prepend(el('div', {
                style: 'background:#fde047;color:#111;text-align:center;padding:.4rem;font-weight:600',
                text: 'Forhåndsvisning af kladde – ikke gemt på serveren'
            }));
        })
        .catch(err => {
            document.body.replaceChildren(el('div', { class: 'fejl' }, [
                el('h2', { text: 'Guiden kunne ikke indlæses' }),
                el('p', { text: 'Tjek at guide.json ligger i samme mappe og er gyldig JSON. (' + err.message + ')' }),
                el('p', { text: 'Bemærk: siden skal åbnes via en webserver, ikke direkte som fil.' })
            ]));
        });
})();
