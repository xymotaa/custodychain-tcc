// Autoria: Lucas Barros Mota (2026)
// Executado por `./custody.sh verificar-trilha`: percorre a trilha de auditoria (log_auditoria + auditoria_cabeca) e
// confere o encadeamento por hash (RN14). SOMENTE LEITURA (SELECT), com o papel da aplicação do .env.
// Saída: 0 = trilha íntegra; 1 = ruptura (imprime o id e o tipo de cada uma); 2 = não foi possível verificar.
'use strict';

const { conectar } = require('../src/infra/mysql');
const { verificarTrilha } = require('../src/infra/auditoria');

const SAIDA_INTEGRA = 0;
const SAIDA_RUPTURA = 1;
const SAIDA_ERRO = 2;
const TAMANHO_DO_LOTE = 5000;
const LIMITE_DE_RUPTURAS_IMPRESSAS = 50;

const DESCRICAO_DO_TIPO = Object.freeze({
  hash_anterior: 'não encadeia com o registro anterior',
  hash_registro: 'o conteúdo não corresponde ao hash gravado',
  lacuna_de_id: 'registro(s) apagado(s) antes deste (ids ausentes e cadeia quebrada)',
  cabeca_divergente: 'a cabeça da trilha não aponta para o último registro',
});

async function lerTrilha(conexao) {
  const registros = [];
  for (let ultimoId = 0; ;) {
    const [lote] = await conexao.query(
      `SELECT id, interveniente_id, acao, entidade, registro_id, data_hora, ip, user_agent, hash_anterior, hash_registro
         FROM log_auditoria WHERE id > ? ORDER BY id LIMIT ?`,
      [ultimoId, TAMANHO_DO_LOTE],
    );
    registros.push(...lote);
    if (lote.length < TAMANHO_DO_LOTE) return registros;
    ultimoId = Number(lote.at(-1).id);
  }
}

function imprimir({ integra, total, rupturas, avisos }, escrever = console.log) {
  for (const aviso of avisos) escrever(`Aviso: registro ${aviso.id}: ${aviso.detalhe} (id consumido por transação desfeita).`);
  if (integra) {
    escrever(`Trilha de auditoria íntegra: ${total} registro(s), cadeia e cabeça conferem.`);
    return;
  }
  escrever(`TRILHA DE AUDITORIA COM RUPTURA: ${rupturas.length} problema(s) em ${total} registro(s).`);
  for (const ruptura of rupturas.slice(0, LIMITE_DE_RUPTURAS_IMPRESSAS)) {
    escrever(`  id=${ruptura.id ?? 'cabeça'} tipo=${ruptura.tipo}: ${DESCRICAO_DO_TIPO[ruptura.tipo]}`);
  }
  if (rupturas.length > LIMITE_DE_RUPTURAS_IMPRESSAS) escrever(`  ... e mais ${rupturas.length - LIMITE_DE_RUPTURAS_IMPRESSAS}.`);
}

async function principal() {
  const conexao = await conectar('app');
  try {
    // Uma única transação de leitura: a trilha e a cabeça vêm do mesmo instante, mesmo com a API escrevendo.
    await conexao.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conexao.beginTransaction();
    const registros = await lerTrilha(conexao);
    const [[cabeca]] = await conexao.query('SELECT ultimo_id, ultimo_hash FROM auditoria_cabeca WHERE id = 1');
    await conexao.commit();
    const resultado = verificarTrilha(registros, cabeca);
    imprimir(resultado);
    return resultado.integra ? SAIDA_INTEGRA : SAIDA_RUPTURA;
  } finally {
    await conexao.end();
  }
}

if (require.main === module) {
  principal().then((codigo) => process.exit(codigo)).catch((erro) => {
    console.error(`Não foi possível verificar a trilha: ${erro.code ?? erro.message}`);
    process.exit(SAIDA_ERRO);
  });
}

module.exports = { imprimir };
