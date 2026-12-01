import { describe, it, expect } from 'vitest';
import { diaEHora, hojeEmBrasilia, somarDias } from '../src/brasilia.js';
import { idDoCliente, lerBloco, lerTexto } from '../src/parser.js';
import { bloco, loop, linhaUserId } from './ajudantes.js';

// 1796029106 = 30/11/2026 08:58:26 UTC = 05:58:26 em Brasília.
const UTC_0558 = 1796029106;

describe('brasilia', () => {
  it('converte segundos UTC para o dia e a hora de Brasília', () => {
    expect(diaEHora(UTC_0558)).toEqual({ dia: '2026-11-30', hora: '05:58' });
    // 02:30 UTC do dia 1º ainda é dia 30 em Brasília.
    expect(diaEHora(Date.UTC(2026, 11, 1, 2, 30) / 1000)).toEqual({ dia: '2026-11-30', hora: '23:30' });
  });

  it('hoje e a conta de dias', () => {
    expect(hojeEmBrasilia(new Date('2026-12-01T02:00:00Z'))).toBe('2026-11-30');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('idDoCliente', () => {
  it('tira 10^29 do UserID, com BigInt', () => {
    expect(idDoCliente('100000000000000000000018726562')).toBe(18726562);
    expect(idDoCliente(' 100000000000000000000000000001 ')).toBe(1);
  });

  it('fora da faixa ou do formato é null', () => {
    expect(idDoCliente('100000000000000000000000000000')).toBeNull();
    expect(idDoCliente((10n ** 29n + 2147483648n).toString())).toBeNull();
    expect(idDoCliente('18726562')).toBeNull();
    expect(idDoCliente('abc')).toBeNull();
    expect(idDoCliente(undefined)).toBeNull();
  });
});

describe('lerBloco', () => {
  it('passagem: ErrorCode 0 e Status 1', () => {
    expect(lerBloco(bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 42 }))).toEqual([
      { entendido: true, passagem: { idCliente: 42, utc: UTC_0558 } },
    ]);
  });

  it('rosto reconhecido sem abrir (ErrorCode 96) é entendido e não é passagem', () => {
    expect(lerBloco(bloco({ quando: 'x', errorCode: 96, status: 0 }))).toEqual([{ entendido: true, passagem: null }]);
  });

  it('evento sem UserID (ErrorCode 16) é entendido e não é passagem', () => {
    expect(lerBloco(bloco({ quando: 'x', errorCode: 16, status: 0, userId: null }))).toEqual([{ entendido: true, passagem: null }]);
  });

  it('passagem com UserID fora do formato não é entendida', () => {
    expect(lerBloco(bloco({ quando: 'x', userId: 'abc' }))).toEqual([{ entendido: false }]);
  });

  it('um Status de dentro do ImageInfo não confunde: o JSON é lido pelo caminho Events[].Data', () => {
    const texto = bloco({ quando: 'x', status: 1 }).replace('"Type" : 0,', '"Status" : 0,\r\n                  "Type" : 0,');
    expect(lerBloco(texto)[0].passagem).not.toBeNull();
  });

  it('bloco cortado (JSON inválido) cai na leitura por expressão regular', () => {
    const cortado = bloco({ quando: 'x', idCliente: 7 }).split('"Index"')[0];
    expect(lerBloco(cortado)).toEqual([{ entendido: true, passagem: { idCliente: 7, utc: UTC_0558 } }]);
  });

  it('sem ErrorCode ou sem UTC não é entendido', () => {
    expect(lerBloco('{ "Events" : "mudou" }')).toEqual([{ entendido: false }]);
  });
});

describe('lerTexto', () => {
  const LOG = [
    loop('30/11/2026 05:58:22.001'),
    bloco({ quando: '30/11/2026 05:58:26.975', idCliente: 42 }),
    linhaUserId('30/11/2026 05:58:26.981', 42),
    loop('30/11/2026 05:58:27.876'),
    bloco({ quando: '30/11/2026 05:59:10.100', errorCode: 96, status: 0 }),
    loop('30/11/2026 05:59:12.000'),
  ].join('');

  it('acha as passagens e conta blocos e entendidos', () => {
    const r = lerTexto(LOG, { completo: true });
    expect(r.passagens).toEqual([{ idCliente: 42, utc: UTC_0558 }]);
    expect(r).toMatchObject({ blocos: 2, entendidos: 2, naoEntendidas: 0, consumido: LOG.length });
  });

  it('com o arquivo ainda sendo escrito, o último registro espera', () => {
    expect(lerTexto(LOG, { completo: false }).consumido).toBe(LOG.lastIndexOf('30/11/2026 05:59:12.000'));
  });

  it('o bloco que está no fim e ainda não terminou não é lido', () => {
    const aberto = LOG + bloco({ quando: '30/11/2026 06:00:00.000', idCliente: 43 }).slice(0, 300);
    const r = lerTexto(aberto, { completo: false });
    expect(r.passagens.map((p) => p.idCliente)).toEqual([42]);
    expect(r.consumido).toBe(aberto.lastIndexOf('30/11/2026 06:00:00.000'));
  });

  it('texto sem nenhuma linha datada só anda quando o arquivo terminou', () => {
    expect(lerTexto('lixo sem data', { completo: false }).consumido).toBe(0);
    expect(lerTexto('lixo sem data', { completo: true }).consumido).toBe(13);
  });
});
