---
status: revisão
data: 2026-11-30
---

# Adicional de modalidade no contrato

Pedido do Johnny em 30/11/2026. Um plano Flow ou Move pode fechar com a musculação junto, sem ela, ou com ela a um preço negociado. Hoje a musculação só entra se estiver dentro do plano do catálogo, então a negociação cai em dois contratos paralelos ou em um plano para cada combinação. O adicional de modalidade deixa o consultor incluir a modalidade extra no mesmo contrato, com preço próprio.

Só com o Stronix 2.0 (módulo `faltosos`). Sem o módulo, nada muda. Os planos Flow e Move atuais **não são mexidos** (decisão do Johnny): a academia marca, plano a plano, quais aceitam adicional.

## Decisões

1. O valor do adicional **soma no valor do contrato**. Parcelas, comissão, metas, Gerencial e Financeiro leem o total e não mudam.
2. O adicional entra **na matrícula, na renovação e no Corrigir**. Não há inclusão no meio do contrato.
3. O adicional é um item de Configurações → Contratos e **cada plano diz quais adicionais aceita**.
4. O valor de tabela do adicional é **por mês**. O sistema multiplica pela duração do plano.
5. Na venda, o consultor **pode trocar o preço por mês** do adicional, com motivo.
6. Os planos atuais ficam como estão.

## Os dados

Nenhuma coleção nova. **O adicional em si não muda nenhuma regra do Firestore**: `stronix_config/general` é do gestor, `stronix_planos` não limita campos e `stronix_contratos` não limita campos na criação. A única regra que muda é a de `stronix_titulos`, por causa da tela de recebimento (ver "O que a tela de recebimento muda nos dados").

- **Catálogo.** `stronix_config/general.adicionais`, uma lista como a de `freepassTypes`: `{ id, name, modalidadeId, valorMensal, ativo }`. `valorMensal` em reais, como o `value` do plano. O normalizador (`normalizeAdicionais`) descarta item sem id, nome ou modalidade e item com valor negativo. Mora em `src/lib/adicionais.js`, puro, para a `api/` poder ler.
- **Plano.** Campo opcional `adicionaisAceitos`, lista de ids. Ausente é "não aceita nenhum".
- **Contrato.** Campo opcional `adicionais`, uma cópia do que foi vendido (mudar o catálogo depois não muda a venda):
  `{ id, nome, modalidadeId, valorMensalTabela, valorMensal, meses, totalTabela, total }`.
  - `meses` é a duração do plano, e `total` é `valorMensal × meses`, arredondado a centavos.
  - `contract.value` é o valor do plano mais a soma dos `total`.
  - `contract.listValue` é a tabela do plano mais a soma dos `totalTabela`.
  - Ausente ou vazio é o contrato de sempre.
- O desconto continua sendo "tabela menos valor" (`contractDiscountOf`), então a negociação do adicional aparece no Gerencial como desconto, como qualquer outra. Valor acima da tabela é aceito, e o desconto fica em zero, como hoje.

## Configurações → Contratos

- A tela ganha o tipo **Adicional**, ao lado de Sem recorrência, Com recorrência (em breve) e Freepass. A gaveta tem nome, modalidade, valor de tabela por mês e "Disponível para venda".
- Os adicionais aparecem num bloco no fim da tabela, depois dos freepass, e uma pílula "Adicionais" entra no filtro. Como o freepass, o adicional **não se exclui**: sai da venda pela chave.
- A gaveta do plano ganha **Adicionais aceitos**, com uma chave por adicional ativo. Só aparecem os adicionais cuja modalidade o plano ainda não tem (Flow já tem pilates, então não oferece um adicional de pilates).
- A gravação do adicional é a lista inteira em `stronix_config/general.adicionais` (`gravarAdicional`, em `src/lib/contratosWrites.js`, no molde do `gravarFreepass`). A dos planos é a de sempre.
- O App lê a lista como lê `freepassTypes` e a entrega pelo `GeneralConfigContext` (`adicionais`).

## A venda e a renovação

Com o Stronix 2.0, a venda e a renovação são a gaveta em passos da seção "Desenho da tela". O `ContractModal` de hoje segue só para quem não tem o módulo, e nele o adicional não aparece.

