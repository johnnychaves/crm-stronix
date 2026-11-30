---
status: revisão
data: 2026-11-28
---

# Contratos e a nova organização das Configurações

Pedido do Johnny em 28/11/2026. A configuração do que a academia vende sai de Catálogos e de Agendamento e ganha um lugar próprio, **Administrativo → Contratos**, onde ficam os planos e os freepass. Junto, o trilho das Configurações é reorganizado. É o primeiro passo do Stronilead como sistema completo da STRONIX: o Stronix Suite será descontinuado, e o administrativo e o financeiro nascem aqui.

Mockups aprovados em `docs/superpowers/specs/mockups/`:
- `2026-11-28-configuracoes-administrativo.html`, proposta **A · Trilho aberto**, sem a Visão geral;
- `2026-11-28-contratos.html`, proposta **A · Tabela e gaveta**.

## Para quem vale

Tudo fica atrás do Stronix 2.0 (módulo `faltosos`, `hasModule(appUser?.tenantModules, MODULES.FALTOSOS)`). Nas academias sem o módulo, as Configurações continuam exatamente como hoje: o trilho de sempre, o Planos em Catálogos e as seções de sempre. As funções vão sendo liberadas para as outras academias depois de aprovadas na STRONIX, com aviso por e-mail e tutorial. A liberação é um passo à parte, fora desta spec.

## Fora do escopo

- **Financeiro do cliente** (próximo projeto). A venda vai gerar **títulos**, as contas a receber da negociação (por exemplo, entrada de R$ 249 no Pix e mais 10 títulos de R$ 273,90). O título nasce em aberto, e a forma de recebimento (Pix, dinheiro, crédito, débito etc.) é escolhida na hora da baixa. A aba Financeiro da ficha mostra o que está em aberto, o que foi pago e o que está atrasado. A taxa de matrícula entra ali, como título.
- **Contrato com recorrência** (cobrança todo mês). Aparece no editor como "Em breve", desligado.
- Juntar freepass e planos numa coleção só.
- Mudar o trilho das academias sem o Stronix 2.0.

## 1. O trilho das Configurações

Com o módulo, o trilho é o da proposta A: sempre aberto, sem grupo recolhível, com a busca no alto. A busca filtra os itens pelo nome, sem acento e sem caixa, e esconde o grupo que fica vazio. Cada item mostra só o que pede ação (o número âmbar de hoje) ou o selo Novo.

| Grupo | Itens |
|---|---|
| Academia | Perfil da academia |
| Equipe | Equipe & acessos, Plano de carreira |
| Administrativo | Contratos, Modalidades e unidades |
| CRM | Funis & etapas, Etiquetas, Origens, Motivos de perda, Dores |
| Dia a dia | Metas & ritmo, Rotinas |
| Conexões | Stronizap |
| Manutenção da base | Migrar leads, Indicações sem dono, Importar clientes |

- **Saem do trilho:**
  - a **Visão geral**: as pendências continuam no número âmbar de cada item;
  - o **Plano & faturas**: continua aberto pelo menu da conta, em `/plano-e-faturas`;
  - **Catálogos**: vira os itens do grupo CRM;
  - **Agendamento**: com o módulo, ele fica vazio.
- **Contratos** leva o selo Novo até 28/12/2026.
- **Endereços novos** em `SETTINGS_SECTIONS`: `contratos`, `modalidades`, `etiquetas`, `origens`, `perdas` e `dores`. Quem chega a `/configuracoes` sem seção cai em Equipe & acessos, como hoje.
- **Endereços antigos, com o módulo**, abrem a seção nova, sem reescrever o endereço. É a regra do `settingsSection`, e o endereço se acerta no primeiro clique do trilho:
  - `/configuracoes/catalogos` abre Etiquetas;
  - `/configuracoes/agenda` abre Modalidades e unidades;
  - `/configuracoes/visao-geral` abre Equipe & acessos;
  - `/configuracoes/plano-e-faturas` continua abrindo o Plano & faturas, só que fora do trilho.

  Sem o módulo, os endereços novos caem na seção padrão.
