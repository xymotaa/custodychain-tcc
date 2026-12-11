# SPEC aprovado: redesenho visual do frontend (11/12/2026)

Aprovado pelo usuário em 11/12/2026: base visual do **Sistema CRIE** (sidebar azul, Plus Jakarta Sans, paleta abaixo) sobre a estrutura do plano "MedTrackr" (painel branco arredondado, tabelas só com linhas horizontais, pílulas de estado, busca com Filtros), com as recomendações das decisões 3 a 7. Referências: `/tmp/claude-1000/-home-xym-Documentos-custodychain-tcc/ea55315e-1248-49f8-a043-d426df350f54/images/80.png` (MedTrackr) e `.../images/81.png` (Sistema CRIE).

## Escopo e restrições
- Só apresentação em `frontend/src` (`app.css`, `tailwind.config.js`, `lib/layout/*`, `lib/ui/*`, telas, `lib/format.js` só com a função pura `iniciais`). **Não mudam:** `lib/data/*`, `lib/domain/*`, `policy.js`, `router.js`, `stores/session.js`, mock/seeds, API, chaincode. Nenhuma regra nova.
- Cores só por token (nada de hex/rgb nos `.svelte`); classes Tailwind sempre literais (nada de `bg-${x}`).
- Nada fictício: sem variação %, sem seletor de período, sem Ajuda/Notificações/Configurações, avatar só com iniciais. Selo "Simulado" visível no mock.
- Acessibilidade: contraste AA (texto ≥ 4.5:1, borda de campo ≥ 3:1), foco visível, teclado preservado (gaveta, Select, Combobox, Modal), `prefers-reduced-motion`.
- Mantidos: animação só por opacidade, `scrollbar-gutter: stable`, rolagem na página (não dentro do painel), impressão da T-08 (sem sidebar/painel/sombra, tema claro), ids `#barra-lateral` e `[aria-controls="barra-lateral"]`, stores `menuRecolhido`/`gavetaAberta`, chaves `cc.tema`/`cc.sidebar`.

## Tipografia (Sistema CRIE)
- **Plus Jakarta Sans**, pesos 400 a 700, empacotada offline (preferir `@fontsource/plus-jakarta-sans`, como já se faz com a IBM Plex; ou arquivos em `public/fonts` com `@font-face`). Fallback: `system-ui, 'Segoe UI', Roboto, Arial, sans-serif`. A IBM Plex Mono continua para hash e códigos. Retirar a IBM Plex Sans se ficar sem uso.
- Escala (utilitários `fontSize` no Tailwind): `text-pagina` 20px/26px (título da página), `text-secao` 16px/24px (título de seção/cartão), `text-corpo` 14px/22px (texto comum), `text-apoio` 13px/18px (texto de apoio, cabeçalho de tabela, rótulos).

## Cores (Sistema CRIE) — tokens em `app.css` (`:root` e `.dark`), canais RGB
| Uso | Claro | Escuro |
|---|---|---|
| Azul principal (botões, foco) `--primary` | #0B78C9 | #0B78C9 |
| Azul escuro (hover; **sidebar no claro**) `--primary-strong` | #09639F | #09639F |
| Azul suave (destaques, item ativo de paginação, avatar) `--primary-soft` | #E8F5FD | #10222F |
| Links `--link` | #0A6CB5 | #63BDF5 |
| Fundo da página `--bg` | #F5F5F6 | #0B0B0D |
| Painel e campos `--surface` | #FFFFFF | #141417 |
| Cartões `--surface-2` | #F5F5F8 | #1A1A1E |
| Borda `--border` | #BABAC5 | #27272D |
| Borda das linhas `--border-row` | #CBCBD4 | #202025 |
| Borda dos campos `--border-strong` | #A3A3B1 | #33333A |
| Texto `--text` | #17171A | #F2F3F5 |
| Texto secundário `--text-muted` | #63636B | #A9A9B0 |
| Sucesso texto/fundo | #157A43 / #EAFAF0 | #82D8A4 / #0F2A1B |
| Alerta texto/fundo | #8A5710 / #FFF5E0 | #F0C479 / #2C220D |
| Erro texto/fundo | #C02122 / #FFF0EE | #FF9D97 / #341919 |
- `--primary-fg` branco. Conferir com script o contraste do branco sobre #0B78C9 (≈4.6:1, limite) e sobre #09639F; se a borda de campo escura (#33333A sobre #141417) ficar abaixo de 3:1, ajustar o mínimo necessário e registrar o desvio no comentário de `app.css`.
- Tons dos 9 estados (`info`, `violet`, `archive`, `rose`, `simulated`, `warning`, `success`, `danger` e o novo `--teal` para Recebido): manter os existentes que passam AA sobre o fundo tingido; sucesso, alerta e erro passam a usar os pares acima (fundo explícito, não só tinta 10%).
- **Sidebar:** fundo `--primary-strong` no claro (no escuro, usar `--surface` ou um azul-escuro que passe AA com texto claro; decidir e registrar), texto e ícones brancos; item ativo = pílula `bg-surface` com texto `text-primary`; rótulos de grupo "MENU" e "CONTA" em maiúsculas pequenas e brancas com opacidade. Painel de conteúdo branco `rounded-xl` à direita, com margem (como no Sistema CRIE).

