# SPEC aprovado: revisão do Rodrigo (R-01 a R-07), 09/12/2026

Aprovado pelo usuário em 09/12/2026 ("aprovado, pode implementar"), com os 7 pontos da seção F. Fonte dos fatos e das perguntas: `docs/revisao-rodrigo-09-12-2026.md`. Fonte do contrato das consultas: `backend/contracts/consultas.json` (os testes de paridade comparam API e frontend com ele).

Regras de trabalho de todos os agentes: nada contra a rede Fabric local (D-2), nem contra o MySQL do usuário (só o contêiner descartável da seção D); sem commit; nunca ler `.env`; mudanças do usuário ainda não commitadas em `frontend/src/lib/ui/Timeline.svelte` e `docs/spec-chaincode-regras-pendentes.md` devem ser preservadas; toda regra que fique só na API entra no mesmo dia em `docs/spec-chaincode-regras-pendentes.md`.

## 1. Requisitos e critérios de aceite
| Item | Entrega | Aceite |
|---|---|---|
| R-01 | Busca no Arquivo por RE/RC (completo ou trecho, sem diferenciar maiúsculas), número ou nome do procedimento, hash, responsável, categoria, lacre (exato) e período da coleta; paginada, ordenada e no servidor | `RE-2026-0016`, `re-2026-0016` e `0016` acham o item; `2026` em Processo/Procedimento acha pelo número |
| R-02 | Rótulo "Processo/Procedimento"; identificador `número · tipo`; nome da operação como informação secundária; busca por número e por nome | Nenhuma tela, lista de seleção, busca ou relatório mostra o `pseudonimo` como identificador principal |
| R-03 | Busca de usuários no servidor: nome ou login, perfil, cargo, instituição e situação, com paginação | Achar `demo.defesa-dpe` por "dpe", pela instituição DPE ou pelo cargo |
| R-04 | Componente `RotuloDoVestigio`: link para `#/verificador/:id` se pode verificar, texto se não | Os 10 pontos usam o componente; Agente coletor vê texto; navegável por teclado |
| R-05 | Busca no Verificador e escala: listagem paginada, filtrada e ordenada no servidor; agregados do Painel na API; consulta própria de Movimentações; migration 015 com índices; teste de carga | Nenhuma tela baixa a lista inteira; com 50 mil vestígios p95 ≤ 300 ms por listagem |
| R-06 | `CustodiaComprometida → EmPericia` (chaincode, API, frontend, mock) com marca persistente de não conformidade | A marca sobrevive a qualquer mudança de estado; verificador acusa omissão no MySQL; registros antigos íntegros |
| R-07 | Teste do fluxo completo da Defensoria (DPE) e UX "Seus vínculos" | Teste passa ou aponta defeito; a tela explica por que a lista está vazia |

## 2. Fatos do código que orientam a implementação
- `GET /api/vestigios` devolve tudo (`repositorioDeVestigios.listar`, `ORDER BY v.id`, sem limite). O frontend chama `carregarVestigiosComContexto()` em T-02, T-04, T-07, T-08, T-09 e T-11, inclusive nas telas de detalhe, só para resolver `nomeDe` e `pseudonimoDe`.
- `carregarMovimentacoes()` faz uma linha do tempo por vestígio (N requisições); `relatorioDoProcesso` baixa a lista inteira e faz 4 requisições por vestígio.
- Defeito latente no Arquivo: o `COUNT(*)` usa todas as junções de `JUNCOES_DO_VESTIGIO` (subconsultas correlacionadas por linha). A contagem deve usar junções enxutas.
- O RE tem 4 dígitos (`rotulos.js`); passando de 9.999 por ano a ordenação alfabética quebra: ordenar "por rótulo" usa `v.id`.
- `processo.numero` é obrigatório, único e imutável (trigger `trg_processo_bu`). Os procedimentos do `seed-demo` já têm números coerentes; os de migrations 006 e 012 (`SINTETICO-*`) e os do mock não.
- Chaincode: `TRANSICOES[CustodiaComprometida] = [Armazenado, EmTransporte]`.
- `scripts/adulteracao.js` lê o trigger `trg_vestigio_bu` da última migration que o define: a 015 mantém o mesmo formato de `CREATE TRIGGER`.
- O `semeador` (seed-demo) depende de `GET /api/vestigios` → `corpo.vestigios` e `GET /api/usuarios` → `corpo.usuarios` completos: deve passar a paginar.
- R-07: o acesso só depende de `sujeitoAVinculo` e `condicaoDeVinculoVigente`; a instituição DPE não aparece em regra alguma.

