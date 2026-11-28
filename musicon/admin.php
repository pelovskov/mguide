<?php
session_start();
require 'config.php';

// Håndter login
if (isset($_POST['login'])) {
    if ($_POST['password'] === ADMIN_PASSWORD) {
        $_SESSION['logged_in'] = true;
    } else {
        $error = "Forkert kodeord!";
    }
}

// Håndter logout
if (isset($_GET['logout'])) {
    session_destroy();
    header("Location: admin.php");
    exit;
}

// Tjek om bruger er logget ind
if (!isset($_SESSION['logged_in'])) {
    ?>
    <!DOCTYPE html>
    <html>
    <head><title>Admin Login - Musicon</title></head>
    <body style="font-family: sans-serif; padding: 50px; text-align: center;">
        <h2>Log ind - Musicon Guiden</h2>
        <?php if(isset($error)) echo "<p style='color:red'>$error</p>"; ?>
        <form method="post">
            <input type="password" name="password" placeholder="Kodeord" required>
            <button type="submit" name="login">Log ind</button>
        </form>
    </body>
    </html>
    <?php
    exit;
}

// Indlæs data
if (!file_exists(DATA_FILE)) {
    file_put_contents(DATA_FILE, '[]');
}
$json_data = file_get_contents(DATA_FILE);
$steder = json_decode($json_data, true) ?? [];

// Håndter gem/opret
if (isset($_POST['gem_sted'])) {
    $nyt_sted = [
        'id' => $_POST['id'] ?: uniqid('sted_'),
        'navn' => $_POST['navn'],
        'type' => $_POST['type'],
        'beskrivelse' => $_POST['beskrivelse'],
        'adresse' => $_POST['adresse'],
        'lat' => $_POST['lat'],
        'lng' => $_POST['lng'],
        'aabningstider' => $_POST['aabningstider'],
        'hjemmeside' => $_POST['hjemmeside'],
        'billed_url' => $_POST['billed_url']
    ];

    if ($_POST['id']) {
        // Opdater eksisterende
        foreach ($steder as &$s) {
            if ($s['id'] === $_POST['id']) {
                $s = $nyt_sted;
                break;
            }
        }
    } else {
        // Opret ny
        $steder[] = $nyt_sted;
    }

    file_put_contents(DATA_FILE, json_encode($steder, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    header("Location: admin.php");
    exit;
}

// Håndter sletning
if (isset($_GET['slet'])) {
    $id_to_delete = $_GET['slet'];
    $steder = array_filter($steder, function($s) use ($id_to_delete) {
        return $s['id'] !== $id_to_delete;
    });
    // Re-index array
    $steder = array_values($steder);
    file_put_contents(DATA_FILE, json_encode($steder, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    header("Location: admin.php");
    exit;
}

// Forbered redigering
$edit_sted = null;
if (isset($_GET['rediger'])) {
    foreach ($steder as $s) {
        if ($s['id'] === $_GET['rediger']) {
            $edit_sted = $s;
            break;
        }
    }
}
?>

<!DOCTYPE html>
<html lang="da">
<head>
    <meta charset="UTF-8">
    <title>Admin - Musicon Guiden</title>
    <style>
        body { font-family: sans-serif; max-width: 900px; margin: 20px auto; background: #f0f4f7; }
        .container { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.1); }
        input, select, textarea { width: 100%; padding: 8px; margin: 5px 0 15px 0; box-sizing: border-box; }
        button { background: #385261; color: white; padding: 10px 15px; border: none; cursor: pointer; border-radius: 4px;}
        button.delete { background: #dc3545; }
        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background-color: #f2f2f2; }
        .actions a { margin-right: 10px; text-decoration: none; font-weight: bold; }
        .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    </style>
</head>
<body>
    <div class="container">
        <h1>Administrer Lokationer på Musicon</h1>
        <a href="?logout=1" style="float:right; color:red;">Log ud</a>

        <h3><?php echo $edit_sted ? 'Rediger Lokation' : 'Tilføj Ny Lokation'; ?></h3>

        <form method="post">
            <input type="hidden" name="id" value="<?php echo $edit_sted['id'] ?? ''; ?>">

            <label>Navn på sted:</label>
            <input type="text" name="navn" value="<?php echo $edit_sted['navn'] ?? ''; ?>" required>

            <label>Kategori (Type):</label>
            <select name="type">
                <?php
                $typer = [
                    "Kultur & Oplevelser",
                    "Butik & Detail",
                    "Restaurant & Café",
                    "Uddannelse",
                    "Offentligt Rum / Parker",
                    "Andet"
                ];
                foreach($typer as $t) {
                    $sel = ($edit_sted['type'] ?? '') == $t ? 'selected' : '';
                    echo "<option value='$t' $sel>$t</option>";
                }
                ?>
            </select>

            <label>Adresse (fx Rabalderstræde 16):</label>
            <input type="text" name="adresse" value="<?php echo $edit_sted['adresse'] ?? ''; ?>">

            <div class="grid-2">
                <div>
                    <label>Breddegrad (Latitude - fx 55.6265):</label>
                    <input type="text" name="lat" value="<?php echo $edit_sted['lat'] ?? ''; ?>">
                </div>
                <div>
                    <label>Længdegrad (Longitude - fx 12.0845):</label>
                    <input type="text" name="lng" value="<?php echo $edit_sted['lng'] ?? ''; ?>">
                </div>
            </div>

            <label>Beskrivelse / Historie:</label>
            <textarea name="beskrivelse" rows="4"><?php echo $edit_sted['beskrivelse'] ?? ''; ?></textarea>

            <label>Åbningstider:</label>
            <input type="text" name="aabningstider" value="<?php echo $edit_sted['aabningstider'] ?? ''; ?>" placeholder="F.eks. Tirs-Søn: 10-17">

            <label>Hjemmeside (URL med https://):</label>
            <input type="text" name="hjemmeside" value="<?php echo $edit_sted['hjemmeside'] ?? ''; ?>" placeholder="F.eks. https://museumragnarock.dk">

            <label>URL til billede:</label>
            <input type="url" name="billed_url" value="<?php echo $edit_sted['billed_url'] ?? ''; ?>">

            <button type="submit" name="gem_sted">Gem Lokation</button>
            <?php if($edit_sted): ?>
                <a href="admin.php"><button type="button" style="background:#6c757d;">Annuller</button></a>
            <?php endif; ?>
        </form>

        <hr>

        <h3>Liste over lokationer</h3>
        <table>
            <thead>
                <tr>
                    <th>Navn</th>
                    <th>Type</th>
                    <th>Åbningstider</th>
                    <th>Handlinger</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($steder as $sted): ?>
                <tr>
                    <td><?php echo htmlspecialchars($sted['navn']); ?></td>
                    <td><?php echo htmlspecialchars($sted['type']); ?></td>
                    <td><?php echo htmlspecialchars($sted['aabningstider'] ?? ''); ?></td>
                    <td class="actions">
                        <a href="?rediger=<?php echo $sted['id']; ?>" style="color:#0288d1;">Rediger</a>
                        <a href="?slet=<?php echo $sted['id']; ?>" style="color:red;" onclick="return confirm('Er du sikker?');">Slet</a>
                    </td>
                </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    </div>
</body>
</html>
