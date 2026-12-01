// A última presença e os 30 dias de presença de uma pessoa, a partir do resumo
// que a catraca grava no lead (lead.presenca). Puro: a Meta diária e, depois, o
// risco de abandono leem daqui. Spec 2026-12-01-meta-ultima-presenca.
import { diaValido, diasEntre, ddmm, ddmmaaaa, somarDias } from './faltosos/dias.js';

// ok até 7 dias, warn de 8 a 14, late de 15 em diante.
const tomDe = (dias) => (dias <= 7 ? 'ok' : dias <= 14 ? 'warn' : 'late');

export function resumoDaPresenca(lead, hojeDia) {
  const p = lead?.presenca;
  if (!p || !diaValido(p.ultimoDia) || !diaValido(hojeDia)) return null;
  const diasSemVir = Math.max(0, diasEntre(p.ultimoDia, hojeDia));
  const hora = typeof p.ultimaHora === 'string' && p.ultimaHora ? ` às ${p.ultimaHora}` : '';
  const data = p.ultimoDia.slice(0, 4) === hojeDia.slice(0, 4) ? ddmm(p.ultimoDia) : ddmmaaaa(p.ultimoDia);
  const longo = diasSemVir === 0 ? `Hoje${hora}` : diasSemVir === 1 ? `Ontem${hora}` : `Há ${diasSemVir} dias, em ${data}${hora}`;
  const curto = diasSemVir === 0 ? 'veio hoje' : diasSemVir === 1 ? 'veio ontem'
    : diasSemVir <= 7 ? `veio há ${diasSemVir} dias` : `não vem há ${diasSemVir} dias`;
  const dias = new Set((Array.isArray(p.dias) ? p.dias : []).filter(diaValido));
  const marcas = Array.from({ length: 30 }, (_, i) => dias.has(somarDias(hojeDia, i - 29)));
  const vezes30 = marcas.filter(Boolean).length;
  return { diasSemVir, longo, curto, vezes30, vezesTexto: `${vezes30} ${vezes30 === 1 ? 'vez' : 'vezes'}`, marcas, tom: tomDe(diasSemVir) };
}
