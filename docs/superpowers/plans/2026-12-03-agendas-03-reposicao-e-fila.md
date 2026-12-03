# Agendas, PR 3: reposição, fila, aula cancelada pela academia, trancamento, contrato encerrado e exceção

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, o aluno que cancela no prazo ganha um crédito de reposição e a equipe usa esse crédito para marcar uma aula acima do limite da semana. A aula lotada aceita fila, e o primeiro da fila entra sozinho quando alguém cancela. Quem tem a permissão cancela uma aula ou o dia inteiro, e todo marcado ganha um crédito da academia. O aluno trancado ou sem contrato valendo deixa de ocupar vaga, o cancelamento do contrato tira o aluno das aulas marcadas depois do fim, e quem tem a permissão marca acima do limite com exceção, com o motivo na ficha. Presença, Concluir aula, Meta do professor e Agenda de hoje ficam para o PR 4.

**Arquitetura:**
- **Contas puras** em `src/lib/agenda/`: o contrato e a situação do aluno no dia (`aluno.js`), quem não ocupa vaga (`semana.js`), o saldo de reposição (`reposicao.js`, novo) e a fila (`fila.js`, novo). Nenhuma importa pacote nem `firebase.js`.
- **Gravação** em `src/lib/agenda/agendaWrites.js`: as funções do PR 2 ganham reposição, exceção, promoção da fila e a liberação da vaga de quem está fora, e entram `entrarNaFila`, `sairDaFila`, `cancelarAulasDaAcademia` e `cancelarAulasDoContrato`. Tudo em transação, no navegador. Nenhuma função nova na `api/`.
- **Leitura**: nenhum hook novo. A gaveta lê as aulas do aluno uma vez (`aulasDoAluno`, um `getDocs` por `alunoIds`) só quando ele passa do limite. A ficha já assina as aulas do aluno (`useAulasDoAluno`).
- **Tela**: a gaveta da aula (`AulaGaveta.jsx`), o quadro (`QuadroSemana.jsx` e `AgendaView.jsx`), a aba Aulas da ficha (`AulasTab.jsx`), a Ocupação e o cancelamento do contrato (`ContractOutcomeModal.jsx`), no desenho da proposta A.
- **Acesso**: duas permissões novas na área Agenda, `agenda.excecao` e `agenda.cancelarAula`, as duas em `SO_DO_GESTOR`.

**Stack:** React 19, Vite, Tailwind v4, shadcn/ui, Firestore, Vitest. Sem função nova na `api/` (continuam 11 de 12).

**Spec:** `docs/superpowers/specs/2026-12-03-agendas-design.md`, seções 6, 7, 8, 9, 10, 12, 13, 14 e 17. **Mockup:** `docs/superpowers/specs/mockups/2026-12-03-agenda-reposicao-e-fila.html` (commit `1de1e7da`), proposta A, com uma peça da B: a linha de antes e depois do saldo dentro da opção escolhida na gaveta ("Créditos 2 → 1 · Reposições de dezembro 1 de 2 → 2 de 2").

---

## Decisões deste plano

As decisões 1 a 10 vieram prontas do Johnny e não se reabrem. As outras são deste plano e estão na lista de dúvidas do fim para ele conferir.

1. **O prazo só avisa a equipe.** Cancelar fora do prazo continua gravando `canceladaNoPrazo: false`, e a aula conta como feita (já é assim no PR 2).
2. **O crédito vale enquanto o contrato em que nasceu estiver valendo** e não passa para a renovação, nem para a emendada. O contrato de um crédito é o `contratoDoDia` do dia da aula cancelada, e o crédito só serve para uma aula cujo `contratoDoDia` é o mesmo contrato (mesmo `id`).
3. **Duas permissões novas na área Agenda**, com o valor fixo depois de publicado: `agenda.excecao` (marcar acima do limite da semana ou sem crédito, com motivo, que vai para a linha do tempo da ficha) e `agenda.cancelarAula` (cancelar uma aula ou um dia inteiro, com motivo). As duas entram em `SO_DO_GESTOR` e aparecem na tela de Perfis. O app pergunta ao `can`, nunca ao `isGestor`. As regras conferem pelo `pode`, e o `perfisRegrasAcoes.test.js` cobra as duas.
4. **Aula lotada nunca aceita exceção.** Só fila.
5. **Desfazer a aula ou o dia cancelado pela academia fica fora do PR 3** (limite conhecido). A confirmação na tela diz quantos alunos são afetados.
6. **O consultor barrado vê o motivo e um aviso de que a exceção é de quem tem a permissão.** Sem botão de "pedir ao gestor".
7. **A promoção da fila acontece na mesma gravação do cancelamento**, antes de a fila fechar. O primeiro da fila que ainda cabe entra: abaixo do limite da semana como aula comum, no limite e com crédito como reposição. Quem não cabe mais (no limite e sem crédito na hora) é pulado e continua na fila. Ninguém é avisado.
8. **Vencido: nenhuma gravação no vencimento.** A conta ignora o aluno sem contrato valendo. O horário fixo dele sai quando a equipe o tira ou quando outro aluno ocupa a vaga de fixo.
9. **Contrato cancelado:** o cancelamento da aba Contratos cancela na hora as aulas gravadas depois do fim, sem crédito (Tarefa 12).
10. **Trancado:** as aulas dele abrem para os outros, ele não pode ser marcado, o horário fixo fica guardado e continua contando como vaga de fixo.
11. **O saldo é calculado na leitura, a partir das aulas do aluno.** Não existe coleção nem campo de saldo. A conta está na Tarefa 3, com o custo de leitura.
12. **A conta do crédito por semana (fórmula A).** Numa semana W, para um contrato e uma modalidade, ficam `min(nascidos, max(0, L − U))` créditos, em que `L` é o limite da semana do contrato e `U` são as aulas da semana que contam e não são reposição. Os créditos da academia são guardados primeiro, depois os do aluno, os mais antigos antes. O que não cabe "não ficou", e a ficha explica: "Marcou a quarta, 02/12 na mesma semana, então só usou as aulas que tinha". Isso cobre a frase da spec ("o crédito some se ele marcar outra aula na mesma semana") no caso comum e vai além dela num caso: o aluno que ainda estava abaixo do limite marca outra aula e continua abaixo, então o crédito fica. Está na lista de dúvidas.
13. **Crédito da academia é usado antes do crédito do aluno**, porque não gasta a quantidade de reposições do período.
14. **Quantidade zero no contrato:** o aluno não tem crédito próprio (a ficha diz "O contrato não tem reposição."). O crédito da academia continua valendo.
15. **Quem não ocupa vaga** (`fora`): numa aula que ainda não começou, a reserva `marcada` de um aluno trancado ou sem contrato valendo para a modalidade naquele dia. A tela não conta essa reserva nas vagas e mostra o aluno na seção "Não ocupam vaga". A reserva só é gravada como cancelada quando outro aluno precisa da vaga (marcar, exceção ou promoção da fila), e só o quanto precisar. Assim o trancado que reativa antes de alguém pegar a vaga continua na aula. Com a vaga já dada, a aula fica cancelada para ele (limite conhecido).
16. **O contrato cancelado vale até o dia do cancelamento, e o trancado até a véspera do trancamento.** Hoje o `valeNoDia` recusa o cancelado e o trancado em qualquer dia, o que tira da conta as aulas passadas e as do aviso prévio de 30 dias da recorrência. Este PR corrige isso, porque a regra de "a partir do fim do contrato" depende da data (Tarefa 1).
17. **Entrar na fila pede o mesmo que marcar, menos a vaga** (decisão do Johnny, 03/12/2026, como diz a spec): quem está abaixo do limite da semana, ou no limite com crédito e reposição disponível no período, entra. A exceção não vale para a fila: quem é barrado no marcar é barrado na fila. Entrar não gasta crédito. O crédito só é gasto na promoção, pela mesma regra do marcar (o da academia primeiro), e a situação é conferida de novo nessa hora.
18. **A fila fecha para entrada quando fecha para promoção** (`filaFechaMin` antes do início): "A fila desta aula fechou às 18:30.".
19. **A exceção vai para a linha do tempo com o tipo `agenda_fixo`** (`AGENDA_FIXO_TYPE`), o mesmo de pôr e tirar fixo: o rótulo "Agenda" e a saída do "Já interagido hoje", do primeiro contato e do último registro já valem para ele. O texto: "Aula com exceção: quinta, 10/12 às 18:00, Funcional. Motivo: aluna vai viajar na semana que vem.". O nome da constante fica, e um comentário diz que ela cobre a Agenda inteira.
20. **A regra das aulas cobra a exceção por uma lista no topo do documento** (`excecoes`, os `leadId` que entraram com exceção). A regra não lê os itens de `reservas`, então não tem como conferir a `excecao` dentro de cada reserva. Ela confere que `excecoes` só muda com `agenda.excecao`. A `excecao` da reserva (`{ porUid, motivo }`) fica para a tela.
21. **`canceladaPor` da aula é `{ uid, nome }`**, para a gaveta dizer "Johnny cancelou em 02/12 às 16:40" sem ler a equipe. A hora é o `atualizadoEm`, porque a aula cancelada não é gravada de novo.
22. **O cancelamento da academia grava o dia inteiro numa transação só.** São no máximo umas 25 aulas por dia na STRONIX, bem abaixo do limite de 500 gravações.
23. **A reserva liberada pelo sistema grava `canceladaNoPrazo: null` e `canceladaComo`** (`'academia'`, `'trancado'`, `'sem-contrato'` ou `'contrato'`). Com `null`, ela não conta na semana (o `usoNaSemana` conta só `false`) e não gera crédito do aluno (que pede `true`). O nome começa com `cancelada` de propósito: o `semCancelamento` do PR 2 limpa todas essas chaves quando a reserva fixa volta a valer.
24. **A cascata do contrato só cancela as aulas das modalidades que nenhum outro contrato cobre no dia.** O aluno com Flow e Move que cancela o Move continua no pilates.
25. **Sem linha do tempo no cancelamento da academia, na liberação da vaga e na cascata do contrato.** A spec não pede, e o histórico da aba Aulas já mostra "Cancelada pela academia", "Contrato trancado" e "Sem contrato".

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/acesso.js` | `AGENDA_EXCECAO` e `AGENDA_CANCELAR_AULA` em `ACTIONS`, na área Agenda e em `SO_DO_GESTOR` |
| `src/lib/perfis.js` | os nomes das duas permissões em `NOMES_DAS_PERMISSOES` |
| `src/lib/agenda/aluno.js` | `valeNoDia` com as datas de cancelamento e de trancamento, o motivo `trancado`, `situacaoNoDia`, `foraDaAgenda`, `situacaoParaMarcar` com `saldo`, `vagasDeFixo` e `situacaoParaFixo` sem o fixo sem contrato, `proximasAulasDoAluno` com a aula cancelada pela academia |
| `src/lib/agenda/semana.js` | `aulasDaSemana` com `foraDe`, `ocupadasDe` sem quem está fora, a aula cancelada sem conciliação |
| `src/lib/agenda/reposicao.js` (novo) | `contaNaSemana`, `creditoNascido`, `saldoDeReposicao`, `textoDoSaldo`, `textoAntesDepois`, `textoDoCredito` |
| `src/lib/agenda/periodo.js` (novo) | `textoDoPeriodo` e `nomeDoPeriodo`, usados pelo `reposicao.js` e pelo `aluno.js` |
| `src/lib/agenda/fila.js` (novo) | `filaFechaEm`, `filaAberta`, `cabeNaAula`, `situacaoParaFila`, `filaComSituacao`, `quemSobe` (assíncrona, com o `lerSaldo` recebido) |
| `src/lib/agenda/chavesDaAgenda.js` | `excecoes` em `CHAVES_AULA` |
| `src/lib/agenda/agendaWrites.js` | `abrirVaga`, `marcarAluno` e `cancelarReserva` ampliados, `porFixo` com `semContrato`, e `entrarNaFila`, `sairDaFila`, `cancelarAulasDaAcademia`, `cancelarAulasDoContrato` |
| `src/lib/agenda/aulasGravadas.js` | `aulasDoAluno` |
| `src/lib/agenda/errosDaAgenda.js` | `JA_NA_FILA`, `NAO_NA_FILA`, `TEM_VAGA`, `FILA_CHEIA`, `MOTIVO_VAZIO` |
| `src/lib/leads.js` | o comentário do `AGENDA_FIXO_TYPE` |
| `firestore.rules` | o bloco de `stronix_agenda_aulas` |
| `src/views/agenda/AulaGaveta.jsx` | reposição, exceção, fila, "Não ocupam vaga", aula cancelada e "Cancelar esta aula" |
| `src/views/agenda/QuadroSemana.jsx`, `AgendaView.jsx` | o bloco Lotada com a fila, o bloco e o dia cancelados, o menu do dia |
| `src/views/agenda/OcupacaoView.jsx` | `foraDe` |
| `src/components/profile/AulasTab.jsx` | a seção Reposição, o selo Trancado, a aula cancelada pela academia e os rótulos do histórico |
| `src/modals/ContractOutcomeModal.jsx` | a cascata do cancelamento |
| `src/App.jsx` | `contratos`, `planos` e `contratosProntos` na Agenda e na Ocupação |
| testes | `agendaReposicao.test.js`, `agendaFila.test.js`, `contractOutcomeAgenda.behavior.test.js` (novos) e os que já existem: `agendaAluno.test.js`, `agendaSemana.test.js`, `agendaWrites.test.js`, `agendaRules.test.js`, `agenda.behavior.test.js`, `aulasTab.behavior.test.js`, `ocupacao.behavior.test.js`, `acesso.test.js`, `perfisSection.behavior.test.js`, `perfisRegrasAcoes.test.js` |
| `CLAUDE.md` | a seção "Agendas" ganha o PR 3 |

Como nos PRs 1 e 2, o código completo fica no commit do PR. Abaixo vão o contrato de cada parte, o código das contas que decidem dinheiro de aula (crédito, fila e vaga) e os casos de teste.

---

### Tarefa 0: mockup (feita)

- [x] Propostas A e B em `docs/superpowers/specs/mockups/2026-12-03-agenda-reposicao-e-fila.html` (commit `1de1e7da`). Vale a A, com a linha de antes e depois do saldo da B.

### Tarefa 1: o contrato no dia e quem está fora (pura)

**Arquivos:** `src/lib/agenda/aluno.js`, `src/lib/__tests__/agendaAluno.test.js`.

Contrato:

- `valeNoDia(c, dia)` (interna) passa a olhar a data (decisão 16):

```js
// Vale do dia do início ao dia do fim, inclusive, em Brasília. O cancelado vale
// até o dia do cancelamento (o aviso prévio da recorrência é aula de verdade), e
// o trancado até a véspera do trancamento.
function valeNoDia(c, dia) {
  if (!dia) return false;
  const fim = diaEmBrasilia(c?.endsAt);
  const ini = diaEmBrasilia(c?.startsAt);
  if (!fim || dia > fim || (ini && dia < ini)) return false;
  if (c?.status === CONTRACT_STATUS.CANCELADO) {
    const ate = diaEmBrasilia(c.cancelledAt);
    return Boolean(ate) && dia <= ate;
  }
  if (c?.status === CONTRACT_STATUS.TRANCADO) {
    const desde = diaEmBrasilia(c.pausedAt);
    return Boolean(desde) && dia < desde;
  }
  return true;
}

