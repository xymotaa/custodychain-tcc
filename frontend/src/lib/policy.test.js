// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERFIS as P, CARGOS as C, menuDoPerfil, pode, podeUsuario, pendenciasDoPerfil, podeDecidirDestinacao, podeRevogarDestinacao, rotuloDoUsuario, sujeitoAVinculo,
  permiteRota, ROTAS, ACOES_POR_CARGO, perfisDeDestinoDe, TIPOS_QUE_O_DELEGADO_DETERMINA, decisaoDeDestinacao, destinacaoAutorizada,
} from './policy.js';
import { vestigiosQueCasam } from './data/pesquisa.js';

const caminhos = (perfil, cargo) => menuDoPerfil({ perfil, ...(cargo ? { cargo } : {}) }).map((i) => i.caminho);
const usuario = (perfil, cargo, id = `u-${perfil}`) => ({ id, perfil, ...(cargo ? { cargo } : {}) });

// As definições de pendência do perfil aplicadas a uma lista de vestígios (o servidor e o mock contam com os mesmos filtros).
const pendenciasDoUsuario = (quem, vestigios) => pendenciasDoPerfil(quem).map(({ rotulo, caminho, filtros }) => ({
  rotulo, caminho, vestigios: vestigiosQueCasam(vestigios, filtros, { usuarioId: quem.id, hashesDoVestigio: () => [] }),
}));

test('matriz de permissões do doc', () => {
  assert.equal(pode(P.COLETOR, 'cadastrar'), true);
  assert.equal(pode(P.PERITO, 'cadastrar'), false);
  assert.equal(pode(P.PERITO, 'emitirLaudo'), true);
  assert.equal(pode(P.CENTRAL, 'emitirLaudo'), false);
  assert.equal(pode(P.CENTRAL, 'armazenar'), true);
  assert.equal(pode(P.EXTERNO, 'autorizarDestinacao'), true);
  assert.equal(pode(P.ADMINISTRADOR, 'autorizarDestinacao'), false, 'o administrador não decide destinação');
  assert.equal(pode(P.COLETOR, 'receber'), false);
  assert.equal(pode(P.PERITO, 'movimentar'), true, 'D2: o Perito devolve à Central depois da perícia');
  assert.equal(pode(P.EXTERNO, 'movimentar'), true, 'teto do perfil: o Ministério Público encaminha; o cargo decide em podeUsuario');
  assert.equal(pode(P.ADMINISTRADOR, 'gerirUsuarios'), true);
});

test('ninguém tem ação de excluir ou alterar registros', () => {
  assert.equal(pode(P.ADMINISTRADOR, 'excluir'), false);
  assert.equal(pode(P.ADMINISTRADOR, 'alterar'), false);
});

test('menu varia por perfil', () => {
  assert.deepEqual(caminhos(P.COLETOR), ['/painel', '/vestigios/novo', '/movimentacoes']);
  assert.ok(caminhos(P.ADMINISTRADOR).includes('/usuarios'));
  assert.ok(!caminhos(P.EXTERNO).includes('/usuarios'));
  assert.ok(caminhos(P.PERITO).includes('/recebimento'));
  assert.ok(caminhos(P.PERITO).includes('/movimentacoes'));
});

test('ações do vestígio dependem de perfil, estado e responsável', async () => {
  const { acoesDoVestigio } = await import('./policy.js');
  const emPericia = { estado: 'EmPericia', responsavelId: 'u-perito' };
  assert.deepEqual(acoesDoVestigio(P.PERITO, 'u-perito', emPericia), [], 'o laudo saiu da T-11 (agora é a T-09)');
  assert.deepEqual(acoesDoVestigio(P.CENTRAL, 'u-central', { estado: 'Recebido', responsavelId: 'u-central' }), ['armazenar']);
  assert.deepEqual(acoesDoVestigio(P.EXTERNO, 'u-externo', { estado: 'Armazenado', responsavelId: 'u-central' }), [], 'a destinação tem tela própria (T-07)');
});

