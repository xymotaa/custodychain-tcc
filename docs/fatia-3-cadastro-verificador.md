# Fatia 3: cadastro de vestígio e verificador

Autoria: Lucas Barros Mota (2026)

> **Atualização (Fatia 6, ver `fatia-6-*.md`):**
> - **L1:** o `hashVestigio` passou a cobrir também `localColeta` e `dataHoraColeta` (vetores v2). O recorte descrito abaixo (`{ anexoSha256, descricao, lacre, processoId, tipo }`) é o da v1; vestígios ancorados com ele ficam `HASH_DO_VESTIGIO` no verificador novo. `POST /api/vestigios` exige os dois campos.
> - **txId e bloco:** o `txId` por evento vem do índice `AOP` do ledger e o bloco do recibo do gateway; o desvio "o `txId` mostrado vem de `ASSET.criadoEmTx`" e "o número do bloco não é exibido" ficam superados (`eventos[].txId` e `eventos[].bloco` em `/integridade` e na linha do tempo).
> - Divergências novas do verificador desde a Fatia 4: `REMESSA_DIVERGENTE`, `LAUDO_DIVERGENTE`, `SEQUENCIA_DO_LEDGER`, `DESTINACAO_DIVERGENTE` e, na Fatia 6, `LACRE_DIVERGENTE`.

## O que entrega
- **Chaincode** `custodychain`: máquina de estados por ativo, só o necessário ao cadastro (`COLETA_REGISTRAR`) e à verificação (`LerAtivo`, `HistoricoDoAtivo`).
- **Gateway**: `GET /v2/ativos/:assetRef` e `GET /v2/ativos/:assetRef/historico`, com os novos códigos `CC_*` mapeados.
- **API** (Express, mesmas camadas das Fatias 1 e 2): processos, vestígios, linha do tempo, anexos e o **verificador**, que compara o MySQL com o **ledger**.
- **Banco**: migration `006` (tipos de vestígio do formulário e três processos sintéticos).
- **`./custody.sh`**: `simular-adulteracao <RE>`, `restaurar-adulteracao <RE>` e `deploy-cc` capaz de **upgrade**.
- **Frontend** (`VITE_DATA_MODE=api`): consulta e cadastro de vestígio, linha do tempo e verificador; o modo mock continua intacto.

## O que vai ao ledger (RN15/RNF17)
Somente identificadores opacos, DIDs e hashes. **Nenhum** texto de caso: descrição, número do lacre, local, método, intercorrência, login ou nome.

`COLETA_REGISTRAR` tem payload de **esquema fechado** (campo fora da lista é recusado com `CC_PAYLOAD_INVALIDO`):

| Campo | Conteúdo |
|---|---|
| `assetRef` | uuid minúsculo gerado pela API (opaco; é a chave do ativo) |
| `hashVestigio` | SHA-256 (hex) do JSON canônico dos campos do vestígio (abaixo) |
| `anexoSha256` | opcional; SHA-256 do arquivo anexado |
| `credencialId` | `urn:uuid` da VC de permissão do signatário |

Estado gravado pelo chaincode (todas as chaves são por ativo; **nenhuma chave global** é escrita por operação, então coletas simultâneas não conflitam no MVCC):
- `SOP~operationId`: a operação assinada (como já existia);
- `ASSET~assetRef`: `{ assetRef, estado: "Coletado", custodianDid, hashVestigio, anexoSha256?, seq, ultimoOperationHash, criadoEm, criadoEmTx }`;
- `AOP~assetRef~<seq com 10 dígitos>`: índice que aponta para a operação (`operationId`, `operationHashSha256`, `signerDid`, `estadoApos`). `HistoricoDoAtivo` devolve esta linha do tempo **do ledger**, em ordem de `seq`.

### Regras de `COLETA_REGISTRAR`
- RN17: exige VC de permissão **vigente** do signatário (existe, é dele, não revogada, não expirada), de perfil `COLETOR` ou `CUSTODIA` (matriz de `frontend/src/lib/policy.js`: `cadastrar`), e o método do DID tem de ser coerente com o perfil (`delegate` / `custodian`). Sem permissão: `CC_NAO_AUTORIZADO`; revogada ou expirada: `CC_CREDENCIAL_INVALIDA`.
- `assetRef` ainda inexistente (`CC_ATIVO_JA_EXISTE`); estado inicial `Coletado`; custodiante = signatário.
- Idempotência por `operationId`: mesmo id e mesmo hash canônico devolve o mesmo resultado **sem escrever nada**; mesmo id com payload diferente é `CC_CONFLITO_IDEMPOTENCIA`; envelope expirado é rejeitado; o reenvio depois de rotação de chave continua idempotente (não consulta a chave atual do DID).
- Só `Org1MSP` escreve; sem `Date`, aleatoriedade ou `deleteState`.
- Códigos novos em `backend/contracts/chaincode-error-codes.json`: `CC_PAYLOAD_INVALIDO` (400), `CC_CREDENCIAL_INVALIDA` (403), `CC_ATIVO_NAO_ENCONTRADO` (404), `CC_ATIVO_JA_EXISTE` (409).

