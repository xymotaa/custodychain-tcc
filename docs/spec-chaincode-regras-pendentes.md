# Regras que só a API aplica e o chaincode ainda não conhece

Documento vivo. **Regra:** toda regra de negócio nova que for implementada só na API, no frontend ou no mock, e que o chaincode não imponha, **entra aqui no mesmo dia**. Esta lista é a entrada do próximo `deploy-cc`.

Atualizado em 27/11/2026 (código implementado no mesmo dia, ver "Estado da implementação"). Fonte do desenho: SPEC do `architecture` de 27/11/2026 (cargo como claim `cargo` na credencial de permissão).

## Estado da implementação (27/11/2026): CÓDIGO PRONTO, DEPLOY NÃO FEITO
Implementado em `backend/chaincode-custodychain` e `backend/contracts` e coberto por testes em processo (harness, sem Fabric). **Nada foi implantado nem validado ao vivo**; ver "Restrições do deploy" e a seção G.

| # | Regra | Onde ficou no código |
|---|---|---|
| 1 | Lacre divergente na entrada inicial só permite recusar | `receberRemessa` em `politicaDeCustodia.js`: `estadoAnterior === Coletado` e `!lacreConfere` lança `CC_LACRE_DIVERGENTE_NA_ENTRADA` (409); vindo de outro estado vai a `CustodiaComprometida` como antes |
| 2 | Cargo na credencial | claim `cargo` em `credentialSubject`, assinada pelo admin; `EmitirCredencialPermissaoV2` valida o formato (`^[A-Z_]{3,30}$`) e a coerência com o perfil (`CC_ESCOPO_INVALIDO`) e grava `cargo` no registro CRED; leitura em `cargoDaCredencial` (`lib/regrasDeCargo.js`): campo do registro, senão a claim da VC, `null` se incoerente com o perfil |
| 3 | Determinar: Juiz qualquer tipo; Delegado só `DEVOLUCAO_INTERESSADO`; Agente, MP e Defesa nunca | `exigirCargoDaOperacao` (cargo ausente nega) e `exigirTipoDeDestinacaoDoCargo`; `CC_CARGO_SEM_PERMISSAO` (403) |
| 4 | Revogar: Juiz qualquer; Delegado só a própria | `exigirRevogacaoDoCargo` (`determinanteDid === signerDid`) |
| 5 | Só o MP, entre os Externos, cadastra e encaminha | tabela `cargosPorOperacao` de `COLETA_REGISTRAR` e `REMESSA_CRIAR` |
| 6 | Delegado e MP só enviam à Central | `exigirDestinoDoCargo` em `_exigirDestinoApto`: o perfil do destino sai da **VC do destinatário** (já conferida como do DID informado, vigente e com método de DID coerente), exigindo `CUSTODIA`; `CC_CARGO_SEM_PERMISSAO`. O Agente coletor (COLETOR sem cargo) mantém o comportamento |
| 7 | Operações antigas fechadas | `DESTINACAO_SOLICITAR/APROVAR/RECUSAR` saíram de `OPERACOES` e `EFEITOS` (`CC_OPERACAO_DESCONHECIDA`); `operacoes-assinadas.json` passou de 14 para 11; `destinacaoPendente` e `destinacao.aprovadorDid` antigos continuam legíveis e a pendência antiga ainda bloqueia `DESTINACAO_DETERMINAR` |
| 8 | Guarda no chaincode | tipos `DEPOSITO` e `GUARDA_CONTRAPROVA` determináveis só pelo Juiz; `executarDestinacao` com tipo de guarda exige Armazenado, **mantém o estado**, grava `guardaVigente { tipo, anexoSha256, determinanteDid, executorDid, determinacaoOperationId, encerramentoHash }` e limpa a determinação; uma determinação final depois leva a Descartado como antes. A API continua recusando os dois tipos (400); sem migration nem T-07 |

Contrato único: `backend/contracts/regras-de-cargo.json` (`cargosPorPerfil`, `cargosPorOperacao`, `tiposQueODelegadoDetermina`, `tiposDeGuarda`, `perfisDeDestinoPorCargoRemetente`). O chaincode (`lib/regrasDeCargo.js`) e a API (`cargos.js`, `destinacao.js`, `permissoes.js`) mantêm cópias e os testes as comparam com o arquivo. A API só passou a **emitir** o cargo na VC (`montarCredencialDePermissao`, repassado por `usuarios.assinarEtapas`); suas regras não mudaram.