## Escala de raio e sombra (`tailwind.config.js`)
- `borderRadius`: `{ DEFAULT: '6px', sm: '4px', md: '8px', lg: '10px', xl: '14px', '2xl': '16px', full: '9999px' }`.
- `boxShadow`: `xs: 0 1px 2px rgb(var(--shadow)/0.05)`, `sm: 0 1px 2px rgb(var(--shadow)/0.06), 0 1px 3px rgb(var(--shadow)/0.04)`, `md: 0 4px 12px -2px rgb(var(--shadow)/0.08)`, `lg: 0 16px 40px -12px rgb(var(--shadow)/0.18)`; `--shadow` 0 0 0. Sombra só em camadas (painel, listas suspensas, modal, toast); cartões internos sem sombra.

## Componentes (contratos; o resto da API fica igual)
- **AppShell:** desktop sem barra superior; `main#conteudo` com `md:pl-60` / `md:pl-16` (recolhido) e painel `md:my-2 md:mr-2 rounded-xl bg-surface shadow-sm min-h-[calc(100dvh-1rem)] px-6 py-5`. Mobile: sem painel, com barra fina.
- **Sidebar:** topo com marca (`/favicon.svg` 24px + "Cadeia de Custódia de Vestígios" ou nome curto) e botão de recolher (`aria-pressed`); SimuladoBadge sob a marca no mock; grupos MENU (itens do perfil) e CONTA; itens `h-9 rounded-md px-3`, ativo em pílula branca com `aria-current`; rodapé com Modo noturno, cartão do usuário (avatar `rounded-full` com `iniciais(nome)`, nome, `rotuloDoUsuario`) e **botão Sair explícito**. Recolhida: só ícones, com `title`. Sai o rótulo de perfil em MAIÚSCULAS espaçadas.
- **Topbar:** só `md:hidden` (hambúrguer, marca, SimuladoBadge). `AppShell` passa `onsair` à Sidebar.
- **format.js:** `export const iniciais = (nome) => …` (primeiro e último nome, maiúsculas, `?` se vazio) + teste.
- **PageHeader:** sem `border-b`; h1 `text-pagina font-semibold`; ações à direita.
- **Card:** `rounded-lg border border-border bg-surface-2` com cabeçalho `px-4 py-3` e título `text-secao` (como os blocos "Paciente"/"Encaminhamento" do Sistema CRIE: fundo de cartão e cabeçalho separado por linha), corpo `p-4`; prop nova opcional `contagem` (pílula muted ao lado do título).
- **Button:** `rounded-md`, altura única 32px mantida (opcional 36px se ficar melhor com a nova fonte, desde que uniforme); primária `bg-primary hover:bg-primary-strong`; perigo mantém vermelho (Recusar); secundária `border bg-surface shadow-xs`.
- **controle.js / Input / Select / Combobox / FileInput:** `rounded-md border-border-strong bg-surface`, foco `border-primary ring-2 ring-primary/20`; Input ganha prop opcional `icone` (ícone à esquerda). Listas suspensas `rounded-md shadow-md p-1`, opções `rounded`. Teclado intocado.
- **estadoVisual.js / StatusBadge:** pílula `inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-apoio font-medium` com fundo do tom; ponto `size-1.5 rounded-full bg-current aria-hidden`; texto sempre presente; Recebido em `teal`.
- **DataTable:** cabeçalho `bg-surface-2 text-apoio text-muted`; `td` só `border-b border-border-row`, última linha sem borda; moldura `rounded-lg border overflow-hidden`; a linha mantém `class="hover…"` como primeira classe; rodapé "Mostrando X–Y de N" sempre que houver itens (fora do `<nav>`), `<nav aria-label="Paginação …">` só com mais de 1 página, botões `size-8 rounded-md` com chevrons e ativo `bg-primary-soft text-primary border-primary/40`; **altura fixa da janela mantida**, recalibrada para o novo shell; botões de ação continuam em colunas próprias (`LARGURA_ACAO`).
- **TabelaDePares:** moldura `rounded-lg`, só linhas horizontais, coluna de rótulos com `bg-surface-2`, uma divisória vertical rótulo|valor.
- **Modal** `rounded-xl shadow-lg`, overlay `bg-text/40`; **ToastHost** `rounded-lg shadow-md`; **SimuladoBadge** `rounded-full`; **HashDisplay, Skeleton** `rounded-md`; **EmptyState/ErrorState** ícone em círculo; **Timeline** caixas `rounded-lg`, nós circulares.
- Ícones novos em `icones.js` conforme necessário (`filter`, `moon`/`sun` se faltarem, `logout`).

