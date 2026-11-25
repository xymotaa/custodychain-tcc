// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERFIS as P, CARGOS as C, menuDoPerfil, pode, podeUsuario, pendenciasDoUsuario, podeDecidirDestinacao, rotuloDoUsuario, sujeitoAVinculo,
  permiteRota, ROTAS, ACOES_POR_CARGO, TIPOS_QUE_O_DELEGADO_DETERMINA,
} from './policy.js';

const caminhos = (perfil, cargo) => menuDoPerfil({ perfil, ...(cargo ? { cargo } : {}) }).map((i) => i.caminho);
const usuario = (perfil, cargo, id = `u-${perfil}`) => ({ id, perfil, ...(cargo ? { cargo } : {}) });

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
  assert.equal(pode(P.EXTERNO, 'movimentar'), false);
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

test('D3: a Central solicita; o teto de quem autoriza é Coletor (Delegado) e Externo; o Arquivo é de quem verifica', () => {
  assert.deepEqual(['solicitarDestinacao', 'autorizarDestinacao', 'consultarArquivo'].map((acao) => [acao, Object.values(P).filter((p) => pode(p, acao)).sort()]), [
    ['solicitarDestinacao', [P.CENTRAL]],
    ['autorizarDestinacao', [P.COLETOR, P.EXTERNO].sort()],
    ['consultarArquivo', [P.ADMINISTRADOR, P.CENTRAL, P.PERITO, P.EXTERNO].sort()],
  ]);
});

test('menu: Arquivo e Destinação aparecem só para quem tem alguma das ações da tela', () => {
  assert.deepEqual(caminhos(P.CENTRAL).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo', '/destinacao']);
  assert.deepEqual(caminhos(P.EXTERNO).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo', '/destinacao']);
  assert.deepEqual(caminhos(P.PERITO).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo']);
  assert.deepEqual(caminhos(P.COLETOR).filter((c) => ['/arquivo', '/destinacao'].includes(c)), [], 'o Agente coletor (sem cargo) não vê nem Arquivo nem Destinação');
  assert.deepEqual(caminhos(P.COLETOR, C.DELEGADO).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo', '/destinacao'], 'o Delegado vê as duas');
});

test('painel: solicitação de destinação aguarda resposta de quem não a pediu', () => {
  const vestigios = [{ id: 'v1', estado: 'Armazenado', responsavelId: 'u-central', procedimentoTipo: 'PROCESSO', destinacao: { situacao: 'SOLICITADA', tipo: 'DESCARTE', solicitanteId: 'u-central' } }];
  const doExterno = pendenciasDoUsuario(usuario(P.EXTERNO, C.JUIZ), vestigios).find((p) => p.rotulo === 'Destinação aguardando resposta');
  assert.equal(doExterno.vestigios.length, 1);
  assert.equal(doExterno.caminho, '/destinacao');
  assert.equal(pendenciasDoUsuario(usuario(P.CENTRAL), vestigios).find((p) => p.rotulo === 'Armazenados para destinar').vestigios.length, 0);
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

test('decisão de destinação: juiz decide tudo; delegado só devolução ao interessado e só em inquérito; MP, defesa e agente nunca', () => {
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

test('painel: a pendência de destinação só aparece onde o usuário pode decidir; o rótulo mostra o cargo', () => {
  const rotulo = 'Destinação aguardando resposta';
  const solicitada = (procedimentoTipo, tipo) => ({ id: 'v1', estado: 'Armazenado', responsavelId: 'u-central', procedimentoTipo, destinacao: { situacao: 'SOLICITADA', tipo, solicitanteId: 'u-central' } });
  const tem = (u, vestigios) => pendenciasDoUsuario(u, vestigios).some((p) => p.rotulo === rotulo);
  assert.equal(tem(usuario(P.EXTERNO, C.ADVOGADO), [solicitada('PROCESSO', 'DESCARTE')]), false);
  assert.equal(tem(usuario(P.EXTERNO, C.MINISTERIO_PUBLICO), [solicitada('PROCESSO', 'DESCARTE')]), false);
  assert.equal(tem(usuario(P.ADMINISTRADOR), [solicitada('PROCESSO', 'DESCARTE')]), false);
  assert.equal(tem(usuario(P.COLETOR, C.DELEGADO), [solicitada('INQUERITO', 'DEVOLUCAO_INTERESSADO')]), true);
  assert.equal(tem(usuario(P.COLETOR, C.DELEGADO), [solicitada('INQUERITO', 'DESCARTE')]), false);
  assert.equal(tem(usuario(P.COLETOR), [solicitada('INQUERITO', 'DEVOLUCAO_INTERESSADO')]), false);
  assert.equal(rotuloDoUsuario({ perfil: P.EXTERNO, cargo: 'JUIZ' }), 'Órgão externo · Magistrado (juiz)');
  assert.equal(rotuloDoUsuario({ perfil: P.COLETOR, cargo: 'DELEGADO' }), 'Agente Coletor · Delegado');
  assert.equal(rotuloDoUsuario({ perfil: P.PERITO }), 'Perito');
});

test('T-09: ações da perícia por estado; só o responsável, e só o Perito', async () => {
  const { acoesDaPericia } = await import('./policy.js');
  const de = (estado) => ({ estado, responsavelId: 'u-perito' });
  assert.deepEqual(acoesDaPericia(P.PERITO, 'u-perito', de('Recebido')), ['iniciarPericia']);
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