test('destinação em três atos: o teto de quem determina é Coletor (Delegado) e Externo; só a Central executa; o Arquivo é de quem verifica', () => {
  assert.deepEqual(['autorizarDestinacao', 'executarDestinacao', 'consultarArquivo'].map((acao) => [acao, Object.values(P).filter((p) => pode(p, acao)).sort()]), [
    ['autorizarDestinacao', [P.COLETOR, P.EXTERNO].sort()],
    ['executarDestinacao', [P.CENTRAL]],
    ['consultarArquivo', [P.ADMINISTRADOR, P.CENTRAL, P.PERITO, P.EXTERNO].sort()],
  ]);
  assert.equal(pode(P.CENTRAL, 'solicitarDestinacao'), false, 'o fluxo antigo saiu da matriz');
});

test('Ministério Público cadastra e encaminha; juiz e defesa não (o teto do Externo só vale com o cargo)', () => {
  for (const acao of ['cadastrar', 'movimentar']) {
    assert.equal(podeUsuario(usuario(P.EXTERNO, C.MINISTERIO_PUBLICO), acao), true, `MP ${acao}`);
    for (const cargo of [C.JUIZ, C.ADVOGADO]) assert.equal(podeUsuario(usuario(P.EXTERNO, cargo), acao), false, `${cargo} ${acao}`);
  }
  assert.ok(menuDoPerfil(usuario(P.EXTERNO, C.MINISTERIO_PUBLICO)).some((i) => i.caminho === '/vestigios/novo'));
  assert.ok(!menuDoPerfil(usuario(P.EXTERNO, C.JUIZ)).some((i) => i.caminho === '/vestigios/novo'));
});

