// Autoria: Lucas Barros Mota (2026)
// `npm run preparar`: valida o isolamento, cria no canal de benchmark as identidades sintéticas e o ativo de leitura e gera
// gerado/networkConfig.yaml (só caminhos). Só escreve no CANAL DE BENCHMARK (nome ^bench[a-z0-9-]*$, nunca mychannel).
// Pré-requisito: rede de pé e `./custody.sh bench-preparar` (cria o canal e implanta o chaincode).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  lerConfiguracao, exigirEspacoLivre, conectar, lerAltura, escreverNetworkConfig,
} = require('../lib/rede');
const { diretorioDeDadosDoDocker } = require('../lib/ambiente');
const { gerarIdentidadesDoBenchmark, salvarIdentidades, carregarIdentidades } = require('../lib/identidades');
const { prepararLedger } = require('../lib/preparo');

async function principal() {
  const configuracao = lerConfiguracao();
  const arquivoDeImplantacao = path.join(configuracao.pastaGerada, 'implantacao.json');
  if (!fs.existsSync(arquivoDeImplantacao)) throw new Error('gerado/implantacao.json ausente: rode antes `./custody.sh bench-preparar` na raiz do repositório.');
  const implantacao = JSON.parse(fs.readFileSync(arquivoDeImplantacao, 'utf8'));
  if (implantacao.canal !== configuracao.canal) throw new Error(`implantacao.json é do canal "${implantacao.canal}", mas BENCH_CANAL é "${configuracao.canal}".`);

  const livreGiB = exigirEspacoLivre({ caminho: diretorioDeDadosDoDocker(), minimoGiB: configuracao.espacoMinimoGiB });
  console.log(`Canal de benchmark: ${configuracao.canal}; espaço livre no Docker: ${livreGiB.toFixed(1)} GiB.`);

  const conexao = conectar(configuracao);
  try {
    if (await lerAltura(conexao, configuracao.canal) === null) throw new Error(`O canal ${configuracao.canal} não responde no peer ${configuracao.peerEndpoint}.`);
    const existente = carregarIdentidades(configuracao.pastaGerada, configuracao.canal);
    if (existente?.preparadoEm) {
      console.log(`Canal já preparado em ${existente.preparadoEm}; nada a fazer.`);
    } else {
      const identidades = existente?.identidades ?? gerarIdentidadesDoBenchmark();
      salvarIdentidades(configuracao.pastaGerada, { canal: configuracao.canal, identidades });
      const transporte = {
        submeter: (funcao, ...argumentos) => conexao.submeter(configuracao.canal, configuracao.chaincode, funcao, ...argumentos),
        avaliar: (funcao, ...argumentos) => conexao.avaliar(configuracao.canal, configuracao.chaincode, funcao, ...argumentos),
      };
      const { ativoDeLeitura } = await prepararLedger({ transporte, identidades });
      salvarIdentidades(configuracao.pastaGerada, {
        canal: configuracao.canal, identidades, ativoDeLeitura, preparadoEm: new Date().toISOString(),
      });
      console.log('Identidades sintéticas e ativo de leitura criados no canal de benchmark.');
    }
    const destino = escreverNetworkConfig(configuracao, conexao.credenciais);
    console.log(`networkConfig.yaml gerado (só caminhos): ${path.relative(process.cwd(), destino)}`);
  } finally {
    conexao.fechar();
  }
}

principal().catch((erro) => {
  console.error(`preparar falhou: ${erro.message}`);
  process.exit(1);
});
