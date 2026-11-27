// Autoria: Lucas Barros Mota (2026)
// Cargo na credencial: a claim `cargo` da VC de permissão (assinada pelo admin) é imposta pelo chaincode nas operações que
// dependem dela, e a ausência NEGA (fail-closed). Cobre também as regras de efeito (tipo que o Delegado determina, revogação
// do Delegado, lacre divergente na entrada inicial, destino único de Delegado e MP) e a guarda (DEPOSITO, GUARDA_CONTRAPROVA).
// Contrato real sobre o stub em memória.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { criarVcPermissao } = require('../suporte-teste/harness');
const {
  ASSET_REF, HASH_VESTIGIO, rejeitaCom, cenario, coletar, remeter, receber, chegarARecebido,
} = require('../suporte-teste/cenarioDeCustodia');
const regras = require('../lib/regrasDeCargo');
const politica = require('../lib/politicaDeCustodia');

const HASH_DECISAO = '9'.repeat(64);
const HASH_ENCERRAMENTO = 'd'.repeat(64);
const HASH_JUSTIFICATIVA = 'e'.repeat(64);

const determinar = (c, quem, tipo = 'DESCARTE') => c.enviar(quem, 'DESTINACAO_DETERMINAR', { tipo, decisaoAnexoSha256: HASH_DECISAO });
const revogar = (c, quem, determinacao) =>
  c.enviar(quem, 'DESTINACAO_REVOGAR', { determinacaoOperationId: determinacao.operationId, justificativaHash: HASH_JUSTIFICATIVA });
const executar = (c, determinacao) =>
  c.enviar(c.pessoas.central, 'DESTINACAO_EXECUTAR', { determinacaoOperationId: determinacao.operationId, encerramentoHash: HASH_ENCERRAMENTO });

async function chegarAArmazenado(c) {
  await chegarARecebido(c);
  await c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {});
}

const chaveDaCredencial = (pessoa) => `CRED:${pessoa.credencialId}`;
const lerCredencial = (c, pessoa) => JSON.parse(c.ctx.estado.get(chaveDaCredencial(pessoa)).toString());
const gravarCredencial = (c, pessoa, registro) => c.ctx.estado.set(chaveDaCredencial(pessoa), Buffer.from(JSON.stringify(registro)));

/** VC emitida pelo ledger da sequência 3: sem a claim `cargo` e sem a cópia no registro. */
function tornarLegada(c, pessoa) {
  const { cargo, ...semCargo } = lerCredencial(c, pessoa);
  const { cargo: _claim, ...subject } = semCargo.verifiableCredential.credentialSubject;
  gravarCredencial(c, pessoa, { ...semCargo, verifiableCredential: { ...semCargo.verifiableCredential, credentialSubject: subject } });
}

// ------------------------------------------------------------------------------------------------ emissão da VC

/** Emite uma VC nova para o titular com o perfil e o cargo dados (ids novos por chamada). */
function emitir(c, titular, { perfil, cargo }, sufixo) {
  const vc = criarVcPermissao(c.admin, {
    subjectDid: titular.did, perfil, cargo, credentialId: `urn:uuid:dddddddd-0000-4000-8000-${String(sufixo).padStart(12, '0')}`,
  });
  return c.contrato.EmitirCredencialPermissaoV2(c.ctx, JSON.stringify(vc));
}

test('emissão: cargo incoerente com o perfil é CC_ESCOPO_INVALIDO (EXTERNO sem cargo, cargo de outro perfil, perfil sem cargo)', async () => {
  const c = await cenario();
  const { externo, delegado, central, perito } = c.pessoas;
  await rejeitaCom(emitir(c, externo, { perfil: 'EXTERNO' }, 1), 'CC_ESCOPO_INVALIDO');
  await rejeitaCom(emitir(c, externo, { perfil: 'EXTERNO', cargo: 'DELEGADO' }, 2), 'CC_ESCOPO_INVALIDO');
  await rejeitaCom(emitir(c, delegado, { perfil: 'COLETOR', cargo: 'JUIZ' }, 3), 'CC_ESCOPO_INVALIDO');
  await rejeitaCom(emitir(c, central, { perfil: 'CUSTODIA', cargo: 'DELEGADO' }, 4), 'CC_ESCOPO_INVALIDO');
  await rejeitaCom(emitir(c, perito, { perfil: 'PERITO', cargo: 'JUIZ' }, 5), 'CC_ESCOPO_INVALIDO');
  await rejeitaCom(emitir(c, c.admin, { perfil: 'ADMIN', cargo: 'JUIZ' }, 6), 'CC_ESCOPO_INVALIDO');
});