// O trancamento não tem fim marcado: do dia do trancamento em diante, até
// reativar. O fim do contrato não conta, porque anda na reativação.
const trancadoNoDia = (c, dia) => {
  if (c?.status !== CONTRACT_STATUS.TRANCADO) return false;
  const desde = diaEmBrasilia(c.pausedAt);
  return !desde || desde <= dia;
};
```

- `contratoOuMotivo` ganha o motivo `trancado`, antes do vencido: o aluno com um contrato trancado no dia que tem a regra da modalidade devolve `{ motivo: 'trancado', texto: 'Contrato trancado' }`.
- `situacaoNoDia({ contratos, planos, leadId, modalidadeId, dia })` (nova, exportada): `'vale'` com `contratoDoDia`, `'trancado'` com um contrato trancado no dia que tem a modalidade, e `'sem-contrato'` no resto.
- `foraDaAgenda({ contratos, planos })` (nova, exportada): devolve a função `foraDe(leadId, modalidadeId, dia)`, que dá `null` para quem vale e `'trancado'` ou `'sem-contrato'` para quem está fora. Agrupa os contratos por `leadId` uma vez e guarda cada resposta num `Map` pela chave `leadId|modalidadeId|dia`, porque a semana pergunta a mesma coisa várias vezes.

```js
export function foraDaAgenda({ contratos, planos } = {}) {
  const porLead = new Map();
  for (const c of lista(contratos)) {
    if (!c?.leadId) continue;
    if (!porLead.has(c.leadId)) porLead.set(c.leadId, []);
    porLead.get(c.leadId).push(c);
  }
  const memo = new Map();
  return (leadId, modalidadeId, dia) => {
    const k = `${leadId}|${modalidadeId}|${dia}`;
    if (!memo.has(k)) {
      const s = situacaoNoDia({ contratos: porLead.get(leadId) ?? [], planos, leadId, modalidadeId, dia });
      memo.set(k, s === 'vale' ? null : s);
    }
    return memo.get(k);
  };
}
```

Casos de teste:
- contrato cancelado em 10/12 vale em 10/12 e não vale em 11/12;
- contrato trancado em 10/12 vale em 09/12 e não vale em 10/12 nem em 20/12, mesmo com o fim gravado em 15/12;
- `situacaoParaMarcar` com contrato trancado diz "Contrato trancado", com o motivo `trancado`;
- `foraDe` do aluno com Flow ativo e Move trancado: `null` no pilates, `'trancado'` no funcional;
- `foraDe` do aluno sem contrato: `'sem-contrato'`;
- os testes do PR 2 que montam contrato cancelado ou trancado sem `cancelledAt` ou `pausedAt` continuam sem valer (sem a data, o cancelado e o trancado não valem em dia nenhum). Se algum teste do PR 2 quebrar, ajustar a fixture com a data e anotar no commit.

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Rodar `npx vitest run src/lib/__tests__/agendaAluno.test.js src/lib/__tests__/aulasTab.behavior.test.js`. Commit: `feat: contrato da Agenda pela data do cancelamento e do trancamento`.

### Tarefa 2: quem não ocupa vaga na semana (pura)

**Arquivos:** `src/lib/agenda/semana.js`, `src/lib/agenda/aluno.js`, `src/lib/__tests__/agendaSemana.test.js`, `src/lib/__tests__/agendaAluno.test.js`.

Contrato:

- `ocupadasDe(reservas)` passa a pular a reserva com `fora`: `OCUPA.has(r?.status) && !r.fora`. A chave `fora` só existe nas aulas montadas para a tela. A gravação lê o documento direto (`lerAula`), então nunca vê nem grava `fora`.
- `aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe = null })` passa o `foraDe` ao `montarAula`. Numa aula `aberta` que ainda não começou (`aulaFutura`), cada reserva `marcada` com `foraDe(leadId, modalidadeId, dia)` ganha `fora: 'trancado' | 'sem-contrato'`. A aula passada e a reserva `presente` ou `faltou` nunca ficam fora. Sem `foraDe` (contratos ainda chegando), nada fica fora, como no PR 2.
- `montarAula` não concilia a aula `cancelada`: um fixo posto depois do cancelamento não pode entrar marcado numa aula que não acontece.
- `vagasDeFixo({ horario, fixosDoc, semContrato = [] })` não conta os vigentes cujo `leadId` está em `semContrato`. O trancado continua contando (decisão 10).
- `situacaoParaFixo` ganha `foraDe`: o `semContrato` sai dos vigentes do horário com `foraDe(leadId, modalidadeId, primeiroDia) === 'sem-contrato'`.
- `proximasAulasDoAluno` mantém a aula cancelada pela academia em que o aluno tinha reserva com `creditoDaAcademia`, com `cancelada: true` no item, para a ficha mostrar "Cancelada pela academia".

Casos de teste:
- aula futura com 4 vagas, 4 marcados e um deles trancado: `ocupadas` 3 e a reserva dele com `fora: 'trancado'`;
- a mesma aula sem `foraDe`: `ocupadas` 4;
- aula que já começou: ninguém fica fora;
- aula cancelada com um fixo novo (`desde` depois do cancelamento): o fixo não entra;
- `vagasDeFixo` com 8 vagas, 8 vigentes e 1 em `semContrato`: 1;
- `proximasAulasDoAluno` mostra a aula cancelada pela academia com `cancelada: true` e não mostra a que o aluno cancelou.

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Commit: `feat: aluno trancado ou sem contrato não ocupa vaga na Agenda`.

### Tarefa 3: o saldo de reposição (pura)

**Arquivos:** `src/lib/agenda/reposicao.js` (novo), `src/lib/__tests__/agendaReposicao.test.js` (novo).

**Onde mora o saldo.** Em lugar nenhum: ele sai das aulas gravadas do aluno (`docs`, as aulas com o `leadId` em `alunoIds`, que já guardam as reservas canceladas), dos horários fixos e da grade, que montam as aulas fixas que nunca foram gravadas.

**A conta, para uma aula da modalidade M no dia D:**
1. O contrato C e a regra R são os do `contratoDoDia` de D. Sem contrato, não há saldo.
2. As aulas que entram são as gravadas na modalidade M cujo `contratoDoDia` é C (decisão 2).
3. **Nascidos.** Numa aula gravada, a reserva do aluno com `status: 'cancelada'` gera crédito da academia quando tem `creditoDaAcademia: true`, e crédito do aluno quando tem `canceladaNoPrazo: true` e a origem não é `reposicao`. A reposição cancelada no prazo não gera crédito novo: ela devolve o crédito que gastou, porque deixa de contar no passo 5.
4. **Quantos ficam em cada semana W** (decisão 12): `U` são as aulas da semana W na modalidade M, fora as canceladas pela academia, em que o aluno tem reserva que conta (`marcada`, `presente`, `faltou` ou cancelada fora do prazo) e que não é reposição. Ficam `min(nascidos, max(0, R.aulasSemana − U))`, os da academia primeiro e depois os do aluno, por dia. O resto vai para `perdidos`.
5. **Gastos.** As reservas `reposicao` que contam, em aula não cancelada pela academia, com `creditoUsado` `'academia'` ou `'aluno'` (sem o campo, `'aluno'`). Os gastos consomem os créditos que ficaram, do mais antigo para o mais novo, cada tipo no seu.
6. **Quantidade do período.** `usadasNoPeriodo` são as reposições com crédito do aluno no período de D: a mesma semana, o mesmo mês do calendário ou o contrato inteiro (todas as do passo 2).
7. **O próximo crédito** é o da academia quando houver; senão o do aluno, se `usadasNoPeriodo < R.reposicoes.quantidade`; senão nenhum. Com quantidade zero, os créditos do aluno nem entram (decisão 14).

**Custo de leitura.** Na ficha, nenhum: a aba Aulas já assina as aulas do aluno. Na gaveta, um `getDocs` com `where('alunoIds', 'array-contains', leadId)` por aluno escolhido, e só quando ele passa do limite da semana. O resto é memória: um `aulasDaSemana` por semana em que nasceu crédito, sobre os fixos e as grades que a tela já tem. A consulta cresce com o histórico do aluno (só as aulas que alguém tocou). Se um dia pesar, filtrar pelo início do contrato com `where('dia', '>=', ...)` pede índice composto, e fica para quando precisar.

Código:

```js
// src/lib/agenda/reposicao.js
// O saldo de reposição do aluno numa modalidade (spec 2026-12-03-agendas, seções
// 7 e 9; plano do PR 3, decisões 2, 11 a 14). Calculado na leitura, a partir das
// aulas gravadas do aluno, dos fixos e da grade. Só importa conta pura.
import { ddmm } from '../faltosos/dias.js';
import { contratoDoDia } from './aluno.js';
import { nomeDoPeriodo, textoDoPeriodo } from './periodo.js';
import { aulasDaSemana, segundaDe } from './semana.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const CONTA = new Set(['marcada', 'presente', 'faltou']);
const porDia = (a, b) => a.dia.localeCompare(b.dia) || String(a.inicio).localeCompare(String(b.inicio));

