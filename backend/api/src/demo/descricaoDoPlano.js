// Autoria: Lucas Barros Mota (2026)
// Texto do `--simular` e do relatório final: só o que é seguro mostrar (logins, papéis, números sintéticos, contagens). Nunca senha.
'use strict';

const contarPor = (itens, chave) => itens.reduce((total, item) => ({ ...total, [chave(item)]: (total[chave(item)] ?? 0) + 1 }), {});
const linhaDeContagem = (contagens) => Object.entries(contagens).map(([nome, total]) => `${nome}=${total}`).join(', ');

/** @returns {string[]} o plano completo, uma linha por item, sem tocar em rede nem banco. */
function descreverPlano(plano) {
  const rotuloDoUsuario = (u) => `${u.login} (${u.papel}${u.semVinculo ? ', SEM vínculo de propósito' : ''})`;
  const nomeDoProcedimento = new Map(plano.procedimentos.map((p) => [p.chave, p]));
  return [
    `Usuários (${plano.usuarios.length}): ${plano.usuarios.map(rotuloDoUsuario).join('; ')}`,
    `Procedimentos (${plano.procedimentos.length}):`,
    ...plano.procedimentos.map((p) => `  ${p.tipo} ${p.numero} - ${p.nomeOperacao} - ${p.orgaoOrigem}`),
    `Vínculos (${plano.vinculos.length}): ${linhaDeContagem(contarPor(plano.vinculos, (v) => v.login))}`,
    `Vestígios (${plano.vestigios.length}):`,
    ...plano.vestigios.map((v) => `  ${v.chave.toUpperCase()} ${v.tipo} [${nomeDoProcedimento.get(v.procedimento).nomeOperacao}] cadastra ${v.cadastrante}: `
      + `${[`cadastro`, ...v.passos.map((passo) => `${passo.tipo}(${passo.ator.replace('demo.', '')})`)].join(' > ')} => ${v.estadoFinal}`),
    `Por tipo: ${linhaDeContagem(contarPor(plano.vestigios, (v) => v.tipo))}`,
    `Por estado final: ${linhaDeContagem(contarPor(plano.vestigios, (v) => v.estadoFinal))}`,
    `Operações previstas no ledger: ${plano.vestigios.reduce((total, v) => total + 1 + v.passos.length, 0)} de vestígio (fora usuários, trocas de senha e vínculos)`,
  ];
}

const ROTULO_DA_SITUACAO_DA_CONTA_REAL = { criada: 'criada', retomada: 'ativação retomada', existente: 'já existia' };
const rotuloDaContaReal = ({ login, perfil, cargo }) => `${login} (${perfil}${cargo ? `/${cargo}` : ''})`;

/** Contas reais pedidas no --simular: só login e perfil (nunca o nome, que o arquivo de entrada guarda). */
function descreverContasReais(contas) {
  const comVinculo = contas.filter((conta) => conta.precisaDeVinculo);
  return [
    `Contas reais (${contas.length}), com senha PROVISÓRIA: ${contas.map((conta) => rotuloDaContaReal({ ...conta, perfil: conta.perfilDoArquivo })).join('; ')}`,
    `  precisam de vínculo concedido pelo admin (T-10): ${comVinculo.length > 0 ? comVinculo.map((conta) => conta.login).join(', ') : 'nenhuma'}; o ADMIN tem visão global`,
  ];
}

/** Linhas do relatório sobre contas reais (só logins). Vazio quando a execução não pediu --reais. */
function descreverRelatorioDasContasReais(contasReais, grupo) {
  if (contasReais.length === 0) return [];
  const comVinculo = contasReais.filter((conta) => conta.precisaDeVinculo);
  return [
    `  contas reais: ${grupo}`,
    ...contasReais.map((conta) => `    - ${rotuloDaContaReal(conta)}: ${ROTULO_DA_SITUACAO_DA_CONTA_REAL[conta.situacao]}`),
    `    precisam de vínculo concedido pelo admin (T-10): ${comVinculo.length > 0 ? comVinculo.map((conta) => conta.login).join(', ') : 'nenhuma'}`,
  ];
}

/** Relatório final da execução (o objeto vem de semeador.relatorio). */
function descreverRelatorio({ planejado, usuariosAtivos, contasReais, vestigiosPorTipo, vestigiosPorEstado, estaExecucao }) {
  const grupo = ({ criados, existentes, retomados }) => `${criados} criado(s), ${retomados} retomado(s), ${existentes} já existia(m)`;
  return [
    'Relatório da semeadura de demonstração (sem senhas)',
    `  usuários: ${grupo(estaExecucao.usuarios)}; ativos agora: ${usuariosAtivos} de ${planejado.usuarios}`,
    ...descreverRelatorioDasContasReais(contasReais, `${grupo(estaExecucao.contasReais)} (planejadas ${planejado.contasReais})`),
    `  procedimentos: ${grupo(estaExecucao.procedimentos)} (planejados ${planejado.procedimentos})`,
    `  vínculos: ${grupo(estaExecucao.vinculos)} (planejados ${planejado.vinculos})`,
    `  vestígios: ${grupo(estaExecucao.vestigios)} (planejados ${planejado.vestigios})`,
    `  vestígios por tipo: ${linhaDeContagem(vestigiosPorTipo)}`,
    `  vestígios por estado: ${linhaDeContagem(vestigiosPorEstado)}`,
    `  operações confirmadas nesta execução: ${estaExecucao.operacoes.confirmadas}`,
    `  falhas: ${estaExecucao.falhas.length}`,
    ...estaExecucao.falhas.map((falha) => `    - ${falha.rotulo}: ${falha.motivo}`),
  ];
}

module.exports = { descreverPlano, descreverContasReais, descreverRelatorio };
