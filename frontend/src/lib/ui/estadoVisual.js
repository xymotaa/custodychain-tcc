// Autoria: Lucas Barros Mota (2026)
// Tom (via tokens) + ícone para cada um dos 9 estados. Nunca só cor: sempre texto, e ícone na linha do tempo.
// `classe` é a pílula (fundo tingido + texto); a linha do tempo usa só a classe `text-*`. Contraste em scripts/contraste-tokens.mjs.
import { ESTADOS as E } from '../domain/estados.js';

const tom = {
  neutro: 'bg-surface-2 text-muted',
  info: 'bg-info/10 text-info',
  aviso: 'bg-warning-bg text-warning',
  teal: 'bg-teal/10 text-teal',
  violeta: 'bg-violet/10 text-violet',
  arquivo: 'bg-archive/10 text-archive',
  ok: 'bg-success-bg text-success',
  perigo: 'bg-danger-bg text-danger font-semibold',
};

export const VISUAL_ESTADO = Object.freeze({
  [E.RECONHECIDO]: { classe: tom.neutro, icone: 'eye' },
  [E.COLETADO]: { classe: tom.info, icone: 'package' },
  [E.EM_TRANSPORTE]: { classe: tom.aviso, icone: 'transfer' },
  [E.RECEBIDO]: { classe: tom.teal, icone: 'inbox' },
  [E.EM_PERICIA]: { classe: tom.violeta, icone: 'flask' },
  [E.PERICIADO]: { classe: tom.ok, icone: 'clipboard-check' },
  [E.ARMAZENADO]: { classe: tom.arquivo, icone: 'archive' },
  [E.CUSTODIA_COMPROMETIDA]: { classe: tom.perigo, icone: 'shield-alert' },
  [E.DESCARTADO]: { classe: tom.neutro, icone: 'ban' },
});