- **Tabela do trilho.** `settingsRail.js` ganha uma segunda tabela, a do Stronix 2.0, e uma função que escolhe a tabela pelo módulo. O `settingsRail.test.js` cobra as duas contra `SETTINGS_SECTIONS`.
- **Telas que já existem**, reaproveitadas como estão:
  - os itens de catálogo abrem a `CatalogsSection` direto no catálogo pedido, sem as abas e sem o Planos;
  - Modalidades e unidades abre a parte de modalidades e de unidades da `SchedulingSection`.

## 2. A tela Contratos

- **Arquivo:** `src/views/settings/contratos/`. O cabeçalho segue o padrão das seções, com o título "Contratos", a frase "O que a academia vende: os contratos e os freepass. Mudar um valor aqui não muda os contratos já vendidos." e o botão **Novo contrato**.
- **Filtros:** pílulas Todos, Contratos e Freepass (com a contagem) e a pílula Modalidade, no padrão das pílulas da barra.
- **Tabela de contratos,** uma linha por plano, os inativos por último e apagados, com "Fora da venda":
  - Contrato: nome e modalidades em chips;
  - Tipo;
  - Duração;
  - Valor: total, com o valor por mês embaixo;
  - Trancamento: "Até 90 dias, 2 vezes", "Sem limite" ou "Não tranca";
  - Parcelamento: "Em até 12x no cartão" ou "À vista".
- **Bloco Freepass,** no fim da tabela: nome (com "Padrão" quando é o padrão da modalidade), modalidade, "7 dias de acesso" ou "2 aulas".
- **Gaveta de edição.** Clicar numa linha abre o editor numa gaveta pela direita (o `Sheet` do shadcn, como o Novo lead), sem sair da lista.
  - **Tipo**, o primeiro campo, em três cartões: Sem recorrência; Com recorrência, desligado, com "Em breve"; Freepass. O tipo só se escolhe na criação, e depois aparece travado com "O tipo não muda depois de criado".
  - **Contrato sem recorrência:**
    - nome;
    - modalidades, de escolha múltipla;
    - duração em meses e valor total, com "Dá R$ X por mês";
    - **Trancamento**: chave Permite e, ligada, "Até N dias no total, em até N vezes". Os dois números são opcionais, e o vazio é sem limite;
    - **Parcelamento no cartão**: chave Permite e, ligada, "Em até Nx", de 2 a 24;
    - **Disponível para venda**, que é o `active` de hoje.
  - **Freepass:**
    - nome;
    - modalidade, uma só;
    - vale por Dias de acesso ou Aulas;
    - quantidade, de 1 a 99;
    - padrão da modalidade;
    - disponível para lançar.

    As regras e a gravação são as do `FreepassTypesPanel` de hoje (`freepassTypes` em `stronix_config/general`), e a validação é a mesma. Com o módulo, o painel sai de Agendamento.
  - **Excluir:** o contrato com contratos vendidos não se exclui, só sai da venda, como hoje em Catálogos.
- **Leitura:** a tela lê os planos e os freepass que o App já assina (`planos` e `freepassTypes`, pelo `useGeneralConfig`), sem leitura nova.

## 3. Os dados

Os planos continuam em `stronix_planos`. Os três campos novos são opcionais:

```js
{
  // os de hoje: name, value, durationMonths, modalityIds, active, order
  tipo: 'sem_recorrencia',                          // ausente = 'sem_recorrencia'
  trancamento: { permite: true, maxDias: 90, maxVezes: 2 }, // ausente = permite, sem limite
  parcelasCartao: 12,                               // ausente ou 1 = à vista
}
```

