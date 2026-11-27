// Autoria: Lucas Barros Mota (2026)
// Plano da demonstração: usuários de todos os perfis e cargos, procedimentos dos quatro tipos, vínculos e vestígios dos 12 tipos do
// catálogo, cada um com o roteiro de custódia que o leva ao estado final. Tudo aqui é PURO (sem rede, sem banco, sem relógio:
// `agora` entra por parâmetro) e 100% SINTÉTICO. As situações imitam a tipologia do cotidiano da Polícia Civil, do Ministério
// Público e da Justiça no Pará, mas nenhum nome, número de processo, documento, placa ou fato corresponde a pessoa ou caso real:
// os números usam sequências improváveis (9xxxxxx) e toda operação e todo lacre carregam a marca "demonstração" ou "DEMO".
// Os atributos passam pelo normalizador da API (domain/atributos.js), então um valor fora do catálogo falha já no `--simular`.
'use strict';

const { normalizarAtributos, catalogo } = require('../domain/atributos');
const { CARGOS, INSTITUICOES } = require('../domain/cargos');

const MARCA = 'demonstração';
const PREFIXO_DO_LOGIN = 'demo.';
const PREFIXO_DO_LACRE = 'DEMO-';
const LOGIN_DO_ADMIN = `${PREFIXO_DO_LOGIN}admin`;
const DIAS_DE_VALIDADE_DO_VINCULO = 180;
const MINUTOS_ENTRE_COLETA_E_SAIDA = 45;
const MINUTOS_ENTRE_COLETA_E_CHEGADA = 125;
const MS_POR_DIA = 24 * 60 * 60 * 1000;
const MS_POR_MINUTO = 60 * 1000;

// ------------------------------------------------------------------------------------------------------------- usuários

/** `perfil` no vocabulário da API (POST /api/usuarios). O administrador é criado pelo seed-admin, não pela API. */
const USUARIOS = Object.freeze([
  { login: LOGIN_DO_ADMIN, papel: 'Administrador', perfil: 'administrador', nome: 'Administrador de Demonstração' },
  { login: 'demo.central', papel: 'Central de Custódia', perfil: 'central', nome: 'Central de Custódia de Demonstração', matricula: 'DEMO-0002' },
  { login: 'demo.perito', papel: 'Perito', perfil: 'perito', nome: 'Perito Criminal de Demonstração', matricula: 'DEMO-0003' },
  { login: 'demo.agente', papel: 'Agente coletor', perfil: 'coletor', nome: 'Agente Coletor de Demonstração', matricula: 'DEMO-0004' },
  { login: 'demo.delegado', papel: 'Delegado', perfil: 'coletor', cargo: CARGOS.DELEGADO, nome: 'Delegado de Demonstração', matricula: 'DEMO-0005' },
  { login: 'demo.juiz', papel: 'Magistrado', perfil: 'externo', cargo: CARGOS.JUIZ, nome: 'Magistrado de Demonstração' },
  { login: 'demo.mp', papel: 'Ministério Público', perfil: 'externo', cargo: CARGOS.MINISTERIO_PUBLICO, nome: 'Promotor de Justiça de Demonstração' },
  { login: 'demo.defesa-oab', papel: 'Defesa (OAB)', perfil: 'externo', cargo: CARGOS.ADVOGADO, instituicao: INSTITUICOES.OAB, nome: 'Advogado de Demonstração (OAB)' },
  // Sem nenhum vínculo, de propósito: tudo que ele pede a respeito de um procedimento responde 404 (demonstra o escopo por vínculo).
  { login: 'demo.defesa-dpe', papel: 'Defesa (DPE)', perfil: 'externo', cargo: CARGOS.ADVOGADO, instituicao: INSTITUICOES.DPE, nome: 'Defensor Público de Demonstração (DPE)', semVinculo: true },
]);

// --------------------------------------------------------------------------------------------------------- procedimentos

/** Dígitos verificadores do número único do CNJ (Res. 65/2008): 98 - (NNNNNNNAAAAJTROOOO00 mod 97). */
function digitosVerificadoresDoCnj({ sequencial, ano, justica, tribunal, origem }) {
  const base = BigInt(`${sequencial}${ano}${justica}${tribunal}${origem}00`);
  return String(98n - (base % 97n)).padStart(2, '0');
}

