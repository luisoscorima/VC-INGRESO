<?php
/**
 * Conexión PDO independiente para clientes y licencias Crearttech.
 * En producción utiliza DB_LICENSE_USER y DB_LICENSE_PASS.
 */

// Basic CORS handling
$allowedOrigin = getenv('CORS_ALLOW_ORIGIN') ?: '*';
$allowedMethods = 'GET, POST, PUT, DELETE, OPTIONS';
$allowedHeaders = 'Content-Type, Authorization, X-Requested-With';

header('Access-Control-Allow-Origin: ' . $allowedOrigin);
header('Access-Control-Allow-Methods: ' . $allowedMethods);
header('Access-Control-Allow-Headers: ' . $allowedHeaders);

// Short-circuit OPTIONS preflight requests
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$dbHost = getenv('DB_HOST') ?: 'localhost';
$dbPort = getenv('DB_PORT') ?: '3306';
$dbName = getenv('DB_LICENSE_NAME') ?: 'crearttech_clientes';

// Fallbacks para mantener compatibilidad con entornos locales antiguos.
$dbUser = getenv('DB_LICENSE_USER') ?: (getenv('DB_USER') ?: 'root');
$dbPass = getenv('DB_LICENSE_PASS') !== false
    ? getenv('DB_LICENSE_PASS')
    : (getenv('DB_PASS') !== false ? getenv('DB_PASS') : '');

$dbCharset = getenv('DB_CHARSET') ?: 'utf8mb4';
$sslCa = getenv('DB_SSL_CA') ?: '';

$dsn = sprintf(
    'mysql:host=%s;port=%s;dbname=%s;charset=%s',
    $dbHost,
    $dbPort,
    $dbName,
    $dbCharset
);

$options = [
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '-05:00'",
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_OBJ,
];

if ($sslCa !== '') {
    if (!defined('PDO::MYSQL_ATTR_SSL_CA')) {
        throw new RuntimeException('El driver PDO MySQL no soporta configuración SSL.');
    }

    $options[PDO::MYSQL_ATTR_SSL_CA] = $sslCa;

    if (defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')) {
        $options[constant('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')] = true;
    }
}

try {
    return new PDO($dsn, $dbUser, $dbPass, $options);
} catch (Throwable $e) {
    error_log('License database connection failed: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'Database connection failed']);
    exit;
}
