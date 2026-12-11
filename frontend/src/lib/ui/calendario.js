// Autoria: Lucas Barros Mota (2026)
// Funções puras do calendário próprio (CampoData.svelte): datas como texto ISO "AAAA-MM-DD", sem fuso (o dia do calendário, não um
// instante). Nada aqui usa a hora local, então o resultado é o mesmo em qualquer fuso.

export const NOMES_DOS_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const DIAS_DA_SEMANA = [
  { curto: 'Dom', nome: 'domingo' }, { curto: 'Seg', nome: 'segunda-feira' }, { curto: 'Ter', nome: 'terça-feira' }, { curto: 'Qua', nome: 'quarta-feira' },
  { curto: 'Qui', nome: 'quinta-feira' }, { curto: 'Sex', nome: 'sexta-feira' }, { curto: 'Sáb', nome: 'sábado' },
];

/** Anos oferecidos na lista do calendário: de `inicio` até o ano que vem (ou o do `max`/`min`, se for além). */
export function anosDoCalendario(anoAtual, { min = '', max = '', inicio = 1950 } = {}) {
  const primeiro = Math.min(inicio, min ? Number(min.slice(0, 4)) : inicio);
  const ultimo = Math.max(anoAtual + 1, max ? Number(max.slice(0, 4)) : 0);
  return Array.from({ length: ultimo - primeiro + 1 }, (_, i) => ultimo - i); // do mais recente para o mais antigo
}

const doisDigitos = (n) => String(n).padStart(2, '0');

/** { ano, mes (1-12), dia } -> "AAAA-MM-DD". */
export const paraIso = ({ ano, mes, dia }) => `${String(ano).padStart(4, '0')}-${doisDigitos(mes)}-${doisDigitos(dia)}`;

/** "AAAA-MM-DD" -> { ano, mes, dia }, ou null se não for uma data que existe. */
export function deIso(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return null;
  const data = { ano: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) };
  return dataExiste(data) ? data : null;
}

export const diasNoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

export const dataExiste = ({ ano, mes, dia }) => ano >= 1 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasNoMes(ano, mes);

/** Dia da semana (0 = domingo) da data. */
export const diaDaSemana = ({ ano, mes, dia }) => new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();

/** Soma (ou subtrai) dias, atravessando meses e anos. */
export function somarDias({ ano, mes, dia }, dias) {
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
}

/** Soma meses mantendo o dia quando possível (31/01 + 1 mês = 28 ou 29/02). */
export function somarMeses({ ano, mes, dia }, meses) {
  const total = ano * 12 + (mes - 1) + meses;
  const novoAno = Math.floor(total / 12);
  const novoMes = (total % 12) + 1;
  return { ano: novoAno, mes: novoMes, dia: Math.min(dia, diasNoMes(novoAno, novoMes)) };
}

/** As 6 semanas (42 dias) que a grade do mês mostra, começando no domingo; `doMes` diz se o dia é do mês exibido. */
export function gradeDoMes(ano, mes) {
  const primeiro = { ano, mes, dia: 1 };
  const inicio = somarDias(primeiro, -diaDaSemana(primeiro));
  return Array.from({ length: 42 }, (_, i) => {
    const data = somarDias(inicio, i);
    return { ...data, iso: paraIso(data), doMes: data.mes === mes };
  });
}

/** Comparação de texto ISO (a ordem alfabética de "AAAA-MM-DD" é a ordem das datas). */
export const foraDoIntervalo = (iso, min, max) => Boolean((min && iso < min) || (max && iso > max));

/** "AAAA-MM-DD" -> "dd/mm/aaaa" (vazio se não houver data). */
export function paraTexto(iso) {
  const data = deIso(iso);
  return data ? `${doisDigitos(data.dia)}/${doisDigitos(data.mes)}/${data.ano}` : '';
}

/** Máscara da digitação: só os dígitos, com as barras nos lugares ("1112" -> "11/12", "11122026" -> "11/12/2026"). */
export function mascarar(texto) {
  const d = String(texto ?? '').replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** "dd/mm/aaaa" completo e válido -> "AAAA-MM-DD"; qualquer outra coisa -> null. */
export function deTexto(texto) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto ?? '');
  if (!m) return null;
  const data = { ano: Number(m[3]), mes: Number(m[2]), dia: Number(m[1]) };
  return dataExiste(data) ? paraIso(data) : null;
}

/** Hoje no calendário do navegador, como "AAAA-MM-DD". */
export function hojeIso(agora = new Date()) {
  return paraIso({ ano: agora.getFullYear(), mes: agora.getMonth() + 1, dia: agora.getDate() });
}
