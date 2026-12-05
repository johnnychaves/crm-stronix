import { describe, expect, it } from 'vitest';
import { copiaDaNoite } from './copia.js';
import { descobrir } from './descobrir.js';
import { linhaDoDoc } from './linha.js';
import { bancoFalso, fsFalso } from './falsos.js';

const D = 'artifacts/t1/public/data';
const H = 3600_000;

function base() {
  return {
    'tenants/t1': { nome: 'Academia' },
    [`${D}/stronix_leads/a`]: { nome: 'A' },
    [`${D}/stronix_leads/b`]: { nome: 'B' },
    [`${D}/stronix_leads/c`]: { nome: 'C' },
    [`${D}/stronix_planos/p1`]: { nome: 'Plano' },
    [`${D}/_ratelimit/x`]: { n: 1 },
    [`${D}/stronix_comissao_fechamentos/2026-11`]: { status: 'fechado' },
    [`${D}/stronix_comissao_fechamentos/2026-11/pessoas/u1`]: { total: 10 },
  };
}

// Relógio único para a cópia e para o banco falso.
function relogio(banco, { passoPorLeitura = 0 } = {}) {
  let t = Date.parse('2026-12-04T06:00:00Z');
  return {
    agora: () => { const d = new Date(t); t += passoPorLeitura; banco.andar(passoPorLeitura); return d; },
    andar: (ms) => { t += ms; banco.andar(ms); },
  };
}

const ativos = (banco) => [...banco.linhas.values()].filter((l) => !l.apagado_em).map((l) => l.caminho).sort();

describe('linhaDoDoc', () => {
  it('usa as chaves de data do documento e tira o caminho excluído', () => {
    const l = linhaDoDoc({
      seg: `${D}/stronix_leads/a`.split('/'),
      fields: { nome: { stringValue: 'A' }, _createdAt: { stringValue: '2025-01-01T00:00:00Z' } },
      createTime: '2026-01-01T00:00:00Z',
      updateTime: '2026-01-02T00:00:00Z',
    });
    expect(l).toMatchObject({ tenant_id: 't1', colecao: 'stronix_leads', doc_id: 'a', pai: D, criado_em: '2025-01-01T00:00:00Z' });
    expect(l.dados).toEqual({ nome: 'A' });
    expect(l.atualizado_em).toMatch(/^2026-01-02T00:00:00/);
    expect(linhaDoDoc({ seg: `${D}/_ratelimit/x`.split('/'), fields: {} })).toBeNull();
  });
});

describe('descobrir', () => {
  it('acha as coleções da academia e as subcoleções, sem as excluídas', async () => {
    const pares = await descobrir(fsFalso(base()), bancoFalso(), { pagina: 2 });
    const nomes = pares.map((p) => `${p.pai ?? ''}|${p.colecao}`);
    expect(nomes).toContain(`${D}|stronix_leads`);
    expect(nomes).toContain(`${D}/stronix_comissao_fechamentos/2026-11|pessoas`);
    expect(nomes).toContain('|tenants');
    expect(nomes.some((n) => n.includes('_ratelimit'))).toBe(false);
  });
});

