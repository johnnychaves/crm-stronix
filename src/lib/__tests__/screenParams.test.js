// Filtro de cada tela no endereço: leitura, montagem, ida e volta, e o
// saneamento contra o que só a tela sabe. Tudo puro, tudo em node.
import { describe, it, expect } from 'vitest';
import {
  readScreenParams, screenParamsQuery, funnelFromSearch, SCREEN_PARAM_NAMES, FASE_VENDA, FASE_PERDA,
  diaAoLimparPeriodo, DIAS_PARADOS, limitesDasMetas,
} from '../screenParams.js';
import { CONTRACT_STATUS } from '../contracts.js';
import { SOLO_TRAINING } from '../professores.js';
import { FOCO_ORDER } from '../metaFoco.js';
import { trilhasDe } from '../carreira/trilhas.js';

const users = [{ id: 'u1', name: 'Ana' }, { id: 'u2', name: 'Bruno' }];
const funis = [{ id: 'f1', name: 'Comercial' }, { id: 'f2', name: 'Vencidos' }];
const etapas = [{ id: 's1', name: 'Novo' }, { id: 's2', name: 'Em negociação' }];
const situacoes = [CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER, 'sem_contrato'];
const HOJE = '2026-09';

const dash = { currentKey: HOJE, users };
const ler = (tela, q, ctx) => readScreenParams(tela, q, ctx);
const montar = (tela, v, ctx) => screenParamsQuery(tela, v, ctx);
// Ida e volta: montar o que foi lido devolve a mesma query normalizada.
const volta = (tela, q, ctx) => montar(tela, ler(tela, q, ctx), ctx);

describe('tabela de parâmetros', () => {
  it('cada tela tem os nomes do spec, e nenhum deles é invite, t ou ref', () => {
    expect(SCREEN_PARAM_NAMES.dashOperacional).toEqual(['mes', 'comparar', 'comparar-com', 'pessoa']);
    expect(SCREEN_PARAM_NAMES.dashCrm).toEqual(['mes', 'comparar', 'comparar-com', 'pessoa', 'funil']);
    expect(SCREEN_PARAM_NAMES.dashGerencial).toEqual(['mes', 'comparar', 'comparar-com']);
    expect(SCREEN_PARAM_NAMES.kanban).toEqual(['funil', 'mes', 'resp', 'atraso']);
    expect(SCREEN_PARAM_NAMES.clientes).toEqual(['sit', 'resp', 'risco']);
    expect(SCREEN_PARAM_NAMES.leads).toEqual(['funil', 'fase', 'resp', 'origem', 'ordem']);
    expect(SCREEN_PARAM_NAMES.aulas).toEqual(['dia', 'de', 'ate', 'resp', 'prof']);
    expect(SCREEN_PARAM_NAMES.visitas).toEqual(['dia', 'de', 'ate', 'resp']);
    expect(SCREEN_PARAM_NAMES.dailyGoal).toEqual(['cat', 'prof', 'consultor', 'ver', 'foco']);
    expect(SCREEN_PARAM_NAMES.financeiro).toEqual(['resp', 'periodo', 'de', 'ate', 'dia', 'mes', 'vence', 'cat', 'sit', 'notas', 'fit']);
    const proibidos = ['invite', 't', 'ref'];
    for (const nomes of Object.values(SCREEN_PARAM_NAMES)) {
      for (const n of nomes) expect(proibidos, n).not.toContain(n);
    }
  });

  it('o endereço curto da academia lê a mesma tabela do Operacional', () => {
    expect(SCREEN_PARAM_NAMES.dashboard).toEqual(SCREEN_PARAM_NAMES.dashOperacional);
    expect(ler('dashboard', '?mes=2026-08', dash).monthKey).toBe('2026-08');
  });

  it('tela sem filtro devolve objeto vazio e query vazia', () => {
    for (const tela of ['ficha', 'superadmin', 'xyz']) {
      expect(ler(tela, '?mes=2026-08', dash), tela).toEqual({});
      expect(montar(tela, { monthKey: '2026-08' }, dash), tela).toBe('');
    }
  });

  it('endereço limpo devolve o padrão de cada tela', () => {
    expect(ler('dashOperacional', '', dash)).toEqual({ monthKey: HOJE, compareOn: true, compareKey: null, person: 'all' });
    expect(ler('clientes', '', { users, situacoes, podeResp: true, respPadrao: [] })).toEqual({ status: [], resp: [], risco: [] });
    expect(ler('dailyGoal', '', {})).toEqual({ cat: 'all', prof: null, consultor: null, ver: null, foco: null });
  });

  it('o padrão nunca é escrito no endereço', () => {
    expect(montar('dashOperacional', ler('dashOperacional', '', dash), dash)).toBe('');
    expect(montar('clientes', ler('clientes', '', { users, situacoes, podeResp: true, respPadrao: [] }), { users, situacoes, podeResp: true, respPadrao: [] })).toBe('');
    expect(montar('dailyGoal', { cat: 'all' }, {})).toBe('');
  });
});

describe('mês, comparativo e pessoa', () => {
  it('mês dentro da janela de 12 meses vale, e fora dela cai no mês de hoje', () => {
    expect(ler('dashOperacional', '?mes=2026-08', dash).monthKey).toBe('2026-08');
    expect(ler('dashOperacional', '?mes=2025-10', dash).monthKey).toBe('2025-10');
    for (const m of ['2025-09', '2026-10', '2023-05', 'banana', '2026-13', '']) {
      expect(ler('dashOperacional', `?mes=${m}`, dash).monthKey, m).toBe(HOJE);
    }
  });

  it('comparar só é escrito desligado, e qualquer outro valor liga', () => {
    expect(ler('dashOperacional', '?comparar=0', dash).compareOn).toBe(false);
    for (const v of ['1', 'sim', '']) expect(ler('dashOperacional', `?comparar=${v}`, dash).compareOn, v).toBe(true);
    expect(montar('dashOperacional', { ...ler('dashOperacional', '', dash), compareOn: false }, dash)).toBe('?comparar=0');
  });

  it('comparar-com aceita mês comparável e ignora o resto', () => {
    const ctx = { ...dash };
    expect(ler('dashOperacional', '?comparar-com=2026-07', ctx).compareKey).toBe('2026-07');
    for (const m of ['2026-09', '2026-11', 'banana']) {
      expect(ler('dashOperacional', `?comparar-com=${m}`, ctx).compareKey, m).toBeNull();
    }
  });

  it('comparar-com do Gerencial passa pela peneira dos meses com venda', () => {
    const ctx = { currentKey: HOJE, mesesComparaveis: () => ['2026-07', '2026-05'] };
    expect(ler('dashGerencial', '?comparar-com=2026-07', ctx).compareKey).toBe('2026-07');
    expect(ler('dashGerencial', '?comparar-com=2026-05', ctx).compareKey).toBe('2026-05');
    expect(ler('dashGerencial', '?comparar-com=2026-08', ctx).compareKey).toBeNull();
    expect(volta('dashGerencial', '?comparar-com=2026-08', ctx)).toBe('');
  });

  it('o mês da comparação que já é o padrão da tela não é escrito', () => {
    // O padrão é sempre o primeiro da lista de comparáveis: o mês anterior no
    // Operacional e no CRM, o mês anterior COM VENDA no Gerencial. Escolher na
    // barra justamente a opção que já estava marcada não pode sujar o endereço.
    const v = ler('dashOperacional', '?mes=2026-08', dash);
    expect(montar('dashOperacional', { ...v, compareKey: '2026-07' }, dash)).toBe('?mes=2026-08');
    expect(montar('dashOperacional', { ...v, compareKey: '2026-06' }, dash)).toBe('?mes=2026-08&comparar-com=2026-06');
    const ger = { currentKey: HOJE, mesesComparaveis: () => ['2026-07', '2026-05'] };
    expect(montar('dashGerencial', { monthKey: HOJE, compareOn: true, compareKey: '2026-07' }, ger)).toBe('');
    expect(montar('dashGerencial', { monthKey: HOJE, compareOn: true, compareKey: '2026-05' }, ger)).toBe('?comparar-com=2026-05');
  });

  it('comparar-com é peneirado contra o mês exibido que veio na mesma query', () => {
    expect(ler('dashOperacional', '?mes=2026-05&comparar-com=2026-04', dash).compareKey).toBe('2026-04');
    expect(ler('dashOperacional', '?mes=2026-05&comparar-com=2026-08', dash).compareKey).toBeNull();
  });

  it('pessoa que não está na lista cai em todos, inclusive no Operacional', () => {
    for (const tela of ['dashOperacional', 'dashCrm']) {
      expect(ler(tela, '?pessoa=u1', { ...dash, funis }).person, tela).toBe('u1');
      expect(ler(tela, '?pessoa=sumiu', { ...dash, funis }).person, tela).toBe('all');
      expect(volta(tela, '?pessoa=sumiu', { ...dash, funis }), tela).toBe('');
    }
  });

  it('funil do CRM é recorte e cai em todos quando o funil sumiu', () => {
    const ctx = { ...dash, funis };
    expect(ler('dashCrm', '?funil=f1', ctx).funnel).toBe('f1');
    expect(ler('dashCrm', '?funil=apagado', ctx).funnel).toBe('all');
    expect(montar('dashCrm', { ...ler('dashCrm', '', ctx), funnel: 'f1' }, ctx)).toBe('?funil=f1');
  });

  it('a ordem dos parâmetros é a da tabela, não a de quem escreveu', () => {
    // 2026-06, e não 2026-07: o mês anterior ao exibido é o padrão e some.
    const v = { monthKey: '2026-08', compareOn: false, compareKey: '2026-06', person: 'u2' };
    expect(montar('dashOperacional', v, dash)).toBe('?mes=2026-08&comparar=0&comparar-com=2026-06&pessoa=u2');
  });
});

