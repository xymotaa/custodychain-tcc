// Autoria: Lucas Barros Mota (2026)
// Massa sintética do teste de carga de leitura, gerada por SQL direto (INSERT ... SELECT sobre uma tabela de números) no banco `*_carga`.
// Tudo é FICTÍCIO (números de procedimento, nomes, hashes derivados do contador). A distribuição segue o SPEC (09/12/2026, seção D):
//   - 1 procedimento a cada 100 vestígios (PROCESSO com número no formato CNJ, INQUERITO "IPL", PIC, NOTICIA_DE_FATO);
//   - 300 usuários; um Externo (juiz) com vínculo vigente a 20 procedimentos;
//   - estados: 40% Armazenado, 15% Recebido, 10% Coletado, 5% EmTransporte (remessa pendente), 5% EmPericia, 10% Periciado,
//     5% CustodiaComprometida, 10% Descartado (com descarte EXECUTADO); metade dos vestígios com anexo;
//   - registro_ledger PUBLICADO com a cadeia de eventos de cada estado (a remessa tem os eventos de remessa que a consulta de movimentações lê).
// A migration 015 NÃO é aplicada aqui: o chamador aplica 001 a 014, chama `gerarMassa` e depois aplica a 015 sobre a massa povoada
// (é o caso real da VPS). Por isso nada abaixo cita `custodia_comprometida` nem `evento_nome`.
'use strict';

const { ETAPA_E_FASE_POR_ESTADO, ESTADOS_DO_VESTIGIO: E } = require('../../src/domain/estadosDoVestigio');

const VESTIGIOS_POR_PROCEDIMENTO = 100;
const PROCEDIMENTOS_DO_EXTERNO = 20;
const ANO_DA_MASSA = 2026;
const SENHA_NAO_UTILIZAVEL = 'sem-senha-carga';
const TAMANHO_DO_ENVELOPE_BYTES = 1000;
const VESTIGIOS_POR_LOTE_DO_LEDGER = 1000;

const PERFIL = Object.freeze({ ADMIN: 1, CUSTODIA: 2, COLETOR: 3, PERITO: 4, EXTERNO: 5 });
const USUARIOS_GENERICOS = Object.freeze([
  { perfilId: PERFIL.ADMIN, codigo: 'ADMIN', quantidade: 3 },
  { perfilId: PERFIL.CUSTODIA, codigo: 'CUSTODIA', quantidade: 30 },
  { perfilId: PERFIL.COLETOR, codigo: 'COLETOR', quantidade: 150, cargo: "IF(n.n % 5 = 0, 'DELEGADO', NULL)" },
  { perfilId: PERFIL.PERITO, codigo: 'PERITO', quantidade: 40 },
  {
    perfilId: PERFIL.EXTERNO, codigo: 'EXTERNO', quantidade: 72,
    cargo: "ELT(1 + n.n % 3, 'JUIZ', 'MINISTERIO_PUBLICO', 'ADVOGADO')", instituicao: "IF(n.n % 3 = 2, IF(n.n % 2 = 0, 'OAB', 'DPE'), NULL)",
  },
]);
/** Usuários das sessões fixas da medição (um por perfil); o externo é juiz, sujeito a vínculo. */
const USUARIOS_DE_SESSAO = Object.freeze([
  { chave: 'admin', perfilId: PERFIL.ADMIN, cargo: null },
  { chave: 'central', perfilId: PERFIL.CUSTODIA, cargo: null },
  { chave: 'coletor', perfilId: PERFIL.COLETOR, cargo: null },
  { chave: 'perito', perfilId: PERFIL.PERITO, cargo: null },
  { chave: 'externo', perfilId: PERFIL.EXTERNO, cargo: 'JUIZ' },
]);

