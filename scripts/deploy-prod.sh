#!/usr/bin/env bash
# Despliegue en producción: backup BD → S3 → pull GHCR → reinicio API, WebSocket y frontend.
#
# Uso (en el servidor, desde ~/vc-ingreso):
#   chmod +x scripts/deploy-prod.sh   # solo si Permission denied
#   ./scripts/deploy-prod.sh
#   VC_IMAGE_TAG=main-7dec253 ./scripts/deploy-prod.sh   # pin por commit
#   VC_SKIP_BACKUP=1 ./scripts/deploy-prod.sh            # prueba rápida (sin backup)
#   VC_SKIP_S3_BACKUP=1 ./scripts/deploy-prod.sh         # backup local sin subir a S3
#   VC_WAIT_IMAGES=0 ./scripts/deploy-prod.sh            # no esperar a Actions (pull al instante)
#   VC_WAIT_TIMEOUT=600  VC_WAIT_INTERVAL=20             # espera GHCR (segundos)
#
# Alternativa sin chmod:  bash scripts/deploy-prod.sh
#
# Por defecto, tras el git pull espera a que Actions publique
# ghcr.io/...:main-<sha7> (API, WebSocket y frontend) y despliega ese tag (no el :main viejo).
#
# Producción actual (RDS):
#   - Compose: docker-compose.prod-rds.yml (auto si .env tiene DB_RDS_USER)
#   - Override: VC_COMPOSE_FILE=docker-compose.prod-rds.yml
#   - Backup/migraciones: mysql/mysqldump al host DB_HOST con
#     DB_RDS_USER / DB_RDS_PASS y SSL VERIFY_IDENTITY + ~/global-bundle.pem
#   - Estado: docker compose -f docker-compose.prod-rds.yml ps
#
# Requiere (una vez): docker login ghcr.io  si los paquetes GHCR son privados.
# Para S3: AWS CLI + credenciales (mismo usuario IAM de docs/aws-s3-setup.md).
# El media ya está en S3; este script solo respalda la BD (no hay volumen uploads).
set -Eeuo pipefail

PROJECT_DIR="${VC_PROJECT_DIR:-$HOME/vc-ingreso}"
BACKUP_DIR="${VC_BACKUP_DIR:-$HOME/backups/vc-ingreso}"
IMAGE_TAG="${VC_IMAGE_TAG:-main}"
KEEP_BACKUPS="${VC_KEEP_BACKUPS:-3}"
S3_BUCKET="${S3_BUCKET:-crearttech-storage}"
S3_KEY_PREFIX="${S3_KEY_PREFIX:-vc-ingreso}"
API_IMAGE_REPO="${VC_API_IMAGE_REPO:-ghcr.io/luisoscorima/vc-ingreso-api}"
REALTIME_IMAGE_REPO="${VC_REALTIME_IMAGE_REPO:-ghcr.io/luisoscorima/vc-ingreso-realtime-ws}"
FRONTEND_IMAGE_REPO="${VC_FRONTEND_IMAGE_REPO:-ghcr.io/luisoscorima/vc-ingreso-frontend}"
WAIT_IMAGES="${VC_WAIT_IMAGES:-1}"
WAIT_TIMEOUT="${VC_WAIT_TIMEOUT:-600}"
WAIT_INTERVAL="${VC_WAIT_INTERVAL:-20}"
SSL_CA_DEFAULT="/home/ubuntu/global-bundle.pem"
TS="$(date +%F_%H-%M-%S)"

# Detectar stack RDS: mismas vars que exige docker-compose.prod-rds.yml
use_rds() {
  [[ -n "${DB_HOST:-}" && -n "${DB_RDS_USER:-}" && -n "${DB_RDS_PASS:-}" ]]
}

