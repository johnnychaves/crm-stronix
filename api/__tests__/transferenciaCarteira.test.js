import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import adminUsers from '../admin-users.js';
import { DESFAZER_MS } from '../../src/lib/carteira/transferencia.js';

// Transferência de carteira (api/_transferencia.js, pelo admin-users): só o
// gestor, professor pelo histórico, consultor com o Registro geral e as
// parcelas, quem mudou de dono no meio fica, e o Desfazer de 24 horas
// devolve só quem continua com quem recebeu.
const T = 'acad';
const banco = vi.hoisted(() => ({ docs: new Map(), sessao: null, ultimoId: 0, relogio: 0, falhaNoLote: null }));

vi.mock('../_firebaseAdmin.js', () => {
  const ts = (ms) => ({ toMillis: () => ms, __ts: ms });
  const valor = (v) => (v && v.__ts != null ? v.__ts : v);
  const casa = (d, { campo, op, valor: alvo }) => {
    const v = valor(d[campo]);
    if (op === 'in') return alvo.includes(v);
    if (op === '>=') return v >= valor(alvo);
    return v === alvo;
  };
  const ref = (caminho, filtros = []) => {
    const chave = caminho.join('/');
    const filhos = () => [...banco.docs.entries()]
      .filter(([k]) => k.startsWith(`${chave}/`) && !k.slice(chave.length + 1).includes('/'))
      .filter(([, d]) => filtros.every((f) => casa(d, f)))
      .map(([k, d]) => {
        const id = k.slice(chave.length + 1);
        return { id, exists: true, data: () => ({ ...d }), ref: ref([...caminho, id]) };
      });
    return {
      id: caminho.at(-1),
      collection: (nome) => ref([...caminho, nome]),
      doc: (id) => ref([...caminho, id ?? `auto-${++banco.ultimoId}`]),
      where: (campo, op, v) => ref(caminho, [...filtros, { campo, op, valor: v }]),
      limit: () => ref(caminho, filtros),
      get: async () => {
        if (caminho.length % 2 === 0) {
          const d = banco.docs.get(chave);
          return { id: caminho.at(-1), exists: d != null, data: () => (d ? { ...d } : undefined), ref: ref(caminho) };
        }
        const docs = filhos();
        return { empty: !docs.length, size: docs.length, docs, forEach: (fn) => docs.forEach(fn) };
      },
      set: async (dados) => { banco.docs.set(chave, { ...dados }); },
      update: async (dados) => { banco.docs.set(chave, { ...banco.docs.get(chave), ...dados }); },
      add: async (dados) => { const id = `auto-${++banco.ultimoId}`; banco.docs.set(`${chave}/${id}`, { ...dados }); return ref([...caminho, id]); },
    };
  };
  const batch = () => {
    const g = [];
    return {
      set: (alvo, dados) => { g.push(() => alvo.set(dados)); },
      update: (alvo, dados) => { g.push(() => alvo.update(dados)); },
      commit: async () => {
        if (banco.falhaNoLote != null && --banco.falhaNoLote < 0) { banco.falhaNoLote = null; throw new Error('indisponível'); }
        for (const fn of g) await fn();
      },
    };
  };
  return {
    adminDb: { ...ref([]), batch, getAll: async (...alvos) => Promise.all(alvos.map((a) => a.get())) },
    adminAuth: {},
    admin: {
      firestore: {
        FieldValue: { serverTimestamp: () => ts(banco.relogio), delete: () => undefined, arrayUnion: (...v) => v, increment: (n) => n },
        Timestamp: { fromMillis: (ms) => ts(ms) },
      },
    },
    verifyRequest: async () => banco.sessao,
  };
});
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: true }), clientIp: () => '203.0.113.9' }));
vi.mock('@sentry/node', () => ({ init: () => {}, captureException: () => {}, flush: async () => true, httpIntegration: () => ({ name: 'Http' }) }));

const D = `artifacts/${T}/public/data`;
const lead = (id) => banco.docs.get(`${D}/stronix_leads/${id}`);
const docsDe = (col) => [...banco.docs.entries()].filter(([k]) => k.startsWith(`${D}/${col}/`)).map(([, d]) => d);

