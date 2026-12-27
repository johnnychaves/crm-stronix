// Regra pura do cadastro completo do cliente. Mapeia form <-> documento do lead
// e calcula o medidor de completude. Mantém a aba Cadastro da ficha fina e
// testável (padrão do repo: regra em lib + teste). A aba grava por seção, pelo
// cadastroSections.js, que passa por este montador e descarta o que não é da
// seção: nunca grave o patch inteiro a partir da ficha.
import { fromDateInputValue, toDateInputValue } from './dates.js';
import { buildLeadSearchFields, buildGuardianPatch, sameContactPhone } from './leadDerived.js';
import { formatCPF, formatPhone } from './masks.js';
import { professorNameById } from './professores.js';
import { adultSince, guardianIssue, hasPhone, isMinorNow, turnedAdult } from './guardian.js';
import { birthMonthDayOf } from './aniversario.js';

export const MARITAL_STATUS_OPTIONS = [
  'Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Viúvo(a)', 'Outro',
];

const str = (v) => String(v ?? '').trim();
const nullify = (v) => (str(v) ? str(v) : null);

// Monta o mapa se pelo menos um subcampo tiver valor; senão null.
const mapOrNull = (obj) => (Object.values(obj).some((v) => str(v)) ? obj : null);

// lead (documento) -> form do cadastro.
export function readClientRegistration(lead = {}, now = new Date()) {
  const a = lead.address || {};
  const e = lead.emergencyContact || {};
  const g = lead.guardian || {};
  const minor = isMinorNow(lead, now);
  return {
    name: lead.name || '',
    whatsapp: formatPhone(lead.whatsapp || ''),
    cpf: lead.cpf ? formatCPF(lead.cpf) : '',
    rg: lead.rg || '',
    birthDate: toDateInputValue(lead.birthDate),
    sexo: lead.sexo || '',
    email: lead.email || '',
    dor: lead.dor || '',
    modalidade: lead.modalidade || '',
    isMinor: minor,
    // Estado da chave ao abrir: desligar uma chave que estava ligada passa a
    // exigir o WhatsApp do lead.
    minorAtOpen: minor,
    // Data em que fez 18 anos ('yyyy-mm-dd'), só para quem tinha a chave
    // ligada e já passou da idade. A tela mostra a nota com ela.
    adultSince: turnedAdult(lead, now) ? toDateInputValue(adultSince(lead.birthDate)) : '',
    guardianName: g.name || '',
    guardianPhone: formatPhone(g.phone || ''),
    guardianRelation: g.relationship || '',
    guardianLeadId: g.leadId || '',
    // O CPF do responsável fica fora do mapa `guardian` (o contrato para
    // assinar confere por ele), no campo `guardianCpf` do lead.
    guardianCpf: lead.guardianCpf ? formatCPF(lead.guardianCpf) : '',
    cep: a.cep || '', street: a.street || '', number: a.number || '',
    complement: a.complement || '', neighborhood: a.neighborhood || '',
    city: a.city || '', state: a.state || '',
    emgName: e.name || '', emgPhone: formatPhone(e.phone || ''), emgRelation: e.relationship || '',
    maritalStatus: lead.maritalStatus || '',
    profession: lead.profession || '',
    melhorHorario: lead.melhorHorario || '',
    diasSemana: lead.diasSemana || '',
    source: lead.source || '',
    consultantId: lead.consultantId || '',
    professorId: lead.professorId || '',
    observation: lead.observation || '',
    tags: lead.tags || [],
  };
}

// form do cadastro -> patch para updateDoc no documento do lead.
export function buildClientRegistrationPatch(form, { usersList, professores } = {}) {
  const patch = {
    name: str(form.name),
    whatsapp: str(form.whatsapp),
    cpf: nullify(form.cpf),
    rg: nullify(form.rg),
    birthDate: fromDateInputValue(form.birthDate),
    birthMonthDay: birthMonthDayOf(form.birthDate),
    sexo: nullify(form.sexo),
    email: nullify(form.email),
    dor: nullify(form.dor),
    modalidade: nullify(form.modalidade),
    maritalStatus: nullify(form.maritalStatus),
    profession: nullify(form.profession),
    melhorHorario: nullify(form.melhorHorario),
    diasSemana: Number(form.diasSemana) || null,
    source: str(form.source),
    // Professor responsável (catálogo). Sem trava de admin: é referência, não permissão.
    professorId: form.professorId || null,
    professorName: form.professorId ? professorNameById(professores, form.professorId) : null,
    observation: str(form.observation),
    tags: Array.isArray(form.tags) ? form.tags : [],
    address: mapOrNull({
      cep: str(form.cep), street: str(form.street), number: str(form.number),
      complement: str(form.complement), neighborhood: str(form.neighborhood),
      city: str(form.city), state: str(form.state),
    }),
    emergencyContact: mapOrNull({
      name: str(form.emgName), phone: str(form.emgPhone), relationship: str(form.emgRelation),
    }),
    // Dual-write: campos de busca recomputados a partir do que será gravado.
    ...buildLeadSearchFields({ name: str(form.name), whatsapp: str(form.whatsapp), cpf: nullify(form.cpf) }),
  };
  // Responsável do menor. Quem fez 18 anos sem WhatsApp próprio segue com o
  // responsável como contato: o patch não toca no responsável, e a ficha
  // continua pedindo o número.
  const semWhatsappProprio = !hasPhone(form.whatsapp);
  if (form.isMinor || !(form.adultSince && semWhatsappProprio)) {
    Object.assign(patch, buildGuardianPatch({
      isMinor: form.isMinor,
      name: form.guardianName,
      phone: form.guardianPhone,
      relationship: form.guardianRelation,
      leadId: form.guardianLeadId,
    }));
    // Só quem lê o formulário inteiro manda o campo: sem ele, o CPF gravado fica.
    // Chave desligada apaga o CPF junto com o responsável.
    if ('guardianCpf' in form) patch.guardianCpf = form.isMinor ? nullify(form.guardianCpf) : null;
  }
  // Reatribuição de consultor: qualquer membro da equipe pode passar a bola,
  // e os três campos vão JUNTOS (consultantAuthUid é a chave de permissão e a
  // regra do Firestore exige o par id+authUid andando junto).
  if (form.consultantId) {
    const c = (usersList || []).find((u) => u.id === form.consultantId);
    if (c) {
      patch.consultantId = form.consultantId;
      patch.consultantName = c.name;
      patch.consultantAuthUid = c.authUid || null;
    }
  }
  return patch;
}