## hashVestigio
`hashVestigio = SHA-256( JSON canônico c14n-v1 de { anexoSha256, descricao, lacre, processoId, tipo } )`, com texto aparado, `processoId` em string e `anexoSha256 = null` sem anexo. O número do lacre está **dentro** do hash e **não** vai isolado ao ledger (decisão D8).

- Backend: `backend/api/src/domain/hashVestigio.js`. Frontend: `dadosAncoraveis` + `sha256DeObjeto` (`frontend/src/lib/domain/vestigio.js`, `crypto/hash.js`), inalterados.
- Vetores compartilhados em `backend/contracts/vestigio-hash-vectors.json` (o vetor `signed-operation-v1-vectors.json` não foi tocado): testados no backend e no frontend.
- A API **nunca confia** no hash do navegador: recalcula e responde `422 HASH_DIVERGENTE` se divergir.

## Cadastro assíncrono (D9)
`POST /api/vestigios` (perfis `central` e `coletor`) responde **202** `{ operationId, vestigio }`:
1. valida, recalcula o `hashVestigio`, confere processo, tipo, anexo enviado e VC vigente do usuário;
2. a wallet assina `COLETA_REGISTRAR` com a sessão do usuário (b2);
3. **TX1**: vestígio "de intenção" (`estado = Reconhecido`, `ancoragem = PENDENTE`, sem custodiante) + lacre + anexo + linha `PENDENTE` em `registro_ledger` com os bytes exatos do envelope + auditoria encadeada;
4. o worker publica; **TX2** (só na confirmação): `estado = Coletado`, `ancoragem = ANCORADO`, custodiante = autor + auditoria.

Falha definitiva do ledger (`CC_*`) ou assinatura expirada: a operação vira `FALHA`, a `ancoragem` do vestígio vira `FALHA` e o **estado de domínio não muda**. Falha transitória: a outbox repete os mesmos bytes.

Rótulos gerados no servidor: **RE** `RE-AAAA-NNNN` (maior número do ano + 1; a unicidade é do `UNIQUE`, quem perde a corrida tenta de novo, até 10 vezes); **RC** `RC-AAAA-PPP` derivado do id do processo (sem corrida). Lacre repetido: `409 LACRE_EM_USO` (a transação inteira é desfeita).

## Anexos
`PUT /api/anexos/:sha256` (corpo bruto `application/octet-stream`, mesmos perfis do cadastro):
- o **servidor** recalcula o SHA-256 e recusa divergência (`422`); vazio é `400`; acima do limite é `413` (padrão 25 MB; `ANEXO_LIMITE_MB`);
- grava em `backend/api/data/anexos/<sha256>` (gitignored; variável opcional `ANEXOS_DIR`), diretório `0700`, arquivo `0400`, **imutável**: arquivo temporário completo e sincronizado, depois `link()` (que nunca sobrescreve; `rename` sobrescreveria). Arquivo existente com conteúdo que não confere com o nome é `409 ANEXO_INCONSISTENTE` e não é tocado;
- o nome em disco é o SHA-256 (hex). O nome original é sanitizado (ASCII, sem espaços nem separadores de caminho; documento v3.0, seção 13.4) e guardado em `anexo.nome_arquivo`;
- o vínculo (`anexo`, `hash_sha256`) nasce no cadastro do vestígio, que confere existência e tamanho.

## Rotas da API
| Rota | Perfis |
|---|---|
| `GET /api/processos`, `GET /api/vestigios`, `GET /api/vestigios/:id`, `GET /api/vestigios/:id/linha-do-tempo` | qualquer usuário autenticado |
| `POST /api/vestigios` (202), `PUT /api/anexos/:sha256` | `central`, `coletor` |
| `GET /api/vestigios/:id/integridade` | `administrador`, `central`, `perito`, `externo` |

