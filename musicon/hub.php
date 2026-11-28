<?php
// --- PHP LOGIK TIL STATISTIK ---

// 1. Tæl antal lokationer på kortet fra JSON-filen (Lokal fil)
$mapLocationsCount = 0;
$jsonFile = 'musicon.json';

if (file_exists($jsonFile)) {
    $jsonString = file_get_contents($jsonFile);
    $locations = json_decode($jsonString, true);

    if (is_array($locations)) {
        foreach ($locations as $loc) {
            if (!empty($loc['lat']) && !empty($loc['lng'])) {
                $mapLocationsCount++;
            }
        }
    }
}

// 2. Hent statistik for Chat Forespørgsler (Lokal fil)
$chatRequestsCount = "0";
$statsFile = 'stats.json';

if (file_exists($statsFile)) {
    $stats = json_decode(file_get_contents($statsFile), true);
    if (isset($stats['chat_requests'])) {
        $chatRequestsCount = number_format($stats['chat_requests'], 0, ',', '.'); 
    }
}

// 3. Hent statistik for Lydfortællinger (Fra eksterne mapper)
$audioPlaysCount = "0";
$musiconPlaysTotal = 0;

// Sikker funktion til at hente data fra andre mapper/URL'er
function fetchRemoteJson($url) {
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, 1);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    $data = curl_exec($ch);
    curl_close($ch);
    return $data;
}

// Hent data fra lydsystemets filer
$temaerUrl = 'https://sfbbilleder.eu/over/pel/a-lydfort/temaer.json';
$historierUrl = 'https://sfbbilleder.eu/over/pel/a-lydfort/historier.json';

$temaerData = fetchRemoteJson($temaerUrl);
$historierData = fetchRemoteJson($historierUrl);