## A. Decisões tomadas (o usuário aprovou)
1. **Busca por rótulo:** texto com formato `^RE-\d{4}-\d{4,}$` (sem diferenciar maiúsculas) = busca exata pelo índice único; qualquer outro texto = trecho em RE **e** RC, sem diferenciar maiúsculas.
2. **Campos do Arquivo:** Rótulo, Processo/Procedimento, Hash, Responsável, Categoria, Lacre (exato), Coleta de/até. Estado não entra (o Arquivo é só Armazenado).
3. **Identificador do procedimento:** `número · tipo`; nome da operação como texto secundário em cinza na mesma célula. Um único `numero` serve a processo CNJ, inquérito, PIC e NF. O BO não vira tipo novo (depende do Rodrigo).
4. **Privacidade:** fica revogada a regra antiga "o número real nunca sai" (comentários em `arquivo.js`, `relatorios.js`, `repositorioDeVestigios.js`). O número só aparece a quem já vê o procedimento (visão global; sujeitos a vínculo só nos vinculados, RN22). O campo `pseudonimo` sai dos contratos e dá lugar a `procedimentoNumero` e `procedimentoNome`.
5. **Procedimentos antigos `SINTETICO-*`:** a migration NÃO mexe neles (testes com `CCTCC_TEST_DB` dependem deles ativos). Script novo e idempotente `npm run procedimentos:encerrar-sinteticos` (por padrão só simula; `--aplicar` executa): passa a `ENCERRADO` só os `SINTETICO-%` sem vestígio e sem vínculo vigente, grava na trilha; roda só na VPS.
6. **Usuários:** busca no servidor, paginada; um campo de texto (nome **ou** login, sem diferenciar maiúsculas nem acentos, pela collation) mais Perfil, Cargo, Instituição e Situação (GERADO, ATIVO, REVOGADO).
7. **Link:** sempre para o Verificador, em todas as telas, inclusive Perícia e Destinação (os botões da etapa ficam onde estão). Só o rótulo é link. Os botões "Verificar" continuam. Contadores do Painel NÃO ficam clicáveis.
8. **Escala:** alvo 50 mil vestígios; teste de carga de leitura com 10 mil e 50 mil. Metas de p95 (em processo, um cliente): ≤ 150 ms com 10 mil e ≤ 300 ms com 50 mil por listagem, busca, Painel e movimentações; ≤ 1 s com 10 clientes simultâneos; nenhuma página com mais de `limite` linhas.
9. **Paginação por OFFSET**, padrão 20 por página, máximo 100. Ordenar "por rótulo" usa `v.id`.
10. **Compatibilidade de resposta:** as listas mantêm a chave atual (`vestigios`, `usuarios`, `processos`) e ganham `total`, `pagina`, `limite`. O Arquivo continua com `itens`.
11. **A busca roda ao confirmar** ("Buscar" ou Enter), como o Arquivo. Filtros não vão para a URL.
12. **Listas de seleção grandes** (procedimento no cadastro, nos vínculos e nos relatórios; vestígio na transferência) viram combobox com busca no servidor (`Combobox.svelte`).
13. **Relatório do procedimento** segue montado no frontend, paginando por `processoId`, no máximo 4 comprovantes em paralelo. Relatório no servidor fica fora.
14. **Teste de carga e testes com SQL real** só em contêiner MySQL descartável `cctcc-carga-mysql` (`127.0.0.1:3309`, tmpfs). O MySQL local do usuário e a VPS não são usados.
15. **R-06, marca persistente:** o ativo no ledger ganha `custodiaComprometida: true`, nunca removida. O MySQL ganha `vestigio.custodia_comprometida`, protegida por trigger (de 1 nunca volta a 0). O verificador acusa `NAO_CONFORMIDADE_OMITIDA`. Item com a marca recebido de novo volta a `CustodiaComprometida` (estende a regra S1).
16. **Nova perícia fica de fora:** `Armazenado → EmPericia` e `Periciado → EmPericia` continuam fechados (P-08 aberta).
17. **Pendência "Custódia comprometida" do Painel** continua pelo **estado**; a contagem da marca aparece à parte, como "Com não conformidade de lacre".
18. **"Seus vínculos" (R-07):** vínculos vigentes e vencidos (com data) do próprio usuário e a quantidade de vestígios só dos vigentes; os revogados não aparecem.
19. **`./custody.sh backup` passa a existir:** dump do MySQL (a senha fica dentro do contêiner e nunca é impressa), cópia da wallet e dos anexos, modo 0600, em `~/backups-custodychain/<data-hora>/`.