**Decisão pendente registrada (item 8):** o código segue a recomendação: a contraprova **não** sai de Armazenado para nova perícia nem transporte (`Armazenado → EmTransporte` continua fechado). Se o coorientador decidir que sai, é mudança de `TRANSICOES` no chaincode, na API e no frontend, e ainda **cabe no mesmo deploy** se decidida antes dele; depois do deploy vira novo `deploy-cc`.

**Limites e riscos conhecidos do que foi implementado**
- **VC antiga de Delegado** (sem a claim) é indistinguível da do Agente coletor: perde só a restrição de destino (pode enviar ao Perito) e nega determinar e revogar. Em ambiente novo não existe VC antiga; na rede da demonstração seria preciso reemitir as VCs com cargo.
- **VC antiga de Externo** (sem cargo) nega tudo que depende de cargo (fail-closed): cadastrar, encaminhar, determinar e revogar.
- **Reenvio de operação antiga:** repetir uma operação `DESTINACAO_SOLICITAR/APROVAR/RECUSAR` já gravada agora devolve `CC_OPERACAO_DESCONHECIDA` (o nome é conferido antes do replay). Só afetaria uma retentativa da outbox de registro antigo.
- **Instituição da defesa (OAB ou DPE), tipo do procedimento e vínculo** continuam só na API/MySQL (seção B).
- **Gateway:** lê os códigos novos e a lista de operações dos JSONs; a lista `OPERACOES_EM_VC` própria dele (pré-filtro de escopo da VC) ainda cita as três operações antigas e é só permissiva.
- Testes em processo: chaincode 121, gateway 28, API sem o banco real. **Não** rodados: `CCTCC_TEST_DB=1`, `e2e:*`, Fabric.

## Restrições do deploy
- **Um único deploy** com tudo o que está abaixo (R-19: o chaincode não tem *rollback*).
- **Nunca na rede da demonstração** (decisão D-2 do coorientador). Vai para um **ambiente novo** (VPS limpa ou outra máquina). Numa rede nova o chaincode começa na **sequência 1**, não na 4.
- Só depois da apresentação e depois de o coorientador confirmar o ambiente (R-1).
- O código novo deve continuar compatível com o ledger antigo (sequência 3), para a rede da demonstração poder ser atualizada depois da defesa.

## A. Regras para o chaincode impor

| # | Regra | Decidida por / quando | Onde vale hoje | O chaincode consegue impor? | Precisa de cargo na credencial? |
|---|---|---|---|---|---|
| 1 | Lacre divergente na **entrada inicial** na Central (remessa que saiu de `Coletado`) só permite **recusar**. Recebimentos posteriores seguem como não conformidade (`CustodiaComprometida`). | Rodrigo, 26/11 (D-39) | API (`409 LACRE_DIVERGENTE_NA_ENTRADA`), mock e tela | **Sim**: `estadoAnterior` da remessa já é gravado; recusar `lacreConfere=false` quando for `Coletado`. Erro novo `CC_LACRE_DIVERGENTE_NA_ENTRADA` | não |
| 2 | **Cargo** do usuário: Externo = Juiz, Ministério Público ou Defesa (`ADVOGADO`, instituição `OAB` ou `DPE`); Coletor = Delegado ou sem cargo (Agente coletor) | etapa 1 (decisão do usuário e do Rodrigo) | API (`cargos.js`) | **Só com o cargo na credencial**: hoje todo Externo é `did:legal:judge` e todo Coletor é `did:legal:delegate` | **sim** (claim `cargo` na VC de permissão, assinada pelo admin) |
| 3 | **Determinar destinação**: Juiz em qualquer tipo; Delegado **só `DEVOLUCAO_INTERESSADO`**; MP, Defesa e Agente coletor **nunca** | 25 e 26/11 | API | **Em parte**: o tipo está no payload (Delegado limitado a devolução). Separar Juiz de MP e Defesa exige cargo | sim, para fechar |
| 4 | **Revogar determinação**: Juiz revoga qualquer; Delegado **só a que ele mesmo determinou** | Rodrigo, 26/11 (P-05, D-35) | API (`podeRevogarDeterminacao`) | **Em parte**: `determinanteDid` já está no ledger, então "Coletor só revoga a própria" dá. Externo revogar só se for Juiz exige cargo | sim, para fechar |
| 5 | **Só o MP** (entre os Externos) cadastra a FAV (`COLETA_REGISTRAR`) e encaminha (`REMESSA_CRIAR`); Juiz e Defesa não | etapa 2 | API (`403 CARGO_SEM_PERMISSAO`) | **Não**, sem cargo: o chaincode aceita todo Externo | **sim** |
| 6 | **Delegado e MP só enviam à Central de Custódia**, nunca ao Perito (Delegado > Transporte > Custódia). O Juiz não movimenta | Rodrigo, 27/11 | API (`422 DESTINO_INVALIDO`), mock e tela | **A verificar no SPEC**: `REMESSA_CRIAR` traz o DID do destino; o perfil do destino sai do método do DID. Exige cargo para saber que o remetente é Delegado ou MP | **sim** |
| 7 | **Fechar para escrita** as operações antigas `DESTINACAO_SOLICITAR`, `DESTINACAO_APROVAR` e `DESTINACAO_RECUSAR` (passam a `CC_OPERACAO_DESCONHECIDA`; registros antigos continuam legíveis) | achado do SPEC de 27/11 | a API já não as oferece; **o ledger ainda aceita** e leva o vestígio a Descartado pulando os três atos e o cargo | **Sim** | não |
| 8 | **Depósito e guarda para contraprova**: tipos `DEPOSITO` e `GUARDA_CONTRAPROVA`; só o Juiz determina; a execução **mantém Armazenado** e grava `guardaVigente` em vez de levar a Descartado | Rodrigo, 26/11 (P-06, aberto) | hoje recusados com 400 | **Sim** (cerca de 30 linhas). **Pendente de decisão:** o vestígio precisa sair de Armazenado para nova perícia? Se sim, entra neste deploy | não |

