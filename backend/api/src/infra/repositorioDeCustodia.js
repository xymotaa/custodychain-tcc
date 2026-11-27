// Autoria: Lucas Barros Mota (2026)
// Acesso a movimentacao, pericia, laudo e armazenamento (ciclo de custódia). SQL puro e parametrizado;
// `executor` é o pool ou a conexão de uma transação. Papel "app" do banco: SELECT/INSERT/UPDATE apenas (RN03).
// Toda mudança de situação é CONDICIONAL à situação anterior, então reaplicar uma projeção é inofensivo.
'use strict';

const { lerInstante, formatarInstante } = require('./instantes');

const ETAPA_DO_TRANSPORTE = 6;
const TIPO_DA_REMESSA = 'REMESSA';

// `conteudo` só existe nos laudos antigos (texto); nos novos o laudo é o PDF em `arquivo` (anexo do tipo LAUDO).
const paraLaudo = (linha) => (linha ? {
  id: String(linha.id), numero: linha.numero, versao: linha.versao, conteudo: linha.conteudo,
  hashLaudo: linha.hashLaudo, hashVestigios: linha.hashVestigios, assinadoEm: lerInstante(linha.assinadoEm),
  arquivo: linha.arquivoSha256
    ? { id: String(linha.arquivoId), nome: linha.arquivoNome, tamanho: Number(linha.arquivoTamanho), sha256: linha.arquivoSha256 }
    : null,
} : null);

const COLUNAS_DO_LAUDO = `l.id, l.numero, l.versao, l.conteudo, l.hash_laudo AS hashLaudo, l.hash_vestigios AS hashVestigios,
                l.assinado_em AS assinadoEm, ax.id AS arquivoId, ax.nome_arquivo AS arquivoNome, ax.tamanho_bytes AS arquivoTamanho,
                ax.hash_sha256 AS arquivoSha256`;
const JUNCOES_DO_LAUDO = `FROM laudo l JOIN pericia p ON p.id = l.pericia_id LEFT JOIN anexo ax ON ax.id = l.anexo_pdf_id`;

