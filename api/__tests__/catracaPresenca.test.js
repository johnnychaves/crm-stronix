import { describe, it, expect } from 'vitest';
import { lerPassagens, mesclarDia, planejarVolta, linhaDaVolta, mesclarResumo, resumoDosDocs, JANELA_DO_RESUMO } from '../_catracaPresenca.js';

const HOJE = '2026-11-30';
const p = (extra = {}) => ({ idCliente: 7, dia: '2026-11-29', hora: '07:04', ...extra });

describe('lerPassagens', () => {
  it('aceita passagens no formato e devolve só os três campos', () => {
    const r = lerPassagens({ passagens: [{ ...p(), lixo: 1 }] }, HOJE);
    expect(r).toEqual({ value: [p()], ignoradas: [] });
  });

  it('recusa o pedido só quando a lista não é array, está vazia ou passa de 500', () => {
    const recusa = (corpo) => lerPassagens(corpo, HOJE).refusal?.body?.field;
    expect(recusa({ passagens: [] })).toBe('passagens');
    expect(recusa({})).toBe('passagens');
    expect(recusa({ passagens: 'x' })).toBe('passagens');
    expect(recusa({ passagens: Array.from({ length: 501 }, () => p()) })).toBe('passagens');
  });

  it('pula o item fora do formato com o índice e o campo, e segue com os outros', () => {
    const ruins = [
      p({ idCliente: 0 }), p({ idCliente: 1.5 }), null,
      p({ dia: '2026-12-01' }), p({ dia: '2025-01-01' }), p({ dia: '2026-13-40' }),
      p({ hora: '7:04' }), p({ hora: '24:00' }),
    ];
    const r = lerPassagens({ passagens: [p({ idCliente: 1 }), ...ruins, p({ idCliente: 2 })] }, HOJE);
    expect(r.refusal).toBeUndefined();
    expect(r.value).toEqual([p({ idCliente: 1 }), p({ idCliente: 2 })]);
    expect(r.ignoradas).toEqual([
      { indice: 1, motivo: 'idCliente' }, { indice: 2, motivo: 'idCliente' }, { indice: 3, motivo: 'idCliente' },
      { indice: 4, motivo: 'dia' }, { indice: 5, motivo: 'dia' }, { indice: 6, motivo: 'dia' },
      { indice: 7, motivo: 'hora' }, { indice: 8, motivo: 'hora' },
    ]);
  });

  it('todos os itens ruins: lista vazia e todos ignorados, sem recusar', () => {
    const r = lerPassagens({ passagens: [p({ hora: 'x' })] }, HOJE);
    expect(r).toEqual({ value: [], ignoradas: [{ indice: 0, motivo: 'hora' }] });
  });

  it('hoje é aceito, e 400 dias atrás também', () => {
    expect(lerPassagens({ passagens: [p({ dia: HOJE })] }, HOJE).value).toHaveLength(1);
    expect(lerPassagens({ passagens: [p({ dia: '2025-10-26' })] }, HOJE).value).toHaveLength(1);
  });
});

