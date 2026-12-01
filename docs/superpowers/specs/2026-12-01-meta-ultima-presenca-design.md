---
status: revisão
---

# Última presença na Meta diária

Pedido do Johnny em 01/12/2026, logo depois de a catraca passar a mandar as presenças em tempo real: a Meta diária mostra quando a pessoa veio pela última vez e quantas vezes veio nos últimos 30 dias. Mockup aprovado: `docs/superpowers/specs/mockups/2026-12-01-meta-ultima-presenca.html`, com a variação **B no bloco Agora** (faixa com os 30 dias) e **B na fila** (selo à direita).

## Decisões do Johnny

- Aparece no bloco Agora e na fila "Depois".
- Vale para qualquer pessoa com presença: cliente ou lead no freepass que passou na catraca.
- Mostra a última presença e a frequência dos últimos 30 dias.
- O dado vem de um resumo gravado na ficha da pessoa pela catraca (caminho A). A Meta não lê `stronix_presencas`.

## 1. O dado

O lead ganha o campo `presenca`:

```js
presenca: {
  ultimoDia: '2026-11-30',   // AAAA-MM-DD, calendário de Brasília
  ultimaHora: '18:40',       // a hora de chegada nesse dia (a menor)
  dias: ['2026-11-02', …],   // os dias com presença, do mais antigo ao mais novo
}
```

- `dias` guarda só os dias dentro de 35 dias contados para trás do `ultimoDia` (o próprio dia e os 34 anteriores), para a conta dos 30 dias ter folga sem o campo crescer.
- A regra da mescla é pura e mora em `api/_catracaPresenca.js` (`mesclarResumo(atual, passagens)`): junta os dias, fica com o maior como `ultimoDia`, a menor hora desse dia como `ultimaHora`, corta os dias antigos e diz se mudou. Passagem de um dia mais velho que o `ultimoDia` entra na lista (se estiver na janela) sem trocar o último dia. Reenviar as mesmas passagens não muda nada.
- Campo ausente, fora do formato ou com dia inválido é tratado como "sem presença".

### Quem grava

- A transação das passagens (`gravarPassagensDoAluno`, em `api/_catraca.js`), que já lê o lead. Quando o resumo muda, ela grava `presenca` no lead com `tx.update`, junto com o dia em `stronix_presencas`. Só muda no primeiro registro do dia ou quando chega uma hora mais cedo, então é no máximo uma gravação por aluno por dia.
- A importação semanal da Next Fit **não** grava o resumo, porque a regra dela é não gravar no lead. A presença que vem só da agenda (sem passar na catraca) fica fora do resumo. Limite aceito: com a catraca, quase toda presença passa por ela.

### Quem já tem presença

`scripts/backfill-presenca-resumo.js <academia>` lê os documentos de `stronix_presencas` com `mes` dos últimos 5 meses, junta os dias por lead (todas as origens, porque é o histórico que existe) e grava o resumo com a mesma `mesclarResumo`. Por padrão só lista o que mudaria; grava com `--apply`, com o OK do Johnny, em lotes com a precondição da leitura (`lastUpdateTime`). Lead que não existe é pulado.

## 2. A conta da tela

Módulo puro `src/lib/presencaResumo.js` (só importa `api/_horarioDeBrasilia.js`), com `resumoDaPresenca(lead, hojeDia)`, que devolve `null` sem presença ou:

- `diasSemVir`: dias do calendário entre o `ultimoDia` e hoje (0 hoje);
- `longo`: "Hoje às 09:58", "Ontem às 18:40", "Há 12 dias, em 15/11 às 07:10" (com o ano quando é outro);
- `curto` (fila): "veio hoje", "veio ontem", "veio há 3 dias" até 7 dias, e "não vem há 12 dias" de 8 em diante;
- `vezes30`: dias com presença de hoje até 29 dias atrás;
- `marcas`: 30 posições, da mais antiga a hoje, verdadeiras nos dias com presença;
- `tom`: `ok` até 7 dias, `warn` de 8 a 14, `late` de 15 em diante.

Hoje é o dia de Brasília (`hojeEmBrasilia`). A presença com dia no futuro (relógio errado na catraca) conta como hoje.

## 3. A tela

- **Bloco Agora da Meta do consultor** (`AgoraCard`): a faixa `PresencaFaixa` entra embaixo da frase e da anotação, antes da prova do Stronizap e das ações, em toda tarefa cuja pessoa tem resumo. O texto: "Última presença **Ontem às 18:40** · **11 vezes** nos últimos 30 dias" (", no freepass" quando o lead está em freepass que corre e não é cliente), com o último dia na cor do tom. Os 30 tracinhos ficam à direita, verdes nos dias com presença e hoje com contorno azul, escondidos do leitor de tela (`aria-hidden`), que lê o texto. Em tela estreita os tracinhos descem para baixo do texto.
- **Fila "Depois"** (`FilaDepois`): a linha ganha uma coluna com o selo "● veio ontem", na cor do tom, sempre com texto. Pessoa sem resumo deixa a coluna vazia. Abaixo de `sm` o selo some, como a hora.
- **Bloco Agora da Meta do professor** (`AgoraFalta`): a mesma faixa, lendo o resumo do lead do faltoso.
- **"Ver a Meta de" do gestor**: mostra igual, só para olhar.
- Os tons usam as cores que a Meta já tem (verde da prova, âmbar e rosa do motivo), com contraste de texto de 4,5:1 nos dois temas.

## 4. Testes

- `presencaResumo.test.js`: textos, tons, os 30 dias, a virada de mês e de ano, dia no futuro, campo quebrado, com o processo em UTC.
- `mesclarResumo` em `api/__tests__`: dia novo, hora mais cedo no mesmo dia, dia velho dentro e fora da janela, reenvio sem mudança, corte dos 35 dias.
- Rota da catraca (`catracaRoute.test.js`): a transação grava o `presenca` do lead junto com o dia, e não grava quando nada mudou.
- Tela em jsdom: a faixa no Agora (texto e freepass) e o selo na fila, e nada para quem não tem resumo.
- O script em modo de simulação.

## Fora desta entrega

- Faltosos calculados pela catraca, sem a importação.
- Risco de abandono (vai ler o mesmo resumo).
- Presenças na ficha do cliente.
- A presença da agenda no resumo.

As regras do Firestore não mudam: só o servidor grava o campo.
