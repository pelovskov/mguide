<?php
// api.php
require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');

function getGoogleDocContent($url) {
    if (!$url || strpos($url, 'https://docs.google.------------U  8/pub') !== false) return "";
    $html = @file_get_contents($url);
    if ($html === false) return "";
    $html = preg_replace('/<style\b[^>]*>(.*?)<\/style>/is', "", $html);
    $html = preg_replace('/<script\b[^>]*>(.*?)<\/script>/is', "", $html);
    $text = strip_tags($html, '<h1><h2><h3><h4><h5><h6><p><ul><ol><li><br><b><strong>');
    return trim($text);
}

try {
    $input = json_decode(file_get_contents('php://input'), true);
    $user_question = "";
    $conversationHistory = [];

    if (isset($input['history'])) {
        $conversationHistory = $input['history'];
        $user_question = end($conversationHistory)['content'];
    } elseif (isset($input['message'])) {
        $user_question = $input['message'];
        $conversationHistory = [['role' => 'user', 'content' => $user_question]];
    } else {
        throw new Exception("Ugyldigt input.");
    }

    // --- NYT: Tæl chat forespørgslen ---
    $statsFile = __DIR__ . '/stats.json';
    $stats = ['chat_requests' => 0, 'audio_plays' => 0]; // Standardværdier
    if (file_exists($statsFile)) {
        $statsData = json_decode(file_get_contents($statsFile), true);
        if (is_array($statsData)) {
            $stats = array_merge($stats, $statsData);
        }
    }
    $stats['chat_requests']++; // Læg 1 til
    file_put_contents($statsFile, json_encode($stats, JSON_PRETTY_PRINT));
    // -----------------------------------

    if (!file_exists(DATA_FILE)) {
        throw new Exception("Datafilen findes ikke.");
    }

    $jsonData = file_get_contents(DATA_FILE);
    $all_data = json_decode($jsonData, true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        throw new Exception("Kunne ikke læse JSON data.");
    }

    $extra_knowledge = "";
    if (defined('GOOGLE_DOC_URL') && GOOGLE_DOC_URL != '') {
        $extra_knowledge = getGoogleDocContent(GOOGLE_DOC_URL);
    }

    // NY SYSTEM PROMPT TIL MUSICON
    $systemPrompt = "Du er en hjælpsom, hip og vidende guide for Musicon-bydelen i Roskilde. " .
                    "Musicon er en kreativ bydel fyldt med kultur, uddannelse, skateparker, butikker og restauranter. " .
                    "Du får her to datakilder. " .
                    "Kilde 1 (JSON) indeholder stamdata om stederne på Musicon (adresse, åbningstider, hjemmesider, mm.). " .
                    "Kilde 2 (TEKST) indeholder muligvis supplerende baggrundshistorier, events og nyheder fra et Google Doc. " .
                    "Brug begge datakilder til at besvare brugerens spørgsmål præcist og levende på dansk. Tonen må gerne være lidt uformel og kreativ, da det passer til Musicon.\n\n" .
                    "**VIGTIG REGEL FOR BILLEDER:**\n" .
                    "Hvis en lokation har et felt `billed_url`, og det giver mening at vise et billede i samtalen, SKAL du indsætte denne pladsholder: `%%LINK_IMAGE_stedets_id%%`. " .
                    "Skriv f.eks.: 'Her er et billede af stedet:' efterfulgt af koden.\n\n";

    $api_prompt = $systemPrompt;

    if (!empty($extra_knowledge)) {
        $api_prompt .= "\n\n**SUPPLERENDE VIDEN (Google Doc):**\n" . substr($extra_knowledge, 0, 50000);
    }

    $api_prompt .= "\n\n**STAMDATA (Musicon JSON):**\n" . json_encode($all_data, JSON_UNESCAPED_UNICODE);

    $formatted_history = [];
    if(isset($input['history'])) {
        foreach ($conversationHistory as $message) {
            $formatted_history[] = ['role' => $message['role'], 'parts' => [['text' => $message['content']]]];
        }
    } else {
        $formatted_history[] = ['role' => 'user', 'parts' => [['text' => $user_question]]];
    }

    $full_history_for_api = [
        ['role' => 'user', 'parts' => [['text' => $api_prompt]]],
        ['role' => 'model', 'parts' => [['text' => 'Forstået. Jeg er klar til at fortælle om den kreative bydel Musicon.']]]
    ];

    $full_history_for_api = array_merge($full_history_for_api, $formatted_history);

    $data_for_api = ['contents' => $full_history_for_api];
    $api_key = API_KEY;

    $url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key={$api_key}";

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
        CURLOPT_POSTFIELDS => json_encode($data_for_api),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_SSL_VERIFYPEER => false
    ]);

    $response = curl_exec($ch);
    $httpcode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

    if (curl_errno($ch)) { throw new Exception(curl_error($ch)); }
    curl_close($ch);

    if ($httpcode !== 200) {
        if ($httpcode == 404 || $httpcode == 403) {
             $url_fallback = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={$api_key}";
             $ch = curl_init($url_fallback);
             curl_setopt_array($ch, [
                CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
                CURLOPT_POSTFIELDS => json_encode($data_for_api),
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_SSL_VERIFYPEER => false
            ]);
            $response = curl_exec($ch);
            $httpcode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);

            if ($httpcode !== 200) {
                 throw new Exception("Fejl fra API (HTTP {$httpcode}): {$response}");
            }
        } else {
            throw new Exception("Fejl fra API (HTTP {$httpcode}): {$response}");
        }
    }

    $result = json_decode($response, true);
    $reply_from_ai = $result['candidates'][0]['content']['parts'][0]['text'] ?? "Jeg kunne ikke generere et svar.";

    $final_reply = $reply_from_ai;
    $steder_by_id = array_column($all_data, null, 'id');

    // Tjekker for billeder baseret på ID
    preg_match_all('/%%(LINK_IMAGE)_(\[?(\w+)\]?)%%/', $final_reply, $matches, PREG_SET_ORDER);

    foreach ($matches as $match) {
        $placeholder = $match[0];
        $id = $match[3];

        if (isset($steder_by_id[$id])) {
            $sted = $steder_by_id[$id];
            $replacement_link = '';
            $imgUrl = $sted['billed_url'] ?? '';

            if (!empty($imgUrl)) {
                $replacement_link = "<br><img src='" . $imgUrl . "' style='max-width:100%; border-radius:5px; margin-top:10px;'><br>";
            }
            $final_reply = str_replace($placeholder, $replacement_link, $final_reply);
        } else {
            $final_reply = str_replace($placeholder, '', $final_reply);
        }
    }

    echo json_encode(['reply' => $final_reply]);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['reply' => 'Der opstod en fejl: ' . $e->getMessage()]);
}
?>