test('emissão: formato do cargo fora de ^[A-Z_]{3,30}$ é CC_ENVELOPE_INVALIDO', async () => {
  const c = await cenario();
  for (const [indice, cargo] of ['juiz', 'JU', 'A'.repeat(31), 'JUIZ1', 7].entries()) {
    await rejeitaCom(emitir(c, c.pessoas.externo, { perfil: 'EXTERNO', cargo }, indice + 1), 'CC_ENVELOPE_INVALIDO');
  }
});

test('emissão: cargo coerente é gravado na claim e no registro CRED; o COLETOR sem cargo (Agente) continua válido', async () => {
  const c = await cenario();
  await emitir(c, c.pessoas.externo, { perfil: 'EXTERNO', cargo: 'ADVOGADO' }, 1);
  await emitir(c, c.pessoas.coletor, { perfil: 'COLETOR' }, 2);
  const registro = JSON.parse(c.ctx.estado.get('CRED:urn:uuid:dddddddd-0000-4000-8000-000000000001').toString());
  assert.equal(registro.cargo, 'ADVOGADO');
  assert.equal(registro.verifiableCredential.credentialSubject.cargo, 'ADVOGADO');
  const agente = JSON.parse(c.ctx.estado.get('CRED:urn:uuid:dddddddd-0000-4000-8000-000000000002').toString());
  assert.ok(!('cargo' in agente));
  assert.equal(regras.cargoDaCredencial(lerCredencial(c, c.pessoas.delegado)), 'DELEGADO');
});

// ------------------------------------------------------------------------------------------------ cadastro e envio

test('MP cadastra e encaminha à Central; Juiz e Defesa recebem CC_CARGO_SEM_PERMISSAO (a mesma VC de perfil EXTERNO)', async () => {
  const c = await cenario();
  const { mp, externo: juiz, defesa, central } = c.pessoas;
  for (const pessoa of [juiz, defesa]) {
    await rejeitaCom(c.enviar(pessoa, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO }), 'CC_CARGO_SEM_PERMISSAO');
  }
  await c.enviar(mp, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO });
  for (const pessoa of [juiz, defesa]) await rejeitaCom(remeter(c, pessoa, central), 'CC_CARGO_SEM_PERMISSAO');
  await receber(c, central, await remeter(c, mp, central));
  assert.equal((await c.ativo()).estado, 'Recebido');
});

test('Agente coletor (COLETOR sem cargo) e Delegado cadastram; o cargo não restringe COLETA_REGISTRAR para o COLETOR', async () => {
  const c = await cenario();
  await coletar(c);
  const outro = await cenario();
  await outro.enviar(outro.pessoas.delegado, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO });
  assert.equal((await outro.ativo()).custodianDid, outro.pessoas.delegado.did);
});

test('Delegado e MP só enviam à Central de Custódia: ao Perito é CC_CARGO_SEM_PERMISSAO; o Agente coletor mantém o comportamento', async () => {
  for (const remetente of ['delegado', 'mp']) {
    const c = await cenario();
    const { central, perito } = c.pessoas;
    await c.enviar(c.pessoas[remetente], 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO });
    await rejeitaCom(remeter(c, c.pessoas[remetente], perito), 'CC_CARGO_SEM_PERMISSAO');
    assert.equal((await c.ativo()).estado, 'Coletado', 'a remessa negada não grava nada');
    await receber(c, central, await remeter(c, c.pessoas[remetente], central));
    assert.equal((await c.ativo()).estado, 'Recebido');
  }
  const c = await cenario();
  await coletar(c);
  await remeter(c, c.pessoas.coletor, c.pessoas.perito);
  assert.equal((await c.ativo()).estado, 'EmTransporte');
});