Depende do Rodrigo (sem travar): (a) BO como tipo de procedimento ou campo; (b) se 50 mil e os tempos bastam; (c) se o item com a marca volta a `Recebido` após a perícia (hoje: volta a CC); (d) P-08; (e) R-07: usuário, vínculos, validade e o que ele via; (f) contadores clicáveis no Painel.

## B. Contratos
Contrato único das consultas: `backend/contracts/consultas.json` (parâmetros, limites, enums, `ordenarPor`, pendências). API e frontend comparam suas constantes com ele em testes de paridade.

### B1. `GET /api/vestigios` (alterado)
Parâmetros opcionais: `pagina` (1..100000), `limite` (1..100, padrão 20); `ordenarPor` = `cadastro` (padrão) | `rotulo` | `estado` | `tipo` | `procedimento` | `coleta`, `direcao` = `asc` | `desc` (desempate sempre `v.id`); `rotulo` (D-1); `procedimento` (trecho de `pr.numero` OU `pr.nome_operacao`); `processoId` (id exato); `estado` (lista separada por vírgula, validada contra os 9 estados); `categoria` (código validado); `hash` (64 hex, do vestígio ou de qualquer anexo dele); `responsavel` (trecho do nome de `COALESCE(custodiante, criador)`); `lacre` (igual a qualquer lacre do vestígio); `coletaDe`, `coletaAte` (ISO UTC, inclusivos); `custodiante=eu`, `transitoPara=eu` (o servidor resolve "eu" pela sessão; nunca aceita id arbitrário); `destinacao=DETERMINADA|NENHUMA`; `comprometida=1`.
Textos até 80 caracteres, curingas do LIKE neutralizados (`contem()` existente). Erro: 400 `REQUISICAO_INVALIDA` dizendo o parâmetro.
Resposta: `{ vestigios, total, pagina, limite }`; página depois da última devolve lista vazia com o `total`. `Vestigio` = forma atual **+** `procedimentoNumero`, `procedimentoNome`, `custodiaComprometida: boolean`, `transferencia.origemNome`, `transferencia.destinoNome`; **−** `pseudonimo`. O mesmo vale para `GET /api/vestigios/:id`.
Escopo RN22 dentro da contagem e da página. RN-T10: uma gravação de `CONSULTA_EXTERNA` por chamada (entidade `vestigios`).
**Implementação obrigatória em duas consultas:** (1) `SELECT v.id … WHERE … ORDER BY … LIMIT/OFFSET`, só com as junções que filtro ou ordenação exigem (`processo`, `tipo_vestigio`), e o `COUNT` com as mesmas junções enxutas; (2) `SELECIONAR_VESTIGIO WHERE v.id IN (…)`, reordenado no JS. O repositório expõe `pesquisar({ filtros, ordenacao, limite, deslocamento, escopo })`, `contar({ filtros, escopo })` e `contarPorEstado({ escopo })`. O Arquivo passa a usar `pesquisar` com `estado = Armazenado` fixo.

