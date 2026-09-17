-- Seed licencia Crearttech (client_id=1 Villa Club 5): ciclo de cobro día 06.
-- Agosto 2026 vence el 06/09/2026 → ya vencido (hoy ≥ 16/09/2026).
-- Idempotente: reemplaza pagos demo de client_id=1.
-- Ejecutar en BD de licencias:
--   mysql -uroot -p crearttech_clientes < database/migrations/027_seed_license_payment_agosto_vencido.sql

USE `crearttech_clientes`;

INSERT INTO `clients` (
    `client_id`, `client_name`, `client_phone`, `client_email`, `client_ruc`,
    `doc_type`, `client_logo`, `is_active`
) VALUES (
    1, 'Villa Club 5', '931694377', 'contacto@villa-club5.com', '20611413841',
    'RUC', NULL, 1
)
ON DUPLICATE KEY UPDATE
    `client_name` = VALUES(`client_name`),
    `client_email` = VALUES(`client_email`),
    `is_active` = 1;

-- Quitar seeds previos (p. ej. ANUAL CURDATE()+1 año) para que no tapen este período.
DELETE FROM `payment` WHERE `client_id` = 1;

INSERT INTO `payment` (
    `client_id`,
    `date_start`,
    `date_expire`,
    `payment_date`,
    `payment_frequency`,
    `amount`,
    `currency`,
    `status`,
    `notes`
) VALUES (
    1,
    '2026-08-06',   -- inicio ciclo día 06 (período Agosto 2026)
    '2026-09-06',   -- vencimiento día 06 del mes siguiente
    NULL,
    'MENSUAL',
    NULL,
    'PEN',
    'VENCIDO',
    'Seed ciclo día 06: recibo Agosto 2026 vencido el 06/09/2026'
);
