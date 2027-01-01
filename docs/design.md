# Interface e design

Como a tela do STRONILEAD é construída. As tabelas de estilo e os tokens vivem em `src/index.css`. As regras de comportamento de cada tela estão no `CLAUDE.md`.

## Identidade

| Item | Valor |
|---|---|
| Fonte dos títulos | Space Grotesk (`--font-display`) |
| Fonte do corpo | Geist, com Inter de reserva (`--font-sans`) |
| Azul primário | `#2B59FF` (`brand-600`), botões, links, seleção |
| Laranja de destaque | `#FF6A2B` (`accent-500`), chamada principal e selos |
| Fundo escuro | `ink-950`, com cards em overlays translúcidos de branco |
| Ícones | lucide-react |

O ramp laranja do app é `accent-50` a `accent-600`, sempre com sufixo numérico. `bg-accent` puro é o token semântico do shadcn (hover suave) e não é o laranja.

## Visual novo da STRONIX Gestão

Escolhido pelo Johnny em 27/12/2026, vale só para a Gestão. O Stronilead continua com a identidade acima. Exemplo aprovado: https://claude.ai/artifact/2wNcSPJCAwiACAUHiBCz65.

| Item | Valor |
|---|---|
| Letra | A do aparelho: San Francisco no Mac, iPhone e iPad, Inter no resto. Uma variável só, `--gestao-letra` |
| Tamanhos | Só o título do topo é grande, até 40 px. O resto fica entre 13 e 20 px |
| Cores | A opção "Suave" (Johnny, 27/12/2026: "Muito preto e branco jesus, não fica bom não."): fundo branco e blocos tingidos bem de leve pela cor do assunto. Vermelho também para erro e exclusão |
| Cor do assunto | `data-assunto` no bloco (`azul`, `roxo`, `ciano`, `rosa`, `laranja`, `neutro` ou uma gravidade) e, dentro dele, `bg-tinta` e `bg-tinta-forte` no fundo, `bg-assunto` em barra e ponto, `text-assunto-texto` no número. Em Relatórios, Leads é azul, Clientes é roxo e Financeiro é ciano. A Visão geral é toda laranja, com tons da mesma cor (`gestao/cores.js`). Nas Configurações, Academia é laranja, Equipe é roxo, Vendas é ciano, Leads e alunos é azul e Conexões é rosa. O que abre no body repete a cor com o `useAssunto()` |
| Dinheiro | Recebido é verde, em aberto é amarelo e vencido é vermelho, sempre com o texto junto (Johnny, 27/12/2026) |
| Gravidade | Vermelho é grave, amarelo pede atenção, verde está bem: `grave`, `atencao` e `tranquilo` pintam ponto e barra, e as `-texto` escrevem. Sem leitura, sem cor. A cor nunca vai sozinha |
| Laranja da marca | `bg-marca` (`#EA5636`) pinta. Texto pequeno usa `text-marca-texto`, que tem contraste |
| Botão principal | Laranja mais fechado (`--primary`, `#CF480F`), porque o branco em cima do `#EA5636` não tem contraste. Um por tela |
| Ligar e desligar a função da tela | No topo, à direita, nunca no meio |

- **Tema:** `src/gestao.css`, preso à classe `gestao`. Ele entra pelo `src/app.css`, nunca pelo `index.css`, que o programa da catraca também lê. Ela troca os mesmos tokens do shadcn (`--background`, `--primary`, `--ring`...), então `bg-card` e `text-muted-foreground` funcionam nas duas identidades. A borda sem cor escrita sai no cinza do tema.
- **Marca:** na academia da STRONIX, o logo dela (`src/components/brand/LogoStronix.jsx`) e o nome "STRONIX ACADEMIA" tomam o lugar da marca do Stronilead no menu, na entrada e na aba (Johnny, 28/12/2026). As letras seguem a cor do texto, então o mesmo logo serve ao claro e ao escuro. Quem decide é o `src/lib/marca.js`. A entrada (login, esqueci a senha, convite e avisos de acesso) é laranja nos dois temas, com letra e botão grafite, campo branco e o símbolo gigante flutuando no computador (`EntradaStronix.jsx` e a classe `entrada-stronix` do `entradaStronix.css`, ao lado dela). Ali texto branco ou vermelho não passa no contraste.
- **Peças:** `src/components/gestao/`, do shadcn no estilo Rhea sobre o Radix: `avatar`, `badge`, `button`, `card`, `checkbox`, `dialog`, `dropdown-menu`, `empty`, `field`, `input`, `label`, `popover`, `select`, `separator`, `sheet`, `switch`, `table`, `tabs`, `textarea` e `tooltip`. Peça nova entra quando uma tela precisar dela.
- **O que abre no body** (janela, gaveta, menu, lista, balão, dica) sai de dentro da tela, por isso leva a classe `gestao` na própria peça.
- **No escuro, todo fundo suave é cinza** (Johnny, 28/12/2026: "não estão combinando com o fundo escuro"). Laranja, amarelo, verde e vermelho fracos sobre o preto viram marrom, oliva e vinho. A cor fica só no ícone, na letra, na barra, no ponto e no botão principal. A regra mora no `gestao.css` e vale para todas as telas da Gestão. Tom fraco escrito à mão (`bg-marca/10`, `bg-grave/12`...) leva `dark:bg-foreground/[.12]` ao lado, e o botão laranja desligado fica cinza. O `visualDaGestao.test.js` cobra.
- **Campo dentro do quadro tingido** é branco (`data-slot="quadro"`). Na janela e na gaveta do tema escuro, o campo tem um cinza próprio, senão some no fundo. As duas regras moram no `gestao.css`, e o `visualDaGestao.test.js` cobra.
- **Chave ligada** é verde (`tranquilo`), com a bolinha branca, em toda tela.
- **Botão que ainda não pode gravar** usa `aria-disabled` e diz o que falta. A peça já o desenha apagado; o clique quem segura é a tela.
- **Para usar numa tela:** `gestao` e `bg-background` na raiz, e o arquivo na lista `TELAS_DO_VISUAL_NOVO` do `visualDaGestao.test.js`, que também confere contraste, letra e cor solta nas peças.
- **Quem rola a página é o App**, no canto da janela. A raiz da tela usa `min-h-[calc(100%+2rem)]`, nunca altura fixa com rolador próprio: no monitor largo a barra ficaria no meio, no fim do limite de 1600 px. O cabeçalho que gruda usa `-top-4 md:-top-8`. A exceção é o Pipeline, que rola por coluna.
- **As telas atuais** mudam todas de uma vez, no PR 553 (Johnny, 27/12/2026), cada uma com o desenho aprovado antes. Prontos: Pipeline (`src/views/pipeline/`), Clientes (`src/views/clientes/`), Relatórios (`src/views/relatorios/gestao/`), Leads, Aulas e Visitas (`src/views/leads/`), Meta diária (`src/views/meta/`), Agenda, Grade e Ocupação (`src/views/agenda/gestao/`), Início (`src/views/inicio/`), Visão geral (`src/views/dashboard/gestao/`), Configurações (`src/views/configuracoes/`) e o menu com o topo (`src/components/layout/MenuDaGestao.jsx` e `cascaDaGestao.js`). Trocar só as cores não basta: a maior parte das telas tem cor e caixa escritas à mão.