describe('copiaDaNoite', () => {
  it('lista, copia tudo e não repete no mesmo dia', async () => {
    const banco = bancoFalso();
    const fs = fsFalso(base());
    const r = await copiaDaNoite({ fs, banco, agora: relogio(banco).agora, pagina: 2 });
    expect(r.estado).toBe('terminou');
    expect(ativos(banco)).toContain(`${D}/stronix_comissao_fechamentos/2026-11/pessoas/u1`);
    expect(ativos(banco).some((c) => c.includes('_ratelimit'))).toBe(false);
    expect(r.gravados).toBe(banco.linhas.size);
    expect(banco.copias[0]).toMatchObject({ fim: expect.any(String), erro: null });
    expect(banco.copias[0].cursor.ocupado_ate).toBeUndefined();

    const de_novo = await copiaDaNoite({ fs, banco, agora: relogio(banco).agora, pagina: 2 });
    expect(de_novo.estado).toBe('feita');
    expect(banco.copias).toHaveLength(1);
  });

  it('para no prazo e continua de onde parou', async () => {
    const banco = bancoFalso();
    const fs = fsFalso(base());
    const { agora } = relogio(banco, { passoPorLeitura: 1000 });
    const estados = [];
    for (let i = 0; i < 20; i++) {
      const r = await copiaDaNoite({ fs, banco, agora, pagina: 1, prazoMs: 2500 });
      estados.push(r.estado);
      if (r.estado === 'terminou') break;
    }
    expect(estados.filter((e) => e === 'continua').length).toBeGreaterThan(1);
    expect(estados.at(-1)).toBe('terminou');
    expect(banco.copias).toHaveLength(1);
    expect(ativos(banco)).toHaveLength(7);
  });

  it('não entra quando outra execução está com a vez', async () => {
    const banco = bancoFalso();
    const fs = fsFalso(base());
    const { agora } = relogio(banco, { passoPorLeitura: 1000 });
    expect((await copiaDaNoite({ fs, banco, agora, pagina: 1, prazoMs: 1500 })).estado).toBe('continua');
    await banco.tomarVez(1, '2026-12-04T07:00:00.000Z', '2026-12-04T06:00:30.000Z');
    expect((await copiaDaNoite({ fs, banco, agora, pagina: 1 })).estado).toBe('ocupada');
  });

  it('fecha a cópia abandonada e começa outra', async () => {
    const banco = bancoFalso();
    const fs = fsFalso(base());
    const r = relogio(banco, { passoPorLeitura: 1000 });
    await copiaDaNoite({ fs, banco, agora: r.agora, pagina: 1, prazoMs: 1500 });
    r.andar(21 * H);
    const r2 = await copiaDaNoite({ fs, banco, agora: r.agora, pagina: 50 });
    expect(banco.copias[0].erro).toBe('abandonada');
    expect(r2).toMatchObject({ estado: 'terminou', id: 2 });
  });

  it('marca como apagado o documento que sumiu do Firestore', async () => {
    const banco = bancoFalso();
    const r = relogio(banco);
    const docs = base();
    await copiaDaNoite({ fs: fsFalso(docs), banco, agora: r.agora });
    r.andar(24 * H);
    delete docs[`${D}/stronix_leads/c`];
    const noite2 = await copiaDaNoite({ fs: fsFalso(docs), banco, agora: r.agora });
    expect(noite2).toMatchObject({ estado: 'terminou', apagados: 1, avisos: [] });
    expect(banco.linhas.get(`${D}/stronix_leads/c`).apagado_em).toBeTruthy();
    expect(banco.linhas.get(`${D}/stronix_leads/a`).apagado_em).toBeNull();
  });

  it('não apaga em massa: avisa e deixa como está', async () => {
    const banco = bancoFalso();
    const r = relogio(banco);
    const docs = base();
    for (let i = 0; i < 30; i++) docs[`${D}/stronix_aulas/x${String(i).padStart(2, '0')}`] = { i };
    await copiaDaNoite({ fs: fsFalso(docs), banco, agora: r.agora });
    r.andar(24 * H);
    for (let i = 2; i < 30; i++) delete docs[`${D}/stronix_aulas/x${String(i).padStart(2, '0')}`];
    const noite2 = await copiaDaNoite({ fs: fsFalso(docs), banco, agora: r.agora });
    expect(noite2.apagados).toBe(0);
    expect(noite2.avisos).toEqual([`${D}/stronix_aulas: 28 de 30 sumiram, nada apagado`]);
    expect(banco.copias[1].cursor.avisos).toEqual(noite2.avisos);
  });

  it('guarda o erro, solta a vez e termina na próxima chamada', async () => {
    const banco = bancoFalso();
    const { agora } = relogio(banco);
    const ruim = await copiaDaNoite({ fs: fsFalso(base(), { falhaEm: 'stronix_planos' }), banco, agora });
    expect(ruim).toMatchObject({ estado: 'erro', erro: 'Firestore respondeu 500' });
    expect(banco.copias[0]).toMatchObject({ fim: null, erro: 'Firestore respondeu 500' });
    expect(banco.copias[0].cursor.ocupado_ate).toBeUndefined();
    const bom = await copiaDaNoite({ fs: fsFalso(base()), banco, agora });
    expect(bom.estado).toBe('terminou');
    expect(banco.copias[0].erro).toBeNull();
  });
});
