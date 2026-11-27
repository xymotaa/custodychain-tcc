// Autoria: Lucas Barros Mota (2026)
// Acesso a vestigio, lacre, anexo e processo. SQL puro e parametrizado; `executor` é o pool ou a conexão de
// uma transação. Papel "app" do banco: SELECT/INSERT/UPDATE apenas (RN03). O lacre e o anexo do CADASTRO são
// os de menor id do vestígio (lacres e anexos posteriores terão id maior). R1: o lacre VIGENTE é o de maior id que não
// é uma reserva (situacao SUBSTITUIDO = lacre novo reservado na TX1 e ainda não confirmado pelo ledger, ou descartado).
'use strict';

const { prefixoDoRE } = require('../domain/rotulos');
const { ETAPA_E_FASE_POR_ESTADO } = require('../domain/estadosDoVestigio');
const { lerInstante, formatarInstante } = require('./instantes');
const { condicaoDeVinculoVigente } = require('./repositorioDeVinculos');
const { perfilParaFrontend } = require('../domain/perfis');

const COLUNAS_DO_VESTIGIO = `
  SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId,
         t.descricao AS tipo, t.categoria, pr.nome_operacao AS pseudonimo, pr.tipo AS procedimentoTipo, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao,
         lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao,
         la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa,
         lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_coleta AS localColeta, v.data_hora_coleta AS dataHoraColeta, v.estado, v.etapa_atual AS etapa, v.fase_atual AS fase,
         v.ancoragem, v.asset_ref AS assetRef, v.atributos,
         v.hash_sha256 AS hashGravado, v.criador_id AS criadorId, v.custodiante_atual_id AS custodianteId,
         v.criado_em AS criadoEm, resp.id AS responsavelId, resp.nome AS responsavelNome, resp.did AS responsavelDid,
         a.nome_arquivo AS anexoNome, a.tamanho_bytes AS anexoTamanho, a.hash_sha256 AS anexoSha256,
         m.id AS remessaId, m.origem_id AS remessaOrigemId, m.destino_id AS remessaDestinoId,
         m.data_hora_saida AS remessaEm, m.estado_anterior AS remessaEstadoAnterior,
         m.remessa_operation_id AS remessaOperationId, destino.did AS remessaDestinoDid,
         d.id AS destinacaoId, d.tipo AS destinacaoTipo, d.situacao AS destinacaoSituacao, d.observacao AS destinacaoObservacao,
         d.solicitacao_operation_id AS destinacaoOperationId, d.solicitado_por_id AS destinacaoSolicitanteId,
         d.executado_em AS destinacaoExecutadaEm, ds.did AS destinacaoSolicitanteDid, da.did AS destinacaoAprovadorDid,
         d.numero_documento_encerramento AS destinacaoNumeroDocumento, d.local_destinacao AS destinacaoLocal,
         ds.nome AS destinacaoSolicitanteNome, ds.matricula AS destinacaoSolicitanteMatricula, dsp.codigo AS destinacaoSolicitantePerfil,
         aa.nome_arquivo AS destinacaoAnexoNome, aa.tamanho_bytes AS destinacaoAnexoTamanho, aa.hash_sha256 AS destinacaoAnexoSha256,
         d.fluxo AS destinacaoFluxo, d.determinacao_operation_id AS destinacaoDeterminacaoOperationId,
         d.determinada_em AS destinacaoDeterminadaEm, d.numero_documento_decisao AS destinacaoNumeroDocumentoDecisao,
         d.data_hora_encerramento AS destinacaoDataHoraEncerramento, d.encerramento_hash AS destinacaoEncerramentoHash,
         d.executor_matricula AS destinacaoExecutorMatricula, d.execucao_operation_id AS destinacaoExecucaoOperationId,
         dd.id AS destinacaoDeterminanteId, dd.nome AS destinacaoDeterminanteNome, dd.cargo AS destinacaoDeterminanteCargo,
         dd.did AS destinacaoDeterminanteDid,
         dx.nome AS destinacaoExecutorNome, dx.did AS destinacaoExecutorDid, dxp.codigo AS destinacaoExecutorPerfil,
         ar.nome_arquivo AS destinacaoReciboNome, ar.tamanho_bytes AS destinacaoReciboTamanho, ar.hash_sha256 AS destinacaoReciboSha256`;

