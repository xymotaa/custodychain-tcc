# Resposta ao Rodrigo: perfis externos (L-6) e SmartBFT (L-7)

Data: 27/11/2026
De: Lucas Barros Mota
Para: Rodrigo
Referência: sua resposta de 27/11/2026 (itens L-6 e L-7) e a documentação técnica v4.1

## L-6. Perfis externos que existem no código (E-01)

Conferido no código (`backend/api/src/domain/cargos.js` e `destinacao.js`). O sistema tem **perfis** (o que o ledger conhece) e **cargos** (regra da API). Os perfis externos ao sistema são o perfil **Externo** e o perfil **Coletor** com cargo.

| Papel jurídico | Perfil no sistema | Cargo | Observação |
|---|---|---|---|
| Magistrado (juiz) | Externo | `JUIZ` | cargo obrigatório |
| Ministério Público | Externo | `MINISTERIO_PUBLICO` | cargo obrigatório |
| Defesa (advogado) | Externo | `ADVOGADO` | instituição opcional: `OAB` ou `DPE` |
| **Defensoria Pública** | Externo | `ADVOGADO` com instituição `DPE` | **não é um cargo separado**: é a Defesa com a instituição DPE |
| Delegado | Coletor | `DELEGADO` | cargo opcional do Coletor |
| Agente coletor | Coletor | sem cargo | |

Os demais perfis (Central de Custódia, Perito, Administrador) não têm cargo.

### O que cada papel pode fazer (regras da API)

| Ação | Magistrado | Ministério Público | Defesa (OAB ou DPE) | Delegado | Agente coletor |
|---|---|---|---|---|---|
| Ver procedimento | só com vínculo | só com vínculo | só com vínculo | só com vínculo | sem vínculo |
| Cadastrar a FAV e encaminhar à Central | não | **sim** | não | sim | sim |
| Determinar destinação | **qualquer tipo, qualquer procedimento** | não | não | só **devolução ao interessado**, e só em **inquérito** | não |
| Revogar determinação (ainda não executada) | **qualquer** | não | não | **só a que ele determinou** | não |
| Verificar integridade e gerar relatório | sim | sim | sim | sim | conforme o perfil |
| Executar a destinação | não (só a Central) | não | não | não | não |

Pontos que valem para os Quadros 10 e 11 e para o cenário B4:

1. **Vínculo ao procedimento (RN22).** Magistrado, MP, Defesa e Delegado só enxergam procedimentos aos quais têm vínculo vigente. Só o administrador concede e revoga o vínculo, com o documento que o fundamenta e validade opcional. Fora do vínculo, o recurso responde como se não existisse (404), e a tentativa fica registrada.
2. **Consulta registrada (RN23).** Cada leitura feita por quem está sujeito a vínculo grava `CONSULTA_EXTERNA` (ou `CONSULTA_EXTERNA_NEGADA`) na trilha de auditoria encadeada.
3. **Quem decide não executa (RN16).** Quem determina a destinação nunca a executa. A execução é da Central de Custódia custodiante.
4. **Tipos de procedimento.** Inquérito, Processo, PIC e Notícia de Fato. Para o Delegado, **PIC e Notícia de Fato não contam como inquérito**.
5. **Defensoria no cenário B4.** A Defensoria Pública entra como Defesa com instituição `DPE`: mesmas permissões da Defesa, e o campo identifica a instituição.

### Limitação a declarar (R-17)

O ***chaincode* só conhece o perfil** da credencial (Externo ou Coletor), **não o cargo**. As regras acima, por cargo, são aplicadas pela API, que é a única porta de escrita da aplicação. Quem chamasse o *chaincode* diretamente com uma credencial de Externo não seria barrado pelo cargo. Evolução prevista: credencial de permissão por cargo.

## L-7. O SmartBFT foi usado?

**Não.** A rede usa o serviço de ordenação **Raft (`etcdraft`) com um único orderer**. Conferido em `backend/network/configtx/configtx.yaml` (`OrdererType: etcdraft`). A pasta `bft-config` existe no repositório por herança da rede de teste do Fabric, mas não é usada.

Para a tabela de ambiente: **Fabric 3.1.5, Raft, 1 orderer, 1 peer por organização (Org1 e Org2), estado em LevelDB, endosso por maioria (as duas organizações)**.

## Documentação técnica v4.1 (L-2)

A v4.1 está atualizada com D-39 e a RN21 revisada, e também com a regra de revogação (P-05 decidida), a data da capa (27/11/2026), a entidade VINCULO_PROCESSO no diagrama ER e os números de teste atuais. Falta só compilar no Overleaf. O arquivo-fonte é `docs/documentação versão 4.md`.