test('o destino de Delegado e MP é a VC do destinatário: destino sem perfil que recebe continua CC_DESTINO_INVALIDO', async () => {
  const c = await cenario();
  await c.enviar(c.pessoas.mp, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO });
  await rejeitaCom(remeter(c, c.pessoas.mp, c.pessoas.coletor), 'CC_DESTINO_INVALIDO');
});

// ------------------------------------------------------------------------------------------------ destinação

test('determinar: o Agente coletor (sem cargo), a Defesa e o MP nunca; Delegado só a devolução ao interessado; Juiz qualquer tipo', async () => {
  const c = await cenario();
  const { coletor, defesa, mp, delegado } = c.pessoas;
  await chegarAArmazenado(c);
  for (const pessoa of [coletor, defesa, mp]) {
    await rejeitaCom(determinar(c, pessoa, 'DEVOLUCAO_INTERESSADO'), 'CC_CARGO_SEM_PERMISSAO');
  }
  for (const tipo of ['DESCARTE', 'TRANSFERENCIA_DEFINITIVA', 'ANALISE_DESTRUTIVA', 'OUTROS', 'DEPOSITO', 'GUARDA_CONTRAPROVA']) {
    await rejeitaCom(determinar(c, delegado, tipo), 'CC_CARGO_SEM_PERMISSAO');
  }
  assert.ok(!('destinacaoDeterminada' in await c.ativo()));
  await determinar(c, delegado, 'DEVOLUCAO_INTERESSADO');
  assert.equal((await c.ativo()).destinacaoDeterminada.determinanteDid, delegado.did);
  const outro = await cenario();
  await chegarAArmazenado(outro);
  await determinar(outro, outro.pessoas.externo, 'DESCARTE');
  assert.equal((await outro.ativo()).destinacaoDeterminada.tipo, 'DESCARTE');
});

test('revogar: o Delegado só a própria; a do Juiz e a de outro Delegado são CC_CARGO_SEM_PERMISSAO; o Juiz revoga qualquer uma', async () => {
  const c = await cenario();
  const { delegado, outroDelegado, externo: juiz, coletor, mp } = c.pessoas;
  await chegarAArmazenado(c);

  const doJuiz = await determinar(c, juiz);
  await rejeitaCom(revogar(c, delegado, doJuiz), 'CC_CARGO_SEM_PERMISSAO');
  await revogar(c, juiz, doJuiz);

  const doDelegado = await determinar(c, delegado, 'DEVOLUCAO_INTERESSADO');
  await rejeitaCom(revogar(c, outroDelegado, doDelegado), 'CC_CARGO_SEM_PERMISSAO');
  for (const pessoa of [coletor, mp]) await rejeitaCom(revogar(c, pessoa, doDelegado), 'CC_CARGO_SEM_PERMISSAO');
  assert.ok((await c.ativo()).destinacaoDeterminada, 'a determinação segue pendente');
  await revogar(c, delegado, doDelegado);

  const outraDoDelegado = await determinar(c, delegado, 'DEVOLUCAO_INTERESSADO');
  await revogar(c, juiz, outraDoDelegado);
  assert.ok(!('destinacaoDeterminada' in await c.ativo()));
});

// ------------------------------------------------------------------------------------------------ lacre na entrada

test('lacre divergente na entrada inicial (remessa que saiu de Coletado): CC_LACRE_DIVERGENTE_NA_ENTRADA; só a recusa é possível', async () => {
  const c = await cenario();
  const { coletor, central } = c.pessoas;
  await coletar(c);
  const remessa = await remeter(c, coletor, central);
  await rejeitaCom(receber(c, central, remessa, false), 'CC_LACRE_DIVERGENTE_NA_ENTRADA');
  assert.equal((await c.ativo()).estado, 'EmTransporte', 'a recepção negada não grava nada');
  await c.enviar(central, 'REMESSA_RECUSAR', { remessaOperationId: remessa.operationId, justificativaHash: HASH_JUSTIFICATIVA });
  const ativo = await c.ativo();
  assert.deepEqual([ativo.estado, ativo.custodianDid], ['Coletado', coletor.did]);
});

