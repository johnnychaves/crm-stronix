# Perfis de acesso, PR 5: "Só os dele" nos leads e nas parcelas

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quem tem "Só os dele" numa área (Pipeline e leads, Clientes e ficha, Financeiro) vê e lê só os leads, os clientes e as parcelas em que é o dono de hoje, na tela e nas regras do Firestore.

**Architecture:** o dono de hoje do lead já está gravado (`consultantAuthUid`). As parcelas ganham `donoAuthUid`, a cópia do dono do lead, gravada na criação e acompanhando a troca de dono. Para quem tem `'meu'`, as consultas passam a pedir só os documentos dele (`where(<dono>, '==', uid)`), com os índices compostos que isso exige. As regras de leitura passam a recusar o documento de outro dono quando a área do documento está em `'meu'` (`alcanceTudo`). O que precisa achar o lead de outra pessoa (a conferência de duplicidade) passa a perguntar ao servidor.

**Tech Stack:** React, Firestore (consultas, índices e regras), Vercel functions, Vitest.

Spec: `docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md`, seção "Só os dele". O mapa das leituras foi levantado em 02/12/2026: são 40 leituras de leads e 8 de parcelas no front, e nenhuma filtra pelo dono.

---

## Decisões para o Johnny

1. **Onde o "Só os dele" é garantido.**
   - **A) Só na tela:** o app filtra, e as regras continuam deixando ler a academia inteira. É um PR, rápido, mas quem abrir o console do navegador lê tudo.
   - **B) Na tela e nas regras (o que a spec pede):** as regras recusam o documento de outro dono. Cada consulta de quem tem `'meu'` precisa filtrar pelo dono, com índices novos, e a conferência de duplicidade vai para o servidor.
   - **Recomendo B**, dividido em dois PRs, que é este plano.
2. **Divisão.**
   - **5a, parcelas:** o `donoAuthUid`, a cópia na criação e na troca de dono, o script que preenche as antigas, as consultas do Financeiro e da ficha, e a regra de leitura de `stronix_titulos`. Entra sozinho.
   - **5b, leads e clientes:** as consultas com dono e os índices, a busca global, a duplicidade pelo servidor e a regra de leitura de `stronix_leads`.
   - O PR 6 continua com contratos, interações, aulas, presenças, Visão geral, Relatórios e Agenda de hoje.
3. **Painéis e números da academia** com uma área em `'meu'`: o total a receber, as metas de receita, as contagens do Pipeline e o "A receber" mostram só o que é da pessoa. A meta da academia no cartão "Suas metas do mês" passa a mostrar só a parte dela. É coerente com "Só os dele", mas muda o número que a pessoa vê.
4. **Lead sem dono com login** (dono sem `authUid`, lead legado): quem tem `'meu'` não o vê. O gestor acerta pelo Migrar leads.
5. **Tarefa delegada** (visita agendada ou contato recebido no lead de outro consultor): quem tem `'meu'` não vê o lead. É o limite que a spec já registra.

---

## PR 5a: parcelas

### Arquivos

- Modify: `src/lib/acesso.js` (ajudante `donoFiltro(user, area)`: o uid quando a área é `'meu'`, senão null)
- Modify: `src/lib/contractsWrites.js` (`commitMatricula` e `commitContractPatch` com `tituloNovo`), `src/lib/financeiro/titulosWrites.js` (`receberTitulos` no restante, `renegociar`, `lancarCobranca`): gravam `donoAuthUid`
- Modify: `src/lib/nextFitTitulos.js` (`tituloDaLinha`) e `scripts/import-titulos-next-fit.js`
- Create: `src/lib/financeiro/donoDasParcelas.js` (as atualizações de `donoAuthUid` das parcelas de um lead, para entrar no lote da troca de dono)
- Modify: `src/lib/contextWrites.js` (troca de consultor pela ficha) e `src/views/settings/TransferLeadsTab.jsx` (Migrar leads): levam as parcelas junto
- Modify: `src/lib/clientImport.js` e `src/lib/clientImportWrites.js` (o lead sem dono que ganha dono leva as parcelas)
- Modify: `src/hooks/useTitulosFinanceiro.js`, `src/hooks/useTitulosPagosDoMes.js`, `src/hooks/useLeadTitulos.js`, `src/hooks/useAvisosNovos.js` (o `useTitulosVencidos` local), `titulosWrites.js` (`proximaOrdem`): com `'meu'`, consultam `where('donoAuthUid', '==', uid)`
- Create: `scripts/backfill-titulos-dono.js` (só grava com `--apply`)
- Modify: `firestore.rules` (`alcanceTudo`, leitura, create e update de `stronix_titulos`) e `firestore.indexes.json`
- Test: `src/lib/__tests__/titulosRules.test.js`, `titulosWrites.test.js`, `donoDasParcelas.test.js` (novo), `useTitulosFinanceiro.test.js`, `perfisRegrasAcoes.test.js` e um de comportamento do Financeiro com `'meu'`

