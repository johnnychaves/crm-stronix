// A semana de aulas da Agenda diária: as aulas de todas as grades com quantos
// estão marcados, os filtros do endereço, o que o "…" do dia cancela e a aula
// aberta. Só existe com o Stronix 2.0; quem desenha é a AgendaGestao.
import { useMemo, useRef } from 'react';
import { ACTIONS, can } from '../lib/acesso.js';
import { DIAS_DA_SEMANA } from '../lib/agenda/grades.js';
import { aulaFutura, aulasDaSemana, diasDaSemana, instanteDaAula, segundaDe } from '../lib/agenda/semana.js';
import { inicioEmMinutos } from '../lib/agenda/quadro.js';
import { foraDaAgenda } from '../lib/agenda/aluno.js';
import { hojeEmBrasilia, somarDias } from '../lib/faltosos/dias.js';
import { horaDeBrasilia } from '../../api/_horarioDeBrasilia.js';
import { useGrades } from './useGrades.js';
import { useFixos } from './useFixos.js';
import { useAulasDaSemana } from './useAulasDaSemana.js';
import { useFrozenWhileIdle, useMinuteClock } from './useMinuteClock.js';
import { useScreenParams } from './useScreenParams.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { conferenciaDaAula } from '../lib/agenda/presenca.js';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const ddmm = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

