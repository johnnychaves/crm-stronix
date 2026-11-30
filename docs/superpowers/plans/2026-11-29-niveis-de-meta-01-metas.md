# Níveis de meta, PR 1: os níveis nas metas

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a academia cria os níveis de meta (Meta, Supermeta, Hipermeta e os que quiser), cada meta do mês tem um valor e uma divisão por nível, e o acompanhamento, a Meta diária, o Início e os avisos mostram o nível batido e o próximo. A comissão não muda: ela é o PR 2.

**Architecture:**
- A lista da academia mora em `stronix_config/metas.niveis`. A regra pura fica em `src/lib/metas/niveis.js`: a lista com o padrão, a validação, o que pode mudar de lugar, os níveis de uma meta e a situação (o nível batido, o próximo e quanto falta).
- A meta do mês guarda os outros níveis em `niveis: { [nivelId]: { alvo, divisao } }`. `alvo` e `divisao` continuam sendo o nível Meta, então as metas de hoje valem sem script.
- O `medirMetas` recebe a lista da academia e devolve, na meta e em cada pessoa da divisão, os níveis, o batido, o próximo e quanto falta. A conta do feito não muda.
- A leitura da lista é o `useNiveisDaAcademia`, usado por Metas da academia, "Suas metas do mês", o Início e os avisos.

**Tech Stack:** React 19, Tailwind v4, shadcn (Dialog), Firebase (Firestore), Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-29-niveis-de-meta-design.md`, seções 1, 2, 3, 5 e 6, e o item 1 da "Divisão em PRs". Mockup: `docs/superpowers/specs/mockups/2026-11-29-niveis-de-meta.html`, telas 1 a 3.

---

## Decisões

- **As regras do Firestore não mudam.** A regra geral de `stronix_config` já deixa o gestor gravar `stronix_config/metas` e todo membro ler. A regra de `stronix_metas` não olha dentro da lista de metas.
- **O nível em uso** é o que aparece no `niveis` de alguma meta, de qualquer mês, lido na hora em que o diálogo abre e de novo ao salvar. A regra de comissão com nível só existe no PR 2, que acrescenta a conferência das regras.
- **Trocar de lugar** só vale entre dois níveis fora de uso, e nunca com a Meta, que é sempre a primeira.
- **"Proporcional à Meta"** arredonda cada parte para o centavo (ou a unidade) e, se a soma passar do nível pelo arredondamento, tira a diferença da última parte.
- **Os textos** são os da spec: "Meta batida · faltam R$ 6.700 para a Supermeta", "Supermeta batida" e "Faltam R$ 900 para a Meta". A meta de um nível só passa a dizer "Meta batida" e "Faltam 24 alunos para a Meta".
- **O anel** da lista e do painel mede o caminho até o próximo nível, ou o último quando todos foram batidos, e fica verde só quando todos foram batidos.
- **Os avisos** saem um por nível batido. O da Meta mantém o id de hoje (`meta:<mes>:<metaId>` e `:parte`), e os outros ganham o id do nível antes do `:parte`.

## Mapa de arquivos

| Arquivo | O quê |
|---|---|
| `src/lib/metas/niveis.js` (novo) | `NIVEL_META`, `niveisDaAcademia`, `problemaDosNiveis`, `podeExcluir`, `podeTrocar`, `niveisEmUsoNasMetas`, `niveisDaMeta`, `situacaoDosNiveis`, `textoDoNivel` e `novoIdDeNivel`. |
| `src/lib/metas/niveisWrites.js` (novo) | `lerNiveisEmUso` e `salvarNiveis`. |
| `src/hooks/useNiveisDaAcademia.js` (novo) | A lista ao vivo. |
| `src/lib/metas/metas.js` | A validação, o que se grava, o "Proporcional à Meta" e o "Copiar do mês anterior" com níveis. |
| `src/lib/metas/medir.js` | `niveis` no `medirMetas`, o nível batido e o próximo na meta e por pessoa, `faltaTexto` e `pilulaDaMeta` com o nível. |
| `src/views/settings/metas/NiveisDialog.jsx` (novo) | A lista de níveis. |
| `src/views/settings/metas/ConfigurarMetas.jsx` | O valor por nível no passo 2 e a grade no passo 3. |
| `src/views/settings/metas/MetasSection.jsx`, `MetasLista.jsx`, `MetaPainel.jsx`, `metasGraficos.jsx` | O botão Níveis, o anel até o próximo nível, a trilha, as linhas dos níveis na curva e o ranking. |
| `src/components/dailygoal/SuasMetasCard.jsx`, `src/views/inicio/*` | A parte da pessoa com o texto do nível. |
| `src/lib/inicio/avisosNovos.js`, `src/hooks/useAvisosNovos.js`, `NotificationBell.jsx` | Um aviso por nível. |

## Tarefa 1: a regra pura

- [ ] Teste (`metasNiveis.test.js`): a lista com o padrão e a Meta sempre primeira; o nome vazio, longo ou repetido; o limite de 5; o nível em uso que não sai nem muda de lugar; os níveis de uma meta (o em branco fica de fora); a situação e o texto.
- [ ] Teste (`metas.test.js`): a Meta obrigatória, a ordem crescente e o nível em branco; a soma da divisão nunca acima do nível e a parte nunca menor que a do nível de baixo; o "Proporcional à Meta"; o que se grava; o "Copiar do mês anterior" com níveis.
- [ ] Teste (`medir.test.js`): o nível batido e o próximo, na meta e por pessoa; a pessoa sem parte num nível; a meta antiga com o resultado de hoje; os textos.
- [ ] Implementar `niveis.js`, `metas.js` e `medir.js`.

## Tarefa 2: a lista e o editor

- [ ] Teste (`metasNiveis.behavior.test.js`, jsdom): o diálogo de níveis (renomear, novo nível, o em uso com os botões desligados e o motivo, salvar); a grade do passo 3 com o "Proporcional à Meta", a célula à mão marcada e as somas.
- [ ] Implementar `NiveisDialog`, `niveisWrites.js`, `useNiveisDaAcademia` e o editor.

## Tarefa 3: o acompanhamento e os avisos

- [ ] Teste: o painel com a trilha e o texto do nível (`metasAcompanhamento.behavior.test.js`), "Suas metas do mês" e o Início com o texto do nível, e um aviso por nível com o id da Meta igual ao de hoje (`avisosNovos.test.js`).
- [ ] Implementar.

## Tarefa 4: verificação, CLAUDE.md, commit e PR

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`, também com `TZ=UTC`.
- [ ] `CLAUDE.md`: a seção Metas da academia.
- [ ] Commit, push e PR para a `main`, dizendo que as regras do Firestore não mudam.