## B. Regras que o chaincode **não** consegue impor (declarar como limite)

| Regra | Por quê |
|---|---|
| Delegado só determina em **inquérito** (PIC e Notícia de Fato não contam) | o tipo do procedimento existe só no MySQL; o ativo não tem processo no ledger |
| **Vínculo** do usuário ao procedimento (RN22) e **consulta registrada** (RN23) | dados só no MySQL |
| Cargo MP **no procedimento vinculado** | depende do vínculo |
| Recusa com ao menos 1 dos 8 motivos; justificativas com tamanho mínimo | o ledger só recebe o **hash**; o texto fica no banco |
| `lacreConfere` calculado corretamente | a API calcula (D8) e o ledger confia no booleano |
| Instituição (OAB ou DPE) | não muda nenhuma regra do ledger |
| **R-08 (11/12/2026): criação do procedimento pelo número** no cadastro do vestígio (`POST /api/processos`, cria ou reaproveita), com a normalização do número (NFC, maiúsculas, espaços; forma canônica CNJ com 20 dígitos; dígito verificador CNJ só como aviso; número livre de 3 a 40 caracteres) e o tipo imutável | o procedimento existe só no MySQL (RN15): o ativo não tem processo no ledger; o `hashVestigio` continua usando o id do procedimento, sem mudança no recorte do hash |
| **R-08: vínculo de criação** (quem é sujeito a vínculo e cria um procedimento ganha, na mesma transação, o vínculo vigente com o termo `TERMO_DE_REGISTRO_DE_PROCEDIMENTO` gravado no armazém por sha256; `concedido_por_id = interveniente_id`, `documento_tipo = 'OUTRO'`) | vínculo e termo são dados só do MySQL e do armazém, como os demais vínculos (RN22) |
| **R-08: recusa sem vínculo** (número já registrado e o sujeito a vínculo sem vínculo vigente: 403 `PROCEDIMENTO_SEM_VINCULO`, sem revelar tipo, nome nem id, com `CONSULTA_EXTERNA_NEGADA` na trilha; nunca vínculo automático sobre procedimento existente) | depende do vínculo, que só existe no MySQL |

## C. Candidatos a entrar no mesmo deploy (precisam de decisão ou de hash novo)

| Item | Situação |
|---|---|
| Descrição textual da não conformidade do lacre, local do rompimento, data e hora do rompimento informadas, matrícula na linha do tempo | não couberam sem **hash novo**; mudam o `hashVestigio` ou um payload |
| Motivo de recusa próprio para "lacre ou embalagem divergente" (P-07) | a API pré-preenche o detalhamento; se o Rodrigo criar o motivo, é lista fechada na API; o ledger só recebe o hash |
| Art. 11 (prazo de 60 dias, devolução à autoridade requisitante), sigilo e vista dos autos, análise destrutiva no laudo | ainda sem regra fechada |
| Perfil de destino do **Perito** (hoje devolve à Central) e do **Agente coletor** (hoje Central ou Perito) | o Rodrigo falou só de Delegado, MP e Juiz: **confirmar se o Agente coletor também só envia à Central** |

## D. O que **não** exige chaincode (não entra no deploy)
- **Laudo por upload de arquivo**: o `hashLaudo` passa a ser o SHA-256 dos bytes do PDF. O chaincode só confere 64 hex, então não muda.
- Regras de tela, tabelas, seletores e paginação.
- Caliper e medição de desempenho.

