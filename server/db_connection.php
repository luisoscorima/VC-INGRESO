<?php
/**
 * Conexión PDO principal.
 * Compatible con MySQL local y AWS RDS mediante TLS.
 */

function getDbConnection(): PDO {
    static $pdo = null;

    if ($pdo === null) {
        $host = getenv('DB_HOST') ?: 'localhost';
        $port = getenv('DB_PORT') ?: '3306';
        $dbname = getenv('DB_NAME') ?: 'vc_db';
        $user = getenv('DB_USER') ?: 'root';
        $pass = getenv('DB_PASS') !== false ? getenv('DB_PASS') : '';
        $charset = getenv('DB_CHARSET') ?: 'utf8mb4';
        $sslCa = getenv('DB_SSL_CA') ?: '';

        $dsn = "mysql:host=$host;port=$port;dbname=$dbname;charset=$charset";

        $options = [
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '-05:00'",
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_OBJ,
            PDO::ATTR_EMULATE_PREPARES => false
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

        $pdo = new PDO($dsn, $user, $pass, $options);
    }

    return $pdo;
}
