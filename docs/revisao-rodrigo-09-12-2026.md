# Revisão do protótipo: pontos levantados pelo Rodrigo

Lista viva, um item por mensagem do Lucas. Cada item diz o que existia (conferido no código) e o que foi pedido. As decisões estão no SPEC aprovado `docs/spec-revisao-rodrigo-09-12-2026.md`.

**Estado em 09/12/2026: R-01 a R-07 implementados** (fatias 0 a 6 do SPEC; suítes automáticas verdes). **Falta:** (1) a conferência manual no navegador (`docs/roteiro-conferencia-revisao-rodrigo.md`); (2) a implantação na VPS (`docs/implantacao-revisao-rodrigo-09-12-2026.md`: backup, chaincode na sequência 2, migration 015, encerramento dos `SINTETICO-*`, frontend); (3) as respostas do Rodrigo listadas no SPEC (BO, meta de escala, P-08, detalhes do R-07). Os textos "Hoje" e "Pontos a decidir" abaixo ficam como registro do pedido original.

Início: 09/12/2026.

## R-01. Arquivo (T-06): campos de pesquisa
**Origem:** print da tela Arquivo enviado pelo Rodrigo; pedido do Lucas em 09/12/2026.

**Pedido:** ajustar os campos de pesquisa. Exemplo citado: **não dá para pesquisar por rótulo** (RE).

**Hoje** (`frontend/src/routes/T06Arquivo.svelte` e `backend/api/src/application/arquivo.js`):
| Campo na tela | O que faz |
|---|---|
| Hash (SHA-256) | exige 64 caracteres hexadecimais; casa com o hash do vestígio ou de qualquer anexo dele |
| Processo | texto livre; casa com o **pseudônimo** do procedimento (o número real não é pesquisável) |
| Responsável | texto livre, nome |
| Categoria | lista fechada (categoria do tipo de vestígio) |

**Lacunas vistas no print e no código:**
- Falta busca por **rótulo** (RE, e RC quando houver). A API já devolve `rotuloRE` e `rotuloRC` nos itens, mas não filtra por eles.
- O campo "Processo" aceita texto livre, mas o usuário não sabe que precisa ser o pseudônimo (no print foi digitado `2026` e a lista veio vazia).
- Possíveis outros filtros, **a confirmar com o Rodrigo**: tipo do vestígio, estado, período (coleta ou armazenamento), número do lacre, custodiante.

**Esclarecimento do Rodrigo (09/12/2026, segundo print):** o rótulo pesquisado seria o próprio RE, **por exemplo `RE-2026-0016`** (no print, o inventário mostra `RE-2026-0016` e `RE-2026-0002`). Fica confirmado que o campo de rótulo é o `RE` completo.

**Pontos a decidir quando formos implementar:**
1. Quais campos o Rodrigo quer na busca (lista fechada).
2. Se a busca por rótulo é só pelo valor completo (`RE-2026-0016`, que é o exemplo dado) ou também por trecho (ex.: `0016`). O exemplo do Rodrigo cobre o valor completo; o trecho é um extra a confirmar.
3. Se "Processo" vira uma lista de seleção dos procedimentos visíveis ao usuário, em vez de texto livre (respeita o vínculo, RN22).
4. Efeito no contrato da API (`GET` do Arquivo) e nos espelhos do mock e dos testes.

**Situação:** implementado em 09/12/2026 (busca no servidor por rótulo exato ou trecho, procedimento, hash, responsável, categoria, lacre e período; SPEC B2). Falta a conferência manual e a implantação na VPS.

## R-02. "Processo" deve ser "Processo/Procedimento" e identificar pelo número, não pelo nome da operação
**Origem:** print da tela Relatórios (lista "Processo") e mensagem do Rodrigo em 09/12/2026, 15:01. Dele: *"deveria ser Processo/Procedimento pois geralmente vai ser ou o processo judicial ou o procedimento/BO policial e não os 'nomes das operações'; mesma ideia aqui na pesquisa de relatórios"*.

**Pedido:**
1. Trocar o rótulo **"Processo"** por **"Processo/Procedimento"**.
2. O que identifica o procedimento deve ser o **número do processo judicial** ou o **número do procedimento/BO policial**, e **não o nome da operação** (como "Operação Rota Fria (demonstração)").
3. Vale para a **pesquisa do Arquivo** (R-01) e para a **lista de Relatórios**, e por extensão para todo lugar que mostra ou escolhe o procedimento.

