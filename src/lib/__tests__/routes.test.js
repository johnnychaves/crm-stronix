import { describe, it, expect } from 'vitest';
import { UNSAFE_createBrowserHistory } from 'react-router';
import {
  HOME_SCREEN, SCREENS, SUPER_TABS, FIRST_LEVEL_SEGMENTS,
  isValidLeadId, parseAppPath, hrefFor, canGoBackInApp, canAccess, routeDecision, screenKey, routeTemplate, documentTitle,
} from '../routes.js';

const T = 'academia-alpha';
// Caracteres montados pelo código para o arquivo não ter byte invisível.
const NUL = String.fromCharCode(0);
const DEL = String.fromCharCode(0x7f);
// Metade de um emoji: o encodeURIComponent não consegue codificar.
const MEIO_EMOJI = String.fromCharCode(0xd800);
// Ids que o Firestore aceita e que o endereço precisa levar sem perder nada.
const IDS_DIFICEIS = ['Ab12', 'João Silva', 'ação', '100%', '%41', 'a%2Fb', 'x?y#z', 'emoji 😀', '...', 'a'.repeat(128)];

// Os mesmos valores de activeTab que o App.jsx usa hoje.
const TELAS = [
  'dashboard', 'dashOperacional', 'dashCrm', 'dashGerencial', 'kanban', 'clientes', 'dailyGoal',
  'leads', 'aulas', 'visitas', 'settings', 'profile', 'billing', 'superadmin', 'ficha', 'rotinas', 'relatorios', 'loja',
  'professores', 'professorPerfil', 'consultorPerfil', 'inicio', 'financeiro', 'gradeHorarios', 'agenda', 'ocupacao',
  'clientesBloqueados', 'mensagens', 'feed', 'pesquisas', 'clube',
];

describe('SCREENS', () => {
  it('tem exatamente as telas de hoje, congeladas', () => {
    expect(Object.keys(SCREENS).sort()).toEqual([...TELAS].sort());
    expect(Object.isFrozen(SCREENS)).toBe(true);
    for (const id of TELAS) {
      expect(Object.isFrozen(SCREENS[id]), id).toBe(true);
      expect(Object.isFrozen(SCREENS[id].segs), id).toBe(true);
    }
    expect(HOME_SCREEN).toBe('dashboard');
  });

  it('trava de gestor só em Configurações, Perfil da academia e Plano e faturas; super-admin só na dele', () => {
    const gestor = TELAS.filter((id) => SCREENS[id].gestor === true);
    const superAdmin = TELAS.filter((id) => SCREENS[id].superAdmin === true);
    expect(gestor.sort()).toEqual(['billing', 'profile']);
    expect(SCREENS.settings.cfg).toBe(true);
    // Rotinas e Carreira viraram permissão do perfil (routes.permissoes.test.js).
    expect(SCREENS.rotinas.perm).toBe('rotinas.montar');
    expect(SCREENS.professores.perm).toBe('carreira.equipe');
    expect(superAdmin).toEqual(['superadmin']);
  });

  it('títulos da aba sem travessão', () => {
    for (const id of TELAS) expect(SCREENS[id].title, id).not.toMatch(/[—–]/);
    expect(SCREENS.dailyGoal.title).toBe('Meta diária');
    expect(SCREENS.ficha.title).toBe('Ficha');
  });

  it('primeiro segmento de cada tela, sem repetição', () => {
    expect([...FIRST_LEVEL_SEGMENTS].sort()).toEqual([
      'agenda', 'carreira', 'clientes', 'clientes-bloqueados', 'clube', 'configuracoes', 'feed', 'ficha', 'financeiro', 'grade-de-horarios', 'inicio', 'leads', 'loja', 'mensagens', 'meta-diaria', 'ocupacao', 'perfil-da-academia', 'pesquisas',
      'pipeline', 'plano-e-faturas', 'relatorios', 'rotinas', 'super-admin', 'visao-geral',
    ]);
    expect(Object.isFrozen(FIRST_LEVEL_SEGMENTS)).toBe(true);
  });

  it('subabas do super-admin em português', () => {
    expect(SUPER_TABS).toEqual({ overview: 'visao-geral', clients: 'clientes', finance: 'financeiro', plans: 'planos' });
  });
});

describe('isValidLeadId', () => {
  it('aceita id automático do Firestore e o que a regra do Firestore aceita', () => {
    for (const id of ['Ab12', 'kX3a9LmQ2rT7vW1yZ0bC', 'João Silva', 'a.b', '...', '___', '100%', 'a'.repeat(128)]) {
      expect(isValidLeadId(id), id).toBe(true);
    }
  });

  it('recusa vazio, barra, . e .., __x__, controle, mais de 128 e o que não é texto', () => {
    for (const id of ['', 'a/b', '/', '.', '..', '__x__', '____', `a${NUL}b`, 'a\nb', DEL, 'a'.repeat(129), null, undefined, 42]) {
      expect(isValidLeadId(id), JSON.stringify(id)).toBe(false);
    }
  });
});

