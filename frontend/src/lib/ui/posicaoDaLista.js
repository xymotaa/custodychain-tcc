// Autoria: Lucas Barros Mota (2026)
// Posição da lista aberta de Select e Combobox: exatamente a largura do campo, abaixo dele ou acima quando falta espaço.
const MARGEM_PX = 8;
const ESPACO_MINIMO_ABAIXO_PX = 200;
const ALTURA_MAXIMA_PX = 288;

/** @param {{ top: number, bottom: number, left: number, width: number }} retanguloDoCampo @param {number} alturaDaJanela */
export function posicaoDaLista(retanguloDoCampo, alturaDaJanela) {
  const abaixo = alturaDaJanela - retanguloDoCampo.bottom - MARGEM_PX;
  const acima = retanguloDoCampo.top - MARGEM_PX;
  const paraCima = abaixo < ESPACO_MINIMO_ABAIXO_PX && acima > abaixo;
  return {
    left: retanguloDoCampo.left,
    width: retanguloDoCampo.width,
    top: paraCima ? null : retanguloDoCampo.bottom + 2,
    bottom: paraCima ? alturaDaJanela - retanguloDoCampo.top + 2 : null,
    maxHeight: Math.min(ALTURA_MAXIMA_PX, paraCima ? acima : abaixo),
  };
}

/** Estilo em linha da lista (`position: fixed`) a partir da posição calculada. */
export const estiloDaLista = ({ left, width, maxHeight, top, bottom }) =>
  `left: ${left}px; width: ${width}px; max-height: ${maxHeight}px;${top !== null ? ` top: ${top}px;` : ` bottom: ${bottom}px;`}`;