// A reserva que conta na semana: a mesma regra do usoNaSemana.
export const contaNaSemana = (r) => CONTA.has(r?.status) || (r?.status === 'cancelada' && r.canceladaNoPrazo === false);

// 'academia', 'aluno' ou null.
export function creditoNascido(r) {
  if (r?.status !== 'cancelada') return null;
  if (r.creditoDaAcademia === true) return 'academia';
  if (r.canceladaNoPrazo === true && r.origem !== 'reposicao') return 'aluno';
  return null;
}

const reservasDe = (aula, leadId) => lista(aula?.reservas).filter((r) => r?.leadId === leadId);

export function saldoDeReposicao({ leadId, modalidadeId, dia, contratos, planos, docs, grades, fixos } = {}) {
  const meus = lista(contratos).filter((c) => c?.leadId === leadId);
  const alvo = contratoDoDia({ contratos: meus, planos, leadId, modalidadeId, dia });
  if (!alvo) return null;
  const { contrato, regra } = alvo;
  const { quantidade, periodo } = regra.reposicoes;
  const doContrato = (d) => contratoDoDia({ contratos: meus, planos, leadId, modalidadeId, dia: d })?.contrato?.id === contrato.id;
  const daMod = lista(docs).filter((a) => a?.modalidadeId === modalidadeId && doContrato(a.dia));

  // Passo 3: os nascidos, por semana.
  const porSemana = new Map();
  for (const a of daMod) {
    for (const r of reservasDe(a, leadId)) {
      const tipo = creditoNascido(r);
      if (!tipo || (tipo === 'aluno' && !(quantidade > 0))) continue;
      const s = segundaDe(a.dia);
      if (!porSemana.has(s)) porSemana.set(s, []);
      porSemana.get(s).push({ tipo, dia: a.dia, inicio: a.inicio, chave: a.id ?? a.chave });
    }
  }

  // Passo 4: quantos ficam em cada semana.
  const ficaram = [];
  const perdidos = [];
  for (const [segunda, nascidos] of porSemana) {
    const daSemana = aulasDaSemana({ grades, fixos, docs: lista(docs).filter((d) => segundaDe(d?.dia) === segunda), segunda });
    const usadas = daSemana.filter((a) => a.modalidadeId === modalidadeId && a.status !== 'cancelada'
      && reservasDe(a, leadId).some((r) => r.origem !== 'reposicao' && contaNaSemana(r))).length;
    let cabe = Math.max(0, regra.aulasSemana - usadas);
    const ordem = [...nascidos.filter((c) => c.tipo === 'academia').sort(porDia), ...nascidos.filter((c) => c.tipo === 'aluno').sort(porDia)];
    for (const c of ordem) {
      if (cabe > 0) { ficaram.push(c); cabe -= 1; } else perdidos.push(c);
    }
  }

  // Passo 5: os gastos.
  const gastos = daMod
    .filter((a) => a.status !== 'cancelada')
    .flatMap((a) => reservasDe(a, leadId)
      .filter((r) => r.origem === 'reposicao' && contaNaSemana(r))
      .map((r) => ({ dia: a.dia, credito: r.creditoUsado === 'academia' ? 'academia' : 'aluno' })));
  const gastosAcademia = gastos.filter((g) => g.credito === 'academia').length;
  const livresAcademia = ficaram.filter((c) => c.tipo === 'academia').sort(porDia).slice(gastosAcademia);
  const livresAluno = ficaram.filter((c) => c.tipo === 'aluno').sort(porDia).slice(gastos.length - gastosAcademia);

  // Passo 6: a quantidade do período.
  const noPeriodo = (d) => (periodo === 'semana' ? segundaDe(d) === segundaDe(dia) : periodo === 'mes' ? d.slice(0, 7) === dia.slice(0, 7) : true);
  const usadasNoPeriodo = gastos.filter((g) => g.credito === 'aluno' && noPeriodo(g.dia)).length;

  // Passo 7: o próximo crédito.
  const proximo = livresAcademia.length ? 'academia'
    : livresAluno.length && usadasNoPeriodo < quantidade ? 'aluno' : null;
  const livres = [...livresAcademia, ...livresAluno];
  return {
    contrato, regra, dia, livres, perdidos, total: livres.length,
    usadasNoPeriodo, quantidade, periodo, proximo,
    motivo: proximo ? null : livres.length ? 'reposicoes-usadas' : 'sem-credito',
  };
}

