// O catálogo das mensagens automáticas aos alunos (proposta aprovada pelo
// Johnny em 16/12/2026: https://claude.ai/artifact/RFKBdNDjJnCxJF3UQqy5Xs).
// Os canais, os tipos, o que dispara cada mensagem (gatilho) e as variáveis do
// texto. Puro e sem import: a api/ lê este arquivo para planejar a fila.
//
// Os ids gravados (canal, tipo, gatilho, referência e variável) nunca mudam
// depois de publicados; o nome na tela pode mudar.

// Cada canal é independente (decisão do Johnny, 16/12/2026): a mensagem sai
// por todos os marcados, e um canal que não alcança o aluno não passa a
// mensagem para outro.
export const CANAIS = Object.freeze(['app', 'zap', 'email']);
export const NOME_DO_CANAL = Object.freeze({ app: 'App', zap: 'WhatsApp', email: 'E-mail' });

// Serviço é o que o aluno precisa saber do contrato dele (parcela, vencimento,
// aula). Relacionamento é o resto, e tem saída fácil ("não quero receber").
export const TIPOS = Object.freeze(['servico', 'relacionamento']);
export const NOME_DO_TIPO = Object.freeze({ servico: 'Serviço', relacionamento: 'Relacionamento' });

// Quando sai, em relação ao dia do gatilho. 'fato' é na hora em que o fato é
// gravado (a venda, o recebimento), dentro do horário permitido.
export const REFERENCIAS = Object.freeze(['antes', 'no_dia', 'depois', 'fato']);

export const GRUPOS = Object.freeze([
  Object.freeze({ id: 'cobranca', nome: 'Cobrança', dica: 'Parcelas do Financeiro. A parcela paga antes do horário não recebe nada.' }),
  Object.freeze({ id: 'contrato', nome: 'Contrato', dica: 'Venda, vencimento e trancamento.' }),
  Object.freeze({ id: 'agenda', nome: 'Agenda e frequência', dica: null }),
  Object.freeze({ id: 'relacionamento', nome: 'Relacionamento', dica: 'Quem pediu para não receber fica de fora.' }),
]);

// As variáveis do texto, escritas entre colchetes: [primeiro_nome].
// `opcional`: sem valor, a linha inteira em que ela está sai da mensagem (o
// link de pagamento, enquanto o STRONIX Pay não gera o link da parcela). As
// outras, sem valor, seguram a mensagem ("não saiu: falta o valor").
const v = (id, rotulo, exemplo, opcional = false) => Object.freeze({ id, rotulo, exemplo, opcional });
export const VARIAVEIS = Object.freeze({
  primeiro_nome: v('primeiro_nome', 'Primeiro nome do aluno', 'Mariana'),
  nome: v('nome', 'Nome completo do aluno', 'Mariana Souza'),
  academia: v('academia', 'Nome da academia', 'STRONIX Academia'),
  plano: v('plano', 'Plano do contrato', 'Clube + Flow'),
  consultor: v('consultor', 'Consultor do aluno', 'Ana', true),
  valor: v('valor', 'Valor da parcela', 'R$ 189,90'),
  vencimento: v('vencimento', 'Dia do vencimento', '19/12'),
  quando: v('quando', 'Quando vence, por extenso', 'na sexta'),
  parcela: v('parcela', 'Nome da parcela', 'Parcela 3 de 12'),
  dias_atraso: v('dias_atraso', 'Dias de atraso', '3'),
  link_pagamento: v('link_pagamento', 'Link para pagar (STRONIX Pay)', 'https://pagar.stronix.com.br/x7k2', true),
  data_pagamento: v('data_pagamento', 'Dia do pagamento', '16/12'),
  link_comprovante: v('link_comprovante', 'Link do comprovante', 'https://gestaostronix.com.br/c/stronix/ab12', true),
  inicio: v('inicio', 'Início do contrato', '16/12'),
  fim: v('fim', 'Fim do contrato', '31/12'),
  volta: v('volta', 'Dia da volta do trancamento', '05/01'),
  dias_sem_vir: v('dias_sem_vir', 'Dias sem vir', '7'),
  anos: v('anos', 'Anos de casa', '1'),
  modalidade: v('modalidade', 'Modalidade da aula', 'Funcional'),
});

