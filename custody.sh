#!/usr/bin/env bash
# Autoria: Lucas Barros Mota (2026)
# Orquestração local do CustodyChain: up | stop | status | seed | deploy-cc | bench-preparar | fabric-up | fabric-reset |
# simular-adulteracao | restaurar-adulteracao | verificar-trilha | carga-leitura | backup.
#
# Regras de segurança (não negociáveis):
#   - só opera no projeto compose "cctcc" e nos três processos Node próprios (wallet, gateway, API),
#     controlados por arquivo de PID em backend/run/ e conferidos pelo diretório de trabalho antes de
#     qualquer sinal; nunca mata processo por nome e jamais usa filtros globais do Docker;
#   - `stop` e `up` nunca derrubam a rede Fabric. Só `fabric-reset` a remove, por NOME EXATO (lista fechada abaixo),
#     depois de listar o que existe e exigir a palavra CONFIRMO digitada em um terminal; `network.sh down` e qualquer
#     filtro global do Docker (ps -q, --filter, prune) estão proibidos aqui;
#   - .env só é criado se não existir e só ganha chaves AUSENTES; segredos nunca são impressos;
#   - senha nunca vai em argumento de linha de comando nem em variável exportada;
#   - o gateway só escuta em HTTPS (RNF03): a CA local e o certificado dele são gerados aqui, SOMENTE se ausentes, em
#     backend/certs (gitignored, diretório 0700, chaves 0600, nunca impressas). A API valida o certificado com essa CA.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$RAIZ/backend"
ARQUIVO_ENV="$BACKEND/.env"
MODELO_SERVICOS="$BACKEND/servicos.modelo"
PASTA_EXECUCAO="$BACKEND/run"
PASTA_CERTIFICADOS="$BACKEND/certs"
COMPOSE=(docker compose -p cctcc -f "$BACKEND/compose.yaml" --env-file "$ARQUIVO_ENV")
CONTEINER_MYSQL="cctcc-mysql"
SERVICOS=(wallet gateway api)
# Pasta-mãe dos backups (`backup`); CUSTODY_BACKUP_DIR troca o local (ex.: outro disco).
PASTA_BACKUPS="${CUSTODY_BACKUP_DIR:-$HOME/backups-custodychain}"

# Rede Fabric de teste. Por padrão, a deste repositório; defina FABRIC_NETWORK_DIR para usar outra já em
# execução (o diretório precisa ter organizations/peerOrganizations com o material criptográfico).
FABRIC_NETWORK_DIR="${FABRIC_NETWORK_DIR:-$BACKEND/network}"
CANAL="${CHANNEL_NAME:-mychannel}"
NOME_CHAINCODE="custodychain"
# Base da versão do chaincode. A versão implantada é "<base>-<hash do código>" e a sequência é a commitada + 1
# (ver cmd_deploy_cc). CC_VERSION + CC_SEQUENCE juntos forçam uma implantação manual com esses valores.
CC_VERSAO="${CC_VERSION:-1.0}"
CC_SEQUENCIA="${CC_SEQUENCE:-}"

# Rede Fabric DESTE repositório (F0b): versões fixadas em versoes.env, sem :latest (RNF19).
REDE_FABRIC="$BACKEND/network"
ARQUIVO_VERSOES="$REDE_FABRIC/versoes.env"
# Lista FECHADA do que fabric-reset pode remover (e que fabric-up exige ausente). Nada fora dela é tocado.
CONTEINERES_FABRIC=(orderer.example.com peer0.org1.example.com peer0.org2.example.com ca_org1 ca_org2 ca_orderer)
VOLUMES_FABRIC=(compose_orderer.example.com compose_peer0.org1.example.com compose_peer0.org2.example.com)
# Contêineres de chaincode criados pelos peers: dev-peer0.org{1,2}.example.com-{custodychain,basic}_1.0-<hash>.
PADRAO_CONTEINER_CHAINCODE='^dev-peer0\.org[12]\.example\.com-(custodychain|basic)_1\.0-[0-9a-f-]+$'
# Subpastas de backend/network preenchidas só por geração (git-ignoradas) e arquivos gerados soltos.
PASTAS_GERADAS=(organizations/ordererOrganizations organizations/peerOrganizations
  organizations/fabric-ca/org1 organizations/fabric-ca/org2 organizations/fabric-ca/ordererOrg channel-artifacts)
ARQUIVOS_GERADOS=(log.txt)
FRASE_DE_CONFIRMACAO="CONFIRMO"
# Imagem fixada (já usada pelo projeto) para apagar arquivos criados como root pelas CAs; monta SÓ backend/network.
IMAGEM_DE_LIMPEZA="alpine:3.20"

gerar_segredo() { openssl rand -hex 24; }

# Valor de uma linha de modelo (servicos.modelo / .env.example): segredo aleatório ou caminho da CA local; nunca impresso.
valor_do_modelo() {
  local linha="$1"
  if [[ "$linha" == *"__gerado_por_custody_sh__"* ]]; then
    gerar_segredo
  elif [[ "$linha" == *"__caminho_da_ca_local__"* ]]; then
    echo "$PASTA_CERTIFICADOS/ca.pem"
  else
    echo "${linha#*=}"
  fi
}

# ---------------------------------------------------------------------------------------------- .env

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
    if [[ "$linha" == *"__gerado_por_custody_sh__"* || "$linha" == *"__caminho_da_ca_local__"* ]]; then
      printf '%s=%s\n' "${linha%%=*}" "$(valor_do_modelo "$linha")" >>"$temporario"
    else
      printf '%s\n' "$linha" >>"$temporario"
    fi
  done <"$modelo"
  mv "$temporario" "$ARQUIVO_ENV"
  echo "backend/.env criado com segredos aleatórios (permissão 0600)."
}

tem_chave_no_env() { grep -q "^$1=" "$ARQUIVO_ENV"; }

# Valor de uma chave do .env, apenas para repassar a um processo filho (nunca impresso).
valor_do_env() { grep -m1 "^$1=" "$ARQUIVO_ENV" | cut -d= -f2-; }