describe('responsável, nos três estados', () => {
  const kanban = { users, funis, podeResp: true, respPadrao: ['u2'], funilPadrao: 'f1' };

  it('ausente é o padrão do papel, vazio é toda a equipe, e com ids é a lista', () => {
    expect(ler('kanban', '', kanban).resp).toEqual(['u2']);
    expect(ler('kanban', '?resp=', kanban).resp).toEqual([]);
    expect(ler('kanban', '?resp=u1,u2', kanban).resp).toEqual(['u1', 'u2']);
  });

  it('a lista vazia só é escrita quando o padrão do papel não é vazia', () => {
    expect(montar('kanban', { ...ler('kanban', '', kanban), resp: [] }, kanban)).toBe('?funil=f1&resp=');
    const gestor = { ...kanban, respPadrao: [] };
    expect(montar('kanban', { ...ler('kanban', '', gestor), resp: [] }, gestor)).toBe('?funil=f1');
  });

  it('id de quem saiu é descartado, e só o padrão volta quando nenhum sobra', () => {
    expect(ler('kanban', '?resp=u1,sumiu', kanban).resp).toEqual(['u1']);
    expect(ler('kanban', '?resp=sumiu', kanban).resp).toEqual(['u2']);
  });

  it('quem não vê o controle não é recortado pelo endereço, e o parâmetro não é escrito', () => {
    const consultor = { users, situacoes, podeResp: false, respPadrao: [] };
    expect(ler('clientes', '?resp=u1', consultor).resp).toEqual([]);
    expect(montar('clientes', { status: [], resp: ['u1'] }, consultor)).toBe('');
  });
});

describe('listas de valor fechado', () => {
  const cli = { users, situacoes, podeResp: true, respPadrao: [] };
  const lea = { users, funis, etapas, podeResp: true, respPadrao: [], funilPadrao: 'f1' };

  it('situação aceita só os valores do catálogo de contrato', () => {
    expect(ler('clientes', '?sit=ativo,a_vencer', cli).status).toEqual(['ativo', 'a_vencer']);
    expect(ler('clientes', '?sit=ativo,banana', cli).status).toEqual(['ativo']);
    expect(ler('clientes', '?sit=banana', cli).status).toEqual([]);
    expect(montar('clientes', { status: ['ativo', 'a_vencer'], resp: [] }, cli)).toBe('?sit=ativo,a_vencer');
  });

  it('risco aceita alto e médio, na ordem da lista, só com o Stronix 2.0', () => {
    const on = { ...cli, riscoOn: true };
    expect(ler('clientes', '?risco=medio,alto,banana', on).risco).toEqual(['alto', 'medio']);
    expect(montar('clientes', { status: [], resp: [], risco: ['medio', 'alto'] }, on)).toBe('?risco=alto,medio');
    expect(montar('clientes', { status: [], resp: [], risco: [] }, on)).toBe('');
    // Sem o módulo a tela não tem a pílula: o endereço não recorta nem é escrito.
    expect(ler('clientes', '?risco=alto', cli).risco).toEqual([]);
    expect(montar('clientes', { status: [], resp: [], risco: ['alto'] }, cli)).toBe('');
  });

  it('fase viaja como código e a tela recebe o nome da etapa', () => {
    expect(ler('leads', '?fase=s1', lea).stage).toEqual(['Novo']);
    expect(ler('leads', `?fase=s2,${FASE_VENDA},${FASE_PERDA}`, lea).stage).toEqual(['Em negociação', 'Venda', 'Perda']);
    expect(montar('leads', { ...ler('leads', '', lea), stage: ['Novo', 'Venda'] }, lea)).toBe(`?funil=f1&fase=s1,${FASE_VENDA}`);
  });

  it('etapa que saiu do funil some do filtro, e renomear a etapa não quebra o link', () => {
    expect(ler('leads', '?fase=apagada', lea).stage).toEqual([]);
    const renomeada = { ...lea, etapas: [{ id: 's1', name: 'Primeiro contato' }] };
    expect(ler('leads', '?fase=s1', renomeada).stage).toEqual(['Primeiro contato']);
  });

  it('categoria da Meta aceita os grupos do Foco em, e o resto cai em todos', () => {
    expect(ler('dailyGoal', '?cat=renovacao', {}).cat).toBe('renovacao');
    expect(ler('dailyGoal', '?cat=banana', {}).cat).toBe('all');
    expect(montar('dailyGoal', { cat: 'vencido' }, {})).toBe('?cat=vencido');
  });

  it('booleano só é escrito ligado', () => {
    expect(ler('kanban', '?atraso=1', lea).overdue).toBe(true);
    expect(ler('kanban', '?atraso=0', lea).overdue).toBe(false);
    expect(montar('kanban', { ...ler('kanban', '', lea), overdue: true }, lea)).toBe('?funil=f1&atraso=1');
  });

  it('origem e ordem de Todos os leads', () => {
    const com = { ...lea, origens: ['Instagram', 'Indicação'] };
    expect(ler('leads', '?origem=Instagram&ordem=acao', com)).toMatchObject({ origem: 'Instagram', order: 'acao' });
    // Origem que saiu do catálogo e ordem desconhecida caem no padrão.
    expect(ler('leads', '?origem=Sumiu&ordem=banana', com)).toMatchObject({ origem: null, order: 'cadastro' });
    // O padrão não é escrito.
    expect(montar('leads', { ...ler('leads', '', com), order: 'cadastro' }, com)).toBe('?funil=f1');
    expect(montar('leads', { ...ler('leads', '', com), origem: 'Instagram', order: 'contato' }, com))
      .toBe('?funil=f1&origem=Instagram&ordem=contato');
  });

  it('Todos os leads não tem mais atraso, quente nem em aberto no endereço', () => {
    expect(SCREEN_PARAM_NAMES.leads).not.toContain('atraso');
    expect(SCREEN_PARAM_NAMES.leads).not.toContain('quente');
    expect(SCREEN_PARAM_NAMES.leads).not.toContain('aberto');
  });
});

