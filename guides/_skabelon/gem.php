<?php
/**
 * gem.php – gemmer guide.json i DENNE mappe fra redigeringssiden.
 *
 * Filen er ens i alle guide-mapper. Den:
 *   - skriver kun til guide.json og til undermappen kopier/ i sin egen mappe
 *     (ingen filnavne eller stier tages imod udefra),
 *   - kræver guidens kodeord (gemt som hash i gem-kode.php i samme mappe),
 *   - spærrer efter for mange forkerte kodeord,
 *   - tjekker at indholdet er en gyldig guide (JSON, størrelse, opbygning, ingen HTML),
 *   - afviser at overskrive, hvis guiden er ændret siden redigeringssiden hentede den,
 *   - gemmer de seneste sikkerhedskopier i kopier/,
 *   - virker kun over https.
 *
 * OPSÆTNING (én gang pr. guide): åbn …/guides/<guide>/gem.php i browseren og følg vejledningen.
 * gem.php kan IKKE selv oprette eller ændre kodeordet – det gør du ved at lægge filen gem-kode.php i mappen.
 */

declare(strict_types=1);

const MAKS_STOERRELSE = 1048576;   // 1 MB
const MAKS_FORSOEG    = 5;          // forkerte kodeord pr. IP …
const SPAER_MINUTTER  = 15;         // … inden for så mange minutter giver spærring i lige så lang tid
const MAKS_ALLE       = 30;         // forkerte kodeord i alt (alle IP'er) inden for SPAER_MINUTTER lukker for alle
const ANTAL_KOPIER    = 10;         // sikkerhedskopier der gemmes i kopier/
const MIN_KODEORD     = 10;         // mindste længde på et nyt kodeord

$MAPPE      = __DIR__;
$GUIDE      = $MAPPE . '/guide.json';
$KODEFIL    = $MAPPE . '/gem-kode.php';
$SPAERFIL   = $MAPPE . '/gem-spaerring.php';
$LAASEFIL   = $MAPPE . '/gem.lock';
$KOPIMAPPE  = $MAPPE . '/kopier';

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('Referrer-Policy: same-origin');
header('X-Frame-Options: DENY');

// ---------------------------------------------------------------- hjælpere

function svar(int $status, array $data): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function er_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') return true;
    if (($_SERVER['SERVER_PORT'] ?? '') === '443') return true;
    // Bag en proxy (fx Plesk/nginx foran Apache)
    if (strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') return true;
    return false;
}

function guide_version(string $fil): string
{
    return is_file($fil) ? hash_file('sha256', $fil) : '';
}

function e(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
}

// Spærring: gemmes som en PHP-fil, så den ikke kan læses via browseren
function laes_spaerring(string $fil): array
{
    if (!is_file($fil)) return [];
    $data = include $fil;
    return is_array($data) ? $data : [];
}

function skriv_spaerring(string $fil, array $data): void
{
    $nu = time();
    // Ryd gamle poster
    foreach ($data as $k => $v) {
        if (($v['til'] ?? 0) < $nu && ($v['start'] ?? 0) < $nu - SPAER_MINUTTER * 60) unset($data[$k]);
    }
    $rent = [];
    foreach ($data as $k => $v) {
        if (!preg_match('/^[a-f0-9]{64}$/', (string)$k)) continue;
        $rent[$k] = ['antal' => (int)($v['antal'] ?? 0), 'start' => (int)($v['start'] ?? 0), 'til' => (int)($v['til'] ?? 0)];
    }
    $php = "<?php\n// Spærring efter forkerte kodeord. Genereres af gem.php – må gerne slettes.\nreturn " . var_export($rent, true) . ";\n";
    $tmp = $fil . '.' . bin2hex(random_bytes(6)) . '.tmp';
    if (file_put_contents($tmp, $php, LOCK_EX) !== false) {
        @chmod($tmp, 0600);
        rename($tmp, $fil);
    }
}

function klient_noegle(string $mappe): string
{
    return hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? 'ukendt') . '|' . $mappe);
}

