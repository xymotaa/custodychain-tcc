# Fatia 5a: destinação final, arquivo e endurecimento

Autoria: Lucas Barros Mota (2026)

> **Atualização (Fatia 6, ver `fatia-6-*.md`):** T-08 (relatórios) e T-09 (perícia) foram construídas; o verificador também confere o lacre (`LACRE_DIVERGENTE`). A lista "fora desta fatia" (T-08) fica superada. Backup (`./custody.sh backup`) segue como stub.

## O que entrega
1. **Destinação final (T-07), D3 em duas etapas.** A Central de Custódia **solicita** anexando a decisão judicial; um ator **distinto** com a permissão `autorizar destinação` (a matriz do documento v3.0: **Administrador e Órgão externo**) **aprova ou recusa**. A aprovação leva o vestígio **físico** a `Descartado` (descarte ou restituição). O registro digital é perpétuo (RN11): nada é excluído, nem linha, nem arquivo de anexo, nem o ativo no ledger.
2. **Arquivo (T-06).** Inventário do que está `Armazenado` e busca por hash (do vestígio ou de qualquer anexo), processo, responsável e categoria (RF26 a RF28).
3. **Revogação de VC (RN17) e reset de senha pelo admin**, ambos pela outbox (202), na T-10 e só no modo api.
4. **Gateway só em HTTPS** com certificado de uma CA local do projeto.
5. **Endurecimento do login**: rate limit por IP e agregação da auditoria de usuários inexistentes.
6. **`App.svelte`** (modo api) valida a sessão guardada no navegador ao carregar a página.

Fora desta fatia (**5b**): mover a rede Fabric para este repositório e fixar as versões das imagens. Nada disso foi tocado.

## Decisões aplicadas (aprovadas, não reabertas)
b2, identidade Fabric única Org1, D9 (outbox, 202, estado de domínio só depois da confirmação do ledger, falha definitiva não muda o domínio, 409 por agregado ocupado), RN03 no banco, RN15/RNF17 (só identificadores opacos e hashes no ledger), RN16, RN17, RN20, RN11, D1, **D3 em duas etapas**. Quem tem a permissão de aprovar **não foi alterado**: `policy.js` já dizia Admin e Externo.

## Destinação final
### Chaincode (`lib/politicaDeCustodia.js`, esquema fechado)
| Operação | Perfis da VC | Payload (além de `assetRef` e `credencialId`) | Efeito |
|---|---|---|---|
| `DESTINACAO_SOLICITAR` | CUSTODIA | `tipo` (`DESCARTE` ou `RESTITUICAO`), `autorizacaoAnexoSha256` | custodiante atual, estado `Armazenado`, sem solicitação aberta; grava `destinacaoPendente { solicitanteDid, operationId, tipo, anexoSha256 }`; o estado **não muda** |
| `DESTINACAO_APROVAR` | ADMIN, EXTERNO | `solicitacaoOperationId` | a solicitação existe e está aberta; aprovador **≠ solicitante** (RN16); estado `Descartado`; limpa a pendência e grava `destinacao { tipo, anexoSha256, solicitanteDid, aprovadorDid, solicitacaoOperationId }`; o custodiante permanece |
| `DESTINACAO_RECUSAR` | ADMIN, EXTERNO | `solicitacaoOperationId`, `justificativaHash` | só limpa a pendência, sem mudar o estado; a Central pode solicitar de novo |

Códigos novos (`backend/contracts/chaincode-error-codes.json`): `CC_DESTINACAO_INEXISTENTE` 404 (solicitação inexistente ou já respondida) e `CC_DESTINACAO_PENDENTE` 409 (já há solicitação aberta). Os demais reaproveitados: `CC_RN16_MESMO_ATOR`, `CC_CREDENCIAL_INVALIDA`, `CC_NAO_AUTORIZADO`, `CC_NAO_E_CUSTODIANTE`, `CC_TRANSICAO_INVALIDA`. A lista fechada (`backend/contracts/operacoes-assinadas.json`) ganhou as três operações; testes de paridade comparam a lista com a política, `policy.js` com `permissoes.js` e com os perfis do chaincode.

**RN20, "credencial de magistrado" (interpretação).** O documento fala em credencial de magistrado, mas a matriz de permissões (que não foi mudada) autoriza Administrador e Órgão externo. A regra implementada é: a VC de permissão precisa ser de um dos perfis com `autorizar destinação` e o DID do titular precisa ter o **método `did:legal` do perfil** (`PERFIL.metodo_did`): Administrador `did:legal:admin`, Órgão externo `did:legal:judge`. O DID de quem aprovou fica em `descarte.did_magistrado`. Se a banca exigir um perfil "magistrado" distinto, é novo perfil + nova VC + mudança de matriz (decisão de produto).