A matriz está em `backend/api/src/domain/permissoes.js`; um teste compara **todas** as ações com `frontend/src/lib/policy.js`. Escritas exigem `Content-Type: application/json` (exceto o PUT de anexo), erros saem sem stack e o corpo nunca é logado.

## Verificador (RF37/RF52)
`GET /api/vestigios/:id/integridade` **recalcula a partir do MySQL** o `hashVestigio` e o hash canônico de cada envelope e compara com o que o **ledger** guarda (`ASSET`, `AOP`, `SOP`, lidos pelo gateway). Corrige o defeito do verificador antigo (banco contra banco): se um DBA alterar o MySQL, **mesmo derrubando o trigger**, o hash recalculado deixa de bater com o do ledger.

Resposta (mesmo formato que o mock entrega ao T-11): `{ vestigioId, simulado: false, integro, hashRegistrado, hashRecalculado, eventos: [{ seq, ok }], ancoradoEm, txId }`, mais `situacao` (`VERIFICADO`, `PENDENTE` ou `FALHA`), `ancoragem` e `divergencias`. `hashRegistrado` é o do **ledger**; `txId` e `ancoradoEm` vêm de `ASSET.criadoEmTx` / `criadoEm`.

Divergências detectadas: `HASH_DO_VESTIGIO` (descrição, lacre, tipo, processo ou anexo mudaram), `ESTADO`, `CUSTODIANTE`, `ANEXO_DIVERGENTE`, `ANEXO_ALTERADO` / `ANEXO_AUSENTE` (o arquivo em disco é re-hasheado), `ATIVO_AUSENTE_NO_LEDGER`, `OPERACAO_AUSENTE_NO_LEDGER`, `ENVELOPE_ALTERADO`, `ENVELOPE_ILEGIVEL`, `ASSINATURA_DIVERGENTE`, `OPERACAO_AUSENTE_NO_BANCO`, `ANCORAGEM_INCONSISTENTE`.

As operações são comparadas por **conjunto de `operationId`** (mesmo snapshot do MySQL), não por contagem:
- toda operação do histórico do ledger (`AOP`) precisa ter uma linha de `registro_ledger` do vestígio, em qualquer estado; senão `OPERACAO_AUSENTE_NO_BANCO` (ex.: linha apagada por um DBA com o ledger intacto);
- toda linha `PUBLICADO` precisa estar no ledger; senão `OPERACAO_AUSENTE_NO_LEDGER`;
- linhas `PENDENTE`/`PROCESSANDO` podem ou não estar no ledger (a confirmação pode ter ocorrido sem a TX2 terminar) e **não** são divergência;
- vestígio `ANCORADO` sem nenhuma linha `PUBLICADO` também consulta o ledger.

**Ledger indisponível não é "Íntegro"**: a rota responde `503 LEDGER_INDISPONIVEL` e a tela mostra o erro. Vestígio ainda não confirmado devolve `situacao = PENDENTE` (a tela mostra "Ancoragem pendente", nunca "Divergente").

## `./custody.sh simular-adulteracao <RE>` e `restaurar-adulteracao <RE>`
Demonstração para a banca. O botão "Simular adulteração do banco" **não existe** no modo api (capacidade `suportaSimularAdulteracao` do data layer): a adulteração é feita fora do navegador.

- Pede para **digitar o próprio RE**; sem a confirmação (ou com RE diferente) recusa e não altera nada. O RE precisa casar `RE-AAAA-NNNN`.
- Usa o papel DDL do `.env` (lido pelo Node, nunca impresso nem em argv) e só opera no banco do projeto (`MYSQL_DATABASE`), só na tabela `vestigio` e só no trigger `trg_vestigio_bu`.
- Mecanismo determinístico: com `LOCK TABLES vestigio WRITE` (a aplicação não escreve em `vestigio` durante a janela), `DROP TRIGGER`; `UPDATE` de **uma linha** acrescentando o sufixo ` [ADULTERADO DIRETAMENTE NO BANCO]` à descrição; **recria o trigger num `finally`** e destrava. A definição do trigger vem **da migration vigente** (`002_protecao_rn03.sql`, lida em tempo de execução; não há cópia do SQL no script). Um `trap` do shell roda `adulteracao.js proteger`.
- **Recriação automática da proteção RN03**: se o processo for morto à força (kill -9, queda de energia) entre o `DROP` e o `CREATE`, `./custody.sh up` roda `proteger` depois das migrations e informa numa linha (`RN03 do vestígio: Trigger trg_vestigio_bu recriado.` ou `íntegro.`); é idempotente (trigger presente = no-op). `./custody.sh status` imprime `AVISO` se o trigger estiver ausente, sem alterar nada.
- `restaurar-adulteracao` remove exatamente esse sufixo (mesma dança) e permite repetir o ensaio. A adulteração é um sufixo fixo, então não há estado a guardar.
- Nunca apaga dado; nunca toca em outro banco, contêiner ou rede.