/** NNNNNNN-DD.AAAA.J.TR.OOOO com J=8 (Justiça Estadual) e TR=14 (TJPA). A sequência 9xxxxxx não corresponde a processo real. */
function numeroCnjDoTjpa({ sequencial, ano = 2026, origem }) {
  const seq = String(sequencial).padStart(7, '0');
  const partes = { sequencial: seq, ano: String(ano), justica: '8', tribunal: '14', origem };
  return `${seq}-${digitosVerificadoresDoCnj(partes)}.${ano}.8.14.${origem}`;
}

const ORIGEM_BELEM = '0401';
const ORIGEM_MARABA = '0028';

const PROCEDIMENTOS = Object.freeze([
  { chave: 'rota-fria', tipo: 'INQUERITO', numero: 'IPL 90017/2026.100412', operacao: 'Operação Rota Fria', orgaoOrigem: 'Delegacia Especializada em Roubo de Veículos, Belém (PC-PA)', abertura: '2026-02-10' },
  { chave: 'ultima-chamada', tipo: 'INQUERITO', numero: 'IPL 90102/2026.100877', operacao: 'Operação Última Chamada', orgaoOrigem: 'Divisão de Homicídios, Belém (PC-PA)', abertura: '2026-03-04' },
  { chave: 'ponto-cego', tipo: 'INQUERITO', numero: 'IPL 90231/2026.200310', operacao: 'Operação Ponto Cego', orgaoOrigem: 'Delegacia de Repressão a Crimes Tecnológicos, Belém (PC-PA)', abertura: '2026-04-21' },
  { chave: 'mare-alta', tipo: 'PROCESSO', numero: numeroCnjDoTjpa({ sequencial: 9000101, origem: ORIGEM_MARABA }), operacao: 'Operação Maré Alta', orgaoOrigem: '2ª Vara Criminal da Comarca de Marabá (TJPA)', abertura: '2026-01-19' },
  { chave: 'cofre-aberto', tipo: 'PROCESSO', numero: numeroCnjDoTjpa({ sequencial: 9000214, origem: ORIGEM_BELEM }), operacao: 'Operação Cofre Aberto', orgaoOrigem: 'Vara Criminal da Comarca de Belém (TJPA)', abertura: '2026-05-06' },
  { chave: 'caixa-preta', tipo: 'PIC', numero: 'PIC 90003/2026', operacao: 'Operação Caixa Preta', orgaoOrigem: 'Promotoria de Justiça Criminal de Belém (MPPA)', abertura: '2026-06-02' },
  { chave: 'papel-timbrado', tipo: 'PIC', numero: 'PIC 90015/2026', operacao: 'Operação Papel Timbrado', orgaoOrigem: '3ª Promotoria de Justiça de Marabá (MPPA)', abertura: '2026-06-23' },
  { chave: 'luz-apagada', tipo: 'NOTICIA_DE_FATO', numero: 'NF 90044/2026', operacao: 'Operação Luz Apagada', orgaoOrigem: 'Promotoria de Justiça de Marabá (MPPA)', abertura: '2026-08-11' },
  { chave: 'sinal-cruzado', tipo: 'NOTICIA_DE_FATO', numero: 'NF 90061/2026', operacao: 'Operação Sinal Cruzado', orgaoOrigem: 'Promotoria de Justiça Criminal de Belém (MPPA)', abertura: '2026-09-03' },
].map((procedimento) => Object.freeze({ ...procedimento, nomeOperacao: `${procedimento.operacao} (${MARCA})` })));

