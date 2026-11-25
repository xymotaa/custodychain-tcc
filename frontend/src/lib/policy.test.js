// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERFIS as P, menuDoPerfil, pode, pendenciasDoPerfil, podeResponderDestinacao, rotuloDoUsuario } from './policy.js';

const caminhos = (perfil) => menuDoPerfil(perfil).map((i) => i.caminho);

test('matriz de permissões do doc', () => {
  assert.equal(pode(P.COLETOR, 'cadastrar'), true);
  assert.equal(pode(P.PERITO, 'cadastrar'), false);
  assert.equal(pode(P.PERITO, 'emitirLaudo'), true);
  assert.equal(pode(P.CENTRAL, 'emitirLaudo'), false);
  assert.equal(pode(P.CENTRAL, 'armazenar'), true);
  assert.equal(pode(P.EXTERNO, 'autorizarDestinacao'), true);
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

test('D3: a Central solicita e Admin e Externo (e só eles) autorizam; o Arquivo é de quem verifica', () => {
  assert.deepEqual(['solicitarDestinacao', 'autorizarDestinacao', 'consultarArquivo'].map((acao) => [acao, Object.values(P).filter((p) => pode(p, acao)).sort()]), [
    ['solicitarDestinacao', [P.CENTRAL]],
    ['autorizarDestinacao', [P.EXTERNO]],
    ['consultarArquivo', [P.ADMINISTRADOR, P.CENTRAL, P.PERITO, P.EXTERNO].sort()],
  ]);
});

test('menu: Arquivo e Destinação aparecem só para quem tem alguma das ações da tela', () => {
  assert.deepEqual(caminhos(P.CENTRAL).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo', '/destinacao']);
  assert.deepEqual(caminhos(P.EXTERNO).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo', '/destinacao']);
  assert.deepEqual(caminhos(P.PERITO).filter((c) => ['/arquivo', '/destinacao'].includes(c)), ['/arquivo']);
  assert.deepEqual(caminhos(P.COLETOR).filter((c) => ['/arquivo', '/destinacao'].includes(c)), []);
});

test('painel: solicitação de destinação aguarda resposta de quem não a pediu', () => {
  const vestigios = [{ id: 'v1', estado: 'Armazenado', responsavelId: 'u-central', destinacao: { situacao: 'SOLICITADA', solicitanteId: 'u-central' } }];
  const doExterno = pendenciasDoPerfil(P.EXTERNO, 'u-externo', vestigios, 'JUIZ').find((p) => p.rotulo === 'Destinação aguardando resposta');
  assert.equal(doExterno.vestigios.length, 1);
  assert.equal(doExterno.caminho, '/destinacao');
  assert.equal(pendenciasDoPerfil(P.CENTRAL, 'u-central', vestigios).find((p) => p.rotulo === 'Armazenados para destinar').vestigios.length, 0);
});

test('B2: só o Externo com cargo de juiz responde à destinação; o painel só avisa o juiz; o rótulo mostra o cargo', () => {
  assert.equal(podeResponderDestinacao({ perfil: P.EXTERNO, cargo: 'JUIZ' }), true);
  for (const cargo of ['MINISTERIO_PUBLICO', 'ADVOGADO', undefined]) assert.equal(podeResponderDestinacao({ perfil: P.EXTERNO, cargo }), false, String(cargo));
  assert.equal(podeResponderDestinacao({ perfil: P.ADMINISTRADOR, cargo: 'JUIZ' }), false, 'o administrador nunca decide');
  const vestigios = [{ id: 'v1', estado: 'Armazenado', responsavelId: 'u-central', destinacao: { situacao: 'SOLICITADA', solicitanteId: 'u-central' } }];
  const rotulo = 'Destinação aguardando resposta';
  assert.equal(pendenciasDoPerfil(P.EXTERNO, 'u-ext', vestigios, 'ADVOGADO').some((p) => p.rotulo === rotulo), false);
  assert.equal(pendenciasDoPerfil(P.ADMINISTRADOR, 'u-adm', vestigios).some((p) => p.rotulo === rotulo), false);
  assert.equal(rotuloDoUsuario({ perfil: P.EXTERNO, cargo: 'JUIZ' }), 'Órgão externo · Juiz');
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
  const pendencias = pendenciasDoPerfil(P.PERITO, 'u-perito', vestigios);
  assert.deepEqual(pendencias.filter((p) => p.vestigios.length).map((p) => p.caminho), ['/pericia', '/pericia']);
});

test('T-08: relatórios para Admin, Central, Perito e Externo; o Coletor não os vê', () => {
  assert.deepEqual(Object.values(P).filter((p) => pode(p, 'gerarRelatorio')).sort(), [P.ADMINISTRADOR, P.CENTRAL, P.PERITO, P.EXTERNO].sort());
  for (const perfil of [P.ADMINISTRADOR, P.CENTRAL, P.PERITO, P.EXTERNO]) assert.ok(caminhos(perfil).includes('/relatorios'), perfil);
  assert.ok(!caminhos(P.COLETOR).includes('/relatorios'));
});
