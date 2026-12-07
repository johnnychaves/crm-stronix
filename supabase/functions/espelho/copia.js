// A cópia completa da noite. Uma chamada da Edge tem uns 150 s, então a cópia
// anda em várias chamadas: cada uma pega a vez, copia até o prazo e guarda o
// cursor (coleção da vez e último documento lido). A próxima continua dali.

import { descobrir } from './descobrir.js';
import { linhaDoDoc } from './linha.js';

const VINTE_HORAS = 20 * 3600_000;
const FOLGA_DO_CORTE = 10 * 60_000;

const semOcupado = (cursor) => {
  const resto = { ...cursor };
  delete resto.ocupado_ate;
  return resto;
};

export async function copiaDaNoite({
  fs,
  banco,
  agora = () => new Date(),
  prazoMs = 100_000,
  leaseMs = 150_000,
  pagina = 300,
  limiteApagar = 20,
}) {
  const t0 = agora().getTime();
  const totais = { lidos: 0, gravados: 0, apagados: 0 };

  let copia = await banco.copiaAberta('noite');
  if (copia && t0 - Date.parse(copia.inicio) > VINTE_HORAS) {
    await banco.fecharCopia(copia.id, { erro: 'abandonada' });
    copia = null;
  }
  if (!copia) {
    const feita = await banco.ultimaFeita('noite', new Date(t0 - VINTE_HORAS).toISOString());
    if (feita) return { estado: 'feita', id: feita.id, ...totais, avisos: [] };
    copia = await banco.novaCopia('noite', { fase: 'listar' });
  }

  const tomado = await banco.tomarVez(
    copia.id, new Date(t0 + leaseMs).toISOString(), new Date(t0).toISOString());
  if (!tomado) return { estado: 'ocupada', id: copia.id, ...totais, avisos: [] };

  let c = tomado;
  try {
    if (c.fase === 'listar') {
      const colecoes = await descobrir(fs, banco, { pagina });
      c = { ...c, fase: 'copiar', colecoes, i: 0, depois: null, avisos: c.avisos || [] };
      await banco.salvar(copia.id, c);
    }
    const corte = new Date(Date.parse(copia.inicio) - FOLGA_DO_CORTE).toISOString();

    while (c.i < c.colecoes.length) {
      if (agora().getTime() - t0 > prazoMs) {
        await banco.salvar(copia.id, semOcupado(c));
        return { estado: 'continua', id: copia.id, ...totais, avisos: c.avisos };
      }
      const { pai, colecao } = c.colecoes[c.i];
      const copiadoEm = agora().toISOString();
      const docs = await fs.pagina(pai, colecao, c.depois, pagina);
      const linhas = docs.map(linhaDoDoc).filter(Boolean);
      const gravados = await banco.gravar(linhas, copiadoEm);
      const parcial = { lidos: docs.length, gravados, apagados: 0 };

      if (docs.length < pagina) {
        const { ativos, candidatos } = await banco.contarApagaveis(pai, colecao, corte);
        if (candidatos > limiteApagar && candidatos > ativos / 2) {
          c = { ...c, avisos: [...c.avisos, `${pai ? pai + '/' : ''}${colecao}: ${candidatos} de ${ativos} sumiram, nada apagado`] };
        } else if (candidatos > 0) {
          parcial.apagados = await banco.marcarApagados(pai, colecao, corte);
        }
        c = { ...c, i: c.i + 1, depois: null };
      } else {
        c = { ...c, depois: docs.at(-1).seg.at(-1) };
      }
      totais.lidos += parcial.lidos;
      totais.gravados += parcial.gravados;
      totais.apagados += parcial.apagados;
      await banco.salvar(copia.id, c, parcial);
    }

    await banco.terminar(copia.id, { ...semOcupado(c), fase: 'feita' });
    return { estado: 'terminou', id: copia.id, ...totais, avisos: c.avisos };
  } catch (e) {
    await banco.registrarErro(copia.id, String(e?.message || e).slice(0, 500));
    return { estado: 'erro', id: copia.id, ...totais, avisos: c.avisos || [], erro: String(e?.message || e) };
  }
}
