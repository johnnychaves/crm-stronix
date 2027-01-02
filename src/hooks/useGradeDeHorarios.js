// A tela Grade de horários por dentro: as grades lidas, o filtro, a grade aberta
// com o rascunho e o que o quadro mostra. A GradeHorariosView (Stronilead) e a
// GradeGestao (STRONIX Gestão) só desenham; mexeu numa regra, ela muda nas duas.
import { useRef, useState } from 'react';
import { TIPOS_DE_GRADE, ehGradeDeAula, gradesPorModalidade, rascunhoDaGrade, resumoDaGrade, tipoDaGrade } from '../lib/agenda/grades.js';
import { ADD_PADRAO } from '../lib/agenda/quadro.js';
import { MODULES, hasModule } from '../lib/modules.js';
import { useFixos } from './useFixos.js';
import { useGrades } from './useGrades.js';

const NOVA = '__nova__';
export const VISITAS = '__visitas__';
const SEM_FIXOS = [];

export function useGradeDeHorarios({ db, appUser, modalities, units, listenersActive }) {
  // Sem o Stronix 2.0 (o Stronilead, só o CRM) não há turmas: a tela mostra e
  // cria só as grades de aula experimental e de visita, e não lê os fixos.
  const soExp = !hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const { grades: lidas, erro } = useGrades({ db, active: listenersActive, soAulas: false });
  const lendo = lidas === null;
  const grades = soExp ? (lidas || []).filter((g) => !ehGradeDeAula(g)) : lidas || [];
  const { fixos: fixosLidos, erro: erroFixos } = useFixos({ db, active: listenersActive && !soExp });
  const fixos = soExp ? SEM_FIXOS : fixosLidos;
  const [filtro, setFiltro] = useState('');
  const [edicao, setEdicao] = useState(null);
  const origem = useRef(null);
  const novaRef = useRef(null);
  const tituloRef = useRef(null);

  const abrir = (grade, sel = null) => {
    origem.current = document.activeElement;
    const d = rascunhoDaGrade(grade);
    if (!grade && units.length === 1) d.unitId = units[0].id;
    if (!grade && soExp) d.tipo = TIPOS_DE_GRADE.EXPERIMENTAL;
    setEdicao({ d, inicial: JSON.stringify(d), sel, add: { ...ADD_PADRAO } });
  };
  const fechar = () => {
    setEdicao(null);
    const el = origem.current;
    // A gaveta sem modal não devolve o foco sozinha (o gatilho dela é nulo). O
    // botão de origem pode ter saído da tela (o Nova grade do estado vazio), e o
    // Safari não foca o botão no clique (a origem fica sendo o body).
    setTimeout(() => {
      const alvo = [el, novaRef.current, tituloRef.current].find((x) => x?.isConnected && x !== document.body);
      alvo?.focus();
    }, 0);
  };

  // Sem o Stronix 2.0 só há grade de aula experimental (pede a modalidade) e de
  // visita (pede a unidade): uma das duas basta.
  const semModalidade = modalities.length === 0 && (!soExp || units.length === 0);
  // A conta de aulas e vagas do topo é só das turmas.
  const ativas = grades.filter((g) => g.ativo !== false && ehGradeDeAula(g));
  const total = ativas.reduce((s, g) => { const r = resumoDaGrade(g); return { aulas: s.aulas + r.horarios, vagas: s.vagas + r.vagas }; }, { aulas: 0, vagas: 0 });
  const ehVisita = (g) => tipoDaGrade(g) === TIPOS_DE_GRADE.VISITA;
  const temVisita = grades.some(ehVisita);
  const comGrade = [
    ...modalities.filter((m) => grades.some((g) => !ehVisita(g) && g.modalidadeId === m.id)),
    ...(temVisita ? [{ id: VISITAS, name: 'Visita' }] : []),
  ];
  const filtroValido = comGrade.some((m) => m.id === filtro) ? filtro : '';
  const visiveis = !filtroValido ? grades
    : filtroValido === VISITAS ? grades.filter(ehVisita)
      : grades.filter((g) => !ehVisita(g) && g.modalidadeId === filtroValido);
  const grupos = gradesPorModalidade(visiveis, modalities).filter((x) => x.grades.length);
  const semGrade = soExp ? [] : modalities.filter((m) => !grades.some((g) => ehGradeDeAula(g) && g.modalidadeId === m.id));
  const nomeMod = (id) => modalities.find((m) => m.id === id)?.name || 'Sem modalidade';
  const nomeUnidade = (id) => units.find((u) => u.id === id)?.name;

  // Com a gaveta aberta, todas as grades, com o rascunho no lugar da aberta.
  const editId = edicao ? (edicao.d.id || NOVA) : null;
  const rascunho = edicao && { ...edicao.d, id: editId };
  const doQuadro = !edicao ? visiveis
    : grades.some((g) => g.id === editId) ? grades.map((g) => (g.id === editId ? rascunho : g)) : [...grades, rascunho];
  const onAula = (g, x) => {
    if (!edicao) abrir(grades.find((q) => q.id === g.id), x.id);
    else if (g.id === editId) setEdicao((e) => ({ ...e, sel: e.sel === x.id ? null : x.id }));
  };
  const mudar = (fn) => setEdicao((e) => (e ? fn(e) : e));

  return {
    soExp, lidas, lendo, grades, erro, fixos, erroFixos, edicao, novaRef, tituloRef, abrir, fechar, semModalidade, total, comGrade, filtro: filtroValido, setFiltro, ehVisita, grupos, semGrade,
    nomeMod, nomeUnidade, editId, doQuadro, onAula, mudar,
  };
}
