# Risco de abandono — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada cliente ganha um risco de abandono (Alto, Médio ou nenhum), calculado todo dia de manhã pelas presenças da catraca, mostrado na ficha, na aba Presenças refeita, em Clientes e nas Metas, com tarefa na Meta do professor e limites configuráveis por academia.

**Architecture:** Uma conta pura (`src/lib/faltosos/risco.js`) decide o risco a partir do resumo da presença do lead. A conta diária dos faltosos (`planoDiario.js` e `api/_faltososDiario.js`) passa a gravar `lead.risco` e a abrir e fechar a tarefa de risco no mesmo documento de `stronix_faltosos` (`status: 'risco'`). A tela só lê.

**Tech Stack:** React 19, Tailwind v4, shadcn, Vitest (jsdom nas telas), firebase-admin.

**Spec:** `docs/superpowers/specs/2026-12-01-risco-de-abandono-design.md`. **Mockups:** `docs/superpowers/specs/mockups/2026-12-01-risco-de-abandono.html` (pílula na ficha "Ficha com risco", Clientes, Meta do professor, Configurações; a vista "Aba Presenças (detalhe)" desse arquivo foi descartada) e `docs/superpowers/specs/mockups/2026-12-02-aba-presencas.html` (proposta **B**, a escolhida). Leia no `CLAUDE.md`: "Faltosos e importação da Next Fit" (inclui "Faltosos pela catraca"), "Meta diária do professor", "Presenças na ficha", "Cabeçalho da ficha", "Clientes", "Catraca" e o "Padrão de UI".

**Regras:** `src/lib/faltosos/` não importa pacote (`faltosos.imports.test.js`; arquivo novo entra na lista). Dia é texto `AAAA-MM-DD` de Brasília. Filtro de tela mora no endereço (`screenParams.js`). Mudou regra do Firestore, publica no console antes do merge (o Johnny publica). Commits em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. UI nova começa pela skill `frontend-design`, seguindo os mockups.

---

### Task 1: A conta do risco

**Files:** Create `src/lib/faltosos/risco.js`; Modify `src/lib/faltosos/configFaltosos.js` (`normalizarRisco`, e `normalizarConfigFaltosos` devolve `risco`); Modify `api/_catracaPresenca.js` (`JANELA_DO_RESUMO` = 49); Tests `src/lib/__tests__/faltosos.risco.test.js`, `faltosos.imports.test.js`, `api/__tests__/catracaPresenca.test.js` (o caso do corte passa a 48 dias).

- [ ] Padrões (`RISCO_PADRAO`): `quedaAlto: 50, quedaMedio: 30, baseMinima: 4, diasNovo: 60, novoAlto: 0, novoMedio: 1, tarefaMedio: false`. `normalizarRisco(raw)` aplica os limites da spec (seção 1) campo a campo e cai no padrão quando o campo é inválido ou quebra a ordem (`quedaMedio < quedaAlto`, `novoAlto < novoMedio`).
- [ ] `riscoDe({ lead, estado, hojeDia, agora, config })` devolve `null` ou `{ nivel, tipo, motivo, antes, agora, queda, semanas, desde: null }` (o `desde` é preenchido pela conta diária). Regras da spec, seção 1: só contrato ativo ou a vencer (`situacaoDoContrato`), fora quem está `faltando`; janelas pelo `lead.presenca.dias` (as últimas 2 semanas = hoje e os 13 dias antes; as 4 anteriores = os 28 dias antes delas); `semanas` = 6 contagens de 7 dias, da mais antiga à atual; aluno novo pelo `clienteSince` (entre 14 e `diasNovo` dias); o maior nível vence e, no empate, o tipo `novo`. Motivos: "Vinha 6 vezes a cada 2 semanas, veio 2 nas últimas 2." e "Matriculou há 25 dias e não veio nas últimas 2 semanas." / "…e veio 1 vez nas últimas 2 semanas.". `queda` inteira, arredondada para baixo.
- [ ] Testes (com `TZ=UTC` também): cada nível de cada sinal, abaixo da base, aluno novo antes de 14 dias, faltoso e contrato não ativo de fora, empate, config com campo inválido, a média com 4 semanas e base 0 (não entra).
- [ ] Commit `feat: conta do risco de abandono`.

### Task 2: A conta diária grava o risco e a tarefa

**Files:** Modify `src/lib/faltosos/planoDiario.js`, `api/_faltososDiario.js`, `firestore.rules`; Tests `faltosos.planoDiario.test.js`, `api/__tests__/faltososDiario.test.js` e o teste das regras dos faltosos (`faltososRules.test.js`).

- [ ] `planejarDia` devolve também `riscos: [{ leadId, risco }]` (só quando o `risco` do lead mudou, comparando sem o `calculadoEm`; o `desde` mantém o dia de entrada no nível e muda quando o nível muda) e trata o estado `status: 'risco'`:
  - risco que vira tarefa (alto; médio só com `tarefaMedio`) e o aluno sem estado aberto (`faltando` ou `risco`): nasce o estado `status: 'risco'`, com o `professorId` do cadastro e a tarefa pendente `{ tipo: 'risco', status: 'pendente', marco: null, urgente: false, inicioFalta: hojeDia, criadaEm: hojeDia, importacaoId: 'catraca-<dia>', feitaEm: null, feitaPor: null, feitaPorNome: null, canal: null, resultado: null }` (o formato da `tarefaDoPeriodo`);
  - estado `risco` e o risco caiu (ou deixou de valer tarefa): fecha a tarefa pendente como `voltou` e `status: 'ok'`;
  - estado `risco` e o aluno passou do marco de falta: a regra dos faltosos tem precedência e o estado vira `faltando` (o período começa na última presença, como hoje).
