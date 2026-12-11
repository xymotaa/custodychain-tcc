// Autoria: Lucas Barros Mota (2026)
// Saída do teste de carga de leitura: ambiente.json, resultados.json e resultados.md em docs/medicoes/leitura-<data>/.
// Só entra aqui o que foi medido; as metas vêm do SPEC (09/12/2026, A.8) e são comparadas, nunca ajustadas.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const RAIZ_DO_REPOSITORIO = path.resolve(__dirname, '..', '..', '..', '..');
const PASTA_DAS_MEDICOES = path.join(RAIZ_DO_REPOSITORIO, 'docs', 'medicoes');
const LIMITE_DA_MASSA_PEQUENA = 10_000;
const METAS = Object.freeze({
  p95UmClienteMs: Object.freeze({ ate10mil: 150, ate50mil: 300 }),
  p95DezClientesMs: 1000,
  descricao: 'SPEC 09/12/2026, A.8: p95 <= 150 ms com 10 mil vestígios e <= 300 ms com 50 mil (um cliente, em processo); <= 1 s com 10 clientes simultâneos; nenhuma página com mais de `limite` linhas.',
});
const LIMITE_DE_LINHAS_DO_PLANO = 25;
const TAMANHO_MAXIMO_DO_SQL_NO_RELATORIO = 600;

const metaDeUmClienteMs = (tamanho) => (tamanho <= LIMITE_DA_MASSA_PEQUENA ? METAS.p95UmClienteMs.ate10mil : METAS.p95UmClienteMs.ate50mil);
const ms = (valor) => (Number.isFinite(valor) ? valor.toFixed(1) : '-');
const carimbo = (data) => `${data.getFullYear()}${String(data.getMonth() + 1).padStart(2, '0')}${String(data.getDate()).padStart(2, '0')}`;

