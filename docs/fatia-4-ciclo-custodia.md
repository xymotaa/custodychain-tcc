# Fatia 4: ciclo de custódia

Autoria: Lucas Barros Mota (2026)

> **Atualização (Fatia 6, ver `fatia-6-*.md`):**
> - **S1:** em `REMESSA_RECEBER`, a custódia comprometida persiste (`estadoAnterior === CustodiaComprometida` mantém `CustodiaComprometida` mesmo com `lacreConfere = true`).
> - **R1 (substitui "o laudo rompe o lacre"):** `PERICIA_INICIAR` passa a ter `justificativaHash` e **rompe o lacre** (`lacreRompido: true`); o laudo não rompe mais. Nova operação `LACRE_RESSELAR` (Perito, vestígio Periciado com lacre rompido, `hashLacre`). `REMESSA_CRIAR` e `GUARDA_REGISTRAR` recusam com `CC_LACRE_ROMPIDO` (409) até a reselagem. A conferência de lacre usa o lacre **vigente**; o `hashVestigio` continua usando o do cadastro. Os "Riscos" sobre lacre depois do laudo e a ausência de substituição de lacre ficam superados.
> - **T-09:** iniciar perícia, emitir laudo (e nova versão) e devolver saíram da T-11 para a tela `/pericia`; a T-11 mantém "Armazenar".

## O que entrega
- **Chaincode** `custodychain`: política de domínio do ciclo (`lib/politicaDeCustodia.js`) com seis operações novas (`REMESSA_CRIAR`, `REMESSA_RECEBER`, `REMESSA_RECUSAR`, `PERICIA_INICIAR`, `LAUDO_EMITIR`, `GUARDA_REGISTRAR`), além da `COLETA_REGISTRAR`. Fecha a lacuna da Fatia 3: **operação sem política é recusada** (`CC_OPERACAO_DESCONHECIDA`).
- **Gateway**: recusa o nome de operação desconhecido antes de gastar uma transação (lista em `backend/contracts/operacoes-assinadas.json`, a mesma da política do chaincode) e mapeia por **código** os novos `CC_*`.
- **Banco**: migration `007` (só o que faltava em `movimentacao`). Nenhuma migration anterior foi editada.
- **API**: `POST /api/vestigios/:id/eventos` (202) para transferir, receber, recusar, iniciar perícia, emitir laudo e armazenar; `GET /api/destinatarios`; a linha do tempo e o verificador passam a cobrir os novos eventos.
- **Frontend** (`VITE_DATA_MODE=api`): `registrarEvento` e `listarDestinatarios` no `httpAdapter.js` (o 202 fica escondido pelo polling de `GET /api/operacoes/:id`); estados e mock refletem a decisão D2.

## Decisões aplicadas (aprovadas, não reabertas)
b2 (wallet custodial), identidade Fabric única Org1, D9 (outbox, 202 e estado de domínio só depois da confirmação do ledger), RN03 no banco, RN15/RNF17, D8, RN16 a RN21, RN08, RN05, RN13 e **D2**.

**D2 (art. 158-F do CPP):** a transferência passa a partir também de `Recebido`, `Periciado` e `CustodiaComprometida`, e a recusa volta ao `estadoAnterior`. Isso resolve a pendência "Periciado não chega a Armazenado": o Perito devolve à Central, que recebe e armazena. Tabela de transições (a mesma em frontend, API e chaincode; testes de paridade comparam as três):

| De | Para |
|---|---|
| Reconhecido | Coletado |
| Coletado | EmTransporte |
| EmTransporte | Recebido, CustodiaComprometida (recusa: volta ao `estadoAnterior`) |
| Recebido | EmPericia, Armazenado, **EmTransporte** |
| EmPericia | Periciado |
| Periciado | Armazenado, **EmTransporte** |
| CustodiaComprometida | Armazenado, **EmTransporte** |
| Armazenado | Descartado (Fatia 5) |

## O que vai ao ledger (RN15/RNF17)
Somente identificadores opacos, DIDs, hashes, booleanos e inteiros. **Nenhum** texto de caso, de lacre, de justificativa, de laudo, login ou nome. Todo payload tem **esquema fechado**: campo fora da lista, ausente ou de formato errado é `CC_PAYLOAD_INVALIDO`. `credencialId` é a VC de permissão do signatário em todas.