function criarRepositorioDeCustodia(executor) {
  return {
    // ---------------------------------------------------------------- movimentacao (remessa, recebimento, recusa)

    /** A remessa nasce PENDENTE na TX1; `remessaOperationId` liga a linha à operação do ledger. */
    async inserirRemessa({ vestigioId, origemId, destinoId, criadoPorId, estadoAnterior, remessaOperationId, saidaEm, transporte = null }) {
      const [resultado] = await executor.query(
        `INSERT INTO movimentacao (vestigio_id, tipo, etapa, situacao, origem_id, destino_id, criado_por_id,
           estado_anterior, remessa_operation_id, data_hora_saida, motorista, placa_veiculo, codigo_rastreamento)
         VALUES (?, ?, ?, 'PENDENTE', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [vestigioId, TIPO_DA_REMESSA, ETAPA_DO_TRANSPORTE, origemId, destinoId, criadoPorId, estadoAnterior, remessaOperationId, saidaEm,
          transporte?.motorista ?? null, transporte?.placa ?? null, transporte?.codigoRastreamento ?? null],
      );
      return String(resultado.insertId);
    },

    /** TX2 do recebimento. O número de lacre digitado NÃO chega aqui: só o resultado da conferência (RN21). */
    async projetarRemessaAceita({ id, aprovadoPorId, lacreConfere, em, chegada = null }) {
      await executor.query(
        `UPDATE movimentacao SET situacao = 'ACEITA', aprovado_por_id = ?, lacre_confere = ?, data_hora_chegada = ?,
                condicoes_adequadas = ?, houve_intercorrencia = ?, descricao_intercorrencia = ?
          WHERE id = ? AND situacao = 'PENDENTE'`,
        [aprovadoPorId, lacreConfere ? 1 : 0, chegada ? new Date(chegada.chegadaEm) : em,
          chegada ? Number(chegada.condicoesAdequadas) : null, chegada ? Number(chegada.houveIntercorrencia) : null,
          chegada?.descricaoIntercorrencia ?? null, id],
      );
    },

    /** TX2 da recusa (RN19). Os motivos (códigos) e o detalhamento ficam só aqui, no MySQL; ao ledger vai o hash. */
    async projetarRemessaRecusada({ id, recusadaPorId, motivo = null, motivos = null, em }) {
      await executor.query(
        `UPDATE movimentacao SET situacao = 'RECUSADA', aprovado_por_id = ?, motivo_recusa = ?, motivos_recusa = ?, data_hora_chegada = ?
          WHERE id = ? AND situacao = 'PENDENTE'`,
        [recusadaPorId, motivo, motivos ? JSON.stringify(motivos) : null, em, id],
      );
    },

    /** O ledger recusou a remessa em definitivo: o estado do vestígio não mudou e a remessa não vale. */
    async marcarRemessaFalha(id) {
      await executor.query("UPDATE movimentacao SET situacao = 'FALHA' WHERE id = ? AND situacao = 'PENDENTE'", [id]);
    },

    async buscarRemessa(id) {
      const [linhas] = await executor.query(
        `SELECT id, vestigio_id AS vestigioId, situacao, lacre_confere AS lacreConfere, motivo_recusa AS motivoRecusa,
                aprovado_por_id AS aprovadoPorId, estado_anterior AS estadoAnterior, remessa_operation_id AS remessaOperationId
           FROM movimentacao WHERE id = ?`, [id],
      );
      if (!linhas[0]) return null;
      const { lacreConfere, aprovadoPorId } = linhas[0];
      return {
        ...linhas[0], id: String(linhas[0].id), vestigioId: String(linhas[0].vestigioId),
        lacreConfere: lacreConfere === null ? null : Boolean(lacreConfere),
        aprovadoPorId: aprovadoPorId === null ? null : String(aprovadoPorId),
      };
    },

    // ---------------------------------------------------------------- destinação final (D3, tabela descarte)

    /** TX1 da solicitação: a decisão judicial (anexo AUTORIZACAO) e a observação ficam só no MySQL; nasce PENDENTE. */
    async inserirDestinacao({
      vestigioId, tipo, autorizacaoAnexoId, solicitadoPorId, observacao, solicitacaoOperationId, numeroDocumentoEncerramento = null, localDestinacao = null,
    }) {
      const [resultado] = await executor.query(
        `INSERT INTO descarte (vestigio_id, tipo, did_magistrado, autorizacao_anexo_id, solicitado_por_id, observacao,
           situacao, solicitacao_operation_id, numero_documento_encerramento, local_destinacao)
         VALUES (?, ?, NULL, ?, ?, ?, 'PENDENTE', ?, ?, ?)`,
        [vestigioId, tipo, autorizacaoAnexoId, solicitadoPorId, observacao, solicitacaoOperationId, numeroDocumentoEncerramento, localDestinacao],
      );
      return String(resultado.insertId);
    },

    /** TX2 da solicitação: o ledger confirmou, então ela passa a aguardar resposta. */
    async projetarDestinacaoSolicitada(id) {
      await executor.query("UPDATE descarte SET situacao = 'SOLICITADA' WHERE id = ? AND situacao = 'PENDENTE'", [id]);
    },

    /** TX2 da aprovação (RN20): quem decidiu e o DID dele. O CHECK ck_descarte_rn16 recusa aprovador = solicitante. */
    async projetarDestinacaoAprovada({ id, aprovadoPorId, didMagistrado, em }) {
      await executor.query(
        `UPDATE descarte SET situacao = 'APROVADA', aprovado_por_id = ?, did_magistrado = ?, executado_em = ?
          WHERE id = ? AND situacao = 'SOLICITADA'`,
        [aprovadoPorId, didMagistrado, em, id],
      );
    },

    /** TX2 da recusa: o texto fica só aqui; ao ledger foi o hash. */
    async projetarDestinacaoRecusada({ id, recusadaPorId, motivo }) {
      await executor.query(
        "UPDATE descarte SET situacao = 'RECUSADA', aprovado_por_id = ?, motivo_recusa = ? WHERE id = ? AND situacao = 'SOLICITADA'",
        [recusadaPorId, motivo, id],
      );
    },

    /** O ledger recusou a solicitação em definitivo: o estado do vestígio não mudou e a solicitação não vale. */
    async marcarDestinacaoFalha(id) {
      await executor.query("UPDATE descarte SET situacao = 'FALHA' WHERE id = ? AND situacao = 'PENDENTE'", [id]);
    },

    /**
     * TX1 da DETERMINAÇÃO (fluxo atual): a decisão (anexo AUTORIZACAO), o número do documento e a observação ficam só no MySQL;
     * nasce PENDENTE e sem solicitante. `didDeterminante` vai a `did_magistrado` (RN20: DID de quem tem a credencial que autoriza).
     */
    async inserirDeterminacao({
      vestigioId, tipo, decisaoAnexoId, determinadoPorId, didDeterminante, numeroDocumentoDecisao = null, observacao = null, determinacaoOperationId,
    }) {
      const [resultado] = await executor.query(
        `INSERT INTO descarte (vestigio_id, tipo, did_magistrado, autorizacao_anexo_id, solicitado_por_id, observacao, situacao, fluxo,
           determinado_por_id, determinacao_operation_id, numero_documento_decisao)
         VALUES (?, ?, ?, ?, NULL, ?, 'PENDENTE', 'DETERMINACAO', ?, ?, ?)`,
        [vestigioId, tipo, didDeterminante, decisaoAnexoId, observacao, determinadoPorId, determinacaoOperationId, numeroDocumentoDecisao],
      );
      return String(resultado.insertId);
    },

    /** TX2 da determinação: o ledger confirmou, então ela passa a aguardar a execução da Central. */
    async projetarDeterminacaoConfirmada({ id, em }) {
      await executor.query("UPDATE descarte SET situacao = 'DETERMINADA', determinada_em = ? WHERE id = ? AND situacao = 'PENDENTE'", [em, id]);
    },

    /** TX2 da execução: grava o encerramento (textos só aqui; ao ledger foi o hash) e conclui. Condicional a DETERMINADA. */
    async projetarDestinacaoExecutada({
      id, executadoPorId, execucaoOperationId, executorMatricula, dataHoraEncerramento, numeroDocumentoEncerramento, localDestinacao,
      reciboAnexoId, encerramentoHash,
    }) {
      await executor.query(
        `UPDATE descarte SET situacao = 'EXECUTADA', executado_por_id = ?, execucao_operation_id = ?, executor_matricula = ?,
                data_hora_encerramento = ?, numero_documento_encerramento = ?, local_destinacao = ?, recibo_anexo_id = ?, encerramento_hash = ?
          WHERE id = ? AND situacao = 'DETERMINADA'`,
        [executadoPorId, execucaoOperationId, executorMatricula, formatarInstante(new Date(dataHoraEncerramento)), numeroDocumentoEncerramento,
          localDestinacao, reciboAnexoId, encerramentoHash, id],
      );
    },

    /** TX2 da revogação: o motivo fica só aqui; ao ledger foi o hash. A autoridade pode determinar de novo. */
    async projetarDeterminacaoRevogada({ id, revogadoPorId, motivo }) {
      await executor.query(
        "UPDATE descarte SET situacao = 'REVOGADA', revogado_por_id = ?, motivo_revogacao = ? WHERE id = ? AND situacao = 'DETERMINADA'",
        [revogadoPorId, motivo, id],
      );
    },

    async buscarDestinacao(id) {
      const [linhas] = await executor.query(
        `SELECT id, vestigio_id AS vestigioId, tipo, situacao, fluxo, aprovado_por_id AS aprovadoPorId, did_magistrado AS didMagistrado,
                motivo_recusa AS motivoRecusa, executado_em AS executadoEm, solicitacao_operation_id AS solicitacaoOperationId,
                determinado_por_id AS determinadoPorId, determinacao_operation_id AS determinacaoOperationId,
                executado_por_id AS executadoPorId, execucao_operation_id AS execucaoOperationId, recibo_anexo_id AS reciboAnexoId,
                encerramento_hash AS encerramentoHash, motivo_revogacao AS motivoRevogacao, revogado_por_id AS revogadoPorId
           FROM descarte WHERE id = ?`, [id],
      );
      if (!linhas[0]) return null;
      const idOuNulo = (valor) => (valor === null ? null : String(valor));
      return {
        ...linhas[0], id: String(linhas[0].id), vestigioId: String(linhas[0].vestigioId),
        aprovadoPorId: idOuNulo(linhas[0].aprovadoPorId), determinadoPorId: idOuNulo(linhas[0].determinadoPorId),
        executadoPorId: idOuNulo(linhas[0].executadoPorId), reciboAnexoId: idOuNulo(linhas[0].reciboAnexoId),
        revogadoPorId: idOuNulo(linhas[0].revogadoPorId),
      };
    },

    // ---------------------------------------------------------------- perícia e laudo

    /** TX2 do início da perícia: a perícia só existe depois da confirmação do ledger. */
    async inserirPericiaEmExecucao({ vestigioId, processoId, peritoId, em }) {
      const [resultado] = await executor.query(
        `INSERT INTO pericia (vestigio_id, processo_id, perito_id, situacao, solicitada_em, recebida_em)
         VALUES (?, ?, ?, 'EM_EXECUCAO', ?, ?)`,
        [vestigioId, processoId, peritoId, em, em],
      );
      return String(resultado.insertId);
    },

    /** Perícia mais recente do vestígio (em execução ou concluída), ou null. O laudo se liga a ela. */
    async buscarUltimaPericia(vestigioId) {
      const [linhas] = await executor.query('SELECT id, situacao FROM pericia WHERE vestigio_id = ? ORDER BY id DESC LIMIT 1', [vestigioId]);
      return linhas[0] ? { id: String(linhas[0].id), situacao: linhas[0].situacao } : null;
    },

    async concluirPericia({ id, em }) {
      await executor.query("UPDATE pericia SET situacao = 'CONCLUIDA', concluida_em = ? WHERE id = ? AND situacao = 'EM_EXECUCAO'", [em, id]);
    },

    /**
     * Maior versão de laudo já gravada para o vestígio (inclusive as nunca confirmadas): a próxima versão é sempre
     * maior, então uma emissão recusada pelo ledger não bloqueia a seguinte (o ledger aceita lacunas, RN05).
     */
    async maiorVersaoDoLaudo(vestigioId) {
      const [[{ maior }]] = await executor.query(
        `SELECT COALESCE(MAX(l.versao), 0) AS maior FROM laudo l JOIN pericia p ON p.id = l.pericia_id WHERE p.vestigio_id = ?`,
        [vestigioId],
      );
      return Number(maior);
    },

    /** Laudo vigente = a maior versão CONFIRMADA pelo ledger (assinado_em preenchido na TX2). */
    async buscarLaudoVigente(vestigioId) {
      const [linhas] = await executor.query(
        `SELECT ${COLUNAS_DO_LAUDO} ${JUNCOES_DO_LAUDO}
          WHERE p.vestigio_id = ? AND l.assinado_em IS NOT NULL
          ORDER BY l.versao DESC LIMIT 1`,
        [vestigioId],
      );
      return paraLaudo(linhas[0]);
    },

    /** Todas as versões confirmadas, da mais antiga à mais nova (RN05: nenhuma é sobrescrita). */
    async listarLaudosConfirmados(vestigioId) {
      const [linhas] = await executor.query(
        `SELECT ${COLUNAS_DO_LAUDO} ${JUNCOES_DO_LAUDO}
          WHERE p.vestigio_id = ? AND l.assinado_em IS NOT NULL ORDER BY l.versao`,
        [vestigioId],
      );
      return linhas.map(paraLaudo);
    },

    /**
     * TX1 da emissão: o arquivo (anexo_pdf_id) e os hashes ficam gravados antes de o ledger confirmar; nunca se edita.
     * `conteudo` é nulo nos laudos em PDF; só os laudos antigos (texto) o têm.
     */
    async inserirLaudo({ periciaId, numero, versao, laudoAnteriorId, conteudo = null, anexoPdfId = null, hashLaudo, hashVestigios }) {
      const [resultado] = await executor.query(
        `INSERT INTO laudo (pericia_id, numero, versao, laudo_anterior_id, conteudo, anexo_pdf_id, hash_laudo, hash_vestigios)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [periciaId, numero, versao, laudoAnteriorId, conteudo, anexoPdfId, hashLaudo, hashVestigios],
      );
      return String(resultado.insertId);
    },

    /** TX2 da emissão: o ledger confirmou, então o laudo passa a valer (assinado_em é preenchido uma única vez). */
    async confirmarLaudo({ id, assinadoPorId, em }) {
      await executor.query(
        'UPDATE laudo SET assinado_por_id = ?, assinado_em = ? WHERE id = ? AND assinado_em IS NULL', [assinadoPorId, em, id],
      );
    },

    // ---------------------------------------------------------------- armazenamento

    /** TX2 da guarda: o vestígio só entra no armazenamento depois da confirmação do ledger. */
    async inserirArmazenamento({ vestigioId, recebidoPorId, em }) {
      const [resultado] = await executor.query(
        "INSERT INTO armazenamento (vestigio_id, situacao, recebido_por_id, entrada_em) VALUES (?, 'GUARDADO', ?, ?)",
        [vestigioId, recebidoPorId, em],
      );
      return String(resultado.insertId);
    },

    async buscarArmazenamentoAtual(vestigioId) {
      const [linhas] = await executor.query(
        "SELECT id, recebido_por_id AS recebidoPorId FROM armazenamento WHERE vestigio_id = ? AND situacao = 'GUARDADO' ORDER BY id DESC LIMIT 1",
        [vestigioId],
      );
      return linhas[0] ? { id: String(linhas[0].id), recebidoPorId: String(linhas[0].recebidoPorId) } : null;
    },
  };
}

module.exports = { criarRepositorioDeCustodia };