// FROM comum à listagem e à busca do arquivo (mesmas junções, para a contagem e a página não divergirem).
// O anexo do CADASTRO ignora os de AUTORIZACAO (decisão da destinação) e os de RECIBO (encerramento), que entram em `destinacao`, e os de LAUDO (PDF do laudo).
const JUNCOES_DO_VESTIGIO = `
    FROM vestigio v
    JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id
    JOIN processo pr ON pr.id = v.processo_id
    JOIN lacre l ON l.id = (SELECT MIN(id) FROM lacre WHERE vestigio_id = v.id)
    JOIN lacre lv ON lv.id = (SELECT MAX(id) FROM lacre WHERE vestigio_id = v.id AND situacao <> 'SUBSTITUIDO')
    LEFT JOIN lacre la ON la.id = lv.lacre_anterior_id
    LEFT JOIN anexo a ON a.id = (SELECT MIN(id) FROM anexo WHERE vestigio_id = v.id AND tipo NOT IN ('AUTORIZACAO', 'RECIBO', 'LAUDO'))
    LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id)
    LEFT JOIN movimentacao m ON m.id = (SELECT MAX(id) FROM movimentacao WHERE vestigio_id = v.id AND situacao = 'PENDENTE')
    LEFT JOIN interveniente destino ON destino.id = m.destino_id
    LEFT JOIN descarte d ON d.id = (SELECT MAX(id) FROM descarte WHERE vestigio_id = v.id AND situacao IN ('SOLICITADA','APROVADA','DETERMINADA','EXECUTADA'))
    LEFT JOIN anexo aa ON aa.id = d.autorizacao_anexo_id
    LEFT JOIN interveniente ds ON ds.id = d.solicitado_por_id
    LEFT JOIN perfil dsp ON dsp.id = ds.perfil_id
    LEFT JOIN interveniente da ON da.id = d.aprovado_por_id
    LEFT JOIN interveniente dd ON dd.id = d.determinado_por_id
    LEFT JOIN interveniente dx ON dx.id = d.executado_por_id
    LEFT JOIN perfil dxp ON dxp.id = dx.perfil_id
    LEFT JOIN anexo ar ON ar.id = d.recibo_anexo_id`;
const SELECIONAR_VESTIGIO = `${COLUNAS_DO_VESTIGIO}${JUNCOES_DO_VESTIGIO}`;

/** Padrão LIKE "contém" com os curingas do texto digitado neutralizados ('|' é o caractere de escape). */
const contem = (texto) => `%${texto.replace(/[|%_]/g, (c) => `|${c}`)}%`;

const textoOuNulo = (valor) => (valor === null || valor === undefined ? null : String(valor));

/** O driver já entrega a coluna JSON como objeto; o texto só aparece se a conexão pedir `jsonStrings`. */
const atributosDaLinha = (valor) => {
  if (valor === null || valor === undefined) return null;
  return typeof valor === 'string' ? JSON.parse(valor) : valor;
};

