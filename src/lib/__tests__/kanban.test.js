// Testes de CARACTERIZAÇÃO das funções puras do Kanban (kanban.js).
// Congelam o comportamento ATUAL: recorte do board (filterKanbanLeads),
// particionamento/ordenação por coluna (partitionLeadsByStatus) e utilities
// de apresentação. Datas construídas em horário LOCAL, como o app faz;
// `now` é injetado onde a função aceita, e fake timers onde ela lê o relógio.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { expiredWindowOf, filterKanbanLeads, wonColumnLeads, lostColumnLeads, funnelBoardParts, leadChangedOnServer, partitionLeadsByStatus, stageParts, funnelSummary, isOverdueLead, kanbanMonthOptions, createdInWindow, KANBAN_ALL_MONTHS, getKanbanInitials, fmtKanbanRelDate, kanbanSilence, silenceDaysOf, monthWindow, defaultRespFilterFor, isDefaultRespFilter, KANBAN_COLUMN_ACCENT } from '../kanban.js';
import { SETTINGS_COLOR_OPTIONS } from '../../components/ui/ColorPicker.jsx';

// 15 de julho de 2026, 10:00 local — "agora" de referência dos testes.
const NOW = new Date(2026, 6, 15, 10, 0, 0);

let seq = 0;
const lead = (over = {}) => ({
  id: over.id || `l${++seq}`,
  name: 'Lead Teste',
  status: 'Contato',
  consultantId: 'u1',
  createdAt: new Date(2026, 6, 10),
  nextFollowUp: null,
  ...over
});

describe('filterKanbanLeads (recorte do board)', () => {
  it('exclui clientes (lifecycleStage) e convertidos (Venda/isConverted/status legado)', () => {
    const ativo = lead({ status: 'Contato' });
    const cliente = lead({ lifecycleStage: 'cliente', status: 'Contato' });
    const venda = lead({ status: 'Venda' });
    const flagConvertido = lead({ status: 'Negociação', isConverted: true });
    const legadoMatriculado = lead({ status: 'Matriculado' });
    const legadoMatriculadoAno = lead({ status: 'Matriculado 2024' });

    const result = filterKanbanLeads(
      [ativo, cliente, venda, flagConvertido, legadoMatriculado, legadoMatriculadoAno],
      { now: NOW }
    );
    expect(result.map(l => l.id)).toEqual([ativo.id]);
  });

  it('respFilter filtra por consultantId; array vazio = todos', () => {
    const ana = lead({ consultantId: 'ana' });
    const bruno = lead({ consultantId: 'bruno' });
    const semConsultor = lead({ consultantId: undefined });

    const todos = filterKanbanLeads([ana, bruno, semConsultor], { respFilter: [], now: NOW });
    expect(todos.map(l => l.id)).toEqual([ana.id, bruno.id, semConsultor.id]);

    const soAna = filterKanbanLeads([ana, bruno, semConsultor], { respFilter: ['ana'], now: NOW });
    expect(soAna.map(l => l.id)).toEqual([ana.id]);

    // com filtro ativo, lead sem consultantId fica de fora
    const dupla = filterKanbanLeads([ana, bruno, semConsultor], { respFilter: ['ana', 'bruno'], now: NOW });
    expect(dupla.map(l => l.id)).toEqual([ana.id, bruno.id]);
  });

  it('onlyOverdue exige nextFollowUp Date válido estritamente < now', () => {
    const atrasado = lead({ nextFollowUp: new Date(2026, 6, 14, 9, 0) });
    const maisCedoHoje = lead({ nextFollowUp: new Date(2026, 6, 15, 8, 0) }); // hoje antes de now → atrasado
    const exatamenteAgora = lead({ nextFollowUp: new Date(2026, 6, 15, 10, 0) }); // === now → NÃO é atrasado (< estrito)
    const futuro = lead({ nextFollowUp: new Date(2026, 6, 16, 9, 0) });
    const semFollowUp = lead({ nextFollowUp: null });
    const dataInvalida = lead({ nextFollowUp: new Date(NaN) }); // Date com NaN não passa
    const stringData = lead({ nextFollowUp: '2026-07-01' }); // não é instanceof Date → não passa

    const result = filterKanbanLeads(
      [atrasado, maisCedoHoje, exatamenteAgora, futuro, semFollowUp, dataInvalida, stringData],
      { onlyOverdue: true, now: NOW }
    );
    expect(result.map(l => l.id)).toEqual([atrasado.id, maisCedoHoje.id]);
  });

  it('onlyOverdue exclui Perda mesmo com follow-up vencido (Venda já sai no recorte de cliente)', () => {
    const perda = lead({ status: 'Perda', nextFollowUp: new Date(2026, 6, 1, 9, 0) });
    const ativo = lead({ status: 'Contato', nextFollowUp: new Date(2026, 6, 1, 9, 0) });
    const venda = lead({ status: 'Venda', nextFollowUp: new Date(2026, 6, 1, 9, 0) });

    const result = filterKanbanLeads([perda, ativo, venda], { onlyOverdue: true, now: NOW });
    expect(result.map(l => l.id)).toEqual([ativo.id]);
  });

  it('defaults: sem opts não filtra por responsável nem por atraso; lista null vira []', () => {
    const ativo = lead({ consultantId: 'qualquer', nextFollowUp: null });
    const cliente = lead({ lifecycleStage: 'cliente' });
    // sem segundo argumento: só o recorte de cliente/convertido se aplica
    expect(filterKanbanLeads([ativo, cliente]).map(l => l.id)).toEqual([ativo.id]);
    expect(filterKanbanLeads(null)).toEqual([]);
    expect(filterKanbanLeads(undefined)).toEqual([]);
  });
});

