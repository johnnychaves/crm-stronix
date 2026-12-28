// A gaveta de uma grade por dentro: o rascunho, as conferências (vagas, alunos
// fixos, professor em duas grades), o Salvar e o Excluir. A GradeGaveta
// (Stronilead) e a GavetaDaGrade (STRONIX Gestão) só desenham. A conta da grade é
// a de src/lib/agenda/grades.js e a gravação, a de gradesWrites.js.
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { aulasGravadasDaGrade } from '../lib/agenda/aulasGravadas.js';
import {
  DIAS_DA_SEMANA, PRAZOS_PADRAO, TIPOS_DE_GRADE, gradeDoRascunho, ordenarHorarios, problemaDaGrade, problemaDeExcluirComFixos, problemaDeHorarioTirado, problemaDeVagasComFixos, resumoDaGrade,
} from '../lib/agenda/grades.js';
import { excluirGrade, salvarGrade } from '../lib/agenda/gradesWrites.js';
import { conflitoDeProfessor, previaDaEdicao } from '../lib/agenda/quadro.js';
import { problemaDeVagasComAulas } from '../lib/agenda/semana.js';
import { professorNameById, professorsForModality } from '../lib/professores.js';

const inteiro = (v) => /^\s*\d+\s*$/.test(String(v ?? ''));
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

const TIPOS = [
  [TIPOS_DE_GRADE.AULA, 'Turmas com professor, que os alunos marcam.'],
  [TIPOS_DE_GRADE.EXPERIMENTAL, 'Os horários que o Agendar oferece, por modalidade. O professor se escolhe ao agendar.'],
  [TIPOS_DE_GRADE.VISITA, 'Os horários de visita, por unidade.'],
];

export const PRAZOS = [
  ['checkinAbreDias', 'Check-in abre', 'dias antes'],
  ['filaFechaMin', 'Fila de espera fecha', 'minutos antes'],
  ['cancelaAteMin', 'Cancela e repõe até', 'minutos antes'],
  ['checkinFechaMin', 'Check-in fecha', 'minutos antes'],
];

export function frasePrazos(p) {
  if (!Object.keys(PRAZOS_PADRAO).every((k) => inteiro(p[k]))) return 'Confira os prazos: cada um é um número inteiro.';
  const n = (k) => Number(p[k]);
  return `O aluno marca a partir de ${plural(n('checkinAbreDias'), 'dia', 'dias')} antes e até ${plural(n('checkinFechaMin'), 'minuto', 'minutos')} antes da aula. `
    + `Quem cancela até ${plural(n('cancelaAteMin'), 'minuto', 'minutos')} antes ganha a reposição.`;
}

// A vaga experimental da turma saiu da tela: a aula experimental tem a grade
// própria (o "Para que é"). O que já estava gravado fica como está.
export const CAMPOS_DO_HORARIO = [['duracaoMin', 'Duração', 'Duração do horário'], ['vagas', 'Vagas', 'Vagas do horário']];
export const CAMPOS_DO_ADD = [['de', 'Das', 'time'], ['ate', 'Até', 'time'], ['intervaloMin', 'A cada (min)'], ['duracaoMin', 'Duração (min)'], ['vagas', 'Vagas']];

