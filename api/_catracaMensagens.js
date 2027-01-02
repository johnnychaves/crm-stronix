// Os textos que a api da catraca devolve ao programa e à tela, e os tamanhos
// máximos dos pedidos. Arquivo puro: os módulos de regra o importam sem carregar
// o firebase-admin.
export const CATRACA_MENSAGENS = Object.freeze({
  passagens: 'Envie de 1 a 500 passagens.',
  idCliente: 'O código do cliente precisa ser um número inteiro positivo.',
  dia: 'O dia da passagem precisa estar no formato AAAA-MM-DD, sem ser futuro e sem passar de 400 dias atrás.',
  hora: 'A hora da passagem precisa estar no formato HH:MM.',
  clientes: 'Envie de 1 a 5.000 clientes, cada um com código, CPF e nome embaralhados e a situação do contrato.',
  rotulos: 'Envie de 1 a 500 nomes com o código do cliente.',
  leadId: 'Informe o aluno a ligar, ou deixe vazio para desligar.',
  config: 'A configuração da catraca tem um campo inválido.',
  semAluno: 'Esse aluno não existe mais.',
  semCliente: 'Esse cliente da Next Fit não está na lista de vínculos.',
  moduloDesligado: 'O Stronix 2.0 não está ligado nesta academia.',
  fotos: 'Envie de 1 a 10 fotos, cada uma com o código do cliente, o endereço e a origem (perfil ou facial).',
  fotosDesligadas: 'As fotos pela catraca ainda não estão ligadas no servidor.',
  soImpressao: 'Este computador está como só impressão de treinos e não manda passagens da catraca.',
  aparelhoNome: 'Dê um nome ao computador, com até 60 letras.',
  aparelhoModo: 'Escolha o uso do computador: recepção ou só impressão.',
  aparelhoId: 'Informe o computador.',
  semAparelho: 'Esse computador não está ligado a esta academia.',
  liberacoes: 'Envie de 1 a 100 liberações, cada uma com id, hora, motivo, quem liberou e o aluno (ou o nome de quem não tem cadastro).',
  avisos: 'Os avisos da catraca têm um campo inválido.',
  ficha: 'Informe o aluno.',
  fichaSemCoach: 'O STRONIX Coach não está ligado nesta academia.',
  fichaFalhou: 'Não deu para buscar o treino no STRONIX Coach agora.',
  impressos: 'Mande de 1 a 100 treinos impressos.',
  impressosFalhou: 'O STRONIX Coach não respondeu agora. Os treinos impressos ficam guardados até subir.',
  rateLimited: 'Muitas chamadas em pouco tempo. Tente de novo em alguns minutos.',
});

export const MAXIMOS = Object.freeze({ passagens: 500, clientes: 5000, rotulos: 500, fotos: 10, liberacoes: 100 });
