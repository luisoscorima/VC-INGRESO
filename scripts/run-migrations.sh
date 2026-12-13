#!/usr/bin/env bash
# Aplica migraciones pendientes de database/migrations/ (orden lexicográfico).
#
# Registro: tabla schema_migrations (nombre de archivo → applied_at).
#
# Uso:
#   ./scripts/run-migrations.sh              # aplica solo pendientes
#   ./scripts/run-migrations.sh --baseline   # marca TODOS los .sql actuales como aplicados (sin ejecutar)
#   ./scripts/run-migrations.sh --status     # lista pendientes / aplicadas
#
# Producción RDS (docker-compose.prod-rds.yml):
#   Lee ~/vc-ingreso/.env → DB_HOST, DB_PORT, DB_NAME, DB_RDS_USER, DB_RDS_PASS
#   SSL igual que el acceso manual del servidor:
#     --ssl-mode=VERIFY_IDENTITY --ssl-ca=/home/ubuntu/global-bundle.pem
#
# Fallback Docker MySQL (solo si no hay DB_RDS_USER):
#   contenedor vc-ingreso-mysql + MYSQL_ROOT_PASSWORD
#
# Si ya corriste 001–026 a mano, una sola vez:
#   ./scripts/run-migrations.sh --baseline
set -Eeuo pipefail

PROJECT_DIR="${VC_PROJECT_DIR:-$HOME/vc-ingreso}"
MYSQL_CONTAINER="${VC_MYSQL_CONTAINER:-vc-ingreso-mysql}"
MIGRATIONS_DIR="${PROJECT_DIR}/database/migrations"
MODE="apply"
DB_MODE="" # rds | docker
SSL_CA_DEFAULT="/home/ubuntu/global-bundle.pem"

for arg in "$@"; do
  case "$arg" in
    --baseline) MODE="baseline" ;;
    --status) MODE="status" ;;
    -h|--help)
      sed -n '2,28p' "$0"
      exit 0
      ;;
    *)
      echo "Opción desconocida: $arg (use --baseline | --status | --help)"
      exit 1
      ;;
  esac
done

cd "$PROJECT_DIR"

