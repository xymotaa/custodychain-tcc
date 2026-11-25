// Autoria: Lucas Barros Mota (2026)
// Cargo por perfil (F1/F2): EXTERNO exige cargo (JUIZ, MINISTERIO_PUBLICO ou ADVOGADO, este com instituição OAB/DPE opcional);
// COLETOR admite o cargo DELEGADO; os demais perfis não têm cargo. A matrícula é opcional.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { comPilha, SENHA_INICIAL } = require('../suporte-teste/cenarioDeVestigios');
const { cargoParaPerfil, ROTULO_DO_CARGO } = require('../src/domain/cargos');
const { sujeitoAVinculo } = require('../src/domain/escopoDeAcesso');

test('domínio: cargo por perfil, instituição só para a defesa e rótulos', () => {
  assert.deepEqual(cargoParaPerfil('EXTERNO', 'JUIZ'), { cargo: 'JUIZ', instituicao: null });
  assert.deepEqual(cargoParaPerfil('EXTERNO', 'ADVOGADO', 'DPE'), { cargo: 'ADVOGADO', instituicao: 'DPE' });
  assert.deepEqual(cargoParaPerfil('EXTERNO', 'ADVOGADO', ''), { cargo: 'ADVOGADO', instituicao: null });
  assert.deepEqual(cargoParaPerfil('COLETOR'), { cargo: null, instituicao: null }, 'o Agente coletor não tem cargo');
  assert.deepEqual(cargoParaPerfil('COLETOR', 'DELEGADO'), { cargo: 'DELEGADO', instituicao: null });
  for (const perfil of ['ADMIN', 'CUSTODIA', 'PERITO']) assert.deepEqual(cargoParaPerfil(perfil), { cargo: null, instituicao: null });
  const invalidos = [
    ['EXTERNO', undefined], ['EXTERNO', 'DELEGADO'], ['EXTERNO', 'INVENTADO'], ['EXTERNO', 'JUIZ', 'OAB'], ['EXTERNO', 'MINISTERIO_PUBLICO', 'DPE'],
    ['EXTERNO', 'ADVOGADO', 'CRM'], ['COLETOR', 'JUIZ'], ['COLETOR', 'ADVOGADO'], ['COLETOR', 'DELEGADO', 'OAB'], ['PERITO', 'DELEGADO'], ['ADMIN', 'JUIZ'], ['CUSTODIA', undefined, 'OAB'],
  ];
  for (const [perfil, cargo, instituicao] of invalidos) assert.ok(cargoParaPerfil(perfil, cargo, instituicao).erro, `${perfil} ${cargo} ${instituicao}`);
  assert.deepEqual(ROTULO_DO_CARGO, { JUIZ: 'Magistrado (juiz)', MINISTERIO_PUBLICO: 'Ministério Público', ADVOGADO: 'Defesa', DELEGADO: 'Delegado' });
});

test('domínio: só EXTERNO e COLETOR com cargo DELEGADO são sujeitos a vínculo', () => {
  assert.equal(sujeitoAVinculo({ perfilCodigo: 'EXTERNO', cargo: 'JUIZ' }), true);
  assert.equal(sujeitoAVinculo({ perfilCodigo: 'EXTERNO', cargo: 'ADVOGADO' }), true);
  assert.equal(sujeitoAVinculo({ perfilCodigo: 'COLETOR', cargo: 'DELEGADO' }), true);
  for (const perfilCodigo of ['COLETOR', 'ADMIN', 'CUSTODIA', 'PERITO']) assert.equal(sujeitoAVinculo({ perfilCodigo }), false, perfilCodigo);
  assert.equal(sujeitoAVinculo(undefined), false);
});