/** Quem vê o quê. O Juiz e o MP veem todos; o Delegado só os inquéritos e uma notícia de fato; a defesa (OAB) só dois. */
const TIPO_DO_DOCUMENTO_DO_VINCULO = Object.freeze({
  'demo.delegado': 'PORTARIA', 'demo.juiz': 'DECISAO', 'demo.mp': 'OFICIO', 'demo.defesa-oab': 'PROCURACAO',
});
const PROCEDIMENTOS_POR_LOGIN = Object.freeze({
  'demo.delegado': ['rota-fria', 'ultima-chamada', 'ponto-cego', 'sinal-cruzado'],
  'demo.juiz': PROCEDIMENTOS.map((p) => p.chave),
  'demo.mp': PROCEDIMENTOS.map((p) => p.chave),
  'demo.defesa-oab': ['mare-alta', 'cofre-aberto'],
});

// ------------------------------------------------------------------------------------------------------ passos de custódia
// Cada passo produz EXATAMENTE UMA operação confirmada no ledger; é isso que permite retomar um roteiro interrompido (os passos
// já feitos são os eventos já confirmados na linha do tempo). O cadastro é sempre o passo zero e fica fora desta lista.

const CENTRAL = 'demo.central';
const PERITO = 'demo.perito';
const LACRE_ORIGINAL = 'ORIGINAL';
const LACRE_NOVO = 'NOVO';

const transferir = (ator, destino, { primeiraPerna = false } = {}) => ({ tipo: 'transferir', ator, destino, primeiraPerna });
const receber = (ator, lacre = LACRE_ORIGINAL, opcoes = {}) => ({ tipo: 'receber', ator, lacre, ...opcoes });
const recusar = (ator, motivos, detalhamento, opcoes = {}) => ({ tipo: 'recusar', ator, motivos, detalhamento, ...opcoes });
const iniciarPericia = (justificativa) => ({ tipo: 'iniciarPericia', ator: PERITO, justificativa });
const emitirLaudo = (versao, resumo) => ({ tipo: 'emitirLaudo', ator: PERITO, versao, resumo });
const resselar = () => ({ tipo: 'resselar', ator: PERITO });
const armazenar = () => ({ tipo: 'armazenar', ator: CENTRAL });
const determinar = (ator, tipoDestinacao, observacao) => ({ tipo: 'determinarDestinacao', ator, tipoDestinacao, observacao });
const executar = () => ({ tipo: 'executarDestinacao', ator: CENTRAL });
const revogar = (ator, justificativa) => ({ tipo: 'revogarDeterminacao', ator, justificativa });

const aLacreDivergente = (lacreErrado, esperado) => ({ lacreErrado, esperado });

/** Recebimento seguido do armazenamento: a Central guarda o vestígio. */
const guardadoNaCentral = (cadastrante) => [transferir(cadastrante, CENTRAL, { primeiraPerna: true }), receber(CENTRAL), armazenar()];

// ------------------------------------------------------------------------------------------------------------- vestígios

const categoriaDoTipo = (descricao) => {
  const tipo = catalogo.tipos.find((candidato) => candidato.descricao === descricao);
  if (!tipo) throw new Error(`Tipo fora do catálogo: ${descricao}`);
  return tipo.categoria;
};

/** IMEI sintético: TAC 00 (faixa reservada a testes) + sequência + dígito de Luhn, para ter formato válido sem ser de aparelho real. */
function imeiSintetico(sequencia) {
  const corpo = `00${String(sequencia).padStart(12, '0')}`;
  const soma = [...corpo].reverse().reduce((total, caractere, indice) => {
    const digito = Number(caractere);
    const dobrado = indice % 2 === 0 ? digito * 2 : digito;
    return total + (dobrado > 9 ? dobrado - 9 : dobrado);
  }, 0);
  return `${corpo}${(10 - (soma % 10)) % 10}`;
}

/** Instante UTC `diasAtras` dias antes de `agora`, na hora e minuto UTC dados. Sempre no passado. */
function instanteNoPassado(agora, diasAtras, hora, minuto) {
  const base = new Date(agora.getTime() - diasAtras * MS_POR_DIA);
  base.setUTCHours(hora, minuto, 0, 0);
  return base.toISOString();
}