/** Estado de cada resto de n % 20 (20 posições = 100%). */
const ESTADO_POR_POSICAO = Object.freeze([
  ...Array(8).fill(E.ARMAZENADO), ...Array(3).fill(E.RECEBIDO), ...Array(2).fill(E.COLETADO), E.EM_TRANSPORTE, E.EM_PERICIA,
  ...Array(2).fill(E.PERICIADO), E.CUSTODIA_COMPROMETIDA, ...Array(2).fill(E.DESCARTADO),
]);
/** Em cada 40 vestígios um Armazenado também carrega a marca de não conformidade (o lacre já divergiu e foi tratado na perícia). */
const RESTO_DO_ARMAZENADO_COM_MARCA = 3;
const MODULO_DA_MARCA = 40;
/** Um em cada 25 Armazenados tem uma destinação DETERMINADA aguardando a Central. */
const MODULO_DA_DETERMINADA = 25;

/** Eventos do ledger por estado final: a cadeia que levou o vestígio até ali. */
const EVENTOS = Object.freeze([
  { k: 1, nome: 'VESTIGIO_COLETA_REGISTRAR' },
  { k: 2, nome: 'VESTIGIO_REMESSA_CRIAR' },
  { k: 3, nome: 'VESTIGIO_REMESSA_RECEBER' },
  { k: 4, nome: 'VESTIGIO_PERICIA_INICIAR' },
  { k: 5, nome: 'VESTIGIO_LAUDO_EMITIR' },
  { k: 6, nome: 'VESTIGIO_GUARDA_REGISTRAR' },
  { k: 7, nome: 'VESTIGIO_DESTINACAO_DETERMINAR' },
  { k: 8, nome: 'VESTIGIO_DESTINACAO_EXECUTAR' },
]);
const EVENTOS_POR_ESTADO = Object.freeze({
  [E.COLETADO]: [1],
  [E.EM_TRANSPORTE]: [1, 2],
  [E.RECEBIDO]: [1, 2, 3],
  [E.CUSTODIA_COMPROMETIDA]: [1, 2, 3],
  [E.EM_PERICIA]: [1, 2, 3, 4],
  [E.PERICIADO]: [1, 2, 3, 4, 5],
  [E.ARMAZENADO]: [1, 2, 3, 6],
  [E.DESCARTADO]: [1, 2, 3, 6, 7, 8],
});

const procedimentosParaTamanho = (tamanho) => Math.ceil(tamanho / VESTIGIOS_POR_PROCEDIMENTO);

const NUMERO_DO_PROCEDIMENTO = `ELT(1 + n.n % 4,
  CONCAT(LPAD(9000000 + n.n, 7, '0'), '-', LPAD(n.n % 97, 2, '0'), '.${ANO_DA_MASSA}.8.14.', LPAD(n.n % 1000, 4, '0')),
  CONCAT('IPL ', LPAD(n.n, 5, '0'), '/${ANO_DA_MASSA}.', LPAD(900000 + n.n, 6, '0')),
  CONCAT('PIC ', LPAD(n.n, 6, '0'), '/${ANO_DA_MASSA}'),
  CONCAT('NF ', LPAD(n.n, 6, '0'), '/${ANO_DA_MASSA}'))`;