# Acrescenta ao .env as chaves de servicos.modelo que ainda não existem. As existentes não são tocadas.
garantir_chaves_dos_servicos() {
  local acrescentadas=0
  while IFS= read -r linha || [[ -n "$linha" ]]; do
    [[ -z "$linha" || "$linha" == \#* ]] && continue
    local chave="${linha%%=*}"
    tem_chave_no_env "$chave" && continue
    # Garante quebra de linha no fim do arquivo antes de acrescentar.
    if [[ -s "$ARQUIVO_ENV" && -n "$(tail -c1 "$ARQUIVO_ENV")" ]]; then printf '\n' >>"$ARQUIVO_ENV"; fi
    printf '%s=%s\n' "$chave" "$(valor_do_modelo "$linha")" >>"$ARQUIVO_ENV"
    acrescentadas=$((acrescentadas + 1))
  done <"$MODELO_SERVICOS"
  echo "backend/.env: $acrescentadas chave(s) de serviço acrescentada(s); as existentes foram mantidas."
}

# ------------------------------------------------------------------------------------------ TLS do gateway

# Gera a CA local do projeto e o certificado do gateway (SAN: 127.0.0.1 e localhost) SOMENTE se ausentes. Sem arquivos
# temporários (CSR e extensões por substituição de processo, serial aleatório) e sem imprimir chave. Se a CA é nova, o
# certificado antigo do gateway não vale mais e é reemitido. Vencido ou comprometido: apague backend/certs e rode `up`.
garantir_certificados() {
  local ca_chave="$PASTA_CERTIFICADOS/ca.key" ca_cert="$PASTA_CERTIFICADOS/ca.pem"
  local gw_chave="$PASTA_CERTIFICADOS/gateway.key" gw_cert="$PASTA_CERTIFICADOS/gateway.pem"
  mkdir -p "$PASTA_CERTIFICADOS"
  chmod 700 "$PASTA_CERTIFICADOS"
  (
    umask 077
    if [[ ! -s "$ca_chave" || ! -s "$ca_cert" ]]; then
      openssl ecparam -genkey -name prime256v1 -noout -out "$ca_chave"
      openssl req -x509 -new -key "$ca_chave" -sha256 -days 3650 -subj "/CN=CustodyChain CA local" \
        -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" -out "$ca_cert"
      : >"$gw_cert"
    fi
    if [[ ! -s "$gw_chave" || ! -s "$gw_cert" ]]; then
      openssl ecparam -genkey -name prime256v1 -noout -out "$gw_chave"
      openssl x509 -req -in <(openssl req -new -key "$gw_chave" -subj "/CN=localhost") -CA "$ca_cert" -CAkey "$ca_chave" \
        -set_serial "0x$(openssl rand -hex 8)" -days 825 -sha256 \
        -extfile <(printf 'subjectAltName=IP:127.0.0.1,DNS:localhost\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature\nextendedKeyUsage=serverAuth\n') \
        -out "$gw_cert"
    fi
  ) 2>/dev/null || { echo "Falha ao gerar os certificados TLS em backend/certs (openssl instalado?)." >&2; return 1; }
  chmod 600 "$ca_chave" "$gw_chave"
  chmod 644 "$ca_cert" "$gw_cert"
  [[ -s "$ca_cert" && -s "$gw_cert" && -s "$gw_chave" ]] || { echo "Certificados TLS incompletos em backend/certs." >&2; return 1; }
  echo "TLS do gateway: CA local e certificado prontos em backend/certs (chaves 0600; nenhuma é impressa)."
}

# --------------------------------------------------------------------------------------------- MySQL

aguardar_mysql_saudavel() {
  local tentativas=60
  until [[ "$(docker inspect -f '{{.State.Health.Status}}' "$CONTEINER_MYSQL" 2>/dev/null || true)" == "healthy" ]]; do
    ((tentativas--)) || { echo "cctcc-mysql não ficou saudável a tempo." >&2; exit 1; }
    sleep 2
  done
}

# ----------------------------------------------------------------------------------- processos Node

diretorio_do_servico() {
  case "$1" in
    wallet) echo "$BACKEND/wallet" ;;
    gateway) echo "$BACKEND/gateway" ;;
    api) echo "$BACKEND/api" ;;
  esac
}

entrada_do_servico() {
  case "$1" in
    wallet|api) echo "src/main.js" ;;
    gateway) echo "src/app.js" ;;
  esac
}

arquivo_pid() { echo "$PASTA_EXECUCAO/$1.pid"; }
arquivo_log() { echo "$PASTA_EXECUCAO/$1.log"; }

porta_do_servico() {
  case "$1" in
    wallet) valor_do_env WALLET_PORT ;;
    gateway) valor_do_env GATEWAY_PORT ;;
    api) valor_do_env API_PORT ;;
  esac
}

# Imprime o PID do serviço SOMENTE se o PID gravado está vivo e roda no diretório esperado.
# Um PID reaproveitado por outro programa nunca é confundido com o nosso.
pid_do_servico() {
  local arquivo pid esperado
  arquivo="$(arquivo_pid "$1")"
  [[ -r "$arquivo" ]] || return 1
  pid="$(<"$arquivo")"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  esperado="$(diretorio_do_servico "$1")"
  [[ "$(readlink "/proc/$pid/cwd" 2>/dev/null || true)" == "$esperado" ]] || return 1
  # O diretório sozinho não basta (um `npm test` do usuário em backend/api teria o mesmo cwd):
  # a linha de comando precisa ser a do serviço, `node ... src/<entrada>.js`.
  local linha
  linha="$(tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null || true)"
  [[ "$linha" == node\ * && "$linha" == *" $(entrada_do_servico "$1") "* ]] || return 1
  echo "$pid"
}

# Variáveis mínimas de cada serviço (o gateway e a wallet não recebem as senhas do MySQL).
iniciar_servico() {
  local nome="$1" diretorio porta
  diretorio="$(diretorio_do_servico "$nome")"
  porta="$(porta_do_servico "$nome")"
  if pid_do_servico "$nome" >/dev/null; then
    echo "$nome já está em execução (PID $(pid_do_servico "$nome"))."
    return
  fi
  mkdir -p "$PASTA_EXECUCAO"
  chmod 700 "$PASTA_EXECUCAO"
  (
    cd "$diretorio"
    case "$nome" in
      wallet)
        export WALLET_SERVICE_TOKEN WALLET_PORT="$porta"
        WALLET_SERVICE_TOKEN="$(valor_do_env WALLET_SERVICE_TOKEN)"
        comando=(node src/main.js) ;;
      gateway)
        export GATEWAY_SERVICE_TOKEN GATEWAY_PORT="$porta" CHAINCODE_NAME="$NOME_CHAINCODE" CHANNEL_NAME="$CANAL"
        export GATEWAY_TLS_CERT="$PASTA_CERTIFICADOS/gateway.pem" GATEWAY_TLS_KEY="$PASTA_CERTIFICADOS/gateway.key"
        export CRYPTO_PATH="$FABRIC_NETWORK_DIR/organizations/peerOrganizations/org1.example.com"
        GATEWAY_SERVICE_TOKEN="$(valor_do_env GATEWAY_SERVICE_TOKEN)"
        comando=(node src/app.js) ;;
      api)
        comando=(node --env-file="$ARQUIVO_ENV" src/main.js) ;;
    esac
    : >>"$(arquivo_log "$nome")"
    chmod 600 "$(arquivo_log "$nome")"
    setsid "${comando[@]}" >>"$(arquivo_log "$nome")" 2>&1 </dev/null &
    echo $! >"$(arquivo_pid "$nome")"
  )
  echo "$nome iniciado (log: backend/run/$nome.log)."
}