### B2. `GET /api/arquivo` (alterado)
Ganha `rotulo`, `procedimento` (substitui `processo`), `lacre`, `coletaDe`, `coletaAte`, `ordenarPor`, `direcao`. Itens ganham `procedimentoNumero`, `procedimentoTipo`, `procedimentoNome`; perdem `pseudonimo`. Mantém a permissão `consultarArquivo` e `categorias` na resposta.

### B3. `GET /api/painel` (novo)
`{ porEstado: { <9 estados>: n }, comprometidos: n, pendencias: [{ codigo, rotulo, quantidade, caminho }], procedimentosVisiveis: n }`. Pendências vêm de uma tabela declarativa nova `api/src/domain/pendencias.js`, espelhada no `policy.js` do mock e comparada por paridade; cada pendência é um conjunto de filtros de B1 contado com `contar`. Regras de hoje: COLETOR: coletados para transferir; CUSTODIA: em trânsito para mim, prontos para armazenar (Recebido e Periciado), destinações para executar, coletados; PERITO: em trânsito, aguardando perícia (Recebido, EmPericia **e CustodiaComprometida**, por causa do R-06), periciados para devolver; ADMIN e EXTERNO: estado CC (EXTERNO com cargo MP também vê coletados). Entidade de auditoria: `painel`.

### B4. `GET /api/movimentacoes?pagina&limite&rotulo` (novo)
`{ movimentacoes: [{ id, vestigioId, rotuloRE, tipoVestigio, tipo: transferir|receber|recusar, em, de, para, origemNome, destinoNome, autorNome, confirmado, lacreConferido? }], total, pagina, limite }`. Fonte: `registro_ledger` com `evento_nome` em REMESSA_CRIAR, RECEBER ou RECUSAR e `estado <> 'FALHA'`, junto com `vestigio` para o escopo, `ORDER BY rl.id DESC`. Nomes por uma segunda consulta em `interveniente` com os ids da página (de `comando_json`). Descrição reusa `descreverEvento`.

### B5. `GET /api/processos?texto&tipo&pagina&limite` (alterado)
`{ processos: [{ id, numero, tipo, nomeOperacao }], total, pagina, limite }`; `pseudonimo` sai. Só ATIVOS, ordenados por número, com escopo de vínculo.

### B6. `GET /api/usuarios?texto&perfil&cargo&instituicao&situacao&pagina&limite` (alterado)
Só administrador. `{ usuarios, total, pagina, limite }`, ordenada por nome e depois id.

### B7. `GET /api/meus-vinculos` (novo, R-07)
`{ sujeitoAVinculo: bool, vinculos: [{ processo: { id, numero, tipo, nomeOperacao }, validaAte, situacao: VIGENTE|VENCIDO, vestigios: n|null }] }`; vazio para quem não é sujeito a vínculo. Entidade de auditoria: `vinculos`.

### B8. Contrato de dados do frontend (`lib/data/index.js`)
Saem `listarVestigios` e `listarProcessos`; entram `pesquisarVestigios(filtros)`, `obterPainel()`, `listarMovimentacoes(filtros)`, `pesquisarProcessos(filtros)`, `pesquisarUsuarios(filtros)`, `listarMeusVinculos()`; `consultarArquivo` é ampliado. Em `consultas.js` saem `carregarVestigiosComContexto`, `carregarMovimentacoes`, `criarResolvedorDeNome` e `listarUsuariosSePermitido` (os nomes passam a vir do servidor). Formatador único em `lib/format.js`: `rotuloDoProcedimento({ numero, tipo })` e `nomeSecundarioDoProcedimento`. O mock implementa a mesma semântica num módulo puro `lib/data/pesquisa.js`, com testes; a chave do mock vira `cc.mock.base.v7`.

