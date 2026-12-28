// As contas do calendário da aba Frequência, iguais nos dois desenhos (o do
// Stronilead, em CalendarioFrequencia.jsx, e o da Gestão, em
// CalendarioDaFicha.jsx): o que cada dia mostra, o que o balão diz, o nome lido
// e a ordem do teclado.
import { celulasDoMes, detalheDoDia, rotuloDoDia } from '../lib/faltosos/fichaPresencas.js';
import { falaDasAulas, linhaDaAula } from '../lib/agenda/frequencia.js';
import { plural } from '../lib/frequenciaNaFicha.js';

// Um dia do mês fica no Tab (o escolhido, hoje, a última presença ou o primeiro
// dia que abre), e as setas andam pelos dias que abrem.
function diaDoTab(abrem, escolhido) {
  return (abrem.find((c) => c.dia === escolhido) || abrem.find((c) => c.hoje)
    || [...abrem].reverse().find((c) => c.info && !c.futuro) || abrem[0])?.dia || null;
}

export function useCalendarioDaFrequencia({ mes, dias, hojeDia, semVirDesde, equipe, aulas, nomeMod, escolhido, cancelar }) {
  const { titulo, vazios, celulas } = celulasDoMes(mes, dias, { hojeDia, semVirDesde });
  const aulasDe = (dia) => aulas.get(dia) || [];
  const abrem = celulas.filter((c) => !c.futuro || aulasDe(c.dia).length > 0);
  const noTab = diaDoTab(abrem, escolhido);

  const andar = (e, dia) => {
    const passo = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    let alvo = null;
    if (passo) {
      // Pelas datas: a seta para cima vai à mesma coluna, ou ao dia que abre mais perto.
      const i = celulas.findIndex((c) => c.dia === dia);
      const candidatos = passo > 0 ? celulas.slice(i + passo) : celulas.slice(0, Math.max(0, i + passo + 1)).reverse();
      alvo = candidatos.find((c) => abrem.includes(c))?.dia;
    } else if (e.key === 'Home') alvo = abrem[0]?.dia;
    else if (e.key === 'End') alvo = abrem[abrem.length - 1]?.dia;
    if (!alvo) return;
    e.preventDefault();
    e.currentTarget.closest('[data-mes]')?.querySelector(`[data-dia="${alvo}"]`)?.focus();
  };

  const doMes = celulas.map((c) => {
    const doDia = aulasDe(c.dia);
    // O dia que ainda não chegou só é botão com aula marcada.
    if (c.futuro && doDia.length === 0) return { ...c, abre: false };
    const daEquipe = equipe.get(c.dia) || [];
    const linhas = doDia.map((a) => ({
      ...linhaDaAula(a, nomeMod),
      ...(a.estado === 'marcada' && cancelar?.pode(a.chave) ? { chave: a.chave, origemFixo: a.origem === 'fixo' } : {}),
    }));
    const fala = falaDasAulas(doDia, nomeMod);
    return {
      ...c,
      abre: true,
      aulas: doDia,
      faltou: doDia.some((a) => a.estado === 'faltou'),
      daEquipe: daEquipe.length,
      noTab: c.dia === noTab,
      nome: (c.futuro ? `${c.n}/${c.dia.slice(5, 7)}` : rotuloDoDia(c.dia, c.info, hojeDia)) + (c.hoje ? ', hoje' : '')
        + (fala ? `, ${fala}` : '')
        + (daEquipe.length ? `, ${plural(daEquipe.length, 'registro', 'registros')} da equipe` : ''),
      detalhe: detalheDoDia({ dia: c.dia, info: c.info, equipe: daEquipe, semVirDesde, hojeDia, aulas: linhas }),
    };
  });

  return { titulo, vazios, doMes, andar };
}
