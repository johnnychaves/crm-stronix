import { describe, it, expect } from 'vitest';
import {
  cnpjValido,
  configNotaFiscal,
  faltaParaEmitir,
  problemaDaNota,
  patchDaNota,
  lerCodigoDigitado,
  cnpjTexto,
  codigoTributacaoTexto,
  MUNICIPIO_PADRAO,
  DESCRICAO_PADRAO,
  REPASSE_PADRAO,
} from '../notaFiscal/config.js';

const CNPJ_OK = '11222333000181';

describe('cnpjValido', () => {
  it('aceita CNPJ com os dígitos certos, com ou sem pontuação', () => {
    expect(cnpjValido(CNPJ_OK)).toBe(true);
    expect(cnpjValido('11.222.333/0001-81')).toBe(true);
  });
  it('recusa dígito errado, tamanho errado e números repetidos', () => {
    expect(cnpjValido('11222333000182')).toBe(false);
    expect(cnpjValido('1122233300018')).toBe(false);
    expect(cnpjValido('00000000000000')).toBe(false);
    expect(cnpjValido(null)).toBe(false);
  });
});

describe('configNotaFiscal', () => {
  it('o dia em que ligou e o Simples só valem no formato certo', () => {
    const ler = (notaFiscal) => configNotaFiscal({ notaFiscal });
    expect(ler({ desde: '2026-12-22', opcaoSimples: 2, regimeSimples: 3, percentualSimples: 8.456 }))
      .toMatchObject({ desde: '2026-12-22', opcaoSimples: 2, regimeSimples: 3, percentualSimples: 8.46 });
    expect(ler({ desde: '22/12/2026', opcaoSimples: 9, regimeSimples: '2', percentualSimples: 120 }))
      .toMatchObject({ desde: null, opcaoSimples: 3, regimeSimples: 1, percentualSimples: null });
  });
  it('sem nada gravado: desligada, Porto Alegre, texto e repasse padrão', () => {
    expect(configNotaFiscal(undefined)).toEqual({
      ligada: false,
      desde: null,
      opcaoSimples: 3,
      regimeSimples: 1,
      percentualSimples: null,
      cnpj: null,
      inscricaoMunicipal: null,
      codigoMunicipio: MUNICIPIO_PADRAO,
      codigoTributacao: null,
      codigoNbs: null,
      descricao: DESCRICAO_PADRAO,
      comAcrescimo: false,
      avulsas: false,
      formas: { Pix: 'auto', Dinheiro: 'auto', 'Cartão de débito': 'auto', 'Cartão de crédito': 'auto', Boleto: 'auto', Transferência: 'auto' },
      repasse: { ...REPASSE_PADRAO },
    });
  });
  it('lê o que foi gravado', () => {
    const cfg = configNotaFiscal({
      multaPercent: 2,
      notaFiscal: {
        ligada: true,
        cnpj: CNPJ_OK,
        inscricaoMunicipal: '12345',
        codigoTributacao: '060401',
        codigoNbs: '123456789',
        descricao: '  Mensalidade {plano}  ',
        comAcrescimo: false,
        avulsas: true,
        repasse: { primeiroDias: 2, intervaloDias: 31 },
      },
    });
    expect(cfg).toMatchObject({
      ligada: true,
      cnpj: CNPJ_OK,
      inscricaoMunicipal: '12345',
      codigoTributacao: '060401',
      codigoNbs: '123456789',
      descricao: 'Mensalidade {plano}',
      comAcrescimo: false,
      avulsas: true,
      repasse: { primeiroDias: 2, intervaloDias: 31 },
    });
  });
  it('valor fora do formato cai no padrão: CNPJ inválido, código curto, repasse fora do limite', () => {
    const cfg = configNotaFiscal({
      notaFiscal: {
        ligada: 'sim',
        cnpj: '11222333000182',
        codigoTributacao: '0604',
        codigoMunicipio: '123',
        repasse: { primeiroDias: 90, intervaloDias: 0 },
      },
    });
    expect(cfg.ligada).toBe(false);
    expect(cfg.cnpj).toBe(null);
    expect(cfg.codigoTributacao).toBe(null);
    expect(cfg.codigoMunicipio).toBe(MUNICIPIO_PADRAO);
    expect(cfg.repasse).toEqual(REPASSE_PADRAO);
  });
});

describe('faltaParaEmitir', () => {
  it('lista o CNPJ, o código do serviço e o NBS que faltam', () => {
    expect(faltaParaEmitir(configNotaFiscal({}))).toEqual(['CNPJ da academia', 'inscrição municipal', 'código do serviço', 'código NBS']);
    expect(faltaParaEmitir(configNotaFiscal({ notaFiscal: { cnpj: CNPJ_OK, codigoTributacao: '060401' } }))).toEqual(['inscrição municipal', 'código NBS']);
    expect(faltaParaEmitir(configNotaFiscal({ notaFiscal: { cnpj: CNPJ_OK, inscricaoMunicipal: '27614921', codigoTributacao: '060401', codigoNbs: '126023000' } }))).toEqual([]);
  });
});