## Componentes

- **shadcn/ui**, estilo `new-york`, ícones lucide, alias `@/` para `src/`. Os componentes base ficam em `src/components/ui/` com nome em minúsculas (`button.jsx`, `dialog.jsx`, `tabs.jsx`).
- **Primitivo novo e complexo** (modal, menu, tooltip, tabs, combobox) usa componente shadcn (`npx shadcn@latest add`) e a skill `shadcn`, não se constrói à mão.
- **Não adicionar via shadcn:** `avatar` e `skeleton`. Colidem com `src/components/ui/Avatar.jsx` e `src/components/ui/Skeleton.jsx` do app em sistema de arquivos que não diferencia maiúsculas.
- **Legado:** `Btn`, `SettingsCard`, `Field` e as telas antigas seguem como estão. Migram para shadcn quando a tela passar por redesign.
- **Classes:** `cn()` de `@/lib/utils` para condicionais, tokens semânticos (`bg-background`, `text-muted-foreground`, `border-border`) em código novo, `flex gap-*` no lugar de `space-*` e `size-N` no lugar de `w-N h-N`.
- **Raios:** os `rounded-*` do Tailwind não foram redefinidos, para não mudar o visual atual.

## Como se desenha uma tela nova

1. Comece pela skill `frontend-design`.
2. Redesign apresenta 2 ou 3 mockups antes de virar código.
3. Reuse os tokens e componentes acima. Cor e espaçamento nunca vão soltos.
4. Revise com `web-design-guidelines` antes de concluir (foco, teclado, formulário, estados vazios e de erro).
5. Texto da tela passa pelo humanizer e fica em português, direto.

## Acessibilidade e comportamento

Regras praticadas nas telas de entrada (`src/views/auth/`) e nas Rotinas. Os formulários grandes, como o Novo lead e o cadastro do cliente, ainda não seguem todas. Use nas telas novas:

- Erro de campo em região viva educada (`aria-live="polite"`) presente desde o primeiro render, e foco no primeiro campo com erro.
- Erro fora de campo com `role="alert"` e aviso com `role="status"`.
- Janela (`Dialog`, do Radix) devolve o foco ao elemento que a abriu. Na apresentação das Rotinas, o foco inicial vai ao botão principal, porque o primeiro focável seria um indicador de passo, não a ação principal. Faça o mesmo onde essa situação se repetir. Outras janelas, como o Novo lead, focam o primeiro campo.
- Animação de entrada com `motion-reduce:` e sem a classe `fade-in` solta do `index.css` (ela vence o `motion-reduce`).
- Rolador horizontal leva `overscroll-x-contain`.
- Abrir ficha é `<a href>`, para Ctrl+clique e "Abrir em nova aba" funcionarem.
- Dado pessoal não entra no endereço, na query nem no título da aba. `title` e `alt` podem levar nome (o `Avatar` usa o nome no `alt`), e o `src/lib/sentryScrub.js` os mascara antes de o Sentry receber.

## Estados e dados na tela

- Tela de lista e de painel guarda filtro, mês e sub-tela no endereço (`src/lib/screenParams.js`), então F5 e o link colado mantêm o recorte.
- Leitura de dados obedece ao portão de inatividade (`listenersActive`): sem ninguém na tela, as assinaturas param.
- Erro de render fora do conteúdo é coberto por `ModalErrorBoundary`, `SilentErrorBoundary` e `ScreenErrorBoundary` (`src/components/ErrorBoundary.jsx`).

## Celular

A tela funciona no celular, mas o layout mobile está em segundo plano por decisão do Johnny (28/09/2026), registrada só aqui, sem registro no `CLAUDE.md`. Não abra tarefa mobile por conta própria. O que já existe, como o menu em gaveta e o rodapé que quebra linha, segue valendo.

## Quando não se aplica

Funções de `api/`, scripts e módulos de `src/lib/` sem tela não têm critério visual.