### B9. Componentes
`DataTable.svelte` ganha **modo servidor** (props `total`, `pagina`, `aoMudarPagina`; sem `total` o modo cliente atual continua igual) e cabeçalho ordenável (`coluna.ordenavel`, `ordenacao`, `aoOrdenar`, `aria-sort`). `consultaPaginada.svelte.js` controla filtros aplicados, página, ordenação e carga. `Combobox.svelte` genérico (busca assíncrona, teclado, `role=combobox`/`listbox`) com usos finos `SeletorDeProcedimento` e `SeletorDeVestigio`. `RotuloDoVestigio.svelte` recebe `{ id, rotulo, simulado }`, lê `$sessao` e usa `podeUsuario(…, 'verificar')`; cores só por token. `MarcaNaoConformidade.svelte` aparece quando `custodiaComprometida && estado !== CC`.

### B10. Migration `015_escala_e_nao_conformidade.sql` (nenhuma anterior é editada)
1. Índices em `vestigio`: `ix_vestigio_estado (estado, id)`, `ix_vestigio_custodiante_estado (custodiante_atual_id, estado)`, `ix_vestigio_processo_estado (processo_id, estado)`, `ix_vestigio_coleta (data_hora_coleta)`.
2. `movimentacao`: `ix_movimentacao_destino_situacao (destino_id, situacao)`.
3. `descarte`: `ix_descarte_situacao_vestigio (situacao, vestigio_id)`.
4. `registro_ledger`: coluna gerada VIRTUAL `evento_nome = SUBSTRING_INDEX(evento,'#',1)` e `ix_registro_ledger_remessas (id, evento_nome, estado, vestigio_id)`. **Alterado na fatia 3 (09/12, medido em MySQL real):** o índice original `(evento_nome, id)` não era usado (as remessas são ~47% da outbox) e as movimentações passavam da meta com 50 mil vestígios (p95 552 a 1079 ms); o índice de cobertura em ordem de id, com contagem sem junção e página com junção adiada, levou o p95 a 146 a 203 ms. Evidência em `docs/medicoes/leitura-20261209/` e `leitura-20261209-antes-da-correcao/`.
5. `vestigio.custodia_comprometida TINYINT(1) NOT NULL DEFAULT 0`, preenchida com 1 quando `estado='CustodiaComprometida'` OU existe `movimentacao` com `lacre_confere=0 AND situacao='ACEITA'`.
6. `DROP` e `CREATE` de `trg_vestigio_bu` com **todas** as proteções da 011, mais `OLD.custodia_comprometida = 1 AND NEW.custodia_comprometida <> 1` → `SIGNAL`; formato legível por `adulteracao.js`.
7. A projeção `projetarEstado` passa a gravar `custodia_comprometida = custodia_comprometida OR (? = 'CustodiaComprometida')`.
Cada consulta canônica tem o `EXPLAIN ANALYZE` salvo pelo teste de carga; busca exata por RE, hash e lacre não pode varrer `vestigio`.