const paraVestigio = (linha) => (linha ? {
  id: String(linha.id),
  rotuloRE: linha.rotuloRE,
  rotuloRC: linha.rotuloRC,
  processoId: String(linha.processoId),
  tipo: linha.tipo,
  descricao: linha.descricao,
  lacre: linha.lacre,
  lacreSituacao: linha.lacreSituacao,
  lacreVigenteId: String(linha.lacreVigenteId),
  lacreVigente: linha.lacreVigente,
  lacreVigenteJustificativa: linha.lacreVigenteJustificativa ?? null,
  lacreAnteriorNumero: linha.lacreAnteriorNumero ?? null,
  lacreAnteriorJustificativa: linha.lacreAnteriorJustificativa ?? null,
  lacreRompido: linha.lacreVigenteSituacao === 'ROMPIDO',
  localColeta: linha.localColeta ?? null,
  dataHoraColeta: linha.dataHoraColeta ? lerInstante(linha.dataHoraColeta) : null,
  estado: linha.estado,
  etapa: Number(linha.etapa),
  fase: linha.fase,
  ancoragem: linha.ancoragem,
  assetRef: linha.assetRef,
  atributos: atributosDaLinha(linha.atributos),
  hashGravado: linha.hashGravado,
  criadorId: String(linha.criadorId),
  custodianteId: textoOuNulo(linha.custodianteId),
  criadoEm: lerInstante(linha.criadoEm),
  responsavelId: textoOuNulo(linha.responsavelId),
  responsavelNome: linha.responsavelNome ?? null,
  responsavelDid: linha.responsavelDid ?? null,
  anexo: linha.anexoSha256
    ? { nome: linha.anexoNome, tamanho: Number(linha.anexoTamanho), sha256: linha.anexoSha256 }
    : null,
  categoria: linha.categoria,
  pseudonimo: linha.pseudonimo ?? null,
  procedimentoTipo: linha.procedimentoTipo,
  // Destinação já confirmada pelo ledger. Fluxo atual (DETERMINACAO): DETERMINADA (aguarda a Central) ou EXECUTADA. Fluxo antigo
  // (SOLICITACAO): SOLICITADA ou APROVADA. As linhas antigas seguem legíveis; os campos de cada fluxo que não se aplicam são null.
  destinacao: linha.destinacaoId === null || linha.destinacaoId === undefined ? null : {
    id: String(linha.destinacaoId),
    fluxo: linha.destinacaoFluxo,
    tipo: linha.destinacaoTipo,
    situacao: linha.destinacaoSituacao,
    observacao: linha.destinacaoObservacao ?? null,
    solicitanteId: textoOuNulo(linha.destinacaoSolicitanteId),
    numeroDocumentoEncerramento: linha.destinacaoNumeroDocumento ?? null,
    localDestinacao: linha.destinacaoLocal ?? null,
    solicitanteNome: linha.destinacaoSolicitanteNome ?? null,
    solicitantePerfil: linha.destinacaoSolicitantePerfil ? perfilParaFrontend(linha.destinacaoSolicitantePerfil) : null,
    solicitanteMatricula: linha.destinacaoSolicitanteMatricula ?? null,
    solicitanteDid: linha.destinacaoSolicitanteDid ?? null,
    aprovadorDid: linha.destinacaoAprovadorDid ?? null,
    solicitacaoOperationId: linha.destinacaoOperationId ?? null,
    executadaEm: linha.destinacaoExecutadaEm ? lerInstante(linha.destinacaoExecutadaEm) : null,
    anexo: { nome: linha.destinacaoAnexoNome, tamanho: Number(linha.destinacaoAnexoTamanho), sha256: linha.destinacaoAnexoSha256 },
    determinacaoOperationId: linha.destinacaoDeterminacaoOperationId ?? null,
    determinadaEm: linha.destinacaoDeterminadaEm ? lerInstante(linha.destinacaoDeterminadaEm) : null,
    numeroDocumentoDecisao: linha.destinacaoNumeroDocumentoDecisao ?? null,
    determinante: linha.destinacaoDeterminanteId === null || linha.destinacaoDeterminanteId === undefined ? null : {
      id: String(linha.destinacaoDeterminanteId), nome: linha.destinacaoDeterminanteNome, cargo: linha.destinacaoDeterminanteCargo ?? null,
      did: linha.destinacaoDeterminanteDid,
    },
    execucaoOperationId: linha.destinacaoExecucaoOperationId ?? null,
    executor: linha.destinacaoExecutorNome === null || linha.destinacaoExecutorNome === undefined ? null : {
      nome: linha.destinacaoExecutorNome, perfil: perfilParaFrontend(linha.destinacaoExecutorPerfil), matricula: linha.destinacaoExecutorMatricula ?? null,
      did: linha.destinacaoExecutorDid,
    },
    dataHoraEncerramento: linha.destinacaoDataHoraEncerramento ? lerInstante(linha.destinacaoDataHoraEncerramento) : null,
    recibo: linha.destinacaoReciboSha256
      ? { nome: linha.destinacaoReciboNome, tamanho: Number(linha.destinacaoReciboTamanho), sha256: linha.destinacaoReciboSha256 } : null,
    encerramentoHash: linha.destinacaoEncerramentoHash ?? null,
  },
  // Remessa PENDENTE mais recente. Só vale como "em trânsito" quando o estado já é EmTransporte (TX2 aplicada).
  remessaPendente: linha.remessaId === null || linha.remessaId === undefined ? null : {
    movimentacaoId: String(linha.remessaId),
    origemId: String(linha.remessaOrigemId),
    destinoId: String(linha.remessaDestinoId),
    destinoDid: linha.remessaDestinoDid,
    em: lerInstante(linha.remessaEm),
    estadoAnterior: linha.remessaEstadoAnterior,
    remessaOperationId: linha.remessaOperationId,
  },
} : null);