**Hoje (conferido no código):**
- A tabela `processo` já tem `numero` (obrigatório e único), `nome_operacao` (opcional), `orgao_origem` e `tipo`.
- A interface, porém, mostra e pesquisa o campo `pseudonimo`, que a API preenche com **`nome_operacao`** (ou `Processo <id>` se o nome faltar). Foi uma escolha antiga, para não expor o número real (dado de caso). Por isso a busca do Arquivo "não acha" o número, como no `2026` digitado no R-01.
- O rótulo **"Processo"** aparece em: Arquivo (campo e coluna), Cadastro de vestígio, Destinação, Perícia, Painel, Verificador e Relatórios (lista e filtro). A Relatórios ainda concatena o tipo no texto, como `Caso Ipê (Processo)`.
- Os 4 tipos de procedimento são Inquérito, Processo, PIC e Notícia de Fato. O Rodrigo fala em "processo judicial" e "procedimento/BO policial".

**Pontos a decidir quando formos implementar:**
1. **Privacidade:** mostrar o número real contraria a decisão antiga do pseudônimo. Como o sistema usa dados sintéticos na demonstração, isso não é problema agora; num uso real, o número é dado do caso e precisa de controle de acesso (hoje já há o vínculo, RN22).
2. **Formato exibido:** `número · tipo` (ex.: `8140001-23.2026.8.14.0000 · Processo`)? Manter o nome da operação como informação **secundária** (coluna à parte ou entre parênteses), ou tirá-lo da tela?
3. **BO e inquérito:** o `numero` guarda o que? (processo judicial CNJ, número do inquérito, número do BO). Confirmar com o Rodrigo se basta um campo "número" ou se o BO é um dado separado.
4. **Dados da demonstração:** os procedimentos fictícios têm número no formato CNJ, mas os de BO e inquérito policial seguem um formato próprio; revisar para o número aparecer de forma coerente.
5. **Efeito:** rótulo em todas as telas, pesquisa do Arquivo e dos Relatórios, ordenação das listas, mock e testes, e a documentação técnica v4.1 (T-06, T-08 e o dicionário de dados de PROCESSO).

**Situação:** implementado em 09/12/2026 (`número · tipo` com o nome da operação em segundo plano; `pseudonimo` saiu dos contratos; SPEC A.3, A.4). Falta a conferência manual e a implantação na VPS.

## R-03. Usuários (T-10): incluir pesquisa
**Origem:** print da tela Usuários (logado como administrador) enviado pelo Rodrigo; pedido do Lucas em 09/12/2026: *"incluir pesquisa de usuários também"*.

**Pedido:** a tela de Usuários precisa de campos de pesquisa, como o Arquivo (R-01).

**Hoje (conferido no código):**
- A tela só lista: colunas Nome, Usuário, Perfil, Cargo e Ações (Vínculos, Revogar permissão, Redefinir senha). **Não há nenhum campo de busca ou filtro.**
- A API (`GET /api/usuarios`) devolve **todos** os usuários, sem filtro e sem limite, ordenados por id. A lista só é paginada na tela (16 por página).
- Com os 13 usuários atuais ainda cabe, mas a busca fica necessária quando houver mais (e o administrador também precisa achar rápido quem vai receber vínculo).

**Campos de busca prováveis, a confirmar com o Rodrigo:** nome (trecho), login (trecho), perfil, cargo e situação (ativo ou revogado). Convém decidir se filtra no navegador (a lista já vem inteira) ou na API.

**Observação do print a verificar:** a lista do print termina em `warley.valente` e **não mostra `ronaldo.zampolo`**, uma das 4 contas reais criadas em 27/11. A API não limita a lista, então pode ser corte do print, mas é preciso conferir no ambiente publicado se a conta existe e aparece. Sem acesso à VPS nesta sessão, fica como pendência de verificação.

**Pontos a decidir quando formos implementar:**
1. Quais campos de busca (lista fechada) e se há filtro de perfil e de cargo em listas de seleção.
2. Busca no navegador ou na API (a API não filtra hoje).
3. Se a mesma barra de busca vira um componente reutilizável (Arquivo, Usuários, e outras listas que o Rodrigo ainda vá pedir).
4. Efeito: tela T-10, mock e testes, e a documentação técnica v4.1 (T-10).

