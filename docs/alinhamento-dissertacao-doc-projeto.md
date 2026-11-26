# Alinhamento: dissertação (Rodrigo) × documentação técnica v4 × projeto

Data da conferência: 24/11/2026; atualizado em 26/11/2026 com as etapas 1 e 2. Fontes: PDF de qualificação do Rodrigo (v. 19.11.26), `docs/documentação versão 4.md` (v4.1) e o código do repositório. Conferência por leitura e busca de termos; o LaTeX das duas não foi compilado.

Regra combinada: o que falta na dissertação, o Rodrigo edita; o que está na dissertação e não no projeto entra no projeto; depois a documentação técnica e o projeto ficam alinhados entre si.

## A. Para o Rodrigo editar (a dissertação diverge do projeto e da v4)

| # | Onde | Problema | Correção |
|---|---|---|---|
| A1 | 5.2.1 e 5.3.2 | Cita "17 rotas /v2". São 17 rotas no Quadro 5 da v4, mas uma é `/saude`: **16 sob /v2** | Escrever "17 rotas (16 sob /v2 e /saude)" |
| A2 | 5.2.1 | Parágrafo "Dessa forma, toda a camada..." repete o anterior | Remover a duplicata |
| A3 | Figura 7 | "Aplicação MVC" e `app_gateway.js` não existem: é API Express e outbox na própria API | Trocar por "API (Express)" e "worker da outbox" |
| A4 | Figura 5 | "Credencial CoC #1 a #7": o projeto usa **11 operações assinadas**, não 7 credenciais de custódia | Redesenhar com as 11 operações (lista na v4, seção Arquitetura) |
| A5 | 4.4 f, 4.6.4, Tabela 4 | Caliper, vazão, MVCC e escalabilidade como medições obrigatórias. Decisão do grupo (24/11): só **latência** é obrigatória | Marcar o resto como trabalho futuro. Caliper não existe no projeto nem na v4 |
| A6 | 4.4 i, 4.6.7, Tabela 4, Apêndice B | TAM e SUS descritos como aplicados. Decisão do grupo: TAM é só **planejamento** | Reescrever no futuro ("será aplicado") |
| A7 | 4.6.7 (e), 5.3.4 | "Ausência de perda de registro" sem ressalva. Operação assinada vale 10 min; expirada vira `FALHA/EXPIRADA` e o usuário refaz | Redigir como "nenhum registro some sem rastro: ancora ou falha de forma visível" |
| A8 | 5.3.4 | Cita "6 de 6" fluxos. Depois disso passou também o e2e de vestígios (5 de 5, 08/11) | Acrescentar, ou manter com data |
| A9 | 4.1, 5.4.1 | Ainda diz "TCC" para a implementação | Trocar por "artigo" |
| A10 | Seção 6 e Tabela 5 | Congelamento 20/11, medição 21–27/11, texto de qualificação 30/11 | Alinhar à ata de 24/11 (25/11 protótipo, 30/11 texto) |
| A11 | Estados | Dissertação usa "PENDENTE/ANCORADO/FALHA" do vestígio; a fila usa "PUBLICADO" | Citar o mapeamento (fila: PENDENTE→PROCESSANDO→PUBLICADO ou FALHA; vestígio: PENDENTE, ANCORADO, FALHA) |
| A12 | Quadros 40, 41, 42 e Quadro 10 | Números dependem da compilação do LaTeX | Reconferir depois de compilar a v4 |

## B. Está na dissertação e não está no projeto (entra no projeto)

| # | Item | Origem | Estado no projeto |
|---|---|---|---|
| B1 | **Admin não autoriza destinação**: na Figura 6 só o Órgão Externo/Juiz autoriza; o Admin só gere identidade e audita | Figura 6, critério (b) | O código deixa ADMIN aprovar (`politicaDeCustodia.js:63`, `frontend/src/lib/policy.js:33`) e a v4 reflete isso |
| B2 | **Cargos do externo**: Juiz, Ministério Público, Advogado (e Delegado como coletor) | Figura 6, pergunta do Ricardo | Existe um único perfil externo, sem cargo |
| B3 | **Dados de transporte** (saída, chegada, motorista, condições, intercorrência, código de rastreamento) | Resolução 478 (AN1 do questionário) e quadro da FAV na v4 | A v4 lista esses campos, mas o código **não tem** motorista, placa nem horários de saída e chegada |

## C. Está na v4 e o projeto não cumpre (alinhar projeto e v4)

