// O dia e o mês do aniversário ('MM-DD'), o campo `birthMonthDay` do lead
// (spec 2026-11-29-inicio, "Aniversário hoje"; decisão do Johnny em
// 29/11/2026). Ele nasce do `birthDate` em todo lugar que grava o nascimento,
// para o Início achar os aniversariantes do dia com um where de um campo. O
// dia é o do calendário de Brasília, o mesmo no navegador e no script de
// acerto (scripts/backfill-birth-month-day.js). Puro: a api/ e os scripts leem.
import { getSafeDateOrNull } from './dates.js';
import { diaDeBrasilia, isoDoDia } from '../../api/_horarioDeBrasilia.js';

const ISO_RE = /^\d{4}-(\d{2})-(\d{2})$/;

// A data de nascimento como 'AAAA-MM-DD' do calendário de Brasília, ou null.
export function birthIsoOf(birthDate) {
  if (typeof birthDate === 'string' && ISO_RE.test(birthDate)) return birthDate;
  const d = getSafeDateOrNull(birthDate);
  if (!d) return null;
  const dia = diaDeBrasilia(d);
  return Number.isFinite(dia) ? isoDoDia(dia) : null;
}

// 'MM-DD', ou null sem data válida.
export const birthMonthDayOf = (birthDate) => birthIsoOf(birthDate)?.slice(5) ?? null;

// O plano do acerto (scripts/backfill-birth-month-day.js): os leads cujo
// birthMonthDay gravado não bate com o que sai do birthDate. Lead sem
// nascimento e sem o campo não entra; o campo que sobrou sem nascimento vai
// para null. Rodar de novo depois de gravar não acha nada.
export function planBirthMonthDay(leads) {
  return (leads || []).flatMap((l) => {
    const para = birthMonthDayOf(l?.birthDate);
    const de = l?.birthMonthDay ?? null;
    return para === de ? [] : [{ id: l.id, de, para }];
  });
}