- **Oferta sob o plano** (escolha do Johnny em 30/11/2026, proposta C do mockup `2026-11-30-adicional-venda.html`): dentro do cartão do plano escolhido aparece o botão tracejado "+ Incluir Musculação, R$ 9,90 por mês", só quando o plano aceita algum adicional ativo. Plano que já traz a modalidade diz que ela já está incluída e não oferece nada.
- Cada adicional incluído vira uma pílula com o campo **Valor por mês**, que começa na tabela, e um X para tirar. Ela mostra "R$ 9,90 × 12 meses = R$ 118,80".
- Trocar o valor pede motivo, e o motivo é o mesmo da venda. O passo diz o que falta, e a gaveta recusa seguir sem motivo quando há desconto no plano **ou** adicional fora da tabela (no `ContractModal` de hoje, é o `confirmBlockOf`).
- O desconto (percentual, reais ou valor final) vale **só para a parte do plano**, inclusive o modo "Valor final". O resumo mostra Plano, Adicional e Total.
- Trocar de plano desliga os adicionais que o plano novo não aceita.
- A renovação já abre com os adicionais do contrato anterior ligados, com o preço que eles tinham, desde que o plano escolhido ainda os aceite e eles estejam à venda. Dá para trocar.
- O total vira o valor de tudo que hoje lê `finalValue`: a prévia, a comparação com o contrato anterior (`newMonthly`), o Pagamento e os títulos (`totalCentavos`).
- Gravação: o `buildMatriculaWrites` recebe `adicionais` e monta os campos acima. Os outros chamadores (renovação pela Meta, Vencidos, funil e importação) não passam nada e seguem iguais. O `commitMatricula` leva o campo no contrato, e o `leadPatch.currentContractValue` é o total.
- A linha do tempo da matrícula e da renovação termina com uma frase por adicional: "Inclui o adicional Musculação (R$ 9,90 por mês)." O nome do plano e o valor entre parênteses continuam onde estão, porque o `contractEventOf` lê o plano até o primeiro " (R$". Por isso a linha **não** diz "Plano Flow + Musculação": isso quebraria a leitura do plano.

## O Corrigir (`ContractEditModal`)

- O modal mostra o mesmo bloco, com os adicionais que o plano aceita e os que o contrato já tem, para dar para tirar um que o plano deixou de aceitar.
- O `buildContractEdit` recebe `adicionais` (ausente é manter os do contrato) e recalcula `meses` e `total` pela duração do plano. `editListValueOf` soma a tabela gravada dos adicionais mantidos e a de hoje para os novos. `correctionNeedsReason` também exige motivo quando o preço de um adicional muda.
- O texto da correção ganha as mesmas frases de adicional.
- Os títulos já gerados não mudam, a mesma pendência que o Financeiro já tem no Corrigir: a ficha avisa que as parcelas continuam com o valor de antes.

## O que o adicional acompanha

Vigência, trancamento, cancelamento, parcelamento, comissão e percentual da meta são os do plano. O adicional não tem data nem regra própria. A comissão e a meta contam sobre o total, adicional incluído.

## Carteira do professor

A modalidade do adicional entra junto com as do plano (`modalidadesDoContrato`, em `src/lib/planos.js`). Vale a regra de 25/11 (`planosDoProfessor`): com duas modalidades e a musculação entre elas, o contrato conta só para a outra. Um Flow de pilates com adicional de musculação conta só para o professor de pilates, como o Flow de hoje. A regra de dois itens vira uma função que o catálogo e o contrato dividem, e `contratosDaModalidade` e `carteiraAt` passam a ler as modalidades do contrato, não só as do plano. Plano com três modalidades (o Experience) não muda.

Limite conhecido: um plano de musculação com adicional de pilates também conta só para o pilates, porque a regra tira a musculação sempre que há outra modalidade. Se isso incomodar, a regra vira "só quando o plano já traz as duas".

## A ficha

A aba Contratos mostra, no card do contrato em uso e no Histórico, "Adicional: Musculação, R$ 9,90 por mês", embaixo do plano. O valor e a média por mês já saem do total. As colunas de Clientes continuam mostrando o plano.

## Fora do escopo

- Incluir ou tirar adicional com o contrato em andamento.
- Separar o adicional nos relatórios (o Gerencial por plano leva o total). O contrato guarda a linha, então dá para separar depois.
- Adicional com duração, data ou regra de trancamento próprias.
- Adicional em freepass, na importação de clientes, no Stronizap e no agente de IA.
- Mexer nos planos Flow e Move do catálogo ou migrar contratos já vendidos.
- Juros, multa e desconto por atraso no recebimento. O sistema só avisa o atraso.
- Caixa e operadora da maquininha no recebimento, comprovante ou recibo para o cliente, troco no dinheiro e aviso de NSU repetido.

