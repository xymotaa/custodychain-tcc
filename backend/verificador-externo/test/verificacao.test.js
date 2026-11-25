// Autoria: Lucas Barros Mota (2026)
// Verificador externo (V1) sobre o CHAINCODE REAL em memória: o leitor só faz as quatro leituras permitidas, e cada
// adulteração do estado do ledger (ou do pacote) precisa ser acusada com a divergência certa.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { hashCanonico } = require('../../shared/c14n.cjs');
const { cenario, ASSET_REF, remeter, receber } = require('../../chaincode-custodychain/suporte-teste/cenarioDeCustodia');
const { verificarPacote, ErroDeVerificacao, DIVERGENCIAS, FORMATO_DO_PACOTE } = require('../src/verificacao');
const { leitorSobre, LEITURAS_PERMITIDAS, configuracaoDaOrg } = require('../src/leitorDoPeer');
const { lerArgumentos, imprimir } = require('../verificar');

const ANEXO = Buffer.from('conteúdo do anexo sintético');
const SHA_DO_ANEXO = require('node:crypto').createHash('sha256').update(ANEXO).digest('hex');
const DADOS = {
  anexoSha256: SHA_DO_ANEXO, dataHoraColeta: '2026-10-01T10:00:00.000Z', descricao: 'Smartphone preto, tela trincada.',
  lacre: 'LAC-1001', localColeta: 'Sala 3, Delegacia Central', processoId: '1', tipo: 'Aparelho celular',
};
const ATRIBUTOS = { calibre: '9 mm', marca: 'Marca sintética', numeroSerie: 'SINT-0001' };
const PACOTE = { formato: FORMATO_DO_PACOTE, assetRef: ASSET_REF, dadosAncoraveis: DADOS };

/** Ledger com um vestígio coletado e transferido/recebido; o leitor usa só as leituras do contrato. */
async function ledgerComVestigio() {
  const c = await cenario();
  await c.enviar(c.pessoas.coletor, 'COLETA_REGISTRAR', { hashVestigio: hashCanonico(DADOS), anexoSha256: SHA_DO_ANEXO });
  await receber(c, c.pessoas.central, await remeter(c, c.pessoas.coletor, c.pessoas.central));
  const leituras = [];
  const leitor = leitorSobre(async (funcao, argumento) => {
    leituras.push(funcao);
    return c.contrato[funcao](c.ctx, argumento);
  });
  /** Altera um registro JSON do estado do ledger, como faria quem adulterasse o banco de estado. */
  const alterar = (chave, mudar) => {
    const registro = JSON.parse(c.ctx.estado.get(chave).toString('utf8'));
    mudar(registro);
    c.ctx.estado.set(chave, Buffer.from(JSON.stringify(registro)));
  };
  return { c, leitor, leituras, alterar };
}

const verificar = (leitor, extras = {}) => verificarPacote({ pacote: PACOTE, leitor, ...extras });

test('íntegro: hash, cadeia, assinaturas e anexo conferem; só LerAtivo, HistoricoDoAtivo, ObterOperacao e ResolverDid são lidos', async () => {
  const { leitor, leituras } = await ledgerComVestigio();
  const resultado = await verificar(leitor, { bytesDoAnexo: ANEXO });
  assert.deepEqual(resultado.divergencias, []);
  assert.equal(resultado.integro, true);
  assert.equal(resultado.hashRecalculado, resultado.hashNoLedger);
  assert.deepEqual(resultado.operacoes.map((o) => [o.seq, o.operation, o.ok]), [[1, 'COLETA_REGISTRAR', true], [2, 'REMESSA_CRIAR', true], [3, 'REMESSA_RECEBER', true]]);
  assert.ok(resultado.operacoes.every((o) => /^tx\d+$/.test(o.txId)));
  assert.ok(leituras.every((funcao) => LEITURAS_PERMITIDAS.includes(funcao)), leituras.join(','));
});

test('dados do pacote adulterados (descrição, lacre, local, instante): HASH_DO_VESTIGIO', async () => {
  const { leitor } = await ledgerComVestigio();
  for (const alteracao of [{ descricao: 'Outro aparelho.' }, { lacre: 'LAC-9999' }, { localColeta: 'Outro lugar' }, { dataHoraColeta: '2026-10-01T10:00:01.000Z' }]) {
    const resultado = await verificarPacote({ pacote: { ...PACOTE, dadosAncoraveis: { ...DADOS, ...alteracao } }, leitor });
    assert.deepEqual(resultado.divergencias, [DIVERGENCIAS.HASH_DO_VESTIGIO], JSON.stringify(alteracao));
  }
});