export function useGradeAberta({ db, appUser, edicao, mudar, grades, modalities, units, professores, fixos, erroFixos, onClose, soExp = false }) {
  // Sem o Stronix 2.0 não há turmas: o "Para que é" oferece só a aula experimental e a visita.
  const tipos = soExp ? TIPOS.filter(([t]) => t !== TIPOS_DE_GRADE.AULA) : TIPOS;
  const toast = useToast();
  const [problema, setProblema] = useState(null);
  const [aviso, setAviso] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [descartar, setDescartar] = useState(false);
  // A gravação pode ficar na fila (sem rede) depois de a gaveta fechar: a
  // resposta só mexe na gaveta que ainda está aberta, e o ref barra o duplo clique.
  const montada = useRef(false);
  const ocupada = useRef(false);
  const nomeRef = useRef(null);
  useEffect(() => { montada.current = true; return () => { montada.current = false; }; }, []);
  const { d, add, sel } = edicao;
  const original = d.id ? (grades || []).find((g) => g.id === d.id) : null;
  // A grade aberta sumiu da lista (excluída em outra aba): salvar a recriaria.
  const sumiu = Boolean(d.id) && !original && !salvando;
  // A grade gravada pode ter aluno fixo: sem a leitura dos fixos, salvar não confere as vagas.
  const esperaFixos = Boolean(d.id) && !fixos;
  const avisoFixos = !esperaFixos ? '' : (erroFixos ? 'Não deu para ler os horários fixos. Recarregue a página.' : 'Carregando os horários fixos…');
  const alterado = JSON.stringify(d) !== edicao.inicial;
  const previa = previaDaEdicao(edicao);
  const horario = sel ? d.horarios.find((h) => h.id === sel) : null;
  const modalidade = modalities.find((m) => m.id === d.modalidadeId);
  const resumo = resumoDaGrade(d);
  const deAula = d.tipo === TIPOS_DE_GRADE.AULA;
  const visita = d.tipo === TIPOS_DE_GRADE.VISITA;
  // Na grade de aulas cada horário é uma aula; nas outras, um horário da lista do Agendar.
  const um = deAula ? 'aula' : 'horário';
  const varios = deAula ? 'aulas' : 'horários';

  const setD = (fn) => { setProblema(null); mudar((e) => ({ ...e, d: fn(e.d) })); };
  const setCampo = (campo, v) => setD((x) => ({ ...x, [campo]: v }));
  const setAdd = (campo, v) => { setAviso(''); mudar((e) => ({ ...e, add: { ...e.add, [campo]: v } })); };
  const escolher = (id) => mudar((e) => ({ ...e, sel: id }));
  const mudarHorario = (campo, v) => setD((x) => ({ ...x, horarios: x.horarios.map((h) => (h.id === sel ? { ...h, [campo]: v } : h)) }));

  // Trocar de modalidade tira o professor que não dá aula nela.
  const trocarModalidade = (id) => setD((x) => {
    const p = professores.find((q) => q.id === x.professorId);
    const serve = p && Array.isArray(p.modalidadeIds) && p.modalidadeIds.includes(id);
    return { ...x, modalidadeId: id, professorId: serve ? x.professorId : '' };
  });
  // O tipo só se escolhe na grade nova: a grade de aulas pode ter aluno fixo e aula marcada.
  const trocarTipo = (tipo) => setD((x) => ({
    ...x, tipo, professorId: tipo === TIPOS_DE_GRADE.AULA ? x.professorId : '',
    modalidadeId: tipo === TIPOS_DE_GRADE.VISITA ? '' : x.modalidadeId,
    unitId: tipo === TIPOS_DE_GRADE.VISITA && !x.unitId && units.length === 1 ? units[0].id : x.unitId,
  }));
  const profs = modalidade ? professorsForModality(professores, modalities, modalidade.name) : [];
  // O professor gravado que saiu da lista (desligado) continua como opção, para a grade não mudar sozinha.
  const opcoesProf = d.professorId && !profs.some((p) => p.id === d.professorId)
    ? [...profs, { id: d.professorId, nome: professorNameById(professores, d.professorId) || d.professorName || 'Professor' }]
    : profs;

  const adicionar = () => {
    const novos = previaDaEdicao(edicao);
    if (!novos.length) return;
    setD((x) => ({ ...x, horarios: ordenarHorarios([...x.horarios, ...novos]) }));
    setAviso(novos.length === 1 ? '1 horário gerado.' : `${novos.length} horários gerados.`);
  };
  const usarEmTodas = () => setD((x) => ({
    ...x,
    horarios: x.horarios.map((h) => (h.inicio === horario.inicio
      ? { ...h, duracaoMin: horario.duracaoMin, vagas: horario.vagas, vagasExperimental: horario.vagasExperimental } : h)),
  }));
  // Horário com aluno fixo não sai: o aluno sai antes (sem os fixos lidos, o aviso de carga já aparece).
  const tirar = () => {
    if (esperaFixos) return;
    const p = problemaDeHorarioTirado({ antes: original, depois: { ...d, horarios: d.horarios.filter((h) => h.id !== sel) }, fixos });
    if (p) { setProblema(p); return; }
    setD((x) => ({ ...x, horarios: x.horarios.filter((h) => h.id !== sel) }));
    escolher(null);
  };

  // Durante a gravação o fechar não pergunta: a gravação segue na fila.
  const requestClose = () => {
    if (!salvando && alterado) setDescartar(true);
    else onClose();
  };

  const salvar = async () => {
    if (ocupada.current || sumiu || esperaFixos) return;
    // Com uma unidade só, a grade é dela, sem perguntar.
    const dd = !d.unitId && units.length === 1 ? { ...d, unitId: units[0].id } : d;
    const p = problemaDaGrade(dd, { grades: grades || [], modalities, professores, units })
      || problemaDeHorarioTirado({ antes: original, depois: dd, fixos }) || problemaDeVagasComFixos({ grade: dd, fixos });
    if (p) {
      setProblema(p);
      if (p.horarioId) escolher(p.horarioId);
      return;
    }
    ocupada.current = true;
    setSalvando(true);
    try {
      // A aula futura gravada segue as vagas da grade: não baixa abaixo dos já marcados.
      // Só a grade de aulas vira aula gravada (a de experimental e a de visita, nunca).
      if (dd.id && dd.tipo === TIPOS_DE_GRADE.AULA) {
        const pa = problemaDeVagasComAulas({ grade: dd, aulas: await aulasGravadasDaGrade({ db, gradeId: dd.id }), fixos, agora: new Date() });
        if (pa) {
          ocupada.current = false;
          if (!montada.current) return;
          setSalvando(false);
          setProblema(pa);
          if (pa.horarioId) escolher(pa.horarioId);
          return;
        }
      }
      await salvarGrade({ db, id: dd.id, payload: gradeDoRascunho(dd, { professores }), grades, appUser });
      toast.success('Grade salva.');
      if (montada.current) onClose();
    } catch (err) {
      console.error(err);
      toast.error('Não deu para salvar. Tente de novo.');
      ocupada.current = false;
      if (!montada.current) return;
      setProblema({ field: null, message: 'Não deu para salvar. Tente de novo.' });
      setSalvando(false);
    }
  };

  // A pergunta do Excluir é de cada tela: ela chama o `apagar` depois do sim.
  const podeExcluir = () => {
    if (ocupada.current || !original || esperaFixos) return false;
    const pf = problemaDeExcluirComFixos({ grade: original, fixos });
    if (pf) setProblema(pf);
    return !pf;
  };
  const apagar = async () => {
    if (ocupada.current) return;
    ocupada.current = true;
    setSalvando(true);
    try {
      await excluirGrade(db, original.id);
      toast.success('Grade excluída.');
      if (montada.current) onClose();
    } catch (err) {
      console.error(err);
      toast.error('Não deu para excluir. Tente de novo.');
      ocupada.current = false;
      if (!montada.current) return;
      setProblema({ field: null, message: 'Não deu para excluir. Tente de novo.' });
      setSalvando(false);
    }
  };

  const conflito = deAula ? conflitoDeProfessor(d, grades) : null;
  const diaDe = (id) => DIAS_DA_SEMANA.find((x) => x.id === Number(id));
  const errado = (campo) => problema?.field === campo || undefined;
  const addTexto = !add.dias.length ? 'Escolha os dias.'
    : (!inteiro(add.duracaoMin) || !inteiro(add.vagas) ? `Diga a duração e as vagas de cada ${um}.`
      : (previa.length ? `Os ${varios} novos aparecem tracejados no quadro.` : 'Esses horários já estão na grade.'));
  // O rodapé: o que falta para salvar, a grade que sumiu ou a espera dos fixos.
  const status = problema?.message || (sumiu ? 'Esta grade foi excluída em outro lugar.' : avisoFixos);
  const avisoDoConflito = conflito && `${professorNameById(professores, d.professorId) || d.professorName || 'Esse professor'} também dá aula na grade ${conflito.grade.name}, ${diaDe(conflito.outro.diaSemana)?.nome.toLowerCase()} às ${conflito.outro.inicio}. Confira antes de salvar.`;

  return {
    tipos, problema, aviso, salvando, descartar, setDescartar, nomeRef, d, add, sel, original, sumiu, esperaFixos, previa, horario, modalidade, resumo, deAula, visita, um, varios, setD, setCampo, setAdd,
    escolher, mudarHorario, trocarModalidade, trocarTipo, opcoesProf, adicionar, usarEmTodas, tirar, requestClose, salvar, podeExcluir, apagar, avisoDoConflito, diaDe, errado, addTexto, status,
  };
}
