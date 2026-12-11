// Autoria: Lucas Barros Mota (2026)
// `npm run procedimentos:encerrar-sinteticos [-- --aplicar]` (SPEC de 09/12/2026, decisão A.5). Passa a ENCERRADO os procedimentos
// SINTETICO-* sem vestígio e sem vínculo vigente, com registro na trilha. Por padrão SÓ SIMULA (lista o que faria e não escreve
// nada); `--aplicar` executa. Idempotente: rodar de novo não muda o que já foi encerrado. Papel da aplicação do .env (nunca impresso).
// Saída: 0 = ok; 2 = argumento inválido ou falha de acesso ao banco.
'use strict';

const { criarPool } = require('../src/infra/mysql');
const { criarRepositorioDeProcedimentosSinteticos } = require('../src/infra/repositorioDeProcedimentosSinteticos');
const { criarEncerramentoDeSinteticos, MOTIVOS_PARA_MANTER } = require('../src/application/encerramentoDeSinteticos');

const SAIDA_OK = 0;
const SAIDA_ERRO = 2;
const OPCAO_APLICAR = '--aplicar';
const USO = `Uso: npm run procedimentos:encerrar-sinteticos [-- ${OPCAO_APLICAR}]  (sem ${OPCAO_APLICAR}, só simula)`;

/** `argumentos` = process.argv.slice(2). Devolve { aplicar } ou lança com a mensagem de uso. */
function lerArgumentos(argumentos) {
  const desconhecidos = argumentos.filter((argumento) => argumento !== OPCAO_APLICAR);
  if (desconhecidos.length > 0) throw new Error(`Argumento desconhecido: ${desconhecidos.join(' ')}\n${USO}`);
  return { aplicar: argumentos.includes(OPCAO_APLICAR) };
}

const descrever = ({ numero, nomeOperacao }) => (nomeOperacao ? `${numero} (${nomeOperacao})` : numero);

function relatar({ aplicar, aEncerrar, mantidos }, escrever = console.log) {
  escrever(aplicar
    ? `Encerrados agora: ${aEncerrar.length}.`
    : `SIMULAÇÃO (nada foi alterado). Seriam encerrados: ${aEncerrar.length}.`);
  for (const procedimento of aEncerrar) escrever(`  - ${descrever(procedimento)}`);
  escrever(`Mantidos: ${mantidos.length}.`);
  for (const procedimento of mantidos) escrever(`  - ${descrever(procedimento)}: ${MOTIVOS_PARA_MANTER[procedimento.motivo] ?? procedimento.motivo}`);
  if (!aplicar && aEncerrar.length > 0) escrever(`Para executar: npm run procedimentos:encerrar-sinteticos -- ${OPCAO_APLICAR}`);
}

/** Roda a simulação ou a aplicação com o encerramento recebido e relata. */
async function executar({ aplicar, encerramento, escrever = console.log }) {
  if (aplicar) {
    const { encerrados, mantidos } = await encerramento.aplicar();
    relatar({ aplicar, aEncerrar: encerrados, mantidos }, escrever);
  } else {
    relatar({ aplicar, ...(await encerramento.simular()) }, escrever);
  }
}

async function principal() {
  const { aplicar } = lerArgumentos(process.argv.slice(2));
  const pool = criarPool('app');
  try {
    const encerramento = criarEncerramentoDeSinteticos({ repositorio: criarRepositorioDeProcedimentosSinteticos(pool) });
    await executar({ aplicar, encerramento });
    return SAIDA_OK;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  principal().then((codigo) => process.exit(codigo)).catch((erro) => {
    console.error(`Não foi possível encerrar os procedimentos sintéticos: ${erro.code ?? erro.message}`);
    process.exit(SAIDA_ERRO);
  });
}

module.exports = { lerArgumentos, executar, relatar };