test('atributos do tipo: o hash ancorado confere; alterar, remover ou acrescentar atributo no pacote é ATRIBUTOS_DIVERGENTES', async () => {
  const c = await cenario();
  await c.enviar(c.pessoas.coletor, 'COLETA_REGISTRAR', { hashVestigio: hashCanonico(DADOS), anexoSha256: SHA_DO_ANEXO, atributosHash: hashCanonico(ATRIBUTOS) });
  const leitor = leitorSobre((funcao, argumento) => c.contrato[funcao](c.ctx, argumento));
  const comAtributos = (atributos) => ({ ...PACOTE, atributos });

  const integro = await verificarPacote({ pacote: comAtributos(ATRIBUTOS), leitor });
  assert.deepEqual(integro.divergencias, []);
  for (const adulterado of [{ ...ATRIBUTOS, numeroSerie: 'SINT-9999' }, { calibre: '9 mm' }, null, { ...ATRIBUTOS, cor: 'preta' }]) {
    const resultado = await verificarPacote({ pacote: comAtributos(adulterado), leitor });
    assert.deepEqual(resultado.divergencias, [DIVERGENCIAS.ATRIBUTOS_DIVERGENTES], JSON.stringify(adulterado));
  }
});

test('atributos: pacote anterior (sem o campo) com ledger sem atributosHash é íntegro; atributos num ledger sem hash divergem', async () => {
  const { leitor } = await ledgerComVestigio();
  assert.deepEqual((await verificar(leitor)).divergencias, []);
  assert.deepEqual((await verificarPacote({ pacote: { ...PACOTE, atributos: null }, leitor })).divergencias, []);
  const inventado = await verificarPacote({ pacote: { ...PACOTE, atributos: ATRIBUTOS }, leitor });
  assert.deepEqual(inventado.divergencias, [DIVERGENCIAS.ATRIBUTOS_DIVERGENTES]);
});

test('anexo: arquivo diferente do registrado, pacote sem anexo e anexo trocado são ANEXO_DIVERGENTE', async () => {
  const { leitor } = await ledgerComVestigio();
  assert.deepEqual((await verificar(leitor, { bytesDoAnexo: Buffer.from('outro conteúdo') })).divergencias, ['ANEXO_DIVERGENTE']);
  const semAnexo = await verificarPacote({ pacote: { ...PACOTE, dadosAncoraveis: { ...DADOS, anexoSha256: null } }, leitor });
  assert.deepEqual(semAnexo.divergencias, ['HASH_DO_VESTIGIO', 'ANEXO_DIVERGENTE']);
});

test('ativo inexistente no ledger: divergente, não erro', async () => {
  const { leitor } = await ledgerComVestigio();
  const outro = '11111111-2222-4333-8444-555555555555';
  const resultado = await verificarPacote({ pacote: { ...PACOTE, assetRef: outro }, leitor });
  assert.deepEqual([resultado.integro, resultado.divergencias, resultado.hashNoLedger], [false, ['ATIVO_AUSENTE_NO_LEDGER'], null]);
});

test('operação alterada no estado do ledger: OPERACAO_ALTERADA', async () => {
  const { c, leitor, alterar } = await ledgerComVestigio();
  const [, segundo] = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  const chave = `SOP:${segundo.operationId}`;

  alterar(chave, (r) => { r.signedOperation.payload.destinoDid = 'did:legal:custodian:forjado-0001'; });
  assert.ok((await verificar(leitor)).divergencias.includes('OPERACAO_ALTERADA'));
});

test('assinatura de outra mensagem: ASSINATURA_INVALIDA, mesmo com o hash da operação íntegro', async () => {
  const { c, leitor, alterar } = await ledgerComVestigio();
  const [primeiro, segundo] = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  const assinaturaDaOutra = JSON.parse(c.ctx.estado.get(`SOP:${primeiro.operationId}`).toString('utf8')).signedOperation.signature;
  alterar(`SOP:${segundo.operationId}`, (r) => { r.signedOperation.signature = assinaturaDaOutra; });
  const resultado = await verificar(leitor);
  assert.deepEqual(resultado.divergencias, ['ASSINATURA_INVALIDA']);
  assert.deepEqual(resultado.operacoes.map((o) => o.ok), [true, false, true]);
});

test('chave do signatário que não consta no DID e DID inexistente', async () => {
  const { c, leitor, alterar } = await ledgerComVestigio();
  alterar(`DID:${c.pessoas.coletor.did}`, (d) => { d.verificationMethod = []; });
  assert.deepEqual((await verificar(leitor)).divergencias, ['CHAVE_DO_SIGNATARIO_AUSENTE']);
  c.ctx.estado.delete(`DID:${c.pessoas.coletor.did}`);
  assert.deepEqual((await verificar(leitor)).divergencias, ['DID_AUSENTE_NO_LEDGER']);
});

test('histórico do ledger com operação removida ou ativo adulterado: SEQUENCIA_DO_LEDGER / ESTADO_DO_ATIVO', async () => {
  const { c, leitor, alterar } = await ledgerComVestigio();
  alterar(`ASSET:${ASSET_REF}`, (a) => { a.ultimoOperationHash = 'f'.repeat(64); });
  assert.deepEqual((await verificar(leitor)).divergencias, ['SEQUENCIA_DO_LEDGER']);
  alterar(`ASSET:${ASSET_REF}`, (a) => { a.ultimoOperationHash = JSON.parse(c.ctx.estado.get(`AOP:${ASSET_REF}:0000000003`).toString('utf8')).operationHashSha256; a.estado = 'Armazenado'; });
  assert.deepEqual((await verificar(leitor)).divergencias, ['ESTADO_DO_ATIVO']);
  c.ctx.estado.delete(`AOP:${ASSET_REF}:0000000002`);
  assert.ok((await verificar(leitor)).divergencias.includes('SEQUENCIA_DO_LEDGER'));
});