## Desenho da tela

O bloco da venda e a tela Contratos são UI nova em telas que já existem, e os mockups ficam em `docs/superpowers/specs/mockups/`.

- **Bloco do adicional na venda:** escolhida a oferta sob o plano (`2026-11-30-adicional-venda.html`, proposta C).
- **Lançamento do contrato:** escolhida a **gaveta em passos** (proposta 3 de `2026-11-30-adicional-lancar-contrato.html`), para seguir o padrão do Novo lead. Ela substitui o modal de hoje no Stronix 2.0: a gaveta pela direita com Plano, Início, Valor e Pagamento em passos, o passo feito vira uma linha com Editar e o total fica no rodapé, com a conta que muda na hora. Sem o módulo, o modal de hoje continua como está. O adicional, o motivo e a regra de valor da seção anterior valem do mesmo jeito. A renovação e o "Responsável pela venda" do gestor entram na gaveta como passos próprios, a desenhar no plano.
- **Busca de plano** (pedido do Johnny em 30/11/2026): o passo Plano abre com um campo "Buscar plano". Ao clicar, digitar ou usar a seta para baixo, a lista abre já com os **mais vendidos** (os mesmos 3 do modal de hoje, `topSellingPlans`, que conta os contratos já gravados de cada plano, sem janela de tempo). Ao digitar, filtra o catálogo ativo inteiro. Escolher um plano fecha a lista e mostra o cartão dele embaixo, com a oferta do adicional. O foco inicial da gaveta não abre a lista. Esc ou clique fora fecha a lista.
- **Começa sem plano** (pedido do Johnny, 30/11/2026): o passo Plano abre só com o campo de busca, sem nenhum plano à vista. Os passos seguintes ficam esperando, o total começa em R$ 0,00 e o Continuar fica desligado, com o aviso "Escolha um plano para continuar", até um plano ser escolhido. Isso muda o modal de hoje, que já abre com um plano marcado e os três mais vendidos à mostra.
- **Desconto com chave** (pedido do Johnny, 30/11/2026): o passo Valor e desconto mostra a conta (plano, adicional e desconto) e uma chave "Dar desconto", desligada por padrão ("O cliente paga a tabela"). Desligada, não há mais nada na tela além do cartão escuro com o valor do contrato e o valor por mês. Ligada, abre uma caixa mínima: três jeitos lado a lado (%, R$ e Valor final), um campo grande e uma linha com o resultado ao vivo ("− R$ 276,00 (10%), o plano fica em R$ 2.484,00"), com uma barra fina entre a tabela e o que o cliente paga. Não há mais o cartão "Sem desconto", porque a chave ocupa o lugar dele. Desligar a chave apaga o valor digitado.
- **O motivo só aparece quando é obrigatório:** com desconto no plano ou com o preço do adicional fora da tabela, e a frase diz qual dos dois pede. Sem isso, a seção não existe. O Continuar fica desligado enquanto o motivo faltar.
- **Passo de parcelas** (pedido do Johnny, 30/11/2026): o Continuar do passo Valor passa a se chamar "Configurar parcelas" e leva ao passo "Parcelas". **Ele só organiza o valor total em títulos, e não é a tela de pagamento**: não escolhe forma de pagamento nem recebe nada. O consultor escolhe **À vista** (um título só), **Entrada + parcelado** (valor da entrada e o restante em 1 a 12 parcelas) ou **Parcelado** (parcelas iguais, de 2 a 12). A entrada é a primeira parcela com valor próprio, como o Financeiro já faz hoje ao trocar o valor de uma parcela. A soma dos títulos é sempre o total do contrato, adicional incluído, e a entrada precisa ser menor que o total.
- **Datas dos títulos editáveis** (mesmo pedido): cada título da lista tem a própria data de vencimento, que o consultor muda direto. Por padrão a primeira vence no início do contrato e as outras todo mês no mesmo dia (no último dia do mês curto). As datas precisam seguir a ordem das parcelas, e o passo avisa e desliga as saídas enquanto não seguirem. A data mudada à mão fica destacada, e "Voltar às datas padrão" desfaz. Mudar o jeito de pagar, o número de parcelas, a entrada ou o início do contrato volta as datas ao padrão, porque os títulos mudam de lugar.
- **Duas saídas no fim do passo**, no lugar do "Confirmar matrícula" do rodapé: **Lançar e receber depois** grava o contrato e os títulos em aberto, e **Receber agora** grava e leva à **tela de recebimento** do primeiro título (a entrada, a primeira parcela ou o valor total). O rodapé só mostra o total e o que falta.
- **Tela de recebimento, uma tela nova** (`2026-11-30-adicional-receber.html`): um **pop-up grande**, com cartões por assunto, no jeito da tela de recebimento da Next Fit que o Johnny mostrou como referência (mas no visual do Stronilead, sem logos de marca). É onde, e só ali, se escolhe como o dinheiro entrou. Abre pelo "Receber agora" do lançamento e pelo "Receber" de cada título na aba Financeiro da ficha, no lugar do pop-up de hoje. O cabeçalho mostra o cliente, o plano e o título a receber, com o valor. Os cartões são:
  - **Como o cliente pagou?** Seis botões grandes com ícone: Cartão de crédito, Cartão de débito, Dinheiro, Pix ou depósito, Boleto e Transferência.
  - **Bandeira do cartão**, só no crédito e no débito e obrigatória: Visa, Mastercard, Elo, Hipercard, American Express e Outra, em cartões grandes. O cartão entra com movimento quando a forma é de cartão.
  - **Dados do pagamento**, numa grade de três colunas. No cartão: número da autorização, NSU e **Nº de cobranças**, uma lista que já mostra o valor de cada parcela ("3x de R$ 200,00"), de 1 a 12x no crédito e só à vista no débito. No Pix, o ID da transação (opcional). No boleto, o número do documento (opcional). Na transferência, o banco de origem (opcional). Dinheiro não pede nada. Em todas: a **data do recebimento**, hoje por padrão e nunca futura, com atalhos Hoje e Ontem, o **valor a receber**, com máscara de reais, e uma observação opcional.
  - **Recebendo menos:** o restante vira um título em aberto, e a tela pede o vencimento dele. Valor acima do título é recusado.
  - **O rodapé** mostra o que vai entrar no Financeiro e as duas saídas, **Receber depois** (o título segue em aberto) e **Receber agora** (registra). Registrado, a tela mostra o resumo e diz se o título ficou pago ou pago em parte.
  - A Next Fit também pede o **caixa** e a **operadora** da maquininha. O Stronilead não tem caixa nem operadora cadastrados, então ficaram de fora. Se a academia quiser conferir por operadora, é um cadastro novo à parte.
  - **Vários títulos de uma vez** (pedido do Johnny, 30/11/2026): no topo do pop-up há a lista dos títulos em aberto do contrato, com caixas para marcar, "Selecionar todos" e o total marcado. Serve para a entrada mais a primeira parcela, parcelas adiantadas ou o que está atrasado. O valor a receber começa na soma dos marcados e vira o dinheiro que entrou. Ele paga os títulos na ordem, e uma lista mostra o destino de cada um ("Paga R$ 273,90", "Paga R$ 126,10, fica R$ 147,80" ou "Fica em aberto"). Só o último título pago pode ficar em parte, e só ele gera o título de restante. Valor acima do total marcado é recusado.
  - **Cartão de outra pessoa:** no crédito e no débito há a chave "O cartão é de outra pessoa", com a nota "O contrato trata de cartão de terceiro. Confira a cláusula antes de aceitar". Ligada, pede o nome e o CPF do titular, os dois obrigatórios, com o CPF conferido pelo dígito verificador e com máscara. O CPF fica só no recebimento, nunca na URL, no título da aba ou no Sentry, e o resumo mostra só o final dele.
  - **Aviso de atraso:** cada título vencido mostra "vencido há N dias", e a seleção com título vencido ganha o aviso de que o sistema recebe o valor do título, sem juros nem multa por atraso. Juros, multa ou desconto por atraso só entram se o Johnny definir a regra da academia.
