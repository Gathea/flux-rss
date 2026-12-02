<?php
/**
 * Mini-proxy RSS / HTML sécurisé pour hébergement PHP (o2switch).
 * - Valide le schéma (http/https) et bloque les IP privées/locales (anti-SSRF)
 * - Met en cache les réponses 5 minutes dans le dossier temporaire système
 */

declare(strict_types=1);

// Autoriser les appels depuis la PWA (même domaine ou sous-domaine)
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '') {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
} else {
    header('Access-Control-Allow-Origin: *');
}
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$url = trim((string)($_GET['url'] ?? ''));
if ($url === '' || !filter_var($url, FILTER_VALIDATE_URL)) {
    http_response_code(400);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'URL invalide ou manquante.']);
    exit;
}

$parts = parse_url($url);
$scheme = strtolower($parts['scheme'] ?? '');
$host = $parts['host'] ?? '';

if (!in_array($scheme, ['http', 'https'], true) || $host === '') {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Schéma non autorisé.']);
    exit;
}

// Protection anti-SSRF : bloquer les IP privées ou réservées
$ips = gethostbynamel($host);
if ($ips === false || count($ips) === 0) {
    http_response_code(502);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Hôte introuvable.']);
    exit;
}
foreach ($ips as $ip) {
    if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
        http_response_code(403);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => 'Adresse IP non autorisée.']);
        exit;
    }
}

// Cache fichier de 5 minutes (300 secondes)
$cacheTtl = 300;
$cacheDir = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . 'rss_reader_proxy_cache';
if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0755, true);
}
$cacheKey = hash('sha256', $url);
$cacheFile = $cacheDir . DIRECTORY_SEPARATOR . $cacheKey . '.body';
$metaFile = $cacheDir . DIRECTORY_SEPARATOR . $cacheKey . '.meta';

if (is_file($cacheFile) && is_file($metaFile) && (time() - filemtime($cacheFile)) < $cacheTtl) {
    $meta = json_decode((string)@file_get_contents($metaFile), true);
    $contentType = $meta['content_type'] ?? 'application/xml; charset=utf-8';
    header('Content-Type: ' . $contentType);
    header('Cache-Control: public, max-age=' . $cacheTtl);
    header('X-Proxy-Cache: HIT');
    readfile($cacheFile);
    exit;
}

if (!function_exists('curl_init')) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Extension cURL manquante sur le serveur.']);
    exit;
}

$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_MAXREDIRS      => 5,
    CURLOPT_CONNECTTIMEOUT => 6,
    CURLOPT_TIMEOUT        => 12,
    CURLOPT_USERAGENT      => 'Mozilla/5.0 (compatible; RSSReader/1.6; +https://github.com/Gathea/rss-reader)',
    CURLOPT_HTTPHEADER     => [
        'Accept: application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
    ],
]);

$body = curl_exec($ch);
$httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
$contentType = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
$curlErrno = curl_errno($ch);
$curlErr = curl_error($ch);

// Sur localhost Windows sans cacert.pem configuré, réessayer sans vérification CA locale
$isLocalhost = in_array($_SERVER['SERVER_NAME'] ?? '', ['localhost', '127.0.0.1', ''], true);
if ($body === false && $isLocalhost && ($curlErrno === 60 || str_contains($curlErr, 'local issuer certificate'))) {
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 0);
    $body = curl_exec($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $contentType = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    $curlErr = curl_error($ch);
}
curl_close($ch);

if ($body === false || $httpCode < 200 || $httpCode >= 400) {
    http_response_code($httpCode >= 400 ? $httpCode : 502);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'error' => 'Impossible de récupérer la source distante.',
        'status' => $httpCode,
        'detail' => $curlErr,
    ]);
    exit;
}

$safeContentType = $contentType !== '' ? $contentType : 'application/xml; charset=utf-8';
@file_put_contents($cacheFile, $body, LOCK_EX);
@file_put_contents($metaFile, json_encode(['content_type' => $safeContentType]), LOCK_EX);

header('Content-Type: ' . $safeContentType);
header('Cache-Control: public, max-age=' . $cacheTtl);
header('X-Proxy-Cache: MISS');
echo $body;