### Banco: migration `008_destinacao_final.sql`
Só o que faltava em `descarte`: `situacao` (`PENDENTE` na TX1, `SOLICITADA` quando o ledger confirma, `APROVADA`/`RECUSADA` na resposta, `FALHA` se o ledger recusa a solicitação), `solicitacao_operation_id` (único), `motivo_recusa`, e `did_magistrado` passa a aceitar NULL (só se sabe quem decide na aprovação; depois de preenchido é imutável). O trigger de UPDATE foi recriado (observação, tipo, anexo, solicitante e operação imutáveis); o de DELETE e o CHECK de RN16 (`aprovado_por_id <> solicitado_por_id`, migration 004) continuam. **001 a 007 não foram editadas.**

Correção que acompanha: o "anexo do cadastro" do vestígio (o que entra no `hashVestigio`) passou a ignorar anexos do tipo `AUTORIZACAO`; sem isso, a decisão judicial de um vestígio cadastrado sem anexo viraria o anexo dele e quebraria o hash.

### API
`POST /api/vestigios/:id/eventos` (202, outbox) com os tipos novos:
| Tipo | Quem | Parâmetros |
|---|---|---|
| `solicitarDestinacao` | Central (`solicitarDestinacao`), custodiante, vestígio `Armazenado` | `tipoDestinacao` (`DESCARTE`/`RESTITUICAO`), `anexo {nome, tamanho, sha256}`, `observacao?` (até 2000, só MySQL) |
| `aprovarDestinacao` | Admin ou Externo (`autorizarDestinacao`), ≠ solicitante | nenhum |
| `recusarDestinacao` | idem | `justificativa` (mín. 10 caracteres; o texto fica só no MySQL, ao ledger vai o hash) |

A decisão judicial é enviada antes por `PUT /api/anexos/:sha256` (o servidor recalcula o hash; o arquivo é imutável). Erros de domínio: 403 `NAO_E_CUSTODIANTE`, `RN16_MESMO_ATOR`, `SEM_CREDENCIAL_VIGENTE`; 409 `TRANSICAO_INVALIDA`, `DESTINACAO_PENDENTE`, `DESTINACAO_INEXISTENTE`, `OPERACAO_EM_ANDAMENTO`; 422 `ANEXO_NAO_ENVIADO`, `ANEXO_DIVERGENTE`. O vestígio da API traz `destinacao { id, tipo, situacao, observacao, solicitanteId, anexo }` (só quando o ledger já confirmou).

**Verificador.** Passa a conferir também a destinação contra o ASSET do ledger: `DESTINACAO_DIVERGENTE` (tipo, hash da decisão, solicitante, aprovador e operação da solicitação, tanto da pendente quanto da concluída) e o arquivo da decisão no disco (`ANEXO_ALTERADO`/`ANEXO_AUSENTE`). O estado `Descartado` já era comparado (`ESTADO`). As garantias da Fatia 4 foram mantidas (banco "atrasado" não é adulterado; ledger fora do ar é 503, nunca "Íntegro").

### Frontend
`routes/T07Destinacao.svelte`: três listas em `Card semPadding` + `DataTable` (armazenados sob a custódia de quem pode solicitar, solicitações aguardando resposta, concluídas) e um modal para solicitar (tipo, decisão judicial com SHA-256 calculado no navegador via `HashDisplay`, observação), aprovar e recusar. Rota, menu e `policy.js` seguem o padrão (rota com mais de uma ação: `permiteRota` aceita lista). No mock, a D3 em duas etapas está em `estados`/`mockCore`/`mockAdapter`/`policy` com testes; o `httpAdapter` envia a decisão e espera a outbox (o 202 não aparece). A ação antiga "Autorizar destinação" saiu do Verificador (T-11).

## Arquivo (T-06)
`GET /api/arquivo?hash=&processo=&responsavel=&categoria=&pagina=&limite=` (perfis com `consultarArquivo`: Admin, Central, Perito e Externo; o Coletor não). Só `Armazenado`, mais recente primeiro, página padrão de 20 e teto de 100; todos os filtros são **parâmetros ligados** (curingas do `LIKE` neutralizados). `hash` é exato (64 hex) e casa o hash do vestígio ou o de qualquer anexo dele. `processo` casa **somente o pseudônimo** (o número real do processo não sai por nenhuma tela; pesquisá-lo seria um oráculo que o revelaria a quem só vê o pseudônimo). A resposta traz `categorias` para o filtro e **não** traz o número do lacre. Mock e `httpAdapter` com a mesma forma (`consultarArquivo`); itens do mock levam o selo "Simulado". **Alerta de prazo de guarda: CORTE.**

