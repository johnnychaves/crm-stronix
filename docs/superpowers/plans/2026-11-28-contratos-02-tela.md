# Contratos, PR 2: a tela Contratos

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, a seção Configurações → Contratos vira a tela da proposta A do mockup: uma tabela com os contratos e os freepass, pílulas de filtro e uma gaveta que edita os dois, com o tipo, a regra de trancamento e o parcelamento no cartão. Sem o módulo, nada muda.

**Arquitetura:** a leitura e a validação dos campos novos são puras, em `src/lib/contratosRegras.js`. A gravação mora em `src/lib/contratosWrites.js`: o contrato em `stronix_planos` e o freepass em `stronix_config/general.freepassTypes`, pelas regras de `src/lib/visitante.js`. A tela (`src/views/settings/contratos/`) tem a tabela (`ContratosSection`) e a gaveta (`ContratoGaveta`, sobre o `Sheet` do shadcn). Os filtros moram no endereço, na tabela `settings` do `screenParams.js`. O `FreepassTypesPanel` sai, porque o freepass passa a ser editado na gaveta.

**Stack:** React 19, Vite, Tailwind v4, shadcn (Sheet, RadioGroup, Switch), Vitest (jsdom nos testes de tela).

**Spec:** `docs/superpowers/specs/2026-11-28-contratos-e-configuracoes-design.md`, seções 2 e 3. Mockup: `docs/superpowers/specs/mockups/2026-11-28-contratos.html`, proposta A. A pílula Linha do mockup não entra: a spec só tem Todos, Contratos, Freepass e Modalidade.