- **O que a tela de recebimento muda nos dados:** o `recebimento` de cada título ganha as chaves `bandeira`, `autorizacao`, `nsu`, `detalhe`, `obs`, `titularNome` e `titularCpf` (as parcelas no cartão já existem, em `vezesCartao`). Receber vários títulos grava **um recebimento por título**, com os mesmos dados do cartão, numa transação só, e cada um entra na linha do tempo como o recebimento de hoje. Isso muda o `receberTitulo`, o `hasOnly` do recebimento em `tituloRecebido()` no `firestore.rules` e o `titulosRules.test.js`, e **pede publicar a regra no console antes do merge**. "Ver recebimento" e o desfazer passam a mostrar e a tratar esses dados. Como o passo de parcelas não escolhe forma, o título não ganha nenhum campo na criação, e a decisão sobre uma "forma prevista" deixa de existir.
- **Máscara de reais nos campos de valor** (mesmo pedido): no desconto em reais, no valor final e no preço do adicional por mês, só dígitos entram e o texto vira reais enquanto se digita (27600 mostra 276,00), com o cursor sempre no fim. A porcentagem aceita até 100, com uma casa. Valor final acima da tabela do plano não dá desconto, e o campo avisa. A máscara é uma função pura em `src/lib/`, no molde do `parseValorBRL` que lê o texto de volta.
- **Movimento** (mesmo pedido): nada aparece ou some de repente. A gaveta entra pela direita, a lista de planos desce, o cartão do plano e a pílula do adicional entram com um movimento curto, o passo que abre se expande, o passo feito ganha o visto com um pulo, e o total conta até o valor novo. O movimento só toca no que acabou de aparecer, para digitar o preço não piscar a pílula. As animações novas entram no bloco de movimento reduzido do `index.css` e na lista que o `movimentoReduzido.test.js` cobra, porque o app não pode animar para quem pediu menos movimento.
- **Tela de recebimento:** nova, em `2026-11-30-adicional-receber.html`, aberta pelo "Receber agora" do lançamento.
- **Tela Contratos:** escolhida a marcação **na gaveta do plano** (`2026-11-30-adicional-contratos.html`, proposta A). Em "Adicionais aceitos", uma caixa por adicional ativo, e a gaveta do adicional só mostra "Aceito por", em leitura. A proposta B, marcar os planos na gaveta do adicional, ficou de fora.

