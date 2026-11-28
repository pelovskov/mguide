<?php
// ==========================================
// BACKEND (PHP): Håndtering af filer på serveren
// ==========================================

// Hvis der kaldes på scriptet via AJAX (GET/POST)
if (isset($_GET['action'])) {
    header('Content-Type: application/json');

    // 1. Hent en liste over alle .md filer i mappen
    if ($_GET['action'] == 'list') {
        $files = glob("*.md");
        echo json_encode($files ? $files : []);
        exit;
    }

    // 2. Indlæs indholdet af en specifik fil
    if ($_GET['action'] == 'load' && isset($_GET['file'])) {
        // basename() fjerner stier som '../' for sikkerhed
        $file = basename($_GET['file']);

        if (file_exists($file) && pathinfo($file, PATHINFO_EXTENSION) === 'md') {
            echo json_encode(['content' => file_get_contents($file)]);
        } else {
            http_response_code(404);
            echo json_encode(['error' => 'Filen blev ikke fundet']);
        }
        exit;
    }

    // 3. Gem ændringer til en fil på serveren
    if ($_GET['action'] == 'save' && isset($_POST['file']) && isset($_POST['content'])) {
        $file = basename($_POST['file']);

        // Sørg for at vi kun tillader at gemme .md filer
        if (pathinfo($file, PATHINFO_EXTENSION) === 'md') {
            $success = file_put_contents($file, $_POST['content']);
            if ($success !== false) {
                echo json_encode(['success' => true]);
            } else {
                http_response_code(500);
                echo json_encode(['error' => 'Kunne ikke skrive til filen. Tjek serverrettigheder (CHMOD).']);
            }
        } else {
            http_response_code(403);
            echo json_encode(['error' => 'Ugyldig filtype']);
        }
        exit;
    }
}
?>
<!-- ========================================== -->
<!-- FRONTEND (HTML/JS): Brugerfladen           -->
<!-- ========================================== -->
<!DOCTYPE html>
<html lang="da">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Avanceret Online Markdown Editor</title>

    <!-- Tailwind CSS -->
    <script src="https://cdn.tailwindcss.com"></script>
    
    <!-- GitHub Markdown CSS & Highlight.js CSS til Live Preview -->
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/github-markdown-css/5.5.0/github-markdown.min.css">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css">
    
    <!-- CodeMirror CSS (Selve editoren) -->
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.css">

    <!-- Biblioteker -->
    <script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.0.9/purify.min.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js"></script>

    <!-- CodeMirror JS + Markdown Mode + Liste funktionalitet -->
    <script src="https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/codemirror.min.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/mode/markdown/markdown.min.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/addon/edit/continuelist.min.js"></script>

    <style>
        /* Sørg for at CodeMirror fylder containeren ud */
        .CodeMirror {
            height: 100%;
            font-family: 'JetBrains Mono', 'Fira Code', Consolas, monospace;
            font-size: 14px;
            background-color: transparent;
        }
        .CodeMirror-gutters {
            background-color: #f8fafc; /* Tailwind slate-50 */
            border-right: 1px solid #e2e8f0;
        }
        
        .markdown-body {
            box-sizing: border-box;
            min-width: 200px;
            max-width: 980px;
            margin: 0 auto;
            padding: 20px;
        }
        @media (max-width: 767px) { .markdown-body { padding: 15px; } }
        ::-webkit-scrollbar { width: 8px; height: 8px; }
        ::-webkit-scrollbar-track { background: #f1f1f1; }
        ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 4px; }
        ::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
    </style>
