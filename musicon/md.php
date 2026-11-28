<?php
/**
 * Enkel Markdown Editor & Viewer til lokal projekt-dokumentation.
 * Optimeret til høj kontrast (WCAG 2.1 inspiration).
 */

// --- SIKKERHED & HJÆLPEFUNKTIONER ---
function getSafeFilename($filename) {
    $base = basename($filename);
    if (empty($base)) return '';
    
    $ext = pathinfo($base, PATHINFO_EXTENSION);
    if (strtolower($ext) !== 'md') {
        $base .= '.md';
    }
    return $base;
}

$action = $_GET['action'] ?? 'view';
$file = isset($_GET['file']) ? getSafeFilename($_GET['file']) : '';

$allFiles = glob("*.md");
if ($allFiles === false) $allFiles = [];
sort($allFiles);

if (empty($file) && $action === 'view') {
    $readmeVariants = ['readme.md', 'README.md', 'Readme.md'];
    foreach ($readmeVariants as $readme) {
        if (in_array($readme, $allFiles)) {
            $file = $readme;
            break;
        }
    }
    if (empty($file) && count($allFiles) > 0) {
        $file = $allFiles[0];
    }
}

// --- HÅNDTERING AF DATA ---
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if ($action === 'save') {
        $filenameToSave = getSafeFilename($_POST['filename'] ?? 'ny_fil.md');
        $content = $_POST['content'] ?? '';
        file_put_contents($filenameToSave, $content);
        header("Location: ?action=view&file=" . urlencode($filenameToSave));
        exit;
    }
    
    if ($action === 'delete') {
        $filenameToDelete = getSafeFilename($_POST['filename'] ?? '');
        if ($filenameToDelete && file_exists($filenameToDelete)) {
            unlink($filenameToDelete);
        }
        header("Location: ?action=view");
        exit;
    }
}