describe('funil das telas de lista', () => {
  const lea = { users, funis, etapas, podeResp: true, respPadrao: [], funilPadrao: 'f1' };

  it('sem funil no endereço vale o último funil usado', () => {
    expect(ler('leads', '', lea).funnel).toBe('f1');
    expect(ler('leads', '?funil=f2', lea).funnel).toBe('f2');
    expect(ler('leads', '?funil=apagado', lea).funnel).toBe('f1');
  });

  it('o funil válido é sempre escrito, porque o padrão dele é de cada pessoa', () => {
    expect(montar('leads', ler('leads', '', lea), lea)).toBe('?funil=f1');
    expect(montar('kanban', ler('kanban', '?funil=f2', { ...lea, funilPadrao: 'f1' }), { ...lea, funilPadrao: 'f1' })).toBe('?funil=f2');
  });

  it('sem funil nenhum na academia o parâmetro não é escrito', () => {
    const vazio = { ...lea, funis: [], funilPadrao: null };
    expect(ler('leads', '?funil=f1', vazio).funnel).toBeNull();
    expect(montar('leads', ler('leads', '', vazio), vazio)).toBe('');
  });

  it('o funil da tela de lista é legível de fora, para o cadastro rápido não abrir no funil de antes', () => {
    const ctx = { funis, funilPadrao: 'f1' };
    expect(funnelFromSearch('kanban', '?funil=f2', ctx)).toBe('f2');
    expect(funnelFromSearch('leads', '?funil=f2&ordem=acao', ctx)).toBe('f2');
    expect(funnelFromSearch('leads', '?funil=apagado', ctx)).toBe('f1');
    expect(funnelFromSearch('leads', '', ctx)).toBe('f1');
    // Tela sem funil de lista (o do CRM é recorte do dashboard, não é o mesmo
    // estado) e tela sem parâmetro nenhum devolvem o último funil usado.
    for (const tela of ['dashCrm', 'clientes', 'ficha', 'xyz']) {
      expect(funnelFromSearch(tela, '?funil=f2', ctx), tela).toBe('f1');
    }
    expect(funnelFromSearch('kanban', '?funil=f2', { funis, funilPadrao: null })).toBe('f2');
    expect(funnelFromSearch('kanban', '', {})).toBeNull();
  });
});

describe('dia e período de Aulas e Visitas', () => {
  const aulas = { users, podeResp: true, respPadrao: [], professores: [{ id: 'p1' }], temAndamento: true };
  const visitas = { users, podeResp: true, respPadrao: [], temAndamento: false };

  it('atalho de dia traduz o código do endereço para o id da tela', () => {
    const pares = [['hoje', 'today'], ['ontem', 'yesterday'], ['amanha', 'tomorrow'], ['andamento', 'ongoing']];
    for (const [cod, id] of pares) expect(ler('aulas', `?dia=${cod}`, aulas).day, cod).toBe(id);
    expect(ler('aulas', '?dia=banana', aulas).day).toBe('today');
  });

  it('em andamento só existe em Aulas', () => {
    expect(ler('visitas', '?dia=andamento', visitas).day).toBe('today');
    expect(montar('visitas', { day: 'ongoing', de: null, ate: null, resp: [] }, visitas)).toBe('');
  });

  it('período válido ganha do atalho de dia', () => {
    const v = ler('aulas', '?dia=ontem&de=2026-09-01&ate=2026-09-20', aulas);
    expect([v.day, v.de, v.ate]).toEqual([null, '2026-09-01', '2026-09-20']);
    expect(montar('aulas', v, aulas)).toBe('?de=2026-09-01&ate=2026-09-20');
  });

  it('período torto cai fora inteiro e a tela abre no dia padrão', () => {
    const tortos = [
      '?de=2026-09-20&ate=2026-09-01',
      '?de=2026-08-01&ate=2026-09-20',
      '?de=2026-09-01',
      '?ate=2026-09-20',
      '?de=banana&ate=2026-09-20',
      '?de=2026-09-31&ate=2026-10-01',
    ];
    for (const q of tortos) {
      const v = ler('aulas', q, aulas);
      expect([v.day, v.de, v.ate], q).toEqual(['today', null, null]);
      expect(volta('aulas', q, aulas), q).toBe('');
    }
  });

  it('o teto é de 30 dias, e trinta dias certos passam', () => {
    expect(ler('aulas', '?de=2026-09-01&ate=2026-10-01', aulas).de).toBe('2026-09-01');
    expect(ler('aulas', '?de=2026-09-01&ate=2026-10-02', aulas).de).toBeNull();
  });

  it('a distância até hoje não é peneirada: o período de janeiro passado abre', () => {
    // Só a largura tem teto. Antes da entrega o gestor digitava qualquer janela
    // de 30 dias, em qualquer distância, e a tela abria; com o filtro no
    // endereço isso continua valendo.
    expect(ler('aulas', '?de=2026-01-05&ate=2026-01-30', aulas).de).toBe('2026-01-05');
    expect(ler('aulas', '?de=2027-09-01&ate=2027-09-30', aulas).ate).toBe('2027-09-30');
  });

  it('professor aceita os do catálogo e o treina sozinho, e some para quem não filtra', () => {
    expect(ler('aulas', `?prof=p1,${SOLO_TRAINING}`, aulas).prof).toEqual(['p1', SOLO_TRAINING]);
    expect(ler('aulas', '?prof=p9', aulas).prof).toEqual([]);
    expect(ler('aulas', '?prof=p1,apagado', aulas).prof).toEqual(['p1']);
    expect(ler('aulas', '?prof=p1', { ...aulas, podeResp: false }).prof).toEqual([]);
    expect(volta('aulas', `?prof=p1,${SOLO_TRAINING}`, aulas)).toBe(`?prof=p1,${SOLO_TRAINING}`);
  });
});

describe('ida e volta de tudo', () => {
  it('ler e montar de novo devolve a mesma query, para toda tela', () => {
    const ctx = {
      currentKey: HOJE, users, funis, etapas, situacoes, professores: [{ id: 'p1' }],
      podeResp: true, respPadrao: [], funilPadrao: 'f1', temAndamento: true,
    };
    const casos = [
      ['dashOperacional', '?mes=2026-08&comparar=0&comparar-com=2026-06&pessoa=u1'],
      ['dashCrm', '?mes=2026-08&pessoa=u1&funil=f2'],
      ['dashGerencial', '?mes=2026-08&comparar=0'],
      ['kanban', '?funil=f2&mes=2026-07&resp=u1&atraso=1'],
      ['clientes', '?sit=ativo&resp=u1,u2'],
      ['leads', '?funil=f1&fase=s1&resp=u2&ordem=acao'],
      ['aulas', '?de=2026-09-01&ate=2026-09-10&resp=u1&prof=p1'],
      ['visitas', '?dia=ontem&resp=u1'],
      ['dailyGoal', '?cat=atrasado'],
    ];
    // Só o Gerencial peneira o mês da comparação pelos meses com venda; as
    // outras telas usam os doze meses anteriores ao mês exibido.
    for (const [tela, q] of casos) {
      const c = tela === 'dashGerencial' ? { ...ctx, mesesComparaveis: () => ['2026-07', '2026-05'] } : ctx;
      expect(volta(tela, q, c), tela).toBe(q);
    }
  });

  it('valor com caractere especial volta legível, e a vírgula não vira código', () => {
    const ctx = { users: [{ id: 'a b' }, { id: 'c&d' }], podeResp: true, respPadrao: [], situacoes };
    const q = montar('clientes', { status: [], resp: ['a b', 'c&d'] }, ctx);
    expect(q).toBe('?resp=a%20b,c%26d');
    expect(ler('clientes', q, ctx).resp).toEqual(['a b', 'c&d']);
  });

  it('nome que a tela não conhece é ignorado, e some na próxima montagem', () => {
    expect(ler('dailyGoal', '?cat=vencido&mes=2026-08&invite=x', {})).toEqual({ cat: 'vencido', prof: null, consultor: null, ver: null, foco: null });
    expect(volta('dailyGoal', '?cat=vencido&mes=2026-08&invite=x', {})).toBe('?cat=vencido');
  });
});

