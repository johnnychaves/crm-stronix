import { describe, it, expect } from 'vitest';
import {
  ESTADO_CATRACA, FUNCIONAMENTO_PADRAO, lerConfigDaCatraca, funcionamentoDe, dentroDoFuncionamento,
  catracaEstado, avisoDaCatraca, contagemDoDia, textoDoConflito, MOTIVO_CONFLITO,
} from '../catracaIntegration.js';

// Segunda 30/11/2026, meio-dia em Brasília, é 15h em UTC.
const SEG_12H = new Date('2026-11-30T15:00:00Z');
const SEG_23H = new Date('2026-12-01T02:00:00Z');
const DOM_12H = new Date('2026-11-29T15:00:00Z');
const visto = (min, base = SEG_12H) => new Date(base.getTime() - min * 60000);
const integ = (extra = {}) => ({ keyHash: 'h', lastSeenAt: visto(2), ...extra });

describe('lerConfigDaCatraca', () => {
  it('aceita a chave da foto facial e o horário, ordenando os dias', () => {
    expect(lerConfigDaCatraca({ usarFotoFacial: false })).toEqual({ usarFotoFacial: false });
    expect(lerConfigDaCatraca({ funcionamento: { dias: [6, 1, 2], de: '06:00', ate: '22:30' } }))
      .toEqual({ funcionamento: { dias: [1, 2, 6], de: '06:00', ate: '22:30' } });
  });

  it('recusa campo fora do formato e corpo sem nada a gravar', () => {
    expect(lerConfigDaCatraca({})).toBeNull();
    expect(lerConfigDaCatraca({ usarFotoFacial: 'sim' })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [], de: '06:00', ate: '22:00' } })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [1, 1], de: '06:00', ate: '22:00' } })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [7], de: '06:00', ate: '22:00' } })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [1], de: '6:00', ate: '22:00' } })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [1], de: '22:00', ate: '06:00' } })).toBeNull();
  });
});

describe('horário de funcionamento', () => {
  it('sem configuração vale segunda a sábado, das 6h às 22h', () => {
    expect(funcionamentoDe({})).toEqual(FUNCIONAMENTO_PADRAO);
    expect(funcionamentoDe({ funcionamento: { dias: [1], de: '08:00', ate: '12:00' } })).toEqual({ dias: [1], de: '08:00', ate: '12:00' });
  });

  it('conta o dia e a hora de Brasília', () => {
    const f = FUNCIONAMENTO_PADRAO;
    expect(dentroDoFuncionamento(SEG_12H, f)).toBe(true);
    expect(dentroDoFuncionamento(SEG_23H, f)).toBe(false);
    expect(dentroDoFuncionamento(DOM_12H, f)).toBe(false);
  });
});

describe('catracaEstado', () => {
  it('sem chave, revogada e aguardando o programa', () => {
    expect(catracaEstado(null, SEG_12H)).toBe(ESTADO_CATRACA.SEM_CHAVE);
    expect(catracaEstado({ keyHash: 'h', revokedAt: new Date() }, SEG_12H)).toBe(ESTADO_CATRACA.REVOGADA);
    expect(catracaEstado({ keyHash: 'h' }, SEG_12H)).toBe(ESTADO_CATRACA.AGUARDANDO);
  });

  it('conectada com sinal recente, e sem sinal passando de 15 minutos dentro do horário', () => {
    expect(catracaEstado(integ(), SEG_12H)).toBe(ESTADO_CATRACA.CONECTADA);
    expect(catracaEstado(integ({ lastSeenAt: visto(16) }), SEG_12H)).toBe(ESTADO_CATRACA.SEM_SINAL);
  });

  it('fora do horário, o silêncio não é problema', () => {
    expect(catracaEstado(integ({ lastSeenAt: visto(300, SEG_23H) }), SEG_23H)).toBe(ESTADO_CATRACA.CONECTADA);
    expect(catracaEstado(integ({ lastSeenAt: visto(300, DOM_12H) }), DOM_12H)).toBe(ESTADO_CATRACA.CONECTADA);
  });

  it('formato não entendido ganha do resto, e o Timestamp do Firestore também serve', () => {
    expect(catracaEstado(integ({ formatChanged: true }), SEG_12H)).toBe(ESTADO_CATRACA.FORMATO);
    expect(catracaEstado(integ({ lastSeenAt: { toDate: () => visto(1) } }), SEG_12H)).toBe(ESTADO_CATRACA.CONECTADA);
  });
});

describe('avisoDaCatraca', () => {
  it('só avisa sem sinal e formato, com id por dia', () => {
    expect(avisoDaCatraca({ integracao: integ(), agora: SEG_12H })).toBeNull();
    expect(avisoDaCatraca({ integracao: null, agora: SEG_12H })).toBeNull();
    const sem = avisoDaCatraca({ integracao: integ({ lastSeenAt: visto(20) }), agora: SEG_12H });
    expect(sem).toMatchObject({ id: 'catraca-sem-sinal:2026-11-30', titulo: 'A catraca parou de enviar presenças', subtitulo: 'Sem sinal há 20 min.' });
    const horas = avisoDaCatraca({ integracao: integ({ lastSeenAt: visto(150) }), agora: SEG_12H });
    expect(horas.subtitulo).toBe('Sem sinal há 2 h.');
    const formato = avisoDaCatraca({ integracao: integ({ formatChanged: true }), agora: SEG_12H });
    expect(formato.id).toBe('catraca-formato:2026-11-30');
    expect(formato.titulo).toMatch(/não entendeu/);
  });
});

describe('contagemDoDia', () => {
  it('lê o dia pedido e completa o que falta com zero', () => {
    const integracao = { contagens: { '2026-11-30': { pessoas: 12, semVinculo: 3 } } };
    expect(contagemDoDia(integracao, '2026-11-30')).toEqual({ pessoas: 12, semVinculo: 3, fotosGravadas: 0, fotosPuladas: 0 });
    expect(contagemDoDia(integracao, '2026-11-29')).toEqual({ pessoas: 0, semVinculo: 0, fotosGravadas: 0, fotosPuladas: 0 });
    expect(contagemDoDia(null, '2026-11-30').pessoas).toBe(0);
  });
});

describe('textoDoConflito', () => {
  it('diz onde acertar cada conflito, e sem motivo não aponta lado nenhum', () => {
    expect(textoDoConflito(MOTIVO_CONFLITO.CPF_NA_NEXTFIT)).toBe('Este CPF está em mais de um cadastro com contrato na Next Fit.');
    expect(textoDoConflito(MOTIVO_CONFLITO.CPF_NOS_ALUNOS)).toBe('Há mais de um aluno aqui com este CPF.');
    expect(textoDoConflito(MOTIVO_CONFLITO.NOME)).toBe('O nome combina com mais de um cadastro.');
    expect(textoDoConflito(undefined)).toBe('Mais de um cadastro combina.');
  });
});