## `./custody.sh deploy-cc` (upgrade do chaincode)
Detecta a definição commitada em `mychannel` (`peer lifecycle chaincode querycommitted`):
- nenhuma: sequência 1;
- mesma versão: **nada a fazer**;
- versão diferente: **upgrade** com sequência = commitada + 1 e versão `<CC_VERSION|1.0>-<hash12 do código>` (o hash cobre `index.js`, `package*.json` e `lib/`). Rodar de novo sem mudar o código não reimplanta.

Se `querycommitted` falhar, o comando classifica a saída: só a frase `namespace custodychain is not defined` (chaincode sem definição, primeira instalação) vale como "não commitado" (sequência 1). Qualquer outro erro (peer fora do ar, TLS, canal) **aborta** com mensagem em português, sem implantar. Suposição documentada: a frase vem do binário `backend/bin/peer` (Fabric 2.x); o prefixo exato do erro varia com a versão.

Usa só `./network.sh deployCC` (sem `network.sh down`, `prune` ou filtros globais). `CC_VERSION` + `CC_SEQUENCE` informados juntos forçam uma implantação manual. O upgrade troca só o código: DIDs, VCs e operações já gravados permanecem.

## Validação automatizada (sem tocar nos serviços reais)
```
cd backend/shared && npm test
cd backend/wallet && npm test
cd backend/gateway && npm test
cd backend/chaincode-custodychain && npm test
cd backend/api && npm test                                          # fakes + pilha real em processo (wallet, gateway e chaincode reais)
cd backend/api && CCTCC_TEST_DB=1 node --env-file=../.env --test    # + MySQL descartável custodychain_test
cd frontend && npm test && npm run build && VITE_DATA_MODE=api npm run build
```

## Validação ao vivo (ordem)
Ordem recomendada do upgrade: **primeiro `deploy-cc`, depois `stop` + `up`**. O gateway e a API antigos continuam compatíveis com o chaincode novo (as funções só foram acrescentadas). O cadastro de vestígio só funciona depois do gateway novo **e** do chaincode novo. O nome do chaincode é o mesmo (`custodychain`), então DIDs e VCs são preservados.

1. **Upgrade do chaincode** (Fabric no ar; o ledger preserva DIDs e VCs):
   ```
   ./custody.sh deploy-cc
   ```
   Deve mostrar `Atualizando custodychain ... 1.0 (sequência 1) -> 1.0-<hash> (sequência 2)`. Rodar de novo diz "nada a fazer".
2. **Reiniciar com o código novo** (aplica as migrations 005 e 006 e recarrega o gateway, que reconecta ao chaincode novo):
   ```
   ./custody.sh stop
   ./custody.sh up
   ./custody.sh status    # migrations 001 a 006; Outbox PENDENTE=0 FALHA=0
   ```
3. Garanta um usuário **coletor** e um **central** ativos, com a senha provisória já trocada (tela Usuários como admin, ou `npm run e2e:usuarios` da Fatia 2).
4. Frontend: `cd frontend && VITE_DATA_MODE=api npm run dev -- --host` (abrir `http://localhost:5173`).
5. Entre como coletor, **Cadastrar vestígio** (processo, tipo, descrição, lacre e, se quiser, um anexo). A tela espera o ledger (até ~15 s) e mostra o RE (ex.: `RE-2026-0001`) com a linha do tempo.
6. Entre como administrador (ou central), **Verificador**, abra o vestígio: **Íntegro** (hash registrado = hash recalculado, tx do ledger).
7. **Adulteração**: `./custody.sh simular-adulteracao RE-2026-0001` (digite o RE). No Verificador, "Verificar novamente": **Divergente**. Depois `./custody.sh restaurar-adulteracao RE-2026-0001` e "Verificar novamente": **Íntegro**. (Repita à vontade.)
8. **Replay e ledger sem texto de caso** (E2E opt-in; cadastra um vestígio sintético novo, confere Íntegro, o replay idempotente e que descrição, lacre, tipo e login não estão no ledger). Senhas não vão para argumentos nem histórico:
   ```
   cd backend/api
   read -rs -p 'Senha do admin: ' CCTCC_E2E_SENHA; echo
   read -rs -p 'Senha do coletor: ' CCTCC_E2E_COLETOR_SENHA; echo
   export CCTCC_E2E_SENHA CCTCC_E2E_COLETOR_SENHA
   CCTCC_E2E_LOGIN=<login-do-admin> CCTCC_E2E_COLETOR_LOGIN=<login-do-coletor> npm run e2e:vestigios
   unset CCTCC_E2E_SENHA CCTCC_E2E_COLETOR_SENHA
   ```
   Para inspecionar o ledger à mão: `npm run --silent gateway:get -- /v2/ativos/<assetRef>` e `.../historico` (o teste imprime o `assetRef`).
