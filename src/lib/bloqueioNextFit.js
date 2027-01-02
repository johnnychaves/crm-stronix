// O bloqueio que o cliente já tinha na Next Fit quando a academia passou para a
// Gestão (Johnny, 22/12/2026). É uma marca no lead, posta uma vez por
// scripts/import-bloqueados-next-fit.js:
//   bloqueioNextFit: { ativo: true, em, devendoDesde, valorCentavos }
// `em` é o dia em que a lista foi lida lá, `devendoDesde` o vencimento mais
// antigo em aberto (null para quem não deve) e `valorCentavos` a dívida daquele
// dia. A dívida é só informação: não vira parcela no Financeiro. A marca sai
// pelo Liberar, que apaga o campo. Puro, sem import: o script também lê.

const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;

/** @returns {{em: string, devendoDesde: string|null, valorCentavos: number}|null} */
export function bloqueioNextFitDe(lead) {
  const b = lead?.bloqueioNextFit;
  if (!b || b.ativo !== true || !DIA_RE.test(b.em || '')) return null;
  const valor = Number(b.valorCentavos);
  return {
    em: b.em,
    devendoDesde: DIA_RE.test(b.devendoDesde || '') ? b.devendoDesde : null,
    valorCentavos: Number.isInteger(valor) && valor > 0 ? valor : 0,
  };
}

/** Os marcados, sem o cliente de teste, da maior dívida para a menor. */
export function bloqueadosNaNextFit(leads) {
  return (leads || [])
    .filter((l) => l?.id && l.teste !== true)
    .map((lead) => ({ lead, bloqueio: bloqueioNextFitDe(lead) }))
    .filter((x) => x.bloqueio)
    .sort((a, b) => b.bloqueio.valorCentavos - a.bloqueio.valorCentavos
      || String(a.lead.name || '').localeCompare(String(b.lead.name || ''), 'pt-BR'));
}

/**
 * A marca que o script grava, a partir de uma linha da lista da Next Fit.
 * Lança erro com o campo (nunca com o nome) quando a linha não serve.
 */
export function marcaDoBloqueio({ valorCentavos, devendoDesde = null }, em) {
  if (!DIA_RE.test(em || '')) throw new Error('em precisa ser AAAA-MM-DD');
  if (!Number.isInteger(valorCentavos) || valorCentavos < 0) throw new Error('valorCentavos precisa ser inteiro, de zero em diante');
  if (devendoDesde != null && (!DIA_RE.test(devendoDesde) || devendoDesde > em)) throw new Error('devendoDesde precisa ser AAAA-MM-DD até o dia da lista');
  return { ativo: true, em, devendoDesde, valorCentavos };
}

export const TEXTO_DO_LIBERAR = 'Bloqueio da Next Fit liberado.';
