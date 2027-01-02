// O passo "Dados do aluno" de quem lança o contrato (Cadastro obrigatório, só na
// STRONIX Gestão). Aqui moram as contas: o que vai para o lead no mesmo lote da
// venda e o que o contrato para assinar deixa de pedir. Quais campos se pergunta
// sai de cadastroObrigatorio.js. Puro: a gravação é do commitMatricula.
import { birthMonthDayOf } from './aniversario.js';
import { isValidCpf } from './brazilLookups.js';
import { campoDoCadastro, ENDERECO, pede, perguntasDaMatricula } from './cadastroObrigatorio.js';
import { readClientRegistration } from './clientRegistration.js';
import { enderecoTexto } from './contratoModelos/campos.js';
import { fromDateInputValue } from './dates.js';
import { buildLeadSearchFields } from './leadDerived.js';
import { planModalityIds, planModalityNames } from './planos.js';
import { professorChangePatch, SEM_PROFESSOR, semProfessorPatch } from './professorHistory.js';

const str = (v) => String(v ?? '').trim();

// Os professores que dão a modalidade do plano. Se nenhum dá, todos os ativos:
// a pergunta não pode ficar sem resposta.
export function professoresDoPlano(professores, plano) {
  const ativos = (professores || []).filter((p) => p.ativo !== false);
  const ids = planModalityIds(plano);
  const doPlano = ativos.filter((p) => (p.modalidadeIds || []).some((id) => ids.includes(id)));
  return doPlano.length ? doPlano : ativos;
}

// Tudo o que o passo precisa para se desenhar. `respostas` é o que a pessoa já
// respondeu na gaveta, por cima do cadastro gravado.
export function passoDosDados({ config, lead, plano, modalities, professores, sources, dores, respostas = {}, hoje }) {
  const gravado = readClientRegistration(lead || {});
  const nomes = planModalityNames(plano, modalities);
  const modalidadeDoPlano = nomes.length === 1 ? nomes[0] : '';
  const doPlano = professoresDoPlano(professores, plano);
  const catalogos = {
    origem: (sources || []).map((s) => s.name),
    objetivo: (dores || []).map((d) => d.name),
    modalidade: nomes.length ? nomes : (modalities || []).map((m) => m.name),
    // Sem professor cadastrado a lista fica vazia, e o campo não é pedido.
    professor: doPlano.length
      ? [{ valor: SEM_PROFESSOR, nome: 'Sem professor' }, ...doPlano.map((p) => ({ valor: p.id, nome: p.nome }))] : [],
  };
  const ids = perguntasDaMatricula(config, gravado, { hoje, catalogos, modalidadeDoPlano });
  // O professor da aula experimental é a sugestão: é ele que a venda já
  // carimbava no aluno.
  const daAula = lead?.appointmentProfessorId;
  const sugerido = ids.includes('professor') && doPlano.some((p) => p.id === daAula) ? { [campoDoCadastro('professor').chave]: daAula } : {};
  const form = { ...gravado, ...sugerido, ...respostas };
  // Trocar de plano pode tirar da lista a modalidade ou o professor escolhido.
  if (ids.includes('modalidade') && !catalogos.modalidade.includes(form.modalidade)) form.modalidade = '';
  if (ids.includes('professor') && !catalogos.professor.some((o) => o.valor === form.professorId)) form.professorId = '';
  return { ids, form, catalogos, modalidadeDoPlano };
}

// O que muda no lead, só com os campos perguntados. A modalidade do plano entra
// sozinha quando é obrigatória e o cadastro está sem.
export function patchDosDados({ config, lead, ids, form, professores, modalidadeDoPlano = '', agora = new Date() }) {
  const patch = {};
  const tem = (id) => ids.includes(id);
  if (tem('cpf')) {
    if (isValidCpf(form.cpf)) {
      const { cpfDigits } = buildLeadSearchFields({ name: lead?.name, whatsapp: lead?.whatsapp, cpf: str(form.cpf) });
      Object.assign(patch, { cpf: str(form.cpf), cpfDigits });
    }
    if (form.isMinor && isValidCpf(form.guardianCpf)) patch.guardianCpf = str(form.guardianCpf);
  }
  if (tem('nascimento') && form.birthDate) {
    patch.birthDate = fromDateInputValue(form.birthDate);
    patch.birthMonthDay = birthMonthDayOf(form.birthDate);
  }
  if (tem('sexo') && form.sexo) patch.sexo = form.sexo;
  if (tem('email') && str(form.email)) patch.email = str(form.email);
  if (ids.some((id) => ENDERECO.includes(id))) {
    patch.address = Object.fromEntries(['cep', 'street', 'number', 'complement', 'neighborhood', 'city', 'state'].map((k) => [k, str(form[k])]));
  }
  if (tem('origem') && form.source) patch.source = form.source;
  if (tem('objetivo') && form.dor) patch.dor = form.dor;
  if (tem('modalidade') && form.modalidade) patch.modalidade = form.modalidade;
  else if (modalidadeDoPlano && pede(config, 'cliente', 'modalidade') && !str(lead?.modalidade)) patch.modalidade = modalidadeDoPlano;
  if (tem('professor') && form.professorId === SEM_PROFESSOR) Object.assign(patch, semProfessorPatch(lead, agora));
  else if (tem('professor') && form.professorId) {
    const nome = (professores || []).find((p) => p.id === form.professorId)?.nome;
    Object.assign(patch, professorChangePatch(lead, form.professorId, nome, agora));
  }
  return patch;
}

// O passo "Contrato para assinar" lê o cadastro gravado, de antes destas
// respostas. A venda grava antes de mandar o contrato, então o que já foi
// respondido aqui não se pergunta de novo lá.
export function previaComDados(previa, ids, form) {
  if (!previa?.modelo || !ids.length) return previa;
  const tem = (id) => ids.includes(id);
  const respondido = {
    'aluno.cpf': tem('cpf') && isValidCpf(form.cpf),
    'responsavel.cpf': tem('cpf') && isValidCpf(form.guardianCpf),
    'aluno.nascimento': tem('nascimento') && Boolean(form.birthDate),
    'aluno.email': tem('email') && Boolean(str(form.email)),
    'aluno.endereco': tem('rua') && Boolean(enderecoTexto(form)),
  };
  return {
    ...previa,
    faltam: { ...previa.faltam, cadastro: (previa.faltam?.cadastro || []).filter((k) => !respondido[k]) },
    canais: respondido['aluno.email'] && !previa.canais?.email?.pode
      ? { ...previa.canais, email: { ...previa.canais?.email, pode: true, para: str(form.email) } } : previa.canais,
  };
}