**Situação:** implementado em 09/12/2026 (busca de usuários no servidor, paginada; SPEC B6). Falta a conferência manual e a implantação na VPS.

## R-04. O rótulo do vestígio (RE) deve ser um link para visualização/verificação
**Origem:** print do Painel (T-02) enviado pelo Rodrigo; pedido do Lucas em 09/12/2026. A ideia do Rodrigo: *permitir que, ao clicar nos vestígios (pelo menos no rótulo), ele funcione como link para visualização/verificação, em vez de sempre ter que navegar até o outro lado da tela.* (O Rodrigo escreveu "evidências"; o termo do projeto é **vestígios**, ver `claude.md`.)

**Pedido:** clicar no **rótulo (RE)** abre o vestígio, sem precisar ir ao botão **Verificar** no fim da linha. Vale como mínimo o rótulo; pode-se estender à linha toda.

**Hoje (conferido no código):**
- Em todas as listas, o RE é só texto em fonte mono (`<span class="font-mono text-xs">`), **sem link**. A única forma de abrir o detalhe no Painel é o botão **Verificar** na última coluna, longe do rótulo (no print, a tabela tem 7 colunas e o botão fica na ponta direita).
- Já existe destino para o link: `#/verificador/:id` (detalhe do vestígio com integridade, características e linha do tempo), `#/relatorios/vestigio/:id` (comprovante) e `#/pericia/:id` (Perícia).
- O RE aparece como texto simples em **10 pontos**: Painel (T-02), Recebimento (T-04), Movimentações (T-05), Arquivo (T-06), Destinação (T-07, três tabelas), Relatórios (T-08), Perícia (T-09) e Verificador (T-11).

**Pontos a decidir quando formos implementar:**
1. **Para onde o clique leva**, por tela: o detalhe do Verificador em todas, ou a tela da própria etapa (na Perícia, a tela do vestígio da perícia; na Destinação, a ação do vestígio).
2. **Quem pode clicar:** o detalhe exige a permissão de verificar. Para o perfil que não a tem (ex.: Agente coletor), o RE deve ficar como texto, não link quebrado. O botão Verificar já respeita isso no Painel (`podeVerificar`).
3. **Só o rótulo ou a linha inteira** (cursor de mão e realce na linha). Linha inteira conflita com botões dentro da linha (Aceitar e Recusar, Revogar etc.), então o rótulo é a escolha segura.
4. **Visual:** o link do RE na cor de destaque do tema, com sublinhado no foco/hover; manter a fonte mono.
5. **Ideia relacionada, não pedida:** tornar clicáveis os contadores de **Vestígios por estado** do Painel, levando à lista já filtrada por aquele estado. Só se o Rodrigo quiser; depende do filtro por estado que o R-01 já levantou.
6. **Componente único:** criar um pequeno componente "rótulo do vestígio" e usá-lo nos 10 pontos, para o comportamento ficar igual e não repetir código.
7. **Efeito:** as telas acima, a acessibilidade (link navegável por teclado) e a v4.1 (descrição das telas).

**Situação:** implementado em 09/12/2026 (componente `RotuloDoVestigio` nos 10 pontos, link para o Verificador só para quem pode verificar; SPEC B9). Falta a conferência manual e a implantação na VPS.

## R-05. Pesquisa no Verificador e requisito de escala ("milhares" de vestígios)
**Origem:** print do Verificador enviado pelo Rodrigo e duas mensagens dele em 09/12/2026, 15:05: *"adicionar campo de pesquisa na aba de verificador também"* e *"agente tem que ter em mente a ideia de que o sistema é pra receber 'milhares' de vestígios"*.

Este item tem **duas partes**. A segunda é um **requisito geral** que muda a forma de implementar os itens R-01, R-03 e R-04.

### Parte A. Campo de pesquisa no Verificador (T-11)
**Hoje:** a lista de vestígios do Verificador não tem busca. Tem as colunas Rótulo (RE), Tipo, Processo, Estado e o botão Verificar, com paginação de 12 por página (no print, "1–12 de 16").

**Campos prováveis, a confirmar com o Rodrigo:** rótulo (RE), tipo, processo/procedimento (R-02), estado, e hash. O Verificador deve poder buscar por hash também, porque é a tela de conferência.

