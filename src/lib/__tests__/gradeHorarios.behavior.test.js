// @vitest-environment jsdom
// src/lib/__tests__/gradeHorarios.behavior.test.js
// A tela Grade de horários da STRONIX Gestão (e, no fim, a do Stronilead) montada de verdade (jsdom), com o Firestore falso
// respondendo a lista de stronix_grades e guardando o que a gaveta grava:
// os estados da tela, a lista, o quadro e a gaveta (professor da modalidade,
// "Adicionar vários", escolher e tirar horário, salvar, excluir e fechar).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const fs = vi.hoisted(() => ({ grades: [], fixos: [], aulas: [], leuFixos: false, fixosAoVivo: true, falha: false, setDoc: null, deleteDoc: null, ok: null }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  fs.setDoc = vi.fn(async () => {});
  fs.deleteDoc = vi.fn(async () => {});
  return {
    ...real,
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    doc: (col, id) => ({ tipo: 'doc', caminho: `${col.caminho}/${id ?? 'nova1'}`, id: id ?? 'nova1' }),
    serverTimestamp: () => 'agora',
    setDoc: (...a) => fs.setDoc(...a),
    deleteDoc: (...a) => fs.deleteDoc(...a),
    query: (col) => col,
    where: () => null,
    getDocs: async (col) => ({
      docs: (col.caminho.endsWith('stronix_agenda_aulas') ? fs.aulas : []).map((a) => ({ id: a.id, data: () => ({ ...a }) })),
    }),
    onSnapshot: (ref, ok, erro) => {
      if (ref.caminho.endsWith('stronix_agenda_fixos')) {
        fs.leuFixos = true;
        if (fs.fixosAoVivo) ok({ docs: fs.fixos.map((f) => ({ id: f.id, data: () => ({ ...f }) })) });
        return () => {};
      }
      fs.ok = ok;
      if (fs.falha) erro(new Error('negado'));
      else ok({ docs: fs.grades.map((g) => ({ id: g.id, data: () => ({ ...g }) })) });
      return () => {};
    },
  };
});

const { GradeHorariosView } = await import('../../views/agenda/GradeHorariosView.jsx');
const { GradeGestao } = await import('../../views/agenda/gestao/GradeGestao.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MODS = [{ id: 'm1', name: 'Pilates' }, { id: 'm2', name: 'Funcional' }, { id: 'm3', name: 'Musculação' }];
const PROFS = [
  { id: 'p1', nome: 'Rafael', modalidadeIds: ['m1'], ativo: true },
  { id: 'p2', nome: 'Camila', modalidadeIds: ['m2'], ativo: true },
  { id: 'p3', nome: 'Lívia', modalidadeIds: ['m1', 'm2'], ativo: true },
];
const PRAZOS = { checkinAbreDias: 3, checkinFechaMin: 5, cancelaAteMin: 10, filaFechaMin: 30 };
const GRADES = [
  {
    id: 'g1', name: 'Pilates manhã', modalidadeId: 'm1', professorId: 'p1', professorName: 'Rafael', unitId: 'u1', ativo: true, order: 1, prazos: PRAZOS,
    horarios: [
      { id: 'h1', diaSemana: 1, inicio: '06:00', duracaoMin: 50, vagas: 4, vagasExperimental: 1 },
      { id: 'h2', diaSemana: 2, inicio: '06:00', duracaoMin: 50, vagas: 4, vagasExperimental: 1 },
    ],
  },
  {
    id: 'g2', name: 'Funcional noite', modalidadeId: 'm2', professorId: 'p2', professorName: 'Camila', unitId: 'u1', ativo: false, order: 2, prazos: PRAZOS,
    horarios: [{ id: 'h3', diaSemana: 3, inicio: '20:30', duracaoMin: 50, vagas: 8, vagasExperimental: 0 }],
  },
];

let root = null;
async function montar({ View = GradeGestao, ...props } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/acad/grade-de-horarios'] }, h(ToastContext.Provider, { value: toast },
      h(View, {
        db: {}, appUser: { id: 'u-gestor', tenantId: 'acad', role: 'admin', tenantModules: ['faltosos'] },
        modalities: MODS, units: [{ id: 'u1', name: 'Sede' }], professores: PROFS, listenersActive: true, ...props,
      }))));
  });
}
beforeEach(() => {
  fs.grades = GRADES.map((g) => ({ ...g, horarios: g.horarios.map((x) => ({ ...x })) }));
  fs.falha = false;
  fs.fixos = [];
  fs.aulas = [];
  fs.fixosAoVivo = true;
  fs.leuFixos = false;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fs.setDoc.mockReset();
  fs.setDoc.mockImplementation(async () => {});
  fs.deleteDoc.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
});