/** Cada passo é uma instrução SQL (texto + valores ligados), executada em ordem. */
function passosDaMassa({ tamanho, idDoPrimeiroProcedimento, idDoPrimeiroVestigio }) {
  const procedimentos = procedimentosParaTamanho(tamanho);
  /** Um usuário ativo do perfil, escolhido pelo contador `chave` (variável de sessão com a quantidade de usuários do perfil). */
  const usuarioDoPerfil = (perfilId, quantidade, chave = 'n.n') => `(SELECT u.id FROM carga_usuario_por_perfil u WHERE u.perfil_id = ${perfilId} AND u.seq = 1 + ${chave} % ${quantidade})`;

  const passos = [];
  const passo = (nome, sql, valores = []) => passos.push({ nome, sql, valores });

  passo('tabela de números', 'CREATE TABLE carga_n (n INT UNSIGNED NOT NULL PRIMARY KEY)');
  passo('números', 'INSERT INTO carga_n WITH RECURSIVE s (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < ?) SELECT n FROM s', [tamanho]);

  passo('usuários de sessão', `
    INSERT INTO interveniente (perfil_id, login, nome, did, senha_hash, deve_trocar_senha, identidade_estado, situacao, ativado_em, cargo)
    VALUES ${USUARIOS_DE_SESSAO.map((u) => `(${u.perfilId}, 'carga.sessao.${u.chave}', 'Carga Sessao ${u.chave}', 'did:legal:carga:sessao:${u.chave}', '${SENHA_NAO_UTILIZAVEL}', 0, 'ATIVA', 'ATIVO', UTC_TIMESTAMP(6), ${u.cargo ? `'${u.cargo}'` : 'NULL'})`).join(', ')}`);
  for (const { perfilId, codigo, quantidade, cargo = 'NULL', instituicao = 'NULL' } of USUARIOS_GENERICOS) {
    const minusculo = codigo.toLowerCase();
    passo(`usuários ${codigo}`, `
      INSERT INTO interveniente (perfil_id, login, nome, matricula, did, senha_hash, deve_trocar_senha, identidade_estado, situacao, ativado_em, cargo, instituicao)
      SELECT ${perfilId}, CONCAT('carga.${minusculo}.', LPAD(n.n, 3, '0')), CONCAT('Carga ${codigo} ', LPAD(n.n, 4, '0')), CONCAT('M', LPAD(n.n, 5, '0')),
             CONCAT('did:legal:carga:${minusculo}:', LPAD(n.n, 4, '0')), '${SENHA_NAO_UTILIZAVEL}', 0, 'ATIVA',
             CASE WHEN n.n % 20 = 0 THEN 'REVOGADO' WHEN n.n % 10 = 1 THEN 'GERADO' ELSE 'ATIVO' END, UTC_TIMESTAMP(6), ${cargo}, ${instituicao}
        FROM carga_n n WHERE n.n <= ${quantidade} ORDER BY n.n`);
  }
  passo('usuários por perfil (só ATIVO)', `
    CREATE TABLE carga_usuario_por_perfil (perfil_id TINYINT UNSIGNED NOT NULL, seq INT NOT NULL, id BIGINT NOT NULL, PRIMARY KEY (perfil_id, seq))
      AS SELECT perfil_id, ROW_NUMBER() OVER (PARTITION BY perfil_id ORDER BY id) AS seq, id FROM interveniente WHERE situacao = 'ATIVO'`);

  passo('procedimentos', `
    INSERT INTO processo (numero, nome_operacao, orgao_origem, data_abertura, situacao, tipo)
    SELECT ${NUMERO_DO_PROCEDIMENTO}, CONCAT('Operação Carga ', LPAD(n.n, 4, '0')), 'Órgão fictício de carga', '${ANO_DA_MASSA}-01-02', 'ATIVO',
           ELT(1 + n.n % 4, 'PROCESSO', 'INQUERITO', 'PIC', 'NOTICIA_DE_FATO')
      FROM carga_n n WHERE n.n <= ? ORDER BY n.n`, [procedimentos]);

  passo('estados por posição', 'CREATE TABLE carga_posicao (pos TINYINT UNSIGNED NOT NULL PRIMARY KEY, estado VARCHAR(30) NOT NULL, etapa TINYINT UNSIGNED NOT NULL, fase VARCHAR(10) NOT NULL)');
  passo('estados por posição (linhas)', `INSERT INTO carga_posicao (pos, estado, etapa, fase) VALUES ${ESTADO_POR_POSICAO.map((estado, pos) => {
    const { etapa, fase } = ETAPA_E_FASE_POR_ESTADO[estado];
    return `(${pos}, '${estado}', ${etapa}, '${fase}')`;
  }).join(', ')}`);

  passo('vestígios', `
    INSERT INTO vestigio (processo_id, tipo_vestigio_id, rotulo_evidencia, rotulo_conjunto, asset_ref, descricao, hash_sha256, estado, etapa_atual,
                          fase_atual, ancoragem, local_coleta, data_hora_coleta, custodiante_atual_id, criador_id, criado_em)
    SELECT ? + (n.n - 1) DIV ${VESTIGIOS_POR_PROCEDIMENTO}, 1 + n.n % 17, CONCAT('RE-${ANO_DA_MASSA}-', LPAD(n.n, GREATEST(4, CHAR_LENGTH(n.n)), '0')),
           CONCAT('RC-${ANO_DA_MASSA}-', LPAD(1 + (n.n - 1) DIV ${VESTIGIOS_POR_PROCEDIMENTO}, 4, '0')), UUID(), CONCAT('Vestígio sintético ', n.n),
           SHA2(CONCAT('vestigio-', n.n), 256), p.estado, p.etapa, p.fase, 'ANCORADO', CONCAT('Local de coleta ', 1 + n.n % 50),
           TIMESTAMPADD(MINUTE, (n.n * 53) % 400000, '${ANO_DA_MASSA}-01-01 00:00:00'),
           CASE p.estado
             WHEN '${E.COLETADO}' THEN ${usuarioDoPerfil(PERFIL.COLETOR, '@coletores')}
             WHEN '${E.EM_TRANSPORTE}' THEN ${usuarioDoPerfil(PERFIL.COLETOR, '@coletores')}
             WHEN '${E.EM_PERICIA}' THEN ${usuarioDoPerfil(PERFIL.PERITO, '@peritos')}
             ELSE ${usuarioDoPerfil(PERFIL.CUSTODIA, '@centrais')} END,
           ${usuarioDoPerfil(PERFIL.COLETOR, '@coletores')}, TIMESTAMPADD(MINUTE, ((n.n * 53) % 400000) + 30, '${ANO_DA_MASSA}-01-01 00:00:00')
      FROM carga_n n JOIN carga_posicao p ON p.pos = n.n % 20
     ORDER BY n.n`, [idDoPrimeiroProcedimento]);

  passo('lacres', `
    INSERT INTO lacre (vestigio_id, numero, situacao, aplicado_por_id, aplicado_em)
    SELECT v.id, CONCAT('LAC-', LPAD(v.id, 6, '0')), 'INTACTO', v.criador_id, v.criado_em FROM vestigio v ORDER BY v.id`);

  passo('anexos (metade dos vestígios)', `
    INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, hash_sha256, tamanho_bytes, enviado_por_id, enviado_em)
    SELECT v.id, 'FOTOGRAFIA', CONCAT('foto-', v.id, '.jpg'), SHA2(CONCAT('anexo-', v.id), 256), 120000, v.criador_id, v.criado_em
      FROM vestigio v WHERE v.id % 2 = 0 ORDER BY v.id`);
  passo('anexos de autorização (destinação)', `
    INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, hash_sha256, tamanho_bytes, enviado_por_id, enviado_em)
    SELECT v.id, 'AUTORIZACAO', CONCAT('decisao-', v.id, '.pdf'), SHA2(CONCAT('decisao-', v.id), 256), 80000, v.criador_id, v.criado_em
      FROM vestigio v WHERE v.estado = '${E.DESCARTADO}' OR (v.estado = '${E.ARMAZENADO}' AND v.id % ${MODULO_DA_DETERMINADA} = 0) ORDER BY v.id`);

  passo('remessas (movimentacao)', `
    INSERT INTO movimentacao (vestigio_id, tipo, etapa, situacao, origem_id, destino_id, criado_por_id, aprovado_por_id, estado_anterior,
                              remessa_operation_id, data_hora_saida, data_hora_chegada, lacre_confere, criado_em)
    SELECT v.id, 'REMESSA', 6, IF(v.estado = '${E.EM_TRANSPORTE}', 'PENDENTE', 'ACEITA'), v.criador_id,
           ${usuarioDoPerfil(PERFIL.CUSTODIA, '@centrais', 'v.id')}, v.criador_id,
           IF(v.estado = '${E.EM_TRANSPORTE}', NULL, ${usuarioDoPerfil(PERFIL.CUSTODIA, '@centrais', 'v.id')}),
           '${E.COLETADO}', CONCAT('carga-remessa-', v.id), TIMESTAMPADD(MINUTE, 10, v.criado_em),
           IF(v.estado = '${E.EM_TRANSPORTE}', NULL, TIMESTAMPADD(MINUTE, 70, v.criado_em)),
           IF(v.estado = '${E.EM_TRANSPORTE}', NULL, IF(v.estado = '${E.CUSTODIA_COMPROMETIDA}', 0, 1)), TIMESTAMPADD(MINUTE, 10, v.criado_em)
      FROM vestigio v WHERE v.estado <> '${E.COLETADO}' ORDER BY v.id`);

  passo('eventos do ledger por estado', `CREATE TABLE carga_evento_do_estado (estado VARCHAR(30) NOT NULL, k TINYINT UNSIGNED NOT NULL, nome VARCHAR(40) NOT NULL, PRIMARY KEY (estado, k))`);
  const linhasDeEventos = Object.entries(EVENTOS_POR_ESTADO).flatMap(([estado, ks]) => ks.map((k) => `('${estado}', ${k}, '${EVENTOS.find((e) => e.k === k).nome}')`));
  passo('eventos do ledger por estado (linhas)', `INSERT INTO carga_evento_do_estado (estado, k, nome) VALUES ${linhasDeEventos.join(', ')}`);

  // O destinatário da remessa é a Central que depois recebe, guarda e executa: junção (não subconsulta correlacionada, que varre a tabela).
  const centralDoVestigio = 'm.destino_id';
  const inserirEventosDoLedger = (de, ate) => passo(`registro_ledger (PUBLICADO) vestígios ${de} a ${ate}`, `
    INSERT INTO registro_ledger (operation_id, tipo_envelope, envelope_json, hash_canonico, comando_json, agregado_id, solicitante_id, entidade_origem,
                                 registro_origem_id, evento, vestigio_id, estado, tentativas, tx_hash, bloco, criado_em, ancorado_em)
    SELECT CONCAT('carga-op-', v.id, '-', e.k), 'OPERACAO_ASSINADA',
           CONCAT('{"operation":{"operationId":"carga-op-', v.id, '-', e.k, '","enchimento":"', REPEAT('a', ${TAMANHO_DO_ENVELOPE_BYTES}), '"}}'),
           SHA2(CONCAT('carga-op-', v.id, '-', e.k), 256),
           CASE e.k
             WHEN 1 THEN JSON_OBJECT('vestigioId', v.id, 'autorId', v.criador_id)
             WHEN 2 THEN JSON_OBJECT('de', '${E.COLETADO}', 'para', '${E.EM_TRANSPORTE}', 'autorId', v.criador_id, 'destinoId', ${centralDoVestigio})
             WHEN 3 THEN JSON_OBJECT('de', '${E.EM_TRANSPORTE}', 'para', IF(v.estado = '${E.CUSTODIA_COMPROMETIDA}', '${E.CUSTODIA_COMPROMETIDA}', '${E.RECEBIDO}'),
                                      'origemId', v.criador_id, 'lacreConfere', v.estado <> '${E.CUSTODIA_COMPROMETIDA}')
             WHEN 4 THEN JSON_OBJECT('de', '${E.RECEBIDO}', 'para', '${E.EM_PERICIA}', 'justificativa', 'Exame pericial sintético')
             WHEN 5 THEN JSON_OBJECT('de', '${E.EM_PERICIA}', 'para', '${E.PERICIADO}', 'laudoVersao', 1)
             WHEN 6 THEN JSON_OBJECT('de', '${E.RECEBIDO}', 'para', '${E.ARMAZENADO}')
             WHEN 7 THEN JSON_OBJECT('de', '${E.ARMAZENADO}', 'para', '${E.ARMAZENADO}', 'tipoDestinacao', 'DESCARTE')
             ELSE JSON_OBJECT('de', '${E.ARMAZENADO}', 'para', '${E.DESCARTADO}', 'tipoDestinacao', 'DESCARTE') END,
           CONCAT('vestigio:', v.id),
           CASE WHEN e.k IN (1, 2) THEN v.criador_id WHEN e.k = 4 OR e.k = 5 THEN ${usuarioDoPerfil(PERFIL.PERITO, '@peritos', 'v.id')} ELSE ${centralDoVestigio} END,
           'vestigio', v.id, CONCAT(e.nome, '#1'), v.id, 'PUBLICADO', 1, SHA2(CONCAT('tx-', v.id, '-', e.k), 256), v.id * 10 + e.k,
           TIMESTAMPADD(MINUTE, 7 * e.k, v.criado_em), TIMESTAMPADD(SECOND, 2, TIMESTAMPADD(MINUTE, 7 * e.k, v.criado_em))
      FROM vestigio v JOIN carga_evento_do_estado e ON e.estado = v.estado LEFT JOIN movimentacao m ON m.vestigio_id = v.id
     WHERE v.id BETWEEN ? AND ?
     ORDER BY v.id, e.k`, [de, ate]);
  // Em lotes: um único INSERT de ~1 KB por evento estoura o log de redo (100 MB) do MySQL padrão e leva minutos.
  for (let de = idDoPrimeiroVestigio; de < idDoPrimeiroVestigio + tamanho; de += VESTIGIOS_POR_LOTE_DO_LEDGER) {
    inserirEventosDoLedger(de, Math.min(de + VESTIGIOS_POR_LOTE_DO_LEDGER, idDoPrimeiroVestigio + tamanho) - 1);
  }

  passo('descartes EXECUTADOS e DETERMINADOS', `
    INSERT INTO descarte (vestigio_id, tipo, did_magistrado, autorizacao_anexo_id, observacao, situacao, fluxo, determinado_por_id, determinacao_operation_id,
                          numero_documento_decisao, determinada_em, executado_por_id, execucao_operation_id, executor_matricula, data_hora_encerramento,
                          numero_documento_encerramento, local_destinacao, executado_em)
    SELECT v.id, 'DESCARTE', 'did:legal:carga:sessao:externo', a.id, 'Descarte sintético de carga',
           IF(v.estado = '${E.DESCARTADO}', 'EXECUTADA', 'DETERMINADA'), 'DETERMINACAO',
           (SELECT i.id FROM interveniente i WHERE i.login = 'carga.sessao.externo'), CONCAT('carga-determinacao-', v.id), CONCAT('DEC-', v.id),
           TIMESTAMPADD(DAY, 1, v.criado_em),
           IF(v.estado = '${E.DESCARTADO}', ${usuarioDoPerfil(PERFIL.CUSTODIA, '@centrais', 'v.id')}, NULL),
           IF(v.estado = '${E.DESCARTADO}', CONCAT('carga-execucao-', v.id), NULL),
           IF(v.estado = '${E.DESCARTADO}', 'M00001', NULL),
           IF(v.estado = '${E.DESCARTADO}', TIMESTAMPADD(DAY, 2, v.criado_em), NULL),
           IF(v.estado = '${E.DESCARTADO}', CONCAT('ENC-', v.id), NULL), IF(v.estado = '${E.DESCARTADO}', 'Depósito fictício de carga', NULL),
           IF(v.estado = '${E.DESCARTADO}', TIMESTAMPADD(DAY, 2, v.criado_em), NULL)
      FROM vestigio v JOIN anexo a ON a.vestigio_id = v.id AND a.tipo = 'AUTORIZACAO' ORDER BY v.id`);

  passo('vínculos do externo', `
    INSERT INTO vinculo_processo (interveniente_id, processo_id, documento_tipo, documento_numero, documento_nome, documento_sha256, documento_tamanho,
                                  concedido_por_id, vigente)
    SELECT (SELECT i.id FROM interveniente i WHERE i.login = 'carga.sessao.externo'), pr.id, 'PORTARIA', CONCAT('PORT-', pr.id), 'portaria-sintetica.pdf',
           SHA2(CONCAT('vinculo-', pr.id), 256), 50000, (SELECT i.id FROM interveniente i WHERE i.login = 'carga.sessao.admin'), 1
      FROM processo pr WHERE pr.id >= ? AND (pr.id - ?) % ? = 0 ORDER BY pr.id LIMIT ${PROCEDIMENTOS_DO_EXTERNO}`,
  [idDoPrimeiroProcedimento, idDoPrimeiroProcedimento, Math.max(1, Math.floor(procedimentos / PROCEDIMENTOS_DO_EXTERNO))]);

  return passos;
}

