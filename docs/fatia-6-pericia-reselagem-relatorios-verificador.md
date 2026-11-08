# Fatia 6: lacre e perícia (T-09), recibo da transação, relatórios (T-08) e verificador externo

Autoria: Lucas Barros Mota (2026)

Estado: **código pronto e coberto pela suíte automatizada; nada disto foi validado ao vivo** (Fabric, wallet, gateway e MySQL reais). A validação ao vivo (F0b, F0c e F7) fica para uma sessão com o usuário presente; as pendências estão no fim deste arquivo.

## O que entrega
| Item | Resumo |
|---|---|
| **F0a** `L1` | local e instante da coleta entram no `hashVestigio` (vetores v2). `S1`: a custódia comprometida não é "lavada" por uma remessa seguinte. |
| **F1** `txId`, `P1` | o gateway devolve `{operationId, txId, bloco}`; o índice `AOP` do chaincode guarda o `txId`; a outbox drena com N laços concorrentes. |
| **F2** | `./custody.sh verificar-trilha` confere o encadeamento da trilha de auditoria (RN14). |
| **F3** T-09 | tela da Perícia (Recebido, EmPericia, Periciado, laudo e nova versão, devolução) e consulta de laudos (`DP-7`). |
| **F4** `R1` | iniciar a perícia **rompe o lacre**; nova operação `LACRE_RESSELAR`; `CC_LACRE_ROMPIDO`; verificador com `LACRE_DIVERGENTE`. **Não foi cortada** (sem R0). |
| **F5** T-08 | relatório por processo e comprovante por vestígio; PDF pela impressão do navegador. |
| **F6** `V1` | `backend/verificador-externo/verificar.js` (só leituras no peer da Org2), `GET .../pacote-verificacao` e "Conferir arquivo" na T-11. Não foi cortada (sem V0 isolado: a V0 também existe). |

Cortes e não-itens: backup (`DP-9`, `./custody.sh backup` segue como stub que responde "não implementado"), `DP-10` (ver "Lacre consumido"), `DP-11` (`backend/bin` intocado), `DP-12` e a ferramenta de medição `F8` (não implementadas), `DP-14` (sem nós nem altura de bloco na UI).

## F0a: L1 e S1
**L1.** `POST /api/vestigios` exige `localColeta` (texto de 1 a 200 caracteres) e `dataHoraColeta` (ISO 8601 UTC com sufixo `Z`, data real, não futura; tolerância de 1 minuto para o relógio). Ficam nas colunas já existentes (`vestigio.local_coleta`, `vestigio.data_hora_coleta`); **nenhuma migration**. O recorte do hash passou a ser
`dadosAncoraveis = { anexoSha256, dataHoraColeta, descricao, lacre, localColeta, processoId, tipo }`, com o instante normalizado para `toISOString()` (milissegundos) nos dois lados. Vetores v2 em `backend/contracts/vestigio-hash-vectors.json`, testados no backend e no frontend (`vetores.test.js`). Local e instante **não vão ao ledger** (só o hash). A T-03 ganhou os dois campos.
Consequência: **vestígios ancorados antes da L1 não reproduzem o hash novo** (o verificador os aponta `HASH_DO_VESTIGIO`; no MySQL as colunas são nulas). O reset planejado na F0b resolve; não há migração de dados.

**S1.** Em `REMESSA_RECEBER`: `estado = (estadoAnterior === CustodiaComprometida || !lacreConfere) ? CustodiaComprometida : Recebido`. Implementado como `estadoAposRecebimento` em quatro lugares (chaincode `politicaDeCustodia.js`, API `estadosDoVestigio.js`, frontend `estados.js` e o mock que o usa), com teste de paridade em `paridade-custodia.test.js`.