test('lacre divergente DEPOIS da entrada (vindo de Recebido) segue como não conformidade: CustodiaComprometida', async () => {
  const c = await cenario();
  const { central, perito } = c.pessoas;
  await chegarARecebido(c);
  await receber(c, perito, await remeter(c, central, perito), false);
  assert.equal((await c.ativo()).estado, 'CustodiaComprometida');
});

// ------------------------------------------------------------------------------------------------ fail-closed e compatibilidade

test('VC legada (sem a claim e sem o campo cargo) nega o que depende de cargo e não afeta o que não depende', async () => {
  const c = await cenario();
  const { externo: juiz, mp } = c.pessoas;
  for (const pessoa of [juiz, mp]) tornarLegada(c, pessoa);
  assert.equal(regras.cargoDaCredencial(lerCredencial(c, mp)), null);
  await rejeitaCom(c.enviar(mp, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO }), 'CC_CARGO_SEM_PERMISSAO');
  await coletar(c); // o Agente coletor não depende de cargo
  await rejeitaCom(remeter(c, mp, c.pessoas.central), 'CC_CARGO_SEM_PERMISSAO');
  const armazenado = await cenario();
  await chegarAArmazenado(armazenado);
  for (const pessoa of [armazenado.pessoas.externo, armazenado.pessoas.delegado]) tornarLegada(armazenado, pessoa);
  await rejeitaCom(determinar(armazenado, armazenado.pessoas.externo), 'CC_CARGO_SEM_PERMISSAO');
  await rejeitaCom(determinar(armazenado, armazenado.pessoas.delegado, 'DEVOLUCAO_INTERESSADO'), 'CC_CARGO_SEM_PERMISSAO');
  // Limite conhecido: a VC antiga de um Delegado é indistinguível da do Agente coletor (COLETOR sem cargo) e perde só a restrição de destino.
  assert.equal(regras.cargoDaCredencial(lerCredencial(armazenado, armazenado.pessoas.delegado)), null);
});

test('VC antiga que já traz a claim `cargo` (sequência 3), mas sem a cópia no registro, é aceita', async () => {
  const c = await cenario();
  const { cargo, ...semCopia } = lerCredencial(c, c.pessoas.mp);
  assert.equal(cargo, 'MINISTERIO_PUBLICO');
  gravarCredencial(c, c.pessoas.mp, semCopia);
  assert.equal(regras.cargoDaCredencial(lerCredencial(c, c.pessoas.mp)), 'MINISTERIO_PUBLICO');
  await c.enviar(c.pessoas.mp, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO });
  assert.equal((await c.ativo()).estado, 'Coletado');
});

test('cargo incoerente com o perfil no registro (adulterado) é ignorado: nega, nunca concede', async () => {
  const c = await cenario();
  gravarCredencial(c, c.pessoas.coletor, { ...lerCredencial(c, c.pessoas.coletor), cargo: 'JUIZ' });
  assert.equal(regras.cargoDaCredencial(lerCredencial(c, c.pessoas.coletor)), null);
  await chegarAArmazenado(c);
  await rejeitaCom(determinar(c, c.pessoas.coletor), 'CC_CARGO_SEM_PERMISSAO');
});

test('reenvio idempotente devolve antes da checagem de política: mesma operação do MP volta o id mesmo com a VC legada', async () => {
  const c = await cenario();
  const operacao = await c.enviar(c.pessoas.mp, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO });
  tornarLegada(c, c.pessoas.mp);
  assert.equal(await c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(operacao)), operacao.operationId);
});

// ------------------------------------------------------------------------------------------------ guarda

