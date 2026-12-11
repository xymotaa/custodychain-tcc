# SPEC aprovado: R-08, procedimento pelo número no cadastro do vestígio (11/12/2026)

Aprovado pelo usuário em 11/12/2026 ("aprovado, pode implementar"), com os ajustes abaixo sobre o SPEC do `architecture`. Origem: R-08 em `docs/revisao-rodrigo-09-12-2026.md` (áudios do Rodrigo: "é só desvincular da lista suspensa e botar o número do processo").

## Decisões aprovadas
1. **D1 contrato:** rota separada e idempotente `POST /api/processos` (cria ou reaproveita pelo número), chamada **só no envio** da T-03: resolve o procedimento → calcula o `hashVestigio` com o id → `POST /api/vestigios` (inalterado). Motivo: o `hashVestigio` inclui o `processoId` (id do MySQL); não mudar o recorte do hash.
2. **D2 vínculo de criação (opção A, sem migration):** quem é sujeito a vínculo (EXTERNO; COLETOR com cargo DELEGADO) e cria um procedimento recebe, na mesma transação, um vínculo vigente: termo de registro JSON canônico gerado pela API `{ documento: 'TERMO_DE_REGISTRO_DE_PROCEDIMENTO', versao: 1, processoId, numero, tipo, intervenienteId, registradoEm }`, gravado no armazém por sha256; vínculo com `documento_tipo='OUTRO'`, `documento_nome='termo-registro-procedimento-<id>.json'`, sha256/tamanho do termo, `valida_ate` nulo, `concedido_por_id = interveniente_id`. Identificação sem coluna nova: `concedido_por_id = interveniente_id` → a API devolve `criadoPeloTitular: boolean` nos vínculos; a T-10 mostra "Vínculo de criação (registrado pelo próprio usuário)"; o admin revoga como qualquer vínculo.
3. **D3 número existente sem vínculo (sujeito a vínculo):** 403 `PROCEDIMENTO_SEM_VINCULO` ("Este número já está registrado e você não tem vínculo com ele. Peça o vínculo ao administrador."), sem revelar tipo, nome nem id; trilha `CONSULTA_EXTERNA_NEGADA` (entidade `processo`). Nunca vínculo automático sobre procedimento existente; nunca cadastro às cegas.
4. **D4 formato (AJUSTADO pelo usuário — número livre, aviso em vez de bloqueio):**
   - Normalização (módulo puro `backend/api/src/domain/procedimento.js`, espelhado em `frontend/src/lib/domain/procedimento.js`, vetores em `backend/contracts/procedimento-numero-vectors.json`): NFC, apara, junta espaços, maiúsculas.
   - **Aceita qualquer número em todos os tipos**: `^[A-Z0-9][A-Z0-9 ./-]*$`, 3 a 40 caracteres, ao menos um dígito.
   - Se o texto tiver só dígitos, `.`, `-` e espaços e exatamente **20 dígitos**, vira a forma canônica CNJ `NNNNNNN-DD.AAAA.J.TR.OOOO` (em qualquer tipo).
   - Dígito verificador CNJ (`BigInt(NNNNNNNAAAAJTROOOODD) % 97n === 1n`) **não bloqueia**: a API devolve `avisos: ['CNJ_DIGITO_VERIFICADOR']` (ou equivalente) e a T-03 mostra "Confira o número: os dígitos verificadores do CNJ não conferem." antes do envio; o envio continua permitido.
   - A busca do existente vem antes da validação (pela forma básica e pela canônica CNJ): números antigos fora do padrão continuam reutilizáveis.
   - Tipo: um dos 4 (`INQUERITO`, `PROCESSO`, `PIC`, `NOTICIA_DE_FATO`). Nome da operação opcional, até 120; vazio vira null.
5. **D5 tipo por cargo:** sem restrição; qualquer perfil que pode `cadastrar` (Central, Agente coletor, Delegado, MP) cria qualquer tipo. Juiz e Defesa: 403 `CARGO_SEM_PERMISSAO`; Admin e Perito: 403.
6. **D6 sintéticos:** sem mudança (script `procedimentos:encerrar-sinteticos` existente; sementes do mock e chave `cc.mock.base.v7` inalteradas).
7. **Texto de ajuda sob o campo: nenhum** (decisão do usuário de não ter textos de exemplo). Só os avisos de estado: "Número não registrado: o procedimento será criado ao registrar o vestígio." e, para sujeito a vínculo, "Você terá acesso a ele pelo vínculo de criação."; e o aviso do CNJ quando couber.
8. **D7 trilha:** `PROCEDIMENTO_CRIADO` (entidade `processo`) e `VINCULO_CONCEDIDO` (entidade `vinculo_processo`) na mesma transação do `INSERT`; sujeito a vínculo que reaproveita um vinculado grava `CONSULTA_EXTERNA`.