$fileContent = '';
if (($action === 'view' || $action === 'edit') && $file && file_exists($file)) {
    $fileContent = file_get_contents($file);
}
?>
<!DOCTYPE html>
<html lang="da">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Dokumentation <?= $file ? '- ' . htmlspecialchars($file) : '' ?></title>
    
    <!-- Tailwind CSS (Design) -->
    <script src="https://cdn.tailwindcss.com?plugins=typography"></script>
    <script>
        tailwind.config = {
            theme: {
                extend: {
                    // Tvinger Typography (prose) plugin'et til at bruge høj-kontrast farver
                    typography: {
                        DEFAULT: {
                            css: {
                                color: '#111827', // Næsten helt sort tekst
                                a: { color: '#1d4ed8', '&:hover': { color: '#1e3a8a' } }, // Mørk blå links
                                h1: { color: '#000000', fontWeight: '800' },
                                h2: { color: '#000000', fontWeight: '700' },
                                h3: { color: '#000000', fontWeight: '700' },
                                h4: { color: '#000000', fontWeight: '700' },
                                strong: { color: '#000000' },
                                blockquote: { color: '#000000', borderLeftColor: '#475569', backgroundColor: '#f8fafc', padding: '10px 20px' },
                                code: { color: '#000000', backgroundColor: '#e2e8f0', padding: '2px 4px', borderRadius: '4px' },
                            },
                        },
                    },
                }
            }
        }
    </script>
    
    <!-- Marked.js (Oversætter Markdown til HTML ved visning) -->
    <script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
    
    <!-- EasyMDE (Selve editoren) -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/easymde/dist/easymde.min.css">
    <script src="https://cdn.jsdelivr.net/npm/easymde/dist/easymde.min.js"></script>
    
    <style>
        /* Sørger for at editoren fylder ud */
        .CodeMirror { height: calc(100vh - 250px); font-size: 16px; }
        
        /* HØJ KONTRAST TIL EASYMDE (Editoren) */
        
        /* Værktøjslinje ikoner og knapper gøres kulsorte */
        .editor-toolbar button { color: #000000 !important; opacity: 1 !important; }
        .editor-toolbar button:hover, .editor-toolbar button.active { background-color: #cbd5e1 !important; border-color: #64748b !important; }
        .editor-toolbar i.fa { color: #000000 !important; }
        
        /* Indholdet i selve editoren */
        .CodeMirror-line { color: #000000 !important; }
        
        /* Markdown koder (asterisker, hashtags, parenteser) gøres sorte og tydelige */
        .cm-s-easymde .cm-formatting { color: #000000 !important; font-weight: bold; }
        
        /* Links og URLs i editoren - gøres mørkeblå og mørkegrønne */
        .cm-s-easymde .cm-link { color: #1d4ed8 !important; text-decoration: underline; font-weight: bold;}
        .cm-s-easymde .cm-url { color: #0f766e !important; } /* Mørkegrøn */
        
        /* Billed-koder i editoren - f.eks. ![alt text] - gøres mørkerøde */
        .cm-s-easymde .cm-image-marker { color: #b91c1c !important; } 
        .cm-s-easymde .cm-image-alt-text { color: #b91c1c !important; font-weight: bold; }
        
        /* Overskrifter i editoren */
        .cm-s-easymde .cm-header { color: #000000 !important; font-weight: bold; }
    </style>
</head>
<body class="bg-gray-100 flex h-screen font-sans text-gray-900 overflow-hidden">

    <!-- SIDEBAR: Fil-liste -->
    <aside class="w-64 bg-slate-900 text-white flex flex-col shadow-xl z-10 relative border-r-4 border-slate-700">
        <div class="p-5 flex items-center justify-between border-b border-slate-700">
            <h1 class="text-white font-bold text-lg flex items-center gap-2">
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"></path></svg>
                Dokumenter
            </h1>
        </div>
        
        <div class="p-4">
            <a href="?action=new" class="block w-full text-center bg-blue-700 hover:bg-blue-800 text-white font-bold py-3 px-4 rounded border-2 border-transparent focus:border-white transition">
                + Ny fil
            </a>
        </div>

        <nav class="flex-1 overflow-y-auto py-2">
            <ul class="space-y-1">
                <?php foreach ($allFiles as $f): ?>
                    <li>
                        <a href="?action=view&file=<?= urlencode($f) ?>" 
                           class="block px-5 py-3 text-base hover:bg-slate-700 hover:text-white transition <?= ($f === $file && $action !== 'new') ? 'bg-slate-700 text-white font-bold border-l-4 border-blue-400' : 'text-gray-300' ?>">
                            <?= htmlspecialchars($f) ?>
                        </a>
                    </li>
                <?php endforeach; ?>
                <?php if (count($allFiles) === 0): ?>
                    <li class="px-5 py-3 text-sm text-gray-400 italic">Ingen filer fundet.</li>
                <?php endif; ?>
            </ul>
        </nav>
    </aside>

    <!-- HOVEDOMRÅDE -->
    <main class="flex-1 flex flex-col relative overflow-hidden bg-white">
        
        <?php if ($action === 'view' && $file): ?>
            <!-- VISNINGSTILSTAND -->
            <header class="bg-gray-100 border-b-2 border-gray-300 p-6 flex justify-between items-center shadow-sm z-10">
                <h2 class="text-3xl font-bold text-black">
                    <?= htmlspecialchars($file) ?>
                </h2>
                <a href="?action=edit&file=<?= urlencode($file) ?>" class="bg-white hover:bg-gray-200 text-black px-5 py-2 rounded font-bold border-2 border-gray-400 transition flex items-center gap-2 focus:outline-none focus:ring-4 focus:ring-blue-500">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
                    Rediger
                </a>
            </header>
            
            <div class="flex-1 overflow-y-auto p-8 lg:p-12">
                <!-- Her påføres 'prose' klassen som vi har tilrettet i tailwind.config -->
                <div id="markdown-viewer" class="prose max-w-4xl mx-auto">
                    <!-- Indhold indsættes her via JS -->
                </div>
            </div>
            
            <script>
                const content = <?= json_encode($fileContent) ?>;
                document.getElementById('markdown-viewer').innerHTML = marked.parse(content);
            </script>

        <?php elseif ($action === 'edit' || $action === 'new'): ?>
            <!-- REDIGERINGSTILSTAND -->
            <form method="post" action="?action=save" class="flex flex-col h-full">
                <header class="bg-gray-100 border-b-2 border-gray-300 p-6 flex justify-between items-center z-10">
                    <div class="flex items-center gap-3 w-1/2">
                        <label for="filename" class="text-black font-bold">Filnavn:</label>
                        <input type="text" id="filename" name="filename" 
                               value="<?= htmlspecialchars($file) ?>" 
                               placeholder="f.eks. min_manual.md"
                               class="border-2 border-gray-500 rounded px-4 py-2 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600 w-full text-black font-medium text-lg"
                               <?= ($action === 'edit') ? 'readonly class="bg-gray-200 text-gray-700"' : 'required' ?>>
                    </div>
                    
                    <div class="flex items-center gap-4">
                        <a href="?action=view<?= $file ? '&file='.urlencode($file) : '' ?>" class="text-black hover:underline font-bold px-3 py-2">
                            Annuller
                        </a>
                        <button type="submit" class="bg-green-700 hover:bg-green-800 text-white px-6 py-2 rounded font-bold shadow transition border-2 border-transparent focus:border-black focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-700">
                            Gem dokument
                        </button>
                    </div>
                </header>

                <div class="flex-1 overflow-hidden p-6 bg-white">
                    <div class="max-w-5xl mx-auto h-full">
                        <textarea id="markdown-editor" name="content"><?= htmlspecialchars($fileContent) ?></textarea>
                    </div>
                </div>
            </form>
            
            <script>
                const easyMDE = new EasyMDE({ 
                    element: document.getElementById('markdown-editor'),
                    spellChecker: false,
                    placeholder: "Skriv dit indhold her i Markdown-format...",
                    autofocus: true,
                    status: ["lines", "words", "cursor"],
                    toolbar: ["bold", "italic", "heading", "|", "quote", "unordered-list", "ordered-list", "|", "link", "image", "table", "|", "preview", "side-by-side", "fullscreen", "|", "guide"]
                });
            </script>

        <?php else: ?>
            <!-- TOM TILSTAND -->
            <div class="flex-1 flex flex-col items-center justify-center text-center p-8 bg-white">
                <div class="bg-gray-200 p-8 rounded-full mb-6 border-2 border-gray-300">
                    <svg class="w-16 h-16 text-gray-800" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
                </div>
                <h2 class="text-3xl font-bold text-black mb-3">Velkommen til dokumentationen</h2>
                <p class="text-gray-800 text-lg mb-8 font-medium">Der er ingen .md filer i denne mappe endnu.</p>
                <a href="?action=new" class="bg-blue-700 hover:bg-blue-800 text-white font-bold py-4 px-8 rounded-lg shadow-lg transition border-2 border-transparent focus:border-black">
                    Opret din første readme.md
                </a>
            </div>
        <?php endif; ?>
        
    </main>
</body>
</html>
