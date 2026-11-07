# Fatia 1: identidade, wallet custodial e login real

Autoria: Lucas Barros Mota (2026)

> **Atualização (Fatia 6, ver `fatia-6-*.md`):** `./custody.sh` ganhou `verificar-trilha` (conferência da trilha de auditoria, somente leitura). O gateway agora responde `{operationId, txId, bloco}` em `POST /v2/operacoes`.

## Componentes (todos em 127.0.0.1)
- `backend/wallet` (porta `WALLET_PORT`, 3010): chaves Ed25519 cifradas pela senha de login (scrypt N=32768 assíncrono + AES-256-GCM, AAD did/keyId), sessões em memória (30 min ocioso, 8 h absoluto), `signing_log` com 409 em operationId conflitante. Não existe rota de exportação de chave. SQLite `backend/wallet/data/wallet.db` (0600, fora do git).
- `backend/gateway` (porta `GATEWAY_PORT`, 3001; 3000 é do gateway original do Loffi): identidade Fabric única Org1MSP, token de serviço, sem CORS, erros por código `CC_*` (`backend/contracts/chaincode-error-codes.json`). **Pendência (Fatia 5): sem TLS, apenas HTTP em loopback.**
- `backend/chaincode-custodychain`: DID v2, VC de permissão v2, operação assinada genérica idempotente. A política de domínio por operação entra nas Fatias 3/4.
- `backend/api` (porta `API_PORT`, 3020): `POST/GET/DELETE /api/sessao`, cookie `cc_sessao` httpOnly, SameSite=Strict, Path=/api.

## Decisões
- Sessões da API ficam em memória: reiniciar a API desloga todos. O bloqueio de login (5 falhas, 15 min) também é em memória.
- `deve_trocar_senha=0` para o admin do seed (ele escolhe a própria senha). A troca obrigatória de senha dos demais usuários, com rotação de chave, entrou na Fatia 2 (`docs/fatia-2-usuarios.md`).
- Rotação de chave: a geração da chave candidata e a dupla prova na wallet entraram na Fatia 2. Recuperação de chave pelo administrador (`recover-key`) segue sem lado de wallet.

## Operação
`./custody.sh up | stop | status | seed | deploy-cc`. Com a rede Fabric em outro diretório: `FABRIC_NETWORK_DIR=<dir>/backend/network`.

## Riscos conhecidos (revisão da Fatia 1)
- Bloqueio de login por conta (5 falhas, 15 min): qualquer pessoa que alcance a API pode bloquear o login de outro usuário conhecido (negação de acesso dirigida). Decisão: aceito nesta fatia por ser um sistema interno em loopback; mitigação por IP/limite global entra na Fatia 5.
- Auditoria sem teto: cada falha de login grava uma linha em `log_auditoria`, inclusive de logins inexistentes, e cada login em andamento ocupa uma thread do pool do libuv durante o scrypt. Sem limite global de taxa, um cliente que alcance a API pode inflar a tabela e saturar o pool. Mitigar na Fatia 5 (rate limit no proxy reverso).
- O handle da wallet tem ociosidade própria (30 min, renovada só ao assinar); a sessão da API é renovada por qualquer requisição. Quando a Fatia 3 expuser assinatura, um 401 `WALLET_SESSAO_INVALIDA` deve encerrar a sessão da API e pedir novo login.
- O SPA guarda o usuário de exibição em localStorage e não chama `sessaoAtual()` ao recarregar: após reinício da API ou expiração, a tela parece logada até a primeira chamada real devolver 401.
- O `BootstrapAdminDid` não exige prova de posse da chave (quem tem o token de serviço do gateway reivindica o bootstrap): rodar o seed antes de expor qualquer outro cliente do gateway.