describe('problemaDaNota', () => {
  it('aceita os valores certos', () => {
    expect(problemaDaNota('cnpj', CNPJ_OK)).toBe('');
    expect(problemaDaNota('codigoTributacao', '060401')).toBe('');
    expect(problemaDaNota('codigoNbs', null)).toBe('');
    expect(problemaDaNota('percentualSimples', 6.5)).toBe('');
    expect(problemaDaNota('percentualSimples', null)).toBe('');
    expect(problemaDaNota('descricao', 'Mensalidade {plano}')).toBe('');
    expect(problemaDaNota('comAcrescimo', false)).toBe('');
    expect(problemaDaNota('repasse.primeiroDias', 0)).toBe('');
    expect(problemaDaNota('repasse.intervaloDias', 60)).toBe('');
  });
  it('explica o que está errado', () => {
    expect(problemaDaNota('cnpj', '1122233300018')).toBe('Confira o CNPJ: são 14 números.');
    expect(problemaDaNota('cnpj', '11222333000182')).toBe('Esse CNPJ não existe. Confira os números.');
    expect(problemaDaNota('codigoTributacao', '06.04.01')).toBe('O código do serviço tem 6 números, como 06.04.01.');
    expect(problemaDaNota('codigoMunicipio', null)).toBe('O código do município no IBGE tem 7 números.');
    expect(problemaDaNota('descricao', '   ')).toBe('Escreva o texto da nota.');
    expect(problemaDaNota('descricao', 'x'.repeat(301))).toBe('Use até 300 letras.');
    expect(problemaDaNota('avulsas', 'sim')).toBe('Valor inválido.');
    expect(problemaDaNota('repasse.intervaloDias', 0)).toBe('Use um número inteiro de 1 a 60 dias.');
    expect(problemaDaNota('repasse.primeiroDias', 1.5)).toBe('Use um número inteiro de 0 a 60 dias.');
    for (const v of [0, 100, Number.NaN, '6']) expect(problemaDaNota('percentualSimples', v), String(v)).toBe('Use um percentual maior que 0 e menor que 100.');
    expect(problemaDaNota('ligada', true)).toBe('Campo desconhecido.');
  });
});

describe('patchDaNota', () => {
  it('monta o mapa dentro de notaFiscal, para o merge não apagar os outros campos', () => {
    expect(patchDaNota('cnpj', CNPJ_OK)).toEqual({ notaFiscal: { cnpj: CNPJ_OK } });
    expect(patchDaNota('descricao', '  Texto  ')).toEqual({ notaFiscal: { descricao: 'Texto' } });
    expect(patchDaNota('repasse.primeiroDias', 2)).toEqual({ notaFiscal: { repasse: { primeiroDias: 2 } } });
    expect(patchDaNota('codigoNbs', null)).toEqual({ notaFiscal: { codigoNbs: null } });
  });
});

describe('textos', () => {
  it('lê só os números do que foi digitado', () => {
    expect(lerCodigoDigitado('06.04.01')).toBe('060401');
    expect(lerCodigoDigitado('  ')).toBe(null);
  });
  it('mostra CNPJ e código do serviço com a pontuação', () => {
    expect(cnpjTexto(CNPJ_OK)).toBe('11.222.333/0001-81');
    expect(codigoTributacaoTexto('060401')).toBe('06.04.01');
  });
});

describe('nota por forma de pagamento', () => {
  it('a lista de formas é a mesma do Receber', async () => {
    const { FORMAS } = await import('../financeiro/titulos.js');
    const { FORMAS_DA_NOTA } = await import('../notaFiscal/config.js');
    expect([...FORMAS_DA_NOTA]).toEqual([...FORMAS]);
  });
  it('lê o modo de cada forma; o desconhecido e o que falta são automáticos', () => {
    const cfg = configNotaFiscal({ notaFiscal: { formas: { Dinheiro: 'nao', Pix: 'manual', Boleto: 'talvez', Cheque: 'nao' } } });
    expect(cfg.formas).toEqual({ Pix: 'manual', Dinheiro: 'nao', 'Cartão de débito': 'auto', 'Cartão de crédito': 'auto', Boleto: 'auto', Transferência: 'auto' });
  });
  it('grava uma forma por vez e recusa modo desconhecido', () => {
    expect(problemaDaNota('formas.Dinheiro', 'nao')).toBe('');
    expect(problemaDaNota('formas.Dinheiro', 'nunca')).toBe('Valor inválido.');
    expect(problemaDaNota('formas.Cheque', 'nao')).toBe('Campo desconhecido.');
    expect(patchDaNota('formas.Cartão de crédito', 'manual')).toEqual({ notaFiscal: { formas: { 'Cartão de crédito': 'manual' } } });
  });
});