const botao = (texto, raiz = document) => [...raiz.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const gaveta = () => document.querySelector('[data-slot="sheet-content"]');
const rotulado = (rotulo, raiz = gaveta()) => raiz.querySelector(`[aria-label="${rotulo}"]`);
const campo = (rotulo) => {
  const label = [...gaveta().querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo && l.htmlFor);
  return label ? document.getElementById(label.htmlFor) : rotulado(rotulo);
};
const digitar = async (input, texto) => {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, texto);
  await act(async () => {
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
};
const estados = () => [...gaveta().querySelectorAll('[role="status"]')].map((s) => s.textContent);
const lista = () => document.querySelector('[aria-label="Grades"]');
const linhaDaGrade = (nome) => [...lista().querySelectorAll('button')].find((b) => b.textContent.includes(nome));
const grupo = (nome) => gaveta().querySelector(`[role="group"][aria-label="${nome}"]`);
const escolherModalidade = async (nome) => clicar(botao(nome, grupo('Modalidade')));
const escolherProfessor = async (nome) => clicar(botao(nome, grupo('Professor')));
const opcoesDoProfessor = () => [...(grupo('Professor')?.querySelectorAll('button') || [])].map((b) => b.textContent);
const professorEscolhido = () => grupo('Professor').querySelector('[aria-pressed="true"]')?.textContent;
const quadro = () => document.querySelector('[aria-label="Quadro da semana"]');
// A janela que pergunta por cima da gaveta.
const janela = () => document.querySelector('[data-slot="dialog-content"]');

describe('estados da tela', () => {
  it('sem grade mostra o vazio e o Nova grade', async () => {
    fs.grades = [];
    await montar();
    expect(document.body.textContent).toContain('Nenhuma grade aindaMonte a primeira para definir os horários das aulas, da aula experimental ou da visita.');
    expect(botao('Nova grade')).toBeTruthy();
  });

  it('sem modalidade mostra o aviso com o link e esconde o Nova grade', async () => {
    fs.grades = [];
    await montar({ modalities: [] });
    expect(document.body.textContent).toContain('Cadastre uma modalidade antes de montar a grade.');
    expect(document.querySelector('a[href="/acad/configuracoes/modalidades"]')).toBeTruthy();
    expect(botao('Nova grade')).toBeUndefined();
  });

  it('a falha na leitura mostra o aviso e o Tentar de novo lê de novo', async () => {
    fs.falha = true;
    await montar();
    expect(document.body.textContent).toContain('Não deu para carregar as grades');
    fs.falha = false;
    await clicar(botao('Tentar de novo'));
    expect(document.body.textContent).not.toContain('Não deu para carregar as grades');
    expect(linhaDaGrade('Pilates manhã')).toBeTruthy();
  });
});

describe('lista e quadro', () => {
  it('a lista agrupa por modalidade, com o resumo e a etiqueta Inativa', async () => {
    await montar();
    const texto = lista().textContent;
    expect(texto.indexOf('Pilates manhã')).toBeLessThan(texto.indexOf('Funcional noite'));
    expect(linhaDaGrade('Pilates manhã').textContent).toContain('2 aulas');
    expect(linhaDaGrade('Pilates manhã').textContent).toContain('8 vagas');
    expect(linhaDaGrade('Pilates manhã').textContent).toContain('Rafael');
    expect(linhaDaGrade('Funcional noite').textContent).toContain('Inativa');
    expect(texto).toContain('Musculação');
    expect(document.body.textContent).toContain('Hoje são 2 aulas e 8 vagas por semana');
  });

  it('o quadro mostra cada aula como um botão com nome', async () => {
    await montar();
    expect(rotulado('Pilates manhã, segunda 06:00, 4 vagas', quadro()).tagName).toBe('BUTTON');
    expect(rotulado('Funcional noite, quarta 20:30, 8 vagas, inativa', quadro())).toBeTruthy();
  });

  it('clicar numa aula do quadro abre a grade com o horário escolhido', async () => {
    await montar();
    await clicar(rotulado('Pilates manhã, terça 06:00, 4 vagas', quadro()));
    expect(gaveta().textContent).toContain('Pilates manhã');
    expect(rotulado('Vagas do horário').value).toBe('4');
    expect(gaveta().textContent).toContain('Terça');
  });
});

describe('gaveta', () => {
  it('Nova grade abre com os prazos padrão', async () => {
    await montar();
    await clicar(botao('Nova grade'));
    expect(gaveta()).toBeTruthy();
    expect(rotulado('Check-in abre, dias antes').value).toBe('3');
    expect(rotulado('Fila de espera fecha, minutos antes').value).toBe('30');
    expect(rotulado('Cancela e repõe até, minutos antes').value).toBe('10');
    expect(rotulado('Check-in fecha, minutos antes').value).toBe('5');
    expect(gaveta().textContent).toContain('O aluno marca a partir de 3 dias antes e até 5 minutos antes da aula.');
  });

  it('o professor oferecido é só o da modalidade, e trocar de modalidade limpa quem não a tem', async () => {
    await montar();
    await clicar(botao('Nova grade'));
    await escolherModalidade('Pilates');
    expect(opcoesDoProfessor()).toEqual(['Rafael', 'Lívia']);
    await escolherProfessor('Rafael');
    await escolherModalidade('Funcional');
    expect(professorEscolhido()).toBeUndefined();
    expect(opcoesDoProfessor()).toEqual(['Camila', 'Lívia']);
    await escolherProfessor('Lívia');
    await escolherModalidade('Pilates');
    expect(professorEscolhido()).toBe('Lívia');
  });

  it('Adicionar vários gera as aulas e anuncia', async () => {
    await montar();
    await clicar(botao('Nova grade'));
    await escolherModalidade('Pilates');
    for (const d of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex']) await clicar(botao(d, gaveta()));
    await digitar(campo('Das'), '06:00');
    await digitar(campo('Até'), '12:00');
    await digitar(campo('A cada (min)'), '60');
    await digitar(campo('Duração (min)'), '50');
    await digitar(campo('Vagas'), '4');
    await clicar(botao('Adicionar 30 aulas', gaveta()));
    expect(estados()).toContain('30 horários gerados.');
    expect(gaveta().querySelectorAll('[aria-label^="Segunda "]').length).toBe(6);
  });

  it('salvar sem nome diz o que falta e não grava', async () => {
    await montar();
    await clicar(botao('Nova grade'));
    await clicar(botao('Salvar', gaveta()));
    expect(estados()).toContain('Dê um nome à grade.');
    expect(fs.setDoc).not.toHaveBeenCalled();
  });

  it('salvar a grade válida grava as treze chaves e fecha', async () => {
    await montar();
    await clicar(botao('Nova grade'));
    await digitar(campo('Nome'), 'Pilates tarde');
    await escolherModalidade('Pilates');
    await escolherProfessor('Rafael');
    await clicar(botao('Seg', gaveta()));
    await digitar(campo('Das'), '14:00');
    await digitar(campo('Até'), '15:00');
    await digitar(campo('A cada (min)'), '60');
    await digitar(campo('Duração (min)'), '50');
    await digitar(campo('Vagas'), '4');
    await clicar(botao('Adicionar 1 aula', gaveta()));
    await clicar(botao('Salvar', gaveta()));
    expect(fs.setDoc).toHaveBeenCalledTimes(1);
    const dados = fs.setDoc.mock.calls[0][1];
    expect(Object.keys(dados)).toHaveLength(13);
    expect(dados).toMatchObject({ name: 'Pilates tarde', modalidadeId: 'm1', professorId: 'p1', professorName: 'Rafael', unitId: 'u1', ativo: true, prazos: PRAZOS });
    expect(dados.horarios).toEqual([expect.objectContaining({ diaSemana: 1, inicio: '14:00', duracaoMin: 50, vagas: 4, vagasExperimental: 0 })]);
    expect(gaveta()).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Grade salva.');
  });

  // Bug do Johnny (10/12/2026): a grade da aula experimental pedia professor
  // ("Escolha um professor dessa modalidade."). Com "Para que é", ela não pede.
  it('a grade de aula experimental salva sem professor e sem prazos', async () => {
    await montar();
    await clicar(botao('Nova grade'));
    await clicar([...gaveta().querySelectorAll('button')].find((b) => b.textContent.startsWith('Aula experimental')));
    expect(opcoesDoProfessor()).toEqual([]);
    expect(gaveta().textContent).not.toContain('Professor');
    expect(gaveta().textContent).not.toContain('Check-in abre');
    await digitar(campo('Nome'), 'Experimental de pilates');
    await escolherModalidade('Pilates');
    await clicar(botao('Seg', gaveta()));
    await digitar(campo('Das'), '14:00');
    await digitar(campo('Até'), '16:00');
    await digitar(campo('A cada (min)'), '60');
    await digitar(campo('Duração (min)'), '60');
    await digitar(campo('Vagas'), '2');
    await clicar(botao('Adicionar 2 horários', gaveta()));
    await clicar(botao('Salvar', gaveta()));
    expect(fs.setDoc).toHaveBeenCalledTimes(1);
    const dados = fs.setDoc.mock.calls[0][1];
    expect(dados).toMatchObject({ tipo: 'experimental', modalidadeId: 'm1', professorId: '', professorName: '', prazos: PRAZOS });
    expect(dados.horarios.map((x) => x.inicio)).toEqual(['14:00', '15:00']);
  });

  it('a grade de visita pede a unidade, não a modalidade, e na lista fica no grupo Visita', async () => {
    fs.grades.push({ id: 'g9', tipo: 'visita', name: 'Visitas da sede', modalidadeId: '', unitId: 'u1', professorId: '', professorName: '', ativo: true, order: 3, prazos: PRAZOS,
      horarios: [{ id: 'h9', diaSemana: 4, inicio: '18:00', duracaoMin: 60, vagas: 2, vagasExperimental: 0 }] });
    await montar();
    expect(lista().textContent).toContain('Visitas da sedeVisita, Sede, 1 horário, 2 vagas');
    await clicar(linhaDaGrade('Visitas da sede'));
    expect(grupo('Modalidade')).toBeNull();
    expect(grupo('Unidade')).not.toBeNull();
    expect(gaveta().textContent).toContain('Para mudar, crie outra grade.');
    await clicar(botao('Salvar', gaveta()));
    expect(fs.setDoc.mock.calls[0][1]).toMatchObject({ tipo: 'visita', unitId: 'u1', modalidadeId: '', professorId: '' });
  });

  it('mudar as vagas de um horário escolhido pela lista mantém o id dele', async () => {
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    expect(gaveta().textContent).toContain('Toque numa aula para mudar as vagas ou tirar o horário.');
    await clicar(rotulado('Segunda 06:00, 4 vagas'));
    await digitar(rotulado('Vagas do horário'), '6');
    await clicar(botao('Salvar', gaveta()));
    const { horarios } = fs.setDoc.mock.calls[0][1];
    expect(horarios.find((x) => x.id === 'h1')).toMatchObject({ vagas: 6, diaSemana: 1 });
    expect(horarios.find((x) => x.id === 'h2')).toMatchObject({ vagas: 4 });
  });

  it('Usar em todas as 06:00 leva as vagas aos outros dias da mesma hora', async () => {
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(rotulado('Segunda 06:00, 4 vagas'));
    await digitar(rotulado('Vagas do horário'), '6');
    await clicar(botao('Usar em todas as 06:00', gaveta()));
    expect(rotulado('Terça 06:00, 6 vagas')).toBeTruthy();
  });

  it('Tirar este horário remove só ele', async () => {
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(rotulado('Segunda 06:00, 4 vagas'));
    await clicar(botao('Tirar este horário', gaveta()));
    expect(rotulado('Segunda 06:00, 4 vagas')).toBeNull();
    expect(rotulado('Terça 06:00, 4 vagas')).toBeTruthy();
    await clicar(botao('Salvar', gaveta()));
    expect(fs.setDoc.mock.calls[0][1].horarios.map((x) => x.id)).toEqual(['h2']);
  });

  it('Excluir pede confirmação e apaga', async () => {
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(botao('Excluir a grade', gaveta()));
    expect(janela().textContent).toContain('Excluir a grade Pilates manhã?');
    await clicar(botao('Manter a grade', janela()));
    expect(fs.deleteDoc).not.toHaveBeenCalled();
    await clicar(botao('Excluir a grade', gaveta()));
    await clicar(botao('Excluir', janela()));
    expect(fs.deleteDoc).toHaveBeenCalledTimes(1);
    expect(fs.deleteDoc.mock.calls[0][0].id).toBe('g1');
    expect(gaveta()).toBeNull();
  });

  it('fechar com alteração pergunta antes, e sem alteração fecha direto', async () => {
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(botao('Cancelar', gaveta()));
    expect(gaveta()).toBeNull();
    await clicar(linhaDaGrade('Pilates manhã'));
    await digitar(campo('Nome'), 'Pilates cedo');
    await clicar(botao('Cancelar', gaveta()));
    expect(janela().textContent).toContain('Descartar as alterações?');
    await clicar(botao('Continuar editando', janela()));
    expect(campo('Nome').value).toBe('Pilates cedo');
    await clicar(botao('Cancelar', gaveta()));
    await clicar(botao('Descartar', janela()));
    expect(gaveta()).toBeNull();
    expect(fs.setDoc).not.toHaveBeenCalled();
  });
});

describe('revisão', () => {
  const pendente = () => { let fim; const p = new Promise((r) => { fim = r; }); return { p, fim }; };
  const esperarFoco = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

  it('sem rede, o Cancelar fecha durante a gravação, e a resposta não mexe na gaveta aberta depois', async () => {
    const g = pendente();
    fs.setDoc.mockImplementationOnce(() => g.p);
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await digitar(campo('Nome'), 'Pilates cedo');
    await clicar(botao('Salvar', gaveta()));
    await clicar(botao('Cancelar', gaveta()));
    expect(gaveta()).toBeNull();
    await clicar(linhaDaGrade('Funcional noite'));
    await act(async () => { g.fim(); await g.p; });
    expect(gaveta()).toBeTruthy();
    expect(campo('Nome').value).toBe('Funcional noite');
    expect(toast.success).toHaveBeenCalledWith('Grade salva.');
  });

  it('a falha ao salvar avisa no rodapé e no toast', async () => {
    fs.setDoc.mockImplementationOnce(async () => { throw new Error('negado'); });
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(botao('Salvar', gaveta()));
    expect(estados()).toContain('Não deu para salvar. Tente de novo.');
    expect(toast.error).toHaveBeenCalledWith('Não deu para salvar. Tente de novo.');
    expect(gaveta()).toBeTruthy();
  });

  it('o duplo clique no Salvar grava uma vez só', async () => {
    const g = pendente();
    fs.setDoc.mockImplementationOnce(() => g.p);
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    const salvar = botao('Salvar', gaveta());
    await act(async () => { salvar.click(); salvar.click(); });
    expect(fs.setDoc).toHaveBeenCalledTimes(1);
    await act(async () => { g.fim(); await g.p; });
  });

  it('a grade excluída em outra aba avisa e desliga o Salvar', async () => {
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await act(async () => { fs.ok({ docs: fs.grades.filter((x) => x.id !== 'g1').map((x) => ({ id: x.id, data: () => ({ ...x }) })) }); });
    expect(estados()).toContain('Esta grade foi excluída em outro lugar.');
    expect(botao('Salvar', gaveta()).getAttribute('aria-disabled')).toBe('true');
    await clicar(botao('Salvar', gaveta()));
    expect(fs.setDoc).not.toHaveBeenCalled();
  });

  it('fechar a gaveta aberta pelo estado vazio devolve o foco ao Nova grade do cabeçalho', async () => {
    fs.grades = [];
    await montar();
    const botoes = [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Nova grade');
    expect(botoes).toHaveLength(2);
    await clicar(botoes[1]);
    await clicar(botao('Cancelar', gaveta()));
    await esperarFoco();
    expect(document.activeElement).toBe(botao('Nova grade'));
  });

  it('com a gaveta aberta, as aulas do quadro saem do Tab', async () => {
    await montar();
    expect(rotulado('Pilates manhã, segunda 06:00, 4 vagas', quadro()).tabIndex).toBe(0);
    await clicar(linhaDaGrade('Pilates manhã'));
    expect(rotulado('Pilates manhã, segunda 06:00, 4 vagas', quadro()).tabIndex).toBe(-1);
  });
});

describe('vagas e alunos fixos', () => {
  const FIXOS = [{
    id: 'g1_h1', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'm1',
    alunos: ['Ana Lima', 'Bruno', 'Carla'].map((nome, i) => ({ leadId: `l${i}`, nome, desde: '2026-12-01', porUid: 'u' })),
  }];
  const baixarVagas = async (n) => {
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(rotulado('Segunda 06:00, 4 vagas'));
    await digitar(rotulado('Vagas do horário'), n);
    await clicar(botao('Salvar', gaveta()));
  };

  it('baixar as vagas abaixo dos fixos avisa com os nomes e não grava', async () => {
    fs.fixos = FIXOS;
    await montar();
    await baixarVagas('2');
    expect(fs.setDoc).not.toHaveBeenCalled();
    expect(estados()).toContain('O horário de segunda às 06:00 tem 3 alunos fixos: Ana, Bruno e Carla. Tire algum antes de baixar as vagas.');
  });

  it('com vagas suficientes para os fixos grava', async () => {
    fs.fixos = FIXOS;
    await montar();
    await baixarVagas('3');
    expect(fs.setDoc).toHaveBeenCalledTimes(1);
    expect(fs.setDoc.mock.calls[0][1].horarios.find((x) => x.id === 'h1')).toMatchObject({ vagas: 3 });
  });

  const marcados = (dia) => ({
    id: `g1_${dia}_0600`, gradeId: 'g1', horarioId: 'h1', dia, inicio: '06:00', vagas: 4, status: 'aberta', fila: [],
    reservas: ['a', 'b', 'c'].map((leadId) => ({ leadId, nome: leadId, origem: 'checkin', status: 'marcada' })),
  });

  it('baixar as vagas abaixo dos marcados de uma aula futura gravada avisa e não grava', async () => {
    fs.aulas = [marcados('2099-01-05')];
    await montar();
    await baixarVagas('2');
    expect(fs.setDoc).not.toHaveBeenCalled();
    expect(estados()).toContain('A aula de segunda, 05/01 às 06:00 já tem 3 alunos marcados. Baixe as vagas depois dessa aula, ou cancele algum aluno.');
  });

  it('a aula que já passou não segura as vagas', async () => {
    fs.aulas = [marcados('2020-01-06')];
    await montar();
    await baixarVagas('2');
    expect(fs.setDoc).toHaveBeenCalledTimes(1);
  });

  it('tirar um horário com aluno fixo recusa e o horário fica', async () => {
    fs.fixos = FIXOS;
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(rotulado('Segunda 06:00, 4 vagas'));
    await clicar(botao('Tirar este horário', gaveta()));
    expect(rotulado('Segunda 06:00, 4 vagas')).toBeTruthy();
    expect(estados()).toContain('O horário de segunda às 06:00 tem 3 alunos fixos, que precisam sair antes, pela aba Frequência da ficha ou pela gaveta da aula.');
  });

  it('tirar um horário sem aluno fixo continua livre', async () => {
    fs.fixos = FIXOS;
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(rotulado('Terça 06:00, 4 vagas'));
    await clicar(botao('Tirar este horário', gaveta()));
    expect(rotulado('Terça 06:00, 4 vagas')).toBeNull();
  });

  it('excluir a grade com aluno fixo recusa sem perguntar e sem apagar', async () => {
    fs.fixos = FIXOS;
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(botao('Excluir a grade', gaveta()));
    expect(janela()).toBeNull();
    expect(fs.deleteDoc).not.toHaveBeenCalled();
    expect(estados()).toContain('A grade tem 3 alunos fixos, que precisam sair antes, pela aba Frequência da ficha ou pela gaveta da aula.');
  });

  it('antes de ler os fixos, tirar horário e excluir esperam', async () => {
    fs.fixosAoVivo = false;
    await montar();
    await clicar(linhaDaGrade('Pilates manhã'));
    await clicar(rotulado('Terça 06:00, 4 vagas'));
    await clicar(botao('Tirar este horário', gaveta()));
    expect(rotulado('Terça 06:00, 4 vagas')).toBeTruthy();
    await clicar(botao('Excluir a grade', gaveta()));
    expect(janela()).toBeNull();
    expect(fs.deleteDoc).not.toHaveBeenCalled();
    expect(estados()).toContain('Carregando os horários fixos…');
  });

  it('antes de ler os fixos, o Salvar espera e não grava', async () => {
    fs.fixosAoVivo = false;
    await montar();
    await baixarVagas('2');
    expect(fs.setDoc).not.toHaveBeenCalled();
    expect(botao('Salvar', gaveta()).getAttribute('aria-disabled')).toBe('true');
    expect(estados()).toContain('Carregando os horários fixos…');
  });
});

// Sem o Stronix 2.0 (Johnny, 10/12/2026: a Agenda e a Grade valem para todas as
// academias), a Grade só tem os horários de aula experimental e de visita.
describe('sem o Stronix 2.0', () => {
  const semModulo = { View: GradeHorariosView, appUser: { id: 'u-gestor', tenantId: 'acad', role: 'admin', tenantModules: [] } };

  it('esconde as grades de aulas e não lê os horários fixos', async () => {
    fs.grades.push({ id: 'g9', tipo: 'experimental', name: 'Experimental de pilates', modalidadeId: 'm1', unitId: 'u1', professorId: '', professorName: '', ativo: true, order: 3, prazos: PRAZOS,
      horarios: [{ id: 'h9', diaSemana: 4, inicio: '14:00', duracaoMin: 60, vagas: 2, vagasExperimental: 0 }] });
    await montar(semModulo);
    expect(lista().textContent).toContain('Experimental de pilates');
    expect(lista().textContent).not.toContain('Pilates manhã');
    expect(lista().textContent).not.toContain('Funcional noite');
    expect(document.body.textContent).toContain('Os horários de aula experimental e de visita, com as vagas.');
    expect(fs.leuFixos).toBe(false);
  });

  it('a grade nova nasce de aula experimental e não oferece Aulas', async () => {
    fs.grades = [];
    await montar(semModulo);
    expect(document.body.textContent).toContain('Nenhuma grade ainda. Monte a primeira para definir os horários da aula experimental ou da visita.');
    await clicar(botao('Nova grade'));
    const tipos = gaveta().querySelector('[role="radiogroup"][aria-label="Para que é a grade"]');
    const nomes = [...tipos.querySelectorAll('[role="radio"]')].map((r) => r.textContent);
    expect(nomes.some((n) => n.includes('Aula experimental'))).toBe(true);
    expect(nomes.some((n) => n.includes('Visita'))).toBe(true);
    expect(nomes.some((n) => /^Aulas/.test(n))).toBe(false);
    expect(gaveta().querySelector('#gr-prof')).toBeNull();
    expect(fs.leuFixos).toBe(false);
  });

  it('só com a unidade, sem modalidade, deixa montar a grade da visita', async () => {
    fs.grades = [];
    await montar({ ...semModulo, modalities: [] });
    expect(document.body.textContent).not.toContain('Cadastre uma');
    expect(botao('Nova grade')).toBeTruthy();
  });

  // As regras são as mesmas da Gestão (useGradeAberta): aqui, que a tela do
  // Stronilead continua ligada nelas.
  it('monta, salva, tira horário e exclui a grade da aula experimental', async () => {
    fs.grades = [];
    await montar(semModulo);
    await clicar(botao('Nova grade'));
    await digitar(campo('Nome'), 'Experimental de pilates');
    await clicar([...gaveta().querySelectorAll('[role="radiogroup"][aria-label="Modalidade"] [role="radio"]')].find((r) => r.textContent.includes('Pilates')));
    for (const d of ['Seg', 'Ter']) await clicar(botao(d, gaveta()));
    await digitar(campo('Das'), '14:00');
    await digitar(campo('Até'), '15:00');
    await digitar(campo('A cada (min)'), '60');
    await digitar(campo('Duração (min)'), '60');
    await digitar(campo('Vagas'), '2');
    await clicar(botao('Adicionar 2 horários', gaveta()));
    await clicar(rotulado('Terça 14:00, 2 vagas'));
    await clicar(botao('Tirar este horário', gaveta()));
    await clicar(botao('Salvar', gaveta()));
    const dados = fs.setDoc.mock.calls[0][1];
    expect(dados).toMatchObject({ tipo: 'experimental', modalidadeId: 'm1', professorId: '' });
    expect(dados.horarios).toHaveLength(1);
    await act(async () => { fs.ok({ docs: [{ id: 'g9', data: () => dados }] }); });
    const confirmar = vi.fn(() => true);
    vi.stubGlobal('confirm', confirmar);
    await clicar(linhaDaGrade('Experimental de pilates'));
    await clicar(botao('Excluir', gaveta()));
    expect(confirmar).toHaveBeenCalledWith('Excluir a grade "Experimental de pilates"?');
    expect(fs.deleteDoc.mock.calls[0][0].id).toBe('g9');
  });

  it('fechar com alteração pergunta antes de descartar', async () => {
    fs.grades = [];
    await montar(semModulo);
    await clicar(botao('Nova grade'));
    await digitar(campo('Nome'), 'Visitas');
    await clicar(botao('Cancelar', gaveta()));
    expect(gaveta().textContent).toContain('Descartar as alterações?');
    await clicar(botao('Continuar editando', gaveta()));
    expect(campo('Nome').value).toBe('Visitas');
    await clicar(botao('Cancelar', gaveta()));
    await clicar(botao('Descartar', gaveta()));
    expect(gaveta()).toBeNull();
  });
});
