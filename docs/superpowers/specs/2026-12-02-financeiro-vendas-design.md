---
status: revisão
---

# Aba Vendas na tela Financeiro

Pedido do Johnny em 02/12/2026: a tela Financeiro tem o Caixa do dia, que é o que entra em recebimento, mas não diz o que foi vendido. A aba Vendas mostra o que foi vendido no período.

Mockup aprovado: desenho A de `mockups/2026-12-02-financeiro-vendas.html` (lista por dia).

Decisões do Johnny (02/12/2026):
- entram contratos e avulsas;
- o período vem de atalhos, como no A receber;
- a venda cancelada depois continua no total, igual ao Gerencial.

## 1. O que entra

**Contratos.** São as matrículas novas, renovações, upgrades e retornos vendidos no período, pela data da venda. A conta é a mesma do "vendido" do Gerencial, `salesOf` e `soldContracts` em `src/lib/gerencial/sales.js`, para as duas telas baterem num mesmo período:
- o instante é o `saleMoment` (o `createdAt`, com o `startsAt` de reserva);
- o tipo é o `saleTypeOf`;
- o contrato importado fica de fora (`imported`, com a mesma normalização dos contratos que o Gerencial usa).

**Contrato cancelado depois.** Continua na venda do dia em que foi vendido e conta no total, como no Gerencial. A linha leva a marca "Cancelada depois", e embaixo do número principal aparece "R$ X cancelados depois" quando houver algum.

**Avulsas.** São as cobranças lançadas à mão pelo "Nova cobrança", com ou sem contrato (reavaliação, camiseta, diferença), pela data do lançamento (`criadoEm`). O título conta como avulsa quando:
- tem `origem == 'cobranca'`;
- não tem `restanteDe` (o restante de um recebimento parcial copia a origem);
- não tem `renegociadoDe` (a parcela nova de uma renegociação também copia a origem);
- não está cancelado (avulsa cancelada quase sempre foi lançada por engano).

A avulsa é a única venda com o tipo "Avulsa". O valor é o `valorCentavos` do título.

## 2. A tela

A aba é a quarta da tela Financeiro, depois do Caixa do dia: `/<academia>/financeiro/vendas`. O id entra em `FINANCEIRO_SUBS` (`src/lib/routes.js`). Trocar de aba leva a query, como nas outras.

De cima para baixo, como no desenho A:

1. **Três números**:
   - **Vendido no período:** contratos mais avulsas, com a quantidade de vendas e, quando houver, "R$ X cancelados depois".
   - **Contratos:** o valor e a quantidade de vendas de plano.
   - **Avulsas:** o valor e a quantidade de cobranças lançadas.
2. **"De onde veio":** uma barra empilhada por tipo (Matrícula nova, Renovação, Upgrade, Retorno e Avulsa), com a legenda dizendo o valor e a quantidade de cada tipo. Cada tipo tem cor própria, e a legenda escreve o nome, então a cor nunca informa sozinha.
3. **Lista agrupada por dia** (o dia de Brasília da venda), do mais novo para o mais antigo, com o total de cada dia ao lado do nome do dia ("Terça, 02/12"). Cada linha tem:
   - **Cliente:** iniciais, nome e, embaixo, o plano (no contrato) ou a descrição (na avulsa). O nome é um `LeadLink`, então Ctrl+clique abre a ficha em outra aba.
   - **Tipo:** pílula com o tipo da venda.
   - **Vendeu:** o consultor do contrato (`consultantName`) ou quem lançou a avulsa (`criadoPorNome`).
   - **Pagamento:** ver abaixo.
   - **Valor:** o valor do contrato ou da avulsa. A cancelada depois sai riscada e em cinza, e continua somando.

**O pagamento** sai das parcelas que a venda gerou, lidas na mesma consulta das avulsas (seção 4), sem as canceladas:
- uma parcela já paga dá "Paga";
- uma parcela em aberto dá "À vista";
- duas ou mais dão "N parcelas";
- a venda sem parcela no período (feita antes do Financeiro, ou de academia que vendeu sem o módulo) dá um traço.

A avulsa mostra "Paga" ou "Em aberto".

Período sem venda: "Nada vendido neste período." no lugar da barra e da lista. Os três números ficam em R$ 0,00.

