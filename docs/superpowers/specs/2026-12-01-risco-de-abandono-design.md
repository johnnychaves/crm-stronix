---
status: revisão
---

# Risco de abandono

Pedido do Johnny em 01/12/2026: medir o risco de cada aluno não renovar e parar de vir de vez, a partir das presenças da catraca. Mockup aprovado: `docs/superpowers/specs/mockups/2026-12-01-risco-de-abandono.html` (ficha com a pílula ao lado do estado, aba Presenças com o cartão completo, Clientes, Meta do professor e Configurações).

## Decisões do Johnny

- O risco é para todos: professor, consultor e gestor.
- Regras que dá para explicar, em dois níveis (Alto e Médio), sempre com o motivo escrito. Tudo configurável por academia.
- Os sinais são dois: **frequência caindo** e **aluno novo sem ritmo**.
- O risco alto vira tarefa de contato na Meta do professor do aluno.
- Na ficha, só uma pílula discreta ao lado do estado ("Risco alto · −67%", com as barrinhas das 6 semanas), no lugar da frase que repetia o estado ("Contrato vencido", "Aluno ativo há…"). Os detalhes ficam na aba Presenças.

## 1. As regras (padrões de fábrica, todos configuráveis)

Só entra cliente com contrato ativo ou a vencer que **não** é faltoso (estado `faltando`): o risco é de quem ainda vem, mas está sumindo. Trancado e sem contrato ficam de fora.

- **Frequência caindo**: as vezes nas últimas 2 semanas (hoje e os 13 dias antes) contra a média de 2 semanas nas 4 semanas anteriores. Só conta quem vinha pelo menos `baseMinima` (4) vezes a cada 2 semanas.
  - Alto: queda de `quedaAlto`% (50) ou mais.
  - Médio: queda de `quedaMedio`% (30) até a do alto.
- **Aluno novo sem ritmo**: matriculado (primeira matrícula, `clienteSince`) há no máximo `diasNovo` (60) dias, e há pelo menos 14 dias (antes disso não há 2 semanas para medir).
  - Alto: até `novoAlto` (0) vezes nas últimas 2 semanas.
  - Médio: até `novoMedio` (1) vez.
- Se os dois sinais valem, fica o nível mais alto; no empate, o aluno novo.
- **Tarefa**: o risco alto vira tarefa na Meta do professor; com `tarefaMedio` ligado, o médio também.

Os padrões moram no código, e a configuração da academia (`stronix_config/faltosos.risco`) os sobrepõe campo a campo, com limites: quedas de 10 a 100, `quedaMedio` menor que `quedaAlto`, base de 1 a 20, dias do novo de 14 a 180, vezes do novo de 0 a 10 com `novoAlto` menor que `novoMedio`.

## 2. O dado

- O resumo da presença do lead (`lead.presenca.dias`) passa a guardar **49 dias** (hoje são 35), para caberem as 6 semanas. `JANELA_DO_RESUMO` vai a 49, e o `scripts/backfill-presenca-resumo.js` roda de novo depois do deploy para os alunos que já têm resumo.
- A conta diária dos faltosos (`api/_faltososDiario.js`) calcula também o risco de cada cliente, na mesma leitura, e grava no lead, só quando muda:

```js
risco: {
  nivel: 'alto' | 'medio',
  tipo: 'queda' | 'novo',
  motivo: 'Vinha 6 vezes a cada 2 semanas, veio 2 nas últimas 2.',
  antes: 6, agora: 2, queda: 66,     // arredondada para baixo     // queda só no tipo 'queda'
  semanas: [3, 3, 2, 4, 2, 0],       // as 6 semanas, da mais antiga à atual
  desde: '2026-11-28',               // o dia em que entrou no nível atual
  calculadoEm: '2026-12-02',
} // ou null, quando não há risco
```

  A gravação do lead é um `update` só do campo `risco`, numa transação por aluno que relê o lead, como a dos faltosos.