const creditos = (n) => (n === 1 ? '1 crédito' : `${n} créditos`);
const usadas = (u, q) => `${u} de ${q} ${q === 1 ? 'reposição usada' : 'reposições usadas'}`;

// "2 créditos · 1 de 2 reposições usadas em dezembro".
export function textoDoSaldo(s) {
  if (!s) return null;
  if (!s.quantidade) return s.total ? creditos(s.total) : 'O contrato não tem reposição.';
  return `${creditos(s.total)} · ${usadas(s.usadasNoPeriodo, s.quantidade)} ${textoDoPeriodo(s.periodo, s.dia)}`;
}

// "Créditos 2 → 1 · Reposições de dezembro 1 de 2 → 2 de 2" (da proposta B).
export function textoAntesDepois(s) {
  if (!s?.proximo) return null;
  const cred = `Créditos ${s.total} → ${s.total - 1}`;
  if (s.proximo === 'academia') return `${cred} · crédito da academia, não conta nas reposições`;
  return `${cred} · Reposições ${nomeDoPeriodo(s.periodo, s.dia)} ${s.usadasNoPeriodo} de ${s.quantidade} → ${s.usadasNoPeriodo + 1} de ${s.quantidade}`;
}

// A origem de um crédito, para a ficha.
export function textoDoCredito(c) {
  return c.tipo === 'academia'
    ? `Aula de ${ddmm(c.dia)} cancelada pela academia`
    : `Cancelou a aula de ${ddmm(c.dia)} no prazo`;
}
```

O texto do período fica em `src/lib/agenda/periodo.js` (novo), porque o `aluno.js` também precisa dele (Tarefa 4) e o `reposicao.js` importa o `aluno.js`. Assim não há import circular:

```js
// src/lib/agenda/periodo.js
// O período das reposições em texto. Puro, sem import.
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mes = (dia) => MESES[Number(String(dia).slice(5, 7)) - 1];

// "nesta semana", "em dezembro", "no contrato".
export const textoDoPeriodo = (periodo, dia) => (periodo === 'semana' ? 'nesta semana' : periodo === 'contrato' ? 'no contrato' : `em ${mes(dia)}`);
// "da semana", "de dezembro", "do contrato".
export const nomeDoPeriodo = (periodo, dia) => (periodo === 'semana' ? 'da semana' : periodo === 'contrato' ? 'do contrato' : `de ${mes(dia)}`);
```

Casos de teste (limite 2 por semana, 2 reposições por mês, salvo onde diz):
- cancelou no prazo a segunda e não marcou outra: 1 crédito, "1 crédito · 0 de 2 reposições usadas em dezembro";
- cancelou no prazo a segunda e marcou a quarta na mesma semana (2 de 2): 0 créditos e 1 perdido;
- limite 3, só um fixo, cancelou no prazo e marcou outra (1 de 3): o crédito fica (decisão 12);
- cancelou fora do prazo: nenhum crédito;
- a aula cancelada pela academia dá 1 crédito da academia, e usar esse crédito não aumenta `usadasNoPeriodo`;
- com crédito da academia e do aluno, `proximo` é `'academia'`;
- 2 créditos do aluno e 2 reposições já usadas em dezembro: `proximo` null, `motivo` `'reposicoes-usadas'`; numa aula de janeiro, `proximo` `'aluno'`;
- período `semana`: a reposição da semana anterior não conta; período `contrato`: conta;
- a reposição cancelada no prazo devolve o crédito e não gera outro;
- o crédito nascido no contrato anterior não vale na renovação emendada (dois contratos com ids diferentes);
- quantidade zero: créditos do aluno não entram, "O contrato não tem reposição."; com um crédito da academia, "1 crédito";
- o fixo nunca gravado conta no `U` da semana (o fixo de terça e quinta, a terça cancelada no prazo e a quinta sem documento: o crédito fica, porque `U` é 1 de 2);
- `textoAntesDepois` com crédito do aluno: "Créditos 2 → 1 · Reposições de dezembro 1 de 2 → 2 de 2".

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Commit: `feat: saldo de reposição da Agenda`.

### Tarefa 4: marcar com reposição, barrar e oferecer a exceção (pura)

**Arquivos:** `src/lib/agenda/aluno.js`, `src/lib/__tests__/agendaAluno.test.js`.

Contrato: `situacaoParaMarcar({ aula, aluno, contratos, planos, aulas, modalities, saldo })` ganha o parâmetro `saldo` (o `saldoDeReposicao` para a aula, ou `undefined` enquanto a tela ainda não leu as aulas do aluno). O que muda é só o ramo do limite:

```js
  const lotada = Number(aula.ocupadas) >= Number(aula.vagas);
  if (uso >= limite) {
    const base = `Já fez ${uso} de ${limite} nesta semana`;
    // A exceção nunca passa por cima da vaga (decisão 4).
    const extra = { ...dados, saldo: saldo ?? null, podeExcecao: !lotada };
    if (saldo === undefined) return nao('limite', base, extra);
    if (lotada) return nao('lotada', 'Aula lotada', extra);
    if (saldo?.proximo) {
      return { pode: true, motivo: 'reposicao', origem: 'reposicao', creditoUsado: saldo.proximo, texto: 'Passa do limite da semana. Entra como reposição.', ...extra };
    }
    if (saldo?.motivo === 'reposicoes-usadas') {
      const quais = saldo.quantidade === 1 ? 'a reposição' : `as ${saldo.quantidade} reposições`;
      return nao('reposicoes-usadas', `${base} e usou ${quais} ${nomeDoPeriodo(saldo.periodo, saldo.dia)}.`, extra);
    }
    return nao('sem-credito', `${base} e não tem crédito de reposição.`, extra);
  }