- `trancamento.permite: false` quer dizer que o contrato não tranca. `maxDias` e `maxVezes` em `null` querem dizer sem limite.
- O freepass não muda de lugar: continua em `stronix_config/general.freepassTypes`, com os campos de hoje.
- As regras do Firestore não mudam. Os planos já são gravados pelo gestor.
- A leitura dos campos novos mora num arquivo puro, `src/lib/contratosRegras.js` (`tipoDoPlano`, `regraDeTrancamento`, `parcelasNoCartao`), com testes. O arquivo não importa pacote.

## 4. A venda

- O `ContractModal` copia a regra de trancamento do plano para o contrato vendido, no campo `trancamentoRegra` (`{ permite, maxDias, maxVezes }`), igual ao jeito que ele já copia o valor e a duração. A renovação também copia, do plano escolhido nela.
- Embaixo do plano escolhido aparece "Pode parcelar em até 12x no cartão", ou "Só à vista". Nada é gravado sobre o pagamento.
- O contrato sem `trancamentoRegra` (os vendidos antes desta mudança, os importados e os das academias sem o módulo) tranca sem limite, como hoje.

## 5. Trancar e Reativar na ficha

A conta mora em `src/lib/contratosRegras.js` (`trancamentoDisponivel(contrato, agora)`). Os dias usados são o `pausedDaysTotal` mais os dias da pausa aberta até agora, e as vezes usadas são o tamanho do `pauseHistory`, mais um quando o contrato está trancado.

- **Trancar** (`ContractOutcomeModal`). Com a regra:
  - a prévia diz o que resta: "Restam 60 dias e 1 vez de trancamento";
  - quando não sobra dia ou vez, o consultor vê o motivo ("Este contrato já usou os 90 dias de trancamento") e o botão fica desligado;
  - o gestor (`isGestor`) vê o mesmo aviso e o campo "Motivo para passar do limite", que é obrigatório. O motivo vai para o texto da linha do tempo;
  - com `permite: false`, o Trancar não aparece no card. Se for aberto mesmo assim, recusa para todos, gestor incluído, com "Este contrato não permite trancamento".
- **Enquanto trancado,** o card do contrato mostra "Restam N dias de trancamento". Depois do limite, mostra "Passou do limite de trancamento há N dias", em âmbar.
- **Reativar** nunca é bloqueado, porque a data é a do retorno de verdade. Se a pausa passou do limite, o texto da linha do tempo termina com "Passou N dias do limite de trancamento.", e o `contractEventOf` lê o texto sem mudar o tipo do evento.
- **Professor:** nada muda, porque ele não tranca contrato.

## 6. Testes

- `contratosRegras.test.js`:
  - a leitura dos campos ausentes;
  - os dias e as vezes usados, com a pausa aberta;
  - o que resta;
  - passar do limite;
  - `permite: false`;
  - o contrato sem regra.
- O `settingsRail.test.js` cobra as duas tabelas e os endereços antigos, e testa a busca do trilho.
- Teste de comportamento da gaveta (jsdom):
  - o tipo travado na edição;
  - a troca de campos entre contrato e freepass;
  - a gravação dos campos novos.
- Testes do `ContractOutcomeModal`:
  - o consultor barrado no limite;
  - o gestor passando com motivo;
  - o Reativar que passou do limite.
- No `ContractModal`, o teste confere a cópia de `trancamentoRegra` e o aviso do parcelamento.

## Divisão em PRs

1. **Trilho e endereços:** grupos Administrativo e CRM, catálogos separados, Modalidades e unidades, sem a Visão geral e sem o Plano & faturas, a busca e os redirecionamentos. A seção Contratos nasce mostrando os planos e os freepass como hoje.
2. **Tela Contratos:** a tabela, a gaveta com o tipo, as regras de trancamento e o parcelamento no cartão, e o freepass dentro da gaveta.
3. **Venda e Trancar:** a cópia da regra na venda, o aviso de parcelamento, o limite no Trancar com o gestor passando com motivo, o aviso no card e o registro no Reativar.
