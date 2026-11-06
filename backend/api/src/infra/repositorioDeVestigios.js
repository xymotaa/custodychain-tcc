// Autoria: Lucas Barros Mota (2026)
// Acesso a vestigio, lacre, anexo e processo. SQL puro e parametrizado; `executor` é o pool ou a conexão de
// uma transação. Papel "app" do banco: SELECT/INSERT/UPDATE apenas (RN03). O lacre e o anexo do CADASTRO são
// os de menor id do vestígio (lacres e anexos posteriores terão id maior).
'use strict';

const { prefixoDoRE } = require('../domain/rotulos');
const { lerInstante } = require('./instantes');

const SELECIONAR_VESTIGIO = `
  SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId,
         t.descricao AS tipo, v.descricao, l.numero AS lacre, v.estado, v.ancoragem, v.asset_ref AS assetRef,
         v.hash_sha256 AS hashGravado, v.criador_id AS criadorId, v.custodiante_atual_id AS custodianteId,
         v.criado_em AS criadoEm, resp.id AS responsavelId, resp.nome AS responsavelNome, resp.did AS responsavelDid,
         a.nome_arquivo AS anexoNome, a.tamanho_bytes AS anexoTamanho, a.hash_sha256 AS anexoSha256
    FROM vestigio v
    JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id
    JOIN lacre l ON l.id = (SELECT MIN(id) FROM lacre WHERE vestigio_id = v.id)
    LEFT JOIN anexo a ON a.id = (SELECT MIN(id) FROM anexo WHERE vestigio_id = v.id)
    LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id)`;

const textoOuNulo = (valor) => (valor === null || valor === undefined ? null : String(valor));

const paraVestigio = (linha) => (linha ? {
  id: String(linha.id),
  rotuloRE: linha.rotuloRE,
  rotuloRC: linha.rotuloRC,
  processoId: String(linha.processoId),
  tipo: linha.tipo,
  descricao: linha.descricao,
  lacre: linha.lacre,
  estado: linha.estado,
  ancoragem: linha.ancoragem,
  assetRef: linha.assetRef,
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
} : null);

function criarRepositorioDeVestigios(executor) {
  return {
    async listarProcessos() {
      const [linhas] = await executor.query(
        "SELECT id, COALESCE(nome_operacao, CONCAT('Processo ', id)) AS pseudonimo FROM processo WHERE situacao = 'ATIVO' ORDER BY id",
      );
      return linhas.map((linha) => ({ id: String(linha.id), pseudonimo: linha.pseudonimo }));
    },

    async buscarProcessoPorId(id) {
      const [linhas] = await executor.query('SELECT id FROM processo WHERE id = ? AND situacao = ?', [id, 'ATIVO']);
      return linhas.length > 0 ? { id: String(linhas[0].id) } : null;
    },

    async buscarTipoPorDescricao(descricao) {
      const [linhas] = await executor.query('SELECT id, descricao FROM tipo_vestigio WHERE descricao = ? LIMIT 1', [descricao]);
      return linhas[0] ? { id: String(linhas[0].id), descricao: linhas[0].descricao } : null;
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
    async inserir({ processoId, tipoId, rotuloRE, rotuloRC, descricao, hashVestigio, assetRef, criadorId, estado }) {
      const [resultado] = await executor.query(
        `INSERT INTO vestigio (processo_id, tipo_vestigio_id, rotulo_evidencia, rotulo_conjunto, descricao,
           hash_sha256, asset_ref, estado, ancoragem, criador_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDENTE', ?)`,
        [processoId, tipoId, rotuloRE, rotuloRC, descricao, hashVestigio, assetRef, estado, criadorId],
      );
      return String(resultado.insertId);
    },

    /** Lança ER_DUP_ENTRY (uq_lacre_numero) se o número do lacre já está em uso. */
    async inserirLacre({ vestigioId, numero, aplicadoPorId, aplicadoEm }) {
      await executor.query(
        'INSERT INTO lacre (vestigio_id, numero, aplicado_por_id, aplicado_em) VALUES (?, ?, ?, ?)',
        [vestigioId, numero, aplicadoPorId, aplicadoEm],
      );
    },

    async inserirAnexo({ vestigioId, tipo, nomeArquivo, caminhoRelativo, hashSha256, tamanhoBytes, enviadoPorId }) {
      await executor.query(
        `INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, caminho_relativo, hash_sha256, tamanho_bytes, enviado_por_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [vestigioId, tipo, nomeArquivo, caminhoRelativo, hashSha256, tamanhoBytes, enviadoPorId],
      );
    },

    /** TX2 do cadastro: só agora o estado muda. Condicional a PENDENTE, então reaplicar é inofensivo. */
    async projetarCadastroConfirmado({ id, estado, custodianteId, em }) {
      await executor.query(
        `UPDATE vestigio SET estado = ?, ancoragem = 'ANCORADO', custodiante_atual_id = ?, atualizado_em = ?
          WHERE id = ? AND ancoragem = 'PENDENTE'`,
        [estado, custodianteId, em, id],
      );
    },

    /** Rejeição definitiva do ledger: o estado do vestígio NÃO muda, só a situação da ancoragem. */
    async marcarAncoragemFalha(id) {
      await executor.query("UPDATE vestigio SET ancoragem = 'FALHA' WHERE id = ? AND ancoragem = 'PENDENTE'", [id]);
    },

    async listar() {
      const [linhas] = await executor.query(`${SELECIONAR_VESTIGIO} ORDER BY v.id`);
      return linhas.map(paraVestigio);
    },

    async buscarPorId(id) {
      const [linhas] = await executor.query(`${SELECIONAR_VESTIGIO} WHERE v.id = ? LIMIT 1`, [id]);
      return paraVestigio(linhas[0]);
    },

    async buscarPorRotuloDeEvidencia(rotulo) {
      const [linhas] = await executor.query(`${SELECIONAR_VESTIGIO} WHERE v.rotulo_evidencia = ? LIMIT 1`, [rotulo]);
      return paraVestigio(linhas[0]);
    },
  };
}

module.exports = { criarRepositorioDeVestigios };