export function useAgendaDaSemana({ db, appUser, modalities = [], professores = [], contratos = [], planos = [], contratosProntos = false, listenersActive }) {
  // Com a pausa por inatividade, o relógio para no instante da pausa (como a Meta).
  const agora = useFrozenWhileIdle(useMinuteClock(), listenersActive);
  const hoje = hojeEmBrasilia(agora);
  const { grades, erro: erroGrades } = useGrades({ db, active: listenersActive });
  const { fixos, erro: erroFixos } = useFixos({ db, active: listenersActive });
  const ctx = useMemo(() => ({ hoje, modalidades: modalities, grades: grades || [], professores }), [hoje, modalities, grades, professores]);
  const [f, setF] = useScreenParams('agenda', ctx);
  const segunda = f.semana || segundaDe(hoje);
  const { aulas: docs, erro: erroAulas } = useAulasDaSemana({ db, segunda, active: listenersActive && f.vista !== 'exp' });
  const { horariosExperimental, horariosVisita } = useGeneralConfig();
  const temHorarios = (horariosExperimental || []).length > 0 || (horariosVisita || []).length > 0;
  const origem = useRef(null);
  const tituloRef = useRef(null);

  // Sem os contratos da academia, ninguém fica fora: uma lista vazia de
  // contratos nunca pode tirar todo mundo da aula (decisão 15 do plano do PR 3).
  const foraDe = useMemo(() => (contratosProntos ? foraDaAgenda({ contratos, planos }) : null), [contratosProntos, contratos, planos]);
  const todas = useMemo(
    // O relógio decide se a aula gravada já começou (a futura segue a grade de agora).
    () => (grades && fixos && docs ? aulasDaSemana({ grades, fixos, docs, segunda, agora, foraDe }) : []),
    [grades, fixos, docs, segunda, agora, foraDe],
  );

  const erro = Boolean(erroGrades || erroFixos || erroAulas);
  const lendo = !erro && (grades === null || fixos === null || docs === null);
  const semanaDeHoje = segundaDe(hoje);
  const dias = diasDaSemana(segunda).map((x) => x.dia);
  const naSemanaDeHoje = segunda === semanaDeHoje;
  const linhaAgora = naSemanaDeHoje
    ? { diaSemana: dias.indexOf(hoje) + 1, minutos: inicioEmMinutos(horaDeBrasilia(agora)) ?? 0 }
    : null;
  const podeIr = (s) => s >= somarDias(hoje, -366) && s <= somarDias(hoje, 366);
  const irPara = (s) => setF({ semana: s, aula: null });

  const semGrade = !(grades || []).some((g) => g.ativo !== false) && (docs || []).length === 0;
  const comGrade = modalities.filter((m) => m.id === f.mod || (grades || []).some((g) => g.modalidadeId === m.id));
  const nomeMod = (id) => modalities.find((m) => m.id === id)?.name || 'Sem modalidade';
  // Quem dá aula e não marca nas turmas dos outros abre nas dele (Johnny,
  // 31/12/2026). O link com professor escolhido mostra o que ele pede.
  const meuProf = appUser?.professorId && !can(appUser, ACTIONS.AGENDA_MARCAR) ? appUser.professorId : null;
  const soMinhas = Boolean(meuProf) && f.turmas !== 'todas' && !f.prof;
  const trocarTurmas = (todasElas) => setF({ turmas: todasElas ? 'todas' : null, prof: null, aula: null });
  const doFiltro = todas.filter((a) => (!soMinhas || a.professorId === meuProf) && (!f.mod || a.modalidadeId === f.mod) && (!f.grade || a.gradeId === f.grade) && (!f.prof || a.professorId === f.prof));
  // O escolhido sempre fica nas opções, para o Select nunca ficar sem texto.
  const opcoesGrade = (grades || []).filter((g) => g.id === f.grade || ((!f.mod || g.modalidadeId === f.mod) && (g.ativo !== false || todas.some((a) => a.gradeId === g.id))));
  const opcoesProf = professores.filter((p) => p.id === f.prof || todas.some((a) => a.professorId === p.id));
  const ocupadas = doFiltro.reduce((s, a) => s + a.ocupadas, 0);
  const vagas = doFiltro.reduce((s, a) => s + (Number(a.vagas) || 0), 0);
  const porChave = new Map(todas.map((a) => [a.chave, a]));
  // O que o bloco de cada aula diz: a ocupação, a fila e a presença.
  const infoDaAula = (a) => {
    const v = Number(a.vagas) || 0;
    const cheia = a.ocupadas >= v;
    const inicio = instanteDaAula(a.dia, a.inicio);
    const passou = inicio ? inicio.getTime() + (Number(a.duracaoMin) || 60) * 60_000 <= agora.getTime() : false;
    const nomeDia = DIAS_DA_SEMANA.find((d) => d.id === a.diaSemana)?.nome.toLowerCase();
    if (a.status === 'cancelada') {
      return {
        texto: 'Cancelada', curto: 'Cancelada', estado: 'cancelada', fracao: 0,
        rotulo: `${nomeMod(a.modalidadeId)}, ${nomeDia} ${ddmm(a.dia)} às ${a.inicio}, cancelada pela academia`,
      };
    }
    const naFila = cheia && !passou ? a.fila.length : 0;
    // A presença, só na aula que acabou (presenca.js).
    const conferencia = passou ? conferenciaDaAula(a, agora) : null;
    const presenca = { confirmada: 'Confirmada', conferir: 'A conferir' }[conferencia] ?? null;
    return {
      fila: naFila,
      texto: presenca ?? (cheia ? 'Lotada' : `${a.ocupadas}/${v}`),
      curto: `${a.ocupadas}/${v}`,
      estado: passou ? 'passou' : (cheia ? 'cheia' : 'livre'),
      fracao: v ? a.ocupadas / v : 0,
      rotulo: `${nomeMod(a.modalidadeId)}, ${nomeDia} ${ddmm(a.dia)} às ${a.inicio}, ${a.ocupadas} de ${plural(v, 'vaga', 'vagas')}${cheia ? ', lotada' : ''}${naFila ? `, ${naFila} na fila` : ''}${passou ? ', já passou' : ''}${conferencia === 'conferir' ? ', presença a conferir' : conferencia ? ', presença confirmada' : ''}`,
    };
  };

  // O "…" de cada dia com aula aberta e futura, para quem pode cancelar aula.
  // Cancela o dia inteiro, de todas as grades e modalidades, sem o filtro da
  // tela: é para feriado (spec de Agendas). Só com os contratos lidos, porque a
  // contagem de alunos e o mapa de quem está fora (foraPorAula) saem deles.
  const podeCancelar = contratosProntos && can(appUser, ACTIONS.AGENDA_CANCELAR_AULA);
  const aulasParaCancelar = (diaSemana) => (podeCancelar
    ? todas.filter((a) => a.diaSemana === diaSemana && a.status === 'aberta' && aulaFutura(a.dia, a.inicio, agora)) : []);

  const aberta = f.aula ? porChave.get(f.aula) ?? null : null;
  const abrir = (chave) => {
    origem.current = document.activeElement;
    setF({ aula: chave });
  };
  const fechar = () => {
    // Sem effect: o fechar navega e devolve o foco ao bloco (ou ao título).
    const el = origem.current;
    setF({ aula: null });
    setTimeout(() => {
      const alvo = [el, tituloRef.current].find((x) => x?.isConnected && x !== document.body);
      alvo?.focus();
    }, 0);
  };

  return {
    agora, hoje, f, setF, segunda, grades, fixos, erro, lendo, temHorarios, tituloRef, foraDe, todas, dias, naSemanaDeHoje, linhaAgora, podeIr, irPara, semGrade,
    comGrade, nomeMod, doFiltro, opcoesGrade, opcoesProf, ocupadas, vagas, infoDaAula, aulasParaCancelar, aberta, abrir, fechar,
    meuProf, soMinhas, trocarTurmas,
  };
}