# Elige compose tras cargar .env (y de nuevo tras git pull: el script en disco puede haber cambiado).
resolve_compose_file() {
  local chosen="${VC_COMPOSE_FILE:-}"
  if [[ -z "$chosen" ]]; then
    if use_rds; then
      if [[ ! -f "$PROJECT_DIR/docker-compose.prod-rds.yml" ]]; then
        echo "ERROR: .env tiene DB_RDS_* pero falta docker-compose.prod-rds.yml"
        exit 1
      fi
      chosen="docker-compose.prod-rds.yml"
    else
      chosen="docker-compose.prod.yml"
    fi
  fi

  # Con credenciales RDS nunca usar el compose que levanta MySQL local
  # (docker-compose.prod.yml fuerza DB_HOST=mysql y depends_on mysql).
  if use_rds && [[ "$chosen" == *"prod.yml" && "$chosen" != *"prod-rds.yml" ]]; then
    echo "ERROR: stack RDS detectado pero COMPOSE_FILE=$chosen (trae MySQL local)."
    echo "  Usa: VC_COMPOSE_FILE=docker-compose.prod-rds.yml"
    exit 1
  fi
  if use_rds && [[ "$chosen" != *"prod-rds.yml" ]]; then
    echo "ERROR: stack RDS detectado; se esperaba docker-compose.prod-rds.yml, no $chosen"
    exit 1
  fi
  COMPOSE_FILE="$chosen"
  echo "==> Compose: ${COMPOSE_FILE}$(use_rds && echo ' (RDS)')"
}

ghcr_image_ready() {
  local ref="$1"
  if docker manifest inspect "$ref" >/dev/null 2>&1; then
    return 0
  fi
  if docker buildx imagetools inspect "$ref" >/dev/null 2>&1; then
    return 0
  fi
  return 1
}

wait_for_ghcr_tag() {
  local tag="$1"
  local api_ref="${API_IMAGE_REPO}:${tag}"
  local ws_ref="${REALTIME_IMAGE_REPO}:${tag}"
  local fe_ref="${FRONTEND_IMAGE_REPO}:${tag}"
  local started elapsed

  echo "==> 5a. Esperando imágenes GHCR (:${tag}) — Actions suele tardar ~2–5 min"
  echo "    API:      ${api_ref}"
  echo "    WebSocket: ${ws_ref}"
  echo "    Frontend: ${fe_ref}"

  started="$(date +%s)"
  while true; do
    if ghcr_image_ready "$api_ref" && ghcr_image_ready "$ws_ref" && ghcr_image_ready "$fe_ref"; then
      elapsed=$(( $(date +%s) - started ))
      echo "    Listas (${elapsed}s). Desplegando tag ${tag}"
      return 0
    fi
    elapsed=$(( $(date +%s) - started ))
    if (( elapsed >= WAIT_TIMEOUT )); then
      echo "ERROR: timeout (${WAIT_TIMEOUT}s) esperando :${tag}."
      echo "Revisa Actions: https://github.com/luisoscorima/VC-INGRESO/actions"
      echo "O reintenta luego / usa VC_WAIT_IMAGES=0 si quieres forzar el tag actual."
      return 1
    fi
    echo "    Aún no publicadas… reintento en ${WAIT_INTERVAL}s (${elapsed}s / ${WAIT_TIMEOUT}s)"
    sleep "$WAIT_INTERVAL"
  done
}

trap 'echo "Falló en línea $LINENO"' ERR

mkdir -p "$BACKUP_DIR"
cd "$PROJECT_DIR"