// Tjek at indholdet er en guide, og at Markdown-felter ikke indeholder HTML
function tjek_guide($g): ?string
{
    if (!is_array($g) || array_is_list($g)) return 'Indholdet er ikke en guide (forventede et JSON-objekt).';
    if (isset($g['navn']) && !is_string($g['navn'])) return 'Feltet "navn" skal være tekst.';
    if (isset($g['steder']) && (!is_array($g['steder']) || !array_is_list($g['steder']))) return 'Feltet "steder" skal være en liste.';
    foreach (['hero', 'kort', 'fakta', 'medier', 'logo', 'farver', 'footer'] as $k) {
        if (isset($g[$k]) && !is_array($g[$k])) return "Feltet \"$k\" har en forkert opbygning.";
    }
    foreach (['menu', 'sider'] as $k) {
        if (isset($g[$k]) && (!is_array($g[$k]) || !array_is_list($g[$k]))) return "Feltet \"$k\" skal være en liste.";
    }

    // Markdown-felter må ikke begynde med et HTML-tag (markdown.js ville vise ældre HTML som HTML)
    $html = '/^\s*<[a-z!\/]/i';
    $liste = fn($x) => is_array($x) ? $x : [];
    $fakta = $liste($g['fakta'] ?? null);
    $felter = [$fakta['intro'] ?? null];
    foreach ($liste($fakta['punkter'] ?? null) as $p) $felter[] = is_array($p) ? ($p['svar'] ?? null) : null;
    foreach ($liste($g['sider'] ?? null) as $s) $felter[] = is_array($s) ? ($s['indhold'] ?? null) : null;
    foreach ($liste($g['steder'] ?? null) as $s) $felter[] = is_array($s) ? ($s['beskrivelse'] ?? null) : null;
    foreach ($felter as $f) {
        if ($f !== null && !is_string($f)) return 'Et tekstfelt har en forkert opbygning.';
        if (is_string($f) && preg_match($html, $f)) return 'Et tekstfelt indeholder HTML. Brug Markdown (åbn guiden i redigeringssiden og gem igen).';
    }
    return null;
}

// ---------------------------------------------------------------- https

if (!er_https()) {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') svar(403, ['fejl' => 'Gem kræver en sikker forbindelse (https).']);
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo "gem.php virker kun over https.\n";
    exit;
}

$metode = $_SERVER['REQUEST_METHOD'] ?? 'GET';
// ?status giver altid JSON – så kan man også tjekke gem.php direkte i browseren
$vilJson = str_contains((string)($_SERVER['HTTP_ACCEPT'] ?? ''), 'application/json') || isset($_GET['status']);

// ---------------------------------------------------------------- GET: status / opsætning

