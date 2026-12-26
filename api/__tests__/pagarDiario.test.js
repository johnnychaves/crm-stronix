import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// As contas que se repetem, lançadas pela tarefa da manhã (api/_pagarDiario.js),
// com o Firestore trocado pelo banco em memória.
const ctx = vi.hoisted(() => ({ banco: null }));
vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, verifyRequest: async () => null };
});

const { COLECOES_DO_PAGAR, pagarDoDia } = await import('../_pagarDiario.js');

const ACAD = 'acad1';
const AGORA = new Date('2027-01-12T08:10:00Z');
const caminho = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const conta = (id) => ctx.banco.ler(caminho(COLECOES_DO_PAGAR.contas, id));
const modelo = (id) => ctx.banco.ler(caminho(COLECOES_DO_PAGAR.recorrentes, id));
const semear = (id, extra = {}) => ctx.banco.semear(caminho(COLECOES_DO_PAGAR.recorrentes, id), {
  tenantId: ACAD, descricao: 'Aluguel', fornecedorId: 'f1', fornecedorNome: 'Imobiliária', categoriaId: 'ocupacao', valorCentavos: 980000,
  estimado: false, dia: 31, inicio: '2026-11', fim: null, pix: null, obs: null, ativo: true, geradoAte: '2027-01', ...extra,
});

beforeEach(() => ctx.banco.limpar());

describe('pagarDoDia', () => {
  it('lança o mês seguinte uma vez só, no nome Sistema', async () => {
    semear('m1');
    expect(await pagarDoDia(ACAD, AGORA)).toEqual({ lancadas: 1 });
    expect(conta('rec-m1-2027-02')).toMatchObject({
      tenantId: ACAD, vencimento: '2027-02-28', competencia: '2027-02', status: 'aberto', recorrenciaId: 'm1', origem: 'recorrencia', criadoPorId: null, criadoPorNome: 'Sistema',
    });
    expect(modelo('m1').geradoAte).toBe('2027-02');
    expect(await pagarDoDia(ACAD, AGORA)).toEqual({ lancadas: 0 });
  });

  it('a conta que já existe não é regravada, e o mês que faltava nasce', async () => {
    semear('m1', { geradoAte: '2026-12' });
    ctx.banco.semear(caminho(COLECOES_DO_PAGAR.contas, 'rec-m1-2027-01'), { status: 'cancelado' });
    expect(await pagarDoDia(ACAD, AGORA)).toEqual({ lancadas: 1 });
    expect(conta('rec-m1-2027-01')).toEqual({ status: 'cancelado' });
    expect(conta('rec-m1-2027-02').valorCentavos).toBe(980000);
  });

  it('a desligada e a que passou do último mês não lançam nada', async () => {
    semear('m1', { ativo: false });
    semear('m2', { fim: '2027-01' });
    expect(await pagarDoDia(ACAD, AGORA)).toEqual({ lancadas: 0 });
  });

  it('o modelo que dá erro é avisado, e os outros seguem', async () => {
    semear('m1');
    semear('m2');
    const real = ctx.banco.adminDb.runTransaction;
    const vez = vi.spyOn(ctx.banco.adminDb, 'runTransaction').mockRejectedValueOnce(new Error('caiu')).mockImplementation(real);
    const avisar = vi.fn();
    expect(await pagarDoDia(ACAD, AGORA, avisar)).toEqual({ lancadas: 1 });
    expect(avisar).toHaveBeenCalledTimes(1);
    vez.mockRestore();
  });

  it('as coleções são as mesmas do app', () => {
    const app = readFileSync(new URL('../../src/lib/firebase.js', import.meta.url), 'utf8');
    expect(app).toContain(`CONTAS_PAGAR_PATH = '${COLECOES_DO_PAGAR.contas}'`);
    expect(app).toContain(`PAGAR_RECORRENTES_PATH = '${COLECOES_DO_PAGAR.recorrentes}'`);
  });
});