## F1: recibo da transação (`txId`, bloco) e P1
- **Gateway** (`C1`): `POST /v2/operacoes` responde `201 {operationId, txId, bloco}`. `fabric.js` usa `submitAsync` + `getTransactionId()` + `getStatus()`; commit inválido lança `CommitError`, que continua virando 502 transitório (`MVCC_READ_CONFLICT` incluso). Teste: `gateway/test/recibo.test.js`.
- **Chaincode** (`C2`): `RegistrarOperacaoAssinadaV1` lê `ctx.stub.getTxID()` uma vez e o grava em `AOP~assetRef~seq` (campo `txId`). `ASSET.criadoEmTx` continua existindo.
- **API** (`C3`): `outbox.js` grava `registro_ledger.tx_hash` e `bloco` quando o gateway os devolve (campos opcionais, validados). A linha do tempo traz `txId` e `bloco` por evento (do recibo); `/integridade` traz `eventos[].txId` (do **índice do ledger**, a autoridade) e `bloco` (do recibo).
- **Limite:** num reenvio idempotente (TX2 falhou depois de o Fabric confirmar) o recibo guardado é o do reenvio, não o da transação original; o `txId` do ledger (usado no verificador e no comprovante) continua o original.
- **P1:** `OUTBOX_CONCORRENCIA` (padrão 4, de 1 a 8; abaixo do `connectionLimit` do pool) = número de laços de drenagem por ciclo. A reivindicação continua atômica e a ordem por agregado vem da própria consulta (nunca entrega operação com outra aberta antes dela no mesmo agregado). Testes em `outbox.test.js` (paralelismo máximo igual à concorrência, ordem por agregado, laço que falha não derruba os demais).

## F2: `./custody.sh verificar-trilha`
Percorre `log_auditoria` e `auditoria_cabeca` numa transação de leitura (papel da aplicação, só `SELECT`) e confere o encadeamento com `calcularHashDoRegistro` (exportado por `backend/api/src/infra/auditoria.js`; a conferência pura é `verificarTrilha`). Saída: **0** íntegra, **1** ruptura (imprime `id` e `tipo`), **2** não foi possível verificar. Tipos: `hash_anterior`, `hash_registro`, `lacuna_de_id` (ids ausentes **e** cadeia quebrada ali), `cabeca_divergente`.
Decisão: um salto de `id` com a cadeia íntegra **não** é ruptura, e sim aviso (`id_queimado`): o InnoDB consome o `AUTO_INCREMENT` de INSERT desfeito por rollback, então tratá-lo como falha daria falso alarme num sistema saudável; um registro apagado de verdade quebra o encadeamento do seguinte e é acusado. Testado com cadeia sintética em memória (`test/trilha.test.js`); a leitura do MySQL real não foi exercitada.

## F3: Perícia (T-09) e laudos (DP-7)
- **API:** `GET /api/vestigios/:id/laudos` → `{laudos:[{versao, hashLaudo, conteudo, emitidoEm, vigente}]}` (perfis de `verificar`; o Coletor recebe 403) e `GET /api/vestigios/:id` ganha `laudoVigente {versao, hashLaudo, emitidoEm}` (sem o texto).
- **Frontend:** rotas `/pericia` e `/pericia/:id` (ações `iniciarPericia` e `emitirLaudo`, só o Perito), menu "Perícia"; as pendências do Perito apontam para `/pericia`. A T-11 mantém só "Armazenar". A tela percorre Recebido (iniciar), EmPericia (emitir laudo), Periciado (nova versão, reselar, devolver à Central) e lista as versões do laudo com hash e texto sob demanda. Dados: `listarLaudos(vestigioId)` no contrato de `lib/data` (`C4`), no mock (laudos versionados, vestígio Periciado aceita nova versão) e no `httpAdapter`.
- Visual: sem tela nova de design system; reaproveita `Card`, `DataTable`, `Modal`, `HashDisplay` e os tokens do tema (`claude.md`). Não houve revisão visual no navegador (só `npm run build`).

## F4: lacre e reselagem (R1)
Fluxo: **iniciar a perícia rompe o lacre** (o laudo deixou de rompê-lo); o vestígio Periciado só segue (transferir ou armazenar) depois de **resselado**.

| Operação | Perfis | Payload (além de `assetRef` e `credencialId`) | Efeito no ASSET |
|---|---|---|---|
| `PERICIA_INICIAR` | PERITO | `justificativaHash` (SHA-256 do texto aparado) | `Recebido → EmPericia`, `lacreRompido: true` |
| `LACRE_RESSELAR` | PERITO | `hashLacre = SHA-256(c14n-v1 {lacreAnterior, lacreNovo, justificativa})` | só o custodiante, estado `Periciado`, `lacreRompido === true`; grava `hashLacre` e `lacreRompido: false`; **o estado não muda** |