```

O `aluno.js` importa `nomeDoPeriodo` de `./periodo.js` (Tarefa 3). O texto segue o mockup: "Já fez 3 de 3 nesta semana e usou as 2 reposições de dezembro.". Os outros ramos, a ordem de antes e o `podeExcecao: false` nos motivos de contrato (`sem-contrato`, `sem-modalidade`, `trancado`, `ja-marcado`) ficam como estão.

Casos de teste:
- 3 de 3 e saldo com crédito: `pode`, `motivo` `'reposicao'`, `creditoUsado` certo;
- 3 de 3 e saldo sem crédito: `sem-credito`, `podeExcecao: true`;
- 3 de 3, sem crédito, e a aula lotada: `lotada`, `podeExcecao: false`;
- 3 de 3 e `saldo` ainda `undefined`: `limite`, sem decidir reposição;
- contrato trancado: `podeExcecao` falso ou ausente;
- abaixo do limite, nada muda (os testes do PR 2 passam iguais).

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Commit: `feat: marcar como reposição e barrar com exceção na Agenda`.

### Tarefa 5: a fila (pura)

**Arquivos:** `src/lib/agenda/fila.js` (novo), `src/lib/__tests__/agendaFila.test.js` (novo).

Contrato:

- `filaFechaEm({ aula, prazos })`: o instante do início menos `filaFechaMin` (o padrão de `PRAZOS_PADRAO`, 30), ou null.
- `filaAberta({ aula, prazos, agora })`: `agora` antes de `filaFechaEm`.
- `cabeNaAula({ aula, aluno, contratos, planos, aulas, modalities, saldo })` (interna, exportada para os testes): o `situacaoParaMarcar` com a aula vista como se tivesse vaga (`{ ...aula, ocupadas: 0 }`) e o `saldo`, com `podeExcecao: false` sempre, porque a fila não tem exceção (decisão 17). É a mesma conta do marcar, menos a vaga: abaixo do limite volta `pode: true` com a origem `checkin`; no limite com crédito, `motivo: 'reposicao'` com o `creditoUsado`; no limite com `saldo` ainda `undefined`, `limite` (a conferir); sem crédito, `sem-credito` ou `reposicoes-usadas`; e os motivos de contrato como vêm.
- `situacaoParaFila({ aula, aluno, contratos, planos, aulas, modalities, agora, saldo })`, nesta ordem:
  - já está na fila: `{ pode: false, motivo: 'na-fila', texto: 'Já está na fila' }`;
  - o `situacaoParaMarcar` com a aula de verdade dá `pode: true`: há vaga, `{ pode: false, motivo: 'tem-vaga', texto: 'A aula tem vaga. Marque direto.' }`;
  - o `cabeNaAula` não pode: devolve a situação dele (o `limite` a conferir, o sem crédito, o contrato, o já marcado), sem exceção;
  - fila fechada: `{ pode: false, motivo: 'fila-fechada', texto: 'A fila desta aula fechou às 18:30.' }`;
  - senão `{ pode: true, contrato, comoReposicao }`, com o texto "1 de 3 nesta semana" ou, no limite com crédito, "Entra na fila como reposição. O crédito só é gasto se a vaga abrir.".
- `filaComSituacao({ aula, contratos, planos, aulas, modalities })`: cada entrada da fila, na ordem gravada, com `{ ...entrada, cabe, texto, contractId }`, sem saldo e sem leitura. Abaixo do limite, `cabe: true` e "1 de 3 nesta semana". No limite, `cabe: null` (a conferir na hora) e "Está em 3 de 3. Entra como reposição se tiver crédito quando a vaga abrir.". Contrato que deixou de valer, `cabe: false` com o motivo dele e ", é pulado se a vaga abrir".
- `quemSobe({ aula, contratos, planos, aulas, modalities, sai, lerSaldo })`, assíncrona: anda a fila na ordem gravada, sem o `leadId` de quem está cancelando, e para no primeiro que cabe. Quem está abaixo do limite cabe sem leitura. Quem está no limite custa um `await lerSaldo(leadId)` (a tela passa uma função que lê `aulasDoAluno` e devolve o `saldoDeReposicao` da aula; a falha da leitura conta como sem crédito, porque é melhor pular do que gastar crédito que não existe) e cabe só com `saldo.proximo`. Quem não cabe é pulado. Devolve `[]` ou `[{ leadId, contractId, origem, creditoUsado }]`, com `origem` `'checkin'` ou `'reposicao'` e o `creditoUsado` do saldo (o da academia primeiro, pelo `proximo`). É isso que a tela manda para a transação como `promover`. O `fila.js` continua puro: o `lerSaldo` é recebido, não importado.

**Custo de leitura da promoção.** Só no cancelamento de uma reserva com a fila aberta e não vazia: uma consulta `aulasDoAluno` por aluno da fila que está no limite da semana, na ordem, até o primeiro que cabe. No pior caso, a fila inteira no limite e sem crédito, são 50 consultas (o limite da fila); no caso comum, 0 (o primeiro está abaixo do limite) ou 1. Cada consulta traz as aulas que o aluno já tocou, como na gaveta. As aulas da semana, de onde sai o limite, a tela já tem em memória. A gaveta aberta não lê saldo de ninguém da fila.

Casos de teste:
- aula lotada, aluno em 1 de 3: pode entrar, sem `comoReposicao`;
- aula lotada, aluno em 3 de 3 com saldo com crédito: pode entrar, `comoReposicao: true` e o texto da reposição;
- aula lotada, aluno em 3 de 3 com saldo sem crédito: `sem-credito`, `podeExcecao: false`;
- aula lotada, aluno em 3 de 3 com reposições do período usadas: `reposicoes-usadas`, `podeExcecao: false`;
- aula lotada, aluno em 3 de 3 e `saldo` `undefined`: `limite`, sem decidir;
- aula com vaga: `tem-vaga`;
- contrato trancado: o motivo do contrato;
- 29 minutos antes do início com `filaFechaMin` 30: `fila-fechada`, com a hora certa em Brasília;
- `filaComSituacao` mantém a ordem, marca `cabe: true` abaixo do limite, `cabe: null` no limite e `cabe: false` sem contrato;
- `quemSobe` com a fila [Bia em 3 de 3 com crédito da academia, Caio em 1 de 3]: devolve a Bia como `reposicao` com `creditoUsado: 'academia'` e chama o `lerSaldo` uma vez;
- `quemSobe` com a fila [Bia em 3 de 3 sem crédito, Caio em 1 de 3]: pula a Bia e devolve o Caio como `checkin`;
- `quemSobe` com a fila [Caio em 1 de 3, Bia em 3 de 3]: devolve o Caio sem chamar o `lerSaldo`;
- `quemSobe` com o `lerSaldo` que falha para a Bia: pula a Bia;
- `quemSobe` não devolve quem está cancelando nem quem está sem contrato, e devolve `[]` com ninguém que caiba.

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Commit: `feat: fila de espera da Agenda (contas)`.

### Tarefa 6: acesso

**Arquivos:** `src/lib/acesso.js`, `src/lib/perfis.js`, `src/lib/__tests__/acesso.test.js`, `src/lib/__tests__/perfisSection.behavior.test.js`.

- [ ] Em `ACTIONS`, depois de `AGENDA_GRADE`: `AGENDA_EXCECAO: 'agenda.excecao'` e `AGENDA_CANCELAR_AULA: 'agenda.cancelarAula'`. A área fica `area('agenda', 'Agenda', [A.TELA_AGENDA, A.TELA_OCUPACAO], [A.AGENDA_MARCAR, A.AGENDA_FIXO, A.AGENDA_GRADE, A.AGENDA_EXCECAO, A.AGENDA_CANCELAR_AULA])`. As duas entram em `SO_DO_GESTOR`, depois de `A.AGENDA_GRADE`.
- [ ] Em `NOMES_DAS_PERMISSOES`: `'agenda.excecao': 'Marcar aula acima do limite, com exceção'` e `'agenda.cancelarAula': 'Cancelar aula ou dia inteiro'`.
- [ ] Testes: a tabela literal de `ACTIONS` em `acesso.test.js` ganha as duas; a lista `SO_DO_GESTOR` do teste ganha as duas; o caso "a Agenda: o consultor de fábrica..." passa a conferir que o consultor não tem `agenda.excecao` nem `agenda.cancelarAula` e o professor também não; um perfil salvo com `agenda.excecao` faz `can` devolver true; o `perfisSection.behavior.test.js` confere os dois nomes na área Agenda.
- [ ] O `gestorSweep.test.js` não muda: nenhuma tela nova pergunta ao `isGestor`.
- [ ] Rodar `npx vitest run src/lib/__tests__/acesso.test.js src/lib/__tests__/perfisSection.behavior.test.js src/lib/__tests__/acessoActionsRef.test.js`. Commit: `feat: permissões de exceção e de cancelar aula na Agenda`.

### Tarefa 7: regras do Firestore

**Arquivos:** `firestore.rules`, `src/lib/agenda/chavesDaAgenda.js`, `src/lib/__tests__/agendaRules.test.js`, `src/lib/__tests__/perfisRegrasAcoes.test.js`.

- [ ] `CHAVES_AULA` ganha `'excecoes'` (opcional, fora de `CHAVES_AULA_OBRIGATORIAS`). Atualizar o comentário: as chaves de cancelar valem neste PR, as de concluir no PR 4.
- [ ] No bloco `stronix_agenda_aulas`, a lista do `hasOnly` ganha `'excecoes'` (na mesma linha, porque o teste lê a lista por expressão regular). Sai `request.resource.data.status == 'aberta'` e entra:

```
        && request.resource.data.status in ['aberta', 'cancelada']
        && (request.resource.data.status == 'aberta' || pode(appId, ['agenda.cancelarAula']))
        && (resource == null || resource.data.status == 'aberta' || request.resource.data.status == resource.data.status)
        && request.resource.data.get('excecoes', []) is list
        && ((resource == null && request.resource.data.get('excecoes', []).size() == 0)
          || (resource != null && request.resource.data.get('excecoes', []) == resource.data.get('excecoes', []))
          || pode(appId, ['agenda.excecao']))
        && request.resource.data.fila.size() <= 50
