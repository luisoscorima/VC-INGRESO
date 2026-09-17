-- Bootstrap + seed licencia Crearttech (client_id=1 Villa Club 5).
-- Ciclo día 06: Agosto 2026 → date_start 2026-08-06, date_expire 2026-09-06 (VENCIDO).
-- Idempotente: crea BD/tablas si no existen; reemplaza pagos de client_id=1.
-- Nota: run-migrations.sh abre sesión en vc_db; este script cambia a crearttech_clientes.
-- El registro schema_migrations sigue en vc_db (lo marca el script tras éxito).

CREATE DATABASE IF NOT EXISTS `crearttech_clientes`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE `crearttech_clientes`;

CREATE TABLE IF NOT EXISTS `clients` (
    `client_id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `client_name` VARCHAR(200) NOT NULL COMMENT 'Nombre o razón social',
    `client_phone` VARCHAR(20) DEFAULT NULL,
    `client_email` VARCHAR(100) DEFAULT NULL,
    `client_ruc` VARCHAR(20) DEFAULT NULL COMMENT 'DNI o RUC según doc_type',
    `doc_type` ENUM('DNI', 'RUC') DEFAULT 'RUC',
    `client_logo` VARCHAR(255) DEFAULT NULL COMMENT 'URL o path del logo',
    `address` VARCHAR(255) DEFAULT NULL,
    `contact_name` VARCHAR(100) DEFAULT NULL COMMENT 'Persona de contacto',
    `notes` TEXT DEFAULT NULL,
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`client_id`),
    KEY `idx_client_ruc` (`client_ruc`),
    KEY `idx_is_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Clientes Crearttech (condominios/empresas que usan el sistema)';

CREATE TABLE IF NOT EXISTS `payment` (
    `payment_id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `client_id` INT UNSIGNED NOT NULL,
    `date_start` DATE NOT NULL COMMENT 'Inicio del período de servicio',
    `date_expire` DATE NOT NULL COMMENT 'Fin del período de servicio',
    `payment_date` DATE DEFAULT NULL COMMENT 'Fecha en que se realizó el pago',
    `payment_frequency` ENUM('MENSUAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL') DEFAULT 'ANUAL',
    `amount` DECIMAL(12,2) DEFAULT NULL COMMENT 'Monto pagado (opcional)',
    `currency` VARCHAR(3) DEFAULT 'PEN',
    `status` ENUM('PENDIENTE', 'PAGADO', 'VENCIDO', 'CANCELADO') DEFAULT 'PAGADO',
    `notes` TEXT DEFAULT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`payment_id`),
    KEY `idx_client_id` (`client_id`),
    KEY `idx_date_expire` (`date_expire`),
    KEY `idx_status` (`status`),
    CONSTRAINT `fk_payment_client` FOREIGN KEY (`client_id`) REFERENCES `clients` (`client_id`)
      ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Pagos y períodos de licencia por cliente';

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
    '2026-08-06',
    '2026-09-06',
    NULL,
    'MENSUAL',
    NULL,
    'PEN',
    'VENCIDO',
    'Seed ciclo día 06: recibo Agosto 2026 vencido el 06/09/2026'
);
