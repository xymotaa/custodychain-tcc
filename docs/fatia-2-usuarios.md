# Fatia 2: usuários, VC de permissão, outbox e troca de senha com rotação de chave

Autoria: Lucas Barros Mota (2026)

> **Atualização (Fatia 6, ver `fatia-6-*.md`):** o worker da outbox agora roda `OUTBOX_CONCORRENCIA` laços de drenagem (padrão 4) em vez de um só; a reivindicação atômica e a ordem por agregado não mudaram. Em operações assinadas, a resposta do gateway traz `txId` e `bloco`, que a TX2 grava em `registro_ledger.tx_hash` e `bloco`.

## O que entrega
- **Outbox genérica** sobre `registro_ledger` (worker no mesmo processo da API, com lease, backoff e expiração).
- **Gestão de usuários no backend** (T-10): `GET /api/usuarios` e `POST /api/usuarios` (somente administrador, RN07).
- **Troca obrigatória de senha com rotação de chave** (D1): `POST /api/sessao/senha`.
- **Wallet**: chave candidata e dupla prova de rotação (rotas internas, sem exportação de chave), correções da revisão da Fatia 1.
- **Frontend** (`VITE_DATA_MODE=api`): `httpAdapter` com `listarUsuarios`, `criarUsuario`, `trocarSenha` e a tela de troca obrigatória.

## Outbox
Fluxo de uma escrita assíncrona:

1. O caso de uso valida, pede a assinatura à wallet e, na **TX1**, grava a linha `PENDENTE` com os **bytes exatos** do corpo assinado (`envelope_json`, LONGTEXT), `hash_canonico`, `comando_json` (dados privados da projeção, só no MySQL), `agregado_id`, `solicitante_id`, `expires_at` e a auditoria. A API responde **202** com os `operationId`.
2. O worker (`setImmediate` após cada enfileiramento e a cada 5 s) **reivindica** uma operação com um único `UPDATE ... ORDER BY id LIMIT 1`: `PENDENTE` com a próxima tentativa vencida, ou `PROCESSANDO` com lease vencido (60 s), sem operação anterior aberta no mesmo agregado. O `lease_token` aleatório identifica quem pode concluí-la. Várias instâncias da API podem coexistir.
3. Publica no gateway na rota do `tipo_envelope` (`DID_REGISTRO`, `DID_ATIVACAO`, `DID_ROTACAO`, `VC_PERMISSAO`, `OPERACAO_ASSINADA`), enviando os bytes gravados sem reserializar.
4. Resultado:

| Resposta do gateway | Efeito |
|---|---|
| sucesso (inclui reenvio idempotente) | **TX2**: projeção + `PUBLICADO` (condicional ao `lease_token`) + auditoria encadeada, em uma transação |
| código `CC_*` do contrato (`backend/contracts/chaincode-error-codes.json`) ou 4xx | `FALHA` com `erro_codigo`/`erro`; **nenhuma** mudança de estado de domínio; operações seguintes do agregado viram `FALHA` (`DEPENDENCIA_FALHOU`) |
| timeout, 5xx, 502 (inclui `MVCC_READ_CONFLICT`), 408/429, `GW_NAO_AUTENTICADO` | volta a `PENDENTE` com backoff exponencial (2 s, 4 s, ... teto 60 s) e jitter de 50% a 100%, **mesmos bytes e mesma chave de idempotência** |
| passou de `expires_at` | `FALHA` com `EXPIRADA` (reassinar sem novo gesto do usuário é proibido) |
| Fabric confirmou e a TX2 falhou | volta a `PENDENTE` (`PROJECAO_FALHOU`); o reenvio recebe resultado idempotente do ledger e conclui a projeção |

A classificação usa o **código** do erro, nunca um trecho de mensagem.

Regras de agregado: o agregado de um usuário é o seu DID. Enquanto houver operação `PENDENTE`/`PROCESSANDO` nele, nova operação responde **409** `OPERACAO_EM_ANDAMENTO`; as operações do agregado são publicadas em ordem de `id`.

`GET /api/operacoes/:operationId` devolve `{ operationId, estado, erro, resultado }` ao solicitante e ao administrador (para os demais, 404). Também é acessível durante a troca de senha pendente.