| Operação | Perfis da VC | Payload (além de `assetRef` e `credencialId`) | Efeito |
|---|---|---|---|
| `COLETA_REGISTRAR` | COLETOR, CUSTODIA | `hashVestigio`, `anexoSha256?` | cria o ativo em `Coletado` |
| `REMESSA_CRIAR` | COLETOR, CUSTODIA, PERITO | `destinoDid`, `destinoCredencialId` | custodiante atual; origem ∈ {Coletado, Recebido, Periciado, CustodiaComprometida}; grava `transferenciaPendente {destinoDid, remessaOperationId, criadaPor, estadoAnterior}` e vai a `EmTransporte` |
| `REMESSA_RECEBER` | CUSTODIA, PERITO | `remessaOperationId`, `lacreConfere` (booleano) | só o destino da remessa, e não quem a criou (RN16); `true` vai a `Recebido`, `false` a `CustodiaComprometida` (RN21); custodiante = destino |
| `REMESSA_RECUSAR` | CUSTODIA, PERITO | `remessaOperationId`, `justificativaHash` | só o destino; volta ao `estadoAnterior` com a custódia de quem remeteu (RN19) |
| `PERICIA_INICIAR` | PERITO | (nenhum) | custodiante; `Recebido` vai a `EmPericia` |
| `LAUDO_EMITIR` | PERITO | `hashLaudo`, `hashVestigios`, `laudoVersao`, `laudoAnteriorHash?` | custodiante; `EmPericia` vai a `Periciado`; guarda `laudoVersao` e `hashLaudo` no ativo |
| `GUARDA_REGISTRAR` | CUSTODIA | (nenhum) | custodiante; Recebido, Periciado ou CustodiaComprometida vai a `Armazenado` |

Em todas: `seq` incrementa, `ultimoOperationHash` encadeia, o índice `AOP~assetRef~<seq>` é gravado, a idempotência é por `operationId` (mesmo id e hash devolve o mesmo resultado sem escrever; mesmo id com payload diferente é `CC_CONFLITO_IDEMPOTENCIA`; envelope expirado é rejeitado; o replay depois da rotação de chave não consulta a chave atual), RN17 vale para o signatário (VC existente, dele, não revogada, não expirada, método do DID coerente com o perfil) e para o **destinatário** da remessa. Só `Org1MSP` escreve; sem `Date`, aleatoriedade ou `deleteState`; nenhuma chave global por operação (sem MVCC entre ativos).

Códigos novos (`backend/contracts/chaincode-error-codes.json`): `CC_OPERACAO_DESCONHECIDA` 400, `CC_DESTINO_INVALIDO` 400, `CC_NAO_E_CUSTODIANTE` 403, `CC_NAO_E_DESTINATARIO` 403, `CC_RN16_MESMO_ATOR` 403, `CC_REMESSA_INEXISTENTE` 404, `CC_TRANSICAO_INVALIDA` 409, `CC_LAUDO_VERSAO_INVALIDA` 409, `CC_LAUDO_VINCULO_INVALIDO` 409.

### Laudo (RN05/RN13)
- `hashLaudo` = SHA-256 do texto aparado. `hashVestigios` = SHA-256 do JSON canônico de `{ hashesVestigio: [hashVestigio] }`; o **chaincode recalcula** com o `hashVestigio` do ativo e recusa se divergir (`CC_LAUDO_VINCULO_INVALIDO`). O servidor calcula o `hashVestigios` a partir do `hashVestigio` **recalculado do MySQL**.
- **Versionamento (forma mais simples coerente com o esquema fechado):** nova versão é outra operação `LAUDO_EMITIR` sobre o ativo já `Periciado` (o estado não muda; é a única "auto-transição", fora da tabela). O ledger exige `laudoVersao` **maior** que a gravada (regressão e repetição são `CC_LAUDO_VERSAO_INVALIDA`) e `laudoAnteriorHash` igual ao hash do laudo vigente (ausente se não há laudo). **Lacunas de versão são aceitas**: um laudo recusado pelo ledger deixa a numeração do banco à frente, e a emissão seguinte usa uma versão maior sem travar. O laudo anterior continua provável: a operação que o emitiu permanece no histórico.
- `LACRE_ROMPER` não existe: o rompimento do lacre está **fundido** ao laudo (a TX2 marca o lacre `ROMPIDO`).

