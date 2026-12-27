// As regras puras do aviso ao STRONIX Coach: quando uma gravação de lead
// interessa ao Coach e quando a academia tem o Coach ligado. Sem pacote, para o
// teste rodar direto (functions/test). O gatilho mora no index.js.
// Pedido do Johnny (11/12/2026): o cliente novo do Gestão chega ao Coach na hora.

// Os campos do lead que o coach-alunos lê (api/_coachAlunos.js: alunoDe, contactOf,
// deriveLeadContractStatus). Mudou o alunoDe, mude esta lista e o teste.
export const CAMPOS_DO_COACH = Object.freeze([
  'name', 'cpf', 'cpfDigits', 'email', 'whatsapp', 'isMinor', 'guardian', 'birthDate', 'sexo',
  'photoUrl', 'professorId', 'lifecycleBucket',
]);
// O resumo do contrato no lead: currentContract*, inUseContract* e currentPlan*.
export const PREFIXOS_DO_COACH = Object.freeze(['currentContract', 'inUseContract', 'currentPlan']);

const doCoach = (k) => CAMPOS_DO_COACH.includes(k) || PREFIXOS_DO_COACH.some((p) => k.startsWith(p));
const ehCliente = (d) => d?.lifecycleBucket === 'cliente';
const ehData = (v) => v instanceof Date;
const ehCarimbo = (v) => v && typeof v === 'object' && typeof v.toMillis === 'function'
  && typeof v.seconds === 'number' && typeof v.nanoseconds === 'number';

// Igualdade de valor do Firestore: carimbo, data, lista e mapa, por dentro.
export function iguais(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (ehCarimbo(a) || ehCarimbo(b)) {
    return ehCarimbo(a) && ehCarimbo(b) && a.seconds === b.seconds && a.nanoseconds === b.nanoseconds;
  }
  if (ehData(a) || ehData(b)) return ehData(a) && ehData(b) && a.getTime() === b.getTime();
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => iguais(x, b[i]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && iguais(a[k], b[k]));
  }
  return false;
}

// A gravação muda o que o Coach mostra? antes e depois são os dados do lead
// (null quando o documento não existia ou foi apagado). Lead que não era nem
// ficou cliente não interessa: o Coach só recebe clientes.
export function mudouParaOCoach(antes, depois) {
  if (!ehCliente(antes) && !ehCliente(depois)) return false;
  if (!antes || !depois) return true;
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)].filter(doCoach));
  for (const k of chaves) if (!iguais(antes[k], depois[k])) return true;
  return false;
}

// As coleções da agenda que o professor vê no Coach (api/_coachSemana.js): as
// aulas gravadas, os horários fixos, a grade e as aulas experimentais.
export const COLECOES_DA_AGENDA = Object.freeze({
  avisarAulas: 'stronix_agenda_aulas',
  avisarFixos: 'stronix_agenda_fixos',
  avisarGrades: 'stronix_grades',
  avisarExperimentais: 'stronix_aulas',
});
const CARIMBOS = new Set(['atualizadoEm', 'updatedAt', 'atualizadoPorId']);

// A gravação muda a agenda? Regravar o mesmo documento só com o carimbo novo não.
export function mudouAAgenda(antes, depois) {
  if (!antes || !depois) return Boolean(antes || depois);
  return [...new Set([...Object.keys(antes), ...Object.keys(depois)])]
    .some((k) => !CARIMBOS.has(k) && !iguais(antes[k], depois[k]));
}

// A academia tem o Coach ligado: o Stronix 2.0 (módulo faltosos) e a chave da
// ponte sem revogar. É só para poupar chamadas: o Coach confere de novo.
export function coachLigado(tenant) {
  const coach = tenant?.integrations?.coach;
  const modulos = Array.isArray(tenant?.modules) ? tenant.modules : [];
  return Boolean(coach?.keyHash) && !coach.revokedAt && modulos.includes('faltosos');
}

// O Firebase tenta o aviso de novo (retry) só quando adianta: Coach fora do ar,
// tempo esgotado (status 0) ou 5xx. 4xx é recusa que não muda com outra tentativa.
export const deveTentarDeNovo = (status) => status === 0 || status >= 500;
