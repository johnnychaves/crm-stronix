// src/lib/__tests__/comprovantesRules.test.js
// Os comprovantes do recebimento (stronix_comprovantes) moram no
// firestore.rules, que o Johnny publica à mão no console (spec
// 2026-12-01-financeiro-c, Parte 2). No molde do titulosRules.test.js, este
// teste lê o texto da regra e cobra que as chaves que o Receber e o "Gerar
// comprovante" gravam são as que a regra aceita, que o Desfazer grava só o
// status e o cancelamento, e quem pode cada coisa. Mudou a gravação, o teste
// quebra até a regra acompanhar. Aí é mudar a regra, publicar no console e só
// depois fazer o merge.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], seq: 0 }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  LEADS_PATH: 'stronix_leads',
  INTERACTIONS_PATH: 'stronix_interactions',
  CONTRACTS_PATH: 'stronix_contratos',
  REGISTRO_PATH: 'stronix_registro',
  TITULOS_PATH: 'stronix_titulos',
  COMPROVANTES_PATH: 'stronix_comprovantes',
}));
vi.mock('../aulasWrites.js', () => ({ markConvertingAula: vi.fn(async () => {}) }));
vi.mock('firebase/firestore', () => {
  const aplicar = (w) => {
    m.writes.push(w);
    if (w.op === 'update') {
      const atual = { ...(m.store.get(w.path) || {}) };
      for (const [k, v] of Object.entries(w.data)) { if (v === 'APAGAR') delete atual[k]; else atual[k] = v; }
      m.store.set(w.path, atual);
    } else m.store.set(w.path, w.data);
  };
  return {
    collection: (_db, ...p) => ({ path: p.join('/') }),
    doc: (parent, ...p) => {
      if (p.length === 0) { m.seq += 1; return { id: `novo${m.seq}`, path: `${parent.path}/novo${m.seq}` }; }
      return { id: p[p.length - 1], path: p.join('/') };
    },
    serverTimestamp: () => 'SERVIDOR',
    deleteField: () => 'APAGAR',
    increment: (n) => ({ increment: n }),
    query: (col, ...condicoes) => ({ col, condicoes }),
    where: (campo, op, valor) => ({ campo, op, valor }),
    getDocs: async (q) => {
      const prefixo = `${q.col.path}/`;
      const docs = [...m.store.entries()]
        .filter(([p, d]) => p.startsWith(prefixo) && !p.slice(prefixo.length).includes('/')
          && q.condicoes.every((c) => (c.op === 'array-contains' ? (d[c.campo] || []).includes(c.valor) : d[c.campo] === c.valor)))
        .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }));
      return { docs };
    },
    runTransaction: async (_db, fn) => {
      const pend = [];
      await fn({
        get: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
        update: (ref, data) => { pend.push({ op: 'update', path: ref.path, data }); },
        set: (ref, data) => { pend.push({ op: 'set', path: ref.path, data }); },
      });
      pend.forEach(aplicar);
    },
    writeBatch: () => {
      const pend = [];
      return {
        set: (ref, data) => { pend.push({ op: 'set', path: ref.path, data }); },
        update: (ref, data) => { pend.push({ op: 'update', path: ref.path, data }); },
        commit: async () => { pend.forEach(aplicar); },
      };
    },
  };
});