## Entregas

A spec é grande demais para um plano só. Ela vira três PRs, cada um com o seu plano, nesta ordem:

1. **Tela de recebimento.** O pop-up novo, com vários títulos, cartão de terceiro e aviso de atraso, no lugar do pop-up de hoje, mais a mudança na regra de `stronix_titulos`. Não depende dos outros dois.
2. **Adicional de modalidade.** Os dados, o cadastro em Configurações → Contratos (com "Adicionais aceitos" na gaveta do plano), o Corrigir, a carteira do professor, a ficha e a linha do tempo. Antes da gaveta de lançamento, o adicional entra num contrato pelo Corrigir.
3. **Gaveta de lançamento.** A gaveta em passos (busca de plano, início, valor e desconto, parcelas e as duas saídas), com a oferta do adicional. Depende do 2 e, para o "Receber agora", do 1.

Cada PR que mexe em regra do Firestore pede publicar a regra no console antes do merge.

## Testes

- `adicionais.test.js`: normalizador, totais por duração e arredondamento.
- `contracts.test.js`: `buildMatriculaWrites` e `buildContractEdit` com adicional (valor, tabela, desconto, texto) e sem adicional (nada muda).
- `timeline.test.js`: os textos novos passam pelo `contractEventOf` sem mudar o plano nem o valor.
- Carteira do professor: Flow só de pilates com adicional de musculação, o Experience e o plano de musculação com adicional de pilates.
- jsdom: a gaveta de lançamento (busca de plano com os mais vendidos, começar sem plano, ligar o adicional, trocar o preço, motivo, trocar de plano, renovação pré-marcada, chave do desconto, máscara de reais), a gaveta do adicional e a de "Adicionais aceitos".
- Parcelas: a divisão do total (a primeira parcela leva o resto dos centavos), a entrada, as datas no último dia do mês curto, a edição das datas e a ordem delas.
- Recebimento: vários títulos (a ordem do pagamento e o título pago em parte), o restante, o cartão de terceiro (CPF válido e inválido), a regra de `stronix_titulos` com as chaves novas e o aviso de atraso.
- `contratosRegras` e `screenParams.contratos`: a pílula nova do filtro.
- Varredura: os arquivos novos de `src/lib/` que a `api/` possa ler entram nos testes de importação.