if ($metode === 'GET' || ($metode === 'POST' && isset($_POST['nyt_kodeord']))) {
    $opsat = is_file($KODEFIL);

    if ($metode === 'GET' && $vilJson) {
        // Bruges af redigeringssiden: er gem sat op, og hvilken version ligger der nu?
        svar(200, ['opsat' => $opsat, 'version' => guide_version($GUIDE)]);
    }

    // Opsætningsside til mennesker
    header('Content-Type: text/html; charset=utf-8');
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'");
    $besked = '';
    $linje  = '';
    if (!$opsat && $metode === 'POST') {
        $nyt = (string)($_POST['nyt_kodeord'] ?? '');
        $gen = (string)($_POST['gentag'] ?? '');
        if (strlen($nyt) < MIN_KODEORD) $besked = 'Kodeordet skal være mindst ' . MIN_KODEORD . ' tegn.';
        elseif (!hash_equals($nyt, $gen)) $besked = 'De to kodeord er ikke ens.';
        else $linje = "<?php return '" . password_hash($nyt, PASSWORD_DEFAULT) . "';";
    }
    ?><!DOCTYPE html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Gem på serveren – opsætning</title>
<style>
body{font:16px/1.6 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;color:#1f2937}
h1{font-size:1.5rem}code,textarea{font-family:ui-monospace,Consolas,monospace}
input{font:inherit;padding:.5rem;width:100%;box-sizing:border-box;border:1px solid #94a3b8;border-radius:8px;margin:.25rem 0 .75rem}
button{font:inherit;padding:.6rem 1.2rem;border:0;border-radius:8px;background:#385261;color:#fff;cursor:pointer}
textarea{width:100%;box-sizing:border-box;height:5.5rem;padding:.5rem;border-radius:8px;border:1px solid #94a3b8}
.ok{background:#ecfdf5;border-left:4px solid #16a34a;padding:.75rem 1rem;border-radius:8px}
.fejl{background:#fef2f2;border-left:4px solid #dc2626;padding:.75rem 1rem;border-radius:8px}
ol li{margin:.3rem 0}
</style></head><body>
<h1>Gem på serveren</h1>
<?php if ($opsat): ?>
    <p class="ok"><strong>Gem er sat op for denne guide.</strong><br>
    Brug knappen <em>Gem på serveren</em> i redigeringssiden.</p>
    <p>Skift kodeord: slet filen <code>gem-kode.php</code> i guidens mappe (via FTP eller webhotellets filhåndtering)
       og åbn denne side igen.</p>
<?php elseif ($linje): ?>
    <p class="ok"><strong>Næsten færdig.</strong> Kodeordet er ikke gemt endnu – gør sådan:</p>
    <ol>
        <li>Opret en fil med navnet <code>gem-kode.php</code> i samme mappe som denne side
            (via FTP eller webhotellets filhåndtering).</li>
        <li>Kopiér hele teksten herunder ind i filen og gem den:</li>
    </ol>
    <textarea readonly><?= e($linje) ?></textarea>
    <p>Genindlæs derefter denne side. Teksten indeholder ikke kodeordet, kun et “fingeraftryk” af det.</p>
<?php else: ?>
    <p>Denne guide er ikke sat op til at gemme fra redigeringssiden endnu. Vælg et kodeord til guiden
       (mindst <?= MIN_KODEORD ?> tegn). Det er det kodeord, hjælperne skal bruge.</p>
    <?php if ($besked): ?><p class="fejl"><?= e($besked) ?></p><?php endif; ?>
    <form method="post" autocomplete="off">
        <label>Nyt kodeord<input type="password" name="nyt_kodeord" required minlength="<?= MIN_KODEORD ?>"></label>
        <label>Gentag kodeord<input type="password" name="gentag" required minlength="<?= MIN_KODEORD ?>"></label>
        <button type="submit">Lav kode-fil</button>
    </form>
    <p><small>Intet gemmes på serveren af denne formular. Du får en tekst, som du selv lægger i filen <code>gem-kode.php</code>.</small></p>
<?php endif; ?>
</body></html><?php
    exit;
}

// ---------------------------------------------------------------- POST: gem

if ($metode !== 'POST') svar(405, ['fejl' => 'Metoden er ikke tilladt.']);

// Kun fra samme side (redigeringssiden ligger på samme domæne)
$origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
$vaert  = (string)($_SERVER['HTTP_HOST'] ?? '');
if ($origin !== '' && strtolower((string)parse_url($origin, PHP_URL_HOST)) !== strtolower(preg_replace('/:\d+$/', '', $vaert))) {
    svar(403, ['fejl' => 'Forespørgslen kommer fra et andet domæne.']);
}
if (!str_starts_with(strtolower((string)($_SERVER['CONTENT_TYPE'] ?? '')), 'application/json')) {
    svar(415, ['fejl' => 'Forventede JSON.']);
}
if (!is_file($KODEFIL)) svar(503, ['fejl' => 'Gem er ikke sat op for denne guide. Åbn gem.php i browseren for at sætte et kodeord.']);

$laengde = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($laengde > MAKS_STOERRELSE + 4096) svar(413, ['fejl' => 'Guiden er for stor.']);
$raa = file_get_contents('php://input', false, null, 0, MAKS_STOERRELSE + 4097);
if ($raa === false || strlen($raa) > MAKS_STOERRELSE + 4096) svar(413, ['fejl' => 'Guiden er for stor.']);

$krop = json_decode($raa, true, 8);
if (!is_array($krop)) svar(400, ['fejl' => 'Ugyldig forespørgsel.']);
$kodeord = $krop['kodeord'] ?? null;
$indhold = $krop['indhold'] ?? null;
$basis   = $krop['basis'] ?? null;
if (!is_string($kodeord) || !is_string($indhold) || ($basis !== null && !is_string($basis))) {
    svar(400, ['fejl' => 'Ugyldig forespørgsel.']);
}

// --- Spærring og kodeord (låst, så samtidige forsøg tælles korrekt)
$laas = fopen($LAASEFIL, 'c');
if ($laas === false || !flock($laas, LOCK_EX)) svar(500, ['fejl' => 'Kunne ikke låse. Prøv igen.']);

$spaerring = laes_spaerring($SPAERFIL);
$noegle = klient_noegle($MAPPE);
$alleNoegle = hash('sha256', 'alle|' . $MAPPE);
$nu = time();
$post = $spaerring[$noegle] ?? ['antal' => 0, 'start' => $nu, 'til' => 0];
$alle = $spaerring[$alleNoegle] ?? ['antal' => 0, 'start' => $nu, 'til' => 0];
foreach ([$post, $alle] as $p) {
    if ($p['til'] > $nu) {
        flock($laas, LOCK_UN);
        svar(429, ['fejl' => 'For mange forkerte kodeord. Prøv igen om ' . (int)ceil(($p['til'] - $nu) / 60) . ' minut(ter).']);
    }
}

$hash = include $KODEFIL;
if (!is_string($hash) || !password_verify($kodeord, $hash)) {
    if ($post['start'] < $nu - SPAER_MINUTTER * 60) $post = ['antal' => 0, 'start' => $nu, 'til' => 0];
    $post['antal']++;
    if ($post['antal'] >= MAKS_FORSOEG) $post['til'] = $nu + SPAER_MINUTTER * 60;
    $spaerring[$noegle] = $post;
    if ($alle['start'] < $nu - SPAER_MINUTTER * 60) $alle = ['antal' => 0, 'start' => $nu, 'til' => 0];
    $alle['antal']++;
    if ($alle['antal'] >= MAKS_ALLE) $alle['til'] = $nu + SPAER_MINUTTER * 60;
    $spaerring[$alleNoegle] = $alle;
    skriv_spaerring($SPAERFIL, $spaerring);
    flock($laas, LOCK_UN);
    sleep(1);   // gør gætteri langsomt
    $tilbage = MAKS_FORSOEG - $post['antal'];
    svar(401, ['fejl' => $tilbage > 0 ? "Forkert kodeord. $tilbage forsøg tilbage." : 'Forkert kodeord. Spærret i ' . SPAER_MINUTTER . ' minutter.']);
}
if (isset($spaerring[$noegle])) { unset($spaerring[$noegle]); skriv_spaerring($SPAERFIL, $spaerring); }

// --- Indhold
if (strlen($indhold) > MAKS_STOERRELSE) { flock($laas, LOCK_UN); svar(413, ['fejl' => 'Guiden er for stor (max 1 MB).']); }
if (preg_match('//u', $indhold) !== 1) { flock($laas, LOCK_UN); svar(400, ['fejl' => 'Guiden er ikke gyldig UTF-8.']); }
$guide = json_decode($indhold, true, 64);
if (json_last_error() !== JSON_ERROR_NONE) { flock($laas, LOCK_UN); svar(400, ['fejl' => 'Guiden er ikke gyldig JSON: ' . json_last_error_msg()]); }
$problem = tjek_guide($guide);
if ($problem !== null) { flock($laas, LOCK_UN); svar(422, ['fejl' => $problem]); }

// --- Er guiden ændret, siden den blev hentet?
$nuvaerende = guide_version($GUIDE);
if ($basis !== null && $basis !== '' && !hash_equals($nuvaerende, $basis)) {
    flock($laas, LOCK_UN);
    svar(409, ['fejl' => 'Guiden er ændret på serveren, siden du hentede den.', 'version' => $nuvaerende]);
}

// --- Sikkerhedskopi af den nuværende udgave
if (is_file($GUIDE)) {
    if (!is_dir($KOPIMAPPE) && @mkdir($KOPIMAPPE, 0755)) {
        @file_put_contents($KOPIMAPPE . '/index.html', '');   // ingen mappeoversigt i browseren
    }
    if (is_dir($KOPIMAPPE)) {
        @copy($GUIDE, $KOPIMAPPE . '/guide-' . date('Ymd-His') . '-' . substr($nuvaerende, 0, 8) . '.json');
        $kopier = glob($KOPIMAPPE . '/guide-*.json') ?: [];
        sort($kopier);
        foreach (array_slice($kopier, 0, max(0, count($kopier) - ANTAL_KOPIER)) as $gammel) @unlink($gammel);
    }
}

// --- Skriv: først til en midlertidig fil, derefter byttes den ud i ét hug
$tmp = $MAPPE . '/.guide-' . bin2hex(random_bytes(6)) . '.tmp';
if (file_put_contents($tmp, $indhold, LOCK_EX) === false) {
    flock($laas, LOCK_UN);
    svar(500, ['fejl' => 'Kunne ikke skrive filen. Tjek at mappen er skrivbar for webserveren.']);
}
@chmod($tmp, 0644);
if (!rename($tmp, $GUIDE)) {
    @unlink($tmp);
    flock($laas, LOCK_UN);
    svar(500, ['fejl' => 'Kunne ikke erstatte guide.json.']);
}
clearstatcache();
$ny = guide_version($GUIDE);
flock($laas, LOCK_UN);
svar(200, ['ok' => true, 'version' => $ny, 'tid' => date('c')]);