const DEFINICOES_DE_VESTIGIOS = Object.freeze([
  {
    chave: 'v01', procedimento: 'mare-alta', cadastrante: 'demo.agente', tipo: 'Arma de fogo', diasAtras: 9, hora: 21, minuto: 40,
    local: 'Abordagem a veículo na Av. Transamazônica, Nova Marabá (Marabá)',
    descricao: 'Pistola semiautomática calibre .40 com numeração de série suprimida (raspada), carregador e 12 munições intactas, apreendida em abordagem a veículo suspeito.',
    atributos: { tipoArma: 'Pistola', marca: 'Taurus', modelo: 'PT 840', calibre: '.40 S&W', numeroSerie: 'SUPRIMIDO', paisFabricacao: 'Brasil', estadoConservacao: 'Regular', municiada: true, quantidadeMunicoes: 12 },
    passos: [
      transferir('demo.agente', CENTRAL, { primeiraPerna: true }), receber(CENTRAL), transferir(CENTRAL, PERITO), receber(PERITO),
      iniciarPericia('Rompimento do lacre para exame balístico e confronto da numeração suprimida.'),
      emitirLaudo(1, 'Exame de eficiência: arma apta a efetuar disparos; numeração de série suprimida por abrasão.'),
      emitirLaudo(2, 'Versão retificada: acrescenta a restauração química parcial da numeração, ainda inconclusiva.'),
    ],
    estadoFinal: 'Periciado',
  },
  {
    chave: 'v02', procedimento: 'mare-alta', cadastrante: 'demo.agente', tipo: 'Munição, estojo ou projétil', diasAtras: 9, hora: 21, minuto: 55,
    local: 'Local do confronto, Folha 31, Nova Marabá (Marabá)',
    descricao: 'Doze estojos de munição calibre .40 recolhidos no solo, em via pública, no local do confronto com a guarnição.',
    atributos: { natureza: 'Estojo', calibre: '.40 S&W', quantidade: 12, material: 'Latão' },
    passos: guardadoNaCentral('demo.agente'), estadoFinal: 'Armazenado',
  },
  {
    chave: 'v03', procedimento: 'mare-alta', cadastrante: 'demo.agente', tipo: 'Aparelho celular', diasAtras: 8, hora: 14, minuto: 10,
    local: 'Flagrante de tráfico de drogas, Bairro Cidade Nova (Marabá)',
    descricao: 'Smartphone apreendido em flagrante de tráfico de drogas, ligado, com bloqueio por padrão, em posse do conduzido, com dois chips.',
    atributos: {
      tipoAparelho: 'Smartphone', marca: 'Samsung', modelo: 'Galaxy A14', imei1: imeiSintetico(310001), imei2: imeiSintetico(310002), numeroLinha: '94900000123',
      operadora: 'Operadora de Demonstração', quantidadeChips: 2, cartaoMemoria: false, bloqueado: true, tipoBloqueio: 'Padrão', estadoNaApreensao: 'Ligado', capacidadeGb: 128,
    },
    anexo: { nome: 'auto-de-apreensao-v03.pdf', titulo: 'Auto de apreensão (documento sintético)' },
    passos: [
      transferir('demo.agente', CENTRAL, { primeiraPerna: true }), receber(CENTRAL), transferir(CENTRAL, PERITO), receber(PERITO),
      iniciarPericia('Rompimento do lacre para extração forense dos dados do aparelho.'),
    ],
    estadoFinal: 'EmPericia',
  },
  {
    chave: 'v04', procedimento: 'mare-alta', cadastrante: 'demo.agente', tipo: 'Substância entorpecente', diasAtras: 8, hora: 14, minuto: 25,
    local: 'Flagrante de tráfico de drogas, Bairro Cidade Nova (Marabá)',
    descricao: 'Substância análoga a cocaína, em pó, acondicionada em 38 porções individuais embrulhadas em plástico, apreendida junto ao conduzido.',
    atributos: { naturezaPresumida: 'Substância análoga à cocaína', massaBrutaG: '412.60', tipoEmbalagem: 'Porções em plástico transparente', quantidadePorcoes: 38, corAspecto: 'Pó branco' },
    passos: [
      ...guardadoNaCentral('demo.agente'),
      determinar('demo.juiz', 'DESCARTE', `Destruição após o laudo definitivo (determinação de ${MARCA}).`), executar(),
    ],
    estadoFinal: 'Descartado',
  },
  {
    chave: 'v05', procedimento: 'rota-fria', cadastrante: 'demo.delegado', tipo: 'Veículo automotor', diasAtras: 14, hora: 17, minuto: 30,
    local: 'Via pública no Bairro do Guamá (Belém), veículo abandonado',
    descricao: 'Automóvel recuperado após roubo, encontrado abandonado em via pública, sem avarias na ignição, com os vidros íntegros.',
    atributos: { tipoVeiculo: 'Automóvel', marca: 'Fiat', modelo: 'Argo', cor: 'Prata', ano: 2021, placa: 'ZZT7V23', chassi: 'DEMO0000000000001', renavam: '00099900001' },
    passos: [
      ...guardadoNaCentral('demo.delegado'),
      determinar('demo.delegado', 'DEVOLUCAO_INTERESSADO', `Devolução ao proprietário após a perícia (determinação de ${MARCA}).`),
      revogar('demo.juiz', 'Determinação revogada: aguarda a manifestação do Ministério Público sobre o veículo.'),
    ],
    estadoFinal: 'Armazenado',
  },
  {
    chave: 'v06', procedimento: 'rota-fria', cadastrante: 'demo.delegado', tipo: 'Veículo automotor', diasAtras: 13, hora: 12, minuto: 5,
    local: 'Terreno baldio na Rod. BR-316, altura do km 8 (Ananindeua)',
    descricao: 'Motocicleta recuperada após roubo, encontrada em terreno baldio, com a placa encoberta por fita adesiva.',
    atributos: { tipoVeiculo: 'Motocicleta', marca: 'Honda', modelo: 'CG 160', cor: 'Vermelha', ano: 2020, placa: 'ZZT8W56', chassi: 'DEMO0000000000002', renavam: '00099900002' },
    passos: [
      ...guardadoNaCentral('demo.delegado'),
      determinar('demo.delegado', 'DEVOLUCAO_INTERESSADO', `Devolução ao proprietário (determinação de ${MARCA}).`),
      revogar('demo.delegado', 'Determinação própria revogada: o proprietário ainda não apresentou a documentação do veículo.'),
    ],
    estadoFinal: 'Armazenado',
  },
  {
    chave: 'v07', procedimento: 'caixa-preta', cadastrante: 'demo.mp', tipo: 'Valores', diasAtras: 20, hora: 19, minuto: 0,
    local: 'Cumprimento de mandado de busca, Bairro do Umarizal (Belém)',
    descricao: 'Maço de cédulas de diversos valores, em envelope lacrado, apreendido em cumprimento de mandado de busca e apreensão.',
    atributos: { moeda: 'Real (BRL)', valorTotalDeclarado: '18450.00', quantidadeCedulasMoedas: 213 },
    passos: [
      ...guardadoNaCentral('demo.mp'),
      determinar('demo.juiz', 'TRANSFERENCIA_DEFINITIVA', `Transferência ao fundo competente (determinação de ${MARCA}).`),
      revogar('demo.juiz', 'Determinação revogada: o valor será mantido em custódia até o trânsito em julgado.'),
    ],
    estadoFinal: 'Armazenado',
  },
  {
    chave: 'v08', procedimento: 'ultima-chamada', cadastrante: 'demo.agente', tipo: 'Material biológico', diasAtras: 11, hora: 23, minuto: 15,
    local: 'Local de crime (homicídio), Bairro da Pedreira (Belém)',
    descricao: 'Amostra de sangue coletada, por swab, de mancha no piso do local de crime, acondicionada em tubo estéril.',
    atributos: { tipoMaterial: 'Sangue', origem: 'Mancha no piso do local do crime', condicaoConservacao: 'Swab seco, em tubo estéril', necessitaRefrigeracao: true, quantidade: '3 swabs' },
    passos: [
      transferir('demo.agente', CENTRAL, { primeiraPerna: true }), receber(CENTRAL), transferir(CENTRAL, PERITO), receber(PERITO),
      iniciarPericia('Rompimento do lacre para extração de DNA e confronto genético.'),
      emitirLaudo(1, 'Perfil genético parcial obtido da amostra; confronto aguarda material de referência.'),
      resselar(), transferir(PERITO, CENTRAL),
      // Depois da entrada inicial, lacre divergente não bloqueia: o recebimento segue como custódia comprometida (RN21, S1).
      receber(CENTRAL, 'DEMO-ERRADO-V08', { conferencia: aLacreDivergente('DEMO-ERRADO-V08', { confere: false, podeProsseguir: true }) }),
    ],
    estadoFinal: 'CustodiaComprometida',
  },
  {
    chave: 'v09', procedimento: 'ultima-chamada', cadastrante: 'demo.agente', tipo: 'Mídia de armazenamento', diasAtras: 10, hora: 15, minuto: 20,
    local: 'Estabelecimento comercial próximo ao local do crime, Bairro da Pedreira (Belém)',
    descricao: 'Cartão de memória microSD retirado do gravador de câmera de segurança, com imagens do horário do crime.',
    atributos: { tipoMidia: 'Cartão de memória', marca: 'Marca de Demonstração', numeroSerie: 'DEMO-SD-00091', capacidadeGb: 64, sistemaArquivos: 'FAT32' },
    anexo: { nome: 'fav-v09.pdf', titulo: 'Formulário de apreensão de vestígio (documento sintético)' },
    passos: [], estadoFinal: 'Coletado',
  },
  {
    chave: 'v10', procedimento: 'papel-timbrado', cadastrante: 'demo.mp', tipo: 'Documento', diasAtras: 12, hora: 13, minuto: 45,
    local: 'Sede da 3ª Promotoria de Justiça de Marabá, documento entregue por noticiante',
    descricao: 'Certidão com suspeita de falsificação: papel timbrado e assinatura incompatíveis com o padrão do órgão emissor.',
    atributos: { tipoDocumento: 'Certidão (via apresentada)', numero: 'DEMO-0000123', orgaoEmissor: 'Cartório de Demonstração', quantidadeFolhas: 3 },
    anexo: { nome: 'fav-v10.pdf', titulo: 'Formulário de apreensão de vestígio (documento sintético)' },
    passos: [
      transferir('demo.mp', CENTRAL, { primeiraPerna: true }),
      recusar(CENTRAL, ['REQUISICAO_NAO_ASSINADA'], 'Requisição de encaminhamento sem a assinatura da autoridade. Reenviar após a regularização.'),
      transferir('demo.mp', CENTRAL), receber(CENTRAL),
    ],
    estadoFinal: 'Recebido',
  },
  {
    chave: 'v11', procedimento: 'ponto-cego', cadastrante: 'demo.agente', tipo: 'Computador', diasAtras: 7, hora: 16, minuto: 0,
    local: 'Cumprimento de mandado de busca, Bairro do Batista Campos (Belém)',
    descricao: 'Notebook apreendido em mandado de busca, desligado, ligado a fraude eletrônica bancária; senha de acesso desconhecida.',
    atributos: {
      tipoComputador: 'Notebook', marca: 'Dell', modelo: 'Inspiron 15', numeroSerie: 'DEMO-NB-77310', sistemaOperacional: 'Windows 11',
      tipoArmazenamento: 'SSD', capacidadeGb: 512, quantidadeDiscos: 1, estadoNaApreensao: 'Desligado', bloqueadoOuCriptografado: true,
    },
    passos: [
      transferir('demo.agente', CENTRAL, { primeiraPerna: true }),
      // Entrada inicial na Central com lacre divergente: só cabe recusar (RN do coorientador, 26/11); a API responde 409.
      recusar(CENTRAL, ['VESTIGIO_INCOMPATIVEL'], 'Lacre conferido na entrada não confere com o registrado na FAV.', {
        conferencia: aLacreDivergente('DEMO-ERRADO-V11', { confere: false, podeProsseguir: false }), recebimentoBarrado: 'DEMO-ERRADO-V11',
      }),
    ],
    estadoFinal: 'Coletado',
  },
  {
    chave: 'v12', procedimento: 'ponto-cego', cadastrante: 'demo.delegado', tipo: 'Outro', diasAtras: 7, hora: 16, minuto: 40,
    local: 'Ponto de acesso utilizado na fraude, Bairro do Batista Campos (Belém)',
    descricao: 'Roteador Wi-Fi e duas fontes de alimentação apreendidos no ponto de acesso utilizado na fraude eletrônica.',
    passos: [transferir('demo.delegado', CENTRAL, { primeiraPerna: true })], estadoFinal: 'EmTransporte',
  },
  {
    chave: 'v13', procedimento: 'luz-apagada', cadastrante: 'demo.mp', tipo: 'Aparelho celular', diasAtras: 5, hora: 18, minuto: 10,
    local: 'Sede da Promotoria de Justiça de Marabá, aparelho entregue por noticiante',
    descricao: 'Aparelho celular entregue espontaneamente por noticiante, desbloqueado, com mensagens relacionadas à notícia de fato.',
    atributos: { tipoAparelho: 'Celular', marca: 'Motorola', imei1: imeiSintetico(310003), bloqueado: false, estadoNaApreensao: 'Ligado' },
    passos: [], estadoFinal: 'Coletado',
  },
  {
    chave: 'v14', procedimento: 'cofre-aberto', cadastrante: 'demo.agente', tipo: 'Arma de fogo', diasAtras: 16, hora: 11, minuto: 25,
    local: 'Agência bancária, Av. Presidente Vargas (Belém), após tentativa de roubo',
    descricao: 'Revólver calibre .38 com numeração íntegra, apreendido após tentativa de roubo a agência bancária, com 5 munições.',
    atributos: { tipoArma: 'Revólver', marca: 'Taurus', modelo: 'RT 85', calibre: '.38 SPL', numeroSerie: 'DEMO-REV-0417', estadoConservacao: 'Bom', municiada: true, quantidadeMunicoes: 5 },
    passos: [transferir('demo.agente', CENTRAL, { primeiraPerna: true }), receber(CENTRAL)], estadoFinal: 'Recebido',
  },
  {
    chave: 'v15', procedimento: 'sinal-cruzado', cadastrante: 'demo.delegado', tipo: 'Mídia de armazenamento', diasAtras: 4, hora: 20, minuto: 5,
    local: 'Delegacia, material entregue por vítima de golpe por aplicativo de mensagens (Belém)',
    descricao: 'Pen drive entregue pela vítima de golpe por aplicativo de mensagens, com capturas de tela da conversa.',
    atributos: { tipoMidia: 'Pen drive', numeroSerie: 'DEMO-PD-0150', capacidadeGb: 32 },
    passos: [], estadoFinal: 'Coletado',
  },
  {
    chave: 'v16', procedimento: 'ultima-chamada', cadastrante: 'demo.agente', tipo: 'Arma branca', diasAtras: 11, hora: 22, minuto: 50,
    local: 'Local de crime (homicídio), Bairro da Pedreira (Belém), próximo ao corpo',
    descricao: 'Faca tipo peixeira com lâmina de 28 cm, encontrada próxima ao corpo, com resíduos aparentes.',
    atributos: { tipoArma: 'Faca', comprimentoCm: 28, material: 'Aço inoxidável' },
    passos: guardadoNaCentral('demo.agente'), estadoFinal: 'Armazenado',
  },
]);