## Contrato `POST /api/processos`
Corpo `{ numero, tipo, nomeOperacao? }`.
- 201 `{ processo: { id, numero, tipo, nomeOperacao }, criado: true, avisos }` · 200 `{ ..., criado: false, avisos }` (ATIVO, mesmo tipo, visível).
- 400 `REQUISICAO_INVALIDA` (formato/tipo/nome); 403 `ACESSO_NEGADO`/`CARGO_SEM_PERMISSAO`; 403 `PROCEDIMENTO_SEM_VINCULO` (também quando tipo/situação diferem, para sujeito a vínculo); 409 `PROCEDIMENTO_TIPO_DIVERGENTE` (visível, outro tipo; cita o registrado); 409 `PROCEDIMENTO_INATIVO` (visível, não ATIVO).
- Algoritmo `garantir`: permissão → valida tipo/nome → chaves de busca → busca fora de transação → se existe, trata; se não, valida formato, abre transação: INSERT processo (ATIVO) → `PROCEDIMENTO_CRIADO` → se sujeito a vínculo: termo, `armazem.gravar`, `vinculos.inserir`, `VINCULO_CONCEDIDO` → commit. Em `ER_DUP_ENTRY` (`uq_processo_numero`): rollback, nova busca, trata como existente.
- Frontend: `garantirProcedimento({ numero, tipo, nomeOperacao })` no `CONTRATO` (`lib/data/index.js`), no http e no mock; `listarVinculos` com `criadoPeloTitular`.

## Fronteiras
Sem migration, sem chaincode, sem mudança em `hashVestigio`/RE/RC/ledger/verificadores. SQL de `processo` em `repositorioDeVestigios.js` (`buscarProcessoPorNumeros`, `inserirProcesso`); `application/processos.js` ganha `garantir` (recebe o `armazem` na composição); rota em `http/app.js`; `criadoPeloTitular` em vínculos (repo, fake, aplicação). Mock (`mockCore.js`, `mockAdapter.js`) com a mesma semântica.

## UI (T-03, padrão visual atual)
Novo `frontend/src/lib/ui/CampoDeProcedimento.svelte`: combobox ARIA com `aria-autocomplete="list"`, texto livre, sugestões via `pesquisarProcessos` (já filtradas pelo vínculo), classes de `controle.js`/`posicaoDaLista.js`, cores só por token, **sem placeholder**. Estados: vazio; existente (tipo e nome só leitura); novo (Select de tipo obrigatório, sem padrão, + Input "Nome da operação (opcional)", máx. 120); aviso do CNJ. T-03: troca o seletor pelo campo; cartão do hash no estado novo: "O hash é calculado ao registrar, depois de criado o procedimento."; `registrar()`: `garantirProcedimento` (se não veio de sugestão) → hash com o id → `cadastrarVestigio`; aviso quando criado; se o cadastro do vestígio falhar depois de criado o procedimento, guardar o id e avisar ("Procedimento X registrado; o vestígio não foi registrado: …"); "Cadastrar outro" limpa o campo. `VinculosDoUsuario.svelte`: rótulo do vínculo de criação. Não alterar `Combobox.svelte` nem `SeletorDeProcedimento.svelte` (usados em T-08 e Vínculos). Preservar o redesenho não commitado.

## Validação
API (suíte padrão, banco em memória): vetores; 201/200; 409 tipo/inativo; 403 por perfil e cargo; vínculo de criação com termo (sha conferido) e trilha na mesma transação; falha simulada da trilha desfaz tudo; 403 `PROCEDIMENTO_SEM_VINCULO` sem vazar dados e com `CONSULTA_EXTERNA_NEGADA`; com vínculo 200 e `CONSULTA_EXTERNA`; Agente/Central reaproveitam sem vínculo; `ER_DUP_ENTRY` → existente; aviso de CNJ sem bloqueio; ciclo criar → cadastrar com o id → Delegado vê → hash aceito → RC igual no segundo vestígio; HTTP (códigos e formato); `criadoPeloTitular`. API com MySQL descartável (`npm run test:integracao-descartavel`, contêiner 3309): contrato do repositório e corrida real (Agente+Central: 201 e 200 mesmo id; dois Delegados: 201 e 403); trigger `trg_processo_bu` intacto. Frontend: vetores, mock (mesmos cenários), httpAdapter, estado do campo, build. Regressão de todas as suítes. Roteiro manual por perfil (mock e api) para o usuário.

## Documentação (no mesmo dia)
`docs/spec-chaincode-regras-pendentes.md` seção B (criação pelo número/normalização, vínculo de criação, recusa sem vínculo — só no MySQL, RN15); status do R-08 em `docs/revisao-rodrigo-09-12-2026.md`. A v4.1 e o `claude.md` ficam com a sessão principal.

## Riscos
Erro de digitação permanente (número imutável, RN03); duplicata por grafia diferente fora do CNJ; ocupação de número por sujeito a vínculo (mitigada por trilha e revogação); revelação da existência do número (inerente); termo como documento `OUTRO` por convenção; conflito com o redesenho não commitado; depende da implantação de 09/12 (migration 015).

## VPS
Só API e frontend (API antes do frontend). Sem migration, sem `deploy-cc`.