test('POST /api/usuarios: cargo por perfil, instituição e matrícula; a lista e a sessão devolvem o cargo', async () => {
  await comPilha({}, async (api) => {
    const admin = await api.cookieDeEntrada();
    let numero = 0;
    const criar = (corpo) => api.chamar('POST', '/api/usuarios', { corpo: { nome: 'Pessoa Teste', senha: SENHA_INICIAL, login: `pessoa-${(numero += 1)}`, ...corpo }, cookie: admin });
    const aceitos = [
      { perfil: 'coletor', cargo: 'DELEGADO', matricula: ' 12345 ' }, { perfil: 'coletor' }, { perfil: 'externo', cargo: 'JUIZ' },
      { perfil: 'externo', cargo: 'MINISTERIO_PUBLICO' }, { perfil: 'externo', cargo: 'ADVOGADO' }, { perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'OAB' },
      { perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'DPE', matricula: 'OAB-PA 999' }, { perfil: 'perito' },
    ];
    for (const corpo of aceitos) {
      const resposta = await criar(corpo);
      assert.equal(resposta.status, 202, `${JSON.stringify(corpo)}: ${resposta.texto}`);
      await api.drenar();
    }
    const recusados = [
      { perfil: 'externo' }, { perfil: 'externo', cargo: 'DELEGADO' }, { perfil: 'externo', cargo: 'JUIZ', instituicao: 'OAB' }, { perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'XYZ' },
      { perfil: 'coletor', cargo: 'JUIZ' }, { perfil: 'coletor', cargo: 'DELEGADO', instituicao: 'OAB' }, { perfil: 'perito', cargo: 'DELEGADO' }, { perfil: 'central', cargo: 'JUIZ' },
      { perfil: 'administrador', instituicao: 'OAB' }, { perfil: 'coletor', cargo: 'DELEGADO', matricula: 'm'.repeat(31) }, { perfil: 'coletor', matricula: 42 },
    ];
    for (const corpo of recusados) {
      const resposta = await criar(corpo);
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [400, 'REQUISICAO_INVALIDA'], JSON.stringify(corpo));
    }
    assert.equal(api.repositorio.usuarios.size, 1 + aceitos.length, 'nenhum pedido inválido criou usuário');

    const lista = (await api.chamar('GET', '/api/usuarios', { cookie: admin })).corpo.usuarios;
    const por = (login) => lista.find((u) => u.login === login);
    assert.deepEqual([por('pessoa-1').perfil, por('pessoa-1').cargo, por('pessoa-1').matricula], ['coletor', 'DELEGADO', '12345']);
    assert.equal('cargo' in por('pessoa-2'), false, 'o Agente coletor não tem cargo');
    assert.deepEqual([por('pessoa-7').cargo, por('pessoa-7').instituicao, por('pessoa-7').matricula], ['ADVOGADO', 'DPE', 'OAB-PA 999']);
    assert.equal('instituicao' in por('pessoa-3'), false);

    const entrada = await api.chamar('POST', '/api/sessao', { corpo: { login: 'pessoa-7', senha: SENHA_INICIAL } });
    assert.deepEqual([entrada.corpo.usuario.cargo, entrada.corpo.usuario.instituicao], ['ADVOGADO', 'DPE']);
  });
});

test('retomada de um usuário GERADO exige o mesmo cargo e a mesma instituição', async () => {
  await comPilha({}, async (api) => {
    const admin = await api.cookieDeEntrada();
    const corpo = { nome: 'Defensora', senha: SENHA_INICIAL, login: 'defensora', perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'DPE' };
    assert.equal((await api.chamar('POST', '/api/usuarios', { corpo, cookie: admin })).status, 202);
    // O usuário já existe (GERADO até a outbox confirmar): outro cargo ou instituição com o mesmo login é conflito.
    for (const outro of [{ instituicao: 'OAB' }, { instituicao: undefined }]) {
      const resposta = await api.chamar('POST', '/api/usuarios', { corpo: { ...corpo, ...outro }, cookie: admin });
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [409, 'LOGIN_EM_USO'], JSON.stringify(outro));
    }
  });
});