describe('contrato do contexto dos três dashboards', () => {
  // A tela monta a lista de meses com 12 opções a partir do mês corrente
  // (Array.from({length: 12}, (_, i) => addMonthsToKey(currentKey, -i))) e a
  // seta trava em addMonthsToKey(currentKey, -11). O endereço obedece à mesma
  // janela, senão um link abriria um mês que o seletor não sabe mostrar.
  it('a janela do mês do endereço é a mesma lista de 12 meses da barra', () => {
    const doze = Array.from({ length: 12 }, (_, i) => {
      const [a, m] = HOJE.split('-').map(Number);
      const d = new Date(a, m - 1 - i, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
    for (const m of doze) expect(ler('dashOperacional', `?mes=${m}`, dash).monthKey, m).toBe(m);
    const antesDaLista = doze[doze.length - 1];
    expect(ler('dashOperacional', `?mes=${antesDaLista}`, dash).monthKey).toBe(antesDaLista);
  });

  it('trocar de mês limpa o mês da comparação, como a barra já fazia', () => {
    const v = ler('dashOperacional', '?mes=2026-08&comparar-com=2026-07', dash);
    expect(montar('dashOperacional', { ...v, monthKey: '2026-06', compareKey: null }, dash)).toBe('?mes=2026-06');
  });

  it('o Gerencial sem nenhum mês com venda não escreve comparativo nenhum', () => {
    const ctx = { currentKey: HOJE, mesesComparaveis: () => [] };
    expect(ler('dashGerencial', '?comparar-com=2026-07', ctx).compareKey).toBeNull();
    expect(montar('dashGerencial', { monthKey: HOJE, compareOn: true, compareKey: '2026-07' }, ctx)).toBe('');
  });

  it('o Gerencial não tem filtro de pessoa, e um pessoa no endereço dele é ignorado', () => {
    expect(ler('dashGerencial', '?pessoa=u1', { currentKey: HOJE })).toEqual({ monthKey: HOJE, compareOn: true, compareKey: null });
  });

  it('o funil do CRM é o recorte do dashboard e não conhece o último funil usado', () => {
    const ctx = { ...dash, funis, funilPadrao: 'f2' };
    expect(ler('dashCrm', '', ctx).funnel).toBe('all');
    expect(montar('dashCrm', ler('dashCrm', '', ctx), ctx)).toBe('');
  });

  it('desligar o comparativo e escolher pessoa cabem na mesma query', () => {
    expect(montar('dashCrm', { monthKey: HOJE, compareOn: false, compareKey: null, person: 'u1', funnel: 'all' }, { ...dash, funis }))
      .toBe('?comparar=0&pessoa=u1');
  });

  it('clicar na linha da pessoa e clicar de novo limpa: os dois estados cabem no endereço', () => {
    const ctx = { ...dash, funis };
    const escolhida = { ...ler('dashCrm', '', ctx), person: 'u2' };
    expect(montar('dashCrm', escolhida, ctx)).toBe('?pessoa=u2');
    expect(montar('dashCrm', { ...escolhida, person: 'all' }, ctx)).toBe('');
  });

  it('pessoa desligada no meio da sessão some do endereço na próxima escolha', () => {
    const antes = { ...dash, users: [...users, { id: 'u9' }] };
    const depois = dash;
    const v = ler('dashOperacional', '?pessoa=u9', antes);
    expect(v.person).toBe('u9');
    expect(montar('dashOperacional', v, depois)).toBe('');
    expect(ler('dashOperacional', '?pessoa=u9', depois).person).toBe('all');
  });

  it('o endereço curto da academia e o endereço longo do Operacional leem igual', () => {
    const q = '?mes=2026-08&comparar=0&pessoa=u1';
    expect(ler('dashboard', q, dash)).toEqual(ler('dashOperacional', q, dash));
  });
});

describe('mês de cadastro do Pipeline', () => {
  const kanban = { users, funis, podeResp: true, respPadrao: [], funilPadrao: 'f1', currentKey: HOJE };

  it('ausente é todos os meses, e todos os meses não é escrito', () => {
    expect(ler('kanban', '', kanban).monthKey).toBeNull();
    expect(montar('kanban', { funnel: 'f1', monthKey: null, resp: [], overdue: false }, kanban)).toBe('?funil=f1');
  });

  it('o mês atual também é escrito, porque o padrão é todos os meses', () => {
    expect(ler('kanban', '?mes=2026-09', kanban).monthKey).toBe('2026-09');
    expect(montar('kanban', { funnel: 'f1', monthKey: '2026-09', resp: [], overdue: false }, kanban)).toBe('?funil=f1&mes=2026-09');
  });

  it('vale até 11 meses antes do atual; fora disso, e lixo, cai em todos os meses', () => {
    expect(ler('kanban', '?mes=2025-10', kanban).monthKey).toBe('2025-10');
    expect(ler('kanban', '?mes=2025-09', kanban).monthKey).toBeNull();
    expect(ler('kanban', '?mes=2026-10', kanban).monthKey).toBeNull();
    expect(ler('kanban', '?mes=setembro', kanban).monthKey).toBeNull();
    expect(montar('kanban', { funnel: 'f1', monthKey: '2025-09', resp: [], overdue: false }, kanban)).toBe('?funil=f1');
  });

  it('sem o mês atual no contexto, nenhum mês vale', () => {
    const semHoje = { ...kanban, currentKey: undefined };
    expect(ler('kanban', '?mes=2026-09', semHoje).monthKey).toBeNull();
  });
});

describe('contrato do contexto do Pipeline e de Clientes', () => {
  const kanban = { users, funis, podeResp: true, respPadrao: ['u2'], funilPadrao: 'f1' };
  const gestorNoKanban = { ...kanban, respPadrao: [] };

  it('o consultor abre na própria carteira e o gestor na equipe, sem nada no endereço', () => {
    expect(ler('kanban', '', kanban).resp).toEqual(['u2']);
    expect(ler('kanban', '', gestorNoKanban).resp).toEqual([]);
  });

  it('o consultor que abre o board para a equipe inteira fica com isso no endereço', () => {
    expect(montar('kanban', { ...ler('kanban', '', kanban), resp: [] }, kanban)).toBe('?funil=f1&resp=');
  });

  it('limpar devolve o board ao padrão do papel, e o endereço só guarda o funil', () => {
    const limpo = { funnel: 'f1', resp: ['u2'], overdue: false };
    expect(montar('kanban', limpo, kanban)).toBe('?funil=f1');
  });

  it('o Pipeline não tem fase, situação nem quente no endereço', () => {
    expect(ler('kanban', '?fase=s1&sit=ativo&quente=1', kanban)).toEqual({ funnel: 'f1', monthKey: null, resp: ['u2'], overdue: false });
  });

  it('Clientes junta situação e responsável na mesma query, na ordem da tabela', () => {
    const ctx = { users, situacoes, podeResp: true, respPadrao: [] };
    expect(montar('clientes', { status: ['ativo', 'a_vencer'], resp: ['u1'] }, ctx)).toBe('?sit=ativo,a_vencer&resp=u1');
  });

  it('link de gestor aberto por consultor mostra a lista inteira em Clientes', () => {
    const consultor = { users, situacoes, podeResp: false, respPadrao: [] };
    const v = ler('clientes', '?sit=ativo&resp=u1', consultor);
    expect(v).toEqual({ status: ['ativo'], resp: [], risco: [] });
    expect(montar('clientes', v, consultor)).toBe('?sit=ativo');
  });

  it('sem contrato é uma situação de tela, não de contrato, e passa pelo endereço', () => {
    const ctx = { users, situacoes, podeResp: true, respPadrao: [] };
    expect(ler('clientes', '?sit=sem_contrato', ctx).status).toEqual(['sem_contrato']);
  });

  it('o filtro de plano não existe no endereço nesta entrega', () => {
    const ctx = { users, situacoes, podeResp: true, respPadrao: [] };
    expect(ler('clientes', '?plano=Clube%2B', ctx)).toEqual({ status: [], resp: [], risco: [] });
  });
});

describe('contrato do contexto de Todos os leads e da Meta', () => {
  // A tela passa as etapas como FUNÇÃO do funil escolhido, porque a lista de
  // etapas depende do funil e o funil é lido antes da fase na mesma passada.
  const porFunil = { f1: [{ id: 's1', name: 'Novo' }], f2: [{ id: 's9', name: 'Cobrança' }] };
  const lea = {
    users, funis, situacoes, podeResp: true, respPadrao: [], funilPadrao: 'f1',
    etapas: (fid) => porFunil[fid] || [],
  };

  it('a fase é peneirada contra as etapas do funil que veio na mesma query', () => {
    expect(ler('leads', '?funil=f1&fase=s1', lea).stage).toEqual(['Novo']);
    expect(ler('leads', '?funil=f2&fase=s1', lea).stage).toEqual([]);
    expect(ler('leads', '?funil=f2&fase=s9', lea).stage).toEqual(['Cobrança']);
  });

  it('venda e perda valem em qualquer funil, porque não são etapa cadastrada', () => {
    expect(ler('leads', `?funil=f2&fase=${FASE_VENDA},${FASE_PERDA}`, lea).stage).toEqual(['Venda', 'Perda']);
  });

  it('trocar de funil e limpar a fase cabem numa navegação só', () => {
    const antes = ler('leads', '?funil=f1&fase=s1&ordem=acao', lea);
    expect(montar('leads', { ...antes, funnel: 'f2', stage: [] }, lea)).toBe('?funil=f2&ordem=acao');
  });

  it('fase de um funil que não é mais o escolhido some sozinha na montagem', () => {
    expect(montar('leads', { funnel: 'f2', stage: ['Novo'], resp: [], overdue: false, hot: false }, lea)).toBe('?funil=f2');
  });

  it('origem e ordem convivem com a fase, na ordem da tabela', () => {
    expect(montar('leads', { funnel: 'f1', stage: ['Novo'], resp: ['u1'], origem: 'Instagram', order: 'acao' }, { ...lea, origens: ['Instagram'] }))
      .toBe('?funil=f1&fase=s1&resp=u1&origem=Instagram&ordem=acao');
  });

  it('o responsável de Todos os leads também é de gestor', () => {
    const consultor = { ...lea, podeResp: false };
    expect(ler('leads', '?resp=u1', consultor).resp).toEqual([]);
  });

  it('etapa cadastrada com o nome de uma coluna terminal não rouba o código dela', () => {
    // O catálogo de etapas é livre, e a tela já trata as duas como a mesma
    // opção (o filtro guarda o NOME). No endereço o nome vira sempre o código
    // curto, que não some quando a etapa é apagada.
    const comVenda = { ...lea, etapas: () => [{ id: 'sX', name: 'Venda' }] };
    expect(montar('leads', { funnel: 'f1', stage: ['Venda'], resp: [], overdue: false, hot: false }, comVenda))
      .toBe(`?funil=f1&fase=${FASE_VENDA}`);
    expect(ler('leads', `?funil=f1&fase=${FASE_VENDA}`, comVenda).stage).toEqual(['Venda']);
    expect(ler('leads', '?funil=f1&fase=sX', comVenda).stage).toEqual(['Venda']);
  });

  it('a categoria da Meta cobre os grupos do Foco em, e cada um volta pelo mesmo código', () => {
    for (const v of FOCO_ORDER) {
      expect(ler('dailyGoal', `?cat=${v}`, {}).cat, v).toBe(v);
      expect(volta('dailyGoal', `?cat=${v}`, {}), v).toBe(v === 'all' ? '' : `?cat=${v}`);
    }
  });

  it('a Meta guarda só a categoria no endereço, e parâmetro desconhecido cai no padrão', () => {
    expect(SCREEN_PARAM_NAMES.dailyGoal).toEqual(['cat', 'prof', 'consultor', 'ver', 'foco']);
    expect(ler('dailyGoal', '?ver=minha&foco=renovar', {})).toMatchObject({ ver: 'minha', foco: 'renovar' });
    expect(ler('dailyGoal', '?foco=avaliacoes', {}).foco).toBe('avaliacoes');
    expect(ler('dailyGoal', '?ver=todos&foco=outro', {})).toMatchObject({ ver: null, foco: null });
    expect(ler('dailyGoal', '?visao=equipe&dia=14', {})).toEqual({ cat: 'all', prof: null, consultor: null, ver: null, foco: null });
  });
});

describe('contrato do contexto de Aulas e Visitas', () => {
  const aulas = { users, podeResp: true, respPadrao: [], professores: [{ id: 'p1' }, { id: 'p2' }], temAndamento: true };
  const visitas = { users, podeResp: true, respPadrao: [], temAndamento: false };

  it('o atalho de dia padrão é hoje e não é escrito', () => {
    expect(ler('visitas', '', visitas)).toEqual({ day: 'today', de: null, ate: null, resp: [] });
    expect(montar('visitas', ler('visitas', '', visitas), visitas)).toBe('');
  });

  it('escolher um dia apaga o período, e escolher período apaga o dia', () => {
    // As duas navegações que a tela faz: clicar numa aba de dia e aplicar o
    // período no popover. Cada uma escreve um lado do par e apaga o outro na
    // mesma escrita, então o endereço nunca fica com os dois.
    const comPeriodo = ler('aulas', '?de=2026-09-01&ate=2026-09-10', aulas);
    expect(montar('aulas', { ...comPeriodo, day: 'yesterday', de: null, ate: null }, aulas)).toBe('?dia=ontem');
    const comDia = ler('aulas', '?dia=ontem', aulas);
    expect(montar('aulas', { ...comDia, day: null, de: '2026-09-01', ate: '2026-09-10' }, aulas))
      .toBe('?de=2026-09-01&ate=2026-09-10');
  });

  it('limpar o período devolve hoje, e guarda a aba de dia quando havia uma', () => {
    // Com período ativo o dia é nulo (o período ganha), então cai em Hoje; sem
    // período, a aba onde a pessoa está continua acesa.
    expect(diaAoLimparPeriodo(null)).toBe('today');
    expect(diaAoLimparPeriodo('ongoing')).toBe('ongoing');
    expect(diaAoLimparPeriodo('yesterday')).toBe('yesterday');
    const v = ler('aulas', '?de=2026-09-01&ate=2026-09-10&resp=u1', aulas);
    expect(montar('aulas', { ...v, de: null, ate: null, day: diaAoLimparPeriodo(v.day) }, aulas)).toBe('?resp=u1');
  });

  it('o consultor não é recortado por responsável nem por professor', () => {
    // O botão de filtros inteiro é de gestor nesta tela, então um link de
    // gestor não pode prender o consultor num recorte que ele não vê nem
    // consegue limpar. Vale nas duas direções: some na leitura e some na
    // montagem, então o primeiro clique dele já limpa o endereço.
    const consultor = { ...aulas, podeResp: false };
    const v = ler('aulas', '?resp=u1&prof=p1&dia=ontem', consultor);
    expect([v.resp, v.prof, v.day]).toEqual([[], [], 'yesterday']);
    expect(montar('aulas', { ...v, resp: ['u1'], prof: ['p1'] }, consultor)).toBe('?dia=ontem');
    const semResp = ler('visitas', '?resp=u1&dia=ontem', { ...visitas, podeResp: false });
    expect([semResp.resp, semResp.day]).toEqual([[], 'yesterday']);
  });

  it('professor e responsável juntos, na ordem da tabela', () => {
    expect(montar('aulas', { day: 'today', de: null, ate: null, resp: ['u1'], prof: ['p1', SOLO_TRAINING] }, aulas))
      .toBe(`?resp=u1&prof=p1,${SOLO_TRAINING}`);
  });
});

describe('Relatórios', () => {
  // 25/09/2026: o intervalo aceita de 01/10/2025 até hoje.
  const origens = ['Instagram', 'Indicação'];
  const rel = { currentKey: HOJE, todayKey: '2026-09-25', users, podeResp: true, respPadrao: [], funis, origens };

  it('os nomes, na ordem do endereço', () => {
    expect(SCREEN_PARAM_NAMES.relatorios).toEqual(['mes', 'periodo', 'de', 'ate', 'dias', 'resp', 'origem', 'funil', 'plano', 'prof', 'recorte', 'lista']);
    expect(volta('relatorios', '?lista=1', rel)).toBe('?lista=1');
    expect(volta('relatorios', '?lista=sim', rel)).toBe('');
  });

  it('endereço limpo é o mês atual, a equipe toda, todas as origens e todos os funis, e nada é escrito', () => {
    const v = ler('relatorios', '', rel);
    expect(v).toEqual({ monthKey: HOJE, periodo: null, de: null, ate: null, dias: 7, resp: [], origem: null, funnel: 'all', planoIds: [], profIds: [], recorte: null, lista: false });
    expect(montar('relatorios', v, rel)).toBe('');
  });

  it('plano e professor, só os do cadastro (os relatórios de Clientes)', () => {
    const comCadastro = { ...rel, planos: [{ id: 'p1' }, { id: 'p2' }], profs: [{ id: 'f1' }] };
    expect(ler('relatorios', '?plano=p2,p9&prof=f1', comCadastro)).toMatchObject({ planoIds: ['p2'], profIds: ['f1'] });
    expect(volta('relatorios', '?plano=p1,p2&prof=f1', comCadastro)).toBe('?plano=p1,p2&prof=f1');
    expect(ler('relatorios', '?plano=p2&prof=f1', rel)).toMatchObject({ planoIds: [], profIds: [] });
  });

  it('mês que ainda não chegou só vale onde a tela olha para a frente (Renovações)', () => {
    const frente = { ...rel, mesesAFrente: 6 };
    expect(volta('relatorios', '?mes=2026-11', frente)).toBe('?mes=2026-11');
    expect(ler('relatorios', '?mes=2027-04', frente).monthKey).toBe(HOJE);
    expect(volta('relatorios', '?mes=2026-11', rel)).toBe('');
  });

  it('atalho vale e apaga o mês; de e até ganham do atalho', () => {
    expect(ler('relatorios', '?mes=2026-07&periodo=semana', rel)).toMatchObject({ periodo: 'semana', monthKey: HOJE });
    expect(ler('relatorios', '?periodo=hoje&de=2026-09-01&ate=2026-09-10', rel))
      .toMatchObject({ periodo: null, de: '2026-09-01', ate: '2026-09-10', monthKey: HOJE });
    expect(volta('relatorios', '?mes=2026-07&periodo=semana', rel)).toBe('?periodo=semana');
  });

  it('intervalo recusado cai no mês atual, sem aviso', () => {
    for (const q of ['?de=2026-09-10&ate=2026-09-01', '?de=2025-09-30&ate=2026-09-01', '?de=2026-09-01&ate=2026-09-26', '?de=2026-09-01']) {
      expect(ler('relatorios', q, rel), q).toMatchObject({ periodo: null, de: null, ate: null, monthKey: HOJE });
      expect(volta('relatorios', q, rel), q).toBe('');
    }
  });

  it('o mês do modo mês vale nos últimos 12 meses', () => {
    expect(volta('relatorios', '?mes=2026-07', rel)).toBe('?mes=2026-07');
    expect(ler('relatorios', '?mes=2025-07', rel).monthKey).toBe(HOJE);
  });

  it('consultores, origem e funil do catálogo; o que sumiu cai no padrão', () => {
    expect(ler('relatorios', '?resp=u1,u9&origem=Instagram&funil=f1', rel)).toMatchObject({ resp: ['u1'], origem: 'Instagram', funnel: 'f1' });
    expect(ler('relatorios', '?origem=Outdoor&funil=f9', rel)).toMatchObject({ origem: null, funnel: 'all' });
    expect(volta('relatorios', '?resp=u2&origem=Indica%C3%A7%C3%A3o&funil=f1', rel)).toBe('?resp=u2&origem=Indica%C3%A7%C3%A3o&funil=f1');
  });

  it('o recorte da lista no formato tipo:valor', () => {
    expect(ler('relatorios', '?recorte=situacao:matricularam', rel).recorte).toBe('situacao:matricularam');
    expect(volta('relatorios', '?recorte=origem:Instagram', rel)).toBe('?recorte=origem%3AInstagram');
    for (const q of [
      '?recorte=', '?recorte=matricularam', '?recorte=Situacao:x',
      '?recorte=origem:a%09b', // tab
      '?recorte=origem:a%00b', // NUL
    ]) {
      expect(ler('relatorios', q, rel).recorte, q).toBeNull();
    }
  });

  it('o recorte de um nome de catálogo comprido vale até 200 caracteres depois do tipo, e o de 201 não', () => {
    // O nome de uma origem não tem limite no catálogo. Com o teto antigo (80), a
    // linha de uma origem comprida clicava e não filtrava nada.
    const comprido = (n) => `origem:${'x'.repeat(n)}`;
    for (const n of [80, 81, 200]) {
      const q = `?recorte=${encodeURIComponent(comprido(n))}`;
      expect(ler('relatorios', q, rel).recorte, `${n}`).toBe(comprido(n));
      expect(volta('relatorios', q, rel), `${n}`).toBe(q);
    }
    expect(ler('relatorios', `?recorte=${comprido(201)}`, rel).recorte).toBeNull();
    // O que a tela escreve ao clicar na linha: o de 201 não é escrito, e o de 200 é.
    const v = ler('relatorios', '', rel);
    expect(montar('relatorios', { ...v, recorte: comprido(200) }, rel)).toBe(`?recorte=${encodeURIComponent(comprido(200))}`);
    expect(montar('relatorios', { ...v, recorte: comprido(201) }, rel)).toBe('');
    // A regra do caractere de controle continua valendo no tamanho novo.
    expect(ler('relatorios', `?recorte=${encodeURIComponent(`origem:${'x'.repeat(100)}\t${'y'.repeat(50)}`)}`, rel).recorte).toBeNull();
  });

  it('o corte de Leads parados: 3, 15 e 30 dias são escritos, e o 7, que é o padrão, não', () => {
    expect(DIAS_PARADOS).toEqual([3, 7, 15, 30]);
    for (const n of [3, 15, 30]) {
      expect(ler('relatorios', `?dias=${n}`, rel).dias, `${n}`).toBe(n);
      expect(volta('relatorios', `?dias=${n}`, rel), `${n}`).toBe(`?dias=${n}`);
    }
    expect(volta('relatorios', '?dias=7', rel)).toBe('');
    // O que não é um dos quatro cai no padrão, sem aviso.
    for (const q of ['?dias=10', '?dias=07', '?dias=15.0', '?dias=', '?dias=abc']) {
      expect(ler('relatorios', q, rel).dias, q).toBe(7);
      expect(volta('relatorios', q, rel), q).toBe('');
    }
    // Vem depois do período e antes dos consultores, e anda junto com os outros filtros.
    const v = ler('relatorios', '?periodo=semana&resp=u1', rel);
    expect(montar('relatorios', { ...v, dias: 15 }, rel)).toBe('?periodo=semana&dias=15&resp=u1');
  });

  it('o que a tela monta ao escolher o período: o mês antigo não vai junto, e o intervalo ganha', () => {
    const v = ler('relatorios', '?mes=2026-07', rel);
    expect(montar('relatorios', { ...v, periodo: 'semana' }, rel)).toBe('?periodo=semana');
    expect(montar('relatorios', { ...v, de: '2026-09-01', ate: '2026-09-10' }, rel)).toBe('?de=2026-09-01&ate=2026-09-10');
    expect(montar('relatorios', { ...v, periodo: 'hoje', de: '2026-09-01', ate: '2026-09-10' }, rel)).toBe('?de=2026-09-01&ate=2026-09-10');
    expect(montar('relatorios', { ...v, periodo: 'hoje', de: '2026-09-10', ate: '2026-09-01' }, rel)).toBe('?periodo=hoje');
    expect(montar('relatorios', { ...v, origem: 'Outdoor', recorte: 'sem formato' }, rel)).toBe('?mes=2026-07');
  });

  it('intervalo válido: ida e volta, e o mês do endereço some na leitura', () => {
    expect(volta('relatorios', '?mes=2026-07&periodo=hoje&de=2026-09-01&ate=2026-09-10', rel)).toBe('?de=2026-09-01&ate=2026-09-10');
    expect(ler('relatorios', '?mes=2026-07&de=2026-09-01&ate=2026-09-10', rel))
      .toMatchObject({ periodo: null, de: '2026-09-01', ate: '2026-09-10', monthKey: HOJE });
  });

  it('sem todayKey nenhum intervalo vale; data final sozinha e periodo desconhecido caem no padrão', () => {
    expect(ler('relatorios', '?de=2026-09-01&ate=2026-09-10', { ...rel, todayKey: undefined }))
      .toMatchObject({ de: null, ate: null, monthKey: HOJE });
    expect(ler('relatorios', '?ate=2026-09-10', rel)).toMatchObject({ de: null, ate: null, periodo: null, monthKey: HOJE });
    expect(ler('relatorios', '?mes=2026-07&periodo=banana', rel)).toMatchObject({ periodo: null, monthKey: '2026-07' });
  });
});

// A categoria da Meta é o grupo da barra "Foco em" desde a virada da tela nova
// (PR 5 do plano da Meta). Os links de antes continuam abrindo a tela.
describe('categoria da Meta (Foco em)', () => {
  it('os links antigos de visita e de aula caem em compromissos, e o de amanhã cai em todos', () => {
    expect(ler('dailyGoal', '?cat=visita_hoje', {}).cat).toBe('compromissos');
    expect(ler('dailyGoal', '?cat=aula_hoje', {}).cat).toBe('compromissos');
    expect(volta('dailyGoal', '?cat=visita_hoje', {})).toBe('?cat=compromissos');
    expect(ler('dailyGoal', '?cat=amanha', {}).cat).toBe('all');
    expect(volta('dailyGoal', '?cat=amanha', {})).toBe('');
  });

  it('o que a barra não conhece não é escrito', () => {
    expect(montar('dailyGoal', { cat: 'tomorrow' }, {})).toBe('');
    expect(montar('dailyGoal', { cat: 'visita_hoje' }, {})).toBe('');
    expect(montar('dailyGoal', { cat: 'all' }, {})).toBe('');
  });

  it('o ?meta=nova da fase de testes não é mais lido e some ao escrever', () => {
    expect(ler('dailyGoal', '?meta=nova&cat=atrasado', {})).toEqual({ cat: 'atrasado', prof: null, consultor: null, ver: null, foco: null });
    expect(volta('dailyGoal', '?meta=nova&cat=atrasado', {})).toBe('?cat=atrasado');
    expect(volta('dailyGoal', '?meta=nova', {})).toBe('');
  });
});

describe('período e trilha do plano de carreira (Carreira e perfil)', () => {
  const [professor, estagiario] = trilhasDe(null);
  const agora = new Date(2027, 2, 10);
  const lista = { trilhas: [professor, estagiario], agora };
  const perfil = { trilha: professor, agora };

  it('a lista tem a trilha e o período; o perfil, só o período', () => {
    expect(SCREEN_PARAM_NAMES.professores).toEqual(['trilha', 'ciclo']);
    expect(SCREEN_PARAM_NAMES.professorPerfil).toEqual(['ciclo']);
  });

  it('no perfil, a chave válida da trilha vale; o resto fica null', () => {
    expect(readScreenParams('professorPerfil', '?ciclo=2026', perfil)).toEqual({ ciclo: '2026' });
    expect(readScreenParams('professorPerfil', '', perfil)).toEqual({ ciclo: null });
    ['2025', '2028', '2027-1', 'abc'].forEach((raw) => {
      expect(readScreenParams('professorPerfil', `?ciclo=${raw}`, perfil), raw).toEqual({ ciclo: null });
    });
    expect(readScreenParams('professorPerfil', '?ciclo=2026', { agora })).toEqual({ ciclo: null });
  });

  it('na lista, o período só vale com uma trilha escolhida', () => {
    expect(readScreenParams('professores', '?ciclo=2026', lista)).toEqual({ trilha: null, ciclo: null });
    expect(readScreenParams('professores', '?trilha=estagiario&ciclo=2027-1', lista)).toEqual({ trilha: 'estagiario', ciclo: '2027-1' });
    expect(readScreenParams('professores', '?trilha=estagiario&ciclo=2026', lista)).toEqual({ trilha: 'estagiario', ciclo: null });
    expect(readScreenParams('professores', '?trilha=sumiu', lista)).toEqual({ trilha: null, ciclo: null });
  });

  it('o período de agora e a trilha sumida não se escrevem', () => {
    expect(screenParamsQuery('professorPerfil', { ciclo: '2027' }, perfil)).toBe('');
    expect(screenParamsQuery('professorPerfil', { ciclo: '2026' }, perfil)).toBe('?ciclo=2026');
    expect(screenParamsQuery('professores', { trilha: 'estagiario', ciclo: '2026-2' }, lista)).toBe('?trilha=estagiario&ciclo=2026-2');
    expect(screenParamsQuery('professores', { trilha: null, ciclo: '2026' }, lista)).toBe('');
    expect(screenParamsQuery('professores', { trilha: 'sumiu', ciclo: null }, lista)).toBe('');
  });
});

describe('Equipe & acessos', () => {
  // Os filtros da tela Contratos dividem a tabela (screenParams.contratos.test.js).
  const CONTRATOS_PADRAO = { tipoContrato: null, modalidadeContrato: null, mesMetas: null, metaEscolhida: null, abaComissoes: null, perfilEscolhido: null, grupoDasConfiguracoes: null };
  it('ausente é ativos e todos; valor de fora cai no padrão', () => {
    expect(readScreenParams('settings', '')).toEqual({ situacao: 'ativos', funcao: null, vinculo: null, acesso: null, ...CONTRATOS_PADRAO });
    expect(readScreenParams('settings', '?sit=xyz&funcao=dono&vinculo=nada&acesso=talvez'))
      .toEqual({ situacao: 'ativos', funcao: null, vinculo: null, acesso: null, ...CONTRATOS_PADRAO });
  });
  it('lê e escreve os quatro, sem escrever o padrão', () => {
    const q = '?sit=desligados&funcao=professor&vinculo=estagio&acesso=sem';
    const v = readScreenParams('settings', q);
    expect(v).toEqual({ situacao: 'desligados', funcao: 'professor', vinculo: 'estagio', acesso: 'sem', ...CONTRATOS_PADRAO });
    expect(screenParamsQuery('settings', v)).toBe(q);
    expect(screenParamsQuery('settings', { situacao: 'ativos', funcao: null, vinculo: null, acesso: null, ...CONTRATOS_PADRAO })).toBe('');
  });
});

describe('settings: a meta escolhida nas Metas da academia', () => {
  const ctx = { currentKey: '2026-11', metaIds: ['meta-aaaaaa', 'meta-bbbbbb'] };
  it('só vale um id das metas do mês', () => {
    expect(readScreenParams('settings', '?meta=meta-bbbbbb', ctx).metaEscolhida).toBe('meta-bbbbbb');
    expect(readScreenParams('settings', '?meta=meta-zzzzzz', ctx).metaEscolhida).toBe(null);
    expect(screenParamsQuery('settings', { mesMetas: '2026-12', metaEscolhida: 'meta-aaaaaa' }, ctx)).toBe('?mes=2026-12&meta=meta-aaaaaa');
  });
});

describe('settings: o mês das Metas da academia', () => {
  const ctx = { currentKey: '2026-11' };
  it('ausente é o mês atual, e vale de 12 meses para trás até dezembro do ano seguinte', () => {
    expect(readScreenParams('settings', '', ctx).mesMetas).toBe('2026-11');
    expect(readScreenParams('settings', '?mes=2027-11', ctx).mesMetas).toBe('2027-11');
    expect(readScreenParams('settings', '?mes=2027-12', ctx).mesMetas).toBe('2027-12');
    expect(readScreenParams('settings', '?mes=2028-01', ctx).mesMetas).toBe('2026-11');
    expect(readScreenParams('settings', '?mes=2025-11', ctx).mesMetas).toBe('2025-11');
    expect(readScreenParams('settings', '?mes=2025-10', ctx).mesMetas).toBe('2026-11');
    expect(readScreenParams('settings', '?mes=2026-13', ctx).mesMetas).toBe('2026-11');
  });
  it('em janeiro, a janela também vai até dezembro do ano seguinte', () => {
    expect(limitesDasMetas('2026-01')).toEqual({ primeiro: '2025-01', ultimo: '2027-12' });
    expect(readScreenParams('settings', '?mes=2027-12', { currentKey: '2026-01' }).mesMetas).toBe('2027-12');
    expect(readScreenParams('settings', '?mes=2028-01', { currentKey: '2026-01' }).mesMetas).toBe('2026-01');
  });
  it('o mês atual não se escreve, e sem o mês atual no ctx o mês não vale', () => {
    expect(screenParamsQuery('settings', { mesMetas: '2026-11' }, ctx)).toBe('');
    expect(screenParamsQuery('settings', { mesMetas: '2026-12' }, ctx)).toBe('?mes=2026-12');
    expect(readScreenParams('settings', '?mes=2026-12').mesMetas).toBe(null);
  });
});

describe('dailyGoal: prof', () => {
  const ctx = { podeVerProf: true, professoresAtivos: [{ id: 'p1' }, { id: 'p2' }] };
  it('lê só professor ativo, e só para quem pode ver', () => {
    expect(ler('dailyGoal', '?prof=p1', ctx).prof).toBe('p1');
    expect(ler('dailyGoal', '?prof=xx', ctx).prof).toBe(null);
    expect(ler('dailyGoal', '?prof=p1', { ...ctx, podeVerProf: false }).prof).toBe(null);
  });
  it('a Meta do próprio gestor não se escreve', () => {
    expect(montar('dailyGoal', { cat: 'all', prof: null }, ctx)).toBe('');
    expect(montar('dailyGoal', { cat: 'all', prof: 'p2' }, ctx)).toBe('?prof=p2');
  });
});

describe('Financeiro', () => {
  it('aceita o Mês passado da aba Vendas e o escreve no endereço', () => {
    expect(ler('?periodo=mes-passado')).toMatchObject({ periodoAReceber: 'mes-passado' });
    const q = screenParamsQuery('financeiro', { resp: [], periodoAReceber: 'mes-passado', de: null, ate: null, diaCaixa: '2026-12-01' }, ctx);
    expect(q).toBe('?periodo=mes-passado');
  });

  const ctx = { users, podeResp: true, respPadrao: [], hoje: '2026-12-01' };
  const ler = (q) => readScreenParams('financeiro', q, ctx);

  it('sem nada no endereço: equipe toda, esta semana e o caixa de hoje', () => {
    expect(ler('')).toEqual({ resp: [], periodoAReceber: 'semana', de: null, ate: null, diaCaixa: '2026-12-01', mesNotas: '2026-12', filtroNotas: 'todas', diaPagar: null, catPagar: null, sitPagar: null, filtroFit: 'todos' });
  });

  it('o dia das contas a pagar só vale dentro do mês da tela, e o que não existe é ignorado', () => {
    expect(ler('?vence=2026-12-10&cat=pessoal&sit=pagas')).toMatchObject({ diaPagar: '2026-12-10', catPagar: 'pessoal', sitPagar: 'pagas' });
    expect(ler('?mes=2026-11&vence=2026-12-10&cat=Outra%20Coisa&sit=xyz')).toMatchObject({ mesNotas: '2026-11', diaPagar: null, catPagar: null, sitPagar: null });
    expect(screenParamsQuery('financeiro', { ...ler(''), mesNotas: '2026-11', diaPagar: '2026-12-10' }, ctx)).toBe('?mes=2026-11');
  });

  it('a aba Vendas abre no dia de hoje, e a semana passa a ser escrita', () => {
    const vendas = { ...ctx, periodoPadrao: 'hoje' };
    expect(readScreenParams('financeiro', '', vendas).periodoAReceber).toBe('hoje');
    expect(readScreenParams('financeiro', '?periodo=semana', vendas).periodoAReceber).toBe('semana');
    const q = (periodoAReceber) => screenParamsQuery('financeiro', { ...readScreenParams('financeiro', '', vendas), periodoAReceber }, vendas);
    expect([q('hoje'), q('semana'), q('mes')]).toEqual(['', '?periodo=semana', '?periodo=mes']);
  });

  it('a aba Notas fiscais: o mês e o filtro no endereço, e o que não vale cai no padrão', () => {
    expect(ler('?mes=2027-03&notas=agendadas')).toMatchObject({ mesNotas: '2027-03', filtroNotas: 'agendadas' });
    expect(ler('?mes=2024-12').mesNotas).toBe('2024-12');
    for (const q of ['?mes=2024-11', '?mes=2027-12', '?mes=2026-13', '?mes=ontem']) expect(ler(q).mesNotas, q).toBe('2026-12');
    expect(ler('?notas=qualquer').filtroNotas).toBe('todas');
    const q = (v) => screenParamsQuery('financeiro', { ...ler(''), ...v }, ctx);
    expect(q({})).toBe('');
    expect(q({ mesNotas: '2026-11', filtroNotas: 'canceladas' })).toBe('?mes=2026-11&notas=canceladas');
  });

  it('a aba STRONIX Fit: o filtro no endereço, e o que não vale mostra todos', () => {
    expect(ler('?fit=recusado').filtroFit).toBe('recusado');
    expect(ler('?fit=qualquer').filtroFit).toBe('todos');
    const q = (v) => screenParamsQuery('financeiro', { ...ler(''), ...v }, ctx);
    expect(q({ filtroFit: 'teste' })).toBe('?fit=teste');
    expect(q({ filtroFit: 'todos' })).toBe('');
  });

  it('lê consultor, atalho e dia passado; ignora dia futuro e atalho desconhecido', () => {
    expect(ler('?resp=u2&periodo=mes&dia=2026-11-30')).toMatchObject({ resp: ['u2'], periodoAReceber: 'mes', diaCaixa: '2026-11-30' });
    expect(ler('?periodo=ontem&dia=2026-12-05')).toMatchObject({ periodoAReceber: 'semana', diaCaixa: '2026-12-01' });
    expect(ler('?dia=2026-02-30').diaCaixa).toBe('2026-12-01');
  });

  it('o intervalo que vale fica; o torto cai inteiro', () => {
    expect(ler('?de=2026-12-01&ate=2026-12-31')).toMatchObject({ de: '2026-12-01', ate: '2026-12-31' });
    expect(ler('?de=2026-12-01&ate=2027-04-01')).toMatchObject({ de: null, ate: null });
    expect(ler('?de=2026-12-10&ate=2026-12-01')).toMatchObject({ de: null, ate: null });
    expect(ler('?de=2026-12-10')).toMatchObject({ de: null, ate: null });
  });

  it('escreve só o que não é padrão, na ordem da tabela', () => {
    const q = (v) => screenParamsQuery('financeiro', { resp: [], periodoAReceber: 'semana', de: null, ate: null, diaCaixa: '2026-12-01', ...v }, ctx);
    expect(q({})).toBe('');
    expect(q({ resp: ['u1'], periodoAReceber: 'mes' })).toBe('?resp=u1&periodo=mes');
    expect(q({ periodoAReceber: 'hoje', de: '2026-12-01', ate: '2026-12-31' })).toBe('?de=2026-12-01&ate=2026-12-31');
    expect(q({ diaCaixa: '2026-11-30' })).toBe('?dia=2026-11-30');
    expect(q({ diaCaixa: '2026-12-02' })).toBe('');
  });
});

describe('o filtro das Pesquisas', () => {
  const ctx = { pesquisas: [{ id: 'set' }, { id: 'jun' }], professores: [{ id: 'a' }] };

  it('lê a pesquisa, a nota e o professor, e ignora o que não existe', () => {
    expect(readScreenParams('pesquisas', '?pesquisa=jun&nota=baixa&prof=a', ctx)).toEqual({ pesquisa: 'jun', nota: 'baixa', prof: 'a' });
    expect(readScreenParams('pesquisas', '?pesquisa=x&nota=x&prof=x', ctx)).toEqual({ pesquisa: null, nota: null, prof: null });
    expect(screenParamsQuery('pesquisas', { pesquisa: 'jun', nota: 'baixa', prof: null }, ctx)).toBe('?pesquisa=jun&nota=baixa');
  });
});
