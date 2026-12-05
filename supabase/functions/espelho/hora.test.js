import { describe, expect, it } from 'vitest';
import { colecoesDaHora, copiaDaNoite, copiaDeHora, desdeDasNovas, FOLGA_DAS_NOVAS } from './copia.js';
import { bancoFalso, fsFalso, ts } from './falsos.js';

const D = 'artifacts/t1/public/data';
const D2 = 'artifacts/t2/public/data';
const H = 3600_000;

function base() {
  return {
    'tenants/t1': { nome: 'Academia' },
    'tenants/t2': { nome: 'Outra' },
    [`${D}/stronix_leads/a`]: { nome: 'A' },
    [`${D}/stronix_leads/b`]: { nome: 'B' },
    [`${D2}/stronix_contratos/k1`]: { valor: '100' },
    [`${D}/stronix_planos/p1`]: { nome: 'Plano' },
    [`${D}/stronix_interactions/i1`]: { createdAt: ts('2026-12-03T10:00:00.000000000Z'), texto: 'velha' },
    [`${D}/stronix_interactions/i2`]: { createdAt: ts('2026-12-04T05:00:00.000000000Z'), texto: 'antes' },
  };
}

function relogio(banco, inicio = '2026-12-04T06:00:00Z') {
  let t = Date.parse(inicio);
  banco.andar(t - Date.parse('2026-12-04T06:00:00Z'));
  return {
    agora: () => new Date(t),
    andar: (ms) => { t += ms; banco.andar(ms); },
  };
}

async function depoisDaNoite(docs) {
  const banco = bancoFalso();
  const r = relogio(banco);
  await copiaDaNoite({ fs: fsFalso(docs), banco, agora: r.agora });
  return { banco, r };
}

describe('colecoesDaHora', () => {
  it('pega só as coleções que mudam, de cada academia, e as novas pelo campo', async () => {
    const { banco } = await depoisDaNoite(base());
    const nomes = (await colecoesDaHora(banco)).map((p) => `${p.pai}|${p.colecao}|${p.campo ?? ''}`);
    expect(nomes).toEqual([
      `${D}|stronix_interactions|createdAt`,
      `${D}|stronix_leads|`,
      `${D2}|stronix_contratos|`,
    ]);
  });
});

describe('desdeDasNovas', () => {
  it('volta 15 minutos antes do início da última cópia terminada', async () => {
    const { banco, r } = await depoisDaNoite(base());
    r.andar(2 * H);
    const desde = await desdeDasNovas(banco, r.agora().getTime());
    expect(desde).toBe(new Date(Date.parse('2026-12-04T06:00:00Z') - FOLGA_DAS_NOVAS).toISOString());
  });

  it('sem cópia nenhuma, olha as últimas 24 horas', async () => {
    const banco = bancoFalso();
    const agora = Date.parse('2026-12-04T12:00:00Z');
    expect(await desdeDasNovas(banco, agora)).toBe(new Date(agora - 24 * H - FOLGA_DAS_NOVAS).toISOString());
  });
});

describe('copiaDeHora', () => {
  it('relê as coleções que mudam e traz só as interações novas', async () => {
    const docs = base();
    const { banco, r } = await depoisDaNoite(docs);
    r.andar(2 * H + 20 * 60_000);
    docs[`${D}/stronix_leads/a`] = { nome: 'A mudou' };
    docs[`${D}/stronix_leads/c`] = { nome: 'C' };
    docs[`${D}/stronix_planos/p1`] = { nome: 'Plano mudou' };
    docs[`${D}/stronix_interactions/i3`] = { createdAt: ts('2026-12-04T08:00:00.000000000Z'), texto: 'nova' };
    const fs = fsFalso(docs);

    const h = await copiaDeHora({ fs, banco, agora: r.agora, pagina: 1 });
    expect(h).toMatchObject({ estado: 'terminou', apagados: 0 });
    expect(banco.linhas.get(`${D}/stronix_leads/a`).dados).toEqual({ nome: 'A mudou' });
    expect(banco.linhas.get(`${D}/stronix_leads/c`)).toBeTruthy();
    expect(banco.linhas.get(`${D}/stronix_interactions/i3`).dados.texto).toBe('nova');
    // Fora da hora: o plano só muda na noite.
    expect(banco.linhas.get(`${D}/stronix_planos/p1`).dados).toEqual({ nome: 'Plano' });
    // A interação de antes da noite não foi lida de novo.
    expect(fs.desdes.every((d) => d.desde === '2026-12-04T05:45:00.000Z')).toBe(true);
    expect(h.lidos).toBe(3 + 1 + 1);
    expect(banco.copias.at(-1)).toMatchObject({ tipo: 'hora', erro: null });
  });

  it('anda as interações por páginas pelo campo e nome, sem repetir nem pular', async () => {
    const docs = base();
    for (let i = 0; i < 5; i++) {
      docs[`${D}/stronix_interactions/n${i}`] = { createdAt: ts('2026-12-04T07:00:00.000000000Z'), i: String(i) };
    }
    const { banco, r } = await depoisDaNoite(base());
    r.andar(2 * H);
    const fs = fsFalso(docs);
    const h = await copiaDeHora({ fs, banco, agora: r.agora, pagina: 2 });
    expect(h.estado).toBe('terminou');
    for (let i = 0; i < 5; i++) expect(banco.linhas.get(`${D}/stronix_interactions/n${i}`)).toBeTruthy();
  });

  it('não roda duas vezes na mesma hora', async () => {
    const { banco, r } = await depoisDaNoite(base());
    r.andar(2 * H);
    const fs = fsFalso(base());
    expect((await copiaDeHora({ fs, banco, agora: r.agora })).estado).toBe('terminou');
    r.andar(5 * 60_000);
    expect((await copiaDeHora({ fs, banco, agora: r.agora })).estado).toBe('feita');
    r.andar(H);
    expect((await copiaDeHora({ fs, banco, agora: r.agora })).estado).toBe('terminou');
    expect(banco.copias.filter((c) => c.tipo === 'hora')).toHaveLength(2);
  });

  it('não entra no meio da cópia da noite', async () => {
    const banco = bancoFalso();
    const r = relogio(banco);
    const fs = fsFalso(base());
    await copiaDaNoite({ fs, banco, agora: r.agora, pagina: 1, prazoMs: -1 });
    expect(banco.copias[0]).toMatchObject({ tipo: 'noite', fim: null });
    r.andar(20 * 60_000);
    expect((await copiaDeHora({ fs, banco, agora: r.agora })).estado).toBe('pulada');
  });

  it('fecha a cópia de hora que ficou 50 minutos aberta e conta o erro dela', async () => {
    const { banco, r } = await depoisDaNoite(base());
    r.andar(2 * H);
    const ruim = await copiaDeHora({ fs: fsFalso(base(), { falhaEm: 'stronix_leads' }), banco, agora: r.agora });
    expect(ruim).toMatchObject({ estado: 'erro', erro: 'Firestore respondeu 500' });
    r.andar(55 * 60_000);
    const h = await copiaDeHora({ fs: fsFalso(base()), banco, agora: r.agora });
    expect(h).toMatchObject({ estado: 'terminou', abandonada: { erro: 'Firestore respondeu 500' } });
    expect(banco.copias.find((c) => c.id === ruim.id).erro).toBe('abandonada: Firestore respondeu 500');
  });
});