## Banco e API
### Migration `007_ciclo_de_custodia.sql`
`movimentacao` ganha `estado_anterior` (a recusa volta a ele), `remessa_operation_id` (liga a linha à operação do ledger; único) e `lacre_confere`; `situacao` aceita `FALHA` (o ledger recusou a remessa em definitivo). O trigger protege as colunas novas: as duas primeiras são imutáveis e `lacre_confere` é preenchida uma vez (RN03). O CHECK de RN16 (migration 004) continua sendo a última barreira no MySQL.

### TX1 e TX2 por evento
Todo evento: valida (permissão por `policy.js`, custódia, estado pela tabela de transições, RN16) → a wallet assina com a sessão do usuário → **TX1** com o vestígio travado (`SELECT ... FOR UPDATE`): confere que o estado não mudou, devolve **409** (`OPERACAO_EM_ANDAMENTO`) se já houver operação `PENDENTE`/`PROCESSANDO` no vestígio, grava a intenção e a linha `PENDENTE` de `registro_ledger` com os bytes exatos do envelope → 202. A outbox publica e a **TX2** aplica a projeção.

| Evento | TX1 (intenção) | TX2 (só depois da confirmação) |
|---|---|---|
| transferir | `movimentacao` REMESSA `PENDENTE` | vestígio `EmTransporte` (custódia segue com quem remeteu) |
| receber | (só a outbox) | `movimentacao` `ACEITA` + `lacre_confere`; estado `Recebido` ou `CustodiaComprometida`; custodiante = destino |
| recusar | (só a outbox) | `movimentacao` `RECUSADA` + `motivo_recusa`; estado e custodiante voltam ao anterior |
| iniciarPericia | (só a outbox) | `pericia` `EM_EXECUCAO`; `EmPericia` |
| emitirLaudo | `laudo` (conteúdo em LONGTEXT, `hash_laudo`, `hash_vestigios`, versão, `laudo_anterior_id`) | `assinado_em` do laudo (é o que o torna vigente), `pericia` `CONCLUIDA`, lacre `ROMPIDO`, `Periciado` |
| armazenar | (só a outbox) | `armazenamento` `GUARDADO`; `Armazenado` |

Em todas a TX2 também atualiza `etapa_atual`/`fase_atual` (art. 158-B: Coletado 4, EmTransporte 6, Recebido e CustodiaComprometida 7, EmPericia e Periciado 8, Armazenado 9; fase externa até o transporte, interna depois) e grava a auditoria encadeada.

**Falha definitiva do ledger não muda o domínio**: a operação vira `FALHA`; a remessa `PENDENTE` vira `FALHA`; o laudo recusado fica sem `assinado_em` (nunca vigente) e a próxima emissão usa versão maior. `pericia` e `armazenamento` só nascem na TX2 (não há órfão a desfazer sob RN03).

### Conferência de lacre (D8)
A API compara o número digitado com `lacre.numero` do MySQL (sem diferenciar caixa nem espaços nas pontas, como o mock) e gera `lacreConfere`. **O número digitado nunca é persistido, logado, auditado nem enviado ao ledger.** No MySQL fica só o resultado (`movimentacao.lacre_confere`), e na linha do tempo `lacreConferido`.

### Rotas
| Rota | Perfis |
|---|---|
| `POST /api/vestigios/:id/eventos` `{ tipo, ... }` (202) | pela ação: `transferir` = movimentar (Central, Coletor, **Perito**); `receber`/`recusar` = receber (Central, Perito); `iniciarPericia` e `emitirLaudo` = Perito; `armazenar` = Central |
| `GET /api/destinatarios` | quem pode transferir; devolve usuários ativos, com VC vigente, de perfil que recebe, sem o próprio |

Tipos e parâmetros: `transferir {destinoId}`, `receber {lacreInformado}`, `recusar {justificativa}` (mín. 10 caracteres), `iniciarPericia`, `emitirLaudo {conclusao}`, `armazenar`. Parâmetro desconhecido é 400; `autorizarDestinacao` é 501 (Fatia 5). Erros de domínio: 403 `NAO_E_CUSTODIANTE`, `NAO_E_DESTINATARIO`, `RN16_MESMO_ATOR`; 409 `TRANSICAO_INVALIDA`, `OPERACAO_EM_ANDAMENTO`, `ESTADO_MUDOU`, `VESTIGIO_NAO_ANCORADO`; 422 `DESTINO_INVALIDO`. Escritas exigem `Content-Type: application/json`, erros saem sem stack, o corpo nunca é logado, e quem está com `deve_trocar_senha=1` segue bloqueado.

A matriz de `policy.js` mudou em um ponto: **`movimentar` inclui o Perito** (necessário para devolver o vestígio à Central depois do laudo). `policy.js`, `permissoes.js` e o chaincode têm testes de paridade.