### Task 1: o dono na criação

- [ ] **Passo 1: testes que falham** em `titulosWrites.test.js`: a venda, o restante, a renegociação e a nova cobrança gravam `donoAuthUid` igual ao `consultantAuthUid` do lead (null quando o lead não tem). O restante e a renegociação copiam o da parcela de origem.
- [ ] **Passo 2: implementar.**
  - Cada criação acrescenta `donoAuthUid: lead?.consultantAuthUid ?? null`. Todos os caminhos recebem o `lead`; o `receberTitulos` copia da parcela lida.
  - No `tituloDaLinha` da importação, o dono vem do lead casado.
- [ ] **Passo 3: regra.**
  - No create de `stronix_titulos`, `donoAuthUid` entra no `hasOnly` e no `hasAll`.
  - A regra confere: `request.resource.data.donoAuthUid == getAfter(<lead>).data.get('consultantAuthUid', null)`. O caminho do lead é `stronix_leads/$(request.resource.data.leadId)`.
  - `perfisRegrasAcoes` e `titulosRules` ganham o campo.
- [ ] **Passo 4:** rode os testes e faça o commit `feat: a parcela nasce com o dono do lead`.

### Task 2: o dono acompanha a troca de dono do lead

- [ ] **Passo 1: testes que falham** em `donoDasParcelas.test.js`: `atualizacoesDeDono(titulos, novoUid)` devolve só as parcelas com dono diferente, inclusive as pagas e as canceladas.
- [ ] **Passo 2: implementar.**
  - O ajudante puro e a leitura `parcelasDoLead(db, leadId)` (por `leadId`, um campo só).
  - No `contextWrites.js`, quando o consultor muda, o lote da troca grava também o `donoAuthUid` das parcelas.
  - No Migrar leads, cada lead migrado leva as parcelas dele, respeitando o teto de 500 gravações por lote (o lote do Migrar já é dividido).
  - Na importação de clientes, o lead que ganha dono leva as parcelas dele.
- [ ] **Passo 3: regra.**
  - O update de `stronix_titulos` aceita um caso novo, a troca de dono: muda só `donoAuthUid`, para `getAfter(<lead>).data.consultantAuthUid`, por quem pode trocar o responsável (`podePadrao(appId, ['lead.responsavel', 'cfg.manutencao'])`).
  - Teste no `titulosRules.test.js`.
- [ ] **Passo 4:** rode os testes e faça o commit `feat: as parcelas acompanham o dono do lead`.

### Task 3: as parcelas antigas

- [ ] **Passo 1:** crie `scripts/backfill-titulos-dono.js <tenantId> [--apply]`, no molde do `backfill-birth-month-day.js`.
  - Lê as parcelas sem `donoAuthUid` e o dono de cada lead.
  - Sem `--apply`, só lista quantas mudariam.
  - Com `--apply`, grava com a precondição `lastUpdateTime`, em lotes de 400.
  - O relatório não traz nome.
- [ ] **Passo 2:** um teste da função pura que decide o dono de cada parcela, em `donoDasParcelas.test.js`. Faça o commit `feat: script que preenche o dono das parcelas antigas`.

O script roda só com o OK do Johnny, depois do deploy e antes de alguém usar `'meu'` no Financeiro.

### Task 4: as consultas e a regra de leitura

- [ ] **Passo 1: testes que falham.**
  - `useTitulosFinanceiro.test.js`: com `'meu'` em financeiro, as três consultas, a soma e a dos pagos do dia levam `where('donoAuthUid', '==', uid)`. Sem `'meu'`, as consultas não mudam.
  - O mesmo para `useLeadTitulos`, `useTitulosPagosDoMes` e o `useTitulosVencidos` do sino.