describe('parseAppPath', () => {
  it('raiz: tudo vazio e não é endereço desconhecido', () => {
    for (const p of ['/', '']) {
      expect(parseAppPath(p)).toEqual({
        pathname: p, tenantSlug: null, screen: null, leadId: null, superTab: null, rest: [], unknown: false,
        sub: null, subUnknown: false,
      });
    }
  });

  it('/<academia> é a tela inicial, com qualquer caixa e barra no fim', () => {
    expect(parseAppPath(`/${T}`)).toMatchObject({ tenantSlug: T, screen: 'dashboard', unknown: false });
    expect(parseAppPath('/ACADEMIA-ALPHA/')).toMatchObject({ tenantSlug: T, screen: 'dashboard' });
  });

  it('lê cada endereço da tabela', () => {
    const casos = {
      [`/${T}/visao-geral/operacional`]: 'dashOperacional',
      [`/${T}/visao-geral`]: 'dashOperacional',
      [`/${T}/visao-geral/crm`]: 'dashCrm',
      [`/${T}/visao-geral/gerencial`]: 'dashGerencial',
      [`/${T}/pipeline`]: 'kanban',
      [`/${T}/clientes`]: 'clientes',
      [`/${T}/meta-diaria`]: 'dailyGoal',
      [`/${T}/leads`]: 'leads',
      [`/${T}/leads/aulas`]: 'aulas',
      [`/${T}/leads/visitas`]: 'visitas',
      [`/${T}/configuracoes`]: 'settings',
      [`/${T}/perfil-da-academia`]: 'profile',
      [`/${T}/plano-e-faturas`]: 'billing',
      [`/${T}/super-admin`]: 'superadmin',
      [`/${T}/ficha/Ab12`]: 'ficha',
    };
    for (const [p, screen] of Object.entries(casos)) {
      expect(parseAppPath(p), p).toMatchObject({ tenantSlug: T, screen, unknown: false });
    }
  });

  it('subabas do super-admin', () => {
    expect(parseAppPath(`/${T}/super-admin`).superTab).toBe('overview');
    expect(parseAppPath(`/${T}/super-admin/visao-geral`).superTab).toBe('overview');
    expect(parseAppPath(`/${T}/super-admin/clientes`).superTab).toBe('clients');
    expect(parseAppPath(`/${T}/super-admin/financeiro`).superTab).toBe('finance');
    expect(parseAppPath(`/${T}/super-admin/PLANOS`).superTab).toBe('plans');
  });

  it('segmento de tela ignora caixa; id da ficha não', () => {
    expect(parseAppPath(`/${T}/PIPELINE`).screen).toBe('kanban');
    expect(parseAppPath(`/${T}/Leads/Aulas`).screen).toBe('aulas');
    expect(parseAppPath(`/${T}/Ficha/AbC123xyz`)).toMatchObject({ screen: 'ficha', leadId: 'AbC123xyz' });
  });

  it('ficha: id decodificado; sem id ou com id inválido é não encontrada, não desconhecido', () => {
    expect(parseAppPath(`/${T}/ficha/Jo%C3%A3o%20Silva`).leadId).toBe('João Silva');
    expect(parseAppPath(`/${T}/ficha/100%25`).leadId).toBe('100%');
    for (const p of [`/${T}/ficha`, `/${T}/ficha/a%2Fb`, `/${T}/ficha/%2E%2E`, `/${T}/ficha/__x__`, `/${T}/ficha/%E0%A4%A`]) {
      expect(parseAppPath(p), p).toMatchObject({ tenantSlug: T, screen: 'ficha', leadId: null, unknown: false });
    }
  });

  it('segmento malformado invalida só ele mesmo', () => {
    expect(parseAppPath(`/${T}/%E0%A4%A`)).toMatchObject({ tenantSlug: T, screen: null, unknown: true });
    expect(parseAppPath('/%E0%A4%A/pipeline')).toMatchObject({ tenantSlug: null, screen: null, unknown: true });
    expect(parseAppPath(`/${T}/configuracoes/%E0%A4%A`)).toMatchObject({ screen: 'settings', rest: [null] });
  });

  it('telas-folha guardam o resto para a entrega 2', () => {
    expect(parseAppPath(`/${T}/configuracoes/equipe`)).toMatchObject({ screen: 'settings', rest: ['equipe'] });
    expect(parseAppPath(`/${T}/meta-diaria/equipe`)).toMatchObject({ screen: 'dailyGoal', rest: ['equipe'] });
    expect(parseAppPath(`/${T}/pipeline/a/b`)).toMatchObject({ screen: 'kanban', rest: ['a', 'b'] });
    expect(parseAppPath(`/${T}/ficha/Ab12/contratos`)).toMatchObject({ screen: 'ficha', leadId: 'Ab12', rest: ['contratos'] });
  });

  it('grupo com filho desconhecido ou segmento a mais é endereço desconhecido', () => {
    for (const p of [
      `/${T}/leads/visita`, `/${T}/visao-geral/financeiro`, `/${T}/super-admin/xyz`,
      `/${T}/leads/aulas/x`, `/${T}/visao-geral/crm/x`, `/${T}/super-admin/planos/x`, `/${T}/xyz`,
    ]) {
      expect(parseAppPath(p), p).toMatchObject({ tenantSlug: T, screen: null, unknown: true });
    }
  });

  it('nome de propriedade do JavaScript não vira tela', () => {
    for (const p of [
      `/${T}/constructor`, `/${T}/__proto__`, `/${T}/toString`, `/${T}/leads/constructor`,
      `/${T}/visao-geral/__proto__`, `/${T}/super-admin/hasOwnProperty`,
    ]) {
      expect(parseAppPath(p), p).toMatchObject({ screen: null, unknown: true });
    }
  });

  it('palavra de tela no começo é tela sem academia', () => {
    expect(parseAppPath('/pipeline')).toMatchObject({ tenantSlug: null, screen: 'kanban', unknown: false });
    expect(parseAppPath('/Pipeline')).toMatchObject({ tenantSlug: null, screen: 'kanban' });
    expect(parseAppPath('/visao-geral/crm')).toMatchObject({ tenantSlug: null, screen: 'dashCrm' });
    expect(parseAppPath('/ficha/Ab12')).toMatchObject({ tenantSlug: null, screen: 'ficha', leadId: 'Ab12' });
    expect(parseAppPath('/super-admin/planos')).toMatchObject({ tenantSlug: null, screen: 'superadmin', superTab: 'plans' });
    for (const seg of FIRST_LEVEL_SEGMENTS) expect(parseAppPath(`/${seg}`).tenantSlug, seg).toBeNull();
  });

  it('palavra reservada que não é tela e 1º segmento fora do formato: sem academia e desconhecido', () => {
    for (const p of ['/api', '/assets/index.js', '/i/academia-alpha', '/console', '/Foo_Bar/pipeline', '/-abc']) {
      expect(parseAppPath(p), p).toMatchObject({ tenantSlug: null, screen: null, unknown: true });
    }
  });

  it('guarda o caminho original', () => {
    expect(parseAppPath('/ACADEMIA-ALPHA/Pipeline').pathname).toBe('/ACADEMIA-ALPHA/Pipeline');
  });
});

