#!/usr/bin/env bash
# Autoria: Lucas Barros Mota (2026)
# Sobe o pacote do CustodyChain na VPS e roda a Fase 1 do Caliper (fabric-up, bench-preparar, npm ci, npm test, preparar e
# smoke), parando no smoke. Roda DA SUA MÁQUINA; tudo na VPS roda em segundo plano, com registro em arquivo.
# Não usa senha: o acesso é por um apelido de SSH do ~/.ssh/config (chave via IdentityFile ou ssh-agent).
# Nunca toca a rede Fabric local. Não roda `seed`, `medir` nem `contencao`, e não altera firewall nem instala pacotes.
#
# Uso:   bash docs/subir-vps.sh APELIDO_SSH [--simular] [--refazer]
#   --simular  só mostra o que faria, sem conectar nem enviar nada
#   --refazer  apaga ~/custodychain-tcc na VPS antes (use só em VPS descartável; sem isso o script recusa se a pasta existe)
set -uo pipefail

ALVO="${1:-}"; shift || true
SIMULAR=0; REFAZER=0
for opcao in "$@"; do
  case "$opcao" in
    --simular) SIMULAR=1 ;;
    --refazer) REFAZER=1 ;;
    *) echo "Opção desconhecida: $opcao" >&2; exit 2 ;;
  esac
done
[[ "$ALVO" =~ ^[A-Za-z0-9._@-]+$ ]] || { echo "Uso: bash docs/subir-vps.sh APELIDO_SSH [--simular] [--refazer]" >&2; exit 2; }

PACOTE="${PACOTE:-$HOME/custodychain-vps-27-11.tar.gz}"
DESTINO_LOCAL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/medicoes/vps-$(date +%Y%m%d-%H%M%S)"
# SSH_EXTRA: opções extras de ssh/scp separadas por espaço (ex.: "-o ControlPath=/caminho/socket" para reaproveitar uma
# conexão já autenticada). Sem ela, vale o acesso por chave do ~/.ssh/config.
read -r -a EXTRA <<< "${SSH_EXTRA:-}"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 "${EXTRA[@]}" "$ALVO")

passo() { printf '\n== %s\n' "$*"; }
rodar() { if ((SIMULAR)); then printf '[simulação] %s\n' "$*"; else "$@"; fi; }

[[ -f "$PACOTE" ]] || { echo "Pacote não encontrado: $PACOTE" >&2; exit 1; }

passo "1/5 Conexão com a VPS (apelido: $ALVO)"
if ((SIMULAR)); then echo "[simulação] ssh $ALVO true"; else
  "${SSH[@]}" true 2>/dev/null || { echo "Não conectei em '$ALVO'. Confira o ~/.ssh/config, rode 'ssh-add' se a chave tem frase-senha e conecte uma vez à mão para aceitar a impressão digital." >&2; exit 1; }
  echo "ok"
fi

passo "2/5 Envio do pacote ($(du -h "$PACOTE" | cut -f1))"
rodar scp -o BatchMode=yes "${EXTRA[@]}" "$PACOTE" "$ALVO:custodychain-vps.tar.gz"