## E. Efeitos na documentação técnica v4.1 quando o deploy acontecer
- **R-17**: de "só a API conhece o cargo" para **parcialmente mitigado** (restam o tipo do procedimento e o vínculo).
- **R-18**: **mitigado no ledger**.
- **R-19**: permanece; mitigação: o ambiente novo é descartável antes de ser validado.
- **D-39**: passa a dizer que o chaincode impõe a regra.
- Decisões novas a registrar: cargo na credencial, fechamento do fluxo antigo, guarda no ledger, regra do destino único (item 6).
- Quadro de operações: de 14 para 11.

## F. Decisões
Aprovadas pelo usuário em 27/11/2026: (1) cargo como claim na credencial, negando quando ausente; (2) ambiente novo (sequência 1), com o código compatível com o ledger da sequência 3; (3) fechamento das 3 operações antigas; (4) guarda no chaincode neste deploy, sem saída de Armazenado para nova perícia.

Ainda abertas:
1. **Para o Rodrigo ou o orientador:** a contraprova precisa sair de Armazenado para uma nova perícia?
2. **Para o Rodrigo:** o Agente coletor também só envia à Central?

## G. Validação ao vivo (feita pelo usuário, depois do deploy)
Criar Juiz, MP, Defesa (DPE), Delegado, Agente, Central e Perito na T-10 (a VC sai com a claim `cargo`; a API não emite VC de EXTERNO sem cargo); conferir a claim `cargo`; rodar um e2e novo que assina e envia **direto ao gateway**, sem passar pelas regras da API, esperando `CC_CARGO_SEM_PERMISSAO`, `CC_LACRE_DIVERGENTE_NA_ENTRADA` e `CC_OPERACAO_DESCONHECIDA`; percorrer as telas; `verificar-trilha`; verificador externo; `medir:latencia`.

## H. Perícia em item com lacre divergente (R-06, revisão do Rodrigo de 09/12/2026): decidido e implementado no chaincode; implanta na sequência 2 quando o deploy acontecer
Item R-06 de `docs/revisao-rodrigo-09-12-2026.md`; especificação em B11 de `docs/spec-revisao-rodrigo-09-12-2026.md`. Implementado em `backend/chaincode-custodychain/lib/politicaDeCustodia.js`, com testes em `test/pericia-em-custodia-comprometida.test.js`.
- `TRANSICOES[CustodiaComprometida] = [Armazenado, EmTransporte, EmPericia]`. `Armazenado -> EmPericia` e `Periciado -> EmPericia` seguem fechadas (`CC_TRANSICAO_INVALIDA`); abrir a nova perícia depois de `Periciado` (ou de `Armazenado`, contraprova) fica **pendente da resposta do Rodrigo (P-08)** e exigiria outro deploy; R1 (iniciar a perícia rompe o lacre), RN19, D-39 e as regras de cargo não mudam.
- **Marca persistente `custodiaComprometida: true` no ASSET.** `aplicarOperacao` a grava quando o ativo já a tinha, estava em CustodiaComprometida ou passa a ficar nesse estado; nenhum efeito a remove. Sem não conformidade o campo fica ausente (a forma do ativo, e portanto a serialização, não muda).
- `estadoAposRecebimento(estadoAnterior, lacreConfere, jaComprometida = false)`: com a marca, o recebimento volta a CustodiaComprometida mesmo com lacre conferido (a perícia e a reselagem não "lavam" a não conformidade). A recusa da remessa preserva a marca.
- Compatibilidade com o ledger da sequência 1: o ativo antigo sem o campo recebe a marca pela regra derivada na próxima operação (estado CC). Um ativo antigo já fora de CC (Armazenado ou Descartado depois de ter sido CC) não tem como ser derivado e fica sem a marca; o MySQL (`vestigio.custodia_comprometida`) segue sendo a referência para ele.
- Nenhum payload, código de erro, `operacoes-assinadas.json` ou `regras-de-cargo.json` muda. Espelho de `TRANSICOES` e `estadoAposRecebimento` na API (`estadosDoVestigio.js`) e no frontend (`estados.js`): feito na fatia 4b (os três espelhos conferem nos testes de paridade).
- Implantação (09/12/2026): passos, conferência da sequência commitada (deve ser 1 antes; 2 depois) e volta atrás em `docs/implantacao-revisao-rodrigo-09-12-2026.md`. Nenhuma regra nova ficou só na API na Fatia 6: o `./custody.sh backup` é operação de infraestrutura e o encerramento dos procedimentos `SINTETICO-*` (`npm run procedimentos:encerrar-sinteticos`) só muda `processo.situacao` no MySQL; o procedimento não vai ao ledger (RN15), então nada disso entra na fila do chaincode.
