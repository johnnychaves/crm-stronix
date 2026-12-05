// As cópias do Firestore para o espelho. Uma chamada da Edge tem uns 150 s,
// então a cópia anda em várias chamadas: cada uma pega a vez, copia até o
// prazo e guarda o cursor (coleção da vez e último documento lido). A próxima
// continua dali.
//
// - noite: tudo, toda noite. É a única que sabe o que foi apagado.
// - hora: só as coleções que mudam durante o dia (HORA_COMPLETAS) e, nas que
//   só crescem, só os documentos novos pelo campo de data (HORA_NOVAS).

import { descobrir } from './descobrir.js';
import { linhaDoDoc } from './linha.js';

const H = 3600_000;
const FOLGA_DO_CORTE = 10 * 60_000;

// Lidas inteiras a cada hora (contagens de 05/12: ~7 mil documentos).
export const HORA_COMPLETAS = [
  'stronix_leads', 'stronix_contratos', 'stronix_presencas', 'stronix_aulas', 'stronix_faltosos',
  'stronix_titulos', 'stronix_comprovantes', 'stronix_freepass', 'stronix_metas',
  'stronix_agenda_aulas', 'stronix_agenda_fixos',
];
// Só os documentos novos, pelo campo de data gravado com a hora do servidor.
export const HORA_NOVAS = { stronix_interactions: 'createdAt', stronix_registro: 'em' };
// Quanto a cópia de hora volta antes do início da última cópia terminada.
export const FOLGA_DAS_NOVAS = 15 * 60_000;

const semOcupado = (cursor) => {
  const resto = { ...cursor };
  delete resto.ocupado_ate;
  return resto;
};

const vazio = () => ({ lidos: 0, gravados: 0, apagados: 0 });

// O motor das duas cópias. `planejar` monta a lista de coleções (e o que mais
// o cursor precisar); `apagar` diz se o fim de uma coleção marca os sumidos.
async function copiar({
  tipo, fs, banco, agora, prazoMs, leaseMs, pagina, limiteApagar,
  repetirMs, abandonarMs, planejar, apagar,
}) {
  const t0 = agora().getTime();
  const totais = vazio();
  let abandonada = null;

  let copia = await banco.copiaAberta(tipo);
  if (copia && t0 - Date.parse(copia.inicio) > abandonarMs) {
    abandonada = { id: copia.id, inicio: copia.inicio, erro: copia.erro || null };
    await banco.fecharCopia(copia.id, { erro: 'abandonada' });
    copia = null;
  }
  const extra = abandonada ? { abandonada } : {};
  if (!copia) {
    const feita = await banco.ultimaFeita(tipo, new Date(t0 - repetirMs).toISOString());
    if (feita) return { estado: 'feita', id: feita.id, ...totais, avisos: [], ...extra };
    copia = await banco.novaCopia(tipo, { fase: 'listar' });
  }

  const tomado = await banco.tomarVez(
    copia.id, new Date(t0 + leaseMs).toISOString(), new Date(t0).toISOString());
  if (!tomado) return { estado: 'ocupada', id: copia.id, ...totais, avisos: [], ...extra };

  let c = tomado;
  try {
    if (c.fase === 'listar') {
      c = { ...c, ...(await planejar()), fase: 'copiar', i: 0, depois: null, avisos: c.avisos || [] };
      await banco.salvar(copia.id, c);
    }
    const corte = new Date(Date.parse(copia.inicio) - FOLGA_DO_CORTE).toISOString();

    while (c.i < c.colecoes.length) {
      if (agora().getTime() - t0 > prazoMs) {
        await banco.salvar(copia.id, semOcupado(c));
        return { estado: 'continua', id: copia.id, ...totais, avisos: c.avisos, ...extra };
      }
      const { pai, colecao, campo } = c.colecoes[c.i];
      const copiadoEm = agora().toISOString();
      const docs = campo
        ? await fs.paginaDesde(pai, colecao, campo, c.desde, c.depois, pagina)
        : await fs.pagina(pai, colecao, c.depois, pagina);
      const linhas = docs.map(linhaDoDoc).filter(Boolean);
      const gravados = await banco.gravar(linhas, copiadoEm);
      const parcial = { lidos: docs.length, gravados, apagados: 0 };

      if (docs.length < pagina) {
        if (apagar && !campo) {
          const { ativos, candidatos } = await banco.contarApagaveis(pai, colecao, corte);
          if (candidatos > limiteApagar && candidatos > ativos / 2) {
            c = { ...c, avisos: [...c.avisos, `${pai ? pai + '/' : ''}${colecao}: ${candidatos} de ${ativos} sumiram, nada apagado`] };
          } else if (candidatos > 0) {
            parcial.apagados = await banco.marcarApagados(pai, colecao, corte);
          }
        }
        c = { ...c, i: c.i + 1, depois: null };
      } else {
        const ultimo = docs.at(-1);
        c = {
          ...c,
          depois: campo
            ? { valor: ultimo.fields?.[campo]?.timestampValue, docId: ultimo.seg.at(-1) }
            : ultimo.seg.at(-1),
        };
      }
      totais.lidos += parcial.lidos;
      totais.gravados += parcial.gravados;
      totais.apagados += parcial.apagados;
      await banco.salvar(copia.id, c, parcial);
    }

    await banco.terminar(copia.id, { ...semOcupado(c), fase: 'feita' });
    return { estado: 'terminou', id: copia.id, ...totais, avisos: c.avisos, ...extra };
  } catch (e) {
    await banco.registrarErro(copia.id, String(e?.message || e).slice(0, 500));
    return { estado: 'erro', id: copia.id, ...totais, avisos: c.avisos || [], erro: String(e?.message || e), ...extra };
  }
}

