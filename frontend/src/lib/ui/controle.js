// Autoria: Lucas Barros Mota (2026)
// Aparência compartilhada por Input, Select, Combobox, Textarea e FileInput. A borda (border-strong) passa 3:1 nos dois temas.
export const CLASSE_CONTROLE =
  'block w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-sm text-text ' +
  'placeholder:text-muted/80 disabled:cursor-not-allowed disabled:opacity-60 transition-colors ' +
  'outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 focus-visible:outline-none ' +
  'aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger/20';

// Altura única dos controles de uma linha (Input, Select, Combobox), para ficarem alinhados lado a lado. O Textarea não usa.
export const ALTURA_CONTROLE = 'h-10'; // igual ao min-h-10 do Button

// Lista aberta de Select e Combobox e suas opções.
export const CLASSE_LISTA = 'rolagem-fina fixed z-[60] overflow-y-auto rounded-md border border-border bg-surface p-1 text-sm shadow-md';
export const CLASSE_OPCAO = 'cursor-pointer rounded px-2.5 py-1.5 text-text';