## Criar usuário (`POST /api/usuarios`, 202)
Corpo: `{ login, nome, perfil, senha }` (`perfil`: `administrador`, `central`, `coletor`, `perito`, `externo`; senha inicial de 12 a 200 caracteres). Só o perfil ADMIN e com sessão de wallet viva.

1. Wallet cria a identidade (chave Ed25519 sob a senha inicial) e assina o **registro do DID** (prova de posse).
2. O admin (sessão viva) assina a **ativação do DID** e a **VC de permissão** do perfil. As três assinaturas são feitas agora (cada uma vale 10 minutos) e publicadas depois, em ordem.
3. TX1: reserva o login (UNIQUE no MySQL), grava as três operações e audita. O usuário fica `GERADO`.
4. Cada confirmação do ledger projeta: chave e `PENDENTE_ATIVACAO`, depois `ATIVA`, depois a VC (`credencial`) e `situacao = ATIVO`.

O DID tem sufixo aleatório (`did:legal:<método>:<32 hex>`), nunca o login. Login de usuário não ativado: 401 genérico ("Usuário ou senha inválidos"). O hash da senha inicial é scrypt no MySQL e `deve_trocar_senha = 1`.

**Retomada.** Se uma etapa falhar ou expirar, o mesmo `POST` (mesmo login, perfil e senha inicial) **retoma**: consulta o ledger, projeta o que ele já confirmou e assina só o que falta (eventos numerados `#2`, `#3`...). Senha diferente: 409 `RETOMADA_SENHA_DIVERGENTE`.

## Troca de senha (`POST /api/sessao/senha`, 202)
Corpo: `{ senhaAtual, novaSenha }`. Nova senha com no mínimo 12 caracteres e diferente da atual; senha atual errada: 403 `SENHA_ATUAL_INCORRETA` (conta no mesmo limitador do login).

1. A wallet gera a **chave candidata** cifrada pela nova senha (tabela `pending_key_rotations`; a chave e a senha antigas seguem valendo).
2. A wallet assina a **dupla prova** (chave antiga e candidata) do comando `CustodyChainDidKeyRotation` (`expectedDocumentVersion` lido do ledger).
3. TX1 grava a operação (com o hash da nova senha em `comando_json`). A outbox publica `rotate-key`.
4. Só na confirmação (TX2): a wallet **promove** a candidata (a antiga vira `RETIRED`, atômico no SQLite; sessões vivas do DID passam a assinar com a chave nova) e o MySQL troca `senha_hash`, `key_id`, `public_key_multibase` e `deve_trocar_senha = 0`.

Falhas parciais: wallet falhou antes da TX1 (nada enfileirado, acesso preservado); gateway falhou (FALHA, estado anterior intacto, dá para tentar de novo); ledger confirmou mas o MySQL ou a promoção na wallet falharam (retomável: o reenvio é idempotente nos três lugares).

Enquanto `deve_trocar_senha = 1`, a sessão só chama `GET /api/sessao`, `POST /api/sessao/senha`, `GET /api/operacoes/:id` e `DELETE /api/sessao` (sair); o resto responde 403 `TROCA_SENHA_OBRIGATORIA`. O admin do `seed` nasce com `deve_trocar_senha = 0`.

## Banco
`005_outbox_e_rotacao_de_chave.sql`: `registro_ledger.solicitante_id` (imutável), `lease_token`, `erro_codigo`; e o trigger de `interveniente` passa a permitir que `key_id`/`public_key_multibase` mudem **juntos** (rotação), nunca para NULL. A chave antiga fica no documento DID do ledger (`RETIRED`) e a troca é auditada.

## Validação automatizada (sem tocar nos serviços reais)
```
cd backend/shared && npm test
cd backend/wallet && npm test
cd backend/gateway && npm test
cd backend/chaincode-custodychain && npm test
cd backend/api && npm test                    # fakes + pilha real em processo (wallet, gateway e chaincode reais)
cd backend/api && CCTCC_TEST_DB=1 node --env-file=../.env --test   # + MySQL descartável custodychain_test
cd frontend && npm test && npm run build && VITE_DATA_MODE=api npm run build
```

