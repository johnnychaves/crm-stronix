# 2C: a faixa "Sem vir" e a aba Presenças na ficha

status: rascunho

Spec: `docs/superpowers/specs/2026-10-16-professor-pr2-em-tres-partes-design.md` (seção 2C) e `docs/superpowers/specs/2026-10-02-professor-e-faltosos-design.md` (seção "A ficha"). O mockup aprovado pelo Johnny em 30/11/2026 é a variação B, faixa e calendário: `docs/superpowers/specs/mockups/2026-11-30-ficha-presencas.html`.

**Objetivo:** quem abre a ficha de um cliente faltando vê, embaixo do cabeçalho, quantos dias faz que ele não vem. A aba Presenças mostra os dias em que ele veio num calendário de três meses.

**Tudo fica atrás do módulo `faltosos` (Stronix 2.0).** Sem o módulo, a ficha fica igual à de hoje e não lê nada novo. As regras do Firestore não mudam: `stronix_faltosos` e `stronix_presencas` já são lidas por todo membro com o módulo (PR 2A).

## Decisões

- **P1. A faixa, e não o selo.** Ela aparece só para o cliente (`isClient`) cujo estado em `stronix_faltosos/{leadId}` é `faltando`. Fica embaixo da faixa de quatro blocos do cabeçalho, presa ao cartão.
  - Em âmbar, a faixa diz "Sem vir há 17 dias, desde 13/11." e, embaixo, quem cuida: "O contato está na Meta de Heloísa." com a tarefa pendente, "Heloísa já fez o contato em 24/11." com a tarefa feita e "Sem professor ligado." sem professor.
  - No urgente (`urgente: true`), a faixa fica rosa e a segunda frase é "O contrato termina em 12/12, daqui a 12 dias."
  - O link "Ver presenças" troca para a aba e leva o foco até ela.
  - Quem vê a faixa: todo mundo que abre a ficha, o professor incluído.
- **P2. Os dias contam no calendário de Brasília.** Vale o `diasSemVir` (`metaProfessor.js`) com o `hojeEmBrasilia()`, a mesma conta da Meta do professor, e o mesmo instante serve a ficha toda.
- **P3. Aba `presencas`** (`/ficha/<id>/presencas`), em `FICHA_TABS`, depois de Indicações. Ela só existe para cliente com o módulo. Para os outros, o link abre a Linha do tempo, pela mesma regra do `activeProfileTab`. Com o aluno faltando, a aba leva um ponto âmbar, ou rosa no urgente.
- **P4. Leitura pelo id, sem consulta.** Os documentos são `stronix_presencas/{leadId}_{AAAA-MM}`, então a aba lê três `getDoc` por página (o mês de hoje e os dois anteriores) e "Ver meses anteriores" lê mais três. Assim não precisa de índice, e os documentos semanais antigos do script, que têm outro id, ficam de fora. A leitura acontece só com a aba aberta, uma vez por montagem da ficha. Quando uma página volta sem nenhum documento, o botão some.
- **P5. O topo da aba.** Mostra as "N presenças nos últimos 30 dias", contadas de hoje para trás em 30 dias de calendário, e a última presença ("13/11, sex", "há 17 dias"). A última presença é a maior entre a guardada no estado e a dos meses lidos. Embaixo vem a legenda: Catraca (azul), Aula pela agenda (verde-água) e Sem vir (listrado), esta só quando o aluno está faltando.
- **P6. O calendário.**
  - Os meses ficam em colunas de segunda a domingo: três por linha no computador e um por vez abaixo de `md`. O título de cada mês traz quantas presenças ele teve.
  - Cada dia é um botão com `aria-label` completo ("13/11: catraca às 07h04") e `aria-pressed`. Clicar num dia mostra o detalhe numa linha `aria-live="polite"` embaixo dos meses, e clicar de novo limpa.
  - Os dias depois de hoje ficam vazios e não são botões.
  - Hoje tem contorno.
  - Com o aluno faltando, os dias entre a última presença e hoje ficam listrados.
  - O dia com catraca e agenda fica com as duas cores, metade de cada.
