// A semana da equipe no STRONIX Coach, na forma que vai pela ponte: as turmas
// (com o passe livre fora, porque turma é de aluno) e as aulas experimentais com
// o passe livre de cada pessoa. Conta pura: nada de Firestore aqui. Os dias são
// os de Brasília, porque a api/ roda em UTC (o visitante.js, do navegador, usa o
// dia do computador). Desenho aprovado pelo Johnny em 27/12/2026:
// https://claude.ai/artifact/XD3o2nyiEwFuaV6tS2v29c
import { horaDeBrasilia } from './_horarioDeBrasilia.js';
import { diaValido, diasEntre, hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { AULA_STATUS, isAulaRecord, professoresDoRegistro } from '../src/lib/aulas.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { FREEPASS_KINDS, FREEPASS_STATUS } from '../src/lib/visitante.js';

const lista = (v) => (Array.isArray(v) ? v : []);
const texto = (v) => String(v ?? '').trim() || null;
const dobrado = (v) => String(v ?? '').trim().toLocaleLowerCase('pt-BR');

// O registro de stronix_aulas não guarda duração: vale 1 hora (horariosExp.js).
export const DURACAO_EXPERIMENTAL = 60;

const diaDe = (valor) => {
  const d = getSafeDateOrNull(valor);
  return d ? hojeEmBrasilia(d) : null;
};
const quando = (registro) => {
  const d = getSafeDateOrNull(registro?.scheduledFor);
  return d ? { dia: hojeEmBrasilia(d), inicio: horaDeBrasilia(d) } : null;
};

const naoCancelada = (r) => r?.status !== AULA_STATUS.CANCELLED;
const porHora = (a, b) => getSafeDateOrNull(a.scheduledFor) - getSafeDateOrNull(b.scheduledFor);

// O passe corre: não foi encerrado, o último dia não passou e a pessoa não se
// matriculou nem virou perda depois dele (a regra do activeFreepassesOf).
function corre(passe, lead, hoje) {
  if (!passe || passe.status !== FREEPASS_STATUS.CORRENDO) return false;
  if (lead?.status === 'Perda' || (passe.contractAtStart || null) !== (lead?.currentContractId || null)) return false;
  const fim = diaDe(passe.endsAt);
  return fim ? diasEntre(hoje, fim) >= 0 : passe.kind !== FREEPASS_KINDS.DIAS;
}

// O passe desta aula: o que a marcou ou, na aula avulsa, o que corre na mesma
// modalidade. Sem nenhum, null (é aula avulsa).
export function passeDaAula({ registro, lead, passes, hoje }) {
  const dela = lista(passes).filter((p) => p.leadId === registro.leadId);
  if (registro.freepassId) return dela.find((p) => p.id === registro.freepassId) ?? null;
  return dela.find((p) => dobrado(p.modalidadeName) === dobrado(registro.modality) && corre(p, lead, hoje)) ?? null;
}

// O passe como o professor lê. `aula` é o lugar desta aula entre as do passe, e
// `faltam`, as aulas depois dela (no por aulas) ou os dias até o fim (no por dias).
export function passeParaOCoach({ registro, lead, passes, registros, hoje }) {
  const passe = passeDaAula({ registro, lead, passes, hoje });
  if (!passe) return null;
  const porAulas = passe.kind === FREEPASS_KINDS.AULAS;
  const aulas = lista(registros).filter((r) => r.freepassId === passe.id && naoCancelada(r) && quando(r)).sort(porHora);
  const lugar = aulas.findIndex((r) => r.id === registro.id);
  const total = Number(passe.total) || null;
  const ate = diaDe(passe.endsAt);
  return {
    nome: texto(passe.typeName),
    modalidade: texto(passe.modalidadeName),
    tipo: porAulas ? 'aulas' : 'dias',
    total,
    aula: lugar >= 0 ? lugar + 1 : null,
    faltam: porAulas
      ? (total && lugar >= 0 ? Math.max(0, total - (lugar + 1)) : null)
      : (ate ? Math.max(0, diasEntre(hoje, ate)) : null),
    de: diaDe(passe.startsAt),
    ate,
    corre: corre(passe, lead, hoje),
    aulas: aulas.map((r) => ({ ...quando(r), status: r.status ?? AULA_STATUS.AGENDADA })),
  };
}

// As aulas experimentais da semana. A cancelada sai, e a visita não é aula. O
// telefone nunca vai: quem fala com o lead é o consultor.
export function experimentaisParaOCoach({ registros, daSemana, leads, passes, hoje }) {
  const leadPor = new Map(lista(leads).map((l) => [l.id, l]));
  return lista(daSemana)
    .filter((r) => r?.leadId && isAulaRecord(r) && naoCancelada(r) && quando(r))
    .sort(porHora)
    .map((r) => {
      const lead = leadPor.get(r.leadId) ?? null;
      const ids = professoresDoRegistro(r);
      const nomes = lista(r.professorNames);
      return {
        id: r.id,
        ...quando(r),
        duracaoMin: DURACAO_EXPERIMENTAL,
        modalidade: texto(r.modality),
        leadId: r.leadId,
        nome: texto(lead?.name) ?? texto(r.leadName),
        status: r.status ?? AULA_STATUS.AGENDADA,
        professores: ids.map((id, i) => ({ id, nome: texto(nomes[i]) ?? (id === r.professorId ? texto(r.professorName) : null) })),
        sozinho: ids.length === 0,
        procura: texto(lead?.dor),
        observacao: texto(lead?.observation),
        consultor: texto(lead?.consultantName),
        recado: r.professorDiz ? {
          veio: r.professorDiz.veio === true, como: texto(r.professorDiz.como), por: texto(r.professorDiz.porNome), em: r.professorDiz.em ?? null,
        } : null,
        passe: passeParaOCoach({ registro: r, lead, passes, registros, hoje }),
      };
    });
}

// A semana pedida: o dia vem do Coach, e vale de 8 semanas atrás a 8 à frente.
export const SEMANAS_ATRAS = 8;
export const SEMANAS_A_FRENTE = 8;
export function semanaValida(segunda, estaSemana) {
  if (typeof segunda !== 'string' || !diaValido(segunda)) return false;
  const semanas = diasEntre(estaSemana, segunda) / 7;
  return Number.isInteger(semanas) && semanas >= -SEMANAS_ATRAS && semanas <= SEMANAS_A_FRENTE;
}