const COMUNS = Object.freeze(['primeiro_nome', 'nome', 'academia', 'plano', 'consultor']);

// O que dispara a mensagem. `referencias` são os "quando" que o gatilho aceita;
// `diasMax` limita os dias antes ou depois. `variaveis` são as do gatilho, além
// das comuns. `previa` diz se a tela consegue contar quem receberia hoje.
const g = (id, grupo, nome, descricao, tipo, referencias, extra = {}) => Object.freeze({
  id, grupo, nome, descricao, tipo,
  referencias: Object.freeze(referencias),
  diasMax: extra.diasMax ?? 30,
  base: extra.base ?? '',
  variaveis: Object.freeze([...COMUNS, ...(extra.variaveis || [])]),
  previa: extra.previa !== false,
  paraQuem: extra.paraQuem ?? '',
});
export const GATILHOS = Object.freeze({
  parcela_vencimento: g('parcela_vencimento', 'cobranca', 'Vencimento da parcela', 'Antes, no dia ou depois do vencimento', 'servico',
    ['antes', 'no_dia', 'depois'], {
      base: 'do vencimento',
      variaveis: ['valor', 'vencimento', 'quando', 'parcela', 'dias_atraso', 'link_pagamento'],
      paraQuem: 'Alunos com a parcela em aberto. A parcela paga antes do horário sai da fila.',
    }),
  parcela_recebida: g('parcela_recebida', 'cobranca', 'Parcela recebida', 'Na hora em que a parcela é recebida', 'servico',
    ['fato'], { variaveis: ['valor', 'data_pagamento', 'parcela', 'link_comprovante'], paraQuem: 'Quem pagou uma parcela.' }),
  contrato_venda: g('contrato_venda', 'contrato', 'Venda do contrato', 'Na matrícula ou na renovação', 'servico',
    ['fato'], { variaveis: ['inicio', 'fim'], paraQuem: 'Quem acabou de comprar um plano.' }),
  contrato_fim: g('contrato_fim', 'contrato', 'Fim do contrato', 'Antes, no dia ou depois do fim do contrato', 'servico',
    ['antes', 'no_dia', 'depois'], {
      base: 'do fim do contrato', variaveis: ['fim'],
      paraQuem: 'Quem tem o contrato terminando e ainda não renovou.',
    }),
  trancamento_volta: g('trancamento_volta', 'contrato', 'Volta do trancamento', 'Antes ou no dia da volta marcada', 'servico',
    ['antes', 'no_dia'], { base: 'da volta', diasMax: 15, variaveis: ['volta'], paraQuem: 'Quem trancou com dia de volta marcado.' }),
  dias_sem_vir: g('dias_sem_vir', 'agenda', 'Dias sem vir', 'Quando o aluno passa N dias sem vir (catraca)', 'relacionamento',
    ['depois'], { base: 'da última presença', variaveis: ['dias_sem_vir'], paraQuem: 'Alunos com contrato valendo que pararam de vir.' }),
  experimental_depois: g('experimental_depois', 'agenda', 'Depois da aula experimental', 'Dias depois da aula experimental, para quem veio e não matriculou', 'relacionamento',
    ['depois'], { base: 'da aula experimental', diasMax: 7, variaveis: ['modalidade'], previa: false, paraQuem: 'Quem veio à aula experimental e não matriculou.' }),
  aniversario: g('aniversario', 'relacionamento', 'Aniversário', 'No dia do aniversário', 'relacionamento',
    ['no_dia'], { paraQuem: 'Alunos com contrato valendo e a data de nascimento no cadastro.' }),
  tempo_de_casa: g('tempo_de_casa', 'relacionamento', 'Tempo de casa', 'No dia em que completa mais um ano de matrícula', 'relacionamento',
    ['no_dia'], { variaveis: ['anos'], paraQuem: 'Alunos com contrato valendo que completam mais um ano.' }),
});
export const GATILHO_IDS = Object.freeze(Object.keys(GATILHOS));

export const gatilhoDe = (id) => GATILHOS[id] || null;
export const variaveisDoGatilho = (id) => (gatilhoDe(id)?.variaveis || COMUNS).map((x) => VARIAVEIS[x]);

// O balão "Novo" do item Mensagens no menu some depois deste dia.
export const MENSAGENS_NOVO_ATE = '2027-01-31';
