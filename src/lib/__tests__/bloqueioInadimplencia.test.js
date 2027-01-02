// O bloqueio por inadimplência da Gestão (Johnny, 24/12/2026): a conta, a folga,
// a liberação por alguns dias e onde ele trava.
import { describe, expect, it } from 'vitest';
import {
  bloqueioDoCliente, liberacaoDe, problemaDoLiberar, textoDoBloqueio, travaEm, vencidasPorCliente,
} from '../bloqueioInadimplencia.js';
import { configBloqueio, configFinanceiro, problemaDoCampo } from '../financeiro/config.js';
import { leParcelas } from '../financeiro/permissoes.js';

const HOJE = '2026-12-24';
const com = (over = {}) => ({ bloqueio: { ligado: true, dias: 5, recepcao: true, app: true, equipe: true, ...over } });
const t = (over) => ({ leadId: 'a', status: 'aberto', vencimento: '2026-12-15', valorCentavos: 10000, ...over });
const bloqueio = (over = {}) => bloqueioDoCliente({ maisAntiga: '2026-12-15', config: com(), hoje: HOJE, ...over });

describe('vencidasPorCliente', () => {
  it('junta só o que está em aberto e já venceu, com o vencimento mais antigo', () => {
    const mapa = vencidasPorCliente([
      t(), t({ vencimento: '2026-11-15', valorCentavos: 5000 }), t({ vencimento: HOJE }), t({ status: 'pago' }),
      t({ status: 'cancelado' }), t({ leadId: null }), t({ leadId: 'b', vencimento: '2027-01-10' }), t({ vencimento: null }),
    ], HOJE);
    expect([...mapa]).toEqual([['a', { maisAntiga: '2026-11-15', centavos: 15000, parcelas: 2 }]]);
    expect(vencidasPorCliente(null, HOJE).size).toBe(0);
  });
});

describe('bloqueioDoCliente', () => {
  it('nasce desligado: sem configuração ninguém é bloqueado', () => {
    expect(bloqueio({ config: null })).toBeNull();
    expect(bloqueio({ config: configFinanceiro(null) })).toBeNull();
    expect(bloqueio({ config: com({ ligado: false }) })).toBeNull();
  });

  it('bloqueia no dia seguinte ao fim da folga', () => {
    expect(bloqueio({ hoje: '2026-12-20' })).toBeNull();
    expect(bloqueio({ hoje: '2026-12-21' })).toMatchObject({ bloqueado: true, desde: '2026-12-21', atraso: 6 });
    expect(bloqueio()).toEqual({ bloqueado: true, desde: '2026-12-21', atraso: 9, vencimento: '2026-12-15', liberadoAte: null });
    expect(textoDoBloqueio(bloqueio())).toBe('Bloqueado: parcela vencida há 9 dias');
  });

  it('com folga zero, bloqueia no dia seguinte ao vencimento', () => {
    expect(bloqueio({ config: com({ dias: 0 }), hoje: '2026-12-15' })).toBeNull();
    expect(bloqueio({ config: com({ dias: 0 }), hoje: '2026-12-16' })).toMatchObject({ bloqueado: true, atraso: 1 });
  });

  it('a liberação vale até o dia dela, inclusive, e depois o bloqueio volta', () => {
    const lead = { bloqueioLiberado: { ate: HOJE } };
    expect(bloqueio({ lead })).toMatchObject({ bloqueado: false, liberadoAte: HOJE });
    expect(bloqueio({ lead, hoje: '2026-12-26' })).toMatchObject({ bloqueado: true, desde: '2026-12-25', liberadoAte: null });
    // Uma liberação antiga não muda o começo do bloqueio de uma parcela nova.
    expect(bloqueio({ lead: { bloqueioLiberado: { ate: '2026-10-01' } } })).toMatchObject({ bloqueado: true, desde: '2026-12-21' });
    expect(liberacaoDe({ bloqueioLiberado: { ate: 'x' } })).toBeNull();
  });

  it('trava só onde a academia ligou, e nunca quem está liberado', () => {
    const config = com({ app: false });
    expect(travaEm(bloqueio({ config }), 'recepcao', config)).toBe(true);
    expect(travaEm(bloqueio({ config }), 'app', config)).toBe(false);
    expect(travaEm(bloqueio({ lead: { bloqueioLiberado: { ate: HOJE } } }), 'recepcao', com())).toBe(false);
    expect(travaEm(null, 'recepcao', com())).toBe(false);
  });
});

describe('o pedido de liberar', () => {
  it('pede dia de hoje em diante, até 30 dias, e o motivo', () => {
    const p = (over) => problemaDoLiberar({ ate: '2026-12-27', motivo: 'Paga na sexta', hoje: HOJE, ...over });
    expect(p()).toBe('');
    expect(p({ ate: '' })).toMatch('até quando');
    expect(p({ ate: '2026-12-23' })).toMatch('hoje em diante');
    expect(p({ ate: '2027-01-23' })).toBe('');
    expect(p({ ate: '2027-01-24' })).toMatch('30 dias');
    expect(p({ motivo: '  ' })).toMatch('motivo');
    expect(p({ motivo: 'x'.repeat(201) })).toMatch('200');
  });
});

describe('a configuração', () => {
  it('o que vier torto cai no padrão, desligado', () => {
    const padrao = { ligado: false, dias: 5, recepcao: true, app: true, equipe: true };
    expect(configBloqueio(undefined)).toEqual(padrao);
    expect(configBloqueio({ ligado: 'sim', dias: 91, app: 'x' })).toEqual(padrao);
    expect(configBloqueio({ ligado: true, dias: 0, recepcao: false })).toEqual({ ...padrao, ligado: true, dias: 0, recepcao: false });
  });

  it('confere o campo antes de gravar', () => {
    expect(problemaDoCampo('bloqueio.dias', 90)).toBeFalsy();
    expect(problemaDoCampo('bloqueio.dias', 91)).toBeTruthy();
    expect(problemaDoCampo('bloqueio.ligado', 'sim')).toBeTruthy();
    expect(problemaDoCampo('bloqueio.ligado', true)).toBeFalsy();
  });
});

describe('leParcelas', () => {
  it('quem atende leads ou mexe no Financeiro lê; quem só dá aula não', () => {
    expect(leParcelas({ role: 'admin' })).toBe(true);
    expect(leParcelas({ role: 'consultant' })).toBe(true);
    expect(leParcelas({ role: 'professor', professorId: 'p' })).toBe(false);
    expect(leParcelas({ role: 'consultant', acesso: { perfilId: 'x', atende: false, permissoes: ['fin.receber'] } })).toBe(true);
    expect(leParcelas({ role: 'consultant', acesso: { perfilId: 'x', atende: false, permissoes: ['agenda.marcar'] } })).toBe(false);
  });
});