describe('hrefFor', () => {
  it('monta os endereços da tabela', () => {
    expect(hrefFor(T, 'dashboard')).toBe(`/${T}`);
    expect(hrefFor(T, 'dashOperacional')).toBe(`/${T}/visao-geral/operacional`);
    expect(hrefFor(T, 'dashCrm')).toBe(`/${T}/visao-geral/crm`);
    expect(hrefFor(T, 'kanban')).toBe(`/${T}/pipeline`);
    expect(hrefFor(T, 'aulas')).toBe(`/${T}/leads/aulas`);
    expect(hrefFor(T, 'billing')).toBe(`/${T}/plano-e-faturas`);
    expect(hrefFor(T, 'ficha', { leadId: 'Ab12' })).toBe(`/${T}/ficha/Ab12`);
    expect(hrefFor(T, 'superadmin')).toBe(`/${T}/super-admin/visao-geral`);
    expect(hrefFor(T, 'superadmin', { superTab: 'plans' })).toBe(`/${T}/super-admin/planos`);
    expect(hrefFor(T, 'superadmin', { superTab: 'xyz' })).toBe(`/${T}/super-admin/visao-geral`);
  });

  it('codifica o id da ficha', () => {
    expect(hrefFor(T, 'ficha', { leadId: 'João Silva' })).toBe(`/${T}/ficha/Jo%C3%A3o%20Silva`);
    expect(hrefFor(T, 'ficha', { leadId: '100%' })).toBe(`/${T}/ficha/100%25`);
    expect(hrefFor(T, 'ficha', { leadId: 'x?y#z' })).toBe(`/${T}/ficha/x%3Fy%23z`);
  });

  it('aceita academia fora do formato, com encode, para o link nunca sair quebrado', () => {
    expect(hrefFor('Academia_Legada', 'kanban')).toBe('/Academia_Legada/pipeline');
    expect(hrefFor('a b', 'clientes')).toBe('/a%20b/clientes');
  });

  it('tela desconhecida vira a inicial', () => {
    expect(hrefFor(T, 'nao-existe')).toBe(`/${T}`);
    expect(hrefFor(T, 'constructor')).toBe(`/${T}`);
    expect(hrefFor(T, undefined)).toBe(`/${T}`);
  });

  it('null quando não dá para montar', () => {
    expect(hrefFor('', 'kanban')).toBeNull();
    expect(hrefFor(null, 'kanban')).toBeNull();
    expect(hrefFor(undefined, 'kanban')).toBeNull();
    expect(hrefFor(T, 'ficha')).toBeNull();
    expect(hrefFor(T, 'ficha', { leadId: 'a/b' })).toBeNull();
    expect(hrefFor(T, 'ficha', { leadId: MEIO_EMOJI })).toBeNull();
  });

  it('terceiro argumento nulo não quebra', () => {
    expect(hrefFor(T, 'kanban', null)).toBe(`/${T}/pipeline`);
  });
});

describe('ida e volta hrefFor e parseAppPath', () => {
  it('toda tela volta como ela mesma', () => {
    for (const screen of TELAS) {
      const extra = screen === 'ficha' ? { leadId: 'Ab12' } : (screen === 'professorPerfil' || screen === 'consultorPerfil' ? { profId: 'Ab12' } : {});
      const href = hrefFor(T, screen, extra);
      const volta = parseAppPath(href);
      expect(volta.tenantSlug, href).toBe(T);
      expect(volta.unknown, href).toBe(false);
      expect(volta.screen, href).toBe(screen);
    }
  });

  it('toda subaba do super-admin volta igual', () => {
    for (const superTab of Object.keys(SUPER_TABS)) {
      const volta = parseAppPath(hrefFor(T, 'superadmin', { superTab }));
      expect(volta).toMatchObject({ screen: 'superadmin', superTab });
    }
  });

  it('id com espaço, acento, %, ?, # e emoji volta igual', () => {
    for (const leadId of IDS_DIFICEIS) {
      const href = hrefFor(T, 'ficha', { leadId });
      expect(parseAppPath(href), leadId).toMatchObject({ tenantSlug: T, screen: 'ficha', leadId });
    }
  });

  it('o id do modelo de rotina volta igual pela mesma lista de ids difíceis', () => {
    for (const modelId of IDS_DIFICEIS) {
      const href = hrefFor(T, 'rotinas', { modelId });
      expect(parseAppPath(href), modelId).toMatchObject({ tenantSlug: T, screen: 'rotinas', sub: 'modelos', modelId, unknown: false, subUnknown: false });
    }
  });

  it('as cinco academias de produção voltam iguais', () => {
    for (const t of ['academia-power-club', 'academia-shape-one', 'academia-teste', 'petros-barbell-club', 'academia-alpha']) {
      expect(parseAppPath(hrefFor(t, 'kanban'))).toMatchObject({ tenantSlug: t, screen: 'kanban' });
    }
  });
});