function semear({ modules = ['faltosos'] } = {}) {
  banco.docs = new Map([
    [`tenants/${T}`, { plan: 'starter', status: 'active', modules, primaryAdminUid: 'gestor-1' }],
    [`${D}/stronix_users/gestor-1`, { name: 'Gestor', authUid: 'gestor-1', role: 'admin' }],
    [`${D}/stronix_users/uid-ana`, { name: 'Ana', authUid: 'uid-ana', role: 'consultant' }],
    [`${D}/stronix_users/uid-bia`, { name: 'Bia', authUid: 'uid-bia', role: 'consultant' }],
    [`${D}/stronix_users/uid-prof`, { name: 'Prof', authUid: 'uid-prof', role: 'professor', professorId: 'prof-lu' }],
    [`${D}/stronix_professores/prof-rafa`, { nome: 'Rafael', ativo: true, modalidadeIds: ['m-func'] }],
    [`${D}/stronix_professores/prof-lu`, { nome: 'Luana', ativo: true, modalidadeIds: ['m-func'] }],
    [`${D}/stronix_professores/prof-velho`, { nome: 'Velho', ativo: false, modalidadeIds: ['m-func'] }],
    [`${D}/stronix_leads/a1`, { name: 'Aluno 1', professorId: 'prof-rafa', professorName: 'Rafael', consultantId: 'uid-ana', consultantName: 'Ana', consultantAuthUid: 'uid-ana' }],
    [`${D}/stronix_leads/a2`, { name: 'Aluno 2', professorId: 'prof-rafa', professorName: 'Rafael', consultantId: 'uid-ana', consultantName: 'Ana', consultantAuthUid: 'uid-ana' }],
    [`${D}/stronix_leads/a3`, { name: 'Aluno 3', professorId: 'prof-lu', professorName: 'Luana', consultantId: 'uid-bia', consultantName: 'Bia', consultantAuthUid: 'uid-bia' }],
    [`${D}/stronix_titulos/t1`, { leadId: 'a1', status: 'aberto', donoAuthUid: 'uid-ana' }],
  ]);
}