describe('partitionLeadsByStatus (colunas + ordenação por prioridade de follow-up)', () => {
  it('Map contém TODAS as statusNames, mesmo colunas vazias, na ordem dada', () => {
    const map = partitionLeadsByStatus([], ['Novo', 'Contato', 'Venda'], NOW);
    expect([...map.keys()]).toEqual(['Novo', 'Contato', 'Venda']);
    expect(map.get('Novo')).toEqual([]);
    expect(map.get('Contato')).toEqual([]);
    expect(map.get('Venda')).toEqual([]);
  });

  it('status fora da lista ganha entrada própria no Map (depois das colunas conhecidas)', () => {
    const orfao = lead({ status: 'Etapa Antiga' });
    const map = partitionLeadsByStatus([orfao], ['Novo'], NOW);
    expect([...map.keys()]).toEqual(['Novo', 'Etapa Antiga']);
    expect(map.get('Etapa Antiga').map(l => l.id)).toEqual([orfao.id]);
  });

  it('ordena: 1 atrasado · 2 hoje · 3 futuro · 4 sem follow-up (now injetado)', () => {
    // "hoje mais cedo que now" conta como ATRASADO (prioridade 1), não como "hoje";
    // "hoje" (prioridade 2) é só o resto do dia a partir de now.
    const semFU = lead({ nextFollowUp: null, createdAt: new Date(2026, 6, 1) });
    const futuro = lead({ nextFollowUp: new Date(2026, 6, 16, 9, 0) });
    const hoje = lead({ nextFollowUp: new Date(2026, 6, 15, 18, 0) });
    const hojeCedo = lead({ nextFollowUp: new Date(2026, 6, 15, 8, 0) }); // antes de now → atrasado
    const atrasado = lead({ nextFollowUp: new Date(2026, 6, 14, 9, 0) });

    const map = partitionLeadsByStatus([semFU, futuro, hoje, hojeCedo, atrasado], ['Contato'], NOW);
    expect(map.get('Contato').map(l => l.id)).toEqual([
      atrasado.id, hojeCedo.id, // prioridade 1, empate por nextFollowUp asc
      hoje.id,                  // prioridade 2
      futuro.id,                // prioridade 3
      semFU.id                  // prioridade 4
    ]);
  });

  it('empate intra-prioridade usa nextFollowUp asc; prioridade 4 usa createdAt DESC', () => {
    const futuroTarde = lead({ nextFollowUp: new Date(2026, 6, 20, 9, 0) });
    const futuroCedo = lead({ nextFollowUp: new Date(2026, 6, 17, 9, 0) });
    const semFUVelho = lead({ nextFollowUp: null, createdAt: new Date(2026, 6, 1) });
    const semFUNovo = lead({ nextFollowUp: null, createdAt: new Date(2026, 6, 12) });
    const semFUSemCreatedAt = lead({ nextFollowUp: null, createdAt: undefined }); // createdAt ausente vale 0 → vai pro fim

    const map = partitionLeadsByStatus(
      [semFUVelho, futuroTarde, semFUSemCreatedAt, semFUNovo, futuroCedo],
      ['Contato'],
      NOW
    );
    expect(map.get('Contato').map(l => l.id)).toEqual([
      futuroCedo.id, futuroTarde.id,           // prioridade 3, nextFollowUp asc
      semFUNovo.id, semFUVelho.id,             // prioridade 4, createdAt desc
      semFUSemCreatedAt.id                     // sem createdAt (0) fica por último
    ]);
  });

  it('nextFollowUp inválido (Date NaN ou string) cai na prioridade 4', () => {
    const dataNaN = lead({ nextFollowUp: new Date(NaN), createdAt: new Date(2026, 6, 5) });
    const stringData = lead({ nextFollowUp: '2026-07-14', createdAt: new Date(2026, 6, 8) });
    const atrasado = lead({ nextFollowUp: new Date(2026, 6, 14, 9, 0) });

    const map = partitionLeadsByStatus([dataNaN, stringData, atrasado], ['Contato'], NOW);
    expect(map.get('Contato').map(l => l.id)).toEqual([
      atrasado.id,
      stringData.id, // prioridade 4: createdAt 8/jul > 5/jul (desc)
      dataNaN.id
    ]);
  });

  it('é null-safe: lista null retorna só as colunas vazias; sem statusNames usa []', () => {
    const map = partitionLeadsByStatus(null, ['Novo'], NOW);
    expect([...map.keys()]).toEqual(['Novo']);
    expect(map.get('Novo')).toEqual([]);

    const orfao = lead({ status: 'Contato' });
    const semColunas = partitionLeadsByStatus([orfao], undefined, NOW);
    expect([...semColunas.keys()]).toEqual(['Contato']);
  });
});