### Parte B. Requisito de escala: o sistema precisa suportar milhares de vestígios
**O que o código faz hoje (conferido):**
- `GET /api/vestigios` devolve **todos** os vestígios de uma vez, **sem paginação** e sem filtro (consulta com `ORDER BY v.id`). O Painel, o Verificador, a Perícia, o Recebimento, a Destinação e os Relatórios usam essa lista inteira.
- A **paginação é só na tela**: o navegador baixa tudo e fatia 12 ou 16 linhas por página. Com milhares de linhas, isso pesa na rede, na memória do navegador e no tempo de abertura de cada tela.
- Os contadores de **"Vestígios por estado"** do Painel e as **pendências** do perfil são calculados no navegador, varrendo a lista inteira.
- A tela de **Movimentações** pede a linha do tempo de **cada vestígio**, uma requisição por vestígio (N requisições). Com milhares, trava e sobrecarrega a API.
- **Única exceção:** o **Arquivo** já é paginado e filtrado **no servidor** (`pagina` e `limite`, com total).
- No banco existem índices por rótulo (único), hash, processo, tipo e rótulo do conjunto. **Faltam índices** pelas colunas que as buscas e contadores vão usar (estado, custodiante atual, data).

**Consequência para o que foi anotado:** as buscas de R-01 (Arquivo), R-03 (Usuários) e A (Verificador) devem ser **no servidor, paginadas**, e não filtros no navegador sobre uma lista completa.

**Trabalho que isso implica (quando formos implementar), em ordem de impacto:**
1. **Listagem paginada e filtrada na API** (`GET /api/vestigios` com página, limite, total e filtros), no mesmo molde do Arquivo, e todas as telas passando a usá-la.
2. **Contadores por estado e pendências** vindos de uma consulta agregada na API (`GROUP BY estado`), e não contados no navegador.
3. **Movimentações** com listagem própria paginada (uma consulta de movimentações), no lugar de N linhas do tempo.
4. **Índices** no MySQL para as colunas filtradas e ordenadas (nova migração), conferidos com `EXPLAIN`.
5. **Ordenação** escolhida pelo usuário, feita no servidor (hoje é por id).
6. **Mock e testes** acompanhando o contrato novo.
7. **Teste de carga de leitura:** gerar milhares de vestígios sintéticos e medir o tempo das listagens e buscas. É um **resultado que pode entrar no artigo** (hoje o Caliper mede só as escritas no ledger, e a medição de leitura da API e do MySQL com volume não foi feita).

**Ponto a decidir:** o que conta como "milhares" (ordem de grandeza alvo: 5 mil? 50 mil?), para dimensionar os índices e o teste. **Pergunta para o Rodrigo.**

**Situação:** implementado em 09/12/2026 (listagens, Painel e Movimentações paginados no servidor, migration 015 com índices e teste de carga de leitura com 10 mil e 50 mil vestígios em `docs/medicoes/leitura-20261209/`; SPEC B1 a B4, B10). Falta a conferência manual e a implantação na VPS. O teste de carga roda só no MySQL descartável local; na VPS não se repete.

## R-06. Perícia bloqueada em itens com histórico de lacre
**Origem:** comentário do Rodrigo no **WhatsApp** em 09/12/2026, 15:07, numa lista de pontos que ele disse "mexerem nas regras": *"Corrigir regra de validação que impede a realização da perícia em itens com histórico de lacre."* É um comentário geral, **sem print**: ele não indicou o item (RE), o perfil, a mensagem de erro, nem se viu isso num teste dele.

**Causa provável encontrada no código (hipótese, ainda não reproduzida):**
- A máquina de estados só permite **iniciar a perícia a partir de `Recebido`**. No chaincode (`TRANSICOES`), `Recebido` vai a `EmPericia`, mas **`CustodiaComprometida` só vai a `Armazenado` ou `EmTransporte`**. Na API (`iniciarPericia`) e na interface (`acoesDaPericia`, que só considera `Recebido`, `EmPericia` e `Periciado`) vale o mesmo.
- "Histórico de lacre" é o **lacre divergente** (RN21): o vestígio vira `CustodiaComprometida`, estado que **persiste** (S1/D-23). Logo, **um vestígio com lacre divergente nunca chega à perícia**. O perito nem o vê na lista da Perícia.
- Isso contraria o espírito da regra do lacre: a Res. 478 manda **registrar a não conformidade e seguir**, e a perícia é justamente onde o lacre e o vestígio seriam examinados. Na demonstração, o `RE-2026-0008` está nessa situação.