`REMESSA_CRIAR` e `GUARDA_REGISTRAR` recusam com o novo `CC_LACRE_ROMPIDO` (409) se `lacreRompido` (a checagem de transição vem antes). `LACRE_RESSELAR` fora do estado ou com o lacre íntegro dá `CC_TRANSICAO_INVALIDA`. Contratos atualizados: `operacoes-assinadas.json`, `chaincode-error-codes.json`; o gateway e as listas de operações da VC incluem `LACRE_RESSELAR`.

**API.** `iniciarPericia` exige `justificativa` (mín. 10 caracteres; o texto vai a `lacre.justificativa_rompimento` na TX2 e ao `comando_json`, nunca ao ledger). Novo evento `resselar {novoLacre}`: o número novo é **reservado na TX1** como linha de `lacre` com `situacao = 'SUBSTITUIDO'` e `lacre_anterior_id` (o `UNIQUE` dá `409 LACRE_EM_USO`) e só vira `INTACTO` (vigente) na TX2. O **lacre vigente** é o de maior id que não é reserva; é ele que a conferência do recebimento usa. `hashVestigio` continua usando o lacre do **cadastro** (menor id). `transferir` e `armazenar` recusam com `409 LACRE_ROMPIDO`. O vestígio da API traz `lacreRompido`. A linha do tempo mostra `iniciarPericia` com `{lacreRompido: true, justificativa}` e `resselar` sem números de lacre. **Verificador:** `LACRE_DIVERGENTE` quando o MySQL não reproduz o ledger (rompido ou não, presença do `hashLacre` e o próprio `hashLacre` recalculado com os dois números e o motivo do rompimento). **Sem migration 009**: `lacre.situacao` já aceita `SUBSTITUIDO` e o trigger só protege `numero`, `lacre_anterior_id` e afins.

**Frontend.** Mock (`iniciarPericia` com justificativa, `resselar`, `lacreVigente`, `lacreRompido`), `policy.js`/`permissoes.js` (ação `resselar`), T-09 (modais de justificativa e de novo lacre; "Devolver" só com o lacre íntegro) e a T-05 oculta vestígios com lacre rompido.

## F5: Relatórios (T-08)
- Rotas `/relatorios` e `/relatorios/vestigio/:id`; ação `gerarRelatorio` (Administrador, Central, Perito e Externo; paridade `policy.js` x `permissoes.js` testada).
- `relatorioDoProcesso(processoId)` e `comprovanteDoVestigio(vestigioId)` em `lib/data` (`C4`), compostos por `lib/data/relatorios.js` a partir de vestígio, linha do tempo, verificador e laudos (a mesma composição no mock e na API; **nenhuma rota nova no backend**).
- Comprovante: identificação, hash registrado e recalculado, resultado do verificador, carimbo UTC, `txId` e bloco de **cada evento** e laudo vigente. **O número real do processo nunca aparece** (só o pseudônimo) e do laudo saem só a versão, o hash e o instante.
- Relatório do processo: resumo (total, íntegros, divergentes, pendentes, por estado) e tabela por vestígio.
- **PDF:** botão "Imprimir ou salvar em PDF" (`window.print()`) + `@media print` em `app.css` (esconde menu, barra e botões, força o tema claro). Sem dependência nova; sem XML. No mock, `txId`/bloco são simulados (`sim-...`) e tudo leva o selo "Simulado".
- Não houve conferência visual do PDF (a impressão no navegador não foi exercitada).