// ------------------------------------------------------------------------------------------------------------------ plano

/** Placa sintética no formato Mercosul (ZZT1A01...): prefixo ZZT e sequência própria da demonstração. */
const placaSintetica = (sequencia) => `ZZT1A${String(sequencia).padStart(2, '0')}`;

/** Cada remessa leva motorista, placa e código de rastreamento fictícios; `proximaSequencia` mantém as placas distintas no plano todo. */
function completarTransporte(passos, chave, proximaSequencia) {
  return passos.map((passo, indice) => {
    if (passo.tipo !== 'transferir') return passo;
    const sequencia = proximaSequencia();
    return {
      ...passo,
      transporte: {
        motorista: `Motorista de Demonstração ${chave.toUpperCase()}-${indice + 1}`, placa: placaSintetica(sequencia),
        codigoRastreamento: `DEMO-TR-${chave.toUpperCase()}-${indice + 1}`,
      },
    };
  });
}

const lacreConfere = (passo) => passo.lacre === LACRE_ORIGINAL || passo.lacre === LACRE_NOVO;

/** O primeiro recebimento acompanha a primeira remessa (horários coerentes com a coleta); lacre divergente vira intercorrência. */
function completarChegadas(passos) {
  let primeiroRecebimentoPendente = true;
  return passos.map((passo) => {
    if (passo.tipo !== 'receber') return passo;
    const comHorario = primeiroRecebimentoPendente;
    primeiroRecebimentoPendente = false;
    const intercorrencia = lacreConfere(passo)
      ? { condicoesAdequadas: true, houveIntercorrencia: false }
      : { condicoesAdequadas: false, houveIntercorrencia: true, descricaoIntercorrencia: 'Lacre da embalagem não confere com o registrado na remessa.' };
    return { ...passo, chegada: { ...intercorrencia, ...(comHorario ? { emRelacaoAColetaMin: MINUTOS_ENTRE_COLETA_E_CHEGADA } : {}) } };
  });
}