## Validação ao vivo (ordem)
1. Reinicie os serviços com o código novo (a API em execução tem o código antigo) e aplique a migration 005:
   ```
   ./custody.sh stop
   ./custody.sh up        # roda npm install + migrate (aplica a 005) e sobe wallet, gateway e API com o worker
   ./custody.sh status    # deve listar a 005 e "Outbox ... PENDENTE=0 FALHA=0"
   ```
2. Frontend contra a API real: `cd frontend && VITE_DATA_MODE=api npm run dev -- --host` (abrir `http://localhost:5173`).
3. Entre como administrador, em **Usuários**, crie um usuário de cada perfil (senha inicial de 12+ caracteres). A tela espera a confirmação do ledger (até ~15 s) e a lista passa a mostrá-lo sem "Ativação pendente".
4. Em outra janela anônima, entre com o usuário novo e a senha inicial: aparece **Definir nova senha**. Troque e confirme que entra no painel; a senha provisória deixa de funcionar.
5. **Derrubar o gateway no meio:**
   ```
   kill "$(cat backend/run/gateway.pid)"           # com o admin logado, antes de criar o usuário
   ```
   Crie um usuário: a tela avisa que a operação segue em andamento; `./custody.sh status` mostra `PENDENTE>0`. Suba o gateway de novo (`./custody.sh up`, que só inicia o que estiver parado) **em menos de 10 minutos**: a outbox conclui sozinha e o usuário passa a ATIVO. Passando de 10 minutos as assinaturas expiram (`FALHA`/`EXPIRADA`): repita o mesmo cadastro (mesma senha inicial) e ele retoma.
6. E2E opt-in (cria central, coletor, perito e externo, troca a senha do perito e confere DID ATIVO + VC válida no ledger). As senhas não vão para argumentos nem histórico:
   ```
   cd backend/api
   read -rs -p 'Senha do admin: ' CCTCC_E2E_SENHA; echo
   read -rs -p 'Senha inicial dos usuarios demo (12+): ' CCTCC_E2E_SENHA_INICIAL; echo
   read -rs -p 'Nova senha do perito (12+, diferente): ' CCTCC_E2E_SENHA_NOVA; echo
   export CCTCC_E2E_SENHA CCTCC_E2E_SENHA_INICIAL CCTCC_E2E_SENHA_NOVA
   CCTCC_E2E_LOGIN=<login-do-admin> npm run e2e:usuarios
   unset CCTCC_E2E_SENHA CCTCC_E2E_SENHA_INICIAL CCTCC_E2E_SENHA_NOVA
   ```
   Pode ser reexecutado: usuário já ativo é reaproveitado e a troca de senha só roda se a senha inicial ainda valer.

## Riscos conhecidos e decisões
- As assinaturas valem 10 minutos (limite da wallet e do chaincode). Operação parada além disso vira `FALHA`; usuário e rotação se refazem. Se o Fabric confirmou e a projeção só falhar até expirar, o ledger fica à frente do MySQL: o `POST /api/usuarios` de retomada reconcilia; uma **rotação** nessa situação responde 409 `IDENTIDADE_DIVERGENTE` e exige conferência manual (a chave ativa do ledger não é a que o MySQL conhece).
- A VC de permissão de uma retomada em que a VC original chegou ao ledger mas não ao MySQL fica órfã (duas VCs válidas para o mesmo titular). Revogação automática de VC órfã não está implementada.
- Criação concorrente do mesmo login: a perdedora recebe 409 depois de já ter criado uma identidade na wallet (chave sem dono, sob DID aleatório; inofensiva, mas fica no `wallet.db`).
- A promoção da chave candidata é uma chamada autenticada só pelo token de serviço da wallet; quem tiver esse token já pode abrir sessões com a senha. Nenhuma rota devolve chave privada.
- `DELETE /api/sessao` (sair) e `GET /api/operacoes/:id` são permitidos com a troca pendente, além das duas rotas pedidas, porque sem eles o usuário não poderia sair nem acompanhar a própria troca.
- `custody.sh stop` também para o MySQL (compose `cctcc`); o `up` o recoloca.