test('menu: Arquivo e Destinação aparecem só para quem tem alguma das ações da tela', () => {
  assert.deepEqual(caminhos(P.CENTRAL).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo', '/destinacao']);
  assert.deepEqual(caminhos(P.EXTERNO).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo', '/destinacao']);
  assert.deepEqual(caminhos(P.PERITO).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo']);
  assert.deepEqual(caminhos(P.COLETOR).filter((c) => ['/arquivo', '/destinacao'].includes(c)), [], 'o Agente coletor (sem cargo) não vê nem Arquivo nem Destinação');
  assert.deepEqual(caminhos(P.COLETOR, C.DELEGADO).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo', '/destinacao'], 'o Delegado vê as duas');
});

test('painel: a Central vê as destinações autorizadas para executar, só as dos vestígios sob a sua custódia', () => {
  const determinada = { situacao: 'DETERMINADA', fluxo: 'DETERMINACAO', tipo: 'DESCARTE', determinante: { id: 'u-externo' } };
  const vestigios = [
    { id: 'v1', estado: 'Armazenado', responsavelId: 'u-central', destinacao: determinada },
    { id: 'v2', estado: 'Armazenado', responsavelId: 'outra-central', destinacao: determinada },
    { id: 'v3', estado: 'Armazenado', responsavelId: 'u-central', destinacao: null },
  ];
  const pendencia = pendenciasDoUsuario(usuario(P.CENTRAL), vestigios).find((p) => p.rotulo === 'Destinações autorizadas para executar');
  assert.deepEqual(pendencia.vestigios.map((v) => v.id), ['v1']);
  assert.equal(pendencia.caminho, '/destinacao');
  assert.equal(destinacaoAutorizada(vestigios[0]), true);
  assert.equal(destinacaoAutorizada(vestigios[2]), false);
  assert.equal(destinacaoAutorizada({ destinacao: { fluxo: 'SOLICITACAO', situacao: 'SOLICITADA' } }), false, 'o fluxo antigo não é "autorizada"');
});

test('cargos: só o Externo (qualquer cargo) e o Delegado são sujeitos a vínculo', () => {
  assert.equal(sujeitoAVinculo(usuario(P.EXTERNO, C.JUIZ)), true);
  assert.equal(sujeitoAVinculo(usuario(P.EXTERNO, C.ADVOGADO)), true);
  assert.equal(sujeitoAVinculo(usuario(P.COLETOR, C.DELEGADO)), true);
  for (const perfil of [P.ADMINISTRADOR, P.CENTRAL, P.PERITO, P.COLETOR]) assert.equal(sujeitoAVinculo(usuario(perfil)), false, perfil);
});

test('Delegado: cadastra e movimenta (é Coletor), consulta, verifica e gera relatório; o Agente coletor não consulta', () => {
  const delegado = usuario(P.COLETOR, C.DELEGADO);
  const agente = usuario(P.COLETOR);
  for (const acao of ['cadastrar', 'movimentar', 'consultarArquivo', 'verificar', 'gerarRelatorio', 'autorizarDestinacao']) assert.equal(podeUsuario(delegado, acao), true, acao);
  for (const acao of ['consultarArquivo', 'verificar', 'gerarRelatorio', 'autorizarDestinacao']) assert.equal(podeUsuario(agente, acao), false, acao);
  assert.deepEqual(ACOES_POR_CARGO.DELEGADO, ['consultarArquivo', 'verificar', 'gerarRelatorio']);
  const rota = ROTAS.find((r) => r.caminho === '/relatorios');
  assert.equal(permiteRota(rota, delegado), true);
  assert.equal(permiteRota(rota, agente), false);
});

test('decisão de destinação: juiz determina tudo; delegado só devolução ao interessado e só em inquérito; MP, defesa e agente nunca', () => {
  const v = (procedimentoTipo, tipo) => ({ procedimentoTipo, destinacao: { tipo } });
  const juiz = usuario(P.EXTERNO, C.JUIZ);
  const delegado = usuario(P.COLETOR, C.DELEGADO);
  for (const procedimento of ['PROCESSO', 'INQUERITO']) {
    for (const tipo of ['DESCARTE', 'OUTROS', 'DEVOLUCAO_INTERESSADO']) assert.equal(podeDecidirDestinacao(juiz, v(procedimento, tipo)), true, `${procedimento} ${tipo}`);
  }
  assert.deepEqual(TIPOS_QUE_O_DELEGADO_DETERMINA, ['DEVOLUCAO_INTERESSADO']);
  assert.equal(podeDecidirDestinacao(delegado, v('INQUERITO', 'DEVOLUCAO_INTERESSADO')), true);
  assert.equal(podeDecidirDestinacao(delegado, v('INQUERITO', 'DESCARTE')), false);
  assert.equal(podeDecidirDestinacao(delegado, v('PROCESSO', 'DEVOLUCAO_INTERESSADO')), false);
  for (const sem of [usuario(P.EXTERNO, C.MINISTERIO_PUBLICO), usuario(P.EXTERNO, C.ADVOGADO), usuario(P.COLETOR), usuario(P.ADMINISTRADOR), usuario(P.CENTRAL)]) {
    assert.equal(podeDecidirDestinacao(sem, v('INQUERITO', 'DEVOLUCAO_INTERESSADO')), false, `${sem.perfil} ${sem.cargo}`);
  }
});

test('revogação: o juiz revoga qualquer determinação; o delegado só a própria e nunca a do juiz; MP, defesa e agente nunca', () => {
  const juiz = usuario(P.EXTERNO, C.JUIZ, 'u-juiz');
  const delegado = usuario(P.COLETOR, C.DELEGADO, 'u-delegado');
  const outroDelegado = usuario(P.COLETOR, C.DELEGADO, 'u-outro');
  const determinadaPor = (determinante) => ({ procedimentoTipo: 'INQUERITO', destinacao: { tipo: 'DEVOLUCAO_INTERESSADO', determinante } });
  const doJuiz = determinadaPor({ id: 'u-juiz', cargo: C.JUIZ });
  const doDelegado = determinadaPor({ id: 'u-delegado', cargo: C.DELEGADO });
  assert.equal(podeRevogarDestinacao(juiz, doDelegado), true);
  assert.equal(podeRevogarDestinacao(juiz, doJuiz), true);
  assert.equal(podeRevogarDestinacao(delegado, doDelegado), true);
  assert.equal(podeRevogarDestinacao(delegado, doJuiz), false);
  assert.equal(podeRevogarDestinacao(outroDelegado, doDelegado), false);
  for (const sem of [usuario(P.EXTERNO, C.MINISTERIO_PUBLICO, 'u-juiz'), usuario(P.EXTERNO, C.ADVOGADO), usuario(P.COLETOR, undefined, 'u-delegado'), usuario(P.CENTRAL)]) {
    assert.equal(podeRevogarDestinacao(sem, doJuiz), false, `${sem.perfil} ${sem.cargo}`);
  }
});

test('painel: o MP encaminha o que cadastrou; o rótulo do usuário mostra o cargo', () => {
  const coletados = [{ id: 'v1', estado: 'Coletado', responsavelId: 'u-mp' }];
  const doMp = pendenciasDoUsuario(usuario(P.EXTERNO, C.MINISTERIO_PUBLICO, 'u-mp'), coletados).find((p) => p.rotulo === 'Coletados para transferir');
  assert.equal(doMp.vestigios.length, 1);
  assert.equal(pendenciasDoUsuario(usuario(P.EXTERNO, C.JUIZ, 'u-mp'), coletados).some((p) => p.rotulo === 'Coletados para transferir'), false);
  assert.equal(rotuloDoUsuario({ perfil: P.EXTERNO, cargo: 'JUIZ' }), 'Órgão externo · Magistrado (juiz)');
  assert.equal(rotuloDoUsuario({ perfil: P.COLETOR, cargo: 'DELEGADO' }), 'Agente Coletor · Delegado');
  assert.equal(rotuloDoUsuario({ perfil: P.PERITO }), 'Perito');
});

test('PIC e notícia de fato (procedimentos do MP) não são "inquérito": o delegado não determina neles; o juiz determina', () => {
  const delegado = usuario(P.COLETOR, C.DELEGADO);
  for (const procedimento of ['PIC', 'NOTICIA_DE_FATO', 'PROCESSO']) {
    assert.equal(decisaoDeDestinacao(delegado, procedimento, 'DEVOLUCAO_INTERESSADO').permitido, false, procedimento);
    assert.equal(decisaoDeDestinacao(usuario(P.EXTERNO, C.JUIZ), procedimento, 'DESCARTE').permitido, true, procedimento);
    assert.equal(decisaoDeDestinacao(usuario(P.EXTERNO, C.MINISTERIO_PUBLICO), procedimento, 'DEVOLUCAO_INTERESSADO').permitido, false, procedimento);
  }
});

test('T-09: ações da perícia por estado; só o responsável, e só o Perito', async () => {
  const { acoesDaPericia } = await import('./policy.js');
  const de = (estado) => ({ estado, responsavelId: 'u-perito' });
  assert.deepEqual(acoesDaPericia(P.PERITO, 'u-perito', de('Recebido')), ['iniciarPericia']);
  assert.deepEqual(acoesDaPericia(P.PERITO, 'u-perito', de('CustodiaComprometida')), ['iniciarPericia'], 'R-06: o item de custódia comprometida também é periciado');
  assert.deepEqual(acoesDaPericia(P.PERITO, 'u-perito', de('EmPericia')), ['emitirLaudo']);
  assert.deepEqual(acoesDaPericia(P.PERITO, 'u-perito', { ...de('Periciado'), lacreRompido: true }), ['emitirLaudo', 'resselar'], 'R1: rompido, só resselar');
  assert.deepEqual(acoesDaPericia(P.PERITO, 'u-perito', { ...de('Periciado'), lacreRompido: false }), ['emitirLaudo', 'devolver'], 'resselado: nova versão e devolução');
  assert.deepEqual(acoesDaPericia(P.PERITO, 'outro', de('Recebido')), []);
  assert.deepEqual(acoesDaPericia(P.CENTRAL, 'u-perito', de('Recebido')), []);
});

test('T-09: a rota /pericia é do Perito e aparece no menu dele; as pendências apontam para ela', () => {
  assert.ok(caminhos(P.PERITO).includes('/pericia'));
  for (const outro of [P.COLETOR, P.CENTRAL, P.ADMINISTRADOR, P.EXTERNO]) assert.ok(!caminhos(outro).includes('/pericia'), outro);
  const vestigios = [{ id: 'v1', estado: 'Recebido', responsavelId: 'u-perito' }, { id: 'v2', estado: 'Periciado', responsavelId: 'u-perito' }];
  const pendencias = pendenciasDoUsuario(usuario(P.PERITO, undefined, 'u-perito'), vestigios);
  assert.deepEqual(pendencias.filter((p) => p.vestigios.length).map((p) => p.caminho), ['/pericia', '/pericia']);
});

test('T-08: relatórios para Admin, Central, Perito e Externo; o Coletor não os vê', () => {
  assert.deepEqual(Object.values(P).filter((p) => pode(p, 'gerarRelatorio')).sort(), [P.ADMINISTRADOR, P.CENTRAL, P.PERITO, P.EXTERNO].sort());
  for (const perfil of [P.ADMINISTRADOR, P.CENTRAL, P.PERITO, P.EXTERNO]) assert.ok(caminhos(perfil).includes('/relatorios'), perfil);
  assert.ok(!caminhos(P.COLETOR).includes('/relatorios'));
});

test('Delegado > Transporte > Custódia: Delegado e MP só enviam à Central; os demais, a quem recebe', () => {
  assert.deepEqual(perfisDeDestinoDe({ perfil: P.COLETOR, cargo: C.DELEGADO }), [P.CENTRAL]);
  assert.deepEqual(perfisDeDestinoDe({ perfil: P.EXTERNO, cargo: C.MINISTERIO_PUBLICO }), [P.CENTRAL]);
  assert.deepEqual(perfisDeDestinoDe({ perfil: P.COLETOR }), [P.CENTRAL, P.PERITO]);
  assert.deepEqual(perfisDeDestinoDe({ perfil: P.PERITO }), [P.CENTRAL, P.PERITO]);
});

test('R-06: a T-09 trabalha também o item de custódia comprometida', async () => {
  const { ESTADOS_DA_PERICIA } = await import('./policy.js');
  assert.ok(ESTADOS_DA_PERICIA.includes('CustodiaComprometida'));
});

test('painel: pendências declarativas por perfil; o Perito conta a custódia comprometida como aguardando perícia (R-06)', async () => {
  const { pendenciasDoPerfil } = await import('./policy.js');
  const codigos = (u) => pendenciasDoPerfil(u).map((p) => p.codigo);
  assert.deepEqual(codigos(usuario(P.CENTRAL)), ['EM_TRANSITO_PARA_MIM', 'PRONTOS_PARA_ARMAZENAR', 'DESTINACOES_PARA_EXECUTAR', 'COLETADOS_PARA_TRANSFERIR']);
  assert.deepEqual(codigos(usuario(P.EXTERNO, C.JUIZ)), ['CUSTODIA_COMPROMETIDA']);
  assert.deepEqual(codigos(usuario(P.EXTERNO, C.MINISTERIO_PUBLICO)), ['CUSTODIA_COMPROMETIDA', 'COLETADOS_PARA_TRANSFERIR']);
  assert.deepEqual(codigos(usuario(P.COLETOR, C.DELEGADO)), ['COLETADOS_PARA_TRANSFERIR']);
  assert.deepEqual(codigos(usuario(P.ADMINISTRADOR)), ['CUSTODIA_COMPROMETIDA']);
  const comprometido = [{ id: 'v1', estado: 'CustodiaComprometida', responsavelId: 'u-perito' }];
  const aguardando = pendenciasDoUsuario(usuario(P.PERITO, undefined, 'u-perito'), comprometido).find((p) => p.rotulo === 'Aguardando perícia');
  assert.deepEqual(aguardando.vestigios.map((v) => v.id), ['v1']);
});