function montarVestigio(definicao, agora, proximaSequencia) {
  const { tipo, atributos, anexo, diasAtras, hora, minuto, chave, ...resto } = definicao;
  const categoria = categoriaDoTipo(tipo);
  return Object.freeze({
    ...resto,
    chave,
    tipo,
    categoria,
    lacre: `${PREFIXO_DO_LACRE}${chave.toUpperCase()}`,
    lacreNovo: `${PREFIXO_DO_LACRE}${chave.toUpperCase()}-R`,
    descricao: `${definicao.descricao} Dado sintético de ${MARCA}.`,
    dataHoraColeta: instanteNoPassado(agora, diasAtras, hora, minuto),
    atributos: normalizarAtributos(categoria, atributos),
    anexo: anexo ?? null,
    passos: completarChegadas(completarTransporte(definicao.passos, chave, proximaSequencia)),
  });
}

function montarVinculos(agora) {
  const validaAte = new Date(agora.getTime() + DIAS_DE_VALIDADE_DO_VINCULO * MS_POR_DIA).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return Object.entries(PROCEDIMENTOS_POR_LOGIN).flatMap(([login, chaves]) => chaves.map((procedimento, indice) => ({
    login, procedimento, validaAte, documento: { tipo: TIPO_DO_DOCUMENTO_DO_VINCULO[login], numero: `DEMO-${String(indice + 1).padStart(4, '0')}/2026` },
  })));
}