### B11. Chaincode (R-06), sequência 2 na VPS
- `TRANSICOES[CustodiaComprometida] = [Armazenado, EmTransporte, EmPericia]`, com espelho idêntico em `estadosDoVestigio.js` (API) e `estados.js` (frontend); testes de paridade comparam as três.
- `estadoAposRecebimento(estadoAnterior, lacreConfere, jaComprometida = false)` devolve CC se `jaComprometida || estadoAnterior === CC || !lacreConfere`; em `receberRemessa`, `jaComprometida = ativo.custodiaComprometida === true`.
- `aplicarOperacao` envolve o efeito: se `ativo.custodiaComprometida === true || ativo.estado === CC || proximo.estado === CC`, devolve `{ ...proximo, custodiaComprometida: true }`; fora disso o campo fica **ausente**, para os ativos sem não conformidade não mudarem de forma.
- Não muda: operações, payloads, códigos de erro, `operacoes-assinadas.json`, `regras-de-cargo.json`, R1, RN19, D-39.
- Compatibilidade com o ledger da sequência 1: o ativo antigo sem o campo recebe a marca pela regra derivada. Antes da sequência 2, todo ativo que já foi CC está em CC, em EmTransporte com `estadoAnterior` CC, em Armazenado ou em Descartado.
- Verificador da API: nova divergência `NAO_CONFORMIDADE_OMITIDA` em um sentido só (ledger diz comprometida por `custodiaComprometida`, estado CC ou `transferenciaPendente.estadoAnterior` CC e o MySQL diz 0); pulada quando `bancoAtrasado`. MySQL = 1 com ledger sem marca NÃO é divergência. O verificador externo não muda.
- Lista viva: o R-06 é imposto pelo chaincode; a seção H de `docs/spec-chaincode-regras-pendentes.md` passa a "decidido, implantado na sequência 2 quando o deploy acontecer".

## C. Fatiamento
- **Fatia 0** (feita): contrato `consultas.json`.
- **Fatia 1A (backend)**, **1B (frontend lib)** e **4a (só chaincode)** em paralelo.
- **Fatia 2 (telas)**, em dois agentes com arquivos disjuntos: B1 = T-02, T-04, T-05, T-09; B2 = T-06, T-11, T-10, `VinculosDoUsuario`, T-03, T-07, T-08. Os dois aplicam R-02 e R-04 nas suas telas. **Fatia 3 (teste de carga)** em paralelo com a 2.
- **Fatia 4b** (API e frontend do R-06) depois da 2. **Fatia 5** (UX R-07: cartão "Seus vínculos" no Painel e mensagens específicas nos estados vazios de T-06, T-08, T-11) depois da 2.
- **Fatia 6:** `./custody.sh backup` com teste, script dos `SINTETICO-*`, roteiro de implantação, atualização da seção H e do status em `revisao-rodrigo-09-12-2026.md`. A v4.1 (T-02 a T-11, dicionário de PROCESSO, máquina de estados, RN21, CT-04, CT-09) fica com a sessão principal.

