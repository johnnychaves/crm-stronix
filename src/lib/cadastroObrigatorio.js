// Cadastro obrigatório da STRONIX Gestão: o que a equipe precisa preencher no
// lead e no cliente, campo por campo. Regra pura; a configuração mora em
// `stronix_config/cadastro`, gravada pelo `cadastroObrigatorioWrites.js`.
//
// A trava é só da equipe e só na hora de cadastrar ou de lançar o contrato.
// O que chega pelo Stronizap, pela IA ou pelo link de indicação nunca é
// recusado, e quem já está cadastrado continua como está: a ficha diz o que
// falta. Não há chave geral (Johnny, 27/12/2026): quem decide é a marca de cada
// campo, e o campo em que ninguém mexeu vale o que o cadastro sempre pediu.
//
// Por enquanto só a página de Configurações usa este arquivo. O Novo lead, a
// matrícula e a ficha passam a ler as marcas na entrega seguinte.
import { isCepComplete, isValidCpf } from './brazilLookups.js';
import { hasPhone } from './guardian.js';

export const CONFIG_CADASTRO_ID = 'cadastro';

// O id de cada opção vai gravado no lead (`melhorHorario`): nunca mude um.
export const HORARIOS = Object.freeze([
  { id: 'manha', nome: 'Manhã' },
  { id: 'tarde', nome: 'Tarde' },
  { id: 'noite', nome: 'Noite' },
  { id: 'varia', nome: 'Varia' },
]);
export const horarioTexto = (id) => HORARIOS.find((h) => h.id === id)?.nome ?? '';

export const DIAS_MIN = 1;
export const DIAS_MAX = 6;
export const DIAS_SEMANA = Object.freeze([1, 2, 3, 4, 5, 6]);
export const diasTexto = (n) => (n ? `${n} ${Number(n) === 1 ? 'dia' : 'dias'} por semana` : '');

// `lead` e `cliente`: 'sempre' não tem chave, null não se aplica, e true ou
// false é a sugestão. `chave` é o campo no formulário do cadastro
// (`readClientRegistration`).
export const GRUPOS_DO_CADASTRO = Object.freeze([
  {
    id: 'vender',
    nome: 'Para vender',
    ajuda: 'O lead responde na primeira conversa.',
    campos: [
      { id: 'nome', nome: 'Nome', chave: 'name', lead: 'sempre', cliente: 'sempre' },
      { id: 'whatsapp', nome: 'WhatsApp', ajuda: 'No menor de idade, o do responsável', chave: 'whatsapp', lead: 'sempre', cliente: 'sempre' },
      { id: 'origem', nome: 'Origem', ajuda: 'Como conheceu a academia', chave: 'source', lead: true, cliente: true },
      { id: 'objetivo', nome: 'Objetivo', ajuda: 'O campo que hoje se chama Dor', chave: 'dor', lead: true, cliente: true },
      { id: 'modalidade', nome: 'Modalidade', ajuda: 'Na matrícula, vem do plano quando ele tem uma só', chave: 'modalidade', lead: true, cliente: true },
      { id: 'horario', nome: 'Melhor horário', ajuda: 'Manhã, tarde, noite ou varia', chave: 'melhorHorario', lead: true, cliente: true },
    ],
  },
  {
    id: 'matricular',
    nome: 'Para matricular',
    ajuda: 'O contrato, a nota fiscal e o aplicativo usam estes dados.',
    campos: [
      { id: 'cpf', nome: 'CPF', ajuda: 'No menor de idade, pode ser o do responsável', chave: 'cpf', lead: false, cliente: true },
      { id: 'nascimento', nome: 'Data de nascimento', chave: 'birthDate', lead: false, cliente: true },
      { id: 'sexo', nome: 'Sexo', chave: 'sexo', lead: false, cliente: true },
      { id: 'email', nome: 'E-mail', chave: 'email', lead: false, cliente: true },
      { id: 'cep', nome: 'CEP', ajuda: 'Preenche a rua, o bairro e a cidade sozinho', chave: 'cep', lead: false, cliente: true },
      { id: 'rua', nome: 'Rua', chave: 'street', lead: false, cliente: true },
      { id: 'numero', nome: 'Número', chave: 'number', lead: false, cliente: true },
      { id: 'complemento', nome: 'Complemento', ajuda: 'Apartamento, bloco ou casa', chave: 'complement', lead: false, cliente: false },
      { id: 'bairro', nome: 'Bairro', chave: 'neighborhood', lead: false, cliente: true },
    ],
  },
  {
    id: 'acompanhar',
    nome: 'Para acompanhar o aluno',
    ajuda: 'Mostra quem cuida dele e se ele está vindo o combinado.',
    campos: [
      { id: 'professor', nome: 'Professor', chave: 'professorId', lead: null, cliente: true },
      { id: 'dias', nome: 'Dias por semana', ajuda: 'De 1 a 6, o combinado na matrícula', chave: 'diasSemana', lead: null, cliente: true },
    ],
  },
]);