describe('canGoBackInApp', () => {
  it('só com idx inteiro maior que zero', () => {
    expect(canGoBackInApp({ idx: 1 })).toBe(true);
    expect(canGoBackInApp({ usr: null, key: 'x9k2', idx: 4 })).toBe(true);
    // Aba nova depois do replace da correção de endereço: key nova, idx 0.
    expect(canGoBackInApp({ key: 'x9k2', idx: 0 })).toBe(false);
    for (const s of [null, undefined, {}, { idx: '2' }, { idx: 1.5 }, { idx: -1 }]) {
      expect(canGoBackInApp(s), JSON.stringify(s)).toBe(false);
    }
  });
});

// Contrato do idx: o Voltar da ficha depende do idx que o React Router grava em
// window.history.state. Ele é detalhe interno da biblioteca, então este teste
// roda o createBrowserHistory de verdade (o mesmo que o <BrowserRouter> usa,
// com v5Compat) contra uma janela falsa. Se quebrar depois de atualizar o
// react-router, confira o getUrlBasedHistory da versão nova antes de mexer no
// teste: com o idx errado, o Voltar cai sempre na lista de reserva.
function janelaFalsa(caminho) {
  const origem = 'https://stronilead.com.br';
  const entradas = [{ state: null }];
  let atual = 0;
  const location = { origin: origem, href: origem + caminho, pathname: caminho, search: '', hash: '' };
  const irPara = (url) => {
    if (!url) return;
    const u = new URL(url, origem);
    Object.assign(location, { href: u.href, pathname: u.pathname, search: u.search, hash: u.hash });
  };
  const history = {
    get state() { return entradas[atual].state; },
    get length() { return entradas.length; },
    // Igual ao navegador: o state é copiado, e o push descarta o "avançar".
    pushState(state, _titulo, url) {
      entradas.splice(atual + 1);
      entradas.push({ state: structuredClone(state) });
      atual += 1;
      irPara(url);
    },
    replaceState(state, _titulo, url) {
      entradas[atual] = { state: structuredClone(state) };
      irPara(url);
    },
    go() {},
  };
  return { location, history, addEventListener() {}, removeEventListener() {} };
}

describe('contrato do idx com o react-router instalado', () => {
  const historico = (janela) => UNSAFE_createBrowserHistory({ window: janela, v5Compat: true });

  it('a carga grava idx 0 sem trocar o endereço', () => {
    const w = janelaFalsa(`/${T}/pipeline`);
    historico(w);
    expect(w.history.state.idx).toBe(0);
    expect(w.location.pathname).toBe(`/${T}/pipeline`);
    expect(canGoBackInApp(w.history.state)).toBe(false);
  });

  it('o push soma 1 e leva o state da tela de origem', () => {
    const w = janelaFalsa(`/${T}/pipeline`);
    const h = historico(w);
    h.push(`/${T}/ficha/Ab12`, { from: 'kanban' });
    expect(w.history.state.idx).toBe(1);
    expect(w.history.state.usr).toEqual({ from: 'kanban' });
    expect(w.location.pathname).toBe(`/${T}/ficha/Ab12`);
    expect(canGoBackInApp(w.history.state)).toBe(true);
  });

  it('o replace mantém o idx, mesmo trocando a key', () => {
    const w = janelaFalsa('/');
    const h = historico(w);
    expect(h.location.key).toBe('default');
    h.replace(`/${T}`); // a correção de / para /<academia> numa aba nova
    expect(h.location.key).not.toBe('default');
    expect(w.history.state.idx).toBe(0);
    expect(canGoBackInApp(w.history.state)).toBe(false);
    h.push(`/${T}/clientes`);
    h.replace(`/${T}/clientes`);
    expect(w.history.state.idx).toBe(1);
  });

  it('o F5 mantém o idx da entrada', () => {
    const w = janelaFalsa(`/${T}/pipeline`);
    historico(w).push(`/${T}/ficha/Ab12`, { from: 'kanban' });
    historico(w); // a página carrega de novo na mesma entrada
    expect(w.history.state.idx).toBe(1);
    expect(w.history.state.usr).toEqual({ from: 'kanban' });
  });

  // Por que o Voltar da ficha não leva a tela de origem nem o filtro dela para
  // uma guia nova: no app, o push é quem grava state, e ele já sai com o idx
  // acima de zero, onde o Voltar do navegador resolve sozinho. Um ramo de
  // backTarget lendo `from` e `search` seria código morto. Este teste mede a
  // biblioteca, não o app: mostra que a convenção é nossa, porque a 7.18.4
  // aceita state numa entrada de idx 0. Ver o comentário do backTarget em
  // routes.js.
  it('o react-router grava state no push e aceita state num replace de idx 0', () => {
    const w = janelaFalsa(`/${T}/pipeline`);
    const h = historico(w);
    // Primeira entrada da aba: idx 0 e nenhum state.
    expect(w.history.state.idx).toBe(0);
    expect(w.history.state.usr ?? null).toBeNull();
    // Trocar filtro é replace com o state de agora: continua sem state e em 0.
    h.replace(`/${T}/pipeline?funil=f2`, w.history.state.usr);
    expect(w.history.state.idx).toBe(0);
    expect(w.history.state.usr ?? null).toBeNull();
    expect(canGoBackInApp(w.history.state)).toBe(false);
    // Só o push para a ficha grava state, e ele já vem com o idx em 1.
    h.push(`/${T}/ficha/Ab12`, { from: 'kanban', search: '?funil=f2' });
    expect(w.history.state.usr).toEqual({ from: 'kanban', search: '?funil=f2' });
    expect(w.history.state.idx).toBe(1);
    expect(canGoBackInApp(w.history.state)).toBe(true);
    // A biblioteca PERMITE o contrário: um replace com state literal na
    // primeira entrada grava o usr e mantém o idx em 0. Quem não faz isso é o
    // app, e é só por isso que o par "tem state, logo dá para voltar" vale.
    // Um navigate(x, { replace: <qualquer coisa>, state: { ... } }) numa
    // primeira entrada derrubaria a premissa. Quem cobra essa forma dentro de
    // src/ é a varredura dos filtros no endereço, não este teste.
    const nova = janelaFalsa(`/${T}/pipeline`);
    historico(nova).replace(`/${T}/leads`, { from: 'kanban' });
    expect(nova.history.state).toMatchObject({ usr: { from: 'kanban' }, idx: 0 });
    expect(canGoBackInApp(nova.history.state)).toBe(false);
  });
});

