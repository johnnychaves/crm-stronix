import { describe, expect, it } from 'vitest';
import { conferir } from './conferencia.js';
import { copiaDaNoite } from './copia.js';
import { bancoFalso, fsFalso } from './falsos.js';

const D = 'artifacts/t1/public/data';
const agora = () => new Date('2026-12-04T07:30:00Z');

function base() {
  return {
    'tenants/t1': { nome: 'Academia' },
    [`${D}/stronix_leads/a`]: { nome: 'A' },
    [`${D}/stronix_leads/b`]: { nome: 'B' },
    [`${D}/stronix_planos/p1`]: { nome: 'Plano' },
    [`${D}/stronix_comissao_fechamentos/2026-11`]: { status: 'fechado' },
    [`${D}/stronix_comissao_fechamentos/2026-11/pessoas/u1`]: { total: 10 },
  };
}

async function copiado(docs) {
  const banco = bancoFalso();
  await copiaDaNoite({ fs: fsFalso(docs), banco, agora: () => new Date('2026-12-04T06:00:00Z') });
  return banco;
}

describe('conferir', () => {
  it('bate as contagens e a amostra depois da cópia', async () => {
    const docs = base();
    const banco = await copiado(docs);
    const r = await conferir({ fs: fsFalso(docs), banco, agora });
    expect(r.dia).toBe('2026-12-04');
    expect(r.contagensErradas).toEqual([]);
    expect(r.amostra).toMatchObject({ conferidos: 6, iguais: 6, mudaram: 0, divergentes: [] });
    const leads = banco.conferencias.find((l) => l.colecao === `${D}/stronix_leads`);
    expect(leads).toMatchObject({ dia: '2026-12-04', tenant_id: 't1', medida: 'documentos', firestore: 2, espelho: 2 });
    expect(banco.conferencias.at(-1)).toMatchObject({ colecao: '*', medida: 'amostra', firestore: 6, espelho: 6 });
  });

  it('acusa o documento com dados diferentes', async () => {
    const docs = base();
    const banco = await copiado(docs);
    docs[`${D}/stronix_leads/a`] = { nome: 'Outro' };
    const r = await conferir({ fs: fsFalso(docs), banco, agora });
    expect(r.amostra.divergentes).toEqual([`${D}/stronix_leads/a`]);
    expect(r.amostra.iguais).toBe(5);
  });

  it('acusa a contagem errada quando o documento sumiu do Firestore', async () => {
    const docs = base();
    const banco = await copiado(docs);
    delete docs[`${D}/stronix_leads/b`];
    const r = await conferir({ fs: fsFalso(docs), banco, agora });
    expect(r.contagensErradas).toEqual([`${D}/stronix_leads`]);
    expect(r.amostra.divergentes).toContain(`${D}/stronix_leads/b`);
  });

  it('pula o documento que mudou depois da cópia', async () => {
    const docs = base();
    const banco = await copiado(docs);
    const fs = fsFalso(docs);
    const ler = fs.lerDocumento;
    fs.lerDocumento = async (c) => ({ ...(await ler(c)), updateTime: '2026-12-04T07:00:00.000000Z' });
    const r = await conferir({ fs, banco, agora });
    expect(r.amostra).toMatchObject({ conferidos: 0, mudaram: 6 });
  });
});