const { receberTitulo, receberTitulos, desfazerRecebimento, completarCartao, comprovantesParaTrocarDono } = await import('../financeiro/titulosWrites.js');
const { gerarComprovante } = await import('../financeiro/comprovantesWrites.js');
const { CHAVES_DO_COMPROVANTE } = await import('../financeiro/comprovante.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const bloco = (() => {
  const i = RULES.indexOf('match /artifacts/{appId}/public/data/stronix_comprovantes/{id}');
  expect(i).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
})();
const lista = (nome) => {
  const r = new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`);
  const achado = bloco.match(r);
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, ''));
};
const regraDe = (acao) => {
  const r = new RegExp(`allow ${acao}: if ([\\s\\S]*?);\\n`);
  return bloco.match(r)?.[1] ?? '';
};
const funcao = (nome) => {
  const r = new RegExp(`function ${nome}\\(\\) \\{\\s*return ([\\s\\S]*?);\\n\\s*\\}`);
  const achado = bloco.match(r);
  expect(achado, nome).toBeTruthy();
  return achado[1];
};
const chavesDe = (trecho, metodo) => {
  const r = new RegExp(`\\.keys\\(\\)\\.${metodo}\\(\\[([^\\]]*)\\]\\)`);
  const achado = trecho.match(r);
  expect(achado, metodo).toBeTruthy();
  return achado[1].split(',').map((x) => x.trim().replace(/'/g, '')).sort();
};
const afetadas = (trecho) => {
  const achado = trecho.match(/affectedKeys\(\)\.hasOnly\(\[([^\]]*)\]\)/);
  expect(achado).toBeTruthy();
  return achado[1].split(',').map((x) => x.trim().replace(/'/g, '')).sort();
};

const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
const appUser = { id: 'c1', name: 'Bia', authUid: 'u1' };
const lead = { id: 'l1', name: 'Mariana Souza', consultantId: 'c1', consultantName: 'Bia', consultantAuthUid: 'u1' };
const entrada = { tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Entrada', ordem: 0, valorCentavos: 24900, vencimento: '2026-09-05', status: 'aberto' };
const pix = (valorCentavos) => ({ valorCentavos, forma: 'Pix', vezesCartao: null, data: '2026-09-05', vencimentoRestante: '2026-09-05' });
// O Receber recusa data depois de hoje e restante vencendo antes de hoje
// (travas da main): o relógio fica no dia dos recebimentos dos testes.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date(Date.UTC(2026, 8, 5, 15)));
const comprovantes = () => m.writes.filter((w) => w.path.startsWith('artifacts/acad/public/data/stronix_comprovantes/'));

beforeEach(() => { m.store.clear(); m.writes.length = 0; m.seq = 0; m.store.set(T('t1'), { ...entrada }); });

describe('regra de stronix_comprovantes', () => {
  it('o hasOnly são as chaves que o Receber grava, e o hasAll as mesmas sem a autorização e o NSU', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900), plano: 'Clube+ Flow' });
    const [w] = comprovantes();
    expect(w.op).toBe('set');
    const so = lista('hasOnly');
    expect(new Set(so).size).toBe(so.length);
    // A autorização, o NSU e o dono ficam fora do hasAll, para a regra poder ir antes do app.
    expect([...so].filter((k) => !['autorizacao', 'nsu', 'donoAuthUid'].includes(k)).sort()).toEqual([...lista('hasAll')].sort());
    expect(Object.keys(w.data).sort()).toEqual([...so].sort());
    expect([...so].sort()).toEqual([...CHAVES_DO_COMPROVANTE].sort());
    expect(w.data).toMatchObject({ tenantId: 'acad', status: 'valido', cancelamento: null, criadoEm: 'SERVIDOR' });
    expect(w.data.codigo).toMatch(/^REC-[0-9]{8}-[A-Z0-9]{4}$/);
  });

  it('o "Gerar comprovante" grava as mesmas chaves', async () => {
    m.store.set(T('t1'), { ...entrada, status: 'pago', recebimento: { valorCentavos: 24900, forma: 'Pix', vezesCartao: null, bandeira: null, data: '2026-09-05', porId: 'c1', porNome: 'Bia', restanteId: null } });
    await gerarComprovante({ db: {}, lead, titulo: { id: 't1' } });
    const [w] = comprovantes();
    expect(Object.keys(w.data).sort()).toEqual([...lista('hasOnly')].sort());
  });

  it('a criação confere o que o app sempre grava e o primeiro título pago do mesmo lead', () => {
    const r = regraDe('create');
    for (const trecho of [
      "hasModule(appId, 'faltosos')",
      'mexeNoFinanceiro(appId)',
      'request.resource.data.tenantId == appId',
      "request.resource.data.status == 'valido'",
      'request.resource.data.cancelamento == null',
      'request.resource.data.criadoEm == request.time',
      "request.resource.data.codigo.matches('REC-[0-9]{8}-[A-Z0-9]{4}')",
      'request.resource.data.tituloIds.size() == request.resource.data.itens.size()',
      'request.resource.data.totalCentavos > 0',
      "request.resource.data.forma in ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência']",
      'primeiroTituloPago()',
    ]) expect(r, trecho).toContain(trecho);
    for (const trecho of [
      'stronix_titulos/$(request.resource.data.tituloIds[0])',
      "t.status == 'pago'",
      't.leadId == request.resource.data.leadId',
      "t.get('contratoId', null) == request.resource.data.contratoId",
    ]) expect(bloco, trecho).toContain(trecho);
  });

  it('quem recebeu e o lead saem do primeiro título, e o Receber, o Gerar e o comprovante refeito gravam igual ao título', async () => {
    expect(bloco).toContain("t.recebimento.get('porId', null) == request.resource.data.recebidoPorId");
    expect(bloco).toContain('t.leadId == request.resource.data.leadId');
    const confere = (w) => {
      const t = m.store.get(T(w.data.tituloIds[0]));
      expect(w.data.recebidoPorId).toBe(t.recebimento.porId);
      expect(w.data.leadId).toBe(t.leadId);
    };
    m.store.set(T('t2'), { ...entrada, rotulo: '1 de 10', ordem: 1 });
    await receberTitulos({ db: {}, lead, appUser, titulos: [{ id: 't1' }, { id: 't2' }], recebimento: pix(49800) });
    confere(comprovantes()[0]);
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser: { id: 'g1', name: 'Gestor' }, titulo: { id: 't1' }, motivo: 'engano' });
    confere(comprovantes().find((w) => w.op === 'set'));
    m.store.set(T('t3'), { ...entrada, status: 'pago', recebimento: { valorCentavos: 24900, forma: 'Pix', data: '2026-09-05', porId: 'c5', porNome: 'Edu' } });
    m.writes.length = 0;
    await gerarComprovante({ db: {}, lead, titulo: { id: 't3' } });
    confere(comprovantes()[0]);
  });

  it('a dispensa guarda só o motivo, e a regra confere', async () => {
    await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: { ...pix(24900), data: '2026-09-15', vencimentoRestante: null },
      config: { multaPercent: 2, jurosMesPercent: 1 }, cobrarAcrescimo: false, motivoDispensa: 'Primeira vez', agora: new Date(Date.UTC(2026, 8, 15, 15)),
    });
    const [w] = comprovantes();
    expect(Object.keys(w.data.acrescimoDispensado)).toEqual(['motivo']);
    expect(regraDe('create')).toContain("request.resource.data.acrescimoDispensado.keys().hasOnly(['motivo'])");
    expect(regraDe('create')).toContain('request.resource.data.acrescimoDispensado.motivo.size() <= 200');
  });

  it('o Desfazer grava só o status e o cancelamento, e com a permissão do estorno do título', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'engano' });
    const [w] = comprovantes();
    expect(w.op).toBe('update');
    const corpo = funcao('comprovanteCancelado');
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    expect(Object.keys(w.data.cancelamento).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
    expect(chavesDe(corpo, 'hasOnly')).toEqual(chavesDe(corpo, 'hasAll'));
    for (const trecho of [
      "resource.data.status == 'valido'",
      "request.resource.data.status == 'cancelado'",
      'request.resource.data.cancelamento.em == request.time',
      'request.resource.data.cancelamento.motivo.size() <= 200',
    ]) expect(corpo, trecho).toContain(trecho);
    // A mesma permissão do estorno do título (fin.desfazer), senão o perfil
    // que ganhou o Desfazer tem a transação inteira recusada pelo comprovante.
    expect(regraDe('update')).toContain("(pode(appId, ['fin.desfazer']) && comprovanteCancelado())");
    expect(RULES).toContain("(pode(appId, ['fin.desfazer']) && tituloEstornado())");
    expect(regraDe('update')).not.toContain('isAdmin(appId)');
  });

  it('completar a autorização e o NSU grava só as duas chaves no comprovante, iguais às do primeiro título', async () => {
    const cartao = { valorCentavos: 24900, forma: 'Cartão de débito', vezesCartao: 1, bandeira: 'Visa', data: '2026-09-05', vencimentoRestante: null };
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: cartao });
    const [criado] = comprovantes();
    expect(criado.data).toMatchObject({ autorizacao: null, nsu: null });
    // O mock não aplica caminho com ponto: o título lido continua sem os dois.
    m.writes.length = 0;
    await completarCartao({ db: {}, lead, appUser, titulo: { id: 't1' }, tituloIds: ['t1'], comprovanteId: criado.path.split('/').pop(), autorizacao: 'a1b2', nsu: '998877' });
    const [w] = comprovantes();
    expect(w.op).toBe('update');
    expect(w.data).toEqual({ autorizacao: 'A1B2', nsu: '998877' });
    const i = bloco.indexOf('function comprovanteCartaoCompletado()');
    const corpo = bloco.slice(i, bloco.indexOf('\n      }\n', i));
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    for (const trecho of [
      "resource.data.status == 'valido'",
      "resource.data.forma in ['Cartão de crédito', 'Cartão de débito']",
      "t.recebimento.get('autorizacao', null) == request.resource.data.get('autorizacao', null)",
      "t.recebimento.get('nsu', null) == request.resource.data.get('nsu', null)",
    ]) expect(corpo, trecho).toContain(trecho);
    expect(regraDe('update')).toContain('comprovanteCartaoCompletado()');
  });

  it('a leitura pede o módulo e barra o professor, e ninguém apaga', () => {
    const r = regraDe('read');
    expect(r).toContain("hasModule(appId, 'faltosos')");
    expect(r).toContain('mexeNoFinanceiro(appId)');
    expect(bloco).toContain('allow delete: if false;');
  });

  it('com "Só os dele", a leitura é só do dono, como nas parcelas, e o documento que não existe passa', () => {
    const r = regraDe('read');
    expect(r).toContain("(alcanceTudo(appId, 'financeiro') || resource == null || resource.data.get('donoAuthUid', null) == request.auth.uid)");
    // O dono gravado é o da parcela.
    expect(bloco).toContain("(!('donoAuthUid' in request.resource.data) || request.resource.data.donoAuthUid == t.get('donoAuthUid', null))");
  });

  it('com "Só os dele", o Desfazer procura o comprovante só entre os da pessoa e o cancela', async () => {
    const soDele = { ...appUser, acesso: { permissoes: ['fin.desfazer'], alcance: { financeiro: 'meu' } } };
    m.store.set(T('t1'), { ...entrada, donoAuthUid: 'u1' });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    const [criado] = comprovantes();
    expect(criado.data.donoAuthUid).toBe('u1');
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser: soDele, titulo: { id: 't1' }, motivo: 'engano' });
    expect(comprovantes().map((w) => [w.path, w.data.status])).toEqual([[criado.path, 'cancelado']]);
  });

  it('a troca de dono acha os comprovantes do lead que ainda não são do dono novo', async () => {
    const C = (id) => `artifacts/acad/public/data/stronix_comprovantes/${id}`;
    m.store.set(C('a'), { leadId: 'l1', donoAuthUid: 'u1' });
    m.store.set(C('b'), { leadId: 'l1', donoAuthUid: 'u2' });
    m.store.set(C('c'), { leadId: 'l1' });
    m.store.set(C('d'), { leadId: 'l9', donoAuthUid: 'u1' });
    const refs = await comprovantesParaTrocarDono({}, 'l1', 'u2');
    expect(refs.map((r) => r.id).sort()).toEqual(['a', 'c']);
  });

  it('a troca de dono do lead leva os comprovantes junto: só o donoAuthUid, para o dono de hoje do lead', () => {
    const r = regraDe('update');
    expect(r).toContain("request.resource.data.diff(resource.data).affectedKeys().hasOnly(['donoAuthUid'])");
    expect(r).toContain(".data.get('consultantAuthUid', null)");
    expect(r).toContain("podePadrao(appId, ['lead.responsavel', 'cfg.manutencao'])");
  });

  it('o comprovante gravado não leva o CPF nem o telefone de ninguém', async () => {
    await receberTitulo({
      db: {}, lead: { ...lead, cpfDigits: '52998224725', whatsapp: '51999990001' }, appUser, titulo: { id: 't1' },
      recebimento: { ...pix(24900), forma: 'Cartão de crédito', bandeira: 'Visa', vezesCartao: 1, titularNome: 'Outra Pessoa', titularCpf: '52998224725' },
    });
    const json = JSON.stringify(comprovantes()[0].data);
    expect(json).not.toContain('52998224725');
    expect(json).not.toContain('51999990001');
  });
});