**Outra leitura possível, a confirmar com o Rodrigo:** vestígio que **já passou por perícia** (lacre rompido e reselado) e precisa de **nova perícia**. Hoje `Periciado` e `Armazenado` não voltam a `EmPericia`. Isso se liga à pergunta aberta **P-08** (a contraprova precisa de nova perícia?) da v4.1.

**Perguntas ao Rodrigo:** qual RE e em que estado estava, qual perfil tentou, e qual mensagem apareceu? A transição desejada é `CustodiaComprometida → EmPericia`? E `Periciado/Armazenado → EmPericia` (nova perícia) também?

**Impacto, se a transição for liberada:**
1. **Chaincode:** nova transição na tabela de estados, o que exige **novo deploy**. Entra na lista viva `docs/spec-chaincode-regras-pendentes.md`.
2. **API, frontend e mock:** `iniciarPericia`, `acoesDaPericia`, a lista da Perícia (`ESTADOS_DA_PERICIA`) e os espelhos de estados.
3. **Regras ligadas:** S1 (a custódia comprometida persiste), RN19 (para onde a recusa volta) e R1 (a perícia rompe o lacre; o lacre divergente já pode estar rompido?).
4. **Documentação v4.1:** máquina de estados (figura e texto), RN21 e os casos de teste CT-04 e CT-09.

**Situação:** implementado em 09/12/2026 (`CustodiaComprometida → EmPericia` no chaincode, na API, no frontend e no mock, com a marca persistente de não conformidade e a divergência `NAO_CONFORMIDADE_OMITIDA` no verificador; SPEC A.15, B11). Falta a conferência manual e a implantação na VPS. O chaincode só vale na VPS depois do `deploy-cc` (sequência 2); a nova perícia a partir de Armazenado ou Periciado segue fechada (P-08).

## R-07. Defensoria Pública: dados não aparecem depois de cadastrar os vínculos
**Origem:** comentário do Rodrigo no **WhatsApp** em 09/12/2026, 15:07: *"Investigar a falha na exibição de dados para membros da Defensoria Pública após o cadastro de vínculos."* Comentário geral, **sem print**, sem RE, usuário nem tela indicados, e sem dizer se foi observado num teste ou é uma preocupação.

**O que o código mostra (conferido):**
- A Defensoria é uma **Defesa com instituição `DPE`**: perfil Externo, cargo `ADVOGADO`, `instituicao = DPE`. A instituição só serve para identificar; **nenhuma regra de acesso, de vínculo ou de visão trata `DPE` diferente de `OAB`** (só aparece na validação do cadastro e nos dicionários). Pelo código, o acesso deveria ser **igual ao da Defesa OAB**.
- O acesso de quem é sujeito a vínculo é decidido por `condicaoDeVinculoVigente`: o vínculo precisa estar **vigente** e a **validade vazia ou no futuro**. Se o vínculo for concedido com validade passada, ou a um usuário diferente do que está logado, o resultado é **lista vazia** e **404** nos detalhes, sem aviso (é a regra RN22, de propósito).
- Na **demonstração publicada**, a conta `demo.defesa-dpe` foi criada **sem nenhum vínculo, de propósito**, para mostrar o 404. Se o Rodrigo testou por ela e depois concedeu vínculos, o caminho esperado é passar a ver os procedimentos.
- Os testes automatizados cobrem a Defesa com cargo e o vínculo, mas **não há teste que percorra "criar usuário DPE, conceder vínculo, entrar e listar"** em sequência.

**Hipóteses, da mais simples à mais difícil (nenhuma reproduzida ainda):**
1. **Validade do vínculo:** campo "Válido até" preenchido com data passada ou com fuso errado (o navegador envia horário local convertido para UTC) deixaria o vínculo já vencido.
2. **Vínculo no usuário errado**, ou em outro procedimento que não tem vestígio.
3. **Painel e listas vazias por outro motivo:** a tela Relatórios e o Verificador listam por vestígios; um procedimento vinculado sem vestígios aparece vazio.
4. **Defeito real** no fluxo "conceder vínculo, então listar" para esse usuário (a reproduzir com um teste novo).

**Para investigar (quando formos fazer):** reproduzir o fluxo completo num teste da API, olhar os vínculos do usuário no banco da demonstração (situação, validade, procedimento) e a trilha de consultas (`CONSULTA_EXTERNA` e `CONSULTA_EXTERNA_NEGADA`), que mostra exatamente o que o sistema negou. **Perguntas ao Rodrigo:** qual usuário (`demo.defesa-dpe` ou uma conta nova), quais vínculos concedeu e com que validade, e o que ele via (lista vazia, 404 ou erro).

