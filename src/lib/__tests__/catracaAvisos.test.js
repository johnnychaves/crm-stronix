import { describe, it, expect } from 'vitest';
import { AVISOS_PADRAO, avisosDe, avisosDoAluno, lerAvisos, situacaoDoAluno } from '../catracaAvisos.js';

// Segunda, 14/12/2026, 10h em Brasília.
const AGORA = new Date('2026-12-14T13:00:00Z');
const HOJE = '2026-12-14';
const dia = (iso) => new Date(`${iso}T15:00:00Z`);

const ativo = { currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-06-01'), currentContractEndsAt: dia('2027-06-01') };
const vencidoEm = (iso) => ({ currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-01-01'), currentContractEndsAt: dia(iso) });

const tipos = (lista) => lista.map((a) => a.tipo);

describe('avisosDe', () => {
  it('sem nada gravado, vale o padrão', () => {
    expect(avisosDe(null)).toEqual({
      vencido: { ligado: true, dias: 0 }, trancado: { ligado: true }, semContrato: { ligado: true }, parcela: { ligado: true, dias: 5 },
    });
  });
  it('o que está fora do formato volta ao padrão, campo a campo', () => {
    const a = avisosDe({ avisos: { vencido: { ligado: false, dias: 999 }, parcela: { ligado: 'sim', dias: 3 } } });
    expect(a.vencido).toEqual({ ligado: false, dias: AVISOS_PADRAO.vencido.dias });
    expect(a.parcela).toEqual({ ligado: true, dias: 3 });
  });
});

describe('lerAvisos', () => {
  const bom = { vencido: { ligado: true, dias: 3 }, trancado: { ligado: false }, semContrato: { ligado: true }, parcela: { ligado: true, dias: 10 } };
  it('aceita os quatro avisos e devolve só as chaves certas', () => {
    expect(lerAvisos({ ...bom, trancado: { ligado: false, dias: 4 } })).toEqual(bom);
  });
  it('recusa aviso faltando, chave a mais, dias fora de 0 a 90 e ligado que não é sim ou não', () => {
    const { parcela, ...sem } = bom;
    expect(parcela).toBeTruthy();
    expect(lerAvisos(sem)).toBeNull();
    expect(lerAvisos({ ...bom, outro: { ligado: true } })).toBeNull();
    expect(lerAvisos({ ...bom, vencido: { ligado: true, dias: 91 } })).toBeNull();
    expect(lerAvisos({ ...bom, parcela: { ligado: true, dias: 1.5 } })).toBeNull();
    expect(lerAvisos({ ...bom, trancado: { ligado: 1 } })).toBeNull();
    expect(lerAvisos(null)).toBeNull();
  });
});

describe('avisosDoAluno', () => {
  const avisos = avisosDe(null);
  it('contrato valendo e parcelas em dia: nenhum aviso', () => {
    expect(avisosDoAluno({ lead: ativo, avisos, hoje: HOJE, agora: AGORA })).toEqual([]);
  });

  it('vencido avisa com a data do fim, depois dos dias de tolerância', () => {
    const lead = vencidoEm('2026-12-10');
    expect(avisosDoAluno({ lead, avisos, hoje: HOJE, agora: AGORA })).toEqual([{ tipo: 'vencido', texto: 'Contrato venceu em 10/12' }]);
    const tolerante = { ...avisos, vencido: { ligado: true, dias: 7 } };
    expect(avisosDoAluno({ lead, avisos: tolerante, hoje: HOJE, agora: AGORA })).toEqual([]);
    const desligado = { ...avisos, vencido: { ligado: false, dias: 0 } };
    expect(avisosDoAluno({ lead, avisos: desligado, hoje: HOJE, agora: AGORA })).toEqual([]);
  });

  it('trancado e sem contrato avisam quando ligados', () => {
    const trancado = { ...ativo, currentContractStatus: 'trancado' };
    expect(tipos(avisosDoAluno({ lead: trancado, avisos, hoje: HOJE, agora: AGORA }))).toEqual(['trancado']);
    expect(avisosDoAluno({ lead: {}, avisos, hoje: HOJE, agora: AGORA })).toEqual([{ tipo: 'semContrato', texto: 'Sem contrato' }]);
    const cancelado = { ...ativo, currentContractStatus: 'cancelado' };
    expect(avisosDoAluno({ lead: cancelado, avisos, hoje: HOJE, agora: AGORA })[0].texto).toBe('Contrato cancelado');
    const futuro = { currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-12-20'), currentContractEndsAt: dia('2027-06-20') };
    expect(avisosDoAluno({ lead: futuro, avisos, hoje: HOJE, agora: AGORA })[0].texto).toBe('Contrato só começa em 20/12');
    const semAviso = { ...avisos, trancado: { ligado: false }, semContrato: { ligado: false } };
    expect(avisosDoAluno({ lead: trancado, avisos: semAviso, hoje: HOJE, agora: AGORA })).toEqual([]);
  });

  it('parcela em atraso avisa só passados os dias de folga', () => {
    expect(avisosDoAluno({ lead: ativo, parcelaMaisAntiga: '2026-12-10', avisos, hoje: HOJE, agora: AGORA })).toEqual([]);
    expect(avisosDoAluno({ lead: ativo, parcelaMaisAntiga: '2026-12-08', avisos, hoje: HOJE, agora: AGORA }))
      .toEqual([{ tipo: 'parcela', texto: 'Parcela vencida há 6 dias' }]);
  });

  it('junta os avisos na ordem fixa', () => {
    const lead = vencidoEm('2026-11-30');
    expect(tipos(avisosDoAluno({ lead, parcelaMaisAntiga: '2026-11-01', avisos, hoje: HOJE, agora: AGORA }))).toEqual(['vencido', 'parcela']);
  });
});

describe('situacaoDoAluno', () => {
  it('é o status do contrato, ou sem-contrato', () => {
    expect(situacaoDoAluno(ativo, AGORA)).toBe('ativo');
    expect(situacaoDoAluno({}, AGORA)).toBe('sem-contrato');
  });
});