describe('getKanbanInitials', () => {
  it('pega a inicial das duas primeiras palavras, em maiúsculas', () => {
    expect(getKanbanInitials('João Silva')).toBe('JS');
    expect(getKanbanInitials('ana maria souza')).toBe('AM'); // só as 2 primeiras
    expect(getKanbanInitials('Ana')).toBe('A');
    expect(getKanbanInitials('  João   Silva  ')).toBe('JS'); // espaços extras não atrapalham
  });

  it('vazio/ausente vira "?"', () => {
    expect(getKanbanInitials('')).toBe('?');
    expect(getKanbanInitials('   ')).toBe('?');
    expect(getKanbanInitials()).toBe('?');
  });
});

describe('fmtKanbanRelDate (lê o relógio → fake timers)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW); // 15/jul/2026 10:00 local
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('Hoje / Amanhã / Ontem por dia de calendário, ignorando a hora', () => {
    expect(fmtKanbanRelDate(new Date(2026, 6, 15, 23, 59))).toBe('Hoje');
    expect(fmtKanbanRelDate(new Date(2026, 6, 15, 0, 0))).toBe('Hoje'); // antes de "agora" mas mesmo dia
    expect(fmtKanbanRelDate(new Date(2026, 6, 16, 8, 0))).toBe('Amanhã');
    expect(fmtKanbanRelDate(new Date(2026, 6, 14, 20, 0))).toBe('Ontem');
  });

  it('janela de 7 dias vira "Em Nd"/"Nd atrás"; fora dela, data pt-BR; inválida vira ""', () => {
    expect(fmtKanbanRelDate(new Date(2026, 6, 18))).toBe('Em 3d');
    expect(fmtKanbanRelDate(new Date(2026, 6, 21))).toBe('Em 6d');
    expect(fmtKanbanRelDate(new Date(2026, 6, 12))).toBe('3d atrás');
    // 7 dias exatos já cai no formato absoluto
    expect(fmtKanbanRelDate(new Date(2026, 6, 22))).toBe(new Date(2026, 6, 22).toLocaleDateString('pt-BR'));
    expect(fmtKanbanRelDate(new Date(2026, 6, 8))).toBe(new Date(2026, 6, 8).toLocaleDateString('pt-BR'));
    expect(fmtKanbanRelDate(new Date(NaN))).toBe('');
    expect(fmtKanbanRelDate('2026-07-15')).toBe('');
    expect(fmtKanbanRelDate(null)).toBe('');
  });
});