test('guarda: DEPOSITO mantém Armazenado, grava guardaVigente e a destinação final depois leva a Descartado', async () => {
  const c = await cenario();
  const { central, externo: juiz } = c.pessoas;
  await chegarAArmazenado(c);
  const guarda = await determinar(c, juiz, 'DEPOSITO');
  await executar(c, guarda);
  let ativo = await c.ativo();
  assert.equal(ativo.estado, 'Armazenado');
  assert.equal(ativo.custodianDid, central.did);
  assert.ok(!('destinacaoDeterminada' in ativo) && !('destinacao' in ativo));
  assert.deepEqual(ativo.guardaVigente, {
    tipo: 'DEPOSITO', anexoSha256: HASH_DECISAO, determinanteDid: juiz.did, executorDid: central.did,
    determinacaoOperationId: guarda.operationId, encerramentoHash: HASH_ENCERRAMENTO,
  });

  const final = await determinar(c, juiz, 'DESCARTE');
  await executar(c, final);
  ativo = await c.ativo();
  assert.equal(ativo.estado, 'Descartado');
  assert.equal(ativo.destinacao.tipo, 'DESCARTE');
});

test('guarda: GUARDA_CONTRAPROVA só o Juiz determina, só a Central executa com Armazenado (RN16 vale) e não libera nova perícia', async () => {
  const c = await cenario();
  const { central, externo: juiz, perito } = c.pessoas;
  await chegarARecebido(c);
  const cedo = await determinar(c, juiz, 'GUARDA_CONTRAPROVA');
  await rejeitaCom(executar(c, cedo), 'CC_TRANSICAO_INVALIDA'); // Recebido: ainda não foi guardado
  await c.enviar(central, 'GUARDA_REGISTRAR', {});
  await executar(c, cedo);
  assert.equal((await c.ativo()).estado, 'Armazenado');
  // O vestígio em guarda não sai de Armazenado para perícia nem transporte: a decisão do coorientador segue pendente.
  await rejeitaCom(remeter(c, central, perito), 'CC_TRANSICAO_INVALIDA');
  await rejeitaCom(c.enviar(perito, 'PERICIA_INICIAR', { justificativaHash: HASH_JUSTIFICATIVA }), 'CC_NAO_E_CUSTODIANTE');
});

// ------------------------------------------------------------------------------------------------ espelhos

const REGRAS_JSON = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'regras-de-cargo.json'), 'utf8'));
const copiaModificavel = (valor) => JSON.parse(JSON.stringify(valor));

test('espelho: lib/regrasDeCargo.js coincide com backend/contracts/regras-de-cargo.json', () => {
  assert.deepEqual(copiaModificavel(regras.CARGOS_POR_PERFIL), REGRAS_JSON.cargosPorPerfil);
  assert.deepEqual(copiaModificavel(regras.CARGOS_POR_OPERACAO), REGRAS_JSON.cargosPorOperacao);
  assert.deepEqual([...regras.TIPOS_QUE_O_DELEGADO_DETERMINA], REGRAS_JSON.tiposQueODelegadoDetermina);
  assert.deepEqual([...regras.TIPOS_DE_GUARDA], REGRAS_JSON.tiposDeGuarda);
  assert.deepEqual(copiaModificavel(regras.PERFIS_DE_DESTINO_POR_CARGO_REMETENTE), REGRAS_JSON.perfisDeDestinoPorCargoRemetente);
});

test('as operações que dependem de cargo existem na política e os perfis da tabela estão no teto de cada uma', () => {
  for (const [operacao, porPerfil] of Object.entries(REGRAS_JSON.cargosPorOperacao)) {
    assert.ok(politica.OPERACOES[operacao], operacao);
    for (const [perfil, cargos] of Object.entries(porPerfil)) {
      assert.ok(politica.OPERACOES[operacao].perfis.includes(perfil), `${operacao}/${perfil}`);
      for (const cargo of cargos) assert.ok(REGRAS_JSON.cargosPorPerfil[perfil].validos.includes(cargo), `${operacao}/${cargo}`);
    }
  }
  for (const tipo of REGRAS_JSON.tiposDeGuarda) assert.ok(politica.TIPOS_DE_DESTINACAO_DETERMINAVEIS.includes(tipo), tipo);
  for (const tipo of REGRAS_JSON.tiposQueODelegadoDetermina) assert.ok(politica.TIPOS_DE_DESTINACAO_DETERMINAVEIS.includes(tipo), tipo);
});
