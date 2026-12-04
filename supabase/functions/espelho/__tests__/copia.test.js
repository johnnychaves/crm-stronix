import { describe, it, expect, beforeEach } from 'vitest';
import { rodar } from '../copia.js';
import { clienteFirestore } from '../firestore.js';
import { firestoreFalso, contaDeTeste, d } from './firestoreFalso.js';
import { bancoFalso } from './bancoFalso.js';

const A = 'artifacts/stx/public/data';
let t;
const agora = () => new Date(t);
const LIM = { tamanho: 2, paginas: 2, segundos: 1e6 };

function base() {
  return new Map([
    [`${A}/stronix_leads/L1`, d({ nome: 'Ana' })],
    [`${A}/stronix_leads/L2`, d({ nome: 'Bia' })],
    [`${A}/stronix_leads/L3`, d({ nome: 'Caio' })],
    [`${A}/stronix_contratos/C1`, d({ value: 100 })],
    [`${A}/stronix_comissao_fechamentos/2026-11/pessoas/u1`, d({ total: 5 })],
    [`${A}/stronix_comissao_fechamentos/2026-11`, d({ mes: '2026-11' })],
    ['tenants/stx', d({ nome: 'STRONIX' })],
    ['tenants/stx/private/zap', d({ chave: 'segredo' })],
    ['stronix_users/velho', d({ nome: 'x' })],
    ['_password_reset/u1', d({ hash: 'h' })],
  ]);
}

async function preparar(docs) {
  const falso = firestoreFalso(docs);
  const fs = clienteFirestore(await contaDeTeste(), { fetch: falso.fetch, agora: () => t });
  const db = bancoFalso(agora);
  // o espelho já tem a carga inicial: a academia e as coleções conhecidas
  await db.gravarLinhas([{ caminho: `${A}/stronix_leads/L1`, colecao: 'stronix_leads', tenant_id: 'stx', doc_id: 'L1', pai: A, dados: {} },
    { caminho: `${A}/stronix_comissao_fechamentos/2026-11/pessoas/u0`, colecao: 'pessoas', tenant_id: 'stx', doc_id: 'u0', pai: `${A}/stronix_comissao_fechamentos/2026-11`, dados: {} }]);
  db.docs.forEach((x) => { x.copiado_em = '2026-12-03T00:00:00.000Z'; });
  return { falso, fs, db };
}

async function ateTerminar(ctx, max = 20) {
  const rs = [];
  for (let i = 0; i < max; i++) {
    const r = await rodar({ fs: ctx.fs, db: ctx.db, agora, limites: LIM });
    rs.push(r);
    t += 120_000;
    if (r.feito === 'feita' || r.feito === 'nada') break;
  }
  return rs;
}