## F6: verificador externo (V1)
`node backend/verificador-externo/verificar.js --pacote <arq.json> [--anexo <arq>] [--org 2]`. Saída **0** íntegro, **1** divergente (lista os códigos), **2** erro de uso ou de ledger (peer fora do ar não é "divergente").
- **Só lê o ledger**, pelo peer da Org2 (`Org2MSP`, `localhost:9051`, `User1@org2`), com `evaluateTransaction` de `LerAtivo`, `HistoricoDoAtivo`, `ObterOperacaoAssinadaV1` e `ResolverDid`. Reutiliza as bibliotecas do Fabric do gateway (`backend/gateway/node_modules`); não tem dependência própria. Variáveis opcionais: `FABRIC_NETWORK_DIR`, `CHANNEL_NAME`, `CHAINCODE_NAME`, `PEER_ENDPOINT`, `PEER_HOST_ALIAS`, `TLS_CERT_PATH`, `MSP_PATH`.
- Recalcula o `hashVestigio` do pacote e o compara com o ativo; confere a sequência do índice (seq contínua, última operação = `ultimoOperationHash`, estado final), o hash de cada operação, que a operação é deste ativo, e a **assinatura Ed25519** com a chave publicada no DID do signatário; com `--anexo`, o SHA-256 do arquivo. Divergências: `ATIVO_AUSENTE_NO_LEDGER`, `HASH_DO_VESTIGIO`, `ANEXO_DIVERGENTE`, `SEQUENCIA_DO_LEDGER`, `ESTADO_DO_ATIVO`, `OPERACAO_AUSENTE_NO_LEDGER`, `OPERACAO_ALTERADA`, `OPERACAO_DE_OUTRO_ATIVO`, `DID_AUSENTE_NO_LEDGER`, `CHAVE_DO_SIGNATARIO_AUSENTE`, `ASSINATURA_INVALIDA`.
- **API:** `GET /api/vestigios/:id/pacote-verificacao` → `{formato: "custodychain-pacote-v1", assetRef, dadosAncoraveis}` (perfis de `verificar`; **auditada**: `PACOTE_VERIFICACAO_EMITIDO`). O pacote contém texto de caso (descrição, lacre, local), por isso é restrito. O teste da API roda o verificador externo sobre o **chaincode real em memória** com o pacote emitido pela rota.
- **T-11:** card "Conferir arquivo" (`FileInput`): o SHA-256 é calculado no navegador e comparado ao anexo registrado (o arquivo não sai da máquina).
- Limite: o verificador não valida o `hashLacre` (precisa dos textos que só o MySQL tem) nem o estado de revogação do DID/VC na época da assinatura.

## Desvios do documento v3.0 que esta fatia cria (lista para o PDF)
- **D2** (Fatia 4, mantida): a transferência também parte de Recebido, Periciado e CustodiaComprometida.
- **S1:** custódia comprometida é persistente através de remessas seguintes (o documento não prevê o caso).
- **R1:** iniciar a perícia rompe o lacre (e não o laudo), com justificativa; nova operação `LACRE_RESSELAR` e estado `lacreRompido` no ativo; `LACRE_ROMPER` segue inexistente (fundido ao início da perícia). Substitui a Fatia 4 ("o laudo rompe o lacre").
- **V1:** verificador externo próprio (CLI) que confia só no ledger, e pacote de verificação emitido pela API.
- **txId:** o `txId` e o bloco por evento vêm do recibo do gateway e do índice do ledger (substitui "o `txId` mostrado vem de `ASSET.criadoEmTx`" da Fatia 3). A UI não mostra nós nem altura corrente da rede.
- **L1:** o hash do vestígio cobre também o local e o instante da coleta (RF do formulário T-03).
- **P1:** concorrência na outbox (`OUTBOX_CONCORRENCIA`), mantendo ordem por agregado.

## Riscos e limites conhecidos
- **Lacre consumido por falha (DP-10, sem código):** `lacre.numero` é `UNIQUE` e imutável. Cadastro falho (`ancoragem = FALHA`) ou reselagem recusada em definitivo **consomem o número**; é preciso informar **um lacre novo**. Reservas descartadas ficam como `SUBSTITUIDO` e nunca são vigentes. Não há tela de ajuste.
- Vestígios criados antes da L1 e do R1 (ancorados com o hash v1, sem local/instante) ficam Divergentes; o ledger antigo também não tem `txId` nos índices. Reset planejado (F0b).
- Estados ainda pendentes no banco real: migrations 005 a 008 (esta fatia **não** acrescenta migration).
- O mock guarda a base no `localStorage`: depois desta fatia use "Reiniciar demonstração" (a semente mudou: local e data da coleta, justificativa de rompimento).
- Backup (`DP-9`): `./custody.sh backup` continua "não implementado".

## Validação automatizada executada (sem tocar nos serviços reais)
```
cd backend/shared && npm test                 # 15
cd backend/wallet && npm test                 # 28
cd backend/gateway && npm test                # 27 (inclui eslint em pretest)
cd backend/chaincode-custodychain && npm test # 98
cd backend/verificador-externo && npm test    # 15
cd backend/api && npm test                    # 244 (suíte padrão: fakes + pilha real em processo)
cd frontend && npm test                       # 121
cd frontend && npm run build && VITE_DATA_MODE=api npm run build
bash -n custody.sh
```
**Não executados** (escrevem no MySQL ou no ledger reais): `CCTCC_TEST_DB=1 ...`, `npm run e2e:*`. O `test/e2e-ciclo.test.js` foi atualizado para o fluxo novo (justificativa, reselagem, lacre vigente) mas **não foi rodado**; a nova query de vestígios (junções do lacre vigente) e `inserirLacre`/`ativarLacreSubstituto` só foram exercitadas no banco em memória (o mesmo contrato roda no MySQL com `CCTCC_TEST_DB=1`).

