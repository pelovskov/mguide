/*
 * Interaktivt kort for en guide. Læser guide.json (afsnittene "kort" og "steder")
 * fra samme mappe som siden. Ældre guides med en separat steder.json virker stadig.
 * Beskrivelser skrives i Markdown (markdown.js, som escaper al HTML). Øvrig tekst
 * escapes, og links tillades kun som http(s).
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


    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const sikkerUrl = url => {
        if (!url) return '';
        try { const u = new URL(url, location.href); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; }
        catch (e) { return ''; }
    };

    const stedList = document.getElementById('sted-list');
    const searchInput = document.getElementById('searchInput');
    const clearBtn = document.getElementById('clearSearch');
    const typeFilter = document.getElementById('typeFilter');
    const searchAnnouncer = document.getElementById('search-announcer');

    // Åbnet direkte (ikke inde i forsiden)? Så vis "tilbage"-link.
    if (window.top === window.self) document.body.classList.add('selvstaendig');

    let map, markers, allData = [], tilpasVisning = false;
    const markerById = new Map();
    // Hold opslaget fri af zoom-knapperne i højre side
    const POPUP_OPT = { autoPanPaddingTopLeft: [10, 10], autoPanPaddingBottomRight: [62, 10] };

    function switchMobileView(view) {
        document.body.classList.toggle('view-list', view === 'list');
        document.body.classList.toggle('view-map', view === 'map');
        const btnList = document.getElementById('btn-list');
        const btnMap = document.getElementById('btn-map');
        btnList.classList.toggle('active', view === 'list');
        btnList.setAttribute('aria-selected', view === 'list');
        btnMap.classList.toggle('active', view === 'map');
        btnMap.setAttribute('aria-selected', view === 'map');
        if (view === 'map') setTimeout(() => map.invalidateSize(), 200);
    }
    document.getElementById('btn-list').onclick = () => switchMobileView('list');
    document.getElementById('btn-map').onclick = () => switchMobileView('map');

    function opsaetKort(G) {
        const K = G.kort || {};
        const farve = K.farve || (G.farver && G.farver.info);
        if (farve) document.documentElement.style.setProperty('--primary-color', farve);
        document.title = 'Kort - ' + (G.navn || G.titel || 'Guide');
        document.getElementById('kort-titel').textContent = K.overskrift || K.titel || 'Kort';
        document.getElementById('kort-undertitel').textContent = K.underoverskrift || '';

        const center = Array.isArray(K.center) && K.center.length === 2 && K.center.every(n => Number.isFinite(Number(n)) && n !== null && n !== '')
            ? K.center.map(Number) : null;
        map = L.map('map', { zoomControl: false }).setView(center || [56.0, 10.5], center ? (K.zoom || 15) : 7);
        L.control.zoom({ position: 'topright' }).addTo(map);
        map.on('popupopen', kobl);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19, attribution: '&copy; OpenStreetMap'
        }).addTo(map);
        markers = L.markerClusterGroup();
        tilpasVisning = !center; // intet center angivet: zoom så alle steder ses

        const LocateControl = L.Control.extend({
            options: { position: 'topright' },
            onAdd: function (m) {
                const c = L.DomUtil.create('button', 'leaflet-control-locate');
                c.innerHTML = '🎯'; c.title = 'Vis min placering'; c.setAttribute('aria-label', 'Vis min placering på kortet');
                c.onclick = e => { e.stopPropagation(); m.locate({ setView: true, maxZoom: 17 }); };
                return c;
            }
        });
        map.addControl(new LocateControl());
        map.on('locationfound', e => {
            L.circleMarker(e.latlng, { radius: 8, fillColor: farve || '#385261', color: '#fff', weight: 2, opacity: 1, fillOpacity: 0.8 })
                .addTo(map).bindPopup('Du er her').openPopup();
        });

        return K.data || 'steder.json';
    }

    // ---------- Deling ----------
    const DEL_IKON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>';

    // Link til guidens forside, der åbner kortet på stedet (index.html ligger i samme mappe)
    const delingslink = id => new URL('./#sted=' + encodeURIComponent(id), location.href).href;

    // Kopiér linket til stedet. Prøver tre måder, så det også virker i ældre browsere og i en iframe.
    async function kopier(tekst) {
        try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(tekst); return true; } } catch (e) { }
        try {
            const ta = document.createElement('textarea');
            ta.value = tekst; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
            document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, tekst.length);
            const ok = document.execCommand('copy');
            ta.remove();
            if (ok) return true;
        } catch (e) { }
        return false;
    }

    async function del(knap) {
        const url = delingslink(knap.dataset.id);
        const popup = knap.closest('.leaflet-popup-content') || document;
        const besked = popup.querySelector('.del-besked');
        const felt = popup.querySelector('.del-felt');
        if (await kopier(url)) {
            if (felt) felt.hidden = true;
            if (besked) { besked.textContent = '✓ Link kopieret'; besked.hidden = false; clearTimeout(besked._t); besked._t = setTimeout(() => { besked.hidden = true; }, 2500); }
        } else if (felt) {
            // Kunne ikke kopiere automatisk: vis linket markeret, så det kan kopieres manuelt
            felt.hidden = false; felt.value = url; felt.focus(); felt.select();
            if (besked) { besked.textContent = 'Kopiér linket herunder'; besked.hidden = false; }
        }
    }
    // Kobl dele-ikonet til, hver gang et opslag åbnes (klik inde i Leaflet-opslag når ikke altid ud til kortet)
    function kobl(e) {
        const el = e.popup && e.popup.getElement();
        const knap = el && el.querySelector('.del-ikon');
        if (knap && !knap._koblet) {
            knap._koblet = true;
            knap.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); del(knap); });
        }
    }

    // Åbn et bestemt sted: kort.html?sted=<id> (fra guiden) eller kort.html#sted=<id>
    function visDeltSted() {
        const q = new URLSearchParams(location.search).get('sted');
        const h = location.hash.startsWith('#sted=') ? decodeURIComponent(location.hash.slice(6)) : null;
        const marker = markerById.get(q || h || '');
        if (!marker) return;
        if (window.innerWidth <= 900) switchMobileView('map');
        // Spring direkte til stedet (uden animation), og åbn opslaget
        setTimeout(() => {
            map.invalidateSize();
            map.setView(marker.getLatLng(), Math.max(map.getZoom(), 18), { animate: false });
            markers.zoomToShowLayer(marker, () => marker.openPopup());
            // Sikring: åbn opslaget, hvis klyngen ikke nåede at folde sig ud
            setTimeout(() => { if (!marker.isPopupOpen() && marker._icon) marker.openPopup(); }, 800);
        }, 250);
    }

    function buildPopupContent(s) {
        const img = sikkerUrl(s.billed_url);
        const web = sikkerUrl(s.hjemmeside);
        return `
            <div class="popup-header">
                <h2>${esc(s.navn)}</h2>
                <div style="font-size:0.9rem;">${esc(s.aabningstider)}</div>
                ${s.id ? `<button type="button" class="del-ikon" data-id="${esc(s.id)}" title="Kopiér link til dette sted" aria-label="Kopiér link til dette sted">${DEL_IKON}</button>
                <span class="del-besked" role="status" hidden></span>` : ''}
            </div>
            <div class="popup-body">
                ${img ? `<img src="${esc(img)}" alt="${esc(s.navn)}" loading="lazy">` : ''}
                <div class="beskrivelse">${s.beskrivelse ? md(s.beskrivelse) : '<p>Ingen beskrivelse tilgængelig.</p>'}</div>
                <div style="border-top:1px solid #ccc; padding-top:10px; font-size:0.9rem; color:#444;">
                    <strong>Adresse:</strong> ${esc(s.adresse || 'Ikke angivet')}<br>
                    ${web ? `<strong>Link:</strong> <a href="${esc(web)}" target="_blank" rel="noopener" style="color:#0288d1; text-decoration:none; font-weight:bold;">Besøg hjemmeside</a>` : ''}
                </div>
                ${s.id ? `<input class="del-felt" type="text" readonly hidden aria-label="Link til dette sted">` : ''}
            </div>`;
    }

    function renderMapAndList(data) {
        markers.clearLayers();
        markerById.clear();
        stedList.innerHTML = '';

        if (data.length === 0) {
            stedList.innerHTML = '<div style="padding:20px; text-align:center;">Ingen steder fundet.</div>';
            searchAnnouncer.textContent = 'Ingen steder fundet.';
            return;
        }
        searchAnnouncer.textContent = `Viser ${data.length} steder.`;

        data.forEach(sted => {
            let marker = null;
            const lat = parseFloat(sted.lat), lng = parseFloat(sted.lng);
            if (!isNaN(lat) && !isNaN(lng)) {
                marker = L.marker([lat, lng]).bindPopup(buildPopupContent(sted), POPUP_OPT);
                markers.addLayer(marker);
                if (sted.id) markerById.set(String(sted.id), marker);
            }

            const item = document.createElement('div');
            item.className = 'sted-item';
            item.setAttribute('role', 'button');
            item.setAttribute('tabindex', '0');
            item.innerHTML = `
                <h3>${esc(sted.navn)}</h3>
                <span class="adr">${esc(sted.adresse || 'Ingen adresse angivet')}</span>
                <div><span class="badge badge-type">${esc(sted.type || 'Ukendt')}</span></div>`;

            const activate = () => {
                if (!marker) return;
                if (window.innerWidth <= 900) switchMobileView('map');
                markers.zoomToShowLayer(marker, () => marker.openPopup());
            };
            item.onclick = activate;
            item.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } };
            stedList.appendChild(item);
        });
        map.addLayer(markers);
    }

    function populateFilters(data) {
        [...new Set(data.map(s => s.type).filter(Boolean))].sort().forEach(t => {
            const o = document.createElement('option'); o.value = t; o.textContent = t; typeFilter.appendChild(o);
        });
    }

    function filterData() {
        const term = searchInput.value.toLowerCase(), type = typeFilter.value;
        clearBtn.style.display = term ? 'block' : 'none';
        renderMapAndList(allData.filter(s =>
            ((s.navn || '').toLowerCase().includes(term) ||
             (s.adresse || '').toLowerCase().includes(term) ||
             (s.beskrivelse || '').toLowerCase().includes(term)) &&
            (!type || s.type === type)));
    }

    searchInput.addEventListener('input', filterData);
    typeFilter.addEventListener('change', filterData);
    clearBtn.addEventListener('click', () => { searchInput.value = ''; filterData(); searchInput.focus(); });

    // Forhåndsvisning fra redigeringssiden (?kladde): data fra denne browsers localStorage
    let kladde = null;
    if (new URLSearchParams(location.search).has('kladde')) {
        try { kladde = JSON.parse(localStorage.getItem('mguide-kladde:' + new URL('.', location.href).href)); } catch (e) { }
    }

    hentMarkdown().then(() => kladde ? (kladde.guide || {}) : fetch('guide.json', { cache: 'no-cache' })
        .then(r => r.ok ? r.json() : {})
        .catch(() => ({})))
        .then(G => {
            const fil = opsaetKort(G);
            // Steder ligger i guide.json. Ældre guides har dem i en separat fil (kort.data / steder.json).
            if (Array.isArray(G.steder)) return G.steder;
            if (kladde) return kladde.steder || [];
            return fetch(fil, { cache: 'no-cache' })
                .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
        })
        .then(data => {
            allData = Array.isArray(data) ? data : [];
            renderMapAndList(allData);
            populateFilters(allData);
            if (tilpasVisning && markers.getLayers().length) {
                map.fitBounds(markers.getBounds(), { padding: [40, 40], maxZoom: 17 });
            }
            visDeltSted();
        })
        .catch(() => {
            stedList.innerHTML = '<div style="color:#b00020; padding:20px; text-align:center;">Fejl ved indlæsning af steder.</div>';
        });
})();