- [ ] O servidor grava `lead.risco` com `update` só desse campo na mesma transação por aluno (relendo o lead), com `calculadoEm: hojeDia`. O aluno que só mudou o risco também entra no laço das transações.
- [ ] Regra do Firestore: `professorFaltosoOk` aceita fechar a tarefa do estado com `status` `faltando` **ou** `risco` (confira a regra e o teste dela; o professor continua só podendo passar a tarefa de `pendente` a `feita` ou `voltou`). Confira se as regras dos leads deixam o navegador gravar `risco`; se deixam qualquer campo, como os outros derivados, anote no CLAUDE.md.
- [ ] A Meta do professor (`useFaltososDoProfessor`, `metaProfessor.js` `ehPendente`) passa a separar `faltando` e `risco`; os Feitos contam os dois.
- [ ] Commit `feat: conta diária grava o risco e a tarefa de risco do professor`.

### Task 3: A pílula na ficha e Clientes

**Files:** Create `src/components/profile/RiscoPilula.jsx`; Modify o cabeçalho da ficha (onde mora a dica do estado ao lado da etiqueta), a tela Clientes, `src/lib/screenParams.js` (`risco` na tabela de Clientes) e o módulo de lista de Clientes se o filtro morar lá; Tests jsdom e de `screenParams`.

- [ ] `RiscoPilula({ risco, onClick })`: as 6 barrinhas (`semanas`, as 2 últimas na cor do nível, `aria-hidden`) e o texto "Risco alto · −67%" ou "Risco médio · aluno novo"; `title` e `aria-label` com o motivo. Cores: alto rose-700 sobre rose-100 (escuro rose-300 sobre rose-500/15), médio amber-800 sobre amber-100 (escuro amber-300).
- [ ] Ficha: para cliente, a dica ao lado da etiqueta de estado sai; a pílula entra ali quando `lead.risco` existe e o módulo está ligado. O clique leva à aba Presenças. O lead mantém o "Chegou por…".
- [ ] Clientes: coluna Risco com a pílula (ou vazio) e a pílula de filtro "Risco" (`MultiControl`, opções Alto e Médio) no endereço `risco=alto,medio`, ausente = todos.
- [ ] Commit `feat: pílula do risco na ficha e filtro de risco em Clientes`.

### Task 4: A aba Presenças refeita (proposta B)

**Files:** Modify a aba Presenças da ficha (`PresencasTab`) e `src/lib/faltosos/fichaPresencas.js`; Tests `presencasFicha.behavior.test.js` e `fichaPresencas.test.js`.

- [ ] Siga o mockup B: um mês grande com setas (abre no mês de hoje; o anterior até o mês mais antigo com presença, lendo os meses sob demanda pelo `usePresencasDoAluno`), a hora de chegada em cada dia com presença (azul catraca, verde-água agenda), os dias sem vir listrados em rosa depois da última presença quando há risco ou falta, a legenda, e à direita o estado (risco com motivo, desde e antes, agora e queda; "Em dia" com as vezes em 30 dias; faltoso, "Sem vir há N dias") e os três fatos (última presença, vezes em 30 dias e os dias que costuma vir: dia da semana com presença em pelo menos 40% das semanas dos últimos 90 dias).
- [ ] Mantém: o detalhe de um dia ao clicar (linha `aria-live`), o teclado no mês (setas, Home, End, um dia no Tab), os textos para leitor de tela e o tema escuro. A faixa "Sem vir há X dias" do cabeçalho da ficha continua como está.
- [ ] Commit `feat: aba Presenças refeita com o risco de abandono`.

### Task 5: Metas e Configurações

**Files:** Meta do professor (`ProfessorMetaScreen.jsx`, `AgoraFalta.jsx`, a barra "Foco em"), Meta do consultor (`AgoraCard.jsx`, perto da `PresencaFaixa`), Configurações (um bloco "Risco de abandono" montado na `PaceSection` abaixo do Faltosos, só no modo catraca).

- [ ] Meta do professor: a barra "Foco em" ganha "Em risco" (com a contagem) ao lado de Faltosos; o bloco Agora da tarefa de risco usa a frase "Ainda vem, mas caiu de 6 para 2 vezes a cada 2 semanas." (ou a do aluno novo) e a `RiscoPilula`; as ações são as mesmas do faltoso.
- [ ] Meta do consultor: a `RiscoPilula` ao lado da `PresencaFaixa` no bloco Agora, quando o lead tem risco.
- [ ] Configurações: o bloco "Risco de abandono" com os campos da spec (grava `stronix_config/faltosos.risco` com `merge`, um campo por vez, como o bloco Faltosos) e o texto "Vale a partir da próxima conta.".
- [ ] Commit `feat: risco de abandono nas Metas e nas Configurações`.

### Task 6: Documentação, verificação e PR

- [ ] `CLAUDE.md`: uma seção "Risco de abandono" (regras, onde é calculado, onde aparece, a tarefa `status: 'risco'`, a configuração) e a aba Presenças nova em "Presenças na ficha".
- [ ] Com o harness local `src/__repro__/` fora da pasta: `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] Push e PR "feat: risco de abandono", dizendo: a regra do Firestore a publicar antes do merge, o `scripts/backfill-presenca-resumo.js stronix-crm-app` a rodar de novo depois do deploy (janela de 49 dias), que o risco aparece a partir da conta da manhã seguinte e que nada foi testado com dado real.
