#!/usr/bin/env bash
# Autoria: Lucas Barros Mota (2026)
# Orquestração local do CustodyChain. Nesta fatia: up | stop | status (apenas MySQL cctcc).
#
# Regras de segurança (não negociáveis):
#   - só opera no projeto compose "cctcc"; jamais usa filtros globais do Docker;
#   - nunca derruba a rede Fabric, nem toca em contêineres que não sejam do projeto cctcc;
#   - .env só é criado se não existir; segredos nunca são impressos.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$RAIZ/backend"
ARQUIVO_ENV="$BACKEND/.env"
COMPOSE=(docker compose -p cctcc -f "$BACKEND/compose.yaml" --env-file "$ARQUIVO_ENV")
CONTEINER_MYSQL="cctcc-mysql"

gerar_segredo() { openssl rand -hex 24; }

garantir_env() {
  if [[ -e "$ARQUIVO_ENV" ]]; then
    echo "backend/.env já existe; mantido sem alterações."
    return
  fi
  local modelo="$BACKEND/.env.example"
  local temporario
  temporario="$(mktemp "$BACKEND/.env.XXXXXX")"
  chmod 600 "$temporario"
  while IFS= read -r linha || [[ -n "$linha" ]]; do
    if [[ "$linha" == *"__gerado_por_custody_sh__"* ]]; then
      printf '%s=%s\n' "${linha%%=*}" "$(gerar_segredo)" >>"$temporario"
    else
      printf '%s\n' "$linha" >>"$temporario"
    fi
  done <"$modelo"
  mv "$temporario" "$ARQUIVO_ENV"
  echo "backend/.env criado com segredos aleatórios (permissão 0600)."
}

aguardar_mysql_saudavel() {
  local tentativas=60
  until [[ "$(docker inspect -f '{{.State.Health.Status}}' "$CONTEINER_MYSQL" 2>/dev/null || true)" == "healthy" ]]; do
    ((tentativas--)) || { echo "cctcc-mysql não ficou saudável a tempo." >&2; exit 1; }
    sleep 2
  done
}

cmd_up() {
  garantir_env
  "${COMPOSE[@]}" up -d
  aguardar_mysql_saudavel
  (cd "$BACKEND/api" && npm install --no-audit --no-fund --silent && npm run --silent migrate)
  echo "cctcc-mysql no ar em 127.0.0.1:3308; migrations aplicadas."
}

cmd_stop() { docker compose -p cctcc stop; }

cmd_status() {
  docker compose -p cctcc ps
  if [[ -r "$ARQUIVO_ENV" ]]; then
    (cd "$BACKEND/api" && node --env-file="$ARQUIVO_ENV" -e '
      const { conectar } = require("./src/infra/mysql");
      (async () => {
        const c = await conectar("ddl");
        const [r] = await c.query("SELECT versao, aplicada_em FROM schema_migrations ORDER BY versao");
        console.log("Migrations aplicadas:", r.length ? r.map((l) => l.versao).join(", ") : "nenhuma");
        await c.end();
      })().catch((e) => { console.log("Banco inacessível:", e.code ?? e.message); });')
  fi
}

nao_implementado() { echo "'$1' não implementado nesta fatia." >&2; exit 2; }

uso() { echo "Uso: ./custody.sh {up|stop|status|seed|deploy-cc|simular-adulteracao|backup}" >&2; exit 1; }

case "${1:-}" in
  up) cmd_up ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  seed|deploy-cc|simular-adulteracao|backup) nao_implementado "$1" ;;
  *) uso ;;
esac