## Revogação de VC e reset de senha (T-10, modo api)
- `POST /api/usuarios/:id/revogar-permissao` (admin, 202): a sessão do admin assina `CustodyChainCredentialRevocation` e a outbox publica em `/v2/credenciais/:id/revogar`. O usuário **continua autenticado**. Depois da confirmação a projeção marca `credencial.situacao = REVOGADA` e a API passa a barrar com 403 `SEM_CREDENCIAL_VIGENTE`. Se o usuário já tinha uma operação assinada na fila antes da confirmação, o chaincode a recusa com `CC_CREDENCIAL_INVALIDA`, a outbox marca **FALHA** e o domínio não muda (coberto por teste na pilha real). **Proteção:** nunca se revoga a VC do **último administrador ativo** (409 `ULTIMO_ADMIN`; conta administradores ativos com VC vigente). Uma operação por vez por usuário (409 `OPERACAO_EM_ANDAMENTO`).
- `POST /api/usuarios/:id/resetar-senha` `{ senhaProvisoria }` (admin, 202; mín. 12): a **wallet** gera uma chave candidata do titular sob a senha provisória (`/v1/identities/:did/recovery-candidate`, sem exportar chave), o admin assina `CustodyChainDidKeyRecovery` (`/v1/sessions/:handle/sign-recovery`) e a outbox publica em `/v2/dids/:did/recover-key` (`RecuperarChaveDidV2`: a chave antiga fica `COMPROMISED`). Só depois da confirmação, na TX2, a wallet promove a candidata e o MySQL troca `senha_hash` e a chave **juntos**, com `deve_trocar_senha = 1`; as sessões do usuário caem. No login seguinte vale a D1: troca obrigatória, com nova rotação, o que **remove o conhecimento do admin**. Falhas parciais: antes da TX1 nada muda (a candidata sobra na wallet e é substituída no próximo pedido); recusa definitiva do ledger vira FALHA com o estado anterior intacto e o reset pode ser refeito; ledger confirmado e TX2 falha fica `PENDENTE` e a outbox repete (idempotente na wallet e no ledger). A senha nunca é logada, nem vai ao ledger ou ao `comando_json` (só o hash).
- **Limite conhecido (caveat da b2):** entre o reset e a troca de senha pelo usuário, o administrador conhece a senha que abre a chave dele.

## Gateway em HTTPS (RNF03)
- O gateway só escuta em **HTTPS** em `127.0.0.1` (`GATEWAY_TLS_CERT` e `GATEWAY_TLS_KEY` são obrigatórias; sem elas ele não sobe). Continua exigindo o token de serviço.
- `./custody.sh up` gera, **somente se ausentes**, a CA local e o certificado do gateway com `openssl` em `backend/certs/` (gitignored, diretório 0700, chaves 0600, nenhuma impressa; SAN `127.0.0.1` e `localhost`; sem arquivos temporários nem `rm`). Se a CA é nova, o certificado antigo é reemitido por ela. Para renovar: apague `backend/certs/` e rode `up`.
- A API (cliente do gateway) valida o certificado com a CA do projeto (`backend/api/src/infra/fetchHttps.js`, sobre `node:https`): nunca `rejectUnauthorized:false`, nunca `NODE_TLS_REJECT_UNAUTHORIZED=0`. O caminho da CA vai em `GATEWAY_CA_CERT`, que o `up` acrescenta ao `.env` **só se ausente** (valor: caminho, não segredo). `gateway:get` e os E2E usam a mesma configuração. Em `backend/servicos.modelo` entraram só nomes; **espelhe `GATEWAY_CA_CERT=__caminho_da_ca_local__` no `backend/.env.example`**.
- A **wallet continua em HTTP em loopback** com token de serviço (fora do escopo desta fatia).