/** Marca de não conformidade em 1 de cada 40 vestígios Armazenados (depois da 015, que criou a coluna). Só existe depois da migration. */
const SQL_DA_MARCA_EXTRA = `UPDATE vestigio SET custodia_comprometida = 1 WHERE estado = '${E.ARMAZENADO}' AND id % ${MODULO_DA_MARCA} = ${RESTO_DO_ARMAZENADO_COM_MARCA}`;

async function gerarMassa(conexao, { tamanho, aoAvancar = () => {} }) {
  const [[{ proximoId }]] = await conexao.query("SELECT COALESCE(MAX(id), 0) + 1 AS proximoId FROM processo");
  await conexao.query('SET SESSION cte_max_recursion_depth = ?', [Math.max(tamanho, 1000) + 10]);
  const [[{ proximoIdDoVestigio }]] = await conexao.query('SELECT COALESCE(MAX(id), 0) + 1 AS proximoIdDoVestigio FROM vestigio');
  const passos = passosDaMassa({ tamanho, idDoPrimeiroProcedimento: Number(proximoId), idDoPrimeiroVestigio: Number(proximoIdDoVestigio) });
  for (const { nome, sql, valores } of passos) {
    await conexao.query(sql, valores);
    if (nome === 'usuários por perfil (só ATIVO)') {
      const [[contagem]] = await conexao.query(`SELECT
        SUM(perfil_id = ${PERFIL.COLETOR}) AS coletores, SUM(perfil_id = ${PERFIL.PERITO}) AS peritos, SUM(perfil_id = ${PERFIL.CUSTODIA}) AS centrais FROM carga_usuario_por_perfil`);
      await conexao.query('SET @coletores = ?, @peritos = ?, @centrais = ?', [Number(contagem.coletores), Number(contagem.peritos), Number(contagem.centrais)]);
    }
    aoAvancar(nome);
  }
  await conexao.query('DROP TABLE carga_evento_do_estado, carga_posicao, carga_usuario_por_perfil, carga_n');
}