## 3. Período e filtros

**Atalhos de período:**
- Hoje;
- Esta semana, de segunda até hoje, e é o padrão;
- Este mês, do dia 1 até hoje;
- Mês passado;
- Personalizado, com `de` e `ate`, até 92 dias e nunca depois de hoje.

Na aba Vendas o período olha para trás, e no A receber olha para frente. A janela de cada aba sai de uma função própria: `janelaVendas`, nova em `src/lib/financeiro/vendas.js`, ao lado da `janelaAReceber`.

**O período no endereço.** Ele usa os mesmos parâmetros do A receber (`periodo`, `de` e `ate`), para o atalho escolhido andar junto ao trocar de aba. A lista de atalhos aceitos ganha `mes-passado`. O A receber trata `mes-passado` como o padrão dele, porque um período que já passou não tem nada a vencer.

**Consultor.** O filtro de Consultor do topo vale também aqui:
- no contrato, conta o `consultantId` (quem vendeu, a mesma regra do Gerencial e da comissão);
- na avulsa, conta o `criadoPorId`, como a regra das outras abas para a avulsa.

**"Só os dele".** Com o perfil "Só os dele" no Financeiro (`donoFiltro(appUser, 'financeiro')`), a aba mostra:
- só os contratos com o `consultantAuthUid` da pessoa;
- só as parcelas da pessoa, pela consulta com `donoAuthUid`.

## 4. Dados e custo

**Contratos.** Vêm da lista que o App já assina (`useGeneralConfig().contratos`), sem leitura nova.

**Parcelas.** Uma leitura ao vivo de `stronix_titulos` com `criadoEm` dentro da janela, presa ao portão de ociosidade (`listenersActive`). Ela traz:
- as avulsas do período;
- as parcelas das vendas do período, que nascem no mesmo lote do contrato e servem para o pagamento.

O filtro de origem, de restante e de renegociação é feito no navegador.

**Índices:**
- sem "Só os dele", a consulta é por um campo só (`criadoEm`) e não precisa de índice novo;
- com "Só os dele", ela pede o índice composto (`donoAuthUid`, `criadoEm`), que entra no `firestore.indexes.json` e é criado no Firestore antes do merge.

**Regras do Firestore.** Não mudam: a leitura de `stronix_titulos` já tem a regra de "Só os dele" pelo `donoAuthUid`.

**Falha de leitura.** A falha das parcelas aparece como aviso acima da lista ("Não deu para ler as avulsas e os pagamentos. Recarregue a página."). Os contratos continuam aparecendo, com o pagamento em traço.

## 5. Código

- `src/lib/financeiro/vendas.js`, puro:
  - `janelaVendas`;
  - `avulsasDoPeriodo`, que aplica o filtro da seção 1;
  - `pagamentoDaVenda`, que conta as parcelas de um contrato;
  - `vendasDoPeriodo`, que junta contratos e avulsas, aplica o recorte de consultor e de "Só os dele" e devolve os números, os tipos e os dias.
  
  A conta dos contratos chama o `soldContracts` e o `saleTypeOf` do Gerencial.
- `src/hooks/useTitulosFinanceiro.js` ganha o `useTitulosCriadosEntre({ db, inicio, fim, dono, active })`, no molde dos hooks que já existem.
- `src/views/financeiro/VendasAba.jsx`: a aba, montada pela `FinanceiroView`.
- `src/lib/routes.js` e `src/lib/screenParams.js`: o sub `vendas` e o atalho `mes-passado`.

## 6. Testes

- `vendas.test.js`:
  - a janela de cada atalho;
  - o filtro das avulsas;
  - o pagamento de cada caso;
  - o recorte por consultor;
  - a cancelada no total;
  - a comparação com o `salesOf` do Gerencial num mesmo período.
- `financeiroVendas.behavior.test.js` (jsdom): a aba montada com a lista por dia, a cancelada riscada, o vazio e o aviso de falha.
- As listas de `routes.test.js` e `screenParams.test.js`.

## 7. Fica de fora

- Exportar a planilha (pode entrar depois, pela `csvExport.js`).
- Meta e comissão, que já moram em Metas e Comissões.
- Vendas por plano ou por origem, que continuam no Gerencial.
