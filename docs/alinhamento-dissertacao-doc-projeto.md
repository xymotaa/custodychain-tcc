# Alinhamento: dissertação (Rodrigo) × documentação técnica v4 × projeto

Data da conferência: 24/11/2026. Fontes: PDF de qualificação do Rodrigo (v. 19.11.26), `docs/documentação versão 4.md` e o código do repositório. Conferência por leitura e busca de termos; o LaTeX das duas não foi compilado.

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