describe('mesclarDia', () => {
  it('cria o mês com a catraca e a hora', () => {
    const { doc, mudou } = mesclarDia(null, { leadId: 'l1', dia: '2026-11-29', hora: '07:04' });
    expect(mudou).toBe(true);
    expect(doc).toEqual({ leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '07:04', horas: ['07:04'], origens: ['catraca'], modalidades: [] } } });
  });

  it('fica com a hora menor e soma a origem sem perder a agenda nem as modalidades', () => {
    const atual = { leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '09:00', origens: ['agenda'], modalidades: ['Funcional'] } } };
    const { doc, mudou } = mesclarDia(atual, { leadId: 'l1', dia: '2026-11-29', hora: '07:04' });
    expect(mudou).toBe(true);
    expect(doc.dias['2026-11-29']).toEqual({ hora: '07:04', horas: ['07:04', '09:00'], origens: ['agenda', 'catraca'], modalidades: ['Funcional'] });
  });

  it('a mesma passagem de novo não muda nada, e hora maior não troca a menor mas fica guardada', () => {
    const atual = { leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '07:04', origens: ['catraca'], modalidades: [] } } };
    expect(mesclarDia(atual, { leadId: 'l1', dia: '2026-11-29', hora: '07:04' }).mudou).toBe(false);
    const depois = mesclarDia(atual, { leadId: 'l1', dia: '2026-11-29', hora: '18:30' });
    // Bug: a segunda passagem do dia se perdia, e quem voltava para a aula da noite não aparecia.
    expect(depois.mudou).toBe(true);
    expect(depois.doc.dias['2026-11-29']).toMatchObject({ hora: '07:04', horas: ['07:04', '18:30'] });
    expect(mesclarDia(depois.doc, { leadId: 'l1', dia: '2026-11-29', hora: '18:30' }).mudou).toBe(false);
  });

  it('guarda os outros dias do mês', () => {
    const atual = { leadId: 'l1', mes: '2026-11', dias: { '2026-11-02': { hora: '08:00', origens: ['catraca'], modalidades: [] } } };
    const { doc } = mesclarDia(atual, { leadId: 'l1', dia: '2026-11-29', hora: '07:04' });
    expect(Object.keys(doc.dias)).toEqual(['2026-11-02', '2026-11-29']);
  });
});

describe('planejarVolta', () => {
  const estado = (extra = {}) => ({
    status: 'faltando', ultimaPresenca: '2026-11-13', inicioFalta: '2026-11-14', urgente: true,
    tarefa: { status: 'pendente', inicioFalta: '2026-11-14', marco: 14 }, ...extra,
  });

  it('fecha a volta no primeiro dia depois da última presença', () => {
    const v = planejarVolta({ estado: estado(), dias: ['2026-11-25', '2026-11-20'], hoje: HOJE });
    expect(v.voltouEm).toBe('2026-11-20');
    expect(v.inicioFalta).toBe('2026-11-14');
    expect(v.estado).toMatchObject({
      status: 'voltou', voltouEm: '2026-11-20', voltouEntre: null, ultimaPresenca: '2026-11-25', urgente: false, atualizadoPor: 'catraca',
    });
    expect(v.estado.tarefa.status).toBe('voltou');
  });

  it('não faz nada sem estado faltando, sem dia novo ou com dia futuro', () => {
    expect(planejarVolta({ estado: null, dias: ['2026-11-20'], hoje: HOJE })).toBeNull();
    expect(planejarVolta({ estado: estado({ status: 'voltou' }), dias: ['2026-11-20'], hoje: HOJE })).toBeNull();
    expect(planejarVolta({ estado: estado(), dias: ['2026-11-13', '2026-11-10'], hoje: HOJE })).toBeNull();
    expect(planejarVolta({ estado: estado(), dias: ['2026-12-02'], hoje: HOJE })).toBeNull();
    expect(planejarVolta({ estado: estado({ ultimaPresenca: null }), dias: ['2026-11-20'], hoje: HOJE })).toBeNull();
  });

  it('a tarefa já feita continua feita', () => {
    const v = planejarVolta({ estado: estado({ tarefa: { status: 'feita', inicioFalta: '2026-11-14' } }), dias: ['2026-11-20'], hoje: HOJE });
    expect(v.estado.tarefa.status).toBe('feita');
  });
});

describe('linhaDaVolta', () => {
  it('usa o id da importação, o tipo presence_return e a marca da catraca, sem autor', () => {
    const lead = { id: 'l1', name: 'Ana Teste', consultantId: 'c1', consultantAuthUid: 'u1' };
    const linha = linhaDaVolta({ lead, inicioFalta: '2026-11-14', voltouEm: '2026-11-20', carimbo: 'CARIMBO' });
    expect(linha.id).toBe('volta_l1_2026-11-14');
    expect(linha.dados).toMatchObject({
      leadId: 'l1', leadName: 'Ana Teste', type: 'presence_return', text: 'Voltou a treinar em 20/11',
      voltouEm: '2026-11-20', voltouEntre: null, inicioFalta: '2026-11-14', importacaoId: null, via: 'catraca',
      consultantName: null, actorId: null, actorAuthUid: null, leadConsultantId: 'c1', leadConsultantAuthUid: 'u1', createdAt: 'CARIMBO',
    });
  });
});

