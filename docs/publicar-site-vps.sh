#!/usr/bin/env bash
# Autoria: Lucas Barros Mota (2026)
# Publica o frontend do CustodyChain na VPS atrás de um Caddy com HTTPS automático (Let's Encrypt) e uma senha de portão
# (autenticação básica). O Caddy serve o frontend compilado e repassa /api/* para a API em 127.0.0.1:3020; a API, o gateway, a
# wallet e o MySQL continuam só em loopback. Roda DA SUA MÁQUINA, por um apelido de SSH ou por uma conexão já aberta (SSH_EXTRA).
#
# Uso:   bash docs/publicar-site-vps.sh DESTINO_SSH DOMINIO [--simular]
#   ex.:  bash docs/publicar-site-vps.sh root@189.24.16.56 demo.exemplo.com.br
#
# Pré-requisitos (fora do script): (1) registro DNS `A` do DOMINIO apontando para o IP da VPS; (2) portas 80 e 443 liberadas no
# firewall da Hostinger (painel hPanel); o script NÃO altera firewall. A senha do portão é gerada na VPS e gravada só em
# /root/acesso-site.txt (modo 0600): nunca aparece na tela nem no histórico. O sistema (API) precisa estar de pé (Fase 2).
set -uo pipefail

ALVO="${1:-}"; DOMINIO="${2:-}"; SIMULAR=0
[[ "${3:-}" == "--simular" ]] && SIMULAR=1
[[ "$ALVO" =~ ^[A-Za-z0-9._@-]+$ ]] || { echo "Uso: bash docs/publicar-site-vps.sh DESTINO_SSH DOMINIO [--simular]" >&2; exit 2; }
[[ "$DOMINIO" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || { echo "Domínio inválido: '$DOMINIO' (use minúsculas, ex.: demo.exemplo.com.br)." >&2; exit 2; }

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
read -r -a EXTRA <<< "${SSH_EXTRA:-}"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15 "${EXTRA[@]}" "$ALVO")
passo() { printf '\n== %s\n' "$*"; }

passo "1/4 Compilar o frontend em modo api"
if ((SIMULAR)); then echo "[simulação] (cd frontend && VITE_DATA_MODE=api npm run build)"; else
  (cd "$RAIZ/frontend" && VITE_DATA_MODE=api npm run build) > /dev/null 2>&1 || { echo "O build do frontend falhou. Rode: cd frontend && VITE_DATA_MODE=api npm run build" >&2; exit 1; }
  [[ -f "$RAIZ/frontend/dist/index.html" ]] || { echo "frontend/dist/index.html não existe." >&2; exit 1; }
  echo "ok ($(du -sh "$RAIZ/frontend/dist" | cut -f1))"
fi

passo "2/4 Enviar o frontend compilado"
if ((SIMULAR)); then echo "[simulação] tar de frontend/dist enviado para /var/www/custodychain na VPS"; else
  "${SSH[@]}" true 2>/dev/null || { echo "Não conectei em '$ALVO'." >&2; exit 1; }
  tar czf - -C "$RAIZ/frontend/dist" . | "${SSH[@]}" 'mkdir -p /var/www/custodychain.novo && tar xzf - -C /var/www/custodychain.novo && rm -rf /var/www/custodychain.antigo && { [ -d /var/www/custodychain ] && mv /var/www/custodychain /var/www/custodychain.antigo || true; } && mv /var/www/custodychain.novo /var/www/custodychain' || { echo "Falha ao enviar o frontend." >&2; exit 1; }
  echo "ok"
fi

ROTEIRO_REMOTO=$(cat <<'REMOTO'
set -uo pipefail
DOMINIO="$1"
export DEBIAN_FRONTEND=noninteractive
if ! command -v caddy >/dev/null 2>&1; then
  apt-get update -qq && apt-get install -y -qq caddy >/tmp/caddy-apt.log 2>&1 || { echo "FALHOU: instalação do caddy (veja /tmp/caddy-apt.log)"; exit 1; }
fi
# Senha do portão: gerada aqui, só no arquivo 0600. O hash entra no Caddyfile.
if [ ! -f /root/acesso-site.txt ]; then
  umask 077
  SENHA="$(head -c 18 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=')"
  printf 'usuario: acesso\nsenha: %s\ndominio: https://%s\n' "$SENHA" "$DOMINIO" > /root/acesso-site.txt
  chmod 600 /root/acesso-site.txt
  HASH="$(caddy hash-password --plaintext "$SENHA")"
  unset SENHA
  printf '%s' "$HASH" > /root/.hash-portao && chmod 600 /root/.hash-portao
fi
HASH="$(cat /root/.hash-portao 2>/dev/null)" || { echo "FALHOU: hash do portão ausente (apague /root/acesso-site.txt para regerar)"; exit 1; }
cat > /etc/caddy/Caddyfile <<EOF
$DOMINIO {
	encode gzip
	basicauth /* {
		acesso $HASH
	}
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options nosniff
		Referrer-Policy no-referrer
	}
	handle /api/* {
		reverse_proxy 127.0.0.1:3020
	}
	handle {
		root * /var/www/custodychain
		header /assets/* Cache-Control "public, max-age=31536000, immutable"
		header /index.html Cache-Control "no-cache"
		try_files {path} /index.html
		file_server
	}
}
EOF
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/tmp/caddy-validate.log 2>&1 || { echo "FALHOU: Caddyfile inválido:"; tail -5 /tmp/caddy-validate.log; exit 1; }
systemctl enable --now caddy >/dev/null 2>&1; systemctl reload caddy || systemctl restart caddy
sleep 2
echo "caddy: $(systemctl is-active caddy)"
echo "portas 80/443 ouvindo: $(ss -ltn | awk 'NR>1{print $4}' | grep -cE ':(80|443)$')"
if [ -f /root/custodychain-tcc/backend/.env ] && ! grep -q '^API_COOKIE_SECURE=true' /root/custodychain-tcc/backend/.env; then
  echo "AVISO: API_COOKIE_SECURE=true não está ligado na API da VPS. Acrescente essa linha ao backend/.env da VPS e reinicie (./custody.sh stop && ./custody.sh up)."
fi
echo "OK"
REMOTO
)

passo "3/4 Instalar o Caddy e configurar (HTTPS automático + senha do portão)"
if ((SIMULAR)); then echo "[simulação] apt install caddy; gera /root/acesso-site.txt (0600); escreve /etc/caddy/Caddyfile para $DOMINIO; valida e recarrega"; else
  printf '%s\n' "$ROTEIRO_REMOTO" | "${SSH[@]}" "bash -s -- $DOMINIO" || { echo "Falha na configuração do Caddy." >&2; exit 1; }
fi

passo "4/4 Próximos passos (manuais)"
cat <<TXT
1. DNS: registro A de $DOMINIO apontando para o IP da VPS (painel da Hostinger), se ainda não estiver.
2. Firewall: liberar as portas 80 e 443 no painel da Hostinger.
3. Aguarde alguns minutos e abra https://$DOMINIO (o certificado sai sozinho quando o DNS já aponta e a porta 80 está aberta).
4. A senha do portão está só na VPS, em /root/acesso-site.txt (leia com: ssh ... cat /root/acesso-site.txt). Entregue ao pessoal por um canal seguro.
5. Limitação: atrás do proxy todo acesso aparece à API como 127.0.0.1; o limite de logins por minuto é compartilhado e a trilha registra esse IP.
TXT