```

  O que cada linha garante: só quem tem `agenda.cancelarAula` grava a aula cancelada; a aula cancelada não volta a aberta (o desfazer é fora do PR, decisão 5); a lista de exceções só muda com `agenda.excecao`; a fila tem no máximo 50. Fica como estava: `podePadrao(appId, ['agenda.marcar'])` na entrada, `ocupadas` inteiro e nunca acima de `vagas`, sem trava de professor, ninguém apaga. Atualizar o comentário do bloco.
- [ ] O que a regra não confere, e a tela e a transação garantem (vai para o CLAUDE.md): a `excecao` e o `creditoDaAcademia` dentro de cada reserva, a `canceladaComo`, o limite da semana e o saldo de reposição. A regra não lê itens de lista. É o mesmo limite do `ocupadas`, que a seção 13 da spec já aceita, e muda quando o app do aluno gravar pelo servidor.
- [ ] `agendaRules.test.js`:
  - o caso "membro da academia lê..." passa a cobrar a ausência de `||` só no `read` (o `create, update` agora tem as alternativas acima);
  - o caso "só status 'aberta'" vira: aceita `'aberta'` e `'cancelada'` e nunca `'concluida'`; `'cancelada'` pede `pode(appId, ['agenda.cancelarAula'])`; a aula cancelada não volta;
  - novo: `excecoes` só muda com `pode(appId, ['agenda.excecao'])`, e a criação sem a permissão exige a lista vazia;
  - novo: `fila.size() <= 50`;
  - o teste das chaves continua comparando `hasOnly` com `CHAVES_AULA` e `hasAll` com `CHAVES_AULA_OBRIGATORIAS`, agora com `excecoes` só no primeiro.
- [ ] `perfisRegrasAcoes.test.js`: `['stronix_agenda_aulas', ['agenda.marcar', 'agenda.cancelarAula', 'agenda.excecao']]`.
- [ ] Rodar `npx vitest run src/lib/__tests__/agendaRules.test.js src/lib/__tests__/perfisRegrasAcoes.test.js`. Commit: `feat: regras da aula cancelada e da exceção na Agenda`.

A regra não vai para o console nesta tarefa. Ver "Antes do merge".

### Tarefa 8: gravação

**Arquivos:** `src/lib/agenda/agendaWrites.js`, `src/lib/agenda/aulasGravadas.js`, `src/lib/agenda/errosDaAgenda.js`, `src/lib/leads.js`, `src/lib/__tests__/agendaWrites.test.js`.

Contrato. Todas as funções seguem as do PR 2: uma transação, leitura antes de gravação, documento inteiro só com as chaves de `CHAVES_AULA`, erro com `code`.

- **Peças internas:**
  - `gravarAula(tx, lido, reservas, appUser, extra = {})` ganha `extra`, espalhado depois do `doc0`, para a fila, as exceções e os campos do cancelamento.
  - `gravarInteracao(tx, db, { leadId, lead, appUser, text, gradeId, horarioId })` passa a receber os ids direto (os dois chamadores do PR 2 passam `grade.id` e `horario.id`).
  - `liberada(r, como, agora, appUser)`: `{ ...r, status: 'cancelada', canceladaNoPrazo: null, canceladaComo: como, canceladaEm, canceladaPorUid }` (decisão 23).
  - `abrirVaga` (decisão 15):

```js
// As reservas com uma vaga livre para mais um aluno, liberando quem não ocupa
// vaga (`fora`, o mapa leadId → 'trancado' | 'sem-contrato' que a tela calculou
// para esta aula) só o quanto precisar, na ordem da lista. null se não há vaga.
function abrirVaga(reservas, vagas, fora, agora, appUser) {
  const saida = [...reservas];
  for (let i = 0; i < saida.length && ocupadasDe(saida) >= vagas; i += 1) {
    const como = saida[i]?.status === 'marcada' ? fora?.[saida[i].leadId] : null;
    if (como) saida[i] = liberada(saida[i], como, agora, appUser);
  }
  return ocupadasDe(saida) < vagas ? saida : null;
}
```

- **`marcarAluno({ db, appUser, aula, grade, aluno, contractId, agora, origem = 'checkin', creditoUsado = null, excecao = null, fora = {}, modalidadeNome })`**:
  - `LOTADA` passa a sair do `abrirVaga` (null);
  - `origem: 'reposicao'` grava `creditoUsado` na reserva;
  - `excecao` (`{ motivo }`, de 1 a 200 caracteres depois do `trim`; vazio recusa `MOTIVO_VAZIO`) grava na reserva `excecao: { porUid, motivo }`, soma o `leadId` em `excecoes`, lê o lead na transação (`LEAD_SUMIU` se não existe) e grava a interação "Aula com exceção: quinta, 10/12 às 18:00, Funcional. Motivo: ...." (decisão 19);
  - quem estava na fila desta aula sai dela;
  - a reativação da fixa cancelada do PR 2 continua igual (o `semCancelamento` agora limpa também `canceladaComo`).
- **`cancelarReserva({ db, appUser, aula, grade, leadId, noPrazo, agora, promover = [], fora = {} })`**: depois de cancelar, se `filaAberta({ aula: lido.doc0, prazos: grade?.prazos, agora })`, procura na fila gravada a primeira entrada cujo `leadId` está em `promover` (`[{ leadId, contractId, origem, creditoUsado }]`, do `quemSobe`) e que não está marcada, abre a vaga com `abrirVaga` e põe a entrada como reserva `{ leadId, nome, contractId, origem, status: 'marcada', marcadaEm, porUid, daFila: true }`, mais `creditoUsado` quando `origem` é `'reposicao'`, tirando-a da fila. A origem é a que a tela decidiu antes da transação; a transação não refaz a conta do limite nem do saldo (limite conhecido). Sem ninguém em `promover`, ou com a entrada de `promover` que já saiu da fila, ninguém sobe, e a fila fica como está (decisão 7). A trava `ACIMA_DAS_VAGAS` do PR 2 fica.
- **`entrarNaFila({ db, appUser, aula, grade, aluno, agora, fora = {} })`**: `JA_MARCADO` se ele já está na aula, `JA_NA_FILA` se já está na fila, `TEM_VAGA` se `abrirVaga` acharia vaga (aí a tela marca direto), `FILA_CHEIA` com 50 na fila (o limite da regra). Grava `{ leadId, nome, entrouEm, porUid }` no fim da fila.
- **`sairDaFila({ db, appUser, aula, grade, leadId })`**: `NAO_NA_FILA` se ele não está lá.
- **`cancelarAulasDaAcademia({ db, appUser, aulas, grades, motivo, agora, foraPorAula = {} })`**: `aulas` são as aulas da tela (uma, ou as de um dia). Recusa `MOTIVO_VAZIO`. Numa transação só (decisão 22): lê todas; pula a que já não está aberta ou já começou; em cada uma, a reserva `marcada` de quem está fora vira `liberada(r, fora)`, a dos outros vira `{ ...liberada(r, 'academia'), creditoDaAcademia: true }`, a fila fica vazia, `status: 'cancelada'`, `canceladaPor: { uid, nome }` e `canceladaMotivo: motivo.trim()`. Devolve `{ aulas, alunos }` (quantas aulas e quantos alunos ganharam crédito).
- **`cancelarAulasDoContrato({ db, appUser, leadId, chaves, aPartirDe, contratosQueFicam, planos, agora })`**: relê cada aula de `chaves`, pula a que não está aberta, já começou ou é de antes de `aPartirDe`, e cancela a reserva `marcada` do aluno com `liberada(r, 'contrato')` quando `contratoDoDia({ contratos: contratosQueFicam, ... })` não acha contrato para a modalidade no dia (decisão 24). Grava só as aulas que mudaram.
- **`porFixo`** ganha `semContrato = []` (os `leadId` dos vigentes sem contrato no dia de início, que a tela calculou). `SEM_VAGA_DE_FIXO` passa a contar só os vigentes fora dessa lista. Quando o horário está cheio contando todos, os sem contrato saem até sobrar a vaga, os de `desde` mais antigo primeiro: ganham `ate = desde` (ou saem do documento, se começariam depois), com a interação "Horário fixo retirado: quinta às 18:00, Funcional, sem contrato valendo." na ficha de cada um (decisão 8). Os leads deles são lidos na mesma transação, depois do documento de fixos.
- **`aulasDoAluno({ db, leadId })`** em `aulasGravadas.js`: o `getDocs` por `alunoIds` (`array-contains`), com o `id`. A gaveta usa para o saldo, e o `ContractOutcomeModal` para as chaves da cascata.
- **`FRASES_DA_AGENDA`** ganha `JA_NA_FILA: 'Este aluno já está na fila.'`, `NAO_NA_FILA: 'Este aluno já não estava na fila.'`, `TEM_VAGA: 'Abriu uma vaga nesta aula. Marque o aluno direto.'`, `FILA_CHEIA: 'A fila desta aula está cheia.'` e `MOTIVO_VAZIO: 'Escreva o motivo.'`.
- **`leads.js`**: o comentário do `AGENDA_FIXO_TYPE` passa a dizer que ele cobre pôr e tirar fixo e a aula com exceção.

Casos de teste, no Firestore falso do `agendaWrites.test.js`:
- **vaga disputada**: duas `marcarAluno` na última vaga, uma depois da outra; a segunda recusa `LOTADA` e não grava;
- **vaga de quem está fora**: aula com 2 de 2, um trancado em `fora`; marcar outro aluno grava o trancado com `status: 'cancelada'`, `canceladaNoPrazo: null`, `canceladaComo: 'trancado'`, e o novo marcado; com os dois dentro das vagas, nada é liberado;
- **reposição**: grava `origem: 'reposicao'` e `creditoUsado`;
- **exceção**: grava `excecao` na reserva, o `leadId` em `excecoes` e a interação `agenda_fixo` com o motivo; motivo em branco recusa `MOTIVO_VAZIO` sem gravar; lead apagado recusa `LEAD_SUMIU`;
- **exceção em aula lotada**: recusa `LOTADA`;
- **promoção da fila**: aula 2 de 2 com Bia e Caio na fila, Bia em `promover` como `checkin`; cancelar a Ana põe a Bia na aula com `origem: 'checkin'` e `daFila: true`, sem `creditoUsado`, tira a Bia da fila e deixa o Caio;
- **promoção como reposição**: a mesma aula, Bia em `promover` com `origem: 'reposicao'` e `creditoUsado: 'academia'`; a reserva dela grava os dois e `daFila: true`;
- **fila que pula** (a Bia no limite e sem crédito, que o `quemSobe` deixou de fora): só o Caio em `promover`; a Bia fica na fila, na mesma posição, e o Caio sobe;
- **quem saiu da fila**: a Bia em `promover`, mas fora da fila gravada (saiu entre a leitura e a gravação); ninguém sobe e a vaga fica aberta;
- **fila fechada**: o mesmo cancelamento 20 minutos antes do início (`filaFechaMin` 30) não promove ninguém;
- **entrar e sair da fila**: `JA_NA_FILA`, `TEM_VAGA`, `NAO_NA_FILA`;
- **cancelar a aula**: a aula fica `cancelada` com `canceladaPor` e `canceladaMotivo`, os marcados com `creditoDaAcademia: true`, o fora sem crédito, a fila vazia, `ocupadas` 0; cancelar de novo pula a aula; marcar nela recusa `AULA_FECHADA`;
- **cancelar o dia**: três aulas de sexta numa transação, uma que já começou fica como estava; devolve `{ aulas: 2, alunos: N }`;
- **contrato cancelado**: aluno com reservas em 12/12 e 19/12, `aPartirDe` 15/12: só a de 19/12 é liberada com `canceladaComo: 'contrato'`; com outro contrato valendo para a modalidade, nada muda;
- **fixo sem contrato**: horário de 2 vagas com 2 vigentes, um sem contrato; `porFixo` de um aluno novo grava o sem contrato com `ate` e a interação dele, e o novo como vigente; sem ninguém em `semContrato`, recusa `SEM_VAGA_DE_FIXO`;
- **saldo depois das gravações**: o `saldoDeReposicao` sobre o `store` depois de um cancelamento no prazo dá 1 crédito, e depois de marcar a reposição dá 0; o mesmo depois de a Bia subir da fila como reposição.

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Rodar `npx vitest run src/lib/__tests__/agendaWrites.test.js`. Commit: `feat: gravação da reposição, da fila, da exceção e do cancelamento na Agenda`.

### Tarefa 9: a gaveta da aula

**Arquivos:** `src/views/agenda/AulaGaveta.jsx`, `src/views/agenda/AgendaView.jsx`, `src/App.jsx`, `src/lib/__tests__/agenda.behavior.test.js`.

- [ ] `App.jsx` passa `contratosProntos={contractsTenant === sessionTenant}` à Agenda. A `AgendaView` monta `foraDe = contratosProntos ? foraDaAgenda({ contratos, planos }) : null` (num `useMemo`) e o passa ao `aulasDaSemana`. Sem os contratos, nada fica fora e a gaveta não libera vaga de ninguém, para uma lista vazia de contratos nunca tirar todo mundo da aula.
- [ ] **Marcar acima do limite.** Escolhido um aluno com `motivo: 'limite'`, a gaveta lê `aulasDoAluno` uma vez (estado chaveado pelo `leadId`), mostra "Conferindo os créditos…" e chama o `situacaoParaMarcar` com o `saldoDeReposicao` da aula. Daí:
  - **com crédito**: a opção "Só nesta aula, como reposição", com "Usa 1 crédito: ficam 1 crédito e 2 de 2 reposições usadas em dezembro" e a linha do `textoAntesDepois`. O botão grava com `origem: 'reposicao'` e o `creditoUsado`;
  - **sem crédito e com `can(appUser, ACTIONS.AGENDA_EXCECAO)`**: o motivo, "Dá para marcar com exceção." e o botão "Marcar com exceção", que abre no lugar o campo Motivo (obrigatório, até 200 caracteres) e a frase "Fica na linha do tempo da ficha de Ana, com o seu nome e o motivo. Não gasta crédito de reposição.". O rodapé diz "Ana entra com exceção. O motivo vai para a ficha.";
  - **sem crédito e sem a permissão**: o motivo e "A exceção é de quem tem a permissão.", sem botão (decisão 6);
  - **trancado ou sem contrato**: o motivo do contrato ("Contrato trancado", "Contrato vencido em 28/11"), sem exceção.
- [ ] **Fila.** Com a aula lotada:
  - a seção "Fila de espera" (do `filaComSituacao`), na ordem, com "Entrou em 03/12 às 09:14 · 1 de 3 nesta semana", a linha de quem está no limite ("Está em 3 de 3. Entra como reposição se tiver crédito quando a vaga abrir."), a linha apagada de quem não cabe (sem contrato) e "Tirar da fila" (`sairDaFila`) para quem tem `agenda.marcar`;
  - a frase "Se uma vaga abrir até as 18:30, o primeiro da fila que ainda couber entra sozinho." (o `filaFechaEm`), ou "A fila fechou às 18:30. A vaga que abrir fica para quem marcar." depois disso;
  - o rodapé "Aula lotada. 3 na fila." com o "Pôr na fila", que abre a busca de aluno com o `situacaoParaFila` em cada linha e a frase "Entrar na fila pede o mesmo que marcar, menos a vaga. Estar na fila não conta nas aulas da semana.". Escolhido um aluno com `motivo: 'limite'`, a gaveta lê `aulasDoAluno` como no Marcar ("Conferindo os créditos…") e chama o `situacaoParaFila` com o saldo: com crédito, "Entra na fila como reposição. O crédito só é gasto se a vaga abrir." e o botão "Pôr na fila"; sem crédito, o motivo do `sem-credito` ou do `reposicoes-usadas`, sem botão e sem exceção, para qualquer perfil;
  - o Cancelar de cada reserva, com a fila aberta e não vazia, mostra "Conferindo a fila…", roda o `quemSobe` com as aulas da semana e o `lerSaldo` (que lê `aulasDoAluno` e monta o `saldoDeReposicao` da aula) e passa o resultado em `promover`, junto com `fora`. Depois de gravar, se alguém subiu, a gaveta diz "Bia saiu da fila e entrou na aula." ou, como reposição, "Bia saiu da fila e entrou na aula como reposição.".
- [ ] **Não ocupam vaga.** As reservas com `fora` saem de Marcados e vão para a seção "Não ocupam vaga": "Contrato trancado. O horário fica guardado e a vaga abriu para outro aluno." e "Horário fixo sem contrato desde 28/11. Sai do horário quando outro aluno ocupar a vaga ou a equipe tirar.". O Marcar e a exceção passam `fora` (o mapa das reservas da aula).
- [ ] **Horário fixo**: o `situacaoParaFixo` recebe o `foraDe`, e o `porFixo` recebe `semContrato` (os vigentes do horário com `foraDe(leadId, modalidadeId, desde) === 'sem-contrato'`), para o fixo sem contrato não segurar a vaga (decisão 8). A aba Aulas faz o mesmo (Tarefa 11).
- [ ] **Chips de origem em Marcados**: Fixo, Avulso, Reposição ("4ª aula da semana, com o crédito de 24/11") e Exceção.
- [ ] **Aula cancelada** (`status === 'cancelada'`): o cabeçalho "Aula cancelada", "Johnny cancelou em 02/12 às 16:40. Motivo: feriado.", "Ganharam crédito da academia: 8" e "Esta aula não aceita marcação.", sem nenhuma ação.
- [ ] **Cancelar esta aula**, no fim da gaveta, só com `can(appUser, ACTIONS.AGENDA_CANCELAR_AULA)` e com a aula aberta e futura: abre no lugar "Cancelar a aula de quinta, 03/12 às 19:00? Os 8 marcados ganham 1 crédito da academia, que não conta nas reposições do período. Os 3 da fila saem dela.", o campo Motivo e os botões "Manter a aula" e "Cancelar a aula". Grava com `cancelarAulasDaAcademia` e uma aula.
- [ ] Os erros novos passam pelo `fraseDoErro`. A gaveta importa as frases de `errosDaAgenda.js` (a cópia local do PR 2 sai, como o comentário de lá pedia).
- [ ] Testes em `agenda.behavior.test.js` (com as gravações trocadas por `vi.fn`, como no PR 2):
  - o gestor vê "Marcar com exceção" para o aluno sem crédito, e o motivo vazio não grava; o consultor vê "A exceção é de quem tem a permissão." e nenhum botão;
  - um consultor com perfil salvo que tem `agenda.excecao` vê o botão;
  - o aluno com crédito grava `marcarAluno` com `origem: 'reposicao'`, e a linha "Créditos 2 → 1 · ..." aparece;
  - na aula lotada, o "Pôr na fila" grava `entrarNaFila` para o aluno abaixo do limite;
  - o aluno no limite com crédito mostra "Entra na fila como reposição" e grava `entrarNaFila`; o aluno no limite sem crédito aparece sem o botão, também para o gestor;
  - o Cancelar de uma reserva manda em `promover` o primeiro da fila que cabe: com a Bia no limite e com crédito na frente, a Bia como `reposicao`; com a Bia sem crédito, o Caio como `checkin`;
  - o trancado aparece em "Não ocupam vaga", e a ocupação do bloco conta sem ele;
  - "Cancelar esta aula" só aparece com `agenda.cancelarAula`, mostra os números da confirmação e grava com o motivo;
  - a aula cancelada mostra o motivo e não tem Marcar.
- [ ] Commit: `feat: reposição, fila, exceção e aula cancelada na gaveta da Agenda`.

### Tarefa 10: o quadro e o dia cancelado

**Arquivos:** `src/views/agenda/QuadroSemana.jsx`, `src/views/agenda/AgendaView.jsx`, `src/lib/__tests__/agenda.behavior.test.js`.

- [ ] O bloco da aula lotada mostra "Lotada" e o selo "+3" com a fila; o rótulo de leitura diz "lotada, 3 na fila".
- [ ] O bloco da aula cancelada fica riscado, com "Cancelada" no rótulo. O dia com todas as aulas canceladas ganha a coluna listrada.
- [ ] Com `can(appUser, ACTIONS.AGENDA_CANCELAR_AULA)`, o cabeçalho de cada dia com aula aberta e futura ganha o botão "…" ("Ações de sexta, 25/12"), que abre um `Popover` do shadcn com "Cancelar as aulas de sexta, 25/12", "São 5 aulas, com 23 alunos marcados. Cada um ganha 1 crédito da academia, que não conta nas reposições do período. Quem estava na fila sai dela.", o campo Motivo e os botões "Manter as aulas" e "Cancelar 5 aulas". Os números saem das aulas da semana que a tela já tem (`ocupadas` e a fila). Grava com `cancelarAulasDaAcademia` e as aulas abertas e futuras do dia, passando o mapa `fora` de cada uma.
- [ ] O `QuadroSemana` recebe o botão por uma prop nova (`acaoDoDia(dia)`, que devolve o elemento ou null), desenhada ao lado da data do cabeçalho. A Grade de horários não passa a prop e fica igual.
- [ ] Testes: o "…" só aparece para quem tem a permissão e só nos dias com aula aberta futura; a confirmação diz o número certo de aulas e de alunos; o motivo vazio não grava; o bloco cancelado tem "Cancelada" no rótulo.
- [ ] Commit: `feat: aula e dia cancelados pela academia no quadro da Agenda`.

### Tarefa 11: a aba Aulas da ficha e a Ocupação

**Arquivos:** `src/components/profile/AulasTab.jsx`, `src/views/agenda/OcupacaoView.jsx`, `src/App.jsx`, `src/lib/__tests__/aulasTab.behavior.test.js`, `src/lib/__tests__/ocupacao.behavior.test.js`.

- [ ] **Seção Reposição**, uma por modalidade com contrato valendo hoje: o `textoDoSaldo` ("2 créditos · 0 de 1 reposição usada em dezembro"), a lista dos créditos livres com o `textoDoCredito`, e os perdidos com a explicação "O crédito de segunda, 30/11 não ficou: marcou a quarta, 02/12 na mesma semana, então só usou as aulas que tinha." (a aula que ocupou o lugar é a primeira aula da semana que conta e não é reposição, depois do dia do crédito). O saldo sai de `saldoDeReposicao` com os `docs` que a aba já assina, para o dia de hoje.
- [ ] **Trancado**: o fixo da modalidade trancada ganha o selo "Trancado", e "Esta semana" mostra "Trancado" no lugar de "1 de 2". Sai do `foraDaAgenda` de hoje.
- [ ] **Próximas aulas**: a aula cancelada pela academia aparece com "Cancelada pela academia".
- [ ] **Histórico** (`estadoDoHistorico`): `canceladaComo` `'academia'` dá "Cancelada pela academia"; `'trancado'`, "Contrato trancado"; `'sem-contrato'` e `'contrato'`, "Sem contrato". A reserva de reposição ganha o chip "Reposição" e a de exceção, "Exceção". O "Cancelada no prazo" só aparece com `canceladaNoPrazo === true` (antes, qualquer valor que não fosse `false`).
- [ ] O Cancelar da aba passa `promover` (o mesmo `quemSobe` com o `lerSaldo`, sobre as aulas da semana da aula cancelada) e `fora`, como a gaveta, e o Pôr horário fixo passa `foraDe` ao `situacaoParaFixo` e `semContrato` ao `porFixo`.
- [ ] **Ocupação**: `App.jsx` passa `contratos`, `planos` e `contratosProntos` à `OcupacaoView`, que monta o `foraDe` como a Agenda. A aula cancelada já sai da conta (`ocupacaoDaSemana` filtra `status !== 'cancelada'` desde o PR 2); o trancado deixa de contar como vaga tomada.
- [ ] Testes: o saldo e um crédito perdido com a explicação; o selo Trancado; "Cancelada pela academia" nas próximas e no histórico; a Ocupação sem o trancado.
- [ ] Commit: `feat: reposição e trancamento na aba Aulas e na Ocupação`.

### Tarefa 12: o cancelamento do contrato tira o aluno das aulas

**Arquivos:** `src/modals/ContractOutcomeModal.jsx`, `src/lib/__tests__/contractOutcomeAgenda.behavior.test.js` (novo, jsdom).

O gancho é o `handleConfirm` do `ContractOutcomeModal`, logo depois do `await commitContractPatch(...)` e do `toast.success`, só quando `action === 'cancelar'`, sem `undo` (desfazer a renovação devolve o contrato anterior, e a leitura acerta sozinha) e com o módulo (`hasModule(appUser?.tenantModules, MODULES.FALTOSOS)`).

```js
      if (action === 'cancelar' && !undo && hasModule(appUser?.tenantModules, MODULES.FALTOSOS)) {
        // O contrato já está cancelado: a falha da agenda só avisa, nunca desfaz.
        try {
          const contratoId = contract ? contract.id : lead?.currentContractId;
          const aulas = await aulasDoAluno({ db, leadId: lead.id });
          const aPartirDe = somarDias(diaEmBrasilia(when), 1);
          const chaves = aulas.filter((a) => a.dia >= aPartirDe && (a.status ?? 'aberta') === 'aberta').map((a) => a.id);
          if (chaves.length) {
            await cancelarAulasDoContrato({
              db, appUser, leadId: lead.id, chaves, aPartirDe, agora: new Date(), planos,
              contratosQueFicam: (contratos || []).filter((c) => c.id !== contratoId),
            });
          }
        } catch (e) {
          console.error('Agenda depois do cancelamento do contrato:', e);
          toast.warning('O contrato foi cancelado, mas as aulas marcadas depois do fim continuam na Agenda. Cancele pela aba Aulas.');
        }
      }