// --- Rodapé do card: silêncio (dias sem contato) --------------------------
// Substitui o emoji 🔥/❄️ pelo número que existia atrás dele. Os cortes
// espelham isHotLeadFromDate/isColdLeadFromDate.
describe('kanbanSilence', () => {
  const NOW = new Date(2026, 6, 15, 10, 0, 0); // 15/07/2026 10:00 local
  const daysAgo = (n, h = 9) => new Date(2026, 6, 15 - n, h, 0, 0);

  it('mesmo dia vira "contato hoje", mesmo com horas de diferença', () => {
    expect(kanbanSilence(daysAgo(0, 1), NOW)).toEqual({ text: 'contato hoje', tone: 'muted' });
    expect(kanbanSilence(daysAgo(0, 23), NOW)).toEqual({ text: 'contato hoje', tone: 'muted' });
  });

  it('1 a 3 dias fica discreto', () => {
    expect(kanbanSilence(daysAgo(1), NOW)).toEqual({ text: '1d sem contato', tone: 'muted' });
    expect(kanbanSilence(daysAgo(3), NOW)).toEqual({ text: '3d sem contato', tone: 'muted' });
  });

  it('4 a 6 dias acende o âmbar', () => {
    expect(kanbanSilence(daysAgo(4), NOW)).toEqual({ text: '4d sem contato', tone: 'warn' });
    expect(kanbanSilence(daysAgo(6), NOW)).toEqual({ text: '6d sem contato', tone: 'warn' });
  });

  it('7 dias ou mais é o antigo ❄️', () => {
    expect(kanbanSilence(daysAgo(7), NOW)).toEqual({ text: '7d sem contato', tone: 'cold' });
    expect(kanbanSilence(daysAgo(30), NOW)).toEqual({ text: '30d sem contato', tone: 'cold' });
  });

  it('sem data de interação não inventa número', () => {
    expect(kanbanSilence(null, NOW)).toEqual({ text: 'sem contato', tone: 'muted' });
    expect(kanbanSilence(new Date(NaN), NOW)).toEqual({ text: 'sem contato', tone: 'muted' });
  });

  it('data futura não vira contagem negativa', () => {
    expect(kanbanSilence(new Date(2026, 6, 20), NOW)).toEqual({ text: 'contato hoje', tone: 'muted' });
  });
});

// --- Dias de silêncio: a conta que o card e o relatório de Leads parados dividem ---
describe('silenceDaysOf', () => {
  const NOW = new Date(2026, 6, 15, 10, 0, 0); // 15/07/2026 10:00 local

  it('conta dias do calendário, e não períodos de 24 horas', () => {
    // 07/07 às 18h até 15/07 às 10h são 8 dias no calendário e 7 de 24 horas.
    expect(silenceDaysOf(new Date(2026, 6, 7, 18), NOW)).toBe(8);
    // A meia-noite no meio: 23h50 de ontem visto às 0h10 já é 1 dia.
    expect(silenceDaysOf(new Date(2026, 6, 14, 23, 50), new Date(2026, 6, 15, 0, 10))).toBe(1);
    // Do mesmo dia, por mais horas que tenham passado, são 0.
    expect(silenceDaysOf(new Date(2026, 6, 15, 0, 1), new Date(2026, 6, 15, 23, 59))).toBe(0);
  });

  it('data ausente ou inválida é null, e data futura não vira conta negativa', () => {
    expect(silenceDaysOf(null, NOW)).toBeNull();
    expect(silenceDaysOf(undefined, NOW)).toBeNull();
    expect(silenceDaysOf(new Date(NaN), NOW)).toBeNull();
    expect(silenceDaysOf(new Date(2026, 6, 20), NOW)).toBe(0);
    expect(silenceDaysOf(new Date(2026, 6, 14), new Date(NaN))).toBeNull();
    // Só Date vale, como o rodapé do card sempre valeu: um texto de data não vira número.
    expect(silenceDaysOf('2026-07-10', NOW)).toBeNull();
    expect(kanbanSilence('2026-07-10', NOW)).toEqual({ text: 'sem contato', tone: 'muted' });
  });

  it('é o número que o rodapé do card escreve', () => {
    const casos = [
      [new Date(2026, 6, 15, 9), NOW],
      [new Date(2026, 6, 14, 23, 50), new Date(2026, 6, 15, 0, 10)],
      [new Date(2026, 6, 12, 22), NOW],
      [new Date(2026, 6, 8, 11), NOW],
      [new Date(2026, 6, 7, 18), NOW],
      [new Date(2026, 5, 15, 10), NOW],
    ];
    casos.forEach(([last, now]) => {
      const days = silenceDaysOf(last, now);
      expect(kanbanSilence(last, now).text).toBe(days === 0 ? 'contato hoje' : `${days}d sem contato`);
    });
  });
});