## Telas
- **T-01 Login:** manter a estrutura atual feita pelo usuário (card centralizado, ícone de tema no canto do card); trocar valores arbitrários (`rounded-[16px]`, `shadow-[…]`, `rounded-[8px]`) por tokens; aplicar fonte e cores.
- **T-02 Painel:** "Vestígios por estado" vira faixa de KPIs (grade 5×2 no lg com divisórias finas; ícone do estado em quadrado tingido, rótulo `text-apoio`, número grande `tabular-nums`; 10º = marca de não conformidade); sem variação. Ordem: Seus vínculos (se houver), KPIs, Pendências, Lista. Lista: `Card titulo="Vestígios registrados" contagem={consulta.total}`, busca por rótulo com ícone, botão "Filtros" (`aria-expanded`, `aria-controls`) que abre os demais campos, Buscar e Limpar; **abas de estado sem contagem** (novo `AbasDeFiltro.svelte`, `role="group"`, `aria-pressed`).
- **T-05, T-06, T-10, T-11:** cards "Buscar …" viram barra de lista (busca com ícone + Filtros recolhível), mantendo "aplica ao confirmar" (Enter ou Buscar) e Limpar.
- **T-07:** `contagem` nos 3 Cards. **T-09:** lista de etapas `rounded-lg overflow-hidden`, círculos redondos. **T-04, T-08:** `contagem` opcional; T-08 conferir impressão. **T-03, TrocaSenha:** de graça.
- Fora: menu de três pontos (botões de ação continuam visíveis em todas as telas).

## Fatias (cada uma termina com `npm test` e `npm run build` verdes)
1. Fonte e tokens (app.css, tailwind.config.js, package.json da fonte, estadoVisual.js).
2. Shell (AppShell, Sidebar azul, Topbar móvel, ThemeToggle, `iniciais` + teste, print).
3. Componentes base (PageHeader, Card, Button, controle, Input, Select, Combobox, Modal, Toast, SimuladoBadge, HashDisplay, FileInput, Skeleton, Empty/Error, Timeline, StatusBadge + teste SSR).
4. Tabelas (DataTable, TabelaDePares) sem mudar as asserções dos 3 testes SSR atuais + teste novo "1 página: mostra a contagem e não o paginador".
5. Painel e barras de lista (T-02, T-05, T-06, T-07, T-09, T-10, T-11, T-01).
6. Conferência e SYNC: atualizar `claude.md` (seção "Decisões já tomadas" → Visual, e "Design: tokens…") com a nova estética, a data e as decisões; comentário de cabeçalho do `app.css` com a tabela de contraste.

## Validação
- `cd frontend && npm test` (219 + novos) e `npm run build`; `grep -rnE "#[0-9a-fA-F]{3,6}\b|rgb\(" src --include='*.svelte'` (ignorando `href="#…"`); script de contraste sobre os tokens finais.
- Conferência visual (modo mock, `http://localhost:5173`, claro e escuro, 1366×768, 1920×1080 e 375px) de todas as telas, sidebar recolhida/expandida, teclado e pré-visualização de impressão da T-08. Se não houver ferramenta de navegador, dizer que a conferência ficou para o usuário.

## Riscos
- Prints da v4.1 e da dissertação ficam defasados.
- Altura fixa da DataTable e impressão só se conferem no navegador.
- Testes SSR acoplados à marcação (`<tr class="hover`, `1–12 de 30`, um `aria-current="page"`).
- Branco sobre #0B78C9 no limite do AA.