aguardar_servico() {
  local nome="$1" url="$2" esperado="$3" tentativas=30 codigo
  local opcoes_curl=("${@:4}")
  while ((tentativas-- > 0)); do
    codigo="$(curl -s -o /dev/null -w '%{http_code}' "${opcoes_curl[@]}" "$url" 2>/dev/null || true)"
    [[ "$codigo" == "$esperado" ]] && return 0
    pid_do_servico "$nome" >/dev/null || { echo "$nome terminou durante a partida; veja backend/run/$nome.log" >&2; return 1; }
    sleep 1
  done
  echo "$nome não respondeu a tempo; veja backend/run/$nome.log" >&2
  return 1
}

parar_servico() {
  local nome="$1" pid tentativas=20
  if ! pid="$(pid_do_servico "$nome")"; then
    rm -f "$(arquivo_pid "$nome")"
    echo "$nome não está em execução."
    return
  fi
  kill "$pid"
  while ((tentativas-- > 0)) && kill -0 "$pid" 2>/dev/null; do sleep 0.5; done
  if kill -0 "$pid" 2>/dev/null; then
    echo "$nome (PID $pid) não encerrou após SIGTERM; encerre manualmente." >&2
    return 1
  fi
  rm -f "$(arquivo_pid "$nome")"
  echo "$nome encerrado."
}

# ---------------------------------------------------------------------------------------- comandos

cmd_up() {
  exigir_docker
  exigir_rede_fabric_de_pe
  garantir_env
  garantir_certificados
  garantir_chaves_dos_servicos
  "${COMPOSE[@]}" up -d
  aguardar_mysql_saudavel
  (cd "$BACKEND/api" && npm install --no-audit --no-fund --silent && npm run --silent migrate)
  (cd "$BACKEND/gateway" && npm install --no-audit --no-fund --silent)
  echo "cctcc-mysql no ar em 127.0.0.1:3308; migrations aplicadas."
  garantir_protecao_do_vestigio

  iniciar_servico wallet
  aguardar_servico wallet "http://127.0.0.1:$(porta_do_servico wallet)/health" 200
  iniciar_servico gateway
  aguardar_servico gateway "https://127.0.0.1:$(porta_do_servico gateway)/saude" 200 --cacert "$PASTA_CERTIFICADOS/ca.pem"
  iniciar_servico api
  # O worker da outbox sobe junto, no mesmo processo da API (src/main.js); `status` mostra a fila.
  # Sem cookie, GET /api/sessao responde 401: é a prova de que a API está de pé.
  aguardar_servico api "http://127.0.0.1:$(porta_do_servico api)/api/sessao" 401
  echo "Serviços no ar: wallet :$(porta_do_servico wallet) (HTTP em loopback), gateway :$(porta_do_servico gateway) (HTTPS), API :$(porta_do_servico api) (todos em 127.0.0.1)."
}

cmd_stop() {
  local servico
  for servico in api gateway wallet; do parar_servico "$servico"; done
  docker compose -p cctcc stop
}

status_do_servico() {
  local nome="$1" pid porta
  porta="$(porta_do_servico "$nome")"
  if pid="$(pid_do_servico "$nome")"; then
    echo "  $nome: em execução (PID $pid, 127.0.0.1:$porta)"
  else
    echo "  $nome: parado"
  fi
}