```

- O bloco fica dentro do `try` de fora, mas com o próprio `try/catch`: um erro da Agenda nunca cai no "Não foi possível salvar", nunca desfaz o `setParcelasEnviadas` e nunca impede o `onDone`. O `planos` vem do `useGeneralConfig()`, que o modal já lê para os `contratos`.
- As aulas fixas que ninguém gravou não precisam de gravação: a leitura já ignora o aluno sem contrato (Tarefa 2).
- Trancar e reativar não gravam nada na Agenda (decisão 10).

Casos de teste (jsdom, com `commitContractPatch`, `aulasDoAluno` e `cancelarAulasDoContrato` trocados por `vi.fn`):
- cancelar com o módulo chama `cancelarAulasDoContrato` com o dia seguinte ao cancelamento e sem o contrato cancelado em `contratosQueFicam`;
- sem o módulo, não chama;
- desfazer a renovação não chama;
- se `cancelarAulasDoContrato` falha, o toast de sucesso do contrato sai, o aviso âmbar sai, o `onDone` roda e o "Não foi possível salvar" não aparece;
- trancar não chama.

- [ ] Escrever os testes, ver falhar, implementar, ver passar. Commit: `feat: cancelar o contrato tira o aluno das aulas marcadas depois do fim`.

### Tarefa 13: documentação e conferência

**Arquivos:** `CLAUDE.md`.

- [ ] A seção "Agendas" ganha "### PR 3: reposição, fila, aula cancelada e exceção", com: o saldo calculado na leitura (onde mora, a conta por semana e o custo); o crédito da academia primeiro; a fila com as mesmas condições do marcar, menos a vaga e sem exceção, e a promoção na gravação do cancelamento, como aula comum ou como reposição, com o custo de leitura dela; quem está fora e a liberação só quando precisa; o `valeNoDia` pelas datas de cancelamento e trancamento; as duas permissões e o que a regra confere e não confere; a cascata do contrato e o aviso quando ela falha; a exceção com o tipo `agenda_fixo`; e os limites conhecidos (abaixo).
- [ ] A tabela de sistemas do `CLAUDE.md` da raiz da STRONIX-FIRMA e a tabela "Últimas Atualizações" ganham a linha do PR 3 no merge, como nos PRs 1 e 2 (isso é do coordenador, porque a pasta não é repositório git).
- [ ] Rodar a base inteira: `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] Commit: `docs: PR 3 das Agendas no CLAUDE.md`.

