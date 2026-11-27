// Autoria: Lucas Barros Mota (2026)
// Dados de DEMONSTRAÇÃO (100% sintéticos) para uma instalação NOVA e DESCARTÁVEL: usuários de todos os perfis e cargos,
// procedimentos dos quatro tipos, vínculos e vestígios dos 12 tipos do catálogo, percorrendo o ciclo de custódia até cobrir todos
// os estados. Fala com a API em execução (`./custody.sh up`); ver scripts/README-seed-demo.md.
//
//   node --env-file-if-exists=../.env scripts/seed-demo.js [--simular] [--criar-admin] [--credenciais <arquivo>]
//        [--api-url <url>] [--resumo <arquivo>] [--reais <arquivo.json>]
//
// --reais cria CONTAS REAIS (as únicas não fictícias) a partir de uma lista JSON [{login, nome, perfil?, cargo?}] mantida FORA do
// repositório. Cada uma entra com senha PROVISÓRIA aleatória (seção "contas reais" do arquivo de credenciais) e o seeder não conclui
// a troca: a pessoa define a própria senha no primeiro acesso. Nenhum nome real vai a stdout, log ou relatório.
//
// As senhas são geradas aqui (crypto.randomBytes) e vão SÓ para o arquivo de credenciais (modo 0600; padrão ~/credenciais-demo.txt).
// Nunca aparecem em argumento, variável de ambiente, log ou stdout. Escreve no MySQL e no ledger REAIS da instalação apontada.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { parseArgs } = require('node:util');
const { montarPlano, LOGIN_DO_ADMIN } = require('../src/demo/planoDeDemonstracao');
const { descreverPlano, descreverContasReais, descreverRelatorio } = require('../src/demo/descricaoDoPlano');
const { criarClienteHttp } = require('../src/demo/clienteHttp');
const { criarArquivoDeCredenciais, caminhoPadrao } = require('../src/demo/credenciais');
const { criarRepositorioDeProcedimentos } = require('../src/demo/repositorioDeProcedimentos');
const { criarSemeador, ErroDeSemeadura } = require('../src/demo/semeador');
const { lerContasReais, ErroNoArquivoDeContasReais } = require('../src/demo/contasReais');

const RAIZ_DA_API = path.resolve(__dirname, '..');
const RESUMO_PADRAO = path.resolve(RAIZ_DA_API, '..', 'run', 'seed-demo-resumo.json');
const URL_PADRAO_DA_API = 'http://127.0.0.1:3020';

function lerOpcoes(argumentos) {
  const { values } = parseArgs({
    args: argumentos,
    options: {
      simular: { type: 'boolean', default: false },
      'criar-admin': { type: 'boolean', default: false },
      credenciais: { type: 'string' },
      'api-url': { type: 'string' },
      resumo: { type: 'string' },
      reais: { type: 'string' },
    },
    strict: true,
  });
  return {
    simular: values.simular,
    criarAdmin: values['criar-admin'],
    caminhoDasCredenciais: values.credenciais ?? process.env.CCTCC_DEMO_CREDENCIAIS ?? caminhoPadrao(),
    urlDaApi: values['api-url'] ?? process.env.CCTCC_API_URL ?? URL_PADRAO_DA_API,
    caminhoDoResumo: values.resumo ?? RESUMO_PADRAO,
    caminhoDasContasReais: values.reais,
  };
}

/** Chama o seed-admin com login, nome e senha pela ENTRADA PADRÃO do processo filho (nunca por argumento nem ambiente). */
function criarAdministradorPeloSeedAdmin({ login, nome, senha }) {
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(process.execPath, ['--env-file-if-exists=../.env', 'scripts/seed-admin.js'], { cwd: RAIZ_DA_API, stdio: ['pipe', 'ignore', 'pipe'] });
    let erroDoFilho = '';
    filho.stderr.on('data', (pedaco) => { erroDoFilho += pedaco; });
    filho.on('error', rejeitar);
    filho.stdin.on('error', () => {}); // EPIPE se o filho morrer cedo: o motivo vem do 'close'
    filho.on('close', (codigo) => (codigo === 0 ? resolver() : rejeitar(new ErroDeSemeadura(`seed-admin terminou com erro: ${erroDoFilho.trim() || `código ${codigo}`}`))));
    filho.stdin.end(`${login}\n${nome}\n${senha}\n`);
  });
}

async function semearDeVerdade(opcoes, plano, contasReais) {
  const { criarPool } = require('../src/infra/mysql'); // só aqui: o --simular não exige banco nem .env
  const pool = criarPool('app');
  try {
    const semeador = criarSemeador({
      cliente: criarClienteHttp({ urlBase: opcoes.urlDaApi }),
      procedimentos: criarRepositorioDeProcedimentos(pool),
      credenciais: criarArquivoDeCredenciais(opcoes.caminhoDasCredenciais),
      criarAdministrador: opcoes.criarAdmin ? criarAdministradorPeloSeedAdmin : undefined,
      registrar: (linha) => console.log(`  ${linha}`),
    });
    return await semeador.semear(plano, contasReais);
  } finally {
    await pool.end();
  }
}

async function principal() {
  const opcoes = lerOpcoes(process.argv.slice(2));
  const plano = montarPlano();
  const contasReais = opcoes.caminhoDasContasReais ? lerContasReais(opcoes.caminhoDasContasReais) : []; // valida tudo antes de qualquer chamada
  if (opcoes.simular) {
    console.log('SIMULAÇÃO: nada é criado. Plano da demonstração (dados 100% sintéticos):');
    for (const linha of descreverPlano(plano)) console.log(linha);
    if (contasReais.length > 0) for (const linha of descreverContasReais(contasReais)) console.log(linha);
    return 0;
  }
  console.log(`Semeando a demonstração na API ${opcoes.urlDaApi} (credenciais em ${opcoes.caminhoDasCredenciais}; admin: ${LOGIN_DO_ADMIN}; contas reais: ${contasReais.length})`);
  const relatorio = await semearDeVerdade(opcoes, plano, contasReais);
  for (const linha of descreverRelatorio(relatorio)) console.log(linha);
  fs.mkdirSync(path.dirname(opcoes.caminhoDoResumo), { recursive: true });
  fs.writeFileSync(opcoes.caminhoDoResumo, `${JSON.stringify({ geradoEm: new Date().toISOString(), ...relatorio }, null, 2)}\n`);
  console.log(`Resumo gravado em ${opcoes.caminhoDoResumo}`);
  return relatorio.estaExecucao.falhas.length === 0 ? 0 : 1;
}

principal().then((codigo) => { process.exitCode = codigo; }, (erro) => {
  // Mensagens de ErroDeSemeadura, ErroNoArquivoDeContasReais e ErroDaApi são escritas para o operador e não carregam segredos.
  console.error(`seed-demo: ${erro instanceof ErroDeSemeadura || erro instanceof ErroNoArquivoDeContasReais || erro?.name === 'ErroDaApi' ? erro.message : `falha inesperada (${erro?.code ?? erro?.name}: ${erro?.message})`}`);
  process.exitCode = 1;
});