describe('sub-tela no caminho', () => {
  it('Configurações lê as dez seções e devolve o id interno', () => {
    const pares = [
      ['visao-geral', 'overview'], ['equipe', 'team'], ['transferencia', 'transfer'],
      ['indicacoes', 'referral-owners'], ['importacao', 'import'], ['ritmo', 'pace'],
      ['agenda', 'sched'], ['funis', 'funnels'], ['catalogos', 'catalogs'], ['stronizap', 'zap'],
    ];
    for (const [seg, id] of pares) {
      const r = parseAppPath(`/${T}/configuracoes/${seg}`);
      expect([r.screen, r.sub, r.subUnknown], seg).toEqual(['settings', id, false]);
    }
  });

  it('a ficha lê as abas', () => {
    const pares = [['linha-do-tempo', 'timeline'], ['cadastro', 'cadastro'], ['contratos', 'contratos'], ['indicacoes', 'referrals']];
    for (const [seg, id] of pares) {
      const r = parseAppPath(`/${T}/ficha/AbC/${seg}`);
      expect([r.screen, r.leadId, r.sub], seg).toEqual(['ficha', 'AbC', id]);
    }
  });

  it('o endereço antigo da aba CRM abre a ficha sem aba (sub-tela desconhecida)', () => {
    const r = parseAppPath(`/${T}/ficha/AbC/crm`);
    expect([r.screen, r.leadId, r.sub, r.subUnknown]).toEqual(['ficha', 'AbC', null, true]);
  });

  it('Relatórios lê os submenus, abre sem submenu e marca o desconhecido', () => {
    for (const [seg, id] of [
      ['entrada', 'entrada'], ['conversao', 'conversao'], ['visitas-e-aulas', 'visitas-e-aulas'], ['perdas', 'perdas'], ['parados', 'parados'],
      // Os grupos, que são telas na STRONIX Gestão.
      ['leads', 'leads'], ['clientes', 'clientes'], ['financeiro', 'financeiro'],
    ]) {
      const r = parseAppPath(`/${T}/relatorios/${seg}`);
      expect([r.screen, r.sub, r.subUnknown], seg).toEqual(['relatorios', id, false]);
    }
    expect(parseAppPath(`/${T}/relatorios`)).toMatchObject({ screen: 'relatorios', sub: null, subUnknown: false });
    expect(parseAppPath(`/${T}/relatorios/nada`)).toMatchObject({ screen: 'relatorios', subUnknown: true });
    expect(hrefFor(T, 'relatorios', { sub: 'visitas-e-aulas' })).toBe(`/${T}/relatorios/visitas-e-aulas`);
    expect(hrefFor(T, 'relatorios', { sub: 'conversao' })).toBe(`/${T}/relatorios/conversao`);
    expect(SCREENS.relatorios).toMatchObject({ title: 'Relatórios', subPadrao: 'leads' });
    expect(SCREENS.relatorios.gestor).toBeUndefined();
  });

  it('sem sub-tela no endereço, sub é null e subUnknown é false', () => {
    for (const p of [`/${T}/configuracoes`, `/${T}/ficha/AbC`]) {
      const r = parseAppPath(p);
      expect([r.sub, r.subUnknown], p).toEqual([null, false]);
    }
  });

  it('segmento de sub-tela ignora caixa, como o de tela', () => {
    expect(parseAppPath(`/${T}/configuracoes/EQUIPE`).sub).toBe('team');
    expect(parseAppPath(`/${T}/ficha/AbC/Contratos`).sub).toBe('contratos');
  });

  it('sub-tela desconhecida e segmento a mais marcam subUnknown, sem virar endereço desconhecido', () => {
    for (const p of [`/${T}/configuracoes/xyz`, `/${T}/configuracoes/equipe/u-1/acesso/demais`, `/${T}/ficha/AbC/xyz`, `/${T}/ficha/AbC/crm/demais`]) {
      const r = parseAppPath(p);
      expect([r.sub, r.subUnknown, r.unknown], p).toEqual([null, true, false]);
    }
  });

  it('tela sem tabela de sub-tela continua ignorando o resto calado', () => {
    const r = parseAppPath(`/${T}/pipeline/a/b`);
    expect([r.screen, r.rest, r.sub, r.subUnknown, r.unknown]).toEqual(['kanban', ['a', 'b'], null, false, false]);
  });

  it('o rest cru continua como era, para o id da ficha nunca ser reescrito', () => {
    expect(parseAppPath(`/${T}/configuracoes/equipe`).rest).toEqual(['equipe']);
    expect(parseAppPath(`/${T}/ficha/AbC/contratos`).rest).toEqual(['contratos']);
  });

  it('hrefFor monta a sub-tela e cai na tela-mãe quando o valor não existe', () => {
    expect(hrefFor(T, 'settings', { sub: 'catalogs' })).toBe(`/${T}/configuracoes/catalogos`);
    expect(hrefFor(T, 'settings', { sub: 'team' })).toBe(`/${T}/configuracoes/equipe`);
    expect(hrefFor(T, 'settings')).toBe(`/${T}/configuracoes`);
    expect(hrefFor(T, 'settings', { sub: 'xyz' })).toBe(`/${T}/configuracoes`);
    expect(hrefFor(T, 'ficha', { leadId: 'AbC', sub: 'contratos' })).toBe(`/${T}/ficha/AbC/contratos`);
    expect(hrefFor(T, 'ficha', { leadId: 'AbC', sub: 'xyz' })).toBe(`/${T}/ficha/AbC`);
    expect(hrefFor(T, 'kanban', { sub: 'equipe' })).toBe(`/${T}/pipeline`);
  });

  it('ida e volta: todo segmento montado relê como o mesmo id', () => {
    for (const id of Object.keys(SCREENS.settings.subs)) {
      expect(parseAppPath(hrefFor(T, 'settings', { sub: id })).sub, id).toBe(id);
    }
    for (const id of Object.keys(SCREENS.ficha.subs)) {
      expect(parseAppPath(hrefFor(T, 'ficha', { leadId: 'AbC', sub: id })).sub, id).toBe(id);
    }
  });

  it('a tabela de sub-telas é congelada e o padrão de cada uma existe nela', () => {
    for (const id of ['settings', 'ficha', 'rotinas', 'relatorios', 'financeiro']) {
      expect(Object.isFrozen(SCREENS[id].subs), id).toBe(true);
      expect(Object.keys(SCREENS[id].subs), id).toContain(SCREENS[id].subPadrao);
    }
  });

  it('nenhuma outra tela tem sub-tela nesta entrega', () => {
    const comSub = Object.keys(SCREENS).filter((id) => SCREENS[id].subs);
    expect(comSub.sort()).toEqual(['clube', 'consultorPerfil', 'feed', 'ficha', 'financeiro', 'loja', 'mensagens', 'pesquisas', 'professorPerfil', 'professores', 'relatorios', 'rotinas', 'settings']);
  });
});