**Situação:** investigado e implementado em 09/12/2026. O teste do fluxo completo da Defensoria (`backend/api/test/defensoria-fluxo.test.js`, só rotas HTTP) **não achou defeito**: com vínculo vigente a DPE vê o mesmo que a OAB. A UX ganhou o cartão "Seus vínculos" no Painel e mensagens específicas nos estados vazios (T-06, T-08, T-11), que explicam a lista vazia (sem vínculo, vínculo vencido ou procedimento sem vestígios). Falta a conferência manual, a implantação e a resposta do Rodrigo (qual usuário, quais vínculos e o que ele via).

## R-08. Cadastro do vestígio preso a procedimentos pré-existentes (prioridade)

**Origem:** áudios do Rodrigo no WhatsApp, 11/12/2026 (23:28 e 23:29; transcrição enviada pelo Lucas).

**O que ele disse (resumo fiel):** "é só aquele negócio do número de processo mesmo"; "no sistema lá tu tá por seleção de processo"; "as operações aí seria só desvincular ele de uma lista suspensa e botar o número do processo"; "aquele número do processo fica vinculado: o mesmo processo pode ter vários vestígios"; "a forma como tá, com aquela lista suspensa, ela fica amarrada"; "você vai cadastrar qualquer vestígio, está amarrado a processos existentes; eu não consigo cadastrar um novo vestígio em um novo processo"; "e ainda fica vinculado com o codinome" (os nomes sintéticos como "Caso Ipê"); "não sei se foi no planejamento da demonstração ou em alguma regra que acabou ficando vinculado àqueles pré-existentes". Disse que **é a maior prioridade**; o resto (estética, escala de milhares de vestígios) é para depois da defesa, e ele mesmo vai ajustando.

**Fato no código:** a T-03 escolhe o procedimento numa lista (`SeletorDeProcedimento`, busca no servidor) entre os que já existem na tabela `processo`. Não existe cadastro de procedimento (ficou fora da etapa 1: "cadastro de procedimento" foi listado como fora de escopo); os procedimentos vêm das migrations (`SINTETICO-*`, com nome de operação "Caso …") e do `seed-demo`.

**Pedido:** no cadastro do vestígio, digitar o **número do processo/procedimento** (com o tipo); se ele ainda não existe, é criado; se já existe, o vestígio entra nele. Um procedimento tem vários vestígios. Sem codinome obrigatório.

**Pontos a decidir no SPEC:** quem pode criar procedimento ao cadastrar (Agente coletor, Delegado, MP); o tipo (inquérito, processo, PIC, notícia de fato; o BO como tipo segue em aberto, P-10); validação/normalização do número (CNJ e IPL têm formatos diferentes); o vínculo (RN22): Delegado e MP são sujeitos a vínculo e, ao criar um procedimento novo, ficariam sem enxergar o próprio cadastro, então a criação precisa dar o vínculo a quem criou (ou o admin vincular depois); a trilha de auditoria registra a criação; nada muda no ledger se o procedimento não entra no `hashVestigio` (a conferir).

**Situação:** SPEC aprovado em 11/12/2026 (`docs/spec-r08-procedimento-no-cadastro-11-12-2026.md`, com o ajuste do usuário: número livre em todos os tipos, forma canônica CNJ com 20 dígitos e dígito verificador CNJ só como aviso). **Código pronto em 11/12/2026, aguardando revisão; nada implantado.** A T-03 troca a lista suspensa pelo campo "Número do processo/procedimento" (texto livre com sugestões; número novo pede o tipo e o nome da operação opcional) e, no envio, chama `POST /api/processos` (cria ou reaproveita pelo número) antes de calcular o hash e cadastrar o vestígio. Quem pode cadastrar cria qualquer tipo (Central, Agente coletor, Delegado, MP); Delegado e MP ganham o vínculo de criação (termo gerado pela API; na T-10 aparece como "Vínculo de criação"); número já registrado sem vínculo é 403 sem revelar nada. Sem migration, sem chaincode e sem mudança no `hashVestigio`; regras registradas na seção B de `docs/spec-chaincode-regras-pendentes.md`. Na VPS: só API e frontend (API antes).
