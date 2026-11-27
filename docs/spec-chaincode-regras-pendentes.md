# Regras que só a API aplica e o chaincode ainda não conhece

Documento vivo. **Regra:** toda regra de negócio nova que for implementada só na API, no frontend ou no mock, e que o chaincode não imponha, **entra aqui no mesmo dia**. Esta lista é a entrada do próximo `deploy-cc`.

Atualizado em 27/11/2026. Fonte do desenho: SPEC do `architecture` de 27/11/2026 (cargo como claim `cargo` na credencial de permissão).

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

## F. Decisões ainda abertas
1. Aprovar o cargo como claim na credencial (negando quando ausente).
2. Aprovar o ambiente novo (VPS) em vez de atualizar a rede da demonstração.
3. Aprovar o fechamento das 3 operações antigas.
4. **Para o Rodrigo ou o orientador:** a contraprova precisa sair de Armazenado para uma nova perícia?
5. **Para o Rodrigo:** o Agente coletor também só envia à Central?

## G. Validação ao vivo (feita pelo usuário, depois do deploy)
Criar Juiz, MP, Defesa (DPE), Delegado, Agente, Central e Perito na T-10; conferir a claim `cargo`; rodar um e2e novo que assina e envia **direto ao gateway**, sem passar pelas regras da API, esperando `CC_CARGO_SEM_PERMISSAO`, `CC_LACRE_DIVERGENTE_NA_ENTRADA` e `CC_OPERACAO_DESCONHECIDA`; percorrer as telas; `verificar-trilha`; verificador externo; `medir:latencia`.