describe('mesclarResumo', () => {
  const pas = (dia, hora = '07:00') => ({ dia, hora });

  it('sem resumo, nasce do dia da passagem', () => {
    expect(mesclarResumo(null, [pas('2026-11-29', '07:04')])).toEqual({
      resumo: { ultimoDia: '2026-11-29', ultimaHora: '07:04', dias: ['2026-11-29'] }, mudou: true,
    });
  });

  it('dia novo vira o último e entra na lista', () => {
    const atual = { ultimoDia: '2026-11-29', ultimaHora: '07:04', dias: ['2026-11-29'] };
    expect(mesclarResumo(atual, [pas('2026-11-30', '18:40')]).resumo)
      .toEqual({ ultimoDia: '2026-11-30', ultimaHora: '18:40', dias: ['2026-11-29', '2026-11-30'] });
  });

  it('hora mais cedo no último dia troca a hora; mais tarde não muda nada', () => {
    const atual = { ultimoDia: '2026-11-30', ultimaHora: '18:40', dias: ['2026-11-30'] };
    expect(mesclarResumo(atual, [pas('2026-11-30', '06:10')]).resumo.ultimaHora).toBe('06:10');
    expect(mesclarResumo(atual, [pas('2026-11-30', '20:00')])).toEqual({ resumo: atual, mudou: false });
  });

  it('dia velho entra na lista sem trocar o último dia', () => {
    const atual = { ultimoDia: '2026-11-30', ultimaHora: '18:40', dias: ['2026-11-30'] };
    expect(mesclarResumo(atual, [pas('2026-11-20')]).resumo)
      .toEqual({ ultimoDia: '2026-11-30', ultimaHora: '18:40', dias: ['2026-11-20', '2026-11-30'] });
  });

  it('corta os dias com mais de 48 dias antes do último (as 6 semanas do risco e um dia)', () => {
    expect(JANELA_DO_RESUMO).toBe(49);
    const atual = { ultimoDia: '2026-11-01', ultimaHora: '07:00', dias: ['2026-10-01', '2026-11-01'] };
    expect(mesclarResumo(atual, [pas('2026-12-05')]).resumo.dias).toEqual(['2026-11-01', '2026-12-05']);
    expect(mesclarResumo(null, [pas('2026-12-05'), pas('2026-10-17'), pas('2026-10-18')]).resumo.dias).toEqual(['2026-10-18', '2026-12-05']);
  });

  it('reenviar as mesmas passagens não muda', () => {
    const { resumo } = mesclarResumo(null, [pas('2026-11-29'), pas('2026-11-30')]);
    expect(mesclarResumo(resumo, [pas('2026-11-29'), pas('2026-11-30')]).mudou).toBe(false);
  });

  it('resumo quebrado é tratado como ausente', () => {
    expect(mesclarResumo({ ultimoDia: 'x', dias: 'y' }, [pas('2026-11-29')]).resumo)
      .toEqual({ ultimoDia: '2026-11-29', ultimaHora: '07:00', dias: ['2026-11-29'] });
  });
});

describe('resumoDosDocs', () => {
  it('junta os dias de vários meses, com a hora menor de cada dia', () => {
    const docs = [
      { dias: { '2026-11-29': { hora: '09:00' }, '2026-11-30': { hora: '18:40' } } },
      { dias: { '2026-12-01': { hora: '07:10' } } },
    ];
    expect(resumoDosDocs(docs)).toEqual({ ultimoDia: '2026-12-01', ultimaHora: '07:10', dias: ['2026-11-29', '2026-11-30', '2026-12-01'] });
  });

  it('sem dia válido, devolve null', () => {
    expect(resumoDosDocs([{ dias: {} }, { dias: { lixo: { hora: '07:00' } } }])).toBeNull();
  });
});