### Verificador
Além das garantias da Fatia 3 (conjunto de `operationId`, ledger fora é 503, nunca "Íntegro" por engano), passa a conferir o `ASSET` do ledger contra o MySQL:
- `ESTADO` e `CUSTODIANTE` (como antes, agora para todos os estados);
- `REMESSA_DIVERGENTE`: destino, operação da remessa e estado anterior da remessa em trânsito;
- `LAUDO_DIVERGENTE`: versão e hash do laudo vigente do ledger contra o conteúdo do MySQL (o texto é re-hasheado) e o vínculo `hash_vestigios`;
- `SEQUENCIA_DO_LEDGER`: `seq` contínua e `ultimoOperationHash` igual ao da última operação do histórico.

Se o ledger já aplicou uma operação cuja TX2 ainda não terminou no MySQL, o banco está só **atrasado**: estado, custodiante, remessa e laudo não são comparados até a projeção terminar (as operações seguem conferidas uma a uma).

## Frontend
`httpAdapter.registrarEvento` envia o evento, espera `GET /api/operacoes/:id` e devolve `{ para: <estado novo> }`; `listarDestinatarios` alimenta a tela de Movimentações (o Perito agora a vê, e ela lista vestígios de qualquer estado que transporta). `estados.js` tem a tabela da D2 e `estadoAposRecusa(estadoAnterior)`; o mock guarda `estadoAnterior` na transferência. Nenhum componente ou token novo.

## Validação automatizada (sem tocar nos serviços reais)
```
cd backend/shared && npm test
cd backend/wallet && npm test
cd backend/gateway && npm test
cd backend/chaincode-custodychain && npm test
cd backend/api && npm test                                          # fakes + pilha real em processo (wallet, gateway e chaincode reais)
cd backend/api && CCTCC_TEST_DB=1 node --env-file=../.env --test    # + MySQL descartável custodychain_test (inclui a migration 007)
cd frontend && npm test && npm run build && VITE_DATA_MODE=api npm run build
bash -n custody.sh
```

## Validação ao vivo (ordem)
O chaincode muda (código novo em `lib/`) e há migrations pendentes (005, 006 e 007), então: **primeiro `deploy-cc`, depois `stop` + `up`**.

1. **Upgrade do chaincode**:
   ```
   ./custody.sh deploy-cc
   ```
   A sequência é sempre "commitada + 1": se o chaincode ainda está na sequência 1 (Fatia 3 nunca implantada), um único `deploy-cc` leva direto à **sequência 2** com o código da Fatia 4 (que contém o da 3); se a Fatia 3 já foi implantada (sequência 2), vai para a **3**. DIDs e VCs são preservados. Rodar de novo diz "nada a fazer".
2. **Reiniciar com o código novo** (aplica as migrations pendentes, até a `007`):
   ```
   ./custody.sh stop
   ./custody.sh up
   ./custody.sh status    # migrations 001 a 007; Outbox PENDENTE=0 FALHA=0
   ```
3. Garanta usuários ativos, com a senha provisória já trocada, dos perfis **coletor**, **central** (de preferência duas) e **perito** (tela Usuários como admin).
4. Frontend em modo api (reinicie o Vite com a variável): `cd frontend && VITE_DATA_MODE=api npm run dev -- --host` e abra `http://localhost:5173`.
5. **Roteiro pela tela** (cada passo espera o ledger, até ~15 s):
   1. Coletor: **Cadastrar vestígio** (guarde o número do lacre) e, em **Movimentações**, transfira para a Central.
   2. Central: **Recebimento**, "Conferir e aceitar" com o lacre **errado** em um vestígio (aparece "custódia comprometida") e com o **certo** em outro (Recebido). Em um terceiro, **Recusar** com justificativa: volta ao coletor (Coletado).
   3. Central: **Movimentações**, transfira o vestígio Recebido ao Perito. Perito: **Recebimento** (lacre certo), **Verificador**, abra o vestígio: **Iniciar perícia**, depois **Emitir laudo**.
   4. Perito: **Movimentações**, devolva o Periciado à Central. Central: **Recebimento** e, no **Verificador**, **Armazenar**.
   5. Administrador: **Verificador** em cada vestígio: **Íntegro** (inclusive o de custódia comprometida e o recusado). Com `./custody.sh simular-adulteracao <RE>` o vestígio adulterado fica **Divergente**; `restaurar-adulteracao` volta a Íntegro.