</head>
<body class="bg-gray-100 h-screen flex flex-col font-sans overflow-hidden">

    <!-- Top Toolbar -->
    <header class="bg-slate-800 text-white p-4 shadow-md flex justify-between items-center z-10 shrink-0 flex-wrap gap-4">
        <div class="flex items-center gap-3">
            <svg class="w-6 h-6 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
            <h1 class="text-xl font-semibold tracking-wide hidden sm:block">Projekt Docs</h1>
        </div>

        <div class="flex gap-2 items-center w-full sm:w-auto">
            <select id="fileSelector" class="bg-slate-700 hover:bg-slate-600 text-white px-3 py-2 rounded text-sm outline-none cursor-pointer flex-1 sm:flex-none border border-slate-600 focus:border-blue-400 transition-colors">
                <option value="">Indlæser filer...</option>
            </select>

            <button id="btnNew" class="bg-emerald-600 hover:bg-emerald-500 px-3 py-2 rounded text-sm font-medium transition-colors flex items-center gap-1">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg>
                <span class="hidden md:inline">Ny fil</span>
            </button>

            <button id="btnSave" class="bg-blue-600 hover:bg-blue-500 px-4 py-2 rounded text-sm font-medium transition-colors flex items-center gap-2">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"></path></svg>
                Gem på server
            </button>
        </div>
    </header>

    <main class="flex-1 flex flex-col md:flex-row overflow-hidden relative">
        <div id="toast" class="absolute top-4 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white px-6 py-2 rounded-full shadow-lg transition-opacity duration-300 opacity-0 pointer-events-none z-50 text-sm font-medium">
            Handling udført
        </div>

        <!-- Editor Pane -->
        <div class="w-full md:w-1/2 h-1/2 md:h-full border-b md:border-b-0 md:border-r border-gray-300 bg-white flex flex-col relative">
            <div class="bg-slate-50 border-b border-gray-200 px-4 py-2 text-xs text-gray-500 font-semibold uppercase tracking-wider shrink-0 flex justify-between z-10">
                <span>Markdown Editor</span>
                <span id="currentFileLabel" class="text-blue-600 font-bold"></span>
            </div>
            <!-- Denne textarea bliver nu overtaget af CodeMirror -->
            <div class="flex-1 relative">
                <textarea id="editor" class="hidden"></textarea>
            </div>
        </div>

        <!-- Preview Pane -->
        <div class="w-full md:w-1/2 h-1/2 md:h-full bg-white overflow-y-auto flex flex-col">
             <div class="bg-slate-50 border-b border-gray-200 px-4 py-2 text-xs text-gray-500 font-semibold uppercase tracking-wider shrink-0 sticky top-0 z-10">
                Live Preview
            </div>
            <div id="preview" class="markdown-body flex-1"></div>
        </div>
    </main>

    <script>
        document.addEventListener('DOMContentLoaded', () => {
            const preview = document.getElementById('preview');
            const fileSelector = document.getElementById('fileSelector');
            const btnNew = document.getElementById('btnNew');
            const btnSave = document.getElementById('btnSave');
            const toast = document.getElementById('toast');
            const currentFileLabel = document.getElementById('currentFileLabel');

            let currentFileName = '';

            // 1. Opsætning af Marked.js (Markdown -> HTML) med Highlight.js
            marked.setOptions({
                gfm: true,
                breaks: true, // Oversæt almindelige linjeskift til <br>
                highlight: function(code, lang) {
                    const language = hljs.getLanguage(lang) ? lang : 'plaintext';
                    return hljs.highlight(code, { language }).value;
                }
            });

            // 2. Opsætning af CodeMirror (Vores nye avancerede editor)
            const cmEditor = CodeMirror.fromTextArea(document.getElementById('editor'), {
                mode: 'markdown',
                lineNumbers: true,
                theme: 'default',
                lineWrapping: true,
                extraKeys: {
                    // Tryk Enter i en liste -> Fortsætter automatisk listen (fx '- ', '* ', '1. ')
                    "Enter": "newlineAndIndentContinueMarkdownList",
                    // Håndter tabulator rigtigt (brug spaces i stedet for tab-tegn, hvilket Markdown foretrækker)
                    "Tab": function(cm) {
                        cm.replaceSelection("    ", "end");
                    }
                }
            });

            function updatePreview() {
                const markdownText = cmEditor.getValue();
                const rawHtml = marked.parse(markdownText);
                preview.innerHTML = DOMPurify.sanitize(rawHtml);
            }

            // Lyt til ændringer i CodeMirror
            cmEditor.on("change", updatePreview);

            function showToast(message, isError = false) {
                toast.textContent = message;
                toast.className = `absolute top-4 left-1/2 transform -translate-x-1/2 text-white px-6 py-2 rounded-full shadow-lg transition-opacity duration-300 z-50 text-sm font-medium ${isError ? 'bg-red-600' : 'bg-gray-800'}`;
                toast.classList.remove('opacity-0');
                setTimeout(() => toast.classList.add('opacity-0'), 3000);
            }

            function setFile(filename) {
                currentFileName = filename;
                currentFileLabel.textContent = filename;
                fileSelector.value = filename;
            }

            // Hent filliste fra serveren
            async function loadFileList(fileToSelect = null) {
                try {
                    const res = await fetch('?action=list');
                    const files = await res.json();

                    fileSelector.innerHTML = '<option value="">-- Vælg en fil --</option>';
                    files.forEach(f => {
                        fileSelector.innerHTML += `<option value="${f}">${f}</option>`;
                    });

                    if (fileToSelect && files.includes(fileToSelect)) {
                        setFile(fileToSelect);
                    } else if (!currentFileName && files.length > 0) {
                        fileSelector.value = files[0];
                        fileSelector.dispatchEvent(new Event('change'));
                    }
                } catch (e) {
                    showToast("Kunne ikke hente fillisten fra serveren.", true);
                }
            }

            // Indlæs fil når man skifter i dropdown
            fileSelector.addEventListener('change', async (e) => {
                const file = e.target.value;
                if (!file) {
                    cmEditor.setValue('');
                    updatePreview();
                    setFile('');
                    return;
                }

                try {
                    const res = await fetch(`?action=load&file=${encodeURIComponent(file)}`);
                    if (res.ok) {
                        const data = await res.json();
                        cmEditor.setValue(data.content);
                        setFile(file);
                        updatePreview();
                    } else {
                        showToast("Filen kunne ikke læses", true);
                    }
                } catch (e) {
                    showToast("Netværksfejl ved indlæsning", true);
                }
            });

            // Gem fil på serveren
            btnSave.addEventListener('click', async () => {
                if (!currentFileName) {
                    const newName = prompt('Angiv navn til filen (f.eks. readme.md):');
                    if (!newName) return;
                    setFile(newName.endsWith('.md') ? newName : newName + '.md');
                }

                const formData = new FormData();
                formData.append('file', currentFileName);
                formData.append('content', cmEditor.getValue());

                try {
                    const res = await fetch('?action=save', {
                        method: 'POST',
                        body: formData
                    });

                    if (res.ok) {
                        showToast(`Gemte ændringer i ${currentFileName}`);
                        loadFileList(currentFileName); 
                    } else {
                        const err = await res.json();
                        showToast(err.error || "Fejl ved lagring. Mangler serveren skriverettigheder?", true);
                    }
                } catch (e) {
                    showToast("Netværksfejl ved lagring.", true);
                }
            });

            // Ny fil
            btnNew.addEventListener('click', () => {
                let newName = prompt('Angiv navn på ny fil:', 'ny_dokumentation.md');
                if (newName) {
                    newName = newName.endsWith('.md') ? newName : newName + '.md';
                    cmEditor.setValue(`# ${newName.replace('.md', '')}\n\nStart med at skrive her...\n- Punkt 1\n- `);
                    setFile(newName);
                    updatePreview();
                    showToast("Klar til at skrive. Husk at gemme!");
                }
            });

            // Start
            loadFileList();
        });
    </script>
</body>
</html>