- **P7. As cores.** Catraca em `brand-600` e agenda em `teal-600`, com o texto branco (contraste conferido). As listras são âmbar ou rosa, conforme o urgente. O tema escuro ganha as variantes `dark:`. Pílulas, rótulos e texto ficam em frase normal.
- **P8. Ficha de lead.** Não tem faixa nem aba, e o link `/presencas` cai na Linha do tempo.

## Arquivos

- Novo `src/lib/faltosos/fichaPresencas.js`, puro e sem import de pacote, com estas funções:
  - `faixaDe(estado, hojeDia, nomeDoProfessor)` devolve `{ dias, desde, urgente, termina, faltamProFim, quem }` ou null;
  - `mesesDaPagina(hojeDia, pagina)`;
  - `idDoMes(leadId, mes)`;
  - `juntarDias(docs)` devolve um Map de dia para `{ hora, origens, modalidades }`;
  - `presencasEm30(dias, hojeDia)`;
  - `ultimaPresenca(dias, estado)`;
  - `celulasDoMes(mes, dias, { hojeDia, semVirDesde })`;
  - `rotuloDoDia(dia, info)`.
- Novo `src/hooks/useFaltosoDoAluno.js`. Faz um `getDoc` de `stronix_faltosos/{leadId}` com a academia junto, só com `enabled`.
- Novo `src/hooks/usePresencasDoAluno.js`. Faz os `getDoc` por mês e cuida das páginas, do "Carregando", do erro com "Tentar de novo" e do `semMais`, guardando a chave da academia e do lead.
- Novo `src/components/profile/FaltaBanner.jsx`, a faixa.
- Novo `src/components/profile/PresencasTab.jsx`, com o resumo, a legenda, os meses, o detalhe e o "Ver meses anteriores".
- `src/lib/routes.js` ganha `presencas: 'presencas'` em `FICHA_TABS`.
- `src/views/LeadProfileView.jsx` ganha:
  - `presencasOn = freepassOn && isClient`;
  - a regra do `activeProfileTab`;
  - o `TabsTrigger` com o ponto;
  - o `TabsContent`;
  - a faixa embaixo da `ProfileHeaderBand`;
  - o `goToPresencas`.
- Testes:
  - `src/lib/__tests__/fichaPresencas.test.js`, para as contas: 30 dias, virada de mês, listras, catraca com agenda e urgente.
  - `src/lib/__tests__/presencasFicha.behavior.test.js`, em jsdom, com o Firestore falso: a faixa âmbar e a rosa, o link levando à aba, o calendário, o clique no dia, o "Ver meses anteriores", lead sem aba e sem leitura, e o módulo desligado sem leitura.
  - `profileLinks.test.js`, que passa a cobrar a aba nova com o cliente e o módulo.
  - `faltosos.imports.test.js`, com o `fichaPresencas.js` na lista dos puros.
- `CLAUDE.md`, seção nova "Presenças na ficha", e as menções do 2C em "Faltosos e importação da Next Fit".

## Tarefas

1. As contas puras de `fichaPresencas.js`, com os testes antes (TDD).
2. `FICHA_TABS` e a regra do `activeProfileTab`, cobrindo o `profileLinks.test.js` e o de lead.
3. `useFaltosoDoAluno` e `FaltaBanner`, ligados na ficha, com os testes de comportamento da faixa.
4. `usePresencasDoAluno` e `PresencasTab`, ligados na ficha, com os testes de comportamento da aba.
5. Conferência no navegador com o harness local (claro e escuro, 1280 e 375 px) e `npm run lint && npm test && npm run verificar:sentry && npm run build`.
6. `CLAUDE.md`, revisão de código em leitura e PR. O merge espera o Johnny.

## Riscos

- O estado do faltoso é lido uma vez por abertura da ficha. Uma importação feita com a ficha aberta só aparece depois de reabrir, e isso é aceito.
- A STRONIX só tem presenças a partir de 02/11/2026. Os meses de antes aparecem vazios, e "Ver meses anteriores" some na primeira página sem nada.
- Os dias de calendário no navegador do Brasil batem com Brasília. Uma academia fora do fuso vê o dia de Brasília, como no resto dos faltosos.