# Credenciales desde .env (mismas que usa docker-compose.prod-rds.yml)
if [[ -f "$PROJECT_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source <(grep -E '^(DB_|VC_)' "$PROJECT_DIR/.env" | sed 's/\r$//' || true)
  set +a
fi

DB_NAME="${VC_DB_NAME:-${DB_NAME:-vc_db}}"
DB_HOST="${DB_HOST:-}"
DB_PORT="${DB_PORT:-3306}"
# En prod-rds el compose mapea DB_RDS_USER/PASS → DB_USER/PASS del contenedor.
# En el host hay que usar DB_RDS_* (no DB_USER del .env legacy).
DB_USER="${DB_RDS_USER:-}"
DB_PASS="${DB_RDS_PASS:-}"
DB_SSL_CA="${DB_SSL_CA:-}"

if [[ -z "$DB_SSL_CA" && -f "$SSL_CA_DEFAULT" ]]; then
  DB_SSL_CA="$SSL_CA_DEFAULT"
elif [[ -z "$DB_SSL_CA" && -f "${HOME}/global-bundle.pem" ]]; then
  DB_SSL_CA="${HOME}/global-bundle.pem"
fi

resolve_db_mode() {
  if [[ -n "$DB_HOST" && -n "$DB_USER" && -n "$DB_PASS" ]]; then
    DB_MODE="rds"
    return 0
  fi
  if docker ps --format '{{.Names}}' 2>/dev/null | grep -qx "$MYSQL_CONTAINER"; then
    DB_MODE="docker"
    return 0
  fi
  echo "ERROR: no hay conexión a MySQL para migraciones."
  echo "  RDS (prod): en ${PROJECT_DIR}/.env define DB_HOST, DB_RDS_USER y DB_RDS_PASS"
  echo "  (igual que docker-compose.prod-rds.yml)."
  echo "  Local: arranca el contenedor '${MYSQL_CONTAINER}'."
  exit 1
}

# Cliente host → RDS (mismo contrato que el login manual del servidor)
mysql_rds() {
  local extra_batch=()
  if [[ "${1:-}" == "--batch" ]]; then
    extra_batch=(--batch --skip-column-names)
    shift
  fi
  if ! command -v mysql >/dev/null 2>&1; then
    echo "ERROR: falta el cliente mysql en el host."
    echo "  sudo apt-get install -y mysql-client"
    exit 1
  fi
  if [[ -z "$DB_SSL_CA" || ! -f "$DB_SSL_CA" ]]; then
    echo "ERROR: no está el CA de RDS (${SSL_CA_DEFAULT})."
    exit 1
  fi
  mysql \
    -h "$DB_HOST" \
    -P "$DB_PORT" \
    -u "$DB_USER" \
    -p"$DB_PASS" \
    --ssl-mode=VERIFY_IDENTITY \
    --ssl-ca="$DB_SSL_CA" \
    "${extra_batch[@]}" \
    "$DB_NAME" \
    "$@"
}

mysql_exec() {
  if [[ "$DB_MODE" == "rds" ]]; then
    mysql_rds --batch
  else
    docker exec -i "$MYSQL_CONTAINER" \
      sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" --batch --skip-column-names "'"$DB_NAME"'"'
  fi
}

mysql_exec_file() {
  local file="$1"
  if [[ "$DB_MODE" == "rds" ]]; then
    mysql_rds < "$file"
  else
    docker exec -i "$MYSQL_CONTAINER" \
      sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "'"$DB_NAME"'"' < "$file"
  fi
}

ensure_registry() {
  mysql_exec <<'SQL'
CREATE TABLE IF NOT EXISTS `schema_migrations` (
  `filename` VARCHAR(255) NOT NULL,
  `applied_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`filename`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
COMMENT='Migraciones SQL aplicadas por scripts/run-migrations.sh';
SQL
}

list_migration_files() {
  find "$MIGRATIONS_DIR" -maxdepth 1 -type f -name '[0-9]*.sql' | sort
}

is_applied() {
  local name="$1"
  local found
  found="$(echo "SELECT COUNT(*) FROM schema_migrations WHERE filename = '${name}';" | mysql_exec | tr -d '[:space:]')"
  [[ "$found" == "1" ]]
}

mark_applied() {
  local name="$1"
  echo "INSERT INTO schema_migrations (filename) VALUES ('${name}') ON DUPLICATE KEY UPDATE filename = filename;" | mysql_exec >/dev/null
}

if [[ ! -d "$MIGRATIONS_DIR" ]]; then
  echo "ERROR: no existe $MIGRATIONS_DIR"
  exit 1
fi

resolve_db_mode
if [[ "$DB_MODE" == "rds" ]]; then
  echo "==> BD: RDS ${DB_HOST}:${DB_PORT}/${DB_NAME} (usuario ${DB_USER}, SSL VERIFY_IDENTITY)"
else
  echo "==> BD: contenedor Docker ${MYSQL_CONTAINER}/${DB_NAME}"
fi

ensure_registry

mapfile -t FILES < <(list_migration_files)
if [[ ${#FILES[@]} -eq 0 ]]; then
  echo "No hay archivos de migración en $MIGRATIONS_DIR"
  exit 0
fi

PENDING=()
APPLIED=()
for f in "${FILES[@]}"; do
  base="$(basename "$f")"
  if is_applied "$base"; then
    APPLIED+=("$base")
  else
    PENDING+=("$f")
  fi
done

echo "==> Migraciones: ${#APPLIED[@]} aplicadas, ${#PENDING[@]} pendientes"

if [[ "$MODE" == "status" ]]; then
  if [[ ${#PENDING[@]} -gt 0 ]]; then
    echo "Pendientes:"
    for f in "${PENDING[@]}"; do
      echo "  - $(basename "$f")"
    done
  else
    echo "Nada pendiente."
  fi
  exit 0
fi

if [[ "$MODE" == "baseline" ]]; then
  echo "==> Baseline: marcando todos los .sql actuales como aplicados (sin ejecutar SQL)"
  for f in "${FILES[@]}"; do
    base="$(basename "$f")"
    mark_applied "$base"
    echo "    ✓ $base"
  done
  echo "Baseline listo. Próximas migraciones nuevas se aplicarán solas en el deploy."
  exit 0
fi

if [[ ${#PENDING[@]} -eq 0 ]]; then
  echo "    Nada que aplicar."
  exit 0
fi

for f in "${PENDING[@]}"; do
  base="$(basename "$f")"
  echo "    → Aplicando $base ..."
  if ! mysql_exec_file "$f"; then
    echo "ERROR: falló la migración $base"
    echo "    Corrige el SQL o el estado de la BD antes de reintentar el deploy."
    exit 1
  fi
  mark_applied "$base"
  echo "    ✓ $base"
done

echo "==> Migraciones aplicadas correctamente."
