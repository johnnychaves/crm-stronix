# Adicional de modalidade, PR 3: a gaveta de lançamento

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, lançar um contrato (matrícula ou renovação) abre uma **gaveta pela direita, em passos**, no lugar do `ContractModal` de hoje: Plano (com busca e os mais vendidos, começando sem plano), Início, Valor e desconto (com a oferta do adicional e a chave "Dar desconto"), Parcelas (organiza o valor em títulos, com datas editáveis) e duas saídas, **Lançar e receber depois** e **Receber agora**. Sem o módulo, o `ContractModal` de hoje continua exatamente como está.

**Depende de:** PR 2 (o adicional: `adicionais.js`, `buildMatriculaWrites` com `adicionais`) e, para o "Receber agora", do PR 1 (`ReceberTitulosModal`, `maskReais` e `lerReais`).

**Arquitetura:**
- **Estado e regras puras:** `src/lib/lancarContrato.js` (novo, sem pacote): a máquina dos passos (qual está aberto, o que falta), a conta do total, a das parcelas com entrada e datas editáveis e a leitura dos mais vendidos. A gaveta só desenha.
- **Gaveta:** `src/modals/LancarContratoGaveta.jsx` (novo), sobre o `Sheet` do shadcn, `z-[130]`, fundo opaco, como o Novo lead. Um componente por passo em `src/components/lancar/`.
- **Gravação:** a mesma de hoje (`buildMatriculaWrites` e `commitMatricula`, com `titulos`). Nada de gravação nova, e nenhuma regra do Firestore muda.
- **Ligação:** os três chamadores do `ContractModal` (ficha, Pipeline e Meta Diária) escolhem entre os dois componentes por `hasModule`, com o mesmo contrato de props, para o `onDone` e o `stale` não mudarem.

**Spec:** `docs/superpowers/specs/2026-11-30-adicional-de-modalidade-design.md`, seções "A venda e a renovação" e "Desenho da tela" (busca de plano, começa sem plano, desconto com chave, motivo só quando obrigatório, passo de parcelas, datas editáveis, duas saídas, máscara de reais, movimento). **Mockup:** `docs/superpowers/specs/mockups/2026-11-30-adicional-lancar-contrato.html`, estados `#P3-e1` a `#P3-e6`.

**Ordem das tarefas:** 1 (conta) → 2 (casca e passos Plano e Início) → 3 (Valor e desconto) → 4 (Parcelas) → 5 (saídas e gravação) → 6 (renovação, responsável e ligação nos três lugares) → 7 (movimento e fechamento).

---

## Decisões deste plano