// O que impede salvar a parte do responsável na edição, ou null. Além do
// bloco (mesma regra do cadastro), desligar uma chave que estava ligada exige
// o WhatsApp do lead. Fora desse caso a edição não exige WhatsApp, para não
// travar lead importado sem telefone.
export function registrationGuardianIssue(form, now = new Date()) {
  const issue = guardianIssue({
    isMinor: form.isMinor,
    name: form.guardianName,
    phone: form.guardianPhone,
    birthDate: fromDateInputValue(form.birthDate),
    now,
  });
  if (issue) return issue;
  if (form.isMinor && sameContactPhone(form.whatsapp, form.guardianPhone)) {
    return 'Esse é o telefone do responsável. Se o aluno não tem WhatsApp próprio, deixe em branco.';
  }
  if (form.minorAtOpen && !form.isMinor && !hasPhone(form.whatsapp)) {
    return 'Para desligar Menor de idade, informe o WhatsApp do lead.';
  }
  return null;
}

// Troca de responsável: compara o dono ATUAL do lead com o que o patch vai
// gravar. Devolve null quando ninguém mudou de mão, e é o que decide se o
// salvamento deixa rastro (nota na linha do tempo + carimbo pro sino).
export function ownerChangeFor(lead = {}, patch = {}) {
  const to = patch.consultantId || null;
  if (!to || to === (lead.consultantId || null)) return null;
  return {
    fromId: lead.consultantId || null,
    fromName: lead.consultantName || 'sem responsável',
    toId: to,
    toName: patch.consultantName || 'consultor',
  };
}

// Texto da nota. Sem as palavras de contrato (matrícula/renovação/plano), que a
// timeline usa para classificar evento de contrato.
export const ownerChangeNote = (change) =>
  `Responsável alterado de [${change.fromName}] para [${change.toName}].`;

// As onze conferências do medidor de completude do cadastro (0..100). Endereço
// e emergência contam como uma cada, quando têm o essencial. Nome e WhatsApp
// entram na conta mas não têm rótulo: são obrigatórios no cadastro do lead, e a
// aba Cadastro não os oferece como "o que falta". Os outros nove têm rótulo
// (como a frase "Falta CPF"), a seção da aba onde se preenchem e o campo do
// formulário onde o cursor cai. Endereço e emergência são um grupo (`fields`):
// o atalho leva ao primeiro campo vazio dele, e o primeiro do grupo é o `field`.
const has = (v) => !!str(v);
export const COMPLETENESS_ITEMS = Object.freeze([
  { id: 'name', ok: (f) => has(f.name) },
  { id: 'whatsapp', ok: (f) => has(f.whatsapp) },
  { id: 'cpf', label: 'CPF', section: 'identidade', field: 'cpf', ok: (f) => has(f.cpf) },
  { id: 'rg', label: 'RG', section: 'identidade', field: 'rg', ok: (f) => has(f.rg) },
  { id: 'birthDate', label: 'data de nascimento', section: 'identidade', field: 'birthDate', ok: (f) => has(f.birthDate) },
  { id: 'sexo', label: 'sexo', section: 'identidade', field: 'sexo', ok: (f) => has(f.sexo) },
  { id: 'email', label: 'e-mail', section: 'identidade', field: 'email', ok: (f) => has(f.email) },
  { id: 'address', label: 'endereço', section: 'endereco', field: 'street', fields: ['street', 'number', 'city'], ok: (f) => has(f.street) && has(f.number) && has(f.city) },
  { id: 'emergency', label: 'contato de emergência', section: 'emergencia', field: 'emgName', fields: ['emgName', 'emgPhone'], ok: (f) => has(f.emgName) && has(f.emgPhone) },
  { id: 'maritalStatus', label: 'estado civil', section: 'pessoais', field: 'maritalStatus', ok: (f) => has(f.maritalStatus) },
  { id: 'profession', label: 'profissão', section: 'pessoais', field: 'profession', ok: (f) => has(f.profession) },
]);

export function computeCompleteness(form = {}) {
  const total = COMPLETENESS_ITEMS.length;
  const filled = COMPLETENESS_ITEMS.filter((item) => item.ok(form)).length;
  return Math.round((filled / total) * 100);
}