const tentar = (obter, padrao = 'indisponível') => { try { return obter(); } catch { return padrao; } };
const comando = (programa, argumentos) => execFileSync(programa, argumentos, { cwd: RAIZ_DO_REPOSITORIO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** Pasta de saída: leitura-AAAAMMDD; se já existir, acrescenta -HHMMSS para nunca sobrescrever uma medição anterior. */
function reservarPastaDeSaida(agora, pastaBase = PASTA_DAS_MEDICOES) {
  let pasta = path.join(pastaBase, `leitura-${carimbo(agora)}`);
  if (fs.existsSync(pasta)) {
    const hora = [agora.getHours(), agora.getMinutes(), agora.getSeconds()].map((n) => String(n).padStart(2, '0')).join('');
    pasta = `${pasta}-${hora}`;
  }
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function registrarAmbiente({ agora, banco, tamanhos, opcoesDoServidor, imagem }) {
  const cpus = os.cpus();
  return {
    data: agora.toISOString(),
    cpu: { modelo: cpus[0]?.model?.trim() ?? 'indisponível', nucleos: cpus.length },
    memoriaGiB: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
    sistema: `${os.type()} ${os.release()} (${os.arch()})`,
    node: process.version,
    docker: tentar(() => comando('docker', ['--version'])),
    imagemDoMysql: imagem,
    mysql: banco,
    opcoesDoServidor,
    armazenamentoDoMysql: 'tmpfs (memória)',
    tamanhosDaMassa: tamanhos,
    commit: tentar(() => comando('git', ['rev-parse', 'HEAD'])),
    arvoreLimpa: tentar(() => comando('git', ['status', '--porcelain']) === '', false),
    metas: METAS,
  };
}

const veredito = (dentro) => (dentro ? 'dentro' : 'FORA');

/** Marca em cada cenário e em cada concorrência se está dentro da meta, e resume por tamanho. */
function avaliarContraAsMetas(resultadoDoTamanho) {
  const metaUm = metaDeUmClienteMs(resultadoDoTamanho.tamanho);
  for (const cenario of resultadoDoTamanho.cenarios) {
    cenario.metaMs = metaUm;
    cenario.dentroDaMeta = Boolean(cenario.medida) && cenario.falhas === 0 && cenario.medida.p95 <= metaUm;
  }
  for (const concorrencia of resultadoDoTamanho.concorrencia) {
    concorrencia.metaMs = METAS.p95DezClientesMs;
    concorrencia.dentroDaMeta = Boolean(concorrencia.medida) && concorrencia.falhas === 0 && concorrencia.medida.p95 <= METAS.p95DezClientesMs;
  }
  const foraUm = resultadoDoTamanho.cenarios.filter((cenario) => !cenario.dentroDaMeta);
  const foraDez = resultadoDoTamanho.concorrencia.filter((concorrencia) => !concorrencia.dentroDaMeta);
  resultadoDoTamanho.resumo = {
    cenarios: resultadoDoTamanho.cenarios.length, dentroDaMeta: resultadoDoTamanho.cenarios.length - foraUm.length, foraDaMeta: foraUm.map((c) => c.id),
    concorrencias: resultadoDoTamanho.concorrencia.length, concorrenciasDentroDaMeta: resultadoDoTamanho.concorrencia.length - foraDez.length,
    concorrenciasForaDaMeta: foraDez.map((c) => c.id),
  };
}

const abreviarSql = (sql) => {
  const curto = sql.replace(/IN \((?:'[^']*'|\d+)(?:, ?(?:'[^']*'|\d+)){7,}\)/g, 'IN (…lista de ids…)');
  return curto.length > TAMANHO_MAXIMO_DO_SQL_NO_RELATORIO ? `${curto.slice(0, TAMANHO_MAXIMO_DO_SQL_NO_RELATORIO)} …` : curto;
};

function recortarPlano(plano) {
  const linhas = plano.split('\n');
  if (linhas.length <= LIMITE_DE_LINHAS_DO_PLANO) return plano;
  return `${linhas.slice(0, LIMITE_DE_LINHAS_DO_PLANO).join('\n')}\n… (${linhas.length - LIMITE_DE_LINHAS_DO_PLANO} linhas a mais no resultados.json)`;
}

function tabelaDeCenarios(cenarios) {
  const linhas = [
    '| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const c of cenarios) {
    const itens = c.itensNaPagina === null ? '-' : `${c.itensNaPagina}${c.total === null ? '' : `/${c.total}`}`;
    if (!c.medida) {
      linhas.push(`| ${c.titulo} | ${c.perfil} | ${itens} | - | - | - | ${c.bytes} | FALHA: ${c.erro ?? 'sem amostras'} |`);
    } else {
      const falhas = c.falhas ? ` (${c.falhas} falha(s))` : '';
      linhas.push(`| ${c.titulo} | ${c.perfil} | ${itens} | ${ms(c.medida.mediana)} | ${ms(c.medida.p95)} | ${ms(c.medida.maximo)} | ${c.bytes} | ${veredito(c.dentroDaMeta)} (≤ ${c.metaMs})${falhas} |`);
    }
  }
  return linhas.join('\n');
}

function tabelaDeConcorrencia(concorrencias) {
  const linhas = [
    '| Cenário | Perfil | Clientes × repetições | p50 (ms) | p95 (ms) | máx (ms) | Duração total (ms) | Meta p95 |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const c of concorrencias) {
    const medida = c.medida;
    linhas.push(`| ${c.grupo}: ${c.titulo} | ${c.perfil} | ${c.clientes} × ${c.requisicoes / c.clientes} | ${medida ? ms(medida.mediana) : '-'} | ${medida ? ms(medida.p95) : '-'} | ${medida ? ms(medida.maximo) : '-'} | ${ms(c.duracaoTotalMs)} | ${veredito(c.dentroDaMeta)} (≤ ${c.metaMs})${c.falhas ? ` (${c.falhas} falha(s))` : ''} |`);
  }
  return linhas.join('\n');
}

function tabelaDaMassa(massa) {
  const porEstado = Object.entries(massa.vestigiosPorEstado).map(([estado, total]) => `${estado} ${total}`).join(', ');
  const porTipo = Object.entries(massa.procedimentosPorTipo).map(([tipo, total]) => `${tipo} ${total}`).join(', ');
  return [
    '| Item | Quantidade |', '| --- | ---: |',
    `| Vestígios | ${massa.vestigios} |`, `| Vestígios por estado | ${porEstado} |`, `| Procedimentos (inclui os 4 das migrations) | ${massa.procedimentos} (${porTipo}) |`,
    `| Usuários | ${massa.usuarios} |`, `| Anexos | ${massa.anexos} |`, `| Lacres | ${massa.lacres} |`, `| Remessas (movimentacao) | ${massa.movimentacoes} |`,
    `| registro_ledger PUBLICADO (todos os eventos) | ${massa.registrosDoLedger} |`, `| registro_ledger de remessa (criar/receber) | ${massa.registrosDeRemessaNoLedger} |`,
    `| Descartes | ${massa.descartes} |`, `| Vínculos vigentes | ${massa.vinculosVigentes} |`, `| Vestígios com a marca de não conformidade | ${massa.vestigiosComMarcaDeNaoConformidade} |`,
  ].join('\n');
}

/** A consulta das colunas completas do vestígio (por ids) tem sempre a mesma forma: no relatório aparece uma vez; o JSON guarda todas. */
const ehHidratacaoDoVestigio = (sql) => sql.includes('AS lacreAnteriorJustificativa');

function secaoDeExplain(cenarios) {
  const blocos = [];
  let hidratacaoMostrada = false;
  for (const cenario of cenarios.filter((c) => c.explicacoes?.length)) {
    blocos.push(`#### ${cenario.grupo}: ${cenario.titulo} (${cenario.perfil})`, '');
    for (const { sql, plano } of cenario.explicacoes) {
      if (ehHidratacaoDoVestigio(sql)) {
        if (hidratacaoMostrada) continue;
        hidratacaoMostrada = true;
      }
      blocos.push('```sql', abreviarSql(sql), '```', '```', recortarPlano(plano), '```', '');
    }
  }
  return blocos.join('\n');
}

function secaoDoTamanho(resultado) {
  const { tamanho, massa, tempos, resumo, parametros } = resultado;
  const metaUm = metaDeUmClienteMs(tamanho);
  const grupos = [...new Set(resultado.cenarios.map((c) => c.grupo))];
  return [
    `## Massa de ${tamanho} vestígios`,
    '',
    tabelaDaMassa(massa),
    '',
    `Geração da massa: ${(tempos.geracaoMs / 1000).toFixed(1)} s. Migration 015 aplicada sobre a massa já povoada (índices, coluna gerada, preenchimento da marca e trigger): ${ms(tempos.migration015Ms)} ms. \`ANALYZE TABLE\` das tabelas lidas: ${ms(tempos.analyzeMs)} ms.`,
    '',
    `### Um cliente (${parametros.aquecimentos} aquecimentos, ${parametros.repeticoes} repetições medidas; meta: p95 ≤ ${metaUm} ms)`,
    '',
    `Dentro da meta: ${resumo.dentroDaMeta} de ${resumo.cenarios} cenários.${resumo.foraDaMeta.length ? ` Fora: ${resumo.foraDaMeta.map((id) => `\`${id}\``).join(', ')}.` : ''}`,
    '',
    ...grupos.flatMap((grupo) => [`#### ${grupo}`, '', tabelaDeCenarios(resultado.cenarios.filter((c) => c.grupo === grupo)), '']),
    `### ${parametros.clientes} clientes simultâneos × ${parametros.repeticoes} (meta: p95 ≤ ${METAS.p95DezClientesMs} ms; pool de 10 conexões como na API real)`,
    '',
    `Dentro da meta: ${resumo.concorrenciasDentroDaMeta} de ${resumo.concorrencias}.${resumo.concorrenciasForaDaMeta.length ? ` Fora: ${resumo.concorrenciasForaDaMeta.map((id) => `\`${id}\``).join(', ')}.` : ''}`,
    '',
    tabelaDeConcorrencia(resultado.concorrencia),
    '',
    `### EXPLAIN ANALYZE das consultas canônicas (${tamanho} vestígios)`,
    '',
    secaoDeExplain(resultado.cenarios),
  ].join('\n');
}

function montarMarkdown({ ambiente, resultados, observacoes }) {
  const a = ambiente;
  return [
    '# Teste de carga de leitura (API real em processo, MySQL real descartável)',
    '',
    `Executado em ${a.data}. Metas: ${METAS.descricao}`,
    '',
    '## Ambiente',
    '',
    `- CPU: ${a.cpu.modelo} (${a.cpu.nucleos} núcleos); memória: ${a.memoriaGiB} GiB; sistema: ${a.sistema}`,
    `- Node.js ${a.node}; ${a.docker}`,
    `- MySQL ${a.mysql.versao} (imagem ${a.imagemDoMysql}), \`innodb_buffer_pool_size\` = ${a.mysql.innodbBufferPoolSize} bytes (${(a.mysql.innodbBufferPoolSize / 1024 ** 2).toFixed(0)} MiB), dados em tmpfs; opções extras do servidor: ${a.opcoesDoServidor.length ? a.opcoesDoServidor.join(' ') : 'nenhuma (as do compose do projeto)'}`,
    `- Commit ${a.commit}${a.arvoreLimpa ? '' : ' (com alterações não commitadas)'}`,
    '- Medição: HTTP em loopback contra a API real em processo (`criarApp`), repositórios MySQL reais e sessão fixa por perfil (sem wallet nem gateway). O tempo inclui a leitura do usuário da sessão, a gravação de CONSULTA_EXTERNA (perfil sujeito a vínculo), as consultas e a serialização JSON.',
    '',
    ...observacoes.length ? ['## Observações da execução', '', ...observacoes.map((linha) => `- ${linha}`), ''] : [],
    ...resultados.map(secaoDoTamanho),
  ].join('\n');
}

function gravarSaida({ pasta, ambiente, resultados, observacoes }) {
  fs.writeFileSync(path.join(pasta, 'ambiente.json'), `${JSON.stringify(ambiente, null, 2)}\n`);
  fs.writeFileSync(path.join(pasta, 'resultados.json'), `${JSON.stringify({ observacoes, resultados }, null, 2)}\n`);
  fs.writeFileSync(path.join(pasta, 'resultados.md'), `${montarMarkdown({ ambiente, resultados, observacoes })}\n`);
}

module.exports = { METAS, metaDeUmClienteMs, reservarPastaDeSaida, registrarAmbiente, avaliarContraAsMetas, gravarSaida, montarMarkdown, abreviarSql };