// --- Coluna Venda: janela do mês corrente ---------------------------------
describe('monthWindow', () => {
  it('vai da meia-noite do dia 1 à meia-noite do dia 1 do mês seguinte', () => {
    const w = monthWindow(new Date(2026, 6, 15, 13, 45));
    expect(new Date(w.startMs)).toEqual(new Date(2026, 6, 1, 0, 0, 0, 0));
    expect(new Date(w.endMs)).toEqual(new Date(2026, 7, 1, 0, 0, 0, 0));
  });

  it('fecha o ano corretamente (dezembro → janeiro seguinte)', () => {
    const w = monthWindow(new Date(2026, 11, 31, 23, 59));
    expect(new Date(w.endMs)).toEqual(new Date(2027, 0, 1, 0, 0, 0, 0));
  });

  it('a janela de um mês encosta na do seguinte, sem buraco nem sobreposição', () => {
    const jul = monthWindow(new Date(2026, 6, 10));
    const ago = monthWindow(new Date(2026, 7, 10));
    expect(jul.endMs).toBe(ago.startMs);
  });

  it('rotula o mês em português para o header da coluna', () => {
    expect(monthWindow(new Date(2026, 6, 15)).label).toBe('julho');
  });
});

describe('atraso do card, do filtro e da coluna', () => {
  const now = new Date(2026, 9, 16, 12, 0);
  it('compromisso vencido é atraso; Venda, Perda, futuro e sem compromisso não são', () => {
    expect(isOverdueLead({ status: 'Novo', nextFollowUp: new Date(2026, 9, 16, 9, 0) }, now)).toBe(true);
    expect(isOverdueLead({ status: 'Novo', nextFollowUp: new Date(2026, 9, 16, 18, 0) }, now)).toBe(false);
    expect(isOverdueLead({ status: 'Novo', nextFollowUp: null }, now)).toBe(false);
    expect(isOverdueLead({ status: 'Novo', nextFollowUp: new Date('lixo') }, now)).toBe(false);
    expect(isOverdueLead({ status: 'Venda', nextFollowUp: new Date(2026, 9, 1) }, now)).toBe(false);
    expect(isOverdueLead({ status: 'Perda', nextFollowUp: new Date(2026, 9, 1) }, now)).toBe(false);
  });
});

describe('barrinha das etapas e linha de apoio do título', () => {
  const stages = [{ name: 'Novo', color: 'lime' }, { name: 'Aguardando contato', color: 'orange' }, { name: 'Negociação', color: 'roxo-que-nao-existe' }];
  const counts = { Novo: 9, 'Aguardando contato': 12 };

  it('cada etapa na ordem do funil, com a cor da coluna e quantos tem', () => {
    expect(stageParts(stages, (n) => counts[n])).toEqual([
      { name: 'Novo', color: '#84cc16', count: 9 },
      { name: 'Aguardando contato', color: '#f97316', count: 12 },
      { name: 'Negociação', color: '#94a3b8', count: 0 },
    ]);
  });

  it('diz o total e a etapa mais cheia, e no empate fica a primeira', () => {
    expect(funnelSummary(stageParts(stages, (n) => counts[n]))).toBe('21 leads em aberto, mais em Aguardando contato');
    expect(funnelSummary(stageParts(stages, () => 2))).toBe('6 leads em aberto, mais em Novo');
    expect(funnelSummary([{ name: 'Novo', color: '#000', count: 1 }])).toBe('1 lead em aberto');
  });

  it('fala de clientes nos funis de clientes, e diz quando não há ninguém', () => {
    expect(funnelSummary(stageParts(stages, (n) => counts[n]), 'clientes')).toBe('21 clientes, mais em Aguardando contato');
    expect(funnelSummary(stageParts(stages, () => 0))).toBe('Nenhum lead em aberto');
    expect(funnelSummary([], 'clientes')).toBe('Nenhum cliente aqui');
  });
});