describe('cópia completa do espelho', () => {
  beforeEach(() => { t = Date.parse('2026-12-04T06:00:00Z'); }); // 3h de Brasília

  it('copia tudo em várias chamadas, retomando de onde parou, e confere', async () => {
    const ctx = await preparar(base());
    const rs = await ateTerminar(ctx);
    expect(rs.length).toBeGreaterThan(2);
    expect(rs.at(-1).feito).toBe('feita');
    const caminhos = [...ctx.db.docs.keys()].sort();
    expect(caminhos).toContain(`${A}/stronix_leads/L3`);
    expect(caminhos).toContain(`${A}/stronix_comissao_fechamentos/2026-11/pessoas/u1`);
    expect(caminhos).toContain('tenants/stx');
    expect(caminhos.some((c) => /private|_password_reset|^stronix_users/.test(c))).toBe(false);
    expect(ctx.db.docs.get(`${A}/stronix_contratos/C1`).dados).toEqual({ value: 100 });
    // o que a carga tinha e sumiu do Firestore fica, marcado como apagado
    expect(ctx.db.docs.get(`${A}/stronix_comissao_fechamentos/2026-11/pessoas/u0`).apagado_em).toBeTruthy();
    const p = ctx.db.copias[0];
    expect(p.fim).toBeTruthy();
    expect(p.erro).toBe(null);
    expect(p.cursor.trava_ate).toBeUndefined();
    expect(p.cursor.conferencia.diferencas).toBe(0);
    const leads = ctx.db.conferencias.find((c) => c.colecao === 'stronix_leads');
    expect(leads).toMatchObject({ dia: '2026-12-04', tenant_id: 'stx', firestore: 3, espelho: 3 });
  });

  it('nunca lê as coleções de segredo', async () => {
    const ctx = await preparar(base());
    await ateTerminar(ctx);
    // a única leitura em grupo é por id de coleção; nenhuma passou por private
    expect(ctx.db.copias[0].cursor.colecoes).not.toContain('private');
    expect(ctx.db.copias[0].cursor.colecoes).not.toContain('_password_reset');
  });

  it('depois de terminar, a mesma noite não abre outra passada', async () => {
    const ctx = await preparar(base());
    await ateTerminar(ctx);
    const r = await rodar({ fs: ctx.fs, db: ctx.db, agora, limites: LIM });
    expect(r.feito).toBe('nada');
    expect(ctx.db.copias).toHaveLength(1);
    t += 24 * 3600_000;
    await ateTerminar(ctx);
    expect(ctx.db.copias).toHaveLength(2);
  });

  it('não deixa duas chamadas andarem juntas', async () => {
    const ctx = await preparar(base());
    const p = await ctx.db.abrirPassada({ fase: 'copia', colecoes: ['stronix_leads'], i: 0, depois: null, avisos: [] });
    await ctx.db.travar(p.id, new Date(t + 60_000).toISOString());
    const r = await rodar({ fs: ctx.fs, db: ctx.db, agora, limites: LIM });
    expect(r).toMatchObject({ feito: 'nada', motivo: 'outra chamada está rodando' });
  });

  it('recusa marcar apagado em massa quando a leitura volta vazia', async () => {
    const docs = base();
    const ctx = await preparar(docs);
    await ateTerminar(ctx);
    for (let i = 0; i < 30; i++) await ctx.db.gravarLinhas([{ caminho: `${A}/stronix_aulas/a${i}`, colecao: 'stronix_aulas', tenant_id: 'stx', doc_id: `a${i}`, pai: A, dados: {} }]);
    t += 24 * 3600_000;
    await ateTerminar(ctx);
    const p = ctx.db.copias[1];
    expect(p.cursor.avisos).toEqual([{ colecao: 'stronix_aulas', apagariam: 30 }]);
    expect([...ctx.db.docs.values()].filter((x) => x.apagado_em && x.colecao === 'stronix_aulas')).toHaveLength(0);
  });

  it('erro do Firestore não leva o corpo da resposta e fecha a passada no terceiro seguido', async () => {
    const docs = base();
    const falso = firestoreFalso(docs, { falhar: (rota) => rota === 'runQuery' });
    const fs = clienteFirestore(await contaDeTeste(), { fetch: falso.fetch, agora: () => t });
    const db = bancoFalso(agora);
    const rs = [];
    for (let i = 0; i < 3; i++) { rs.push(await rodar({ fs, db, agora, limites: LIM })); t += 120_000; }
    expect(rs[0]).toMatchObject({ feito: 'erro', erro: 'Firestore runQuery falhou (503)' });
    expect(JSON.stringify(db.copias)).not.toContain('dado de aluno');
    expect(db.copias[0].erro).toBe('Firestore runQuery falhou (503)');
  });

  it('passada que não terminou em 20 horas é fechada com erro e outra começa', async () => {
    const ctx = await preparar(base());
    await ctx.db.abrirPassada({ fase: 'copia', colecoes: ['stronix_leads'], i: 0, depois: null, avisos: [] });
    t += 21 * 3600_000;
    await rodar({ fs: ctx.fs, db: ctx.db, agora, limites: LIM });
    expect(ctx.db.copias[0].erro).toMatch(/20 horas/);
    expect(ctx.db.copias).toHaveLength(2);
  });
});