- C1: os campos de transporte da v4 (B3) não existem no código. Implementar ou rebaixar na v4 para "fora do MVP".
- C2: a v4 afirma que a matriz de permissões foi conferida; depois de B1 e B2 ela muda e precisa ser atualizada.
- C3: nomes de operação reservados (`PERICIA_RECEBER`, `LACRE_ROMPER`, `AMOSTRA_*`) continuam no vocabulário de credenciais. A v4 já registra isso; só é preciso decidir se se remove no código.
- C4: ferramenta de medição de latência não existe (decisão de 24/11 torna obrigatória).

## Impacto de cada item

| Item | Muda | Cabe até 25/11? |
|---|---|---|
| B1 admin sem aprovar | chaincode (política), frontend `policy.js`, testes, v4 | Sim, é pequeno, mas exige novo deploy do chaincode e teste ao vivo |
| B2 cargo no externo (opção A) | migration (campo `cargo`), telas de usuários, v4 | Sim, sem mexer no chaincode |
| B3 transporte | migration, payload da remessa, possivelmente hash e chaincode | Arriscado. Se mexer no hash, vestígios antigos ficam divergentes |
| C4 medição de latência | script novo, sem alterar o sistema | Sim, em versão simples |

## Perguntas em aberto para o usuário
1. B3: implementar os campos de transporte agora (mexe no modelo e no hash) ou rebaixar na v4 para trabalho futuro?
2. B2: aceita a opção A (campo "cargo" no perfil externo)?
3. Alguém fora do grupo precisa autorizar mexer no chaincode (B1) em véspera de entrega?

## Situação em 25/11/2026
- **B1** (admin sem aprovar destinação): feito no chaincode, na API, no frontend e no mock; validado ao vivo. Registrado na v4.1 (D-28 e matriz de permissões).
- **B2** (cargo do externo): feito (migração 009, só Juiz autoriza); validado ao vivo. Registrado na v4.1 (D-29). Delegado continua mapeado ao Coletor.
- **B3 / C1** (dados de transporte): feito (migração 010, `transporteHash` opcional, `hashVestigio` inalterado); validado ao vivo. Registrado na v4.1 (D-30).
- **A1** continua válido: escrever "17 rotas (16 sob /v2 e /saude)".
- **C4** (medição de latência): script `npm run medir:latencia` criado; execução depende do usuário digitar a senha.
- A v4.1 não foi compilada: compilar no Overleaf antes de enviar ao Rodrigo.

## Atualização de 26/11/2026: etapas 1 e 2 (perfis jurídicos, vínculo e destinação em três atos)

Origem: mensagens do Rodrigo de 25/11 (Resolução 478/2024-CONSEP, FAV, não conformidades, encerramento) e as respostas dele às duas regras "a confirmar". Tudo abaixo está na v4.1 (D-31 a D-38, RF59 a RF64, RN22 e RN23). Implantado em 26/11 (migrações 011 a 014, chaincode em sequência 3); **validação ao vivo pendente**.

### D. O que o Rodrigo confirmou (nenhuma ação na dissertação, só conferir o texto)
| # | Ponto | Resposta dele | No projeto |
|---|---|---|---|
| D1 | Delegado e destinação | Art. 14: a Autoridade Policial só decide restituição ou depósito; descarte exige autorização judicial (CPP 158-B X) | Delegado só determina `DEVOLUCAO_INTERESSADO`, e só em inquérito |
| D2 | Juiz em inquérito | Inquérito é pré-processo; o Juiz fica com acesso a tudo desde que habilitado; só o Delegado fica restrito a inquérito | Juiz determina em qualquer procedimento com vínculo vigente |
| D3 | Ordem da destinação | A decisão autoriza; a destinação ocorre quando a Central lança o movimento (devolve, arquiva, descarta) | Fluxo invertido: a autoridade determina, a Central executa (D-35) |
| D4 | Dados do encerramento | Documento, local, data, hora, responsável e matrícula; recibo opcional; sem assinatura de quem recebeu | Registrados na execução; `encerramentoHash` no ledger |