- [ ] **Passo 2: implementar.**
  - `donoFiltro(appUser, 'financeiro')` em `acesso.js`.
  - Cada hook recebe o `appUser`, ou o filtro já pronto, e acrescenta o `where`.
  - Na tela Financeiro, com `'meu'`, o seletor de consultor some e a faixa diz "Suas parcelas".
- [ ] **Passo 3: índices.** No `firestore.indexes.json`:
  - `stronix_titulos`: (donoAuthUid, status, vencimento)
  - `stronix_titulos`: (donoAuthUid, recebimento.data)

  As consultas só de igualdade (`leadId`, `contratoId`, `status`) com o dono não precisam de índice composto. Publicar os índices é com o OK do Johnny, antes do merge, e é preciso esperar eles ficarem prontos.
- [ ] **Passo 4: regra de leitura.**

```
// Toda a academia, ou só o que é da pessoa (perfis de acesso, PR 5). Sem
// cópia de perfil, toda a academia, como sempre foi.
function alcanceTudo(appId, area) {
  return isAdmin(appId)
    || !exists(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_users/$(request.auth.uid))
    || userDoc(appId).data.get('acesso', null) == null
    || userDoc(appId).data.acesso.get('alcance', {}).get(area, 'tudo') != 'meu';
}
```

  E a leitura de `stronix_titulos`: `... && (alcanceTudo(appId, 'financeiro') || resource.data.get('donoAuthUid', null) == request.auth.uid)`.
- [ ] **Passo 5: teste de comportamento** (jsdom). Com `'meu'` em financeiro, a tela Financeiro não mostra o seletor de consultor e diz "Suas parcelas".
- [ ] **Passo 6:** na tela dos perfis, o aviso do "Só os dele" sai da área Financeiro e continua nas outras. Atualize o `CLAUDE.md` (Perfis de acesso e Financeiro do cliente), rode `npm run lint && npm test && npm run verificar:sentry && npm run build`, faça o commit, o push e o PR "feat: Só os dele nas parcelas (PR 5a de 6)".
- [ ] **Passo 7: publicação, sempre com o OK do Johnny.**
  1. Junte a main na branch.
  2. Publique os índices e espere ficarem prontos.
  3. Publique a regra.
  4. Faça o merge.
  5. Rode o script de acerto, primeiro sem `--apply`.

---

## PR 5b: leads e clientes (resumo; o plano detalhado sai depois do 5a)

- **Consultas com dono.** Com `'meu'` em leads ou clientes (`donoFiltro(user, 'leads' | 'clientes')`), cada consulta de lista de `stronix_leads` acrescenta `where('consultantAuthUid', '==', uid)`. São estas:
  - a assinatura global do App (Kanban, Meta, painéis, sino);
  - Todos os leads e Clientes;
  - as colunas e as contagens do Pipeline;
  - Aulas e Visitas;
  - renovações e contato de hoje;
  - agenda do dia e aniversariantes.
- **`documentId in`.** As leituras por `documentId in` (`useLeadsPorId` e os nomes dos leads) passam a ler um documento por vez para quem tem `'meu'`, ou a filtrar pelo dono.
- **Índices.** Um índice composto com `consultantAuthUid` na frente para cada consulta com faixa ou ordem. São cerca de 12, listados no levantamento.
- **Busca global.** Com `'meu'`, a busca acrescenta o dono e ganha os três índices dela (`nameLower`, `nameTokens` e `whatsappDigits`).
- **Duplicidade e responsável.** O objetivo é achar o lead de outro dono, então essa conferência vai para uma ação do servidor (`api/tenant-resolve.js` ou `api/zap.js`, sem função nova). A ação responde só se existe e de quem é, sem os dados do lead.
- **Regra de leitura de leads.** `resource.data.consultantAuthUid == request.auth.uid`, ou o alcance da área do documento é `'tudo'`. A área é clientes quando `lifecycleBucket == 'cliente'`, senão leads.
- **Fica com toda a academia:** o que só o gestor ou as Configurações leem (migração de funil, `leadsWhere` das Configurações, Migrar leads). Quem tem `cfg.*` com `'meu'` em leads é um caso a decidir no 5b.

---

## Limites conhecidos

- Até o 5b, "Só os dele" em leads e clientes continua só com o aviso na tela.
- A parcela de um lead sem dono com login fica sem `donoAuthUid` e some para quem tem `'meu'`.
- As metas de receita e as comissões de quem tem `'meu'` em financeiro contam só as parcelas da pessoa (decisão 3).