describe('Rotinas no endereço', () => {
  it('lê a lista, a aba Modelos e o modelo aberto', () => {
    expect(parseAppPath(`/${T}/rotinas`)).toMatchObject({ tenantSlug: T, screen: 'rotinas', unknown: false });
    expect(parseAppPath(`/${T}/rotinas/modelos`)).toMatchObject({ screen: 'rotinas', sub: 'modelos' });
    expect(parseAppPath(`/${T}/rotinas/modelos/AbC123xyz`)).toMatchObject({ screen: 'rotinas', sub: 'modelos', modelId: 'AbC123xyz' });
  });

  it('lê e monta a aba Hoje', () => {
    expect(parseAppPath(`/${T}/rotinas/hoje`)).toMatchObject({ screen: 'rotinas', sub: 'hoje', subUnknown: false, unknown: false });
    expect(parseAppPath(`/${T}/rotinas/HOJE`)).toMatchObject({ screen: 'rotinas', sub: 'hoje' });
    expect('modelId' in parseAppPath(`/${T}/rotinas/hoje`)).toBe(false);
    expect(parseAppPath(`/${T}/rotinas/hoje/x`)).toMatchObject({ screen: 'rotinas', subUnknown: true });
    expect(hrefFor(T, 'rotinas', { sub: 'hoje' })).toBe(`/${T}/rotinas/hoje`);
    // A aba Modelos manda sub null: o endereço dela é o curto, o mesmo do menu.
    expect(hrefFor(T, 'rotinas', { sub: null })).toBe(`/${T}/rotinas`);
    expect(parseAppPath(hrefFor(T, 'rotinas', { sub: 'hoje' }))).toMatchObject({ screen: 'rotinas', sub: 'hoje' });
    // O modelo aberto ganha da aba: o endereço do modelo é um só.
    expect(hrefFor(T, 'rotinas', { sub: 'hoje', modelId: 'AbC' })).toBe(`/${T}/rotinas/modelos/AbC`);
  });

  it('sub-tela desconhecida e id inválido caem na lista', () => {
    expect(parseAppPath(`/${T}/rotinas/qualquer`)).toMatchObject({ screen: 'rotinas', subUnknown: true });
    // 'a.b' é id válido do Firestore (ver isValidLeadId), então os inválidos
    // aqui são os que a regra recusa: '..', __x__ e barra codificada.
    for (const ruim of ['..', '__x__', 'a%2Fb']) {
      const r = parseAppPath(`/${T}/rotinas/modelos/${ruim}`);
      expect(r.modelId, ruim).toBeUndefined();
      expect(r, ruim).toMatchObject({ screen: 'rotinas', subUnknown: true });
    }
  });

  it('modelId só aparece quando existe e a lista tem a mesma forma de sempre', () => {
    expect('modelId' in parseAppPath(`/${T}/rotinas`)).toBe(false);
    expect('modelId' in parseAppPath(`/${T}/rotinas/modelos`)).toBe(false);
    expect('modelId' in parseAppPath(`/${T}/pipeline`)).toBe(false);
  });

  it('o resto do endereço não vira modelo nem aba', () => {
    expect(parseAppPath(`/${T}/rotinas/modelos/AbC/x`)).toMatchObject({ screen: 'rotinas', subUnknown: true });
    expect(parseAppPath(`/${T}/rotinas/modelos/AbC/x`).modelId).toBeUndefined();
    expect(parseAppPath(`/${T}/ROTINAS/MODELOS/AbC123xyz`)).toMatchObject({ screen: 'rotinas', sub: 'modelos', modelId: 'AbC123xyz' });
  });

  it('a barra no fim do endereço do modelo abre o modelo', () => {
    expect(parseAppPath(`/${T}/rotinas/modelos/AbC123xyz/`)).toMatchObject({ screen: 'rotinas', sub: 'modelos', modelId: 'AbC123xyz', unknown: false, subUnknown: false });
    expect(parseAppPath(`/${T}/rotinas/modelos/`)).toMatchObject({ screen: 'rotinas', sub: 'modelos', subUnknown: false });
    expect(parseAppPath(`/${T}/rotinas/modelos/`).modelId).toBeUndefined();
  });

  it('monta o endereço da lista e do modelo', () => {
    expect(hrefFor(T, 'rotinas')).toBe(`/${T}/rotinas`);
    expect(hrefFor(T, 'rotinas', { sub: 'modelos' })).toBe(`/${T}/rotinas/modelos`);
    expect(hrefFor(T, 'rotinas', { modelId: 'AbC123xyz' })).toBe(`/${T}/rotinas/modelos/AbC123xyz`);
    expect(hrefFor(T, 'rotinas', { modelId: '..' })).toBe(`/${T}/rotinas`);
    expect(hrefFor(T, 'rotinas', { modelId: 'a/b' })).toBe(`/${T}/rotinas`);
    expect(hrefFor(T, 'rotinas', { modelId: 'a b' })).toBe(`/${T}/rotinas/modelos/a%20b`);
    // Metade de um emoji passa no isValidLeadId e o encode recusa: cai na lista, nunca em /modelos/null.
    expect(isValidLeadId(MEIO_EMOJI)).toBe(true);
    expect(hrefFor(T, 'rotinas', { modelId: MEIO_EMOJI })).toBe(`/${T}/rotinas`);
    expect(hrefFor(T, 'rotinas', { modelId: MEIO_EMOJI, sub: 'modelos' })).toBe(`/${T}/rotinas/modelos`);
    // modelId só vale em Rotinas.
    expect(hrefFor(T, 'settings', { modelId: 'AbC123xyz' })).toBe(`/${T}/configuracoes`);
  });

  it('o que o hrefFor monta o parseAppPath lê de volta', () => {
    expect(parseAppPath(hrefFor(T, 'rotinas', { modelId: 'João Silva' }))).toMatchObject({ screen: 'rotinas', modelId: 'João Silva' });
    expect(parseAppPath(hrefFor(T, 'rotinas'))).toMatchObject({ screen: 'rotinas', sub: null });
  });

  it('só o gestor abre', () => {
    expect(canAccess('rotinas', { id: 'g', role: 'admin' })).toBe(true);
    expect(canAccess('rotinas', { id: 'c', role: 'consultant' })).toBe(false);
    expect(canAccess('rotinas', { id: 'p', role: 'professor', professorId: 'x' })).toBe(false);
  });
});