test('operação do índice sem registro no ledger: OPERACAO_AUSENTE_NO_LEDGER', async () => {
  const { c, leitor } = await ledgerComVestigio();
  const [, segundo] = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  c.ctx.estado.delete(`SOP:${segundo.operationId}`);
  assert.ok((await verificar(leitor)).divergencias.includes('OPERACAO_AUSENTE_NO_LEDGER'));
});

test('falha de infraestrutura do ledger NÃO vira "divergente": o erro sobe (saída 2)', async () => {
  const leitor = {
    lerAtivo: async () => { throw new Error('14 UNAVAILABLE: peer fora do ar'); },
  };
  await assert.rejects(verificarPacote({ pacote: PACOTE, leitor }), /UNAVAILABLE/);
});

test('pacote malformado é erro de uso (ErroDeVerificacao), não divergência', async () => {
  const { leitor } = await ledgerComVestigio();
  for (const invalido of [null, {}, { ...PACOTE, formato: 'outro' }, { ...PACOTE, assetRef: 'x' }, { ...PACOTE, dadosAncoraveis: { ...DADOS, extra: 1 } },
    { ...PACOTE, dadosAncoraveis: { ...DADOS, anexoSha256: 'abc' } }, { ...PACOTE, atributos: 'texto' }, { ...PACOTE, atributos: [] }]) {
    await assert.rejects(verificarPacote({ pacote: invalido, leitor }), ErroDeVerificacao);
  }
});

test('o leitor só expõe as quatro leituras permitidas', async () => {
  const chamadas = [];
  const leitor = leitorSobre(async (funcao) => { chamadas.push(funcao); return '{}'; });
  await leitor.lerAtivo('a'); await leitor.historico('a'); await leitor.obterOperacao('a'); await leitor.resolverDid('a');
  assert.deepEqual(chamadas, LEITURAS_PERMITIDAS.slice().sort((x, y) => chamadas.indexOf(x) - chamadas.indexOf(y)));
  assert.deepEqual([...LEITURAS_PERMITIDAS].sort(), ['HistoricoDoAtivo', 'LerAtivo', 'ObterOperacaoAssinadaV1', 'ResolverDid']);
});

test('peer da Org2 por padrão (Org2MSP, 9051), sem escrever: caminhos do material criptográfico da organização', () => {
  const org2 = configuracaoDaOrg('2', {});
  assert.deepEqual([org2.mspId, org2.endpoint, org2.aliasDoPeer], ['Org2MSP', 'localhost:9051', 'peer0.org2.example.com']);
  assert.match(org2.mspDoUsuario, /org2\.example\.com\/users\/User1@org2\.example\.com\/msp$/);
  assert.throws(() => configuracaoDaOrg('x', {}), /--org/);
});

test('CLI: argumentos exigem --pacote; --org padrão 2; opção desconhecida ou sem valor é erro de uso', () => {
  assert.deepEqual(lerArgumentos(['--pacote', 'p.json']), { org: '2', pacote: 'p.json' });
  assert.deepEqual(lerArgumentos(['--pacote', 'p.json', '--anexo', 'a.bin', '--org', '1']), { org: '1', pacote: 'p.json', anexo: 'a.bin' });
  for (const invalido of [[], ['--anexo', 'a'], ['--pacote'], ['--pacote', 'p', '--x', '1'], ['--pacote', '--org', '2']]) {
    assert.throws(() => lerArgumentos(invalido), ErroDeVerificacao, JSON.stringify(invalido));
  }
});

test('saída: íntegro e divergente listam o resultado e as divergências em português', () => {
  const linhas = [];
  imprimir({ assetRef: ASSET_REF, hashRecalculado: 'a'.repeat(64), hashNoLedger: 'a'.repeat(64), operacoes: [{ seq: 1, operation: 'COLETA_REGISTRAR', txId: 'tx1', ok: true }], integro: true, divergencias: [] }, (l) => linhas.push(l));
  assert.match(linhas.join('\n'), /RESULTADO: ÍNTEGRO/);
  const ruins = [];
  imprimir({ assetRef: ASSET_REF, hashRecalculado: 'a'.repeat(64), hashNoLedger: 'b'.repeat(64), operacoes: [], integro: false, divergencias: ['HASH_DO_VESTIGIO'] }, (l) => ruins.push(l));
  assert.match(ruins.join('\n'), /RESULTADO: DIVERGENTE[\s\S]*HASH_DO_VESTIGIO: os dados do pacote/);
});