export function copiaDaNoite({
  fs,
  banco,
  agora = () => new Date(),
  prazoMs = 100_000,
  leaseMs = 150_000,
  pagina = 300,
  limiteApagar = 20,
}) {
  return copiar({
    tipo: 'noite', fs, banco, agora, prazoMs, leaseMs, pagina, limiteApagar,
    repetirMs: 20 * H,
    abandonarMs: 20 * H,
    apagar: true,
    planejar: async () => ({ colecoes: await descobrir(fs, banco, { pagina }) }),
  });
}

// As coleções da cópia de hora: as que o espelho já conhece em cada academia.
// Coleção ou academia nova entra pela cópia da noite.
export async function colecoesDaHora(banco) {
  const pares = (await banco.paresNoEspelho())
    .filter((p) => /^artifacts\/[^/]+\/public\/data$/.test(p.pai || ''))
    .filter((p) => HORA_COMPLETAS.includes(p.colecao) || p.colecao in HORA_NOVAS)
    .map((p) => (p.colecao in HORA_NOVAS ? { ...p, campo: HORA_NOVAS[p.colecao] } : { pai: p.pai, colecao: p.colecao }));
  return pares.sort((a, b) => `${a.pai}|${a.colecao}`.localeCompare(`${b.pai}|${b.colecao}`));
}

// Desde quando a cópia de hora traz os documentos novos: o início da última
// cópia terminada (de hora, da noite ou a carga inicial), menos a folga.
export async function desdeDasNovas(banco, agoraMs) {
  const semana = new Date(agoraMs - 7 * 24 * H).toISOString();
  const inicios = [];
  for (const tipo of ['hora', 'noite', 'carga_inicial']) {
    const f = await banco.ultimaFeita(tipo, semana);
    if (f) inicios.push(Date.parse(f.inicio));
  }
  const base = inicios.length ? Math.max(...inicios) : agoraMs - 24 * H;
  return new Date(base - FOLGA_DAS_NOVAS).toISOString();
}

export async function copiaDeHora({
  fs,
  banco,
  agora = () => new Date(),
  prazoMs = 100_000,
  leaseMs = 150_000,
  pagina = 300,
}) {
  // A cópia da noite em andamento já lê tudo: a de hora não entra no meio.
  const noite = await banco.copiaAberta('noite');
  if (noite && agora().getTime() - Date.parse(noite.inicio) < 2 * H) {
    return { estado: 'pulada', id: null, ...vazio(), avisos: [] };
  }
  return copiar({
    tipo: 'hora', fs, banco, agora, prazoMs, leaseMs, pagina, limiteApagar: 0,
    repetirMs: 40 * 60_000,
    abandonarMs: 50 * 60_000,
    apagar: false,
    planejar: async () => ({
      colecoes: await colecoesDaHora(banco),
      desde: await desdeDasNovas(banco, agora().getTime()),
    }),
  });
}
