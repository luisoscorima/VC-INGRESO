-- 028: Normalizar status_validated / status_system (ENUMs + pets.status_system)
-- Labels UI: «Estado de validación» / «Estado del registro»

-- -----------------------------------------------------------------------------
-- 1. Limpieza de valores fuera de catálogo
-- -----------------------------------------------------------------------------

UPDATE `houses`
SET `status_system` = 'ACTIVO'
WHERE `status_system` IS NULL
   OR UPPER(TRIM(`status_system`)) NOT IN ('ACTIVO', 'INACTIVO');

UPDATE `users`
SET `status_validated` = 'PERMITIDO'
WHERE `status_validated` IS NULL
   OR UPPER(TRIM(`status_validated`)) NOT IN ('PERMITIDO', 'OBSERVADO', 'DENEGADO');

UPDATE `users`
SET `status_system` = 'ACTIVO'
WHERE `status_system` IS NULL
   OR UPPER(TRIM(`status_system`)) NOT IN ('ACTIVO', 'INACTIVO');

UPDATE `persons`
SET `status_system` = 'ACTIVO'
WHERE `status_system` IS NULL
   OR UPPER(TRIM(`status_system`)) NOT IN ('ACTIVO', 'INACTIVO');

UPDATE `vehicles`
SET `status_validated` = 'PERMITIDO'
WHERE `status_validated` IS NULL
   OR UPPER(TRIM(`status_validated`)) NOT IN ('PERMITIDO', 'OBSERVADO', 'DENEGADO');

UPDATE `vehicles`
SET `status_system` = 'ACTIVO'
WHERE `status_system` IS NULL
   OR UPPER(TRIM(`status_system`)) NOT IN ('ACTIVO', 'INACTIVO');

UPDATE `temporary_visits`
SET `status_validated` = 'PERMITIDO'
WHERE `status_validated` IS NULL
   OR UPPER(TRIM(`status_validated`)) NOT IN ('PERMITIDO', 'OBSERVADO', 'DENEGADO');

UPDATE `temporary_visits`
SET `status_system` = 'ACTIVO'
WHERE `status_system` IS NULL
   OR UPPER(TRIM(`status_system`)) NOT IN ('ACTIVO', 'INACTIVO');

UPDATE `pets`
SET `status_validated` = 'PERMITIDO'
WHERE `status_validated` IS NULL
   OR UPPER(TRIM(`status_validated`)) NOT IN ('PERMITIDO', 'OBSERVADO', 'DENEGADO');

-- -----------------------------------------------------------------------------
-- 2. ENUMs status_validated
-- -----------------------------------------------------------------------------

ALTER TABLE `users`
    MODIFY COLUMN `status_validated` ENUM('PERMITIDO', 'OBSERVADO', 'DENEGADO') NOT NULL DEFAULT 'PERMITIDO';

ALTER TABLE `vehicles`
    MODIFY COLUMN `status_validated` ENUM('PERMITIDO', 'OBSERVADO', 'DENEGADO') NOT NULL DEFAULT 'PERMITIDO';

ALTER TABLE `temporary_visits`
    MODIFY COLUMN `status_validated` ENUM('PERMITIDO', 'OBSERVADO', 'DENEGADO') NOT NULL DEFAULT 'PERMITIDO';

ALTER TABLE `persons`
    MODIFY COLUMN `status_validated` ENUM('PERMITIDO', 'OBSERVADO', 'DENEGADO') NOT NULL DEFAULT 'PERMITIDO';

ALTER TABLE `pets`
    MODIFY COLUMN `status_validated` ENUM('PERMITIDO', 'OBSERVADO', 'DENEGADO') NOT NULL DEFAULT 'PERMITIDO';

-- -----------------------------------------------------------------------------
-- 3. ENUMs status_system
-- -----------------------------------------------------------------------------

ALTER TABLE `houses`
    MODIFY COLUMN `status_system` ENUM('ACTIVO', 'INACTIVO') NOT NULL DEFAULT 'ACTIVO';

ALTER TABLE `users`
    MODIFY COLUMN `status_system` ENUM('ACTIVO', 'INACTIVO') NOT NULL DEFAULT 'ACTIVO';

ALTER TABLE `persons`
    MODIFY COLUMN `status_system` ENUM('ACTIVO', 'INACTIVO') NOT NULL DEFAULT 'ACTIVO';

ALTER TABLE `vehicles`
    MODIFY COLUMN `status_system` ENUM('ACTIVO', 'INACTIVO') NOT NULL DEFAULT 'ACTIVO';

ALTER TABLE `temporary_visits`
    MODIFY COLUMN `status_system` ENUM('ACTIVO', 'INACTIVO') NOT NULL DEFAULT 'ACTIVO';

-- -----------------------------------------------------------------------------
-- 4. pets.status_system
-- -----------------------------------------------------------------------------

SET @pets_has_status_system := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'pets'
      AND COLUMN_NAME = 'status_system'
);

SET @sql_pets_status_system := IF(
    @pets_has_status_system = 0,
    'ALTER TABLE `pets` ADD COLUMN `status_system` ENUM(''ACTIVO'', ''INACTIVO'') NOT NULL DEFAULT ''ACTIVO'' AFTER `status_reason`',
    'SELECT 1'
);

PREPARE stmt_pets_status_system FROM @sql_pets_status_system;
EXECUTE stmt_pets_status_system;
DEALLOCATE PREPARE stmt_pets_status_system;
