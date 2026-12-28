// Passos do Novo lead em etapas (a gaveta do AddLeadModal), no desenho do
// assistente de agendar da ficha: o primeiro passo que ainda não está feito é o
// aberto, e os de baixo esperam. Puro, sem React. O lead menor de idade ganha
// um passo a mais, o do responsável.

// O texto de cada passo na frase "Falta ...".
export const SIGNUP_STEP_TEXT = {
  contato: 'WhatsApp',
  nome: 'nome',
  responsavel: 'responsável',
  origem: 'origem',
  dor: 'dor',
  modalidade: 'modalidade',
  horario: 'melhor horário',
  dados: 'dados da pessoa',
  funil: 'funil',
};

// O funil e a etapa vêm por último: o destino do lead é a resposta final, e a
// origem Indicação (que trava o funil) já foi escolhida antes. A modalidade de
// interesse só entra quando a academia tem modalidade cadastrada, e dá para
// pular quando ela não é obrigatória. O melhor horário e os dados da pessoa só
// existem quando o Cadastro obrigatório os pede (cadastroObrigatorio.js).
export const signupFlow = ({ isMinor = false, withModality = false, withHorario = false, withDados = false } = {}) => [
  'contato',
  'nome',
  ...(isMinor ? ['responsavel'] : []),
  'origem',
  'dor',
  ...(withModality ? ['modalidade'] : []),
  ...(withHorario ? ['horario'] : []),
  ...(withDados ? ['dados'] : []),
  'funil',
];

// `done` é { [passo]: boolean }. Devolve o primeiro passo não feito ou null.
export const firstOpenStep = (flow, done) => flow.find((id) => !done[id]) ?? null;

// "WhatsApp, nome e dor", na ordem dos passos. Vazio quando nada falta. `textos`
// troca o nome de um passo na tela que o chama de outro jeito.
export function missingText(flow, done, textos = {}) {
  const names = flow.filter((id) => !done[id]).map((id) => textos[id] || SIGNUP_STEP_TEXT[id]);
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

// O título e a frase de cada passo. Com o menor de idade, o número e o nome mudam de dono.
export const STEP_TITLE = {
  contato: (minor) => (minor ? 'WhatsApp do responsável' : 'WhatsApp'),
  nome: (minor) => (minor ? 'Nome do aluno' : 'Nome'),
  responsavel: () => 'Responsável',
  origem: () => 'Como chegou',
  dor: () => 'Dor',
  modalidade: () => 'Modalidade de interesse',
  horario: () => 'Melhor horário',
  dados: (minor) => (minor ? 'Dados do aluno' : 'Dados da pessoa'),
  funil: () => 'Onde entra',
};
export const STEP_HINT = {
  contato: 'Comece pelo número. Se a pessoa já existe, você descobre antes de digitar o resto.',
  nome: 'Como a pessoa se apresentou.',
  responsavel: 'Quem responde pelo aluno. É com essa pessoa que o time vai falar.',
  origem: 'De onde veio esse contato?',
  dor: 'O que a pessoa quer resolver?',
  modalidade: 'Qual treino a pessoa quer fazer?',
  horario: 'Quando ela consegue treinar?',
  dados: 'O que a academia pede para cadastrar.',
  funil: 'Em qual funil e etapa o lead aparece no Pipeline.',
};