if ($temaerData && $historierData) {
    $temaer = json_decode($temaerData, true);
    $historier = json_decode($historierData, true);

    if (is_array($temaer) && is_array($historier)) {
        $musiconStoryIds = [];
        
        // A) Find "Musicon" temaet og udtræk ID'er fra deres links
        foreach ($temaer as $tema) {
            if (strtolower(trim($tema['title'])) === 'musicon') {
                if (!empty($tema['stories'])) {
                    foreach ($tema['stories'] as $story) {
                        // Træk ID ud af URL'en (f.eks. ?id=89wm6cihz)
                        $urlParts = parse_url($story['url']);
                        if (isset($urlParts['query'])) {
                            parse_str($urlParts['query'], $query);
                            if (isset($query['id'])) {
                                $musiconStoryIds[] = $query['id'];
                            }
                        }
                    }
                }
                break; // Vi har fundet Musicon, stop søgningen i temaer
            }
        }

        // B) Find de udvalgte ID'er i historier.json og læg deres "plays" sammen
        foreach ($historier as $hist) {
            if (isset($hist['id']) && in_array($hist['id'], $musiconStoryIds)) {
                $musiconPlaysTotal += (int)($hist['plays'] ?? 0);
            }
        }
        
        $audioPlaysCount = number_format($musiconPlaysTotal, 0, ',', '.');
    }
}
?>
<!DOCTYPE html>
<html lang="da">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Projekt Dashboard - Administration</title>
    
    <!-- Tailwind CSS med Typography plugin for pæn formatering af Markdown -->
    <script src="https://cdn.tailwindcss.com?plugins=typography"></script>
    <!-- Ikoner -->
    <script src="https://unpkg.com/lucide@latest"></script>
    <!-- Marked.js til at læse .md filer -->
    <script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
    
    <style>
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&display=swap');
        body { font-family: 'Inter', sans-serif; }
        .tab-content { display: none; }
        .tab-content.active { display: block; }
        .nav-btn.active { background-color: #fff7ed; color: #c2410c; border-radius: 0.75rem; box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05); font-weight: 600; }

        /* Modal animationer */
        .modal-enter { opacity: 0; transform: scale(0.95); }
        .modal-enter-active { opacity: 1; transform: scale(1); transition: all 0.2s ease-out; }
    </style>
</head>
<body class="bg-slate-50 text-slate-900 min-h-screen">

    <!-- LOGIN SKÆRM -->
    <div id="login-screen" class="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div class="bg-white p-8 rounded-2xl shadow-2xl max-w-md w-full text-center">
            <div class="bg-orange-600 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6 rotate-3">
                <i data-lucide="settings" class="text-white w-8 h-8"></i>
            </div>
            <h1 id="proj-name-login" class="text-2xl font-bold text-slate-900 mb-2">Projekt Navn</h1>
            <p class="text-slate-700 mb-8 font-medium">Administration & Formidling</p>
            <div class="space-y-4 text-left">
                <div id="login-error" class="hidden p-3 bg-red-50 text-red-700 text-sm rounded-lg border border-red-200 text-center font-medium">
                    Forkert PIN-kode
                </div>
                <input
                    type="password"
                    id="pin-input"
                    class="w-full p-4 bg-slate-100 border-2 border-slate-200 focus:border-orange-600 rounded-xl text-center text-2xl tracking-widest outline-none transition-all placeholder-slate-500 text-slate-900"
                    placeholder="PIN-KODE"
                >
                <button
                    onclick="handleLogin()"
                    class="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-4 rounded-xl shadow-lg shadow-orange-200 transition-all active:scale-95"
                >
                    Åbn Kontrolpanel
                </button>
            </div>
        </div>
    </div>

    <!-- HOVED APPLIKATION -->
    <div id="main-app" class="hidden min-h-screen flex flex-col">
        <!-- Header -->
        <header class="bg-white border-b border-slate-200 px-8 py-4 flex justify-between items-center sticky top-0 z-10">
            <div class="flex items-center gap-4">
                <div class="bg-orange-600 p-2 rounded-lg text-white">
                    <i data-lucide="layout" size="24"></i>
                </div>
                <div>
                    <h1 id="proj-name-header" class="text-xl font-bold leading-none text-slate-900">Projekt Navn</h1>
                    <span id="proj-version" class="text-sm text-slate-600 font-medium uppercase tracking-tighter">Admin Dashboard v.1.0.0</span>
                </div>
            </div>
            <div class="flex items-center gap-4">
                <button
                    onclick="handleLogout()"
                    class="flex items-center gap-2 px-4 py-2 text-slate-600 hover:text-red-600 font-bold transition-colors"
                >
                    <i data-lucide="log-out" size="18"></i> Log ud
                </button>
            </div>
        </header>

        <div class="flex-1 flex overflow-hidden">
            <!-- Sidebar -->
            <aside class="w-72 bg-white border-r border-slate-200 p-6 space-y-1">
                <p class="text-xs font-bold text-slate-600 uppercase tracking-widest mb-4 px-3">Værktøjer</p>

                <button onclick="switchTab('overview')" class="nav-btn active w-full flex items-center gap-3 px-4 py-3 font-medium transition-all text-slate-700 hover:bg-slate-100 hover:text-slate-900">
                    <i data-lucide="layout" size="20"></i> Overblik
                </button>
                <button onclick="openInModal('json')" class="w-full flex items-center gap-3 px-4 py-3 font-medium transition-all text-slate-700 hover:bg-slate-100 hover:text-slate-900 rounded-xl">
                    <i data-lucide="database" size="20"></i> Styr Data (JSON)
                </button>
                <button onclick="openExternal('googleDoc')" class="w-full flex items-center gap-3 px-4 py-3 font-medium transition-all text-slate-700 hover:bg-slate-100 hover:text-slate-900 rounded-xl">
                    <i data-lucide="message-square" size="20"></i> Chatbot Viden
                </button>
                <button onclick="openInModal('audio')" class="w-full flex items-center gap-3 px-4 py-3 font-medium transition-all text-slate-700 hover:bg-slate-100 hover:text-slate-900 rounded-xl">
                    <i data-lucide="mic" size="20"></i> Lydfortællinger
                </button>

                <div class="pt-8">
                    <p class="text-xs font-bold text-slate-600 uppercase tracking-widest mb-4 px-3">Support & Ekstra</p>
                    <button onclick="switchTab('manual')" class="nav-btn w-full flex items-center gap-3 px-4 py-3 font-medium transition-all text-slate-700 hover:bg-slate-100 hover:text-slate-900">
                        <i data-lucide="book-open" size="20"></i> Brugervejledning
                    </button>
                    <button onclick="openInModal('qr')" class="w-full flex items-center gap-3 px-4 py-3 font-medium transition-all text-slate-700 hover:bg-slate-100 hover:text-slate-900 rounded-xl">
                        <i data-lucide="qr-code" size="20"></i> QR Generator
                    </button>
                    <button onclick="openInModal('coordinate')" class="w-full flex items-center gap-3 px-4 py-3 font-medium transition-all text-slate-700 hover:bg-slate-100 hover:text-slate-900 rounded-xl">
                        <i data-lucide="map-pin" size="20"></i> Koordinatfinder
                    </button>
                    <button onclick="openInModal('extra')" class="w-full flex items-center gap-3 px-4 py-3 font-medium transition-all text-slate-700 hover:bg-slate-100 hover:text-slate-900 rounded-xl">
                        <i data-lucide="plus-circle" size="20"></i> Ekstra
                    </button>
                </div>
            </aside>

            <!-- Content -->
            <main class="flex-1 overflow-y-auto p-10">
                <div class="max-w-5xl mx-auto">

                    <!-- TAB: OVERVIEW -->
                    <div id="tab-overview" class="tab-content active space-y-8">
                        <!-- Statistik Sektion -->
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
                            
                            <!-- Boks 1: Lokationer -->
                            <div class="bg-white p-6 rounded-2xl border border-slate-300 shadow-sm">
                                <p class="text-sm font-bold text-slate-600 uppercase tracking-widest mb-2">Lokationer på kort</p>
                                <div class="flex items-center gap-3">
                                    <div class="w-2 h-8 rounded-full bg-blue-600"></div>
                                    <span class="text-3xl font-black text-slate-900">
                                        <?php echo $mapLocationsCount; ?>
                                    </span>
                                </div>
                            </div>

                            <!-- Boks 2: Chat Forespørgsler -->
                            <div class="bg-white p-6 rounded-2xl border border-slate-300 shadow-sm">
                                <p class="text-sm font-bold text-slate-600 uppercase tracking-widest mb-2">Chat forespørgsler</p>
                                <div class="flex items-center gap-3">
                                    <div class="w-2 h-8 rounded-full bg-purple-600"></div>
                                    <span class="text-3xl font-black text-slate-900">
                                        <?php echo $chatRequestsCount; ?>
                                    </span>
                                </div>
                            </div>
                            
                            <!-- Boks 3: Lyd afspilninger (MUSICON TEMA) -->
                            <div class="bg-white p-6 rounded-2xl border border-slate-300 shadow-sm">
                                <p class="text-sm font-bold text-slate-600 uppercase tracking-widest mb-2">Lyd afspilninger</p>
                                <div class="flex items-center gap-3">
                                    <div class="w-2 h-8 rounded-full bg-emerald-600"></div>
                                    <span class="text-3xl font-black text-slate-900">
                                        <?php echo $audioPlaysCount; ?>
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div class="bg-white rounded-2xl border border-slate-300 p-8 shadow-sm">
                            <h3 class="text-xl font-bold mb-6 flex items-center gap-2 text-slate-900">
                                <i data-lucide="arrow-right" class="text-orange-600"></i> Hurtige handlinger
                            </h3>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <button onclick="openInModal('json')" class="flex items-start gap-4 p-4 rounded-xl border-2 border-slate-100 hover:border-orange-200 hover:bg-orange-50/50 transition-all text-left group">
                                    <div class="p-3 bg-white rounded-lg shadow-sm border border-slate-200 group-hover:scale-110 transition-transform">
                                        <i data-lucide="map" class="text-blue-600"></i>
                                    </div>
                                    <div>
                                        <h4 class="font-bold text-slate-900 text-lg">Rediger Kort-punkter</h4>
                                        <p class="text-sm text-slate-700 mt-1">Åbn editoren til locations.json</p>
                                    </div>
                                </button>
                                <button onclick="openExternal('googleDoc')" class="flex items-start gap-4 p-4 rounded-xl border-2 border-slate-100 hover:border-orange-200 hover:bg-orange-50/50 transition-all text-left group">
                                    <div class="p-3 bg-white rounded-lg shadow-sm border border-slate-200 group-hover:scale-110 transition-transform">
                                        <i data-lucide="message-square" class="text-purple-600"></i>
                                    </div>
                                    <div>
                                        <h4 class="font-bold text-slate-900 text-lg">Opdater AI Chat</h4>
                                        <p class="text-sm text-slate-700 mt-1">Gå til Google Doc med viden</p>
                                    </div>
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- TAB: MANUAL -->
                    <div id="tab-manual" class="tab-content">
                        <div class="bg-white rounded-2xl border border-slate-300 p-10 shadow-sm">
                            <h2 class="flex items-center gap-3 text-2xl font-bold mb-6 text-slate-900 border-b border-slate-200 pb-4">
                                <i data-lucide="book-open" class="text-orange-600"></i> Brugervejledning
                            </h2>
                            
                            <!-- Her indlæses Markdown filen -->
                            <div id="manual-content" class="prose prose-slate prose-orange max-w-none prose-headings:text-slate-900 prose-p:text-slate-800 prose-strong:text-slate-900 prose-a:text-orange-600">
                                <div class="flex items-center gap-3 text-slate-600 font-medium">
                                    <div class="animate-spin rounded-full h-5 w-5 border-b-2 border-orange-600"></div>
                                    Henter nyeste vejledning...
                                </div>
                            </div>

                        </div>
                    </div>

                </div>
            </main>
        </div>
    </div>

    <!-- CENTRAL MODAL POPUP -->
    <div id="modal-container" class="hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4 md:p-8">
        <div class="bg-white w-full h-full max-w-6xl rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200">
            <!-- Modal Header -->
            <div class="bg-slate-100 border-b border-slate-300 p-4 flex justify-between items-center">
                <div class="flex items-center gap-3">
                    <div id="modal-icon-bg" class="p-2 bg-orange-200 rounded-lg text-orange-800">
                        <i id="modal-icon" data-lucide="settings" size="20"></i>
                    </div>
                    <h3 id="modal-title" class="font-bold text-slate-900 text-lg">Værktøj</h3>
                </div>
                <button onclick="closeModal()" class="p-2 hover:bg-slate-300 rounded-lg text-slate-600 hover:text-slate-900 transition-colors">
                    <i data-lucide="x" size="24"></i>
                </button>
            </div>
            <!-- Iframe Content -->
            <div class="flex-1 bg-white relative">
                <div id="modal-loader" class="absolute inset-0 flex items-center justify-center bg-slate-50 z-10">
                    <div class="flex flex-col items-center gap-4">
                        <div class="animate-spin rounded-full h-12 w-12 border-b-4 border-orange-600"></div>
                        <span class="text-slate-600 font-medium">Indlæser værktøj...</span>
                    </div>
                </div>
                <iframe id="modal-iframe" src="" class="w-full h-full border-none" onload="document.getElementById('modal-loader').classList.add('hidden')"></iframe>
            </div>
        </div>
    </div>

    <script>
        // --- PROJEKT KONFIGURATION ---
        const CONFIG = {
            name: "Musicon Guiden",
            version: "1.3.0",
            pin: "1234",
            tools: {
                json: { title: "JSON Datastyring", icon: "database", url: "https://sfbbilleder.eu/over/musicon/admin.php" },
                audio: { title: "Lydfortællinger Admin", icon: "mic", url: "https://sfbbilleder.eu/over/pel/a-lydfort/hub.php" },
                qr: { title: "QR Kode Generator", icon: "qr-code", url: "https://sfbbilleder.eu/over/pel/qr/qr-gen1.html" },
                googleDoc: { title: "Google Docs Viden", icon: "message-square", url: "https://docs.google.com/document/d/1mDUI0ELcePa4gXjkYNnLW9eJJND_9QzkLy67CFtDcm8/edit?tab=t.0#heading=h.nkb9at8an11e" },
                coordinate: { title: "Koordinatfinder", icon: "map-pin", url: "https://sfbbilleder.eu/over/over/webtools-3/koordinat-adr-finder.html.html" },
                extra: { title: "Ekstra Værktøj", icon: "plus-circle", url: "DIN_URL_HER" } 
            }
        };

        document.getElementById('proj-name-login').innerText = CONFIG.name;
        document.getElementById('proj-name-header').innerText = CONFIG.name;
        document.getElementById('proj-version').innerText = `Admin Dashboard v.${CONFIG.version}`;

        function handleLogin() {
            const input = document.getElementById('pin-input');
            const error = document.getElementById('login-error');

            if (input.value === CONFIG.pin) {
                document.getElementById('login-screen').classList.add('hidden');
                document.getElementById('main-app').classList.remove('hidden');
                error.classList.add('hidden');
                lucide.createIcons();
            } else {
                error.classList.remove('hidden');
                input.value = "";
                input.focus();
            }
        }

        function handleLogout() {
            document.getElementById('login-screen').classList.remove('hidden');
            document.getElementById('main-app').classList.add('hidden');
            document.getElementById('pin-input').value = "";
        }

        let manualLoaded = false;

        async function fetchManual() {
            if (manualLoaded) return; 
            
            try {
                // CACHE-BUSTER: Tilføjer ?t= og et timestamp
                const url = 'manual.md?t=' + new Date().getTime();
                
                const response = await fetch(url);
                if (!response.ok) throw new Error('Kunne ikke finde filen. Tjek at "manual.md" ligger i samme mappe på serveren.');
                
                const markdownText = await response.text();
                
                document.getElementById('manual-content').innerHTML = marked.parse(markdownText);
                manualLoaded = true;
                
            } catch (error) {
                document.getElementById('manual-content').innerHTML = `
                    <div class="bg-red-50 text-red-800 p-6 rounded-xl border border-red-200">
                        <p class="font-bold text-lg mb-2 flex items-center gap-2"><i data-lucide="alert-triangle"></i> Fejl ved indlæsning</p>
                        <p class="m-0">${error.message}</p>
                    </div>`;
                lucide.createIcons();
            }
        }

        function switchTab(tabId) {
            document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
            document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));

            document.getElementById('tab-' + tabId).classList.add('active');

            const clickedBtn = Array.from(document.querySelectorAll('.nav-btn'))
                .find(btn => btn.innerText.toLowerCase().includes(tabId === 'manual' ? 'vejledning' : 'overblik'));
            if (clickedBtn) clickedBtn.classList.add('active');

            if (tabId === 'manual') {
                fetchManual();
            }
        }

        function openInModal(key) {
            const tool = CONFIG.tools[key];
            if (!tool) return;

            const modal = document.getElementById('modal-container');
            const iframe = document.getElementById('modal-iframe');
            const title = document.getElementById('modal-title');
            const loader = document.getElementById('modal-loader');
            const icon = document.getElementById('modal-icon');

            title.innerText = tool.title;
            loader.classList.remove('hidden');
            iframe.src = tool.url;

            icon.setAttribute('data-lucide', tool.icon);
            lucide.createIcons();

            modal.classList.remove('hidden');
            document.body.style.overflow = 'hidden'; 
        }

        function closeModal() {
            const modal = document.getElementById('modal-container');
            const iframe = document.getElementById('modal-iframe');

            modal.classList.add('hidden');
            iframe.src = ""; 
            document.body.style.overflow = '';
        }

        function openExternal(key) {
            if (CONFIG.tools[key]) {
                window.open(CONFIG.tools[key].url, '_blank');
            }
        }

        lucide.createIcons();
    </script>
</body>
</html>