1. **A gaveta é o `ContractModal` do Stronix 2.0, e o modal de hoje fica.** Não há dois fluxos para o mesmo módulo: com `faltosos` ligado, os três chamadores abrem a gaveta. O `ContractModal` e o `ContractEditModal` seguem para quem não tem o módulo e para o Corrigir, que não muda de tela neste PR.
2. **Mesmo contrato de props do `ContractModal`:** `lead`, `mode` ('matricula' ou 'renovacao'), `previousContract`, `plans`, `usersList`, `appUser`, `db`, `onClose` e `onDone({ stale })`. O `contractModalChamadores.sweep.test.js` passa a olhar os dois componentes.
3. **Começa sem plano.** O passo Plano abre só com o campo "Buscar plano", sem nenhum plano à vista e sem nenhum marcado. Os passos seguintes esperam, o total começa em R$ 0,00 e o "Continuar" fica desligado com "Escolha um plano para continuar". A renovação também começa sem plano (a pessoa escolhe o plano da renovação), mas o contrato anterior aparece como contexto no cabeçalho.
4. **Busca.** Clicar, digitar ou usar a seta para baixo no campo abre a lista com os **mais vendidos** (o foco inicial da gaveta não abre a lista) (`topSellingPlans`, os mesmos 3 do modal de hoje, sem janela de tempo). Digitar filtra o catálogo ativo inteiro (`searchPlans`). Escolher um plano fecha a lista e mostra o cartão do plano embaixo, com a oferta do adicional. Esc ou clique fora fecha a lista sem escolher.
5. **Passo feito vira uma linha com "Editar".** Editar um passo anterior **não apaga** os seguintes (diferente do Agendar): o total e as parcelas se recalculam. Trocar de plano desliga os adicionais que o novo não aceita e volta as parcelas ao padrão.
6. **Desconto com chave.** "Dar desconto" começa desligada ("O cliente paga a tabela"). Desligada, nada além do cartão escuro com o valor do contrato e o valor por mês. Ligada, abre a caixa mínima com três jeitos (%, R$, Valor final), um campo grande e o resultado ao vivo. Desligar a chave apaga o valor digitado e o motivo. Valor final acima da tabela do plano não dá desconto, e o campo avisa.
7. **O motivo só existe quando é obrigatório:** desconto no plano **ou** preço de adicional fora da tabela. A frase diz qual dos dois pede. O "Continuar" fica desligado enquanto o motivo faltar. Os motivos são os `DISCOUNT_REASONS` de hoje.
8. **O passo Parcelas só organiza.** Três jeitos: **À vista** (um título), **Entrada + parcelado** (valor da entrada mais 1 a 12 parcelas do restante) e **Parcelado** (2 a 12 parcelas iguais). Não escolhe forma de pagamento e não recebe nada. A soma dos títulos é sempre o total do contrato (adicional incluído), a primeira parcela leva o resto dos centavos (`gerarParcelas`), e a entrada precisa ser menor que o total. O limite de parcelas é o `parcelasNoCartao` do plano, quando há, e 12 sem ele.
9. **Datas editáveis.** Cada título tem a própria data, que o consultor muda direto. O padrão: a primeira no início do contrato e as outras todo mês no mesmo dia (`somarMeses`, último dia do mês curto). As datas precisam seguir a ordem das parcelas: o passo avisa e desliga as duas saídas enquanto não seguirem. A data mudada à mão fica destacada, e "Voltar às datas padrão" desfaz. Mudar o jeito, o número de parcelas, a entrada, o plano, o desconto ou o início volta as datas ao padrão (os títulos mudam de lugar).
10. **Duas saídas.** **Lançar e receber depois** grava o contrato e os títulos em aberto e fecha (`onDone`). **Receber agora** grava e abre o `ReceberTitulosModal` do PR 1 com o primeiro título (a entrada, a primeira parcela ou o valor total) marcado e os outros em aberto listados; o `onDone` só roda quando o recebimento fecha ou termina, como o `ContractModal` já faz. O rodapé mostra só o total e o que falta.
11. **Sem valor a receber** (desconto de 100%), não há título: o passo Parcelas diz "Nada a receber" e só a primeira saída existe.
12. **Máscara de reais** em todo campo de valor (desconto em R$, valor final, preço do adicional por mês, entrada): só dígitos entram, o texto vira reais enquanto se digita, o cursor fica no fim (`maskReais`/`lerReais` do PR 1). A porcentagem aceita até 100, com uma casa.
13. **Responsável pela venda.** O gestor ganha um passo próprio ("Responsável pela venda"), depois do Valor e antes das Parcelas, com a mesma regra de hoje (`vendaResponsavel.js`): o aviso para quem vende no lead de um colega, e a troca só do gestor, com motivo. O consultor vê só o aviso, dentro do passo Valor, e o passo do gestor não existe para ele.
14. **Movimento.** Nada aparece ou some de repente: a gaveta entra pela direita, a lista de planos desce, o cartão do plano e a pílula do adicional entram com movimento curto, o passo que abre se expande, o passo feito ganha o visto com um pulo, e o total conta até o valor novo. O movimento só toca no que acabou de aparecer (digitar o preço não pisca a pílula). As animações novas entram no bloco de movimento reduzido do `index.css` e na lista do `movimentoReduzido.test.js`.
15. **Fechar com coisa preenchida pede confirmação**, como o Novo lead ("Descartar este lançamento?"). Fechar com nada escolhido, ou depois de gravar, fecha direto. Durante o "Gravando…" o fechar é ignorado, e o X continua ligado só quando a gravação está pendente por falta de rede, como no `ContractModal` (ver o parágrafo do X no CLAUDE.md).

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/lancarContrato.js` (novo) | `passosDe`, `proximoPasso`, `faltaParaContinuar`, `totalDoContrato`, `valorPorMes`, `parcelasDoLancamento`, `datasPadrao`, `datasEmOrdem`, `maisVendidos` |
| `src/modals/LancarContratoGaveta.jsx` (novo) | a gaveta e o estado dela |
| `src/components/lancar/PassoPlano.jsx`, `PassoInicio.jsx`, `PassoValor.jsx`, `PassoResponsavel.jsx`, `PassoParcelas.jsx` (novos) | um componente por passo |
| `src/components/lancar/PassoLinha.jsx`, `ResumoRodape.jsx` (novos) | a linha do passo feito (com Editar) e o rodapé com o total |
| `src/components/ui/switch.jsx` (já existe) | a chave "Dar desconto" usa o `Switch` do shadcn, sem componente novo |
| `src/views/LeadProfileView.jsx`, `src/views/Kanban*.jsx`, `src/views/DailyGoalView.jsx` | escolhem entre gaveta e modal por `hasModule` |
| `src/index.css` | `lancar-desce`, `lancar-entra`, `lancar-pula`, `lancar-expande` (nomes finais a definir) |
| `src/lib/__tests__/movimentoReduzido.test.js`, `contractModalChamadores.sweep.test.js` | passam a cobrir a gaveta |
| testes | `lancarContrato.test.js`, `lancarContratoGaveta.behavior.test.js`, `lancarParcelas.behavior.test.js`, `lancarReceberAgora.behavior.test.js` |
| `CLAUDE.md` | uma seção "Lançar contrato (Stronix 2.0)" e a linha em "Últimas atualizações" |

O código completo fica no commit do PR. Abaixo vão o contrato de cada parte e os casos de teste.

---

### Tarefa 1: a conta pura (`lancarContrato.js`)

- [ ] **Passo 1: testes que falham** (`src/lib/__tests__/lancarContrato.test.js`):
  - **`maisVendidos(planos, contratos)`:** os 3 do `topSellingPlans`, contando contratos já gravados, sem janela; plano inativo fica fora; sem venda nenhuma, o mesmo que o `topSellingPlans` de hoje devolve (conferir e copiar o comportamento).
  - **`totalDoContrato({ plano, descontoPlano, adicionais })`:** o valor do plano com desconto mais a soma dos adicionais; sem plano devolve 0; `valorPorMes` divide pela duração do plano (`value ÷ durationMonths`), arredondado a centavos.
  - **`faltaParaContinuar({ passo, estado })`** devolve a frase do que falta, ou `null`: sem plano "Escolha um plano para continuar"; início inválido (a frase do `startProblem` de hoje); desconto ligado sem valor "Informe o desconto"; motivo obrigatório sem motivo, com a frase dizendo qual dos dois o pede ("Escolha o motivo do desconto" ou "Escolha o motivo do preço do adicional"); parcelas com soma diferente do total ou datas fora de ordem; entrada maior ou igual ao total.
  - **`parcelasDoLancamento({ jeito, totalCentavos, vezes, entradaCentavos, inicio, datasEditadas })`** devolve `{ parcelas: [{ rotulo, valorCentavos, vencimento, editada }], problema }`: à vista dá uma; "Parcelado" divide com o resto na primeira; "Entrada + parcelado" põe a entrada primeiro e divide o restante; a soma bate sempre; data editada fica; mudar `vezes`, `jeito`, `entradaCentavos` ou `inicio` descarta as datas editadas; data de uma parcela anterior à da parcela de antes dá `problema` "As datas precisam seguir a ordem das parcelas.".
  - **`datasPadrao(inicio, n)`:** primeira no início, as outras todo mês no mesmo dia, 31/01 dá 28/02 e volta a 31/03.
  - **`passosDe({ mode, gestor })`:** matrícula do consultor: Plano, Início, Valor, Parcelas; do gestor: Plano, Início, Valor, Responsável, Parcelas; renovação tem o mesmo, com o contrato anterior no cabeçalho.
- [ ] **Passo 2:** implementar, reaproveitando `gerarParcelas`, `comEntrada`, `somarMeses`, `problemaDasParcelas` e `titulosDaVenda` de `src/lib/financeiro/titulos.js`, `computeDiscount` e `DISCOUNT_REASONS` de `renewal.js` e `confirmBlockOf` de `contractModalView.js` (a frase de início e a de motivo são as dele; o `lancarContrato.js` as chama em vez de copiar).
- [ ] **Passo 3:** adicionar `lancarContrato.js` à varredura de importações (sem pacote; a `api/` pode vir a ler).
- [ ] **Passo 4:** rodar, commit `feat: conta da gaveta de lançamento de contrato`.

### Tarefa 2: a casca, o passo Plano e o passo Início

- [ ] **Passo 1: testes que falham** (`lancarContratoGaveta.behavior.test.js`, jsdom):
  - a gaveta abre com a busca e **sem nenhum plano à vista**; "Continuar" desligado com a frase "Escolha um plano para continuar"; o total mostra R$ 0,00;
  - clicar na busca (ou usar a seta para baixo) abre a lista com os mais vendidos, e o foco inicial da gaveta não a abre; digitar filtra o catálogo ativo; Esc e clique fora fecham a lista sem escolher; escolher fecha a lista e mostra o cartão do plano;
  - o passo feito vira uma linha com "Editar" que reabre o passo sem apagar os seguintes;
  - o passo Início tem as opções de hoje (matrícula: hoje ou outra data; renovação: emendar, hoje ou outra data), a faixa de status do `startStatusOf` com a mesma altura reservada, e recusa a data que o `renewalStartProblem` recusa;
  - o foco abre na busca, e o foco nunca cai no body ao trocar de passo (vai ao cabeçalho do passo, como o `StageHead`);
  - fechar com plano escolhido pede "Descartar este lançamento?"; sem nada, fecha direto.
- [ ] **Passo 2:** implementar a casca (`Sheet`, `z-[130]`, `overlayClassName`, fundo opaco, `border-border`, `anel-foco`) e os dois passos. A busca é um combobox: `role="combobox"`, `aria-expanded`, `aria-controls` e `aria-activedescendant`, com as setas e o Enter.
- [ ] **Passo 3:** rodar, commit `feat: gaveta de lançamento, passos Plano e Início`.

### Tarefa 3: o passo Valor e desconto (com o adicional)

- [ ] **Passo 1: testes que falham:**
  - com plano escolhido, o passo mostra o cartão escuro com o valor do contrato e o valor por mês; a chave "Dar desconto" começa **desligada**, e nada mais aparece;
  - ligar a chave abre %, R$ e Valor final; o campo grande usa a máscara (digitar `27600` mostra `276,00`); o resultado ao vivo diz "− R$ 276,00 (10%), o plano fica em R$ 2.484,00"; valor final acima da tabela avisa e não dá desconto; desligar a chave apaga valor e motivo;
  - **a oferta do adicional** aparece só quando o plano aceita algum adicional ativo, no cartão do plano; o botão tracejado "+ Incluir Musculação, R$ 9,90 por mês" vira a pílula com "Valor por mês" e "R$ 9,90 × 12 meses = R$ 118,80"; o X tira; plano que já traz a modalidade diz que ela já está incluída;
  - o resumo mostra Plano, Adicional e Total, e o desconto incide só no plano (inclusive o "Valor final");
  - **o motivo aparece só quando é obrigatório**, e a frase diz qual dos dois pede; o "Continuar" fica desligado enquanto o motivo faltar; sem desconto e sem preço fora da tabela, a seção não existe;
  - **trocar de plano** pelo "Editar" do passo Plano desliga os adicionais que o plano novo não aceita e volta as datas das parcelas ao padrão;
  - a renovação abre o passo com os adicionais do contrato anterior já ligados, com o preço que tinham, quando o plano escolhido os aceita e eles estão à venda.
- [ ] **Passo 2:** implementar `PassoValor` e reaproveitar o `AdicionalBloco` do PR 2 (ele já resolve a oferta, a pílula e a regra da troca de plano: o PR 3 só o monta dentro do cartão do plano). Se o `AdicionalBloco` do PR 2 estiver preso ao `ContractModal`, extrair o que for puro para `adicionais.js` ou `lancarContrato.js` em vez de copiar.
- [ ] **Passo 3:** o rótulo do botão que sai do passo vira "Configurar parcelas" (decisão do Johnny).
- [ ] **Passo 4:** rodar, commit `feat: passo Valor e desconto com a oferta do adicional`.

### Tarefa 4: o passo Parcelas

- [ ] **Passo 1: testes que falham** (`lancarParcelas.behavior.test.js`):
  - três jeitos lado a lado: À vista (um título), Entrada + parcelado (campo da entrada com máscara e as parcelas do restante, de 1 a 12), Parcelado (2 a 12); o limite do plano aparece como teto das parcelas;
  - a lista mostra cada título com rótulo ("Entrada", "1 de 5"...), valor e a data de vencimento editável; a soma dos títulos é sempre o total, e o rodapé diz "Soma dos títulos: R$ X";
  - a entrada maior ou igual ao total é recusada com a frase do passo;
  - mudar a data de um título o destaca, e "Voltar às datas padrão" desfaz; mudar o jeito, as parcelas, a entrada, o plano, o desconto ou o início descarta as datas editadas;
  - data fora de ordem: o passo avisa "As datas precisam seguir a ordem das parcelas." e as duas saídas ficam desligadas, com o rodapé dizendo o motivo;
  - **o passo não pergunta forma de pagamento nem recebe nada**; há um texto curto dizendo que o recebimento é a tela seguinte;
  - com valor zero (desconto de 100%), o passo diz "Nada a receber" e só existe "Lançar e receber depois".
- [ ] **Passo 2:** implementar `PassoParcelas`. As datas são `input type="date"` com `aria-label` por título, `min` no dia anterior ao título de antes, e o aviso numa região `role="status"`.
- [ ] **Passo 3:** rodar, commit `feat: passo Parcelas, com entrada e datas editáveis`.

### Tarefa 5: as duas saídas e a gravação

- [ ] **Passo 1: testes que falham** (`lancarReceberAgora.behavior.test.js`, com o Firestore falso dos testes de `contractModal`):
  - **Lançar e receber depois** chama `buildMatriculaWrites` com `adicionais` e `commitMatricula` com os títulos em aberto, fecha e chama `onDone({ stale: false })`;
  - **Receber agora** grava do mesmo jeito e abre o `ReceberTitulosModal` com o primeiro título marcado e os outros listados; o `onDone` só roda quando o recebimento fecha ou termina;
  - a gravação não duplica com duplo clique (o botão fica desligado, e o `loading` impede a segunda chamada);
  - **falha de gravação** aparece no rodapé em `role="alert"`, na hora, fora de qualquer região viva, e o formulário volta a ser editável;
  - durante o envio a coluna de decisões fica `inert`, e Esc, clique fora e Cancelar ficam travados; o X continua ligado, e o `onDone` recebe `{ stale: true }` se a gravação termina depois de o modal sair da tela (o mesmo contrato do `ContractModal`).
- [ ] **Passo 2:** implementar `salvar({ receberAgora })` na gaveta, com o `useLatestRef` para o `onDone` e o `mountedRef`, como o `ContractModal` faz.
- [ ] **Passo 3:** rodar, commit `feat: lançar e receber depois, ou receber agora`.

### Tarefa 6: renovação, responsável e ligação nos três lugares

- [ ] **Passo 1: testes que falham:**
  - a renovação mostra o contrato anterior no cabeçalho e as opções de início "emendar", "hoje" e "outra data", com o `computeSeam` e as mesmas recusas do `ContractModal` (contrato trancado, cancelado, que ainda não começou, que já tem renovação viva e início a menos de dois dias do início do contrato renovado);
  - o gestor vê o passo "Responsável pela venda" com o dono do lead marcado e a lista de quem vende e está ativo; trocar pede o motivo, e o `confirmBlockOf` trava; o consultor vê só o aviso, dentro do passo Valor;
  - os três lugares (ficha, Pipeline e Meta Diária) abrem a gaveta **com o módulo** e o `ContractModal` **sem ele**, com as mesmas props; o `contractModalChamadores.sweep.test.js` passa a exigir o `onDone` em linha nos dois componentes e a recarga por `reloadsRef`.
- [ ] **Passo 2:** implementar o passo Responsável e a escolha por `hasModule(appUser?.tenantModules, MODULES.FALTOSOS)` nos três chamadores. Os três continuam passando o `usersList`.
- [ ] **Passo 3:** rodar a varredura e os testes dos três lugares, commit `feat: gaveta de lançamento na ficha, no Pipeline e na Meta`.

### Tarefa 7: movimento e fechamento

- [ ] **Passo 1: testes que falham** (`movimentoReduzido.test.js`): as classes novas estão no bloco de movimento reduzido do `index.css` e na lista que o teste cobra; nenhuma animação nova fica fora.
- [ ] **Passo 2:** implementar as animações no `index.css` e usá-las **só no que acabou de aparecer**: a gaveta (`tw-animate`, pela direita), a lista de planos (desce), o cartão do plano e a pílula do adicional (entram), o passo que abre (expande), o visto do passo feito (pula) e o total (conta até o valor novo, com o `useContagem` de hoje, que já respeita o movimento reduzido). Digitar o preço não anima a pílula (a key do componente não muda a cada tecla).
- [ ] **Passo 3:** conferir no navegador, com um harness local e Firebase falso, nos temas claro e escuro e a 375 px de largura: a gaveta ocupa a tela toda no celular, o rodapé não corta, e nenhum passo fica atrás do teclado.
- [ ] **Passo 4:** atualizar o `CLAUDE.md` do Stronilead com a seção "Lançar contrato (Stronix 2.0)" (a gaveta, a regra de começar sem plano, a chave do desconto, o motivo só quando obrigatório, as parcelas e as duas saídas) e a linha em "Últimas atualizações" do `CLAUDE.md` da raiz.
- [ ] **Passo 5:** `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] **Passo 6:** commit `feat: movimento e documentação da gaveta de lançamento`, abrir o PR. Nenhuma regra do Firestore muda neste PR.

---

## Pontos em aberto

- **O Corrigir continua no `ContractEditModal`.** A gaveta cobre só matrícula e renovação. Mover o Corrigir para o mesmo desenho é outro PR, se o Johnny pedir.
- **Matrícula marcada para depois e "Ativar agora"** seguem pelos modais de hoje.
- **Quantos títulos cabem na tela.** Com 12 parcelas editáveis a lista rola dentro do passo; conferir a altura a 375 px e a 768 px antes de dar por pronto.
- **Pagamento por Pix parcelado** (a exceção negociada da STRONIX) é "Parcelado" sem entrada: o passo não diferencia cartão de Pix, porque a forma só se escolhe no recebimento.
- **O PR 1 precisa estar na main** (ou na mesma branch) antes do "Receber agora" e da máscara de reais. Se a gaveta sair antes, o "Receber agora" fica de fora e a primeira saída é a única, e a máscara usa o `parseValorBRL` de hoje.
- **Teste logado.** Nada disto foi visto com dado real. Vale testar uma matrícula com adicional e entrada mais 5 parcelas, uma renovação emendada com o adicional pré-marcado e o "Receber agora" no preview.