**Decisões deste plano** (a spec não fixa; o Johnny pode mudar):
- Trancamento: até 365 dias e até 12 vezes. Vazio é sem limite.
- Duração: de 1 a 120 meses.
- Contrato novo nasce como o ausente: tranca sem limite, à vista e disponível para venda. A duração começa em 1 mês, como no diálogo de Planos de hoje.
- O texto da gaveta só diz o que já é verdade neste PR. O Trancar da ficha passa a respeitar a regra no PR 3.
- Freepass não se exclui, como hoje: ele sai do lançamento pela chave "Disponível para lançar".
- Fechar a gaveta com mudanças não pede confirmação.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/contratosRegras.js` (novo) | leitura do tipo, da regra de trancamento e do parcelamento, textos, rascunho, validação, gravação e linhas da tabela |
| `src/lib/contratosWrites.js` (novo) | gravar e excluir contrato, motivo para não excluir e gravar freepass |
| `src/lib/screenParams.js` | `tipo` e `mod` na tabela `settings` |
| `src/views/settings/contratos/ContratosSection.jsx` (novo) | cabeçalho, pílulas e tabela |
| `src/views/settings/contratos/ContratoGaveta.jsx` (novo) | a gaveta do editor |
| `src/views/settings/SettingsView.jsx` | a seção Contratos usa a tela nova |
| `src/views/settings/SchedulingSection.jsx` | sai o painel de freepass, a prop `semFreepass` e a `freepassTypes` |
| `src/views/settings/CatalogsSection.jsx` | saem `title` e `hint`, que só a seção Contratos usava |
| `src/views/settings/FreepassTypesPanel.jsx` e `src/lib/__tests__/freepassTypesPanel.test.js` | saem |
| `src/lib/__tests__/contratosRegras.test.js`, `contratosWrites.test.js`, `screenParams.contratos.test.js` e `contratosSection.behavior.test.js` (novos) | testes |
| `src/lib/__tests__/schedulingSectionFreepass.test.js` | com o módulo, Agendamento não mostra mais o freepass |
| `CLAUDE.md` | as regras novas |

O código completo de cada arquivo novo está no commit deste PR. Abaixo, cada tarefa traz o contrato (as funções, os nomes e os testes) e o que cada arquivo precisa fazer.

---

### Tarefa 1: as regras dos contratos, puras

**Arquivos:** `src/lib/contratosRegras.js` (novo) e `src/lib/__tests__/contratosRegras.test.js` (novo).

- [ ] **Passo 1: o teste que falha.** Ele cobre:
  - **Sem os campos novos**, o contrato é o de antes: `tipoDoPlano({})` dá `'sem_recorrencia'`, `regraDeTrancamento({})` dá `{ permite: true, maxDias: null, maxVezes: null }` e `parcelasNoCartao({})` dá 1.
  - **Leitura dos campos gravados:**
    - número fora da faixa vira `null` (sem limite) no trancamento e 1 no parcelamento;
    - `permite: false` zera os dois números.
  - **Textos:**
    - "Não tranca", "Sem limite", "Até 90 dias, 2 vezes", "Até 1 dia" e "Até 1 vez";
    - "À vista" e "Em até 12x no cartão";
    - "1 mês" e "12 meses".
  - **Rascunho:** `rascunhoDoPlano(plano)` traz os números como texto. O novo (`null`) nasce `{ id: null, name: '', value: '', durationMonths: '1', modalityIds: [], active: true, trancaPermite: true, trancaDias: '', trancaVezes: '', parcelaPermite: false, parcelas: '' }`.
  - **Validação:** `problemaDoContrato(rascunho, planos)` dá o primeiro problema, na ordem dos campos:
    - nome vazio;
    - nome repetido, sem caixa e sem os espaços das pontas;
    - duração fora de 1 a 120;
    - valor que não se lê;
    - dias de trancamento fora de 1 a 365;
    - vezes fora de 1 a 12, só com o trancamento ligado;
    - parcelas fora de 2 a 24, só com o parcelamento ligado.
  - **Gravação:** `planoDoRascunho(rascunho)` grava `{ name, value, durationMonths, modalityIds, active, tipo: 'sem_recorrencia', trancamento: { permite, maxDias, maxVezes }, parcelasCartao }`. Com o trancamento desligado, grava `{ permite: false, maxDias: null, maxVezes: null }`; sem parcelamento, `parcelasCartao: 1`.
  - **Linhas da tabela:** `linhasDeContratos(planos, freepassTypes, { tipo, modalidade })` põe os fora da venda (e os freepass desligados) no fim. O `tipo` (`'contratos'` ou `'freepass'`) esconde o outro bloco. A `contagem` (`todos`, `contratos`, `freepass`) segue a modalidade e não o tipo.
- [ ] **Passo 2:** `npx vitest run src/lib/__tests__/contratosRegras.test.js` deve falhar.
- [ ] **Passo 3: o arquivo.** Exporta:
  - as constantes `TIPOS_CONTRATO`, `TIPO_TEXTO`, `TRANCA_MAX_DIAS` (365), `TRANCA_MAX_VEZES` (12), `PARCELAS_MIN` (2), `PARCELAS_MAX` (24) e `DURACAO_MAX` (120);
  - as funções do passo 1.

  Só importa `parseValorBRL` e `valorToInput` de `./format.js` e `planModalityIds` de `./planos.js`, que não importam nada.
- [ ] **Passo 4:** o teste passa.

### Tarefa 2: os filtros no endereço

**Arquivos:** `src/lib/screenParams.js` e `src/lib/__tests__/screenParams.contratos.test.js` (novo).

- [ ] **Passo 1: o teste que falha.**
  - `readScreenParams('settings', '?tipo=freepass&mod=m2', { modalidades: ['m1', 'm2'] })` dá `tipoContrato: 'freepass'` e `modalidadeContrato: 'm2'`.
  - Valor que não vale, ou modalidade sem o `ctx`, dá `null`.
  - `screenParamsQuery` escreve `?tipo=contratos&mod=m1` e, no padrão, nada.
- [ ] **Passo 2:** rodar e conferir que falha.
- [ ] **Passo 3:** logo depois de `situacaoEquipe`:

```js
const tipoContrato = umDe('tipoContrato', ['contratos', 'freepass']);
const modalidadeContrato = param(
  'modalidadeContrato',
  (raw, ctx) => ((ctx.modalidades || []).includes(raw) ? raw : null),
  (v, ctx) => ((ctx.modalidades || []).includes(v) ? v : null),
);
```

  e, em `TABELA.settings`, depois de `acesso`: `tipo: tipoContrato, mod: modalidadeContrato`.
- [ ] **Passo 4:** o teste novo, o `screenParams.test.js` e o `filtrosNoEndereco.sweep.test.js` passam.

### Tarefa 3: a gravação

**Arquivos:** `src/lib/contratosWrites.js` (novo) e `src/lib/__tests__/contratosWrites.test.js` (novo, com `firebase.js`, `firebase/firestore`, `settingsLeads.js` e `funnels.js` trocados por dublês).

- [ ] **Passo 1: o teste que falha.**
  - **Gravar contrato:**
    - o contrato novo entra com `order` igual ao maior mais 1 e `createdAt`;
    - editar sem trocar o nome só grava o plano com `merge`;
    - renomear lê os leads por `currentPlanName` e leva o nome novo a eles em lotes de 400, devolvendo `{ leadsMudaram: true }`.
  - **Excluir:**
    - `motivoParaNaoExcluir` diz `"Start" está em uso por 1 lead. Tire da venda em vez de excluir.` ou `"Start" tem 2 contratos vendidos. Tire da venda em vez de excluir.`, e `null` quando pode excluir;
    - `excluirContrato` apaga o plano.
  - **Gravar freepass:** `gravarFreepass(db, tipos, rascunho)` grava a lista inteira em `config/general` com `merge`, com o padrão trocado pelo `saveFreepassType`.
- [ ] **Passo 2:** rodar e conferir que falha.
- [ ] **Passo 3:** o arquivo, com `gravarContrato(db, { plano, payload, planos })`, `motivoParaNaoExcluir(db, plano, contratos)`, `excluirContrato(db, plano)` e `gravarFreepass(db, tipos, rascunho)`. O renomear é o mesmo do diálogo de Planos dos Catálogos: `leadsWhere` lido na hora e `commitOpsInChunks` de 400.
- [ ] **Passo 4:** o teste passa.

### Tarefa 4: a tabela e a gaveta

**Arquivos:** `src/views/settings/contratos/ContratosSection.jsx` e `ContratoGaveta.jsx` (novos), e `src/lib/__tests__/contratosSection.behavior.test.js` (novo, jsdom, com o `contratosWrites.js` trocado por um dublê).

- [ ] **Passo 1: o teste de comportamento que falha.**
  - **Tabela:**
    - o contrato ativo mostra "Sem recorrência", "12 meses", o valor por mês, "Até 90 dias, 2 vezes" e "Em até 12x no cartão";
    - o sem campos mostra "Sem limite" e "À vista";
    - o fora da venda vem no fim, com "Fora da venda";
    - depois vem a linha "Freepass" e o freepass com "Padrão", "2 aulas" e "Grátis".
  - **Pílulas:** levam a contagem e filtram pelo tipo. O `?mod=m2` do endereço filtra pela modalidade.
  - **Gaveta de um contrato:** os três cartões do tipo vêm desligados, e o texto diz "O tipo não muda depois de criado.". Os campos vêm preenchidos, e a gaveta diz "Dá R$ 109,00 por mês.".
  - **Contrato novo:** grava pelo `gravarContrato` com `tipo`, `trancamento` e `parcelasCartao`, e a gaveta fecha.
  - **Sem nome:** o novo não grava e diz "Dê um nome ao contrato." na região `role="status"`.
  - **Freepass novo:** no novo, escolher o cartão Freepass troca os campos. Grava pelo `gravarFreepass` com a lista de tipos e o rascunho.
  - **Excluir em uso:** o contrato em uso não se exclui, e o motivo aparece na região de status.
- [ ] **Passo 2:** rodar e conferir que falha.
- [ ] **Passo 3: `ContratosSection`.**
  - **Cabeçalho:** o `SettingsSectionHeader` com o título "Contratos", a frase da spec e o botão "Novo contrato".
  - **Pílulas:**
    - o grupo Todos, Contratos e Freepass, com a contagem, no molde das pílulas de situação da Equipe;
    - o `FilterChip` de Modalidade;
    - os dois no endereço pelo `useScreenParams('settings', { modalidades })`.
  - **Tabela:**
    - fica dentro de um cartão com `overflow-x-auto overscroll-x-contain` e largura mínima de 880px;
    - colunas Contrato, Tipo, Duração, Valor, Trancamento e Parcelamento;
    - a linha toda abre a gaveta com o mouse, e o nome é um botão para o teclado;
    - o bloco Freepass é uma linha de título;
    - tabela vazia: "Nenhum contrato ainda. Crie o primeiro em “Novo contrato”." ou "Nada com esse filtro.".
- [ ] **Passo 4: `ContratoGaveta`.**
  - **Casca:** o `Sheet` pela direita, com 520px no máximo e `z-[130]`, como o Novo lead. Título e descrição pelo `SheetTitle` e pelo `SheetDescription`, e o rodapé com "Excluir" (só no contrato que já existe), "Cancelar" e "Salvar".
  - **Tipo:** um `RadioGroup` de três cartões, desligado na edição. Com recorrência fica sempre desligado, com "Em breve".
  - **Campos do contrato:** nome; modalidades em botões de alternar; duração e valor total, com "Dá R$ X por mês."; trancamento com a chave Permite e os dois números opcionais; parcelamento no cartão com a chave e o número; e "Disponível para venda".
  - **Campos do freepass:** nome; modalidade em rádio; "Vale por" (Dias de acesso ou Aulas); quantidade; "Padrão da modalidade"; e "Disponível para lançar".
  - **Avisos:** os problemas e os motivos para não excluir aparecem numa região `role="status"` do rodapé.
  - **Chaves:** as duas "Permite" levam nome próprio para o leitor de tela: "Permite trancamento" e "Permite parcelamento no cartão".
- [ ] **Passo 5:** o teste passa.

### Tarefa 5: a SettingsView usa a tela nova, e o painel antigo sai

- [ ] **Passo 1: SettingsView.**
  - O bloco `secao === 'contratos'` passa a ser `<ContratosSection db planos freepassTypes modalities onLeadsChanged={reloadLeads} />`.
  - Sai o import do `FreepassTypesPanel`.
  - Modalidades e unidades perde o `semFreepass` e o `freepassTypes`.
- [ ] **Passo 2: SchedulingSection.** Saem:
  - o `FreepassTypesPanel`;
  - a prop `semFreepass`;
  - a prop `freepassTypes`.

  O `freepassOn` continua tirando o painel de aulas experimentais.
- [ ] **Passo 3: CatalogsSection.**
  - Saem `title` e `hint`, e o `repete` vira `Boolean(only)`.
  - O "Adicione em …" do diálogo de Planos volta a ser "Adicione em Agendamento.", porque com `only` o Planos não aparece.
- [ ] **Passo 4:** apagar o `FreepassTypesPanel.jsx` e o teste dele. Os dois casos do teste foram para o `contratosSection.behavior.test.js`.
- [ ] **Passo 5:** no `schedulingSectionFreepass.test.js`, com o módulo, Agendamento não mostra mais "Novo freepass".
- [ ] **Passo 6:** `npm run lint` e `npx vitest run src/lib/__tests__` passam, e `grep -rn FreepassTypesPanel src` só acha comentário de história.

### Tarefa 6: conferir na tela

- [ ] No harness local (`harness-config`, porta 5241):
  - **Com o módulo:**
    - a tabela, as pílulas e o filtro de modalidade;
    - a gaveta de um contrato, a de um freepass e a de um novo, trocando o tipo.
  - **Sem o módulo:** Catálogos e Agendamento como antes.
  - **Telas:** no claro e no escuro, a 1280 e a 900 px.

  Anotar o que não deu para ver.

### Tarefa 7: documentação, verificação e commit

- [ ] **Passo 1: o `CLAUDE.md`.**
  - No parágrafo do Stronix 2.0 das Configurações, a seção Contratos passa a ser a tela nova:
    - a tabela;
    - as pílulas `tipo` e `mod` no endereço;
    - a gaveta com o tipo travado;
    - os campos lidos por `contratosRegras.js` e gravados por `contratosWrites.js`;
    - o freepass na gaveta.
  - Saem o `semFreepass` e o `FreepassTypesPanel`.
  - Em "Visitante e freepass", os tipos passam a ser editados na gaveta de Contratos.
- [ ] **Passo 2:** `npm run lint && npm test && npm run verificar:sentry && npm run build`, tudo verde.
- [ ] **Passo 3:** commit na branch `claude/contratos-pr2-tela`, com os arquivos pelo nome e a mensagem `feat: tela Contratos com tabela e gaveta (Stronix 2.0)`.

## Autorrevisão

- **Seção 2 da spec:**
  - o cabeçalho e o Novo contrato (Tarefa 4);
  - as pílulas com a contagem e a Modalidade (Tarefas 1, 2 e 4);
  - a tabela com as seis colunas, os inativos no fim e o bloco Freepass (Tarefas 1 e 4);
  - a gaveta com o tipo, Com recorrência em breve e o tipo travado na edição (Tarefa 4);
  - os campos do contrato e os do freepass (Tarefa 4);
  - excluir só o que não está em uso (Tarefas 3 e 4);
  - nenhuma leitura nova (Tarefa 4).
- **Seção 3 da spec:**
  - os três campos opcionais e o ausente;
  - `permite: false` e os números em `null`;
  - o `contratosRegras.js` puro (Tarefa 1);
  - o freepass continua em `stronix_config/general` (Tarefa 3);
  - nenhuma regra do Firestore muda.
- **Testes da seção 6 que são deste PR:**
  - a leitura dos campos ausentes (Tarefa 1);
  - a gaveta: o tipo travado, a troca de campos e a gravação (Tarefa 4).
- **Nomes que se repetem entre as tarefas:** `rascunhoDoPlano`, `problemaDoContrato`, `planoDoRascunho`, `linhasDeContratos`, `gravarContrato`, `gravarFreepass`, `motivoParaNaoExcluir`, `excluirContrato`, `tipoContrato` e `modalidadeContrato`.
