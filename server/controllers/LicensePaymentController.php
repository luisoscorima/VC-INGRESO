<?php

namespace Controllers;

require_once __DIR__ . '/../auth_middleware.php';
require_once __DIR__ . '/../helpers/house_permissions.php';

use PDO;
use Utils\Response;

/**
 * Estado de licencia/pago Crearttech (BD crearttech_clientes).
 * Solo ADMINISTRADOR — alerta de vencimiento en el shell Angular.
 */
class LicensePaymentController
{
    private const MONTHS_ES = [
        1 => 'Enero',
        2 => 'Febrero',
        3 => 'Marzo',
        4 => 'Abril',
        5 => 'Mayo',
        6 => 'Junio',
        7 => 'Julio',
        8 => 'Agosto',
        9 => 'Setiembre',
        10 => 'Octubre',
        11 => 'Noviembre',
        12 => 'Diciembre',
    ];

    /**
     * GET /api/v1/license/payment-status
     */
    public function paymentStatus(): void
    {
        $auth = requireAuth();
        if (!isAdminRole($auth)) {
            Response::error('Solo administradores pueden consultar el estado de licencia', 403);

            return;
        }

        $pdo = $this->getLicenseDb();
        if ($pdo === null) {
            Response::success($this->nonePayload(0), 'Licencia no disponible');

            return;
        }

        $clientId = (int) (getenv('LICENSE_CLIENT_ID') ?: 1);
        $warnDays = max(0, (int) (getenv('LICENSE_WARN_DAYS') !== false && getenv('LICENSE_WARN_DAYS') !== ''
            ? getenv('LICENSE_WARN_DAYS')
            : 7));

        try {
            $stmt = $pdo->prepare(
                'SELECT payment_id, client_id, date_start, date_expire, payment_date,
                        payment_frequency, amount, currency, status
                 FROM payment
                 WHERE client_id = ?
                 ORDER BY date_expire DESC, payment_id DESC
                 LIMIT 1'
            );
            $stmt->execute([$clientId]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
        } catch (\Throwable $e) {
            Response::success($this->nonePayload($clientId), 'Licencia no disponible');

            return;
        }

        if (!$row) {
            Response::success($this->nonePayload($clientId), 'Sin registros de pago');

            return;
        }

        $dateExpire = (string) ($row['date_expire'] ?? '');
        $dateStart = (string) ($row['date_start'] ?? '');
        $status = strtoupper(trim((string) ($row['status'] ?? '')));

        $today = new \DateTimeImmutable('today');
        $expire = $this->parseDate($dateExpire);
        if ($expire === null) {
            Response::success($this->nonePayload($clientId), 'Fecha de vencimiento inválida');

            return;
        }

        $daysRemaining = (int) $today->diff($expire)->format('%r%a');

        // Prioridad: VENCIDO / período terminado → overdue;
        // PAGADO vigente → none (salvo ventana de aviso por fecha);
        // resto → upcoming | none según warn_days.
        if ($status === 'VENCIDO' || $expire < $today) {
            $alert = 'overdue';
        } elseif ($daysRemaining <= $warnDays) {
            $alert = 'upcoming';
        } else {
            $alert = 'none';
        }

        $periodSource = $this->parseDate($dateStart) ?? $expire;
        $periodLabel = $this->formatPeriodLabel($periodSource);

        Response::success([
            'client_id' => $clientId,
            'period_label' => $periodLabel,
            'date_expire' => $expire->format('Y-m-d'),
            'status' => $status !== '' ? $status : 'PENDIENTE',
            'alert' => $alert,
            'days_remaining' => $daysRemaining,
        ]);
    }

    /**
     * Conexión suave a crearttech_clientes (mismas env que bdLicense.php).
     * No aborta la API si la BD de licencias no está disponible.
     */
    private function getLicenseDb(): ?PDO
    {
        $dbHost = getenv('DB_HOST') ?: 'localhost';
        $dbPort = getenv('DB_PORT') ?: '3306';
        $dbName = getenv('DB_LICENSE_NAME') ?: 'crearttech_clientes';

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
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ];

        if ($sslCa !== '') {
            if (!defined('PDO::MYSQL_ATTR_SSL_CA')) {
                error_log('PDO MySQL SSL support is unavailable.');
                return null;
            }

            $options[PDO::MYSQL_ATTR_SSL_CA] = $sslCa;

            if (defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')) {
                $options[constant('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')] = true;
            }
        }

        try {
            return new PDO($dsn, $dbUser, $dbPass, $options);
        } catch (\Throwable $e) {
            error_log('License database connection failed: ' . $e->getMessage());
            return null;
        }
    }

    private function parseDate(string $value): ?\DateTimeImmutable
    {
        $value = trim($value);
        if ($value === '') {
            return null;
        }
        $dt = \DateTimeImmutable::createFromFormat('!Y-m-d', substr($value, 0, 10));
        if ($dt === false) {
            return null;
        }

        return $dt;
    }

    private function formatPeriodLabel(\DateTimeImmutable $date): string
    {
        $month = (int) $date->format('n');
        $year = $date->format('Y');
        $name = self::MONTHS_ES[$month] ?? $date->format('F');

        return $name . ' ' . $year;
    }

    /**
     * @return array{client_id:int,period_label:string,date_expire:string|null,status:string,alert:string,days_remaining:int|null}
     */
    private function nonePayload(int $clientId): array
    {
        return [
            'client_id' => $clientId,
            'period_label' => '',
            'date_expire' => null,
            'status' => '',
            'alert' => 'none',
            'days_remaining' => null,
        ];
    }
}