function criarRepositorioDeVestigios(executor) {
  return {
    /** Procedimentos ativos; com `escopo` ({ intervenienteId, agora }), só os que o usuário tem vínculo vigente. */
    async listarProcessos({ escopo } = {}) {
      const vinculo = escopo ? condicaoDeVinculoVigente('processo.id', escopo) : null;
      const [linhas] = await executor.query(
        `SELECT id, COALESCE(nome_operacao, CONCAT('Processo ', id)) AS pseudonimo, tipo FROM processo
          WHERE situacao = 'ATIVO'${vinculo ? ` AND ${vinculo.sql}` : ''} ORDER BY id`,
        vinculo ? vinculo.valores : [],
      );
      return linhas.map((linha) => ({ id: String(linha.id), pseudonimo: linha.pseudonimo, tipo: linha.tipo }));
    },

    async buscarProcessoPorId(id) {
      const [linhas] = await executor.query('SELECT id FROM processo WHERE id = ? AND situacao = ?', [id, 'ATIVO']);
      return linhas.length > 0 ? { id: String(linhas[0].id) } : null;
    },

    async buscarTipoPorDescricao(descricao) {
      const [linhas] = await executor.query('SELECT id, descricao, categoria FROM tipo_vestigio WHERE descricao = ? LIMIT 1', [descricao]);
      return linhas[0] ? { id: String(linhas[0].id), descricao: linhas[0].descricao, categoria: linhas[0].categoria } : null;
    },

    /** Próximo número do RE no ano (maior já gravado + 1). A unicidade final é do UNIQUE do banco. */
    async proximoNumeroDoRE(ano) {
      const prefixo = prefixoDoRE(ano);
      const [[{ proximo }]] = await executor.query(
        `SELECT COALESCE(MAX(CAST(SUBSTRING(rotulo_evidencia, ?) AS UNSIGNED)), 0) + 1 AS proximo
           FROM vestigio WHERE rotulo_evidencia LIKE ?`,
        [prefixo.length + 1, `${prefixo}%`],
      );
      return Number(proximo);
    },

    /** RC já usado pelos vestígios do processo, ou null se este for o primeiro. */
    async buscarRotuloDeConjunto(processoId) {
      const [linhas] = await executor.query(
        'SELECT rotulo_conjunto AS rotulo FROM vestigio WHERE processo_id = ? ORDER BY id LIMIT 1', [processoId],
      );
      return linhas[0]?.rotulo ?? null;
    },

    /**
     * Grava o vestígio "de intenção": estado Reconhecido, ancoragem PENDENTE e sem custodiante. Lança
     * ER_DUP_ENTRY (uq_vestigio_rotulo_evidencia / uq_vestigio_asset_ref) se a chave já existe.
     */
    async inserir({
      processoId, tipoId, rotuloRE, rotuloRC, descricao, hashVestigio, assetRef, criadorId, estado,
      localColeta = null, dataHoraColeta = null, atributos = null,
    }) {
      const [resultado] = await executor.query(
        `INSERT INTO vestigio (processo_id, tipo_vestigio_id, rotulo_evidencia, rotulo_conjunto, descricao,
           hash_sha256, asset_ref, estado, ancoragem, criador_id, local_coleta, data_hora_coleta, atributos)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDENTE', ?, ?, ?, ?)`,
        [processoId, tipoId, rotuloRE, rotuloRC, descricao, hashVestigio, assetRef, estado, criadorId,
          localColeta, dataHoraColeta ? formatarInstante(dataHoraColeta) : null, atributos ? JSON.stringify(atributos) : null],
      );
      return String(resultado.insertId);
    },

    /**
     * Lança ER_DUP_ENTRY (uq_lacre_numero) se o número do lacre já está em uso. Devolve o id. R1: o lacre de uma
     * reselagem nasce RESERVADO (`SUBSTITUIDO`, com `lacreAnteriorId`) e só vira vigente na TX2 (ativarLacreSubstituto).
     */
    async inserirLacre({ vestigioId, numero, aplicadoPorId, aplicadoEm, lacreAnteriorId = null, situacao = 'INTACTO' }) {
      const [resultado] = await executor.query(
        'INSERT INTO lacre (vestigio_id, numero, situacao, lacre_anterior_id, aplicado_por_id, aplicado_em) VALUES (?, ?, ?, ?, ?, ?)',
        [vestigioId, numero, situacao, lacreAnteriorId, aplicadoPorId, formatarInstante(aplicadoEm)],
      );
      return String(resultado.insertId);
    },

    /** TX2 da reselagem: o lacre reservado passa a ser o vigente. Condicional à reserva, então reaplicar é inofensivo. */
    async ativarLacreSubstituto({ id }) {
      await executor.query("UPDATE lacre SET situacao = 'INTACTO' WHERE id = ? AND situacao = 'SUBSTITUIDO'", [id]);
    },

    /** Devolve o id do anexo (a decisão judicial da destinação precisa referenciá-lo). */
    async inserirAnexo({ vestigioId, tipo, nomeArquivo, caminhoRelativo, hashSha256, tamanhoBytes, enviadoPorId }) {
      const [resultado] = await executor.query(
        `INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, caminho_relativo, hash_sha256, tamanho_bytes, enviado_por_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [vestigioId, tipo, nomeArquivo, caminhoRelativo, hashSha256, tamanhoBytes, enviadoPorId],
      );
      return String(resultado.insertId);
    },

    /** TX2 do cadastro: só agora o estado muda. Condicional a PENDENTE, então reaplicar é inofensivo. */
    async projetarCadastroConfirmado({ id, estado, custodianteId, em }) {
      const { etapa, fase } = ETAPA_E_FASE_POR_ESTADO[estado];
      await executor.query(
        `UPDATE vestigio SET estado = ?, etapa_atual = ?, fase_atual = ?, ancoragem = 'ANCORADO', custodiante_atual_id = ?,
                atualizado_em = ?
          WHERE id = ? AND ancoragem = 'PENDENTE'`,
        [estado, etapa, fase, custodianteId, em, id],
      );
    },

    /**
     * TX2 de cada operação de custódia: estado, etapa/fase e custodiante passam a refletir o ledger. A ordem por
     * agregado (uma operação aberta por vestígio) garante que cada projeção parte do estado que a política previu.
     */
    async projetarEstado({ id, estado, custodianteId, em }) {
      const { etapa, fase } = ETAPA_E_FASE_POR_ESTADO[estado];
      await executor.query(
        'UPDATE vestigio SET estado = ?, etapa_atual = ?, fase_atual = ?, custodiante_atual_id = ?, atualizado_em = ? WHERE id = ?',
        [estado, etapa, fase, custodianteId, em, id],
      );
    },

    /**
     * R1: iniciar a perícia rompe o lacre vigente (só o ainda intacto) e guarda a justificativa, que fica SÓ no MySQL
     * (ao ledger vai o hash). O laudo não rompe mais o lacre.
     */
    async romperLacre({ vestigioId, rompidoPorId, em, justificativa }) {
      await executor.query(
        `UPDATE lacre SET situacao = 'ROMPIDO', rompido_por_id = ?, rompido_em = ?, justificativa_rompimento = ?
          WHERE vestigio_id = ? AND situacao = 'INTACTO'`,
        [rompidoPorId, formatarInstante(em), justificativa, vestigioId],
      );
    },

    /** Serializa as operações sobre o mesmo vestígio (lê a linha travando-a até o fim da transação). */
    async travarPorId(id) {
      const [linhas] = await executor.query('SELECT id FROM vestigio WHERE id = ? FOR UPDATE', [id]);
      return linhas.length > 0;
    },

    /** Rejeição definitiva do ledger: o estado do vestígio NÃO muda, só a situação da ancoragem. */
    async marcarAncoragemFalha(id) {
      await executor.query("UPDATE vestigio SET ancoragem = 'FALHA' WHERE id = ? AND ancoragem = 'PENDENTE'", [id]);
    },

    /** Todos os vestígios; com `escopo` ({ intervenienteId, agora }), só os de procedimentos com vínculo vigente do usuário. */
    async listar({ escopo } = {}) {
      const vinculo = escopo ? condicaoDeVinculoVigente('v.processo_id', escopo) : null;
      const [linhas] = await executor.query(
        `${SELECIONAR_VESTIGIO}${vinculo ? ` WHERE ${vinculo.sql}` : ''} ORDER BY v.id`, vinculo ? vinculo.valores : [],
      );
      return linhas.map(paraVestigio);
    },

    async buscarPorId(id) {
      const [linhas] = await executor.query(`${SELECIONAR_VESTIGIO} WHERE v.id = ? LIMIT 1`, [id]);
      return paraVestigio(linhas[0]);
    },

    /**
     * Inventário do que está ARMAZENADO (T-06). Filtros combináveis, todos com parâmetros ligados (nada concatenado):
     * hash exato do vestígio ou de QUALQUER anexo dele (a busca por hash também respeita o escopo de vínculo); pseudônimo do processo e nome do responsável (contém,
     * sem diferenciar caixa); categoria do tipo. Devolve a página e o total.
     */
    async buscarNoArquivo({ hash, processo, responsavel, categoria, limite, deslocamento, escopo }) {
      const condicoes = ["v.estado = 'Armazenado'"];
      const valores = [];
      if (hash) {
        condicoes.push('(v.hash_sha256 = ? OR EXISTS (SELECT 1 FROM anexo ax WHERE ax.vestigio_id = v.id AND ax.hash_sha256 = ?))');
        valores.push(hash, hash);
      }
      if (processo) {
        // Só o PSEUDÔNIMO: o número real do processo não sai por nenhuma tela e a busca por ele viraria um oráculo.
        condicoes.push("pr.nome_operacao LIKE ? ESCAPE '|'");
        valores.push(contem(processo));
      }
      if (responsavel) {
        condicoes.push("resp.nome LIKE ? ESCAPE '|'");
        valores.push(contem(responsavel));
      }
      if (categoria) {
        condicoes.push('t.categoria = ?');
        valores.push(categoria);
      }
      if (escopo) {
        // Quem é sujeito a vínculo só vê o arquivo dos procedimentos vinculados: o filtro entra na contagem e na página.
        const vinculo = condicaoDeVinculoVigente('v.processo_id', escopo);
        condicoes.push(vinculo.sql);
        valores.push(...vinculo.valores);
      }
      const onde = ` WHERE ${condicoes.join(' AND ')}`;
      const [[{ total }]] = await executor.query(`SELECT COUNT(*) AS total${JUNCOES_DO_VESTIGIO}${onde}`, valores);
      const [linhas] = await executor.query(
        `${SELECIONAR_VESTIGIO}${onde} ORDER BY v.id DESC LIMIT ? OFFSET ?`, [...valores, limite, deslocamento],
      );
      return { total: Number(total), itens: linhas.map(paraVestigio) };
    },

    /** Categorias de tipo de vestígio (filtro do arquivo): código estável e rótulo da tela. */
    async listarCategorias() {
      const [linhas] = await executor.query('SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao');
      return linhas.map((linha) => ({ codigo: linha.codigo, rotulo: linha.rotulo }));
    },

    async buscarPorRotuloDeEvidencia(rotulo) {
      const [linhas] = await executor.query(`${SELECIONAR_VESTIGIO} WHERE v.rotulo_evidencia = ? LIMIT 1`, [rotulo]);
      return paraVestigio(linhas[0]);
    },
  };
}

module.exports = { criarRepositorioDeVestigios };