# Cargar .env (AWS/S3 + DB_* como en docker-compose.prod-rds.yml)
if [[ -f "$PROJECT_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source <(grep -E '^(AWS_|S3_|STORAGE_|DB_|VC_)' "$PROJECT_DIR/.env" | sed 's/\r$//' || true)
  set +a
  S3_BUCKET="${S3_BUCKET:-crearttech-storage}"
  S3_KEY_PREFIX="${S3_KEY_PREFIX:-vc-ingreso}"
fi

DB_NAME="${DB_NAME:-vc_db}"
DB_HOST="${DB_HOST:-}"
DB_PORT="${DB_PORT:-3306}"
# Credenciales RDS del compose (NO usar DB_USER/DB_PASS legacy del .env)
DB_RDS_USER="${DB_RDS_USER:-}"
DB_RDS_PASS="${DB_RDS_PASS:-}"
DB_SSL_CA="${DB_SSL_CA:-}"
if [[ -z "$DB_SSL_CA" && -f "$SSL_CA_DEFAULT" ]]; then
  DB_SSL_CA="$SSL_CA_DEFAULT"
elif [[ -z "$DB_SSL_CA" && -f "${HOME}/global-bundle.pem" ]]; then
  DB_SSL_CA="${HOME}/global-bundle.pem"
fi

resolve_compose_file

DB_BACKUP_SQL="$BACKUP_DIR/backup_vc_db_$TS.sql"
DB_BACKUP_GZ="$DB_BACKUP_SQL.gz"

if [[ "${VC_SKIP_BACKUP:-0}" != "1" ]]; then
  echo "==> 1. Backup de BD → $BACKUP_DIR"
  if use_rds; then
    if ! command -v mysqldump >/dev/null 2>&1; then
      echo "ERROR: 'mysqldump' no está instalado (necesario para backup RDS)."
      echo "  sudo apt-get install -y mysql-client"
      exit 1
    fi
    if [[ -z "$DB_SSL_CA" || ! -f "$DB_SSL_CA" ]]; then
      echo "ERROR: falta CA RDS (${SSL_CA_DEFAULT})."
      exit 1
    fi
    echo "    Origen: RDS ${DB_HOST}:${DB_PORT}/${DB_NAME} (SSL VERIFY_IDENTITY)"
    mysqldump \
      -h "$DB_HOST" \
      -P "$DB_PORT" \
      -u "$DB_RDS_USER" \
      -p"$DB_RDS_PASS" \
      --ssl-mode=VERIFY_IDENTITY \
      --ssl-ca="$DB_SSL_CA" \
      --single-transaction --quick \
      "$DB_NAME" \
      > "$DB_BACKUP_SQL"
  elif docker ps --format '{{.Names}}' 2>/dev/null | grep -qx vc-ingreso-mysql; then
    echo "    Origen: contenedor vc-ingreso-mysql"
    docker exec vc-ingreso-mysql \
      sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" vc_db --single-transaction --quick' \
      > "$DB_BACKUP_SQL"
  else
    echo "ERROR: no se pudo hacer backup."
    echo "  RDS: DB_HOST + DB_RDS_USER + DB_RDS_PASS en .env"
    echo "  o contenedor vc-ingreso-mysql en ejecución."
    exit 1
  fi
  gzip -kf "$DB_BACKUP_SQL"

  if [[ "${VC_SKIP_S3_BACKUP:-0}" != "1" ]]; then
    if command -v aws >/dev/null 2>&1; then
      echo "==> 2. Subir backup BD a S3 (s3://${S3_BUCKET}/${S3_KEY_PREFIX}/backups/db/)"
      aws s3 cp "$DB_BACKUP_GZ" "s3://${S3_BUCKET}/${S3_KEY_PREFIX}/backups/db/"
    else
      echo "    AVISO: aws CLI no encontrado; backup solo en disco local."
    fi
  else
    echo "==> 2. Subida S3 omitida (VC_SKIP_S3_BACKUP=1)"
  fi
else
  echo "==> 1–2. Backup omitido (VC_SKIP_BACKUP=1)"
fi

echo "==> 3. Actualizar repo"
git fetch origin
git checkout main
# Descartar edits locales en scripts/ (el servidor a veces tiene chmod/edits que bloquean el pull)
if ! git diff --quiet -- scripts/ 2>/dev/null \
  || ! git diff --quiet --cached -- scripts/ 2>/dev/null; then
  echo "    Restaurando scripts/ (cambios locales descartados para permitir el pull)"
  git restore -- scripts/ 2>/dev/null || git checkout -- scripts/
fi
# Untracked en scripts/ no bloquean pull; tracked con mods sí.
git pull --ff-only origin main

# Re-evaluar compose tras el pull (si el script viejo eligió prod.yml al inicio,
# no arrastrar MySQL local en el up de API, WebSocket y frontend).
resolve_compose_file
docker compose -f "$COMPOSE_FILE" config --quiet

echo "==> 4. Migraciones SQL"
if [[ -x "$PROJECT_DIR/scripts/run-migrations.sh" ]]; then
  "$PROJECT_DIR/scripts/run-migrations.sh"
elif [[ -f "$PROJECT_DIR/scripts/run-migrations.sh" ]]; then
  bash "$PROJECT_DIR/scripts/run-migrations.sh"
else
  echo "    AVISO: no existe scripts/run-migrations.sh; saltando migraciones."
fi

# Si pedimos :main, fijamos al commit del repo (mismo main-<sha7> que publica Actions).
# Así no desplegamos por accidente la imagen :main anterior mientras CI sigue corriendo.
if [[ "$IMAGE_TAG" == "main" ]]; then
  COMMIT_SHA7="$(git rev-parse --short=7 HEAD)"
  IMAGE_TAG="main-${COMMIT_SHA7}"
  echo "==> 5. Tag de imagen: ${IMAGE_TAG} (HEAD $(git rev-parse --short HEAD))"
else
  echo "==> 5. Tag de imagen: ${IMAGE_TAG}"
fi

if [[ "$WAIT_IMAGES" == "1" ]]; then
  wait_for_ghcr_tag "$IMAGE_TAG"
else
  echo "    Espera GHCR omitida (VC_WAIT_IMAGES=0)"
fi

export VC_IMAGE_TAG="${IMAGE_TAG}"
echo "==> 5b. Descargar imágenes GHCR (tag: ${IMAGE_TAG})"
docker compose -f "$COMPOSE_FILE" pull api realtime-ws frontend

echo "==> 6. Reiniciar API, WebSocket y frontend"
docker compose -f "$COMPOSE_FILE" up -d api realtime-ws frontend --remove-orphans

# Si quedó el MySQL Docker de un deploy anterior con prod.yml, apagarlo (RDS no lo usa).
if use_rds && docker ps --format '{{.Names}}' 2>/dev/null | grep -qx vc-ingreso-mysql; then
  echo "==> 6b. Apagando vc-ingreso-mysql (no aplica con RDS)"
  docker stop vc-ingreso-mysql >/dev/null
  # No borramos el volumen mysql_data por si hace falta recuperar algo.
fi

echo "==> 7. Estado"
docker compose -f "$COMPOSE_FILE" ps
if use_rds && docker ps --format '{{.Names}}' 2>/dev/null | grep -qx vc-ingreso-mysql; then
  echo "ERROR: vc-ingreso-mysql sigue arriba; revisa el compose usado."
  exit 1
fi

if [[ "${VC_SKIP_BACKUP:-0}" != "1" ]]; then
  echo "==> 8. Limpieza (mantener últimos ${KEEP_BACKUPS} backups)"
  ls -1t "$BACKUP_DIR"/backup_vc_db_*.sql 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
  ls -1t "$BACKUP_DIR"/backup_vc_db_*.sql.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
fi

echo ""
echo "Deploy listo (imágenes: ${IMAGE_TAG})."
if [[ "${VC_SKIP_BACKUP:-0}" != "1" ]]; then
  echo "Backup BD:      $DB_BACKUP_SQL (+ .gz)"
  if [[ "${VC_SKIP_S3_BACKUP:-0}" != "1" ]] && command -v aws >/dev/null 2>&1; then
    echo "S3 BD:          s3://${S3_BUCKET}/${S3_KEY_PREFIX}/backups/db/$(basename "$DB_BACKUP_GZ")"
  fi
fi
echo "Los usuarios con pestaña abierta verán aviso de actualización al detectar version.json nuevo."