## Login
- **Rate limit por IP** em `POST /api/sessao`: 30 tentativas (certas ou erradas) por janela de 60 s; acima disso, 429 genérico (`MUITAS_TENTATIVAS`) antes de qualquer consulta. Em memória, sem dependência nova; constantes em `domain/limitadoresDeLogin.js`. Atrás do proxy do Vite todos chegam como `127.0.0.1`, por isso o teto é generoso; o bloqueio por login (5 falhas) continua por baixo. Mensagem genérica e tempo equalizado mantidos.
- **Auditoria de usuário inexistente agregada** por IP e janela de 15 min: a primeira falha vira uma linha (encadeada, RN14) e as demais só somam; ao fim da janela entra **uma** linha `LOGIN_FALHA_AGREGADA` com a contagem (`entidade = sessao`, `registro_id = quantidade`), gravada na falha seguinte do IP ou pela varredura de 60 s da API. Usuário real continua com uma linha por falha.
- **`App.svelte`**: no modo api, ao carregar a página `sessaoAtual()` confirma a sessão com o servidor; 401 limpa a sessão local (volta ao login); falha de rede não derruba. Sem mudança visual e sem efeito no modo mock (`lib/sessaoInicial.js`, com teste).

## Validação automatizada (sem tocar nos serviços reais)
```
cd backend/shared && npm test
cd backend/wallet && npm test
cd backend/gateway && npm test && npx eslint src
cd backend/chaincode-custodychain && npm test
cd backend/api && npm test                                          # fakes + pilha real em processo (wallet, gateway e chaincode reais)
cd backend/api && CCTCC_TEST_DB=1 node --env-file=../.env --test    # + MySQL descartável custodychain_test (inclui a migration 008)
cd frontend && npm test && npm run build && VITE_DATA_MODE=api npm run build
bash -n custody.sh
```

## Validação ao vivo (ordem)
O chaincode muda (política nova), há migrations pendentes (**005 a 008**) e o gateway passa a exigir TLS. Ordem: **primeiro `deploy-cc`, depois `stop` + `up`**.

1. **Upgrade do chaincode** (sequência 1 vai direto para a 2; DIDs, VCs e ativos são preservados):
   ```
   ./custody.sh deploy-cc
   ```
2. **Reiniciar** (gera a CA e o certificado do gateway se faltarem, acrescenta `GATEWAY_CA_CERT` ao `.env`, aplica as migrations):
   ```
   ./custody.sh stop
   ./custody.sh up
   ./custody.sh status    # migrations 001 a 008; "gateway/Fabric" responde pelo HTTPS; Outbox PENDENTE=0 FALHA=0
   ```
   Espelhe a linha `GATEWAY_CA_CERT=__caminho_da_ca_local__` no `backend/.env.example`.
3. **TLS** (a porta do gateway é a de `GATEWAY_PORT`, 3001 por padrão):
   ```
   curl --cacert backend/certs/ca.pem https://127.0.0.1:3001/saude    # {"status":"conectado",...}
   curl http://127.0.0.1:3001/saude                                    # tem de FALHAR (HTTP puro)
   curl https://127.0.0.1:3001/saude                                   # tem de FALHAR (sem a CA: certificado desconhecido)
   cd backend/api && npm run --silent gateway:get -- /v2/governanca/identidades
   ```
4. Frontend em modo api: `cd frontend && VITE_DATA_MODE=api npm run dev -- --host` e abra `http://localhost:5173`.
5. **Destinação em duas etapas (pela tela).** Tenha usuários ativos: coletor, central, perito, **externo** (Órgão externo) e o admin. Leve um vestígio até `Armazenado` pelo roteiro da Fatia 4 (Cadastrar, Movimentações, Recebimento, Armazenar). Depois:
   1. Central: **Destinação**, "Solicitar destinação" no vestígio armazenado: escolha descarte ou restituição, anexe um PDF qualquer (o SHA-256 aparece), observação opcional.
   2. A solicitação aparece em "Solicitações aguardando resposta" **sem botões** para a própria Central (RN16).
   3. Externo (ou Admin): **Destinação**, **Recusar** com justificativa; o vestígio segue `Armazenado`. A Central solicita de novo; o Externo (ou Admin) **Aprova**: o vestígio vai a `Descartado`.
   4. Admin: **Verificador** no vestígio: **Íntegro** depois de solicitar e depois de aprovar. Em `./custody.sh simular-adulteracao <RE>` o vestígio fica Divergente; `restaurar-adulteracao` volta a Íntegro.