const resposta = () => ({ statusCode: 0, body: undefined, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
async function chamar(body) {
  const res = resposta();
  await adminUsers({ method: 'POST', headers: { authorization: 'Bearer x' }, body }, res);
  return res;
}
const transferir = (extra) => chamar({ action: 'carteira-transferir', ...extra });

let silencio;
beforeEach(() => {
  semear();
  banco.sessao = { uid: 'gestor-1', tenantId: T, superAdmin: false };
  banco.ultimoId = 0;
  banco.falhaNoLote = null;
  banco.relogio = Date.now();
  silencio = [vi.spyOn(console, 'info').mockImplementation(() => {}), vi.spyOn(console, 'error').mockImplementation(() => {})];
});
afterEach(() => silencio.forEach((s) => s.mockRestore()));

describe('quem pode', () => {
  it('só o gestor transfere', async () => {
    banco.sessao = { uid: 'uid-ana', tenantId: T };
    const res = await transferir({ tipo: 'professor', de: 'prof-rafa', itens: [{ leadId: 'a1', para: 'prof-lu' }] });
    expect(res.statusCode).toBe(403);
    expect(lead('a1').professorId).toBe('prof-rafa');
  });

  it('pedido torto é recusado antes de ler', async () => {
    const res = await transferir({ tipo: 'professor', de: 'prof-rafa', itens: [{ leadId: 'a1', para: 'prof-rafa' }] });
    expect(res.statusCode).toBe(400);
  });

  it('professor inativo e professor como consultor não recebem', async () => {
    expect((await transferir({ tipo: 'professor', de: 'prof-rafa', itens: [{ leadId: 'a1', para: 'prof-velho' }] })).statusCode).toBe(422);
    expect((await transferir({ tipo: 'consultor', de: 'uid-ana', itens: [{ leadId: 'a1', para: 'uid-prof' }] })).statusCode).toBe(422);
    expect(lead('a1').consultantId).toBe('uid-ana');
  });
});

describe('professor', () => {
  it('passa com o histórico, pula quem já não é dele e guarda a transferência', async () => {
    const res = await transferir({ tipo: 'professor', de: 'prof-rafa', itens: [{ leadId: 'a1', para: 'prof-lu' }, { leadId: 'a3', para: 'prof-lu' }, { leadId: 'sumiu', para: 'prof-lu' }] });
    expect(res.statusCode).toBe(200);
    expect(res.body.passados).toBe(1);
    expect(res.body.pulados).toEqual([{ leadId: 'a3', motivo: 'mudou' }, { leadId: 'sumiu', motivo: 'nao_achado' }]);
    expect(lead('a1')).toMatchObject({ professorId: 'prof-lu', professorName: 'Luana' });
    expect(lead('a1').professorHistory.map((h) => h.professorId)).toEqual(['prof-rafa', 'prof-lu']);
    expect(lead('a2').professorId).toBe('prof-rafa');
    const [t] = docsDe('stronix_transferencias');
    expect(t).toMatchObject({ tipo: 'professor', de: 'prof-rafa', total: 1, itens: [{ leadId: 'a1', para: 'prof-lu' }], desfeitaEm: null });
    // Professor não grava linha de consultor no Registro geral.
    expect(docsDe('stronix_registro')).toHaveLength(0);
  });
});

describe('consultor', () => {
  it('troca o dono, grava o Registro geral e leva as parcelas', async () => {
    const res = await transferir({ tipo: 'consultor', de: 'uid-ana', itens: [{ leadId: 'a1', para: 'uid-bia' }] });
    expect(res.statusCode).toBe(200);
    expect(lead('a1')).toMatchObject({ consultantId: 'uid-bia', consultantName: 'Bia', consultantAuthUid: 'uid-bia' });
    expect(banco.docs.get(`${D}/stronix_titulos/t1`).donoAuthUid).toBe('uid-bia');
    const [linha] = docsDe('stronix_registro');
    expect(linha).toMatchObject({ tipo: 'consultor_migrado', leadId: 'a1', tenantId: T });
    expect(docsDe('stronix_interactions')[0].text).toBe('TRANSFERÊNCIA DE CARTEIRA: 1 lead(s) de [Ana] para [Bia].');
  });

  it('sem o Stronix 2.0, as parcelas não mudam', async () => {
    semear({ modules: [] });
    await transferir({ tipo: 'consultor', de: 'uid-ana', itens: [{ leadId: 'a1', para: 'uid-bia' }] });
    expect(lead('a1').consultantId).toBe('uid-bia');
    expect(banco.docs.get(`${D}/stronix_titulos/t1`).donoAuthUid).toBe('uid-ana');
  });
});

describe('o aviso de quem recebeu', () => {
  it('cada lead leva o carimbo do sino, com o lote e o total da pessoa', async () => {
    const res = await transferir({ tipo: 'consultor', de: 'uid-ana', itens: [{ leadId: 'a1', para: 'uid-bia' }, { leadId: 'a2', para: 'uid-bia' }] });
    const passados = ['a1', 'a2'].map(lead).filter((l) => l.consultantId === 'uid-bia');
    expect(passados.length).toBe(res.body.passados ?? passados.length);
    passados.forEach((l) => {
      expect(l.consultantChangedAt).toBeTruthy();
      expect(l.consultantChangedByAuthUid).toBeTruthy();
      expect(l.consultantChangedLote).toEqual({ id: res.body.transferenciaId, total: passados.length });
    });
  });

  it('a transferência de professor não carimba, e o Desfazer do consultor limpa o carimbo', async () => {
    await transferir({ tipo: 'professor', de: 'prof-rafa', itens: [{ leadId: 'a1', para: 'prof-lu' }] });
    expect(lead('a1').consultantChangedAt).toBeUndefined();
    const r = await transferir({ tipo: 'consultor', de: 'uid-ana', itens: [{ leadId: 'a1', para: 'uid-bia' }] });
    await chamar({ action: 'carteira-desfazer', transferenciaId: r.body.transferenciaId });
    expect(lead('a1')).toMatchObject({ consultantChangedAt: null, consultantChangedByName: null, consultantChangedByAuthUid: null, consultantChangedLote: null });
  });

  const carteira = (n) => {
    const itens = Array.from({ length: n }, (_, i) => ({ leadId: `m${i}`, para: 'uid-bia' }));
    itens.forEach(({ leadId }) => banco.docs.set(`${D}/stronix_leads/${leadId}`, { name: leadId, consultantId: 'uid-ana', consultantName: 'Ana', consultantAuthUid: 'uid-ana' }));
    return itens;
  };
  const carimbados = () => docsDe('stronix_leads').filter((l) => l.consultantChangedAt);

  // Com o carimbo em todos, um lote de 30 tomava a consulta do sino inteira e
  // escondia as transferências de antes.
  it('o lote grande carimba só cinco leads, com o total de todos', async () => {
    await transferir({ tipo: 'consultor', de: 'uid-ana', itens: carteira(40) });
    expect(docsDe('stronix_leads').filter((l) => l.consultantId === 'uid-bia')).toHaveLength(41);
    expect(carimbados()).toHaveLength(5);
    expect(carimbados().every((l) => l.consultantChangedLote.total === 40)).toBe(true);
  });

  // O total ia no carimbo antes de gravar, e a falha no meio deixava "300
  // pessoas" para quem recebeu 250.
  it('a transferência que falha no meio avisa só do que passou', async () => {
    banco.falhaNoLote = 1;
    const res = await transferir({ tipo: 'consultor', de: 'uid-ana', itens: carteira(300) });
    expect(res.statusCode).toBe(500);
    const passados = docsDe('stronix_leads').filter((l) => l.consultantId === 'uid-bia' && /^m/.test(l.name));
    expect(passados).toHaveLength(250);
    expect(carimbados()).toHaveLength(5);
    expect(carimbados().every((l) => l.consultantChangedLote.total === 250)).toBe(true);
  });

  // O Desfazer apagava também o aviso anterior do dono que recebia de volta.
  it('o Desfazer devolve o carimbo que o lead tinha antes', async () => {
    const antes = { consultantChangedAt: { __ts: banco.relogio - 1000 }, consultantChangedByName: 'Gestor', consultantChangedByAuthUid: 'gestor-1', consultantChangedLote: null };
    banco.docs.set(`${D}/stronix_leads/a1`, { ...lead('a1'), ...antes });
    const r = await transferir({ tipo: 'consultor', de: 'uid-ana', itens: [{ leadId: 'a1', para: 'uid-bia' }] });
    expect(lead('a1').consultantChangedAt.__ts).toBe(banco.relogio);
    await chamar({ action: 'carteira-desfazer', transferenciaId: r.body.transferenciaId });
    expect(lead('a1')).toMatchObject({ consultantId: 'uid-ana', ...antes });
  });
});

describe('desfazer', () => {
  it('devolve só quem continua com quem recebeu, uma vez só', async () => {
    const r = await transferir({ tipo: 'professor', de: 'prof-rafa', itens: [{ leadId: 'a1', para: 'prof-lu' }, { leadId: 'a2', para: 'prof-lu' }] });
    // Alguém trocou o a2 de novo depois.
    banco.docs.set(`${D}/stronix_leads/a2`, { ...lead('a2'), professorId: 'prof-velho' });
    const recentes = await chamar({ action: 'carteira-recentes' });
    expect(recentes.body.transferencias).toHaveLength(1);
    const res = await chamar({ action: 'carteira-desfazer', transferenciaId: r.body.transferenciaId });
    expect(res.body).toMatchObject({ ok: true, devolvidos: 1, ficaram: 1 });
    expect(lead('a1').professorId).toBe('prof-rafa');
    expect(lead('a2').professorId).toBe('prof-velho');
    expect((await chamar({ action: 'carteira-desfazer', transferenciaId: r.body.transferenciaId })).statusCode).toBe(409);
    expect((await chamar({ action: 'carteira-recentes' })).body.transferencias).toHaveLength(0);
  });

  it('passou de 24 horas, não desfaz', async () => {
    banco.relogio = Date.now() - DESFAZER_MS - 1000;
    const r = await transferir({ tipo: 'consultor', de: 'uid-ana', itens: [{ leadId: 'a1', para: 'uid-bia' }] });
    const res = await chamar({ action: 'carteira-desfazer', transferenciaId: r.body.transferenciaId });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toMatch(/24 horas/);
    expect(lead('a1').consultantId).toBe('uid-bia');
  });

  it('desfazer do consultor devolve o dono e as parcelas', async () => {
    const r = await transferir({ tipo: 'consultor', de: 'uid-ana', itens: [{ leadId: 'a1', para: 'uid-bia' }] });
    await chamar({ action: 'carteira-desfazer', transferenciaId: r.body.transferenciaId });
    expect(lead('a1')).toMatchObject({ consultantId: 'uid-ana', consultantName: 'Ana', consultantAuthUid: 'uid-ana' });
    expect(banco.docs.get(`${D}/stronix_titulos/t1`).donoAuthUid).toBe('uid-ana');
    expect(docsDe('stronix_registro')).toHaveLength(2);
  });
});