- A conta é pura: `src/lib/faltosos/risco.js` (`riscoDe(lead, estadoFaltoso, hojeDia, config)`), na lista dos puros do `faltosos.imports.test.js`.

## 3. A tarefa do professor

O risco alto (e o médio, se ligado) usa o mesmo documento `stronix_faltosos/{leadId}`, com `status: 'risco'`. Faltoso e risco nunca valem juntos, então o documento é um só por aluno:

- O aluno entra em risco e não tem estado aberto: nasce `{ status: 'risco', professorId, tarefa: { tipo: 'risco', status: 'pendente', ... } }`.
- O risco cai (voltou ao ritmo): o estado `risco` fecha a tarefa pendente como `voltou` e vira `status: 'ok'`.
- O aluno passa do marco de falta: a conta dos faltosos tem precedência e o estado vira `faltando`, como hoje.
- O professor fecha a tarefa com o mesmo "Registrar contato", e as regras do Firestore (`professorFaltosoOk`) precisam aceitar o `status: 'risco'`. Mudou a regra, publica no console antes do merge.

## 4. A tela

- **Ficha** (`LeadProfileView`, cabeçalho): para cliente, sai a dica ao lado da etiqueta de estado. No lugar entra a pílula do risco (`RiscoPilula`), só quando há risco, com as 6 barrinhas e "Risco alto · −67%" (no tipo novo, "Risco alto · aluno novo"). O clique leva à aba Presenças. O lead continua com o "Chegou por…".
- **Aba Presenças, refeita** (proposta B do mockup `docs/superpowers/specs/mockups/2026-12-02-aba-presencas.html`, escolhida pelo Johnny em 02/12/2026, no lugar do calendário de três meses):
  - à esquerda, **um mês grande** com setas para o mês anterior e o seguinte (até onde houver presença guardada). Cada dia com presença mostra a hora de chegada, em azul na catraca e em verde-água na agenda; com o aluno em risco ou faltando, os dias depois da última presença até hoje ficam listrados em rosa. Abre no mês de hoje;
  - à direita, **o estado**: "Risco alto de abandono" (ou médio) com o motivo, desde quando e os três números (antes, agora, queda); sem risco, "Em dia" com as vezes nos últimos 30 dias; faltoso, "Sem vir há N dias" (a faixa que hoje fica no cabeçalho);
  - embaixo do estado, três fatos: última presença, vezes nos últimos 30 dias e os dias que costuma vir (os dias da semana com presença em pelo menos 40% das semanas dos últimos 90 dias);
  - a leitura continua a de hoje (`usePresencasDoAluno`, por id do mês), e o detalhe de um dia ao clicar também.
  A aba ganha o ponto na cor do risco.
- **Clientes**: a coluna Risco com a pílula, e a pílula de filtro "Risco" (Alto, Médio), no endereço (`risco=alto,medio`).
- **Meta do professor**: a barra "Foco em" ganha a aba "Em risco", com as tarefas de risco no mesmo bloco Agora dos faltosos e a frase "Ainda vem, mas caiu de 6 para 2 vezes a cada 2 semanas."
- **Meta do consultor**: nas tarefas de renovação, a pílula do risco aparece ao lado da faixa de presença.
- **Configurações → Metas & ritmo**: o bloco "Risco de abandono", abaixo do Faltosos, só no modo catraca, com os campos da seção 1.

## 5. Testes

- `risco.js`: os dois sinais nos dois níveis, a base mínima, o aluno novo antes de 14 dias, o faltoso de fora, o contrato não ativo de fora, o empate, a configuração com campo fora do limite voltando ao padrão.
- A conta diária: grava o `risco` no lead só quando muda, abre e fecha a tarefa `risco`, o faltoso tem precedência.
- As regras do Firestore do professor com o `status: 'risco'`.
- A pílula, o cartão, o filtro de Clientes e a aba da Meta em jsdom.

## Fora desta entrega

- Painel do gestor com os números do risco.
- Outros sinais (contrato perto do fim, parcela vencida).