### E. Para o Rodrigo editar na dissertação (o texto atual diverge do projeto)
| # | Onde | Problema | Correção |
|---|---|---|---|
| E1 | Figura 6 e texto sobre perfis | Só descreve "Órgão Externo/Juiz" | Descrever os quatro papéis jurídicos: Delegado (Coletor com cargo), Magistrado, Ministério Público e Defesa (Externo com cargo; instituição OAB ou DPE). Agente coletor sem cargo |
| E2 | Fluxo de destinação (Figura 6, critério b) | "Central solicita, Juiz autoriza" | Reescrever: a autoridade determina com a decisão anexada; a Central executa; quem determina não executa (RN16). Mencionar revogação da determinação ainda não executada |
| E3 | Tipos de destinação | Lista da v3 (descarte e restituição) | Res. 478: descarte, transferência definitiva, análise destrutiva, devolução ao interessado e outros. Guarda para contraprova fica como trabalho futuro |
| E4 | Controle de acesso | Sem menção a vínculo | Externo e Delegado só veem os procedimentos vinculados pelo administrador, com documento e validade opcional (RN22); cada consulta é gravada na trilha (RN23). O administrador só gere identidade e vínculos e audita |
| E5 | Tipo de procedimento | Só processo | Inquérito, processo, PIC e notícia de fato (Res. 478, art. 9º, §1º) |
| E6 | Figura 5 e quadro de operações | Se citar 11 operações | Continuam 11 emitidas pela aplicação, mas a lista mudou: saem `DESTINACAO_SOLICITAR/APROVAR/RECUSAR` e entram `DESTINACAO_DETERMINAR/EXECUTAR/REVOGAR`. O chaincode mantém as três antigas só para o histórico |
| E7 | Cadastro de vestígio | FAV só por Coletor e Central | O Ministério Público também cadastra FAV e encaminha à Central (Res. 478, art. 8º e 9º; lacre do MP é verde) |
| E8 | Atributos do vestígio | Descrição genérica | Atributos por tipo (12 tipos: arma de fogo, celular, veículo etc.), com `atributosHash` opcional no ledger |
| E9 | Recusa de remessa | Justificativa livre | Ao menos um de oito motivos enumerados, com detalhamento opcional; ao ledger vai só o hash (D-36) |
| E10 | Contagens | 58 RF, 51 no MVP; 16 tabelas; migrações 001 a 008 ou 010 | 64 RF, 57 no MVP; 17 tabelas; migrações 001 a 014 |
| E11 | Rotas | "17 rotas" (A1) | Sem mudança: a destinação nova reaproveita `POST /api/vestigios/:id/eventos`; as rotas de vínculo são da API da aplicação, não do gateway `/v2` |

### F. Fica de fora do projeto e deve aparecer na dissertação como trabalho futuro
- **Guarda para contraprova** (semântica indefinida: o vestígio sai da Central ou fica marcado?).
- **Gatilho da análise destrutiva no laudo**: o perito encerraria a custódia ao emitir o laudo, com justificativa e lacre vazio. Hoje é um tipo de destinação determinado pelo Magistrado.
- **Guarda provisória de 60 dias e devolução à autoridade requisitante** (Res. 478, arts. 9º e 11): exige cadastro de procedimento, alerta de prazo e mudança de chaincode.
- **Sigilo, vista e habilitação pela própria autoridade**; hoje só o administrador concede vínculo.
- **Não conformidade e rompimento do lacre com os campos da Res. 478** (descrição, local, data e hora informados, matrícula, finalidade): hoje só o resultado da conferência e a justificativa do rompimento; exige hash novo ou chaincode.
- **Ícone de autorização de descarte** no procedimento (sugestão do Rodrigo): a T-02 mostra o selo por vestígio.
- A **vigência da Res. 478** (Decreto 4.052/2024, 120 dias após a publicação) e a base de acesso da Defesa (CPP e Súmula Vinculante 14) são só citação.

### G. Respostas do Rodrigo em 26/11/2026 e o que ainda está aberto
1. **Revogação:** "Delegado obedece juiz". Feito: o Magistrado revoga qualquer determinação; o Delegado só a que ele determinou (P-05 decidida; D-35).
2. **Depósito:** é um tipo distinto, em que o vestígio **fica guardado na Central** até a destinação ou o descarte. Aberto: exige mudança de chaincode (a execução atual leva a Descartado), a fazer junto com a guarda para contraprova em um novo deploy (P-06; R-19).
3. **Lacre divergente:** na chegada inicial é **recusa**; depois de iniciada a cadeia pela Central é **não conformidade**. Feito: a API não deixa prosseguir na entrada inicial (409 `LACRE_DIVERGENTE_NA_ENTRADA`); depois, segue como não conformidade (RN21 revisada; D-39).
4. **Ainda aberto:** os "motivos de encerramento" da imagem que não carregou, e se entra um motivo de recusa "lacre ou embalagem divergente" entre os oito (P-07).

### Situação em 26/11/2026
- Etapa 1 (D-31 a D-34, D-36, D-37): code e review aprovados, implantada; falta validação ao vivo.
- Etapa 2 (D-35, D-38): code e review aprovados, implantada (chaincode sequência 3 e migração 014); falta validação ao vivo.
- Ajustes de 26/11 (revogação por cargo e lacre na entrada inicial, D-39): code e review aprovados, API reiniciada; sem chaincode nem migração; falta validação ao vivo.
- A v4.1 e este alinhamento estão atualizados; a v4.1 não foi compilada (compilar no Overleaf antes de enviar).
- Pendentes do projeto: medição de latência (executa o usuário), roteiro ao vivo e o commit.
