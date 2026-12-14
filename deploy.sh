#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Deploy de Odonto en una VPS que ya tiene su propio nginx adelante
# (por ejemplo un nginx-proxy + Cloudflare). No levanta el nginx de Odonto:
# publica la web en 172.17.0.1:<WEB_PORT> para que tu proxy la alcance.
#
# Primera vez:
#   bash deploy.sh --domain odonto.tudominio.com.ar --seed
#
# Para actualizar (baja los cambios, respalda, migra y reinicia):
#   bash deploy.sh
#
# Opciones:
#   --domain X    fija APP_DOMAIN en .env.prod (sin https://)
#   --port N      puerto del host para la web (por defecto 9020)
#   --seed        carga los datos de ejemplo y el usuario admin (solo la 1ra vez)
#   --no-pull     no baja cambios del repo
#   --no-backup   no respalda antes de actualizar
# ---------------------------------------------------------------------------

# Todo va dentro de main(): bash lee la funcion entera antes de ejecutarla,
# asi el `git pull` puede cambiar este archivo sin romper la corrida.
main() {
  set -euo pipefail
  cd "$(dirname "$(readlink -f "$0")")"

  local domain="" port="" seed=0 pull=1 backup=1
  while [ $# -gt 0 ]; do
    case "$1" in
      --domain) domain="${2:?falta el dominio}"; shift 2 ;;
      --port) port="${2:?falta el puerto}"; shift 2 ;;
      --seed) seed=1; shift ;;
      --no-pull) pull=0; shift ;;
      --no-backup) backup=0; shift ;;
      -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
      *) echo "Opcion desconocida: $1"; exit 1 ;;
    esac
  done

  local ENV_FILE=.env.prod OVERRIDE=docker-compose.vps.yml
  dc() { docker compose -f docker-compose.prod.yml -f "$OVERRIDE" --env-file "$ENV_FILE" "$@"; }
  paso() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
  setenv() { # setenv CLAVE valor  (reemplaza o agrega)
    if grep -q "^$1=" "$ENV_FILE"; then sed -i "s#^$1=.*#$1=$2#" "$ENV_FILE"
    else printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"; fi
  }
  getenv() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2-; }

  command -v docker >/dev/null || { echo "Falta Docker."; exit 1; }

  # --- 1. Codigo ------------------------------------------------------------
  if [ "$pull" = 1 ]; then
    paso "Bajando cambios del repositorio"
    git pull --ff-only
  fi
  echo "Version: $(git log --oneline -1)"

  # --- 2. Configuracion -----------------------------------------------------
  if [ ! -f "$ENV_FILE" ]; then
    paso "Creando $ENV_FILE con claves nuevas"
    cp .env.prod.example "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    # Hexadecimal a proposito: la clave de la base va dentro de una URL.
    for k in AUTH_SECRET SERVICE_JWT_SECRET POSTGRES_PASSWORD ENCRYPTION_KEY; do
      setenv "$k" "$(openssl rand -hex 32)"
    done
    setenv SEED_ADMIN_PASSWORD "$(openssl rand -hex 6)"
  fi

  # Claves vacias de una instalacion vieja: se completan, nunca se pisan.
  local k
  for k in AUTH_SECRET SERVICE_JWT_SECRET POSTGRES_PASSWORD ENCRYPTION_KEY; do
    [ -n "$(getenv "$k")" ] || setenv "$k" "$(openssl rand -hex 32)"
  done

  [ -n "$domain" ] && setenv APP_DOMAIN "$domain"
  [ -n "$port" ] && setenv WEB_PORT "$port"
  [ -n "$(getenv WEB_PORT)" ] || setenv WEB_PORT 9020

  domain="$(getenv APP_DOMAIN)"
  port="$(getenv WEB_PORT)"
  if [ -z "$domain" ] || [ "$domain" = "turno.tuconsultorio.com.ar" ]; then
    echo "Falta el dominio. Corre: bash deploy.sh --domain odonto.tudominio.com.ar"
    exit 1
  fi

  # Publica la web solo en la red de Docker: tu proxy la ve, internet no.
  cat > "$OVERRIDE" <<EOF
# Generado por deploy.sh: no editar a mano.
services:
  web:
    ports:
      - "172.17.0.1:${port}:3000"
EOF

  echo "Dominio: https://$domain  ->  web en 172.17.0.1:$port"

  # --- 3. Respaldo antes de tocar la base -----------------------------------
  if [ "$backup" = 1 ] && [ -n "$(dc ps -q postgres 2>/dev/null)" ]; then
    paso "Respaldando base y archivos"
    dc --profile backup run --rm backup
    # Se guardan 14 dias de respaldos.
    find backups -maxdepth 1 \( -name 'odonto-*.dump' -o -name 'storage-*.tar' \) -mtime +14 -delete || true
  fi

  # --- 4. Construir y levantar ---------------------------------------------
  paso "Construyendo imagenes (puede tardar unos minutos)"
  dc build api web

  paso "Aplicando migraciones y levantando servicios"
  # Solo `web`: trae postgres, redis, migrate y api por depends_on.
  # El nginx de Odonto NO se levanta (usas tu propio proxy).
  dc up -d web

  if [ "$seed" = 1 ]; then
    paso "Cargando datos iniciales"
    dc --profile seed run --rm seed
    echo
    echo "Usuario admin:    $(getenv SEED_ADMIN_EMAIL)"
    echo "Contrasena admin: $(getenv SEED_ADMIN_PASSWORD)"
    echo "Cambiala apenas entres."
  fi

  # --- 5. Verificar --------------------------------------------------------
  paso "Esperando que responda la web"
  local i code=000
  for i in $(seq 1 60); do
    code="$(curl -s -o /dev/null -w '%{http_code}' "http://172.17.0.1:$port/login" || true)"
    case "$code" in 200|30[0-9]) break ;; esac
    sleep 3
  done
  if case "$code" in 200|30[0-9]) true ;; *) false ;; esac; then
    echo "OK ($code). Odonto esta en https://$domain"
  else
    echo "La web no respondio (ultimo codigo: $code). Logs:"
    dc logs --tail 40 api web
    exit 1
  fi

  docker image prune -f >/dev/null || true
  dc ps
}

main "$@"