describe('ficha da equipe nas Configurações', () => {
  it('lê o id e a aba', () => {
    expect(parseAppPath('/academia-alpha/configuracoes/equipe/u-123')).toMatchObject({ screen: 'settings', sub: 'team', pessoaId: 'u-123', pessoaAba: 'dados', subUnknown: false });
    expect(parseAppPath('/academia-alpha/configuracoes/equipe/u-123/acesso')).toMatchObject({ pessoaId: 'u-123', pessoaAba: 'acesso' });
    expect(parseAppPath('/academia-alpha/configuracoes/equipe/u-123/movimentacoes').pessoaAba).toBe('movimentacoes');
  });
  it('aba desconhecida ou segmento a mais abre a lista', () => {
    const r = parseAppPath('/academia-alpha/configuracoes/equipe/u-123/xyz');
    expect(r).toMatchObject({ screen: 'settings', subUnknown: true });
    expect(r.pessoaId).toBeUndefined();
  });
  it('a lista continua a seção de sempre', () => {
    const r = parseAppPath('/academia-alpha/configuracoes/equipe');
    expect(r).toMatchObject({ screen: 'settings', sub: 'team' });
    expect(r.pessoaId).toBeUndefined();
  });
  it('monta o endereço da ficha e da aba', () => {
    expect(hrefFor('academia-alpha', 'settings', { sub: 'team', pessoaId: 'u-123' })).toBe('/academia-alpha/configuracoes/equipe/u-123');
    expect(hrefFor('academia-alpha', 'settings', { sub: 'team', pessoaId: 'u-123', pessoaAba: 'acesso' })).toBe('/academia-alpha/configuracoes/equipe/u-123/acesso');
    expect(hrefFor('academia-alpha', 'settings', { sub: 'team', pessoaId: 'u-123', pessoaAba: 'dados' })).toBe('/academia-alpha/configuracoes/equipe/u-123');
    expect(hrefFor('academia-alpha', 'settings', { sub: 'team', pessoaId: '' })).toBe('/academia-alpha/configuracoes/equipe');
  });
  it('abrir a ficha não troca a chave da tela, para as Configurações não remontarem', () => {
    expect(screenKey(parseAppPath('/academia-alpha/configuracoes/equipe/u-123'))).toBe('settings');
  });
  it('o nome da transação não leva o id', () => {
    expect(routeTemplate('/academia-alpha/configuracoes/equipe/u-123')).toBe('/:tenant/configuracoes');
  });
});