describe('mês de cadastro do Pipeline', () => {
  it('a lista começa por todos os meses e traz os 12 últimos, com o atual em andamento', () => {
    const opts = kanbanMonthOptions('2026-02');
    expect(opts).toHaveLength(13);
    expect(opts[0]).toEqual({ key: KANBAN_ALL_MONTHS, label: 'Todos os meses' });
    expect(opts[1]).toMatchObject({ key: '2026-02', note: 'em andamento', ruleBefore: true });
    expect(opts[2]).toMatchObject({ key: '2026-01', note: undefined, ruleBefore: false });
    expect(opts[12].key).toBe('2025-03');
  });

  it('conta o cadastro dentro da janela, com o fim aberto', () => {
    const ini = new Date(2026, 8, 1).getTime();
    const fim = new Date(2026, 9, 1).getTime();
    expect(createdInWindow({ createdAt: new Date(2026, 8, 1, 0, 0) }, ini, fim)).toBe(true);
    expect(createdInWindow({ createdAt: new Date(2026, 8, 30, 23, 59) }, ini, fim)).toBe(true);
    expect(createdInWindow({ createdAt: new Date(2026, 9, 1, 0, 0) }, ini, fim)).toBe(false);
    expect(createdInWindow({ createdAt: new Date(2026, 7, 31, 23, 59) }, ini, fim)).toBe(false);
  });

  it('lead sem data de cadastro real fica de fora, mesmo com a data da carga no mês', () => {
    const ini = new Date(2026, 8, 1).getTime();
    const fim = new Date(2026, 9, 1).getTime();
    expect(createdInWindow({ createdAt: new Date(2026, 8, 10), createdAtMissing: true }, ini, fim)).toBe(false);
    expect(createdInWindow({}, ini, fim)).toBe(false);
  });
});

describe('carteira padrão do board', () => {
  const admin = { role: 'admin', id: 'a1' };
  const consultor = { role: 'consultor', id: 'u1' };

  it('gestor abre vendo a equipe inteira', () => {
    expect(defaultRespFilterFor(admin)).toEqual([]);
  });

  it('consultor abre na própria carteira', () => {
    expect(defaultRespFilterFor(consultor)).toEqual(['u1']);
  });

  it('usuário sem id (ou ausente) cai na equipe inteira em vez de quebrar', () => {
    expect(defaultRespFilterFor({ role: 'consultor' })).toEqual([]);
    expect(defaultRespFilterFor(null)).toEqual([]);
  });

  // O padrão não pinta o botão nem soma no badge — é o estado natural da tela.
  it('reconhece o padrão de cada papel', () => {
    expect(isDefaultRespFilter(admin, [])).toBe(true);
    expect(isDefaultRespFilter(consultor, ['u1'])).toBe(true);
  });

  it('sair do padrão conta como filtro — inclusive o consultor abrindo para a equipe', () => {
    expect(isDefaultRespFilter(admin, ['u1'])).toBe(false);
    expect(isDefaultRespFilter(consultor, [])).toBe(false);
    expect(isDefaultRespFilter(consultor, ['u2'])).toBe(false);
    expect(isDefaultRespFilter(consultor, ['u1', 'u2'])).toBe(false);
  });
});

// A tela de Configurações deixa escolher a cor da etapa, e o board pinta a
// coluna com ela. As duas listas moram em arquivos diferentes e já se
// separaram uma vez: cinco das dez cores oferecidas não existiam no mapa do
// board e caíam no cinza SEM ERRO NENHUM — o funil Vencidos ficou cinza em
// produção por causa disso. Este teste é o que impede a divergência de voltar.
describe('cores do seletor x paleta do board', () => {
  it('toda cor que a academia pode escolher existe na paleta do Kanban', () => {
    SETTINGS_COLOR_OPTIONS.forEach((cor) => {
      // Own property, não o valor: 'slate' e 'gray' têm os MESMOS valores, então
      // comparar o objeto não distinguiria acerto de fallback.
      expect(Object.keys(KANBAN_COLUMN_ACCENT)).toContain(cor);
    });
  });

  it('os apelidos são a mesma cor do nome semântico, não um tom novo', () => {
    const pares = [['amber', 'yellow'], ['violet', 'purple'], ['rose', 'red'], ['emerald', 'green'], ['slate', 'gray']];
    pares.forEach(([apelido, semantico]) => {
      expect(KANBAN_COLUMN_ACCENT[apelido]).toEqual(KANBAN_COLUMN_ACCENT[semantico]);
    });
  });
});