6. **Arquivo.** Com um vestígio `Armazenado`: **Arquivo**, busque pelo hash (copie o do vestígio ou o do anexo pelo botão de cópia), pelo processo (pelo pseudônimo, por exemplo "Ipê"; o número real não é pesquisável), pelo responsável e pela categoria; confira a paginação e que o Coletor não vê o item de menu.
7. **Revogar VC (RN17).** Admin: **Usuários**, "Revogar permissão" no coletor. O coletor segue logado, mas ao cadastrar ou transferir recebe "Você não possui credencial de permissão vigente". Conferência no ledger: `npm run --silent gateway:get -- /v2/credenciais/<id da VC>/verificar` devolve `valido: false`. Tentar revogar o único administrador responde 409 (`ULTIMO_ADMIN`). Para ver a **FALHA** com `CC_CREDENCIAL_INVALIDA` na tela é preciso a corrida (a operação já assinada antes da confirmação); ela está provada pelo teste da pilha real.
8. **Resetar senha.** Admin: **Usuários**, "Redefinir senha" (senha provisória com 12+ caracteres) em um usuário com a senha já trocada. O usuário antigo é deslogado; a senha antiga não entra mais; a provisória entra e cai na tela de **troca obrigatória**. `gateway:get -- /v2/dids/<did>` mostra a chave antiga `COMPROMISED` e uma chave nova ativa; depois da troca, outra rotação.
9. **Rate limit.** 31 logins errados seguidos em menos de 1 minuto: do 31º em diante, 429 "Muitas tentativas".
10. **E2E opt-in existente** (`npm run e2e:ciclo`, ver a Fatia 4) continua valendo e agora fala com o gateway por HTTPS.

## O que ficou de fora
- **5b:** mover a rede Fabric para este repositório e fixar as versões das imagens.
- **T-08 Relatórios**, **alerta de prazo de guarda**, **reaplicação de lacre** (evolução registrada na Fatia 4), tela dedicada do Perito (T-09).
- TLS/mTLS na **wallet**; cookie de sessão `Secure` (a API segue em HTTP em loopback atrás do proxy do Vite).

## Desvios do documento v3.0 que esta fatia cria
- **D3 em duas etapas** (solicitar e aprovar/recusar) no lugar de uma autorização única; `DESTINACAO_RECUSAR` acrescentada.
- **"Credencial de magistrado" interpretada** como a VC do perfil que a matriz autoriza (Admin e Externo) com o método `did:legal` do perfil (acima).
- **TLS com CA local do projeto** entre API e gateway, sem mTLS (a autenticação do cliente é o token de serviço).
- **Reset administrativo de senha custodial** (RF02/RNF04 já eram desvio): usa a recuperação administrativa de chave do chaincode; o admin conhece a senha provisória até a troca.
- **Rate limit** por IP e **auditoria agregada** de falhas de usuários inexistentes.
- `Descartado` descreve o vestígio **físico**; o registro digital permanece (RN11).

## Riscos e decisões de produto pendentes
- **Lacre consumido por cadastro com falha definitiva (decisão de produto pendente, NÃO implementado).** O número do lacre é único (`uq_lacre_numero`) e o cadastro grava vestígio e lacre na TX1, antes da confirmação do ledger. Se o ledger recusa o cadastro em definitivo, o vestígio fica `Reconhecido`/`FALHA` e **o número do lacre continua consumido**: tentar de novo com o mesmo lacre dá `LACRE_EM_USO`, e RN03 impede apagar a linha. Opções para decidir: permitir reutilizar o lacre de um cadastro `FALHA` (cria nova linha e marca a antiga como substituída), ou exigir novo lacre físico. Hoje a recusa definitiva do cadastro é rara (assinatura expirada ou VC revogada).
- **Reset de senha:** o admin conhece a senha provisória até a troca; uma operação já assinada com a chave antiga e ainda não publicada falha com `CC_NAO_AUTORIZADO` (a chave perdeu a capacidade) e o usuário refaz.
- **Certificado do gateway:** vale 825 dias e a CA, 10 anos; não há renovação automática (apague `backend/certs/` e rode `up`).
- **Rate limit por IP** é compartilhado por todos os que passam pelo mesmo proxy; o teto de 30 por minuto foi escolhido para não atrapalhar o uso humano.
- **Observação da destinação:** é texto livre do MySQL e a listagem de vestígios (`GET /api/vestigios`, aberta a qualquer usuário autenticado desde a Fatia 3, como a descrição) a devolve em `destinacao.observacao`. Se a banca exigir restrição por perfil, é um ajuste local na API.
- **Arquivo:** o inventário não inclui `Descartado`.
- A validação ao vivo (Fabric, wallet e gateway reais, MySQL real da aplicação, chaincode na sequência 2) **não foi feita nesta entrega**: a suíte automatizada usa o chaincode real sobre stub em memória, a pilha real em processo e o banco descartável `custodychain_test`.