cmd_status() {
  docker compose -p cctcc ps
  mostrar_imagens_fabric
  if [[ -r "$ARQUIVO_ENV" ]]; then
    echo "Serviços Node:"
    local servico
    for servico in "${SERVICOS[@]}"; do status_do_servico "$servico"; done
    local resposta
    resposta="$(curl -s --cacert "$PASTA_CERTIFICADOS/ca.pem" "https://127.0.0.1:$(porta_do_servico gateway)/saude" 2>/dev/null || true)"
    echo "  gateway/Fabric: ${resposta:-sem resposta}"
    (cd "$BACKEND/api" && node --env-file="$ARQUIVO_ENV" -e '
      const { conectar } = require("./src/infra/mysql");
      (async () => {
        const c = await conectar("ddl");
        const [r] = await c.query("SELECT versao, aplicada_em FROM schema_migrations ORDER BY versao");
        console.log("Migrations aplicadas:", r.length ? r.map((l) => l.versao).join(", ") : "nenhuma");
        const [[a]] = await c.query("SELECT COUNT(*) AS n FROM interveniente i JOIN perfil p ON p.id = i.perfil_id WHERE p.codigo = \"ADMIN\" AND i.situacao = \"ATIVO\"");
        console.log("Administradores ativos:", a.n);
        const [o] = await c.query("SELECT estado, COUNT(*) AS n FROM registro_ledger GROUP BY estado");
        const n = Object.fromEntries(o.map((l) => [l.estado, l.n]));
        const [[t]] = await c.query("SELECT COUNT(*) AS n FROM information_schema.triggers WHERE trigger_schema = DATABASE() AND trigger_name = \"trg_vestigio_bu\"");
        console.log(t.n === 1 ? "Proteção RN03 do vestígio (trg_vestigio_bu): presente"
          : "AVISO: o trigger trg_vestigio_bu (RN03) está AUSENTE; o vestígio pode ser alterado sem aviso. Rode ./custody.sh up (ou node scripts/adulteracao.js proteger em backend/api) para recriá-lo.");
        console.log("Outbox (worker dentro da API): PENDENTE=" + (n.PENDENTE ?? 0) + " PROCESSANDO=" + (n.PROCESSANDO ?? 0) + " FALHA=" + (n.FALHA ?? 0) + " PUBLICADO=" + (n.PUBLICADO ?? 0));
        await c.end();
      })().catch((e) => { console.log("Banco inacessível:", e.code ?? e.message); });')
  fi
}

# Cria o primeiro administrador (bootstrap do DID e da VC). A senha é lida sem eco e segue por pipe de
# builtin (printf) para a entrada padrão do Node: não aparece em argv, ambiente nem histórico.
cmd_seed() {
  [[ -t 0 ]] || { echo "seed é interativo: execute em um terminal." >&2; exit 1; }
  pid_do_servico wallet >/dev/null || { echo "A wallet não está em execução; rode ./custody.sh up." >&2; exit 1; }
  pid_do_servico gateway >/dev/null || { echo "O gateway não está em execução; rode ./custody.sh up." >&2; exit 1; }

  local login nome senha confirmacao
  read -r -p "Login do administrador (minúsculas, 3 a 60 caracteres): " login
  read -r -p "Nome completo: " nome
  read -r -s -p "Senha (mínimo 12 caracteres): " senha; echo
  read -r -s -p "Confirme a senha: " confirmacao; echo
  if [[ "$senha" != "$confirmacao" ]]; then echo "As senhas não coincidem." >&2; exit 1; fi
  if ((${#senha} < 12)); then echo "A senha deve ter pelo menos 12 caracteres." >&2; exit 1; fi

  printf '%s\n%s\n%s\n' "$login" "$nome" "$senha" | (cd "$BACKEND/api" && node --env-file="$ARQUIVO_ENV" scripts/seed-admin.js)
  unset senha confirmacao
}

# Hash curto do código do chaincode (fonte + dependências travadas): o mesmo código nunca é reimplantado e
# código novo sempre vira uma versão nova. Só lê arquivos do próprio diretório do chaincode.
hash_do_chaincode() {
  (cd "$BACKEND/chaincode-custodychain" \
    && find index.js package.json package-lock.json lib -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-12)
}

# Classifica o resultado de `peer lifecycle chaincode querycommitted` (função pura: código de saída + saída):
#   commitado     -> código 0;
#   nao_commitado -> primeira instalação, o ÚNICO caso em que a sequência 1 é correta;
#   erro          -> qualquer outra falha (peer fora do ar, TLS, canal): o deploy-cc aborta.
# Suposição: para um chaincode sem definição o peer (Fabric 2.x, lifecycle) responde com a mensagem
# "namespace <nome> is not defined" (texto presente no binário backend/bin/peer; o prefixo exato do erro varia
# com a versão). Vale como "não commitado" essa frase ou a variante "definition/chaincode ... <nome> ... not found/does not exist"
# (sempre com o NOSSO nome na mesma linha); canal ausente, rede e TLS continuam sendo erro.
classificar_consulta_commitada() {
  local codigo="$1" saida="$2"
  if [[ "$codigo" == 0 ]]; then
    echo commitado
  elif [[ "$saida" == *"namespace $NOME_CHAINCODE is not defined"* ]] \
    || [[ "$saida" =~ (definition|chaincode)[^$'\n']*[\'\"]?${NOME_CHAINCODE}[\'\"]?[^$'\n']*(not\ found|does\ not\ exist) ]]; then
    echo nao_commitado
  else
    echo erro
  fi
}

# Implanta ou ATUALIZA o chaincode `custodychain` na rede JÁ EXISTENTE (lifecycle: package, install, approve,
# commit nas duas orgs). Detecta a definição commitada em $canal (argumento 1; sem ele, $CANAL):
#   - nenhuma            -> sequência 1;
#   - mesma versão       -> nada a fazer (código idêntico ao implantado);
#   - versão diferente   -> UPGRADE: sequência commitada + 1 e versão "<base>-<hash do código>".
# Não derruba nem recria a rede e não usa filtros globais do Docker. As chaves do ledger (DIDs, VCs, ativos)
# permanecem: o upgrade troca só o código.
cmd_deploy_cc() {
  local canal="${1:-$CANAL}" # o benchmark passa o próprio canal; sem argumento vale CHANNEL_NAME (padrão mychannel)
  local organizacoes="$FABRIC_NETWORK_DIR/organizations/peerOrganizations/org1.example.com"
  [[ -d "$organizacoes" ]] || {
    echo "Material criptográfico não encontrado em $FABRIC_NETWORK_DIR/organizations." >&2
    echo "Suba a rede (o Fabric é gerenciado à parte) ou defina FABRIC_NETWORK_DIR para a rede em execução." >&2
    exit 1
  }
  (cd "$BACKEND/chaincode-custodychain" && npm install --no-audit --no-fund --silent)

  local alvo_versao alvo_sequencia versao_commitada="" sequencia_commitada="" confirmado codigo_da_consulta=0
  cd "$FABRIC_NETWORK_DIR"
  confirmado="$(
    export FABRIC_CFG_PATH="$FABRIC_NETWORK_DIR/../config"
    export PATH="$FABRIC_NETWORK_DIR/../bin:$PATH"
    # shellcheck disable=SC1091
    set +u # os scripts do Fabric usam variáveis não definidas
    source scripts/utils.sh && source scripts/envVar.sh && setGlobals 1 >/dev/null
    peer lifecycle chaincode querycommitted -C "$canal" -n "$NOME_CHAINCODE" 2>&1
  )" || codigo_da_consulta=$?
  case "$(classificar_consulta_commitada "$codigo_da_consulta" "$confirmado")" in
    erro)
      echo "Não foi possível consultar a definição commitada de $NOME_CHAINCODE em $canal (peer fora do ar, TLS ou canal?)." >&2
      echo "Nada foi implantado. Resposta do peer (início):" >&2
      head -n 5 <<<"$confirmado" | sed 's/^/  /' >&2
      exit 1 ;;
  esac
  read -r versao_commitada sequencia_commitada <<<"$(sed -n 's/^Version: \([^,]*\), Sequence: \([0-9][0-9]*\),.*/\1 \2/p' <<<"$confirmado")" || true

  if [[ -n "${CC_VERSION:-}" && -n "$CC_SEQUENCIA" ]]; then
    alvo_versao="$CC_VERSAO"
    alvo_sequencia="$CC_SEQUENCIA"
  else
    alvo_versao="$CC_VERSAO-$(hash_do_chaincode)"
    alvo_sequencia=$((${sequencia_commitada:-0} + 1))
  fi
  if [[ "$versao_commitada" == "$alvo_versao" ]]; then
    echo "O chaincode $NOME_CHAINCODE versão $alvo_versao já está commitado em $canal (sequência $sequencia_commitada); nada a fazer."
    return
  fi
  if [[ -n "$versao_commitada" ]]; then
    echo "Atualizando $NOME_CHAINCODE em $canal: $versao_commitada (sequência $sequencia_commitada) -> $alvo_versao (sequência $alvo_sequencia)."
  fi

  ./network.sh deployCC -c "$canal" -ccn "$NOME_CHAINCODE" -ccp "$BACKEND/chaincode-custodychain" \
    -ccl javascript -ccv "$alvo_versao" -ccs "$alvo_sequencia"
  rm -f "$FABRIC_NETWORK_DIR/$NOME_CHAINCODE.tar.gz"
  echo "Chaincode $NOME_CHAINCODE implantado em $canal (versão $alvo_versao, sequência $alvo_sequencia)."
  echo "Reinicie o gateway se ele estava aberto antes do upgrade: ./custody.sh stop && ./custody.sh up"
}

# ----------------------------------------------------------------------------------- demonstração da banca

SCRIPT_ADULTERACAO="scripts/adulteracao.js"

executar_adulteracao() { (cd "$BACKEND/api" && node --env-file="$ARQUIVO_ENV" "$SCRIPT_ADULTERACAO" "$@"); }

# Idempotente: recria o trigger de RN03 do vestígio só se ele sumiu (ex.: simular-adulteracao morto à força entre
# o DROP e o CREATE). A definição vem da migration vigente; nada além do trigger é tocado.
garantir_protecao_do_vestigio() {
  echo "RN03 do vestígio: $(executar_adulteracao proteger)"
}

exigir_rotulo_de_evidencia() {
  [[ "${1:-}" =~ ^RE-[0-9]{4}-[0-9]{4,}$ ]] || { echo "Informe o rótulo de evidência, ex.: ./custody.sh $2 RE-2026-0001" >&2; exit 1; }
  [[ -r "$ARQUIVO_ENV" ]] || { echo "backend/.env não encontrado; rode ./custody.sh up antes." >&2; exit 1; }
}

# Altera a descrição de UM vestígio direto no MySQL do projeto (derrubando e recriando o trigger de RN03 numa
# janela mínima, ver backend/api/scripts/adulteracao.js) para o Verificador acusar Divergente. Exige digitar o RE.
# O trap garante que a proteção volte mesmo se o processo for interrompido; credenciais vêm do .env pelo Node
# (nunca impressas, nunca em argv).
cmd_simular_adulteracao() {
  local re="${1:-}" confirmacao=""
  exigir_rotulo_de_evidencia "$re" simular-adulteracao
  echo "ATENÇÃO: isto altera DIRETAMENTE o banco \"$(valor_do_env MYSQL_DATABASE)\", fora do fluxo de custódia," >&2
  echo "a descrição do vestígio $re. Use apenas para a demonstração; desfaça com ./custody.sh restaurar-adulteracao $re." >&2
  printf 'Digite o RE (%s) para confirmar: ' "$re" >&2
  read -r confirmacao || true
  if [[ "$confirmacao" != "$re" ]]; then
    echo "Confirmação ausente ou diferente do RE: nada foi alterado." >&2
    exit 1
  fi
  trap 'executar_adulteracao proteger || true' EXIT INT TERM
  printf '%s\n' "$confirmacao" | executar_adulteracao simular "$re"
}

cmd_restaurar_adulteracao() {
  local re="${1:-}"
  exigir_rotulo_de_evidencia "$re" restaurar-adulteracao
  executar_adulteracao restaurar "$re"
}

# Teste de carga de LEITURA (R-05): sobe um MySQL DESCARTÁVEL (cctcc-carga-mysql, 127.0.0.1:3309, tmpfs), mede a API em processo e remove o
# contêiner. Não lê backend/.env nem toca no MySQL do projeto, na rede Fabric ou na VPS. Opções: ver backend/api/scripts/carga-leitura.js.
cmd_carga_leitura() {
  exigir_docker
  (cd "$BACKEND/api" && node scripts/carga-leitura.js "$@")
}

# Confere o encadeamento por hash da trilha de auditoria (RN14). SOMENTE LEITURA, com o papel da aplicação do .env
# (lido pelo Node, nunca impresso). Saída: 0 íntegra; 1 ruptura (com id e tipo); 2 não foi possível verificar.
cmd_verificar_trilha() {
  [[ -r "$ARQUIVO_ENV" ]] || { echo "backend/.env não encontrado; rode ./custody.sh up antes." >&2; exit 2; }
  (cd "$BACKEND/api" && node --env-file="$ARQUIVO_ENV" scripts/verificar-trilha.js)
}

# ------------------------------------------------------------------------------------- rede Fabric (F0b)

exigir_docker() { command -v docker >/dev/null || { echo "docker não encontrado." >&2; exit 1; }; }

carregar_versoes_fabric() {
  [[ -r "$ARQUIVO_VERSOES" ]] || { echo "Arquivo de versões não encontrado: backend/network/versoes.env" >&2; exit 1; }
  set -a
  # shellcheck disable=SC1090
  source "$ARQUIVO_VERSOES"
  set +a
  : "${FABRIC_VERSION:?versoes.env sem FABRIC_VERSION}" "${FABRIC_CA_VERSION:?versoes.env sem FABRIC_CA_VERSION}"
}

# Filtros puros sobre listas de nomes (uma por linha na entrada padrão).
nomes_em_lista_fechada() { # $1.. = lista fechada
  local nome fechado
  while IFS= read -r nome; do
    for fechado in "$@"; do [[ "$nome" == "$fechado" ]] && echo "$nome"; done
  done
  return 0
}

# Contêineres que fabric-reset remove: a lista fechada + os de chaincode no padrão exato.
conteineres_a_remover() {
  local nome
  while IFS= read -r nome; do
    if [[ "$nome" =~ $PADRAO_CONTEINER_CHAINCODE ]]; then echo "$nome"; else nomes_em_lista_fechada "${CONTEINERES_FABRIC[@]}" <<<"$nome"; fi
  done
  return 0
}

# Contêineres que fazem fabric-up recusar: a lista fechada + QUALQUER dev-peer* (resíduo de outra rede).
conteineres_que_bloqueiam() {
  local nome
  while IFS= read -r nome; do
    if [[ "$nome" == dev-peer* ]]; then echo "$nome"; else nomes_em_lista_fechada "${CONTEINERES_FABRIC[@]}" <<<"$nome"; fi
  done
  return 0
}

# Itens gerados (filhos diretos das pastas geradas) que o git ignora e não versiona. Só estes podem ser removidos.
artefato_gerado_e_ignorado() {
  [[ -z "$(git -C "$RAIZ" ls-files -- "$1")" ]] && git -C "$RAIZ" check-ignore -q -- "$1"
}

artefatos_gerados_existentes() {
  local relativo filho
  for relativo in "${PASTAS_GERADAS[@]}"; do
    [[ -d "$REDE_FABRIC/$relativo" ]] || continue
    while IFS= read -r -d '' filho; do
      if artefato_gerado_e_ignorado "$filho"; then echo "$filho"; fi
    done < <(find "$REDE_FABRIC/$relativo" -mindepth 1 -maxdepth 1 -print0)
  done
  for relativo in "${ARQUIVOS_GERADOS[@]}"; do
    if [[ -e "$REDE_FABRIC/$relativo" ]] && artefato_gerado_e_ignorado "$REDE_FABRIC/$relativo"; then echo "$REDE_FABRIC/$relativo"; fi
  done
}

remover_artefato() {
  local caminho="$1"
  rm -rf -- "$caminho" 2>/dev/null || true
  [[ -e "$caminho" || -L "$caminho" ]] || return 0
  # Arquivos criados como root pelas CAs: contêiner efêmero que enxerga SOMENTE backend/network.
  docker run --rm -v "$REDE_FABRIC:/dados" "$IMAGEM_DE_LIMPEZA" rm -rf -- "/dados/${caminho#"$REDE_FABRIC"/}"
}

# network.sh só gera o material criptográfico se organizations/peerOrganizations NÃO existir (network.sh:293). Uma pasta
# vazia sobrando depois do reset faria o fabric-up pular essa geração e os contêineres cairiam sem msp. `rmdir` só remove
# pasta VAZIA, então nunca apaga conteúdo.
remover_pastas_marcadoras_vazias() {
  local pasta
  for pasta in peerOrganizations ordererOrganizations; do
    rmdir -- "$REDE_FABRIC/organizations/$pasta" 2>/dev/null || true
  done
}

imprimir_lista() { # $1 = título; demais = itens
  local titulo="$1" item; shift
  (($# > 0)) || return 0
  echo "$titulo"
  for item in "$@"; do echo "  - ${item#"$RAIZ"/}"; done
}

# Recria a rede PELO ZERO, depois de `fabric-reset`. Recusa se sobrou QUALQUER resíduo. Nunca chama `network.sh down`
# (`down` e `restart` estão desativados em network.sh) e não usa filtro global. O canal é criado em um passo próprio
# (`up` e depois `createChannel`) para que o createChannel nunca encontre o estado que o levaria a um networkDown.
cmd_fabric_up() {
  exigir_docker
  carregar_versoes_fabric
  local conteineres volumes artefatos nomes_de_conteineres nomes_de_volumes
  nomes_de_conteineres="$(docker ps -a --format '{{.Names}}')" # fora do mapfile: falha do docker deve abortar
  nomes_de_volumes="$(docker volume ls -q)"
  mapfile -t conteineres < <(conteineres_que_bloqueiam <<<"$nomes_de_conteineres")
  mapfile -t volumes < <(nomes_em_lista_fechada "${VOLUMES_FABRIC[@]}" <<<"$nomes_de_volumes")
  mapfile -t artefatos < <(artefatos_gerados_existentes)
  if ((${#conteineres[@]} + ${#volumes[@]} + ${#artefatos[@]} > 0)); then
    echo "fabric-up recusado: já existe estado de uma rede Fabric. Nada foi alterado." >&2
    imprimir_lista "Contêineres:" "${conteineres[@]}" >&2
    imprimir_lista "Volumes:" "${volumes[@]}" >&2
    imprimir_lista "Artefatos gerados:" "${artefatos[@]}" >&2
    echo "Rode antes ./custody.sh fabric-reset (lista o que será removido e pede confirmação)." >&2
    exit 1
  fi
  if [[ -d "$REDE_FABRIC/organizations/peerOrganizations" ]]; then
    echo "fabric-up recusado: organizations/peerOrganizations existe (mesmo vazia) e o network.sh pularia a geração do material criptográfico. Rode ./custody.sh fabric-reset." >&2
    exit 1
  fi
  [[ "$FABRIC_NETWORK_DIR" == "$REDE_FABRIC" ]] \
    || echo "AVISO: FABRIC_NETWORK_DIR=$FABRIC_NETWORK_DIR difere da rede criada aqui ($REDE_FABRIC); o deploy-cc usará a primeira." >&2

  echo "Fabric $FABRIC_VERSION (fabric-ca $FABRIC_CA_VERSION): baixando as imagens fixadas."
  docker pull -q "hyperledger/fabric-peer:$FABRIC_VERSION" >/dev/null
  docker pull -q "hyperledger/fabric-orderer:$FABRIC_VERSION" >/dev/null
  docker pull -q "hyperledger/fabric-ca:$FABRIC_CA_VERSION" >/dev/null
  (cd "$REDE_FABRIC" && ./network.sh up -ca -c "$CANAL" && ./network.sh createChannel -c "$CANAL" -ca)
  mostrar_imagens_fabric
  echo "Rede Fabric pronta (canal $CANAL). Próximo passo: ./custody.sh deploy-cc"
}

cmd_fabric_reset() {
  exigir_docker
  local conteineres volumes artefatos nomes_de_conteineres nomes_de_volumes
  nomes_de_conteineres="$(docker ps -a --format '{{.Names}}')"
  nomes_de_volumes="$(docker volume ls -q)"
  mapfile -t conteineres < <(conteineres_a_remover <<<"$nomes_de_conteineres")
  mapfile -t volumes < <(nomes_em_lista_fechada "${VOLUMES_FABRIC[@]}" <<<"$nomes_de_volumes")
  remover_pastas_marcadoras_vazias
  mapfile -t artefatos < <(artefatos_gerados_existentes)
  if ((${#conteineres[@]} + ${#volumes[@]} + ${#artefatos[@]} == 0)); then
    echo "Nada a remover: não há contêineres, volumes nem artefatos gerados da rede Fabric."
    return 0
  fi
  echo "fabric-reset removerá SOMENTE o que está listado abaixo (nomes exatos; nada mais é tocado):"
  imprimir_lista "Contêineres:" "${conteineres[@]}"
  imprimir_lista "Volumes (o ledger da rede é perdido):" "${volumes[@]}"
  imprimir_lista "Artefatos gerados e git-ignorados em backend/network:" "${artefatos[@]}"
  echo "Antes, se os serviços estiverem no ar: ./custody.sh stop"
  if [[ ! -t 0 ]]; then
    echo "Sem terminal interativo: nada foi removido." >&2
    exit 1
  fi
  local resposta=""
  printf 'Digite %s para remover: ' "$FRASE_DE_CONFIRMACAO"
  read -r resposta || true
  if [[ "$resposta" != "$FRASE_DE_CONFIRMACAO" ]]; then
    echo "Confirmação ausente ou diferente: nada foi removido." >&2
    exit 1
  fi
  local item falhadas=()
  for item in "${conteineres[@]}"; do if docker rm -f -- "$item" >/dev/null; then echo "contêiner removido: $item"; else echo "FALHA ao remover contêiner: $item" >&2; falhadas+=("$item"); fi; done
  for item in "${volumes[@]}"; do if docker volume rm -- "$item" >/dev/null; then echo "volume removido: $item"; else echo "FALHA ao remover volume: $item" >&2; falhadas+=("$item"); fi; done
  for item in "${artefatos[@]}"; do if remover_artefato "$item"; then echo "artefato removido: ${item#"$RAIZ"/}"; else echo "FALHA ao remover artefato: ${item#"$RAIZ"/}" >&2; falhadas+=("$item"); fi; done
  remover_pastas_marcadoras_vazias
  ((${#falhadas[@]} == 0)) || { echo "Reset incompleto: ${#falhadas[@]} item(ns) não removido(s). Rode fabric-reset de novo." >&2; exit 1; }
  echo "Reset concluído. Próximo passo: ./custody.sh fabric-up"
}

# Imagem em uso por cada contêiner da lista fechada (somente leitura).
mostrar_imagens_fabric() {
  local nome imagem
  echo "Imagens Fabric em uso:"
  for nome in "${CONTEINERES_FABRIC[@]}"; do
    imagem="$(docker container inspect -f '{{.Config.Image}}' "$nome" 2>/dev/null || true)"
    echo "  $nome: ${imagem:-não existe}"
  done
}

# Pré-requisito do `up`: a rede de pé e o material criptográfico. Nunca sobe a rede sozinho (seria destrutivo/lento).
exigir_rede_fabric_de_pe() {
  local nome ausentes=()
  for nome in orderer.example.com peer0.org1.example.com peer0.org2.example.com; do
    [[ "$(docker container inspect -f '{{.State.Running}}' "$nome" 2>/dev/null || true)" == true ]] || ausentes+=("$nome")
  done
  [[ -d "$FABRIC_NETWORK_DIR/organizations/peerOrganizations/org1.example.com" ]] || ausentes+=("material criptográfico em $FABRIC_NETWORK_DIR/organizations")
  ((${#ausentes[@]} == 0)) && return 0
  echo "A rede Fabric não está de pé. Ausente(s): ${ausentes[*]}" >&2
  echo "Sequência: ./custody.sh fabric-reset (confirmado) -> fabric-up -> deploy-cc -> up -> seed" >&2
  exit 1
}

# ----------------------------------------------------------------------------------- benchmark (Caliper)

PADRAO_CANAL_BENCHMARK='^bench[a-z0-9-]*$'

# O benchmark escreve SÓ em canal descartável: nome ^bench[a-z0-9-]*$ e nunca mychannel. BENCH_CANAL muda o padrão.
canal_de_benchmark() {
  local canal="${BENCH_CANAL:-benchchannel}"
  if [[ ! "$canal" =~ $PADRAO_CANAL_BENCHMARK || "$canal" == "mychannel" ]]; then
    echo "BENCH_CANAL inválido: '$canal'. Use um nome que case $PADRAO_CANAL_BENCHMARK (nunca mychannel)." >&2
    exit 1
  fi
  echo "$canal"
}

# Roda `peer <args>` como Org1 (admin do peer0.org1) em subshell. Usado só para consultas (channel list, querycommitted).
peer_como_org1() {
  (
    cd "$FABRIC_NETWORK_DIR"
    export FABRIC_CFG_PATH="$FABRIC_NETWORK_DIR/../config"
    export PATH="$FABRIC_NETWORK_DIR/../bin:$PATH"
    set +u # os scripts do Fabric usam variáveis não definidas
    # shellcheck disable=SC1091
    source scripts/utils.sh && source scripts/envVar.sh && setGlobals 1 >/dev/null
    peer "$@"
  )
}

# Registra em backend/benchmark/gerado/implantacao.json o que está commitado no canal de benchmark (lido do peer).
gravar_implantacao_do_benchmark() {
  local canal="$1" saida versao="" sequencia="" pasta="$BACKEND/benchmark/gerado"
  saida="$(peer_como_org1 lifecycle chaincode querycommitted -C "$canal" -n "$NOME_CHAINCODE" 2>&1)" \
    || { echo "Não foi possível consultar $NOME_CHAINCODE em $canal depois do deploy." >&2; exit 1; }
  read -r versao sequencia <<<"$(sed -n 's/^Version: \([^,]*\), Sequence: \([0-9][0-9]*\),.*/\1 \2/p' <<<"$saida")" || true
  [[ -n "$versao" && -n "$sequencia" ]] || { echo "Resposta inesperada do peer ao ler a definição commitada de $NOME_CHAINCODE em $canal." >&2; exit 1; }
  mkdir -p "$pasta"
  printf '{\n  "canal": "%s",\n  "chaincode": "%s",\n  "versao": "%s",\n  "sequencia": %s,\n  "implantadoEm": "%s"\n}\n' \
    "$canal" "$NOME_CHAINCODE" "$versao" "$sequencia" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$pasta/implantacao.json"
  echo "Implantação registrada em backend/benchmark/gerado/implantacao.json ($NOME_CHAINCODE $versao, sequência $sequencia, canal $canal)."
}

# Prepara o canal DE BENCHMARK na rede já de pé: cria o canal se não existir (network.sh createChannel, que não derruba
# nada), implanta o mesmo pacote do chaincode `custodychain` nele (cmd_deploy_cc com o canal por argumento, sem usar
# CHANNEL_NAME) e grava gerado/implantacao.json. Não toca em mychannel nem em contêineres.
cmd_bench_preparar() {
  local canal canais
  canal="$(canal_de_benchmark)"
  if [[ -n "${CC_VERSION:-}" || -n "${CC_SEQUENCE:-}" ]]; then
    echo "bench-preparar recusado: CC_VERSION/CC_SEQUENCE forçariam uma versão manual. Desfaça-as para o benchmark." >&2
    exit 1
  fi
  exigir_docker
  exigir_rede_fabric_de_pe
  canais="$(peer_como_org1 channel list 2>&1)" \
    || { echo "Não foi possível listar os canais do peer0.org1 (peer fora do ar ou TLS?)." >&2; exit 1; }
  if grep -qx "$canal" <<<"$canais"; then
    echo "O canal de benchmark $canal já existe; nada a criar."
  else
    echo "Criando o canal de benchmark $canal (o canal de produção e a rede não são alterados)."
    (cd "$FABRIC_NETWORK_DIR" && ./network.sh createChannel -c "$canal")
  fi
  cmd_deploy_cc "$canal"
  gravar_implantacao_do_benchmark "$canal"
  echo "Próximo passo: cd backend/benchmark && npm install && npm run preparar"
}

# ----------------------------------------------------------------------------------------------- backup

# Cópia de segurança de tudo o que não está no ledger nem no git: o banco MySQL do projeto (dump lógico), a base SQLite da
# wallet (chaves cifradas) e o volume de anexos (binários por sha256). Grava em $PASTA_BACKUPS/<AAAAMMDD-HHMMSS>/, pasta 0700 e
# arquivos 0600, com MANIFESTO.sha256. Enquanto copia, a pasta se chama <carimbo>.incompleto; só um backup completo e conferido
# ganha o nome final. Nada é apagado: numa falha a pasta parcial fica, com o aviso. Senha nenhuma passa pelo host (ver exportar_mysql).

falhar_backup() { # $1 = motivo; $2 = pasta parcial
  echo "BACKUP INCOMPLETO: $1" >&2
  echo "Nada foi apagado; a pasta parcial ficou em $2 (não serve para restaurar)." >&2
  exit 1
}

# Caminho como o serviço o resolve: absoluto como está; relativo a partir do diretório do serviço (cwd do processo Node).
caminho_do_servico() { # $1 = diretório do serviço; $2 = caminho configurado
  if [[ "$2" == /* ]]; then
    echo "$2"
  else
    echo "$1/$2"
  fi
}

# A wallet recebe só o ambiente do shell (iniciar_servico não passa o .env a ela); padrão de backend/wallet/src/main.js.
caminho_da_base_da_wallet() {
  caminho_do_servico "$BACKEND/wallet" "${WALLET_DB_PATH:-data/wallet.db}"
}

# A API lê ANEXOS_DIR do ambiente ou do .env (--env-file; o ambiente prevalece); padrão de backend/api/src/infra/config.js.
caminho_dos_anexos() {
  local configurado="${ANEXOS_DIR:-}"
  [[ -n "$configurado" ]] || configurado="$(valor_do_env ANEXOS_DIR || true)"
  caminho_do_servico "$BACKEND/api" "${configurado:-data/anexos}"
}

exigir_mysql_em_execucao() {
  [[ "$(docker container inspect -f '{{.State.Running}}' "$CONTEINER_MYSQL" 2>/dev/null || true)" == true ]] && return 0
  echo "O contêiner $CONTEINER_MYSQL não está em execução; suba-o antes (docker start $CONTEINER_MYSQL ou ./custody.sh up)." >&2
  exit 1
}

avisar_servicos_em_execucao() {
  local servico
  for servico in api wallet; do
    if pid_do_servico "$servico" >/dev/null; then
      echo "AVISO: $servico em execução. O dump é consistente em si, mas MySQL, wallet e anexos só formam um retrato único com os" >&2
      echo "serviços parados: ./custody.sh stop e depois docker start $CONTEINER_MYSQL." >&2
      return 0
    fi
  done
}

# O dump roda DENTRO do contêiner, com o papel de DDL (dono do esquema; lê rotinas e triggers). O `sh` de dentro lê usuário,
# senha e banco do ambiente DO CONTÊINER (definido pelo compose a partir do .env) e entrega a senha ao mysqldump por MYSQL_PWD,
# como o healthcheck do compose: a senha não aparece em argumento (nem no host nem no contêiner), em arquivo nem na tela.
# --no-tablespaces e --set-gtid-purged=OFF evitam privilégios globais (PROCESS, RELOAD) que o papel de DDL não tem.
exportar_mysql() { # $1 = arquivo de destino
  # shellcheck disable=SC2016 # as variáveis são do contêiner: as aspas simples são de propósito
  docker exec "$CONTEINER_MYSQL" sh -c 'MYSQL_PWD="$MYSQL_DDL_PASSWORD" exec mysqldump -u"$MYSQL_DDL_USER" --single-transaction --routines --triggers --no-tablespaces --set-gtid-purged=OFF --hex-blob --databases "$MYSQL_DATABASE"' >"$1"
}

dump_completo() { # $1 = arquivo do dump
  grep -q '^-- Dump completed' < <(tail -n 3 "$1")
}

# Cópia online e consistente da base SQLite (API de backup do node:sqlite), aberta só para leitura; confere a cópia com quick_check.
copiar_base_da_wallet() { # $1 = origem; $2 = destino
  node -e '
    const { DatabaseSync, backup } = require("node:sqlite");
    const [origem, destino] = process.argv.slice(1);
    const fonte = new DatabaseSync(origem, { readOnly: true });
    backup(fonte, destino).then(() => {
      fonte.close();
      const copia = new DatabaseSync(destino, { readOnly: true });
      const resultado = copia.prepare("PRAGMA quick_check").get();
      copia.close();
      if (Object.values(resultado)[0] !== "ok") throw new Error("quick_check da cópia falhou");
    }).catch((erro) => { console.error(erro.message); process.exit(1); });' "$1" "$2"
}

copiar_anexos() { # $1 = origem; $2 = destino
  mkdir -- "$2" && cp -a -- "$1/." "$2/"
}

restringir_permissoes() { # $1 = pasta do backup
  find "$1" -type d -exec chmod 700 {} + && find "$1" -type f -exec chmod 600 {} +
}

gravar_manifesto() { # $1 = pasta do backup
  (
    cd "$1"
    find . -type f ! -name MANIFESTO.sha256 -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum >MANIFESTO.sha256
    chmod 600 MANIFESTO.sha256
    sha256sum --check --quiet --strict MANIFESTO.sha256
  )
}

cmd_backup() {
  umask 077
  exigir_docker
  [[ -r "$ARQUIVO_ENV" ]] || { echo "backend/.env não encontrado: não há instalação para copiar." >&2; exit 1; }
  local base_da_wallet anexos carimbo destino parcial
  base_da_wallet="$(caminho_da_base_da_wallet)"
  anexos="$(caminho_dos_anexos)"
  [[ -s "$base_da_wallet" ]] || { echo "Base da wallet não encontrada ou vazia: $base_da_wallet. Nada foi copiado." >&2; exit 1; }
  [[ -d "$anexos" ]] || { echo "Pasta de anexos não encontrada: $anexos. Nada foi copiado." >&2; exit 1; }
  exigir_mysql_em_execucao
  avisar_servicos_em_execucao

  carimbo="$(date +%Y%m%d-%H%M%S)"
  destino="$PASTA_BACKUPS/$carimbo"
  parcial="$destino.incompleto"
  [[ ! -e "$destino" && ! -e "$parcial" ]] || { echo "Já existe $destino; rode de novo daqui a um segundo." >&2; exit 1; }
  mkdir -p -- "$PASTA_BACKUPS"
  chmod 700 "$PASTA_BACKUPS"
  mkdir -- "$parcial"

  exportar_mysql "$parcial/mysql.sql" || falhar_backup "o mysqldump falhou (mensagem acima)." "$parcial"
  dump_completo "$parcial/mysql.sql" || falhar_backup "o dump do MySQL não terminou com \"Dump completed\"." "$parcial"
  echo "MySQL: Dump completed ($(du -h "$parcial/mysql.sql" | cut -f1))."
  copiar_base_da_wallet "$base_da_wallet" "$parcial/wallet.db" || falhar_backup "não foi possível copiar a base da wallet." "$parcial"
  echo "Wallet: $base_da_wallet copiada e conferida (quick_check)."
  copiar_anexos "$anexos" "$parcial/anexos" || falhar_backup "não foi possível copiar os anexos." "$parcial"
  echo "Anexos: $(find "$parcial/anexos" -type f | wc -l) arquivo(s) copiado(s) de $anexos."
  restringir_permissoes "$parcial" || falhar_backup "não foi possível restringir as permissões." "$parcial"
  gravar_manifesto "$parcial" || falhar_backup "o MANIFESTO.sha256 não confere com os arquivos." "$parcial"
  mv -- "$parcial" "$destino"
  echo "Backup completo em $destino (pasta 0700, arquivos 0600). Confira: cd $destino && sha256sum -c MANIFESTO.sha256"
}

uso() { echo "Uso: ./custody.sh {up|stop|status|seed|fabric-up|fabric-reset|deploy-cc|bench-preparar|simular-adulteracao <RE>|restaurar-adulteracao <RE>|verificar-trilha|carga-leitura|backup}" >&2; exit 1; }

case "${1:-}" in
  up) cmd_up ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  seed) cmd_seed ;;
  deploy-cc) cmd_deploy_cc ;;
  bench-preparar) cmd_bench_preparar ;;
  fabric-up) cmd_fabric_up ;;
  fabric-reset) cmd_fabric_reset ;;
  simular-adulteracao) cmd_simular_adulteracao "${2:-}" ;;
  restaurar-adulteracao) cmd_restaurar_adulteracao "${2:-}" ;;
  verificar-trilha) cmd_verificar_trilha ;;
  carga-leitura) shift; cmd_carga_leitura "$@" ;;
  backup) cmd_backup ;;
  *) uso ;;
esac