/**
 * @param {{ agora?: Date }} [opcoes] `agora` fixa o "hoje" do plano: coletas no passado e validades no futuro em relação a ele.
 * Use o relógio da API (e não o da máquina) quando a API tiver relógio próprio, como nos testes.
 */
function montarPlano({ agora = new Date() } = {}) {
  let sequenciaDeTransporte = 0;
  const proximaSequencia = () => { sequenciaDeTransporte += 1; return sequenciaDeTransporte; };
  const vestigios = DEFINICOES_DE_VESTIGIOS.map((definicao) => montarVestigio(definicao, agora, proximaSequencia));
  const procedimentosUsados = new Set(PROCEDIMENTOS.map((p) => p.chave));
  const referenciasInvalidas = vestigios.filter((v) => !procedimentosUsados.has(v.procedimento));
  if (referenciasInvalidas.length > 0) throw new Error(`Vestígio com procedimento inexistente: ${referenciasInvalidas.map((v) => v.chave).join(', ')}`);
  return Object.freeze({ usuarios: USUARIOS, procedimentos: PROCEDIMENTOS, vinculos: montarVinculos(agora), vestigios });
}

module.exports = {
  montarPlano, numeroCnjDoTjpa, digitosVerificadoresDoCnj, imeiSintetico, LOGIN_DO_ADMIN, MARCA, PREFIXO_DO_LOGIN, PREFIXO_DO_LACRE,
  LACRE_ORIGINAL, LACRE_NOVO, MINUTOS_ENTRE_COLETA_E_SAIDA, MINUTOS_ENTRE_COLETA_E_CHEGADA, MS_POR_MINUTO,
};