# Roteiro que roda NA VPS. Para na primeira falha e termina com uma linha RESULTADO.
ROTEIRO_REMOTO=$(cat <<'REMOTO'
#!/usr/bin/env bash
set -uo pipefail
cd "$HOME"
REFAZER="${1:-0}"
falhou() { echo "RESULTADO: FALHOU na etapa: $1"; exit 1; }
etapa() { echo; echo "== $(date '+%H:%M:%S') $*"; }

etapa "ambiente"
echo "vCPU: $(nproc)"; free -h | sed -n 2p; df -h / | tail -1
. /etc/os-release 2>/dev/null && echo "SO: ${PRETTY_NAME:-?}"
uname -r; docker --version || falhou "docker ausente"; docker compose version || falhou "docker compose ausente"
node -v || falhou "node ausente"; npm -v
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || falhou "Node abaixo de 22 (o Caliper 0.7.1 pede 22 ou mais; nada foi instalado)"
docker ps >/dev/null 2>&1 || falhou "sem permissão no Docker (o usuário precisa estar no grupo docker)"
echo "outros contêineres em execução: $(docker ps -q | wc -l)"

etapa "extração"
if [ -e custodychain-tcc ]; then
  if [ "$REFAZER" = "1" ]; then rm -rf custodychain-tcc; else falhou "a pasta custodychain-tcc já existe (use --refazer em VPS descartável)"; fi
fi
mkdir custodychain-tcc && tar xzf custodychain-vps.tar.gz -C custodychain-tcc || falhou "extração"
cd custodychain-tcc || falhou "entrar na pasta"
chmod +x custody.sh

etapa "fabric-up (baixa imagens; demora)"
./custody.sh fabric-up || falhou "fabric-up"

etapa "bench-preparar (cria o benchchannel e implanta o chaincode)"
./custody.sh bench-preparar || falhou "bench-preparar"

cd backend/benchmark || falhou "pasta benchmark"
etapa "npm ci"
npm ci || { echo "npm ci falhou; tentando sem scripts de instalação"; npm ci --ignore-scripts || falhou "npm ci"; }
etapa "npm test (offline)"
npm test || falhou "npm test"
etapa "preparar (identidades sintéticas no benchchannel)"
npm run preparar || falhou "preparar"
etapa "smoke (5 escritas e 5 leituras)"
npm run smoke || falhou "smoke"
echo "RESULTADO: OK (parou no smoke; nenhuma medição longa foi executada)"
REMOTO
)

passo "3/5 Execução na VPS (segundo plano; registro em ~/subida-caliper.log)"
if ((SIMULAR)); then
  echo "[simulação] roteiro remoto (resumo):"; printf '%s\n' "$ROTEIRO_REMOTO" | grep -E '^etapa |^\./custody|^npm ' | sed 's/^/    /'
else
  printf '%s\n' "$ROTEIRO_REMOTO" | "${SSH[@]}" 'cat > ~/subir-caliper.sh && chmod +x ~/subir-caliper.sh && rm -f ~/subida-caliper.log' || { echo "Falha ao enviar o roteiro." >&2; exit 1; }
  "${SSH[@]}" "nohup ~/subir-caliper.sh $REFAZER > ~/subida-caliper.log 2>&1 < /dev/null &" || { echo "Falha ao iniciar o roteiro." >&2; exit 1; }
  echo "iniciado"
fi

passo "4/5 Acompanhamento (consulta a cada 30 s; pode interromper com Ctrl+C: a VPS continua)"
RESULTADO=""
if ((SIMULAR)); then echo "[simulação] consultaria a última linha do registro até aparecer RESULTADO"; else
  vistas=0
  while true; do
    sleep 30
    NOVO=$("${SSH[@]}" "tail -n +$((vistas + 1)) ~/subida-caliper.log 2>/dev/null" 2>/dev/null) || { echo "(sem resposta da VPS; tentando de novo)"; continue; }
    if [ -n "$NOVO" ]; then printf '%s\n' "$NOVO"; vistas=$((vistas + $(printf '%s\n' "$NOVO" | wc -l))); fi
    RESULTADO=$(printf '%s\n' "$NOVO" | grep -E '^RESULTADO:' | tail -n 1)
    [ -n "$RESULTADO" ] && break
  done
fi

passo "5/5 Resultados de volta para $DESTINO_LOCAL"
if ((SIMULAR)); then echo "[simulação] scp do registro, de backend/benchmark/resultados e de docs/medicoes"; else
  mkdir -p "$DESTINO_LOCAL"
  scp -q -o BatchMode=yes "${EXTRA[@]}" "$ALVO:subida-caliper.log" "$DESTINO_LOCAL/" || true
  scp -q -r -o BatchMode=yes "${EXTRA[@]}" "$ALVO:custodychain-tcc/docs/medicoes" "$DESTINO_LOCAL/medicoes-da-vps" 2>/dev/null || true
  scp -q -r -o BatchMode=yes "${EXTRA[@]}" "$ALVO:custodychain-tcc/backend/benchmark/resultados" "$DESTINO_LOCAL/resultados" 2>/dev/null || true
  echo "Salvos em $DESTINO_LOCAL"
  echo "$RESULTADO"
fi