describe('Financeiro no endereço', () => {
  const COM_MODULO = ['faltosos'];
  const gestor = { id: 'g', role: 'admin', tenantId: T, tenantModules: COM_MODULO };
  const consultor = { id: 'c', role: 'consultant', tenantId: T, tenantModules: COM_MODULO };
  const professor = { id: 'p', role: 'professor', professorId: 'p1', tenantId: T, tenantModules: COM_MODULO };

  it('lê a tela e as três abas, e a aba desconhecida abre a tela-mãe', () => {
    expect(parseAppPath(`/${T}/financeiro`)).toMatchObject({ screen: 'financeiro', sub: null, subUnknown: false });
    expect(parseAppPath(`/${T}/financeiro/a-receber`)).toMatchObject({ screen: 'financeiro', sub: 'a-receber' });
    expect(parseAppPath(`/${T}/financeiro/vendas`)).toMatchObject({ screen: 'financeiro', sub: 'vendas' });
    expect(parseAppPath(`/${T}/financeiro/caixa`)).toMatchObject({ screen: 'financeiro', sub: 'caixa' });
    expect(parseAppPath(`/${T}/financeiro/cobrar`)).toMatchObject({ screen: 'financeiro', sub: 'cobrar' });
    expect(parseAppPath(`/${T}/financeiro/xyz`)).toMatchObject({ screen: 'financeiro', subUnknown: true });
  });

  it('monta os endereços, e a aba Cobrar é o endereço curto', () => {
    expect(hrefFor(T, 'financeiro')).toBe(`/${T}/financeiro`);
    expect(hrefFor(T, 'financeiro', { sub: null })).toBe(`/${T}/financeiro`);
    expect(hrefFor(T, 'financeiro', { sub: 'caixa' })).toBe(`/${T}/financeiro/caixa`);
    expect(SCREENS.financeiro).toMatchObject({ title: 'Financeiro', subPadrao: 'cobrar', modulo: 'faltosos' });
    expect(SCREENS.financeiro.gestor).toBeUndefined();
  });

  it('gestor e consultor abrem com o módulo; sem ele, ninguém; o professor nunca', () => {
    expect(canAccess('financeiro', gestor)).toBe(true);
    expect(canAccess('financeiro', consultor)).toBe(true);
    expect(canAccess('financeiro', { ...gestor, tenantModules: [] })).toBe(false);
    expect(canAccess('financeiro', professor)).toBe(false);
  });

  it('o título da aba é Financeiro · academia · STRONILEAD', () => {
    expect(documentTitle({ screen: 'financeiro', tenantName: 'STRONIX' })).toBe('Financeiro · STRONIX · STRONILEAD');
  });
});

describe('Clientes bloqueados (contrato não assinado)', () => {
  const comModulo = (extra) => ({ id: 'u1', role: 'gestor', tenantModules: ['faltosos'], ...extra });
  it('só com o Stronix 2.0', () => {
    expect(canAccess('clientesBloqueados', comModulo())).toBe(true);
    expect(canAccess('clientesBloqueados', { id: 'u1', role: 'gestor', tenantModules: [] })).toBe(false);
  });
  it('quem só dá aula não abre', () => {
    expect(canAccess('clientesBloqueados', comModulo({ role: 'professor', professorId: 'p1' }))).toBe(false);
  });
  it('saiu do menu (Johnny, 25/12/2026): o endereço de antes leva ao relatório, com a trava dos Relatórios', () => {
    const ir = (over) => routeDecision(parseAppPath(`/${T}/clientes-bloqueados`), comModulo({ tenantId: T, ...over }));
    expect(ir()).toMatchObject({ kind: 'redirect', to: `/${T}/relatorios/bloqueados`, notice: null, target: { screen: 'relatorios', sub: 'bloqueados' } });
    expect(ir({ role: 'consultant', acesso: { atende: true, permissoes: ['tela.clientes'] } })).toMatchObject({ kind: 'redirect', to: `/${T}/inicio`, notice: 'nao-liberada' });
  });
});