9. **Derrubar o gateway no meio do cadastro** (`kill "$(cat backend/run/gateway.pid)"`, cadastrar, `./custody.sh up`): o vestígio aparece como "Ancoragem pendente" e a outbox conclui sozinha em até 10 minutos (depois, `FALHA/EXPIRADA`).

## Desvios do documento v3.0 que esta fatia cria
- **D8 (sealHash):** não há `sealHash` isolado no ledger. O número do lacre fica só no MySQL e está coberto pelo `hashVestigio`; a conferência de lacre virá como booleano assinado `lacreConfere` na Fatia 4. Substitui o default registrado no `claude.md` ("no ledger vai o `sealHash`").
- **Verificador:** compara o MySQL com o **ledger** (ASSET/AOP/SOP), não com o próprio banco; a linha do tempo do verificador tem origem no MySQL e cada item é marcado como confirmado ou não pelo ledger (RF15/RF53).
- **Binário:** o anexo fica no servidor (`data/anexos/<sha256>`), não em IPFS; só o hash vai ao ledger.
- **Processos:** o sistema ainda não tem tela de processos; a migration `006` semeia três processos **sintéticos** (pseudônimos "Caso Ipê/Jatobá/Buriti"). Número real de processo não vai ao ledger nem à tela.
- **Tipos de vestígio:** sete rótulos novos em `tipo_vestigio` (os do formulário T-03); o rótulo (`descricao`) entra no hash.
- **Identificador de transação:** o `txId` mostrado vem de `ASSET.criadoEmTx` (gravado pelo chaincode), não de `registro_ledger.tx_hash` (o gateway não devolve o id da transação). O número do bloco não é exibido.
- **Estado inicial:** o ledger registra `Coletado` direto (o mock grava `Reconhecido → Coletado` num só evento "cadastro", com o mesmo efeito).

## Riscos conhecidos e decisões
- **Lacre consumido por falha:** `lacre.numero` é `UNIQUE` e imutável. Se a ancoragem de um cadastro falhar definitivamente, o vestígio fica `FALHA` e **o número do lacre não pode ser reutilizado** (novo cadastro dá `LACRE_EM_USO`). Requer ajuste administrativo; não há tela para isso.
- **Operações genéricas sem política:** as demais operações da lista do chaincode (remessa, recebimento, perícia, laudo...) continuam aceitas pela `RegistrarOperacaoAssinadaV1` genérica (comportamento da Fatia 1) e **ainda não** têm esquema fechado de payload nem máquina de estados. Isso entra na Fatia 4; até lá o RN15 só está garantido para `COLETA_REGISTRAR`.
- **Escrita no ledger sem leitura de estado:** `LerAtivo` e `HistoricoDoAtivo` são leituras (`evaluate`); não há bloco/tx na resposta além de `criadoEmTx`.
- **Janela da simulação:** entre o `DROP TRIGGER` e o `CREATE TRIGGER` (milissegundos, sob `LOCK TABLES`) a tabela `vestigio` não tem a proteção; se o processo for morto nesse intervalo, `./custody.sh simular-adulteracao <RE>` (trap) ou `node scripts/adulteracao.js proteger` recria o trigger a partir de `backend/run/`. Em último caso, execute à mão o `CREATE TRIGGER` salvo em `backend/run/trigger-trg_vestigio_bu.<banco>.sql` com o usuário de DDL.
- **Assinatura de 10 minutos:** como nas outras fatias, a operação parada por mais de 10 minutos vira `FALHA/EXPIRADA`.
- **Testes de UI:** o frontend não tem testes de componentes Svelte; as telas T-02/T-03/T-11 foram verificadas por build (mock e api) e pelos testes do data layer. A validação visual é a do passo 5 a 7.
