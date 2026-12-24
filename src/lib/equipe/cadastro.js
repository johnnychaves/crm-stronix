// Regras da gaveta "Cadastrar pessoa" (spec 2026-11-26-cadastro-da-equipe,
// "Cadastrar pessoa, na gaveta"). Puro de propósito, e só importa ./ficha.js,
// para poder ser lido pela api/. O equipeImports.test.js trava isso.
import { EMAIL_RE, FUNCOES, MOV, digitos, hojeIso, isDia, isVinculo, nomeLimpo, novaMovimentacao, so } from './ficha.js';

export const PASSOS = Object.freeze(['funcao', 'quem', 'modalidades', 'vinculo', 'acesso']);
// Sem o Stronix 2.0, o professor não entra no app e não tem vínculo: é só o
// cadastro com o nome e as modalidades, para aparecer no Agendar (Johnny,
// 10/12/2026: "É apenas cadastro normal sem vínculo").
export const soCadastro = (form, professorEnabled) => !professorEnabled && form?.funcao === 'professor';
export const passosDe = (form, professorEnabled = true) => (soCadastro(form, professorEnabled)
  ? ['funcao', 'quem', 'modalidades']
  : PASSOS.filter((p) => p !== 'modalidades' || form?.funcao === 'professor'));

export const formVazio = (agora = new Date()) => ({
  funcao: '', perfilId: '', daAula: null, nome: '', celular: '', email: '', modalidadeIds: [], tratamento: '', vinculo: '', admissao: hojeIso(agora), acesso: '',
});

// A função na equipe que o perfil de acesso dá (perfis livres, PR 2): o Gestor
// é gestor e o perfil que atende leads é consultor. No perfil que não atende, a
// pessoa é professor quando dá aula e consultor quando não dá; `daAula` null é
// a pergunta sem resposta, e só o perfil Professor já nasce dando aula.
// `perfis` é a lista da academia.
export function funcaoDoPerfil(perfilId, perfis, daAula = null) {
  if (perfilId === 'gestor') return 'gestor';
  const p = (perfis || []).find((x) => x.id === perfilId);
  if (!p) return '';
  if (p.atende !== false) return 'consultor';
  const aula = daAula ?? (p.id === 'professor' ? true : null);
  if (aula === null) return '';
  return aula ? 'professor' : 'consultor';
}

// O perfil que não atende leads pergunta se a pessoa dá aula, menos o
// Professor, que dá.
export const perguntaDaAula = (perfilId, perfis) => {
  const p = (perfis || []).find((x) => x.id === perfilId);
  return Boolean(p) && p.atende === false && p.id !== 'professor';
};

// Gestor entra só por convite, para a senha ser dele desde o começo. Consultor
// trabalha no app, então precisa de acesso. Professor pode ficar sem acesso, e
// sem o módulo Stronix 2.0 ele só existe sem acesso, como antes.
export function modosDeAcesso(funcao, professorEnabled) {
  if (funcao === 'gestor') return ['convite'];
  if (funcao === 'professor') return professorEnabled ? ['convite', 'senha', 'sem'] : ['sem'];
  return ['convite', 'senha'];
}

// O que falta no passo, em uma frase, ou null. O nome, o celular e o e-mail
// seguem as travas do bloco Dados da ficha (patchDoBloco), para a gaveta não
// criar o que a ficha depois recusa. `professores` é o catálogo, para não
// nascer um segundo professor com o mesmo nome; `logins`, os e-mails dos logins
// da equipe, para o e-mail não ser o login de outra pessoa.
export function faltaNoPasso(passo, form, { professorEnabled = false, agora = new Date(), professores = [], logins = [] } = {}) {
  // Com o Stronix 2.0 (professorEnabled), o passo escolhe o perfil de acesso, e
  // a função vem dele (funcaoDoPerfil). Ninguém entra na equipe sem perfil.
  if (passo === 'funcao') {
    if (professorEnabled) {
      if (!form.perfilId) return 'Escolha o perfil.';
      return FUNCOES.includes(form.funcao) ? null : 'Diga se a pessoa dá aula.';
    }
    return FUNCOES.includes(form.funcao) ? null : 'Escolha a função.';
  }
  if (passo === 'quem') {
    const nome = nomeLimpo(form.nome);
    if (!nome) return 'Escreva o nome completo.';
    if (nome.length > 120) return 'O nome passa de 120 letras.';
    if (form.funcao === 'professor' && (professores || []).some((p) => nomeLimpo(p?.nome).toLowerCase() === nome.toLowerCase())) {
      return `Já existe um professor com o nome "${nome}".`;
    }
    // Sem o Stronix 2.0 o professor é só o nome: celular e e-mail nem aparecem.
    if (soCadastro(form, professorEnabled)) return null;
    const cel = digitos(form.celular);
    if (cel && (cel.length < 10 || cel.length > 11)) return 'Celular com DDD, 10 ou 11 números.';
    const email = so(form.email);
    if (!email && form.funcao !== 'professor') return 'Escreva o e-mail, que vira o login.';
    if (email && !EMAIL_RE.test(email)) return 'E-mail inválido.';
    if (email && (logins || []).some((l) => so(l).toLowerCase() === email.toLowerCase())) return 'Esse e-mail já é login de alguém da equipe.';
    return null;
  }
  if (passo === 'modalidades') return (form.modalidadeIds || []).length ? null : 'Escolha pelo menos uma modalidade.';
  if (passo === 'vinculo') {
    if (!isVinculo(form.vinculo)) return 'Escolha o vínculo.';
    if (!isDia(form.admissao)) return 'Escolha a data da admissão.';
    if (form.admissao > hojeIso(agora)) return 'A admissão precisa ser hoje ou antes.';
    return null;
  }
  if (passo === 'acesso') {
    if (!modosDeAcesso(form.funcao, professorEnabled).includes(form.acesso)) return 'Escolha como a pessoa entra.';
    if (form.acesso !== 'sem' && !so(form.email)) return 'Para o acesso, volte ao passo Quem é e escreva o e-mail.';
    return null;
  }
  return null;
}

// O documento da ficha nova, sem os carimbos, que ficam com quem grava. O
// e-mail digitado é o pessoal e também o do login. Sem vínculo (o professor
// sem o Stronix 2.0), a ficha nasce sem vínculo e sem admissão.
export function fichaNova(form, { autor = null, agora = new Date(), professorId = null } = {}) {
  const comVinculo = isVinculo(form.vinculo);
  return {
    nome: nomeLimpo(form.nome),
    celular: digitos(form.celular),
    emailPessoal: so(form.email).toLowerCase(),
    funcao: form.funcao,
    vinculo: comVinculo ? form.vinculo : null,
    cref: null,
    status: 'ativo',
    userId: null,
    professorId: professorId ?? null,
    movimentacoes: comVinculo ? [novaMovimentacao({ tipo: MOV.ADMISSAO, data: form.admissao, vinculo: form.vinculo, autor, agora })] : [],
  };
}
