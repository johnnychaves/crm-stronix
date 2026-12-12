// O que cada modo faz, com os avisos por e-mail. O index.ts só autentica e chama.
//
// Quando avisa (um aviso de cada tipo por dia):
// - conferir: a cópia da noite não terminou nas últimas 20 horas; ou a mesma
//   coleção (ou a amostra) não bateu hoje e ontem. Uma diferença de um dia só
//   costuma ser gravação no meio da cópia e some na noite seguinte.
// - hora: uma cópia de hora em hora ficou 50 minutos sem terminar; ou, das 6h
//   de Brasília em diante, a conferência do dia não rodou.
// - conferir, tabelas da Gestão: a mesma medida (tabela e o que se mede) não
//   bateu hoje e ontem; ou a conferência das tabelas falhou. Ela roda depois
//   da do espelho e nunca a derruba.
// - qualquer modo: a chamada falhou inteira (index.ts).

import { copiaDaNoite, copiaDeHora } from './copia.js';
import { conferir } from './conferencia.js';
import { diaAnterior, diaDeBrasilia } from './alerta.js';

const H = 3600_000;
const horaDeBrasilia = (iso) =>
  new Date(Date.parse(iso) - 3 * H).toISOString().slice(11, 16);

async function rodarConferencia({ fs, banco, alerta, agora }) {
  const t = agora().getTime();
  const noite = await banco.ultimaFeita('noite', new Date(t - 20 * H).toISOString());
  if (!noite) {
    const aberta = await banco.copiaAberta('noite');
    await alerta.avisar('noite', 'A cópia da noite não terminou', [
      aberta
        ? `A cópia da noite nº ${aberta.id} começou às ${horaDeBrasilia(aberta.inicio)} e não terminou.` +
          (aberta.erro ? ` Último erro: ${aberta.erro}` : '')
        : 'Nenhuma cópia da noite terminou nas últimas 20 horas.',
      'A conferência de hoje rodou assim mesmo, e as diferenças dela podem vir disso.',
    ]);
  }

  const r = await conferir({ fs, banco, agora });
  const hoje = [...r.contagensErradas, ...(r.amostra.divergentes.length ? ['amostra'] : [])];
  if (hoje.length) {
    const ontem = new Set(await banco.diferencasDoDia(diaAnterior(r.dia)));
    const repetidas = hoje.filter((c) => ontem.has(c));
    if (repetidas.length) {
      const linhas = repetidas.map((c) => {
        if (c === 'amostra') {
          return `Amostra: ${r.amostra.divergentes.length} de ${r.amostra.conferidos} documentos diferentes ` +
            `(${r.amostra.divergentes.slice(0, 5).join(', ')})`;
        }
        const d = r.diferencas.find((x) => x.colecao === c);
        return `${c}: Firestore ${d?.firestore}, espelho ${d?.espelho}`;
      });
      await alerta.avisar('conferencia', 'A conferência não bateu dois dias seguidos', [
        `Conferência de ${r.dia}. Não bateram hoje e ontem:`,
        ...linhas,
      ]);
    }
  }
  return { ...r, tabelas: await rodarConferenciaDasTabelas({ banco, alerta, dia: r.dia }) };
}

// As tabelas de verdade da Gestão (schema gestao) contra o espelho.
async function rodarConferenciaDasTabelas({ banco, alerta, dia }) {
  let medidas;
  try {
    medidas = await banco.conferirTabelas(dia);
  } catch (e) {
    await alerta.avisar('tabelas_falhou', 'A conferência das tabelas da Gestão falhou', [
      `A função espelho.conferir_tabelas parou com: ${String(e?.message || e).slice(0, 300)}`,
    ]);
    return { erro: true };
  }
  const chave = (m) => `${m.tabela}:${m.medida}`;
  const hoje = medidas.filter((m) => !m.bate);
  if (hoje.length) {
    const ontem = new Set(await banco.diferencasDasTabelas(diaAnterior(dia)));
    const repetidas = hoje.filter((m) => ontem.has(chave(m)));
    if (repetidas.length) {
      await alerta.avisar('tabelas', 'As tabelas da Gestão não bateram com o espelho dois dias seguidos', [
        `Conferência de ${dia}. Não bateram hoje e ontem:`,
        ...repetidas.map((m) =>
          `${m.tabela}, ${m.medida}${m.academia_id ? ` (${m.academia_id})` : ''}: espelho ${m.no_espelho}, tabela ${m.na_tabela}`),
      ]);
    }
  }
  return { medidas: medidas.length, diferencas: hoje.map(chave) };
}

async function rodarHora({ fs, banco, alerta, agora }) {
  const r = await copiaDeHora({ fs, banco, agora });
  if (r.abandonada) {
    const a = r.abandonada;
    await alerta.avisar('hora', 'A cópia de hora em hora não terminou', [
      `A cópia de hora nº ${a.id}, das ${horaDeBrasilia(a.inicio)}, ficou 50 minutos sem terminar.` +
        (a.erro ? ` Último erro: ${a.erro}` : ''),
      'A cópia da noite continua trazendo tudo.',
    ]);
  }
  const d = agora();
  if (d.getUTCHours() >= 9 && !(await banco.temConferencia(diaDeBrasilia(d)))) {
    await alerta.avisar('conferencia_nao_rodou', 'A conferência de hoje não rodou', [
      `Não há conferência gravada para ${diaDeBrasilia(d)}. Ela roda às 4h30 de Brasília (job espelho-conferir).`,
    ]);
  }
  return r;
}

export function rodar({ modo, fs, banco, alerta, agora = () => new Date() }) {
  if (modo === 'noite') return copiaDaNoite({ fs, banco, agora });
  if (modo === 'hora') return rodarHora({ fs, banco, alerta, agora });
  if (modo === 'conferir') return rodarConferencia({ fs, banco, alerta, agora });
  throw new Error(`modo desconhecido: ${modo}`);
}