6. **E2E opt-in** (cria 3 usuários sintéticos, ou usa os informados; escreve no ledger e no MySQL reais). Senhas não vão para argumentos nem histórico:
   ```
   cd backend/api
   read -rs -p 'Senha do admin: ' CCTCC_E2E_SENHA; echo
   export CCTCC_E2E_SENHA
   CCTCC_E2E_LOGIN=<login-do-admin> npm run e2e:ciclo
   unset CCTCC_E2E_SENHA
   ```
   Percorre: lacre errado (CustodiaComprometida), ciclo completo até Armazenado com o verificador Íntegro a cada passo, recusa (volta a Coletado) e a inspeção do ledger inteiro sem nenhum texto de caso. Para usar usuários existentes, defina também `CCTCC_E2E_{COLETOR,CENTRAL,PERITO}_LOGIN` e `_SENHA` pelo mesmo método.
7. **Derrubar o gateway no meio de um evento** (`kill "$(cat backend/run/gateway.pid)"`, enviar o evento, `./custody.sh up`): o evento fica pendente (o estado do vestígio não muda) e a outbox conclui sozinha em até 10 minutos (depois, `FALHA/EXPIRADA`).

## Desvios do documento v3.0 que esta fatia cria
- **D2 (decisão do usuário):** a transferência também parte de Recebido, Periciado e CustodiaComprometida, e a recusa volta ao `estadoAnterior` (o documento só previa Coletado -> EmTransporte e recusa para Coletado).
- **`LACRE_ROMPER` fundido ao `LAUDO_EMITIR`:** emitir o laudo rompe o lacre. Não há operação separada nem substituição de lacre. `PERICIA_RECEBER` do documento virou `PERICIA_INICIAR` (a recepção é a `REMESSA_RECEBER`).
- **`lacreConfere` booleano assinado no lugar do `sealHash` (D8):** nenhum hash do número do lacre vai isolado ao ledger; o número do lacre fica só no MySQL e dentro do `hashVestigio`.
- **Operações de amostra cortadas** (`AMOSTRA_FRACIONAR`, `AMOSTRA_UNIFICAR`, `AMOSTRA_CONSUMIR`, `AMOSTRA_EXAURIR`) e `DESTINACAO_*` (Fatia 5): ficam sem política e, portanto, recusadas com `CC_OPERACAO_DESCONHECIDA`.
- **Perito transfere** (`policy.js`, ação `movimentar`), consequência da D2.
- **`REMESSA_CRIAR` leva `destinoCredencialId`** além do `destinoDid`: o chaincode não tem índice de VC por titular (uma varredura de `CRED` seria uma leitura global), então a API informa a VC vigente do destino e o chaincode confere que é dele, de perfil que recebe, vigente, com DID ativo e método coerente.
- `pericia` e `armazenamento` nascem na TX2 (não na TX1) e `movimentacao.situacao` ganhou `FALHA` (migration 007).

## Riscos e limites conhecidos
- **Lacre depois do laudo:** o laudo marca o lacre como `ROMPIDO`, mas não há reaplicação de lacre; as conferências seguintes (devolução à Central) comparam com o mesmo número registrado. Substituição de lacre (`lacre_anterior_id`) é evolução.
- **Laudo:** o conteúdo é só o texto "conclusão" (até 5000 caracteres); PDF/anexo do laudo e a tela dedicada do Perito (T-09) são evolução. A API aceita nova versão com o vestígio `Periciado`, mas a tela de verificação só oferece "Emitir laudo" em `EmPericia`; o mock não versiona laudos.
- **Chave rotacionada no meio de um evento:** uma operação assinada com a chave de antes de uma troca de senha e ainda **não** publicada falha com `CC_NAO_AUTORIZADO` (a chave aposentada perdeu `capabilityInvocation`) e vira `FALHA`; o usuário refaz o evento. O reenvio de uma operação **já** registrada continua idempotente, mesmo depois da rotação (testado no chaincode).
- **Laudos e remessas recusados** deixam linhas sem confirmação no MySQL (RN03 impede apagar): o laudo fica sem `assinado_em` e a remessa em `FALHA`; ambos são ignorados como vigentes.
- A validação ao vivo (Fabric, wallet e gateway reais, MySQL real da aplicação) **não foi feita nesta entrega**: a suíte automatizada usa o chaincode real sobre stub em memória, a pilha real em processo e o banco descartável `custodychain_test`.