## Validação ao vivo (08/11/2026)
Com o ambiente recriado (ver `docs/fatia-7-ambiente-fabric.md`: Fabric 3.1.5, migrations 001 a 008, chaincode `custodychain` sequência 1):
- `CCTCC_TEST_DB=1` na API: 299 testes, 297 passam, 0 falham, 2 ignorados. Inclui o SQL novo do lacre vigente e da reselagem no MySQL real.
- `npm run e2e:ciclo` (wallet, gateway, chaincode e MySQL reais): **6 de 6**.
  - A) lacre errado no recebimento: `CustodiaComprometida` (RN21), seq 3; o número digitado não é guardado.
  - B) lacre certo, perícia (rompe o lacre), laudo, reselagem, devolução à Central e `Armazenado`, seq 11, verificador Íntegro a cada passo.
  - C) recusa: volta a `Coletado` (RN19), seq 3.
  - RN15: nenhum texto de caso, lacre digitado, justificativa, laudo ou login no ledger.
- Correção feita no próprio e2e: depois de trocar a senha provisória o teste reaproveitava o login anterior (`deveTrocarSenha=true`); agora entra de novo com a senha nova.

- **Roteiro pelas telas no modo api** (feito pelo usuário, 08/11/2026): percorrido sem erros nos logs da API, da wallet e do gateway; a outbox foi de PUBLICADO=36 para 62, sem pendências nem falhas. O resultado visual das telas (T-08, T-09 e a impressão em PDF) não foi registrado aqui.
- `./custody.sh verificar-trilha` no MySQL real: "Trilha de auditoria íntegra: 188 registro(s), cadeia e cabeça conferem".
- **Verificador externo (`backend/verificador-externo/verificar.js`) contra o peer da Org2** (`User1@org2`, porta 9051 e TLS, as suposições se confirmaram), com o pacote do `RE-2026-0005` (11 operações, Armazenado, com reselagem), gerado por leitura do MySQL com os mesmos dados da rota `pacote-verificacao`: pacote intacto = ÍNTEGRO (saída 0, hash, cadeia e assinaturas das 11 operações conferem); descrição do pacote alterada = DIVERGENTE `HASH_DO_VESTIGIO` (saída 1); `assetRef` inexistente = DIVERGENTE `ATIVO_AUSENTE_NO_LEDGER` (saída 1); arquivo de pacote ausente = saída 2. A cópia alterada foi feita só no arquivo; banco e ledger não foram tocados.

**Ainda não validado ao vivo:** `e2e:vestigios`; o `--anexo` do verificador externo (pacote sem anexo); a carga da outbox concorrente (P1); a resiliência (gateway derrubado no meio de uma operação).

## Pendências para a validação ao vivo (o que restou)
1. ~~F0b (reset)~~ feito em 08/11/2026.
2. ~~`./custody.sh deploy-cc`~~ feito em 08/11/2026 (o chaincode mudou: S1, `txId` no índice, `PERICIA_INICIAR` com `justificativaHash`, `LACRE_RESSELAR`, `CC_LACRE_ROMPIDO`), depois `./custody.sh stop` e `up` (gateway com recibo; API com P1, L1, R1, T-08, V1). Migrations 005 a 008 ainda por aplicar no banco real.
3. Conferir ao vivo: cadastro com local/data; recibo `txId`/bloco na linha do tempo e no comprovante; ciclo com reselagem e `LACRE_EM_USO`; `./custody.sh verificar-trilha` (saídas 0 e 1; um adulterar controlado no banco de teste); `verificar.js` com o peer da Org2 (TLS, endpoint e identidade `User1@org2`: nomes assumidos do layout de `backend/network`, **não testados**); impressão em PDF do relatório; ensaio do `P1` com carga.
4. Ajustar o `e2e:ciclo` se o ao vivo mostrar diferenças.