export const CAMPOS_DO_CADASTRO = Object.freeze(GRUPOS_DO_CADASTRO.flatMap((g) => g.campos));
export const campoDoCadastro = (id) => CAMPOS_DO_CADASTRO.find((c) => c.id === id) ?? null;
export const ENDERECO = Object.freeze(['cep', 'rua', 'numero', 'complemento', 'bairro']);

const PESSOAS = ['lead', 'cliente'];
const temChave = (c, quem) => typeof c?.[quem] === 'boolean';

export const SUGESTAO = Object.freeze(Object.fromEntries(PESSOAS.map((quem) => [
  quem,
  Object.freeze(Object.fromEntries(CAMPOS_DO_CADASTRO.filter((c) => temChave(c, quem)).map((c) => [c.id, c[quem]]))),
])));

// O que o Novo lead já pedia antes desta tela. A matrícula não pedia nada da
// pessoa. É o que vale no campo sem marca gravada: a lista sugerida só entra
// quando alguém a escolhe, para a equipe não ser travada de surpresa.
const SEMPRE_PEDIU = Object.freeze({ lead: ['origem', 'objetivo'], cliente: [] });

export function configDoCadastro(dados) {
  const out = {};
  for (const quem of PESSOAS) {
    out[quem] = Object.fromEntries(Object.keys(SUGESTAO[quem]).map((id) => {
      const gravado = dados?.[quem]?.[id];
      return [id, typeof gravado === 'boolean' ? gravado : SEMPRE_PEDIU[quem].includes(id)];
    }));
  }
  return out;
}

export const igualASugestao = (config) => PESSOAS.every((quem) => (
  Object.entries(SUGESTAO[quem]).every(([id, padrao]) => config?.[quem]?.[id] === padrao)
));

// 'sempre', true, false ou null (não se aplica), para desenhar a tabela.
export const marcaDoCampo = (config, quem, campo) => (temChave(campo, quem) ? config?.[quem]?.[campo.id] === true : campo?.[quem] ?? null);

export const quantosPede = (config, quem) => (
  CAMPOS_DO_CADASTRO.filter((c) => marcaDoCampo(config, quem, c)).length
);

export function pede(config, quem, id) {
  const campo = campoDoCadastro(id);
  if (!campo) return false;
  if (campo[quem] === 'sempre') return true;
  return marcaDoCampo(config, quem, campo) === true;
}

export const idsPedidos = (config, quem) => CAMPOS_DO_CADASTRO.filter((c) => pede(config, quem, c.id)).map((c) => c.id);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
const texto = (v) => String(v ?? '').trim();

function diaExiste(dia) {
  if (!DIA_RE.test(dia)) return false;
  const [a, m, d] = dia.split('-').map(Number);
  const data = new Date(Date.UTC(a, m - 1, d));
  return a >= 1900 && data.getUTCMonth() === m - 1 && data.getUTCDate() === d;
}

// O que falta num campo, em frase, ou null. `form` é o do cadastro e `hoje` é
// 'AAAA-MM-DD'.
export function problemaDoCampo(id, form = {}, hoje = '') {
  const campo = campoDoCadastro(id);
  if (!campo) return null;
  const v = texto(form[campo.chave]);
  switch (id) {
    case 'nome': return v ? null : 'Falta o nome.';
    case 'whatsapp':
      if (hasPhone(form.whatsapp) || (form.isMinor && hasPhone(form.guardianPhone))) return null;
      return 'Falta o WhatsApp.';
    case 'origem': return v ? null : 'Escolha a origem.';
    case 'objetivo': return v ? null : 'Escolha o objetivo.';
    case 'modalidade': return v ? null : 'Escolha a modalidade.';
    case 'horario': return HORARIOS.some((h) => h.id === v) ? null : 'Escolha o melhor horário.';
    case 'cpf':
      if (v) return isValidCpf(v) ? null : 'Confira o CPF.';
      if (form.isMinor && isValidCpf(texto(form.guardianCpf))) return null;
      return form.isMinor ? 'Falta o CPF do aluno ou do responsável.' : 'Falta o CPF.';
    case 'nascimento':
      if (!v) return 'Falta a data de nascimento.';
      return diaExiste(v) && (!hoje || v <= hoje) ? null : 'Confira a data de nascimento.';
    case 'sexo': return v ? null : 'Escolha o sexo.';
    case 'email':
      if (!v) return 'Falta o e-mail.';
      return EMAIL_RE.test(v) ? null : 'Confira o e-mail.';
    case 'cep':
      if (!v) return 'Falta o CEP.';
      return isCepComplete(v) ? null : 'O CEP tem 8 números.';
    case 'rua': return v ? null : 'Falta a rua.';
    case 'numero': return v ? null : 'Falta o número. Sem número, escreva S/N.';
    case 'complemento': return v ? null : 'Falta o complemento.';
    case 'bairro': return v ? null : 'Falta o bairro.';
    case 'professor': return v ? null : 'Escolha o professor.';
    case 'dias': {
      const n = Number(v);
      return v && Number.isInteger(n) && n >= DIAS_MIN && n <= DIAS_MAX ? null : 'Escolha os dias por semana.';
    }
    default: return null;
  }
}

