// @vitest-environment jsdom
// O Início (spec 2026-11-29-inicio), em jsdom: a tela de cada papel (os três
// números, as metas ou a turma do professor), e o "Marcar como lidas",
// que chama o mesmo markAllSeen do sino. As leituras são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const m = vi.hoisted(() => ({ metas: [], faltosos: [], aulas: [], turma: null, niveis: null, erroMetas: false }));
vi.mock('../../hooks/useMetasDoMes.js', () => ({ useMetasDoMes: ({ mes, active }) => ({ mes, metas: active ? (m.erroMetas ? [] : m.metas) : null, erro: Boolean(active && m.erroMetas) }) }));
vi.mock('../../hooks/useNiveisDaAcademia.js', () => ({ useNiveisDaAcademia: () => ({ niveis: m.niveis || [{ id: 'meta', nome: 'Meta' }], carregado: true, erro: false }) }));
vi.mock('../../hooks/useTitulosDoFit.js', () => ({ useTitulosDoFit: ({ active }) => (active ? [] : null) }));
vi.mock('../../hooks/useTitulosPagosDoMes.js', () => ({ useTitulosPagosDoMes: () => [] }));
vi.mock('../../hooks/useTitulosEstornadosDoMes.js', () => ({ useTitulosEstornadosDoMes: () => [] }));
// A prévia da comissão tem teste próprio (inicioComissao.behavior.test.js).
vi.mock('../../hooks/useComissoes.js', () => ({ useComissoes: () => ({ config: null, regras: null, erro: false }) }));
vi.mock('../../hooks/useClientesDoProfessor.js', () => ({ useClientesDoProfessor: ({ professorId }) => ({ leads: professorId ? m.turma : null, erro: false }) }));
vi.mock('../../hooks/useFaltososDoProfessor.js', () => ({ useFaltososDoProfessor: ({ professorId }) => ({ estados: professorId ? m.faltosos : [], leadsById: new Map() }) }));
vi.mock('../../hooks/useAulasDeHojeDoProfessor.js', () => ({ useAulasDeHojeDoProfessor: ({ professorId }) => ({ aulas: professorId ? m.aulas : [], carregando: false, erro: false }) }));
const { InicioView } = await import('../../views/inicio/InicioView.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const AGORA = new Date(2026, 10, 20, 15, 0);
const D = (y, mes, d, hh = 10) => new Date(y, mes - 1, d, hh);
const T = 'academia-alpha';
const MOD = ['faltosos'];
const planos = [{ id: 'p1', name: 'Clube+ Start', modalityIds: ['pil'] }];
const contratos = [
  { id: 'k1', leadId: 'l1', consultantId: 'ana', planId: 'p1', value: 1200, status: 'ativo', durationMonths: 12, createdAt: D(2026, 11, 2), startsAt: D(2026, 11, 2), endsAt: D(2027, 11, 2) },
  { id: 'k2', leadId: 'l2', consultantId: 'bruno', planId: 'p1', value: 3000, status: 'ativo', durationMonths: 12, createdAt: D(2026, 10, 5), startsAt: D(2026, 10, 5), endsAt: D(2027, 10, 5) },
];
const config = { contratos, planos, modalities: [{ id: 'pil', name: 'Pilates' }], professores: [{ id: 'prof1', name: 'Heloísa', modalidadeIds: ['pil'] }] };

let root = null;
async function montar(props, cfg = config) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/${T}/inicio`] },
      h(GeneralConfigContext.Provider, { value: cfg },
        h(InicioView, { db: {}, tenantId: T, agora: AGORA, avisos: { leads: [], handoffLeads: [], cancelamentos: [], seenIds: [], lastSeenReferralsAt: 0 }, ...props }))));
  });
  return container;
}
afterEach(async () => {
  m.niveis = null;
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  Object.assign(m, { metas: [], faltosos: [], aulas: [], turma: null, erroMetas: false });
});

const texto = () => document.body.textContent;

describe('o Início de cada papel', () => {
  it('o gestor vê a academia, com o faturamento contra a meta e as metas em anéis', async () => {
    m.metas = [{ id: 'mf', tipo: 'faturamento', alvo: 300000, divisao: [] }];
    await montar({ appUser: { id: 'g1', name: 'Johnny Bittencourt', role: 'admin', tenantModules: MOD } });
    expect(texto()).toContain('Boa tarde, Johnny');
    expect(texto()).toContain('Sexta-feira, 20 de novembro · a academia hoje');
    expect(texto()).toContain('Alunos ativos');
    expect(texto()).toContain('Novos clientes em novembro');
    expect(texto()).toContain('Faturamento do mês');
    // R$ 1.200 de R$ 3.000: 40% da meta.
    expect(texto()).toContain('40% da meta');
    expect(texto()).toContain('Metas de novembro');
    expect(texto()).toContain('Faltam 60%');
    const ver = [...document.body.querySelectorAll('a')].find((a) => a.textContent === 'Ver metas');
    expect(ver.getAttribute('href')).toBe(`/${T}/configuracoes/metas`);
  });

  it('o consultor vê a parte dele e as tarefas de hoje, sem série', async () => {
    m.metas = [{ id: 'mf', tipo: 'faturamento', alvo: 300000, divisao: [{ userId: 'ana', alvo: 100000 }] }];
    await montar({ appUser: { id: 'ana', name: 'Ana Souza', role: 'consultant', tenantModules: MOD }, tarefas: { total: 12, pendentes: 8 } });
    expect(texto()).toContain('Seus clientes ativos');
    expect(texto()).toContain('Seus novos clientes');
    expect(texto()).toContain('Tarefas de hoje');
    expect(texto()).toContain('4 já feitas');
    expect(texto()).toContain('Suas metas de novembro');
    // A parte dela: R$ 1.200 de R$ 1.000.
    expect(texto()).toContain('Batida');
  });

  it('com níveis, as metas dizem o nível batido e o que falta para o próximo', async () => {
    m.niveis = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }];
    m.metas = [{ id: 'mf', tipo: 'faturamento', alvo: 100000, divisao: [{ userId: 'ana', alvo: 100000 }], niveis: { super: { alvo: 150000, divisao: [{ userId: 'ana', alvo: 150000 }] } } }];
    await montar({ appUser: { id: 'g1', name: 'Johnny Bittencourt', role: 'admin', tenantModules: MOD } });
    // R$ 1.200 contra a Meta de R$ 1.000 e a Supermeta de R$ 1.500.
    expect(texto()).toMatch(/Meta batida · faltam R\$\s?300,00 para a Supermeta/);
    expect(texto()).toContain('80%');
  });

  it('o professor vê a turma, os faltosos e as aulas, e o bloco Sua turma hoje', async () => {
    m.turma = [{ id: 'l1', professorId: 'prof1' }, { id: 'l2', professorId: 'prof1' }];
    m.faltosos = [
      { id: 'f1', status: 'faltando', inicioFalta: '2026-11-01', urgente: true, tarefa: { status: 'pendente', inicioFalta: '2026-11-01' } },
      { id: 'f2', status: 'faltando', inicioFalta: '2026-11-03', tarefa: { status: 'pendente', inicioFalta: '2026-11-03' } },
      { id: 'f3', status: 'voltou' },
    ];
    m.aulas = [{ id: 'a1', scheduledFor: new Date(2026, 10, 20, 18, 0) }];
    await montar({ appUser: { id: 'u6', name: 'Heloísa', role: 'professor', professorId: 'prof1', tenantModules: MOD } });
    expect(texto()).toContain('Alunos na sua turma');
    expect(texto()).toContain('Faltosos para chamar');
    expect(texto()).toContain('1 urgente');
    expect(texto()).toContain('a próxima às 18:00');
    expect(texto()).toContain('Sua turma hoje');
    expect(texto()).toContain('2 alunos faltando para chamar e 1 aula experimental hoje.');
    expect(texto()).not.toContain('Metas de novembro');
  });
});

describe('enquanto carrega e quando falha', () => {
  const gestor = { id: 'g1', name: 'Johnny Bittencourt', role: 'admin', tenantModules: MOD };

  it('sem os contratos, os números ficam sem valor e dizem que estão lendo, nunca zero', async () => {
    m.metas = [{ id: 'mf', tipo: 'faturamento', alvo: 300000, divisao: [] }];
    await montar({ appUser: gestor, contratosEstado: 'carregando' });
    expect(texto()).toContain('Lendo…');
    expect(texto()).not.toContain('R$ 0');
    expect(texto()).toContain('Lendo as metas…');
    expect(texto()).not.toContain('Nenhuma meta');
  });

  it('com a leitura dos contratos falhando, avisa', async () => {
    await montar({ appUser: gestor, contratosEstado: 'erro' });
    expect(texto()).toContain('Não deu para ler. Recarregue a página.');
  });

  it('as metas que não carregaram não viram "Nenhuma meta"', async () => {
    m.erroMetas = true;
    await montar({ appUser: gestor });
    expect(texto()).toContain('Não deu para ler as metas.');
    expect(texto()).not.toContain('Monte as metas do mês');
  });

  it('o professor sem professor ligado não fica lendo para sempre', async () => {
    await montar({ appUser: { id: 'u6', name: 'Heloísa', role: 'professor', tenantModules: MOD } });
    expect(texto()).toContain('Seu acesso ainda não está ligado a um professor.');
  });

  it('o faturamento diz quanto conta para a meta quando difere do vendido', async () => {
    m.metas = [{ id: 'mf', tipo: 'faturamento', alvo: 300000, divisao: [] }];
    const comPercentual = contratos.map((c) => (c.id === 'k1' ? { ...c, comissaoRegra: { geraComissao: true, percentualMeta: 50 } } : c));
    await montar({ appUser: gestor }, { ...config, contratos: comPercentual });
    expect(texto()).toMatch(/20% da meta, que conta R\$\s?600/);
  });
});

describe('a meta de receita com "Só os dele" no Financeiro', () => {
  it('fica de fora, com o aviso, em vez de um número errado', async () => {
    m.metas = [
      { id: 'mf', tipo: 'faturamento', alvo: 300000, divisao: [{ userId: 'ana', alvo: 100000 }] },
      { id: 'mr', tipo: 'receita', alvo: 300000, divisao: [{ userId: 'ana', alvo: 100000 }] },
    ];
    await montar({ appUser: { id: 'ana', name: 'Ana Souza', role: 'consultant', authUid: 'u-ana', tenantModules: MOD, acesso: { permissoes: [], alcance: { financeiro: 'meu' } } } });
    expect(texto()).toContain('A meta de receita não aparece aqui');
    expect(texto()).not.toContain('Receita');
  });
});

describe('as notificações', () => {
  // No Início a transferência em lote era um texto sem clique.
  it('a transferência em lote abre a lista de quem passou', async () => {
    const passado = (id) => ({ id, name: `Pessoa ${id}`, consultantId: 'ana', consultantChangedAt: AGORA, consultantChangedByName: 'Bruno', consultantChangedByAuthUid: 'x', consultantChangedLote: { id: 't', total: 12 } });
    await montar({
      appUser: { id: 'ana', name: 'Ana Souza', role: 'consultant', authUid: 'u-ana', tenantModules: MOD },
      avisos: { leads: [], handoffLeads: ['1', '2', '3', '4', '5'].map(passado), cancelamentos: [], seenIds: [], lastSeenReferralsAt: 0 },
    });
    const linha = [...document.body.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent.includes('12 pessoas na sua carteira'));
    expect(linha).toBeTruthy();
    await act(async () => { linha.click(); });
    expect(texto()).toContain('Pessoa 1');
    expect(texto()).toContain('E mais 8 na sua carteira.');
  });

  it('o "Marcar como lidas" chama o mesmo markAllSeen do sino', async () => {
    const onMarkAllSeen = vi.fn();
    await montar({
      appUser: { id: 'g1', name: 'Johnny', role: 'admin', tenantModules: MOD },
      avisos: {
        leads: [{ id: 'l1', name: 'João', referralVia: 'link', referredByName: 'Maria', createdAt: AGORA }],
        handoffLeads: [], cancelamentos: [], seenIds: [], lastSeenReferralsAt: 0, onMarkAllSeen,
      },
    });
    const botao = [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Marcar como lidas');
    expect(botao).toBeTruthy();
    expect(texto()).toContain('Indicação de Maria');
    await act(async () => { botao.click(); });
    expect(onMarkAllSeen).toHaveBeenCalledTimes(1);
    // O botão some: o foco vai para o título das notificações, e não para o body.
    expect(document.activeElement?.id).toBe('inicio-avisos');
  });
});