/** Conta o que foi gerado (para o relatório e para conferir a distribuição). */
async function descreverMassa(conexao) {
  const um = async (sql) => Number((await conexao.query(sql))[0][0].total);
  const [porEstado] = await conexao.query('SELECT estado, COUNT(*) AS total FROM vestigio GROUP BY estado ORDER BY estado');
  const [porTipo] = await conexao.query('SELECT tipo, COUNT(*) AS total FROM processo GROUP BY tipo ORDER BY tipo');
  return {
    vestigios: await um('SELECT COUNT(*) AS total FROM vestigio'),
    vestigiosPorEstado: Object.fromEntries(porEstado.map((linha) => [linha.estado, Number(linha.total)])),
    procedimentos: await um('SELECT COUNT(*) AS total FROM processo'),
    procedimentosPorTipo: Object.fromEntries(porTipo.map((linha) => [linha.tipo, Number(linha.total)])),
    usuarios: await um('SELECT COUNT(*) AS total FROM interveniente'),
    anexos: await um('SELECT COUNT(*) AS total FROM anexo'),
    lacres: await um('SELECT COUNT(*) AS total FROM lacre'),
    movimentacoes: await um('SELECT COUNT(*) AS total FROM movimentacao'),
    registrosDoLedger: await um('SELECT COUNT(*) AS total FROM registro_ledger'),
    registrosDeRemessaNoLedger: await um("SELECT COUNT(*) AS total FROM registro_ledger WHERE evento LIKE 'VESTIGIO\\_REMESSA\\_%'"),
    descartes: await um('SELECT COUNT(*) AS total FROM descarte'),
    vinculosVigentes: await um('SELECT COUNT(*) AS total FROM vinculo_processo WHERE vigente = 1'),
    vestigiosComMarcaDeNaoConformidade: await um('SELECT COUNT(*) AS total FROM vestigio WHERE custodia_comprometida = 1').catch(() => null),
  };
}

module.exports = { _passos: passosDaMassa, gerarMassa, descreverMassa, SQL_DA_MARCA_EXTRA, VESTIGIOS_POR_PROCEDIMENTO, ANO_DA_MASSA, USUARIOS_DE_SESSAO, ESTADO_POR_POSICAO, MODULO_DA_DETERMINADA };