---

## Antes do merge

1. **O Johnny publica a regra de `stronix_agenda_aulas`** no console do Firebase, com o OK dele, e só depois a PR entra na `main`. Quem pede e confere é o coordenador, não o subagente que executa. Conferir antes que a regra no ar é a da `main` (a do PR 2), anotar o ruleset de antes para a volta e o novo.
2. Conferir na STRONIX quem tem cópia de perfil salva: as duas permissões novas não aparecem para quem já tem `acesso.permissoes` (o gestor tem tudo sempre).
3. Teste numa academia de teste ou com cadastros de teste na STRONIX, porque a Agenda ainda não vale para os alunos (spec, seção 16): cancelar no prazo e ver o crédito na ficha, marcar a reposição, encher uma aula e pôr alguém na fila, cancelar e ver a promoção, cancelar uma aula e um dia, trancar um contrato de teste e ver a vaga abrir, cancelar um contrato de teste com aula marcada depois do fim, e marcar com exceção como gestor e tentar como consultor.

## Limites conhecidos que ficam

- **Desfazer a aula ou o dia cancelado pela academia** não existe (decisão 5). A regra recusa a aula cancelada voltar a aberta.
- **O trancado que reativa** perde a aula em que a vaga dele já foi dada a outro aluno. Nas outras, ele continua marcado.
- **A regra não lê os itens das listas**: a `excecao` e o `creditoDaAcademia` de cada reserva, a `canceladaComo`, o limite da semana e o saldo são garantidos pela tela e pela transação. A regra só cobra a lista `excecoes`, o status e a fila.
- **O limite da semana, o saldo e quem sobe da fila** são calculados antes da transação, com o que a tela leu (como o limite do PR 2), porque a transação do navegador não faz consulta. Duas gravações no mesmo segundo podem passar: o mesmo crédito gasto duas vezes, ou um aluno da fila subindo acima do limite porque marcou outra aula entre a leitura e a gravação.
- **A promoção avalia a fila só até o primeiro que cabe.** Se ele sair da fila entre a leitura e a gravação, ninguém sobe e a vaga fica aberta para quem marcar.
- **A promoção custa leitura**: uma consulta `aulasDoAluno` por aluno da fila no limite da semana, até o primeiro que cabe, no máximo 50 por cancelamento (Tarefa 5).
- **O crédito que não ficou depois de usado** (o aluno usa o crédito e depois marca outra aula na semana em que ele nasceu) deixa o saldo em zero, sem ficar negativo.
- **As semanas antigas são montadas com a grade de hoje**: um horário fixo de uma grade que mudou de dia pode contar diferente na conta do crédito daquela semana.
- **A consulta do saldo cresce com o histórico do aluno**, sem filtro de data (só as aulas que alguém tocou).
- **A cascata do contrato pode falhar** depois do contrato cancelado; a tela avisa e a equipe cancela pela aba Aulas. A leitura já não conta o aluno nessas aulas.

## Fora deste PR

- Presença, Concluir aula, gravação em `stronix_presencas`, tarefa na Meta do professor e as aulas da grade na Agenda de hoje (PR 4).
- Desfazer a aula ou o dia cancelado.
- Aviso ao aluno da promoção da fila e da aula cancelada (spec do Coach).
- A aula experimental ocupando vaga da grade e a vaga experimental.
- O aluno marcando pelo app, com o prazo barrando e a gravação pelo servidor.
- As aulas por semana do Experience (spec, seção 17, item 3).