// O catálogo vazio não trava: a academia sem origem cadastrada não teria como
// responder. `catalogos` leva { origem, objetivo, modalidade, professor }.
const CATALOGOS = ['origem', 'objetivo', 'modalidade', 'professor'];
export const semOpcao = (id, catalogos) => CATALOGOS.includes(id) && !!catalogos && (catalogos[id]?.length ?? 0) === 0;

// Os campos obrigatórios que ainda faltam, na ordem da tela. Com a configuração
// ainda não lida (`pronta: false`, e no Stronilead, que não a tem), nada falta.
export function faltaNoCadastro(config, quem, form, { hoje = '', catalogos = null } = {}) {
  if (!config || config.pronta === false) return [];
  return CAMPOS_DO_CADASTRO.filter((c) => (
    pede(config, quem, c.id) && !semOpcao(c.id, catalogos) && problemaDoCampo(c.id, form, hoje)
  ));
}

// ---- Matrícula e renovação ----

// Pedindo um pedaço do endereço, vêm todos: o CEP preenche os outros. O que
// ninguém marcou aparece como opcional.
const comEnderecoInteiro = (ids) => {
  const temEndereco = ids.some((id) => ENDERECO.includes(id));
  return CAMPOS_DO_CADASTRO.map((c) => c.id).filter((id) => ids.includes(id) || (temEndereco && ENDERECO.includes(id)));
};

// O que o passo "Dados da pessoa" do Novo lead pergunta. Origem, objetivo,
// modalidade e horário têm passo próprio lá.
const DO_PASSO_DADOS = GRUPOS_DO_CADASTRO.find((g) => g.id === 'matricular').campos.map((c) => c.id);
export const perguntasDoNovoLead = (config) => comEnderecoInteiro(DO_PASSO_DADOS.filter((id) => pede(config, 'lead', id)));

// O que o passo "Dados do aluno" pergunta: só o que falta no cadastro gravado.
// Nome e WhatsApp ficam com a ficha. Faltando um pedaço do endereço, vem o
// endereço inteiro, porque o CEP preenche os outros. A modalidade não aparece
// quando o plano tem uma só (`modalidadeDoPlano`).
export function perguntasDaMatricula(config, form, { hoje = '', catalogos = null, modalidadeDoPlano = '' } = {}) {
  const faltam = faltaNoCadastro(config, 'cliente', form, { hoje, catalogos })
    .map((c) => c.id)
    .filter((id) => id !== 'nome' && id !== 'whatsapp' && !(id === 'modalidade' && modalidadeDoPlano));
  return comEnderecoInteiro(faltam);
}

// A ordem em que o CamposObrigatorios desenha as perguntas.
const ORDEM_NA_TELA = ['cpf', 'nascimento', 'email', 'sexo', ...ENDERECO, 'origem', 'objetivo', 'modalidade', 'horario', 'professor', 'dias'];

// O primeiro problema das perguntas, de cima para baixo na tela, ou null. O
// complemento que ninguém marcou é opcional mesmo aparecendo junto do endereço.
export function problemaDasPerguntas(config, quem, ids, form, hoje) {
  for (const id of ORDEM_NA_TELA.filter((i) => ids.includes(i))) {
    if (!pede(config, quem, id)) continue;
    const problema = problemaDoCampo(id, form, hoje);
    if (problema) return { id, problema };
  }
  return null;
}

// O que a ficha diz: os obrigatórios que faltam e quais deles se preenchem no
// Contexto comercial, e não na aba Cadastro. Só avisa: quem já está cadastrado
// nunca é travado. Null quando não falta nada.
const DO_CONTEXTO = ['origem', 'objetivo', 'modalidade', 'professor'];
export function avisoDaFicha(config, quem, form, opcoes) {
  const faltam = faltaNoCadastro(config, quem, form, opcoes);
  if (!faltam.length) return null;
  const fora = faltam.filter((c) => DO_CONTEXTO.includes(c.id));
  return {
    texto: `${faltam.length === 1 ? 'Falta o obrigatório' : 'Faltam os obrigatórios'}: ${listaDeCampos(faltam)}.`,
    onde: fora.length ? `${listaDeCampos(fora)} ${fora.length === 1 ? 'se preenche' : 'se preenchem'} no Contexto comercial, na Linha do tempo.` : '',
  };
}

// "CPF, rua e número", para a ficha.
export function listaDeCampos(campos) {
  const nomes = campos.map((c, i) => (i === 0 || c.id === 'cpf' || c.id === 'cep' ? c.nome : c.nome.charAt(0).toLowerCase() + c.nome.slice(1)));
  if (nomes.length < 2) return nomes.join('');
  return `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`;
}