## D. Testes
- Paridade: `consultas.json` × constantes da API e do frontend; `pendencias` da API × `policy.js`; `TRANSICOES` e `estadoAposRecebimento` nas três camadas.
- Contrato do repositório (memória e MySQL): cada filtro, combinações, ordenações com desempate, página além da última, curingas `%` e `_` neutralizados, RE exato e por trecho, escopo de vínculo na contagem e na página, uma gravação de `CONSULTA_EXTERNA` por chamada.
- HTTP: 400 por parâmetro inválido; `limite > 100` dá 400; `/api/usuarios` sem ser admin dá 403; `custodiante=<id>` rejeitado.
- Regressão: suítes atuais verdes (API 364, chaincode 121, frontend 164, gateway 28, wallet 28, verificador 17, shared 15, benchmark 24 e seeder 29); Arquivo, relatórios, verificador e `verificar-trilha` sem mudança de resultado; `adulteracao.js` lendo o trigger da 015.
- Chaincode (R-06): CC → EmPericia pelo perito custodiante e recusa a outro; a marca persiste por EmPericia → Periciado → reselagem → EmTransporte → recebimento (volta a CC); recusa preserva a marca; ativo antigo ganha a marca na próxima operação; `Armazenado → EmPericia` e `Periciado → EmPericia` seguem `CC_TRANSICAO_INVALIDA`; determinismo.
- Verificador: `NAO_CONFORMIDADE_OMITIDA` quando o MySQL zera a marca (banco em memória); ativo antigo sem marca com MySQL = 1 segue íntegro.
- R-07, `test/defensoria-fluxo.test.js` (pilha real em processo, só rotas HTTP): admin cria Externo/ADVOGADO/DPE e outro OAB; troca obrigatória de senha e login; sem vínculo tudo vazio e 404; vínculo sem validade no Ipê (2 vestígios, 1 Armazenado): processos, vestígios, Arquivo, detalhe, linha do tempo, integridade, laudos, painel, movimentações e relatório aparecem; vínculo com validade +1h em procedimento sem vestígio aparece em processos e em `meus-vinculos` com 0; relógio avança: VENCIDO e sai de processos; validade passada dá 400; DPE e OAB idênticos; `CONSULTA_EXTERNA` por chamada. Repetir com `CCTCC_TEST_DB=1` no contêiner descartável.
- Teste de carga (`backend/api/scripts/carga-leitura.js`, `npm run carga:leitura`, `./custody.sh carga-leitura`): massa sintética por SQL em banco `*_carga` com migrations 001 a 015 (1 procedimento a cada 100 vestígios com números CNJ/IPL/PIC/NF fictícios; ~300 usuários; Externo com vínculo a 20 procedimentos; estados 40% Armazenado, 15% Recebido, 10% Coletado, 5% EmTransporte com remessa pendente, 5% EmPericia, 10% Periciado, 5% CC, 10% Descartado; metade com anexo; ~3 movimentações por vestígio em `registro_ledger`). Medição pelo `criarApp` em processo com repositórios MySQL reais e sessão fixa por perfil. Cenários: páginas 1, do meio e última; cada filtro e uma combinação; cada ordenação; Painel por perfil; movimentações; Arquivo; usuários; detalhe e linha do tempo; perfil com escopo de vínculo. 5 aquecimentos, 30 repetições; também 10 clientes simultâneos × 30. Saída: p50/p95/máx, bytes por página, `EXPLAIN ANALYZE` e ambiente em `docs/medicoes/leitura-<data>/` (`ambiente.json`, `resultados.json`, `resultados.md`). Recusa rodar se o banco não terminar em `_carga` ou se for igual a `MYSQL_DATABASE` ou `MYSQL_TEST_DATABASE`.
- Dados da demonstração: mock com Ipê e Jatobá como PROCESSO com número CNJ/TJPA fictício (sequência 9xxxxxx, dígitos verificadores calculados), Buriti PROCESSO, Aroeira INQUERITO como `IPL 9000x/2026.xxxxxx`.

## E. Implantação na VPS (nada disso é executado sem o usuário)
Pré-requisitos do usuário: apelido SSH com root, o domínio, suítes verdes e um commit. Passos: (1) pacote por cima de `~/custodychain-tcc`, sem tocar `.env`, wallet, anexos e `run/`; (2) `./custody.sh backup` com serviços parados, conferindo "Dump completed" e modo 0600; (3) `./custody.sh stop`; (4) `querycommitted` deve dizer "Sequence 1" com a versão do chaincode implantado em 27/11, senão parar; (5) `./custody.sh deploy-cc` (sequência 2); (6) `./custody.sh up` (aplica a 015); (7) `procedimentos:encerrar-sinteticos` em simulação, conferir, depois `--aplicar`; (8) `bash docs/publicar-site-vps.sh DESTINO DOMINIO` (mantém `/var/www/custodychain.antigo`); (9) validação ao vivo por perfil `demo.*` (o usuário digita as senhas), buscas, links, R-06 (perito inicia a perícia no item CC, a marca aparece, verificador Íntegro), `verificar-trilha`, outbox sem FALHA; (10) volta atrás: frontend pela pasta `.antigo`, código pelo pacote anterior; a 015 só acrescenta; o chaincode não tem volta, mas é compatível com a API antiga.