describe('expiredWindowOf — mês de vencimento do funil Vencidos', () => {
  const CORTE = new Date(2026, 9, 16, 16, 0, 0).getTime();
  const mes = (y, m) => ({ startMs: new Date(y, m, 1).getTime(), endMs: new Date(y, m + 1, 1).getTime() });

  it('sem mês: tudo que venceu até o corte, sem limite embaixo', () => {
    expect(expiredWindowOf(null, CORTE)).toEqual({ afterMs: null, beforeMs: CORTE });
  });

  it('mês fechado: o mês inteiro', () => {
    const set = mes(2026, 8);
    expect(expiredWindowOf(set, CORTE)).toEqual({ afterMs: set.startMs, beforeMs: set.endMs });
  });

  it('mês em andamento: para no corte, porque o que ainda não venceu não é Vencido', () => {
    const out = mes(2026, 9);
    expect(expiredWindowOf(out, CORTE)).toEqual({ afterMs: out.startMs, beforeMs: CORTE });
  });
});

describe('Venda e Perda do quadro (wonColumnLeads e lostColumnLeads)', () => {
  const venda = (over) => lead({ status: 'Venda', lifecycleStage: 'cliente', funnelId: 'f1', ...over });

  it('a Venda não conta cliente criado nem promovido pela importação', () => {
    const doCrm = venda({ convertedAt: new Date(2026, 6, 12) });
    const criado = venda({ importBatchId: 'b1', source: 'Importação de clientes' });
    const promovido = venda({
      importBatchId: 'b1', source: 'Instagram', createdAt: new Date(2026, 6, 10),
      convertedAt: new Date(2025, 1, 1), clienteSince: new Date(2025, 1, 1),
    });
    const out = wonColumnLeads([doCrm, criado, promovido], { funnelId: 'f1', defaultFunnelId: 'f1' });
    expect(out.map((l) => l.id)).toEqual([doCrm.id]);
  });

  it('lead sem funnelId conta no funil padrão, e só nele', () => {
    const semFunil = venda({ funnelId: undefined });
    expect(wonColumnLeads([semFunil], { funnelId: 'f1', defaultFunnelId: 'f1' })).toHaveLength(1);
    expect(wonColumnLeads([semFunil], { funnelId: 'f2', defaultFunnelId: 'f1' })).toHaveLength(0);
    const perdido = lead({ status: 'Perda', funnelId: undefined });
    expect(lostColumnLeads([perdido], { funnelId: 'f1', defaultFunnelId: 'f1' })).toHaveLength(1);
  });

  it('carteira filtra e o filtro de atraso esvazia', () => {
    const a = venda({ consultantId: 'u1' });
    const b = venda({ consultantId: 'u2' });
    expect(wonColumnLeads([a, b], { funnelId: 'f1', respFilter: ['u2'] }).map((l) => l.id)).toEqual([b.id]);
    expect(lostColumnLeads([a, b], { funnelId: 'f1', onlyOverdue: true })).toEqual([]);
  });
});

describe('funnelBoardParts (o número do menu de funis)', () => {
  const STAGES = [{ name: 'Contato', funnelId: 'f1', color: 'blue' }, { name: 'Agendado', funnelId: 'f1', color: 'green' }];
  it('conta só o que o quadro mostra: sem cliente e com status de uma etapa do funil', () => {
    const leads = [
      lead({ status: 'Contato', funnelId: 'f1' }),
      lead({ status: 'Agendado' }), // sem funnelId: funil padrão
      lead({ status: 'Contato', funnelId: 'f1', lifecycleStage: 'cliente' }),
      lead({ status: 'Etapa apagada', funnelId: 'f1' }),
      lead({ status: 'Contato', funnelId: 'f2' }),
    ];
    const parts = funnelBoardParts(leads, STAGES, { funnelId: 'f1', defaultFunnelId: 'f1' });
    expect(parts.map((p) => [p.name, p.count])).toEqual([['Contato', 1], ['Agendado', 1]]);
  });
});

describe('leadChangedOnServer (releitura antes de gravar)', () => {
  const card = lead({ status: 'Contato' });
  it('mesmo status e ainda lead: pode gravar', () => {
    expect(leadChangedOnServer(card, { ...card })).toBe(false);
  });
  it('sumiu, mudou de etapa ou virou cliente: não grava', () => {
    expect(leadChangedOnServer(card, null)).toBe(true);
    expect(leadChangedOnServer(card, { ...card, status: 'Agendado' })).toBe(true);
    expect(leadChangedOnServer(card, { ...card, lifecycleStage: 'cliente' })).toBe(true);
  });
});
