// As contas da ficha e da aba Recorrentes (STRONIX Pay, plano com recorrência).
import { describe, it, expect } from 'vitest';
import { andamento, faixaDoEncerramento, fimDoPlanoTexto, passosDaRecusa, seloDoCartao, ultimasCobrancas } from '../pay/recorrencia.js';
import { contratosDaAba, fimDoMesQueVem, painelDosRecorrentes, resumoDaAtencao } from '../pay/recorrentesTela.js';

const HOJE = '2027-03-24';
const VISA = { bandeira: 'Visa', final: '4242', venceEm: '2029-08' };
const rec = (extra = {}) => ({ status: 'ativa', cartaoId: 'c', cartao: VISA, ...extra });
const contrato = (id, extra = {}) => ({ id, leadId: `l-${id}`, leadName: id, planName: 'Flow', status: 'ativo', consultantId: 'u1', consultantAuthUid: 'uid1', recorrenciaRegra: { renova: true }, recorrencia: rec(), ...extra });
const parcela = (contratoId, vencimento, extra = {}) => ({ id: `${contratoId}-${vencimento}`, contratoId, vencimento, rotulo: '2 de 12', status: 'aberto', valorCentavos: 10000, ...extra });

describe('a ficha', () => {
  it('conta as parcelas do contrato sem o restante nem a cancelada', () => {
    const titulos = [parcela('a', '2027-01-24', { status: 'pago' }), parcela('a', '2027-02-24', { status: 'pago', restanteId: 'x' }), parcela('a', '2027-03-01', { restanteDe: 'y' }), parcela('a', '2027-03-24'), parcela('a', '2027-04-24', { status: 'cancelado' }), parcela('b', '2027-03-24')];
    expect(andamento('a', titulos)).toEqual({ pagas: 2, total: 3 });
  });

  it('diz o que acontece no fim: renova, termina ou encerra no dia programado', () => {
    expect(fimDoPlanoTexto(contrato('a'), '2027-12-24')).toBe('Renova em 24/12/2027');
    expect(fimDoPlanoTexto(contrato('a', { recorrencia: rec({ renova: false }) }), '2027-12-24')).toBe('Termina em 24/12/2027');
    expect(fimDoPlanoTexto(contrato('a', { recorrencia: rec({ semRenovacao: 'plano' }) }), '2027-12-24')).toBe('Termina em 24/12/2027');
    expect(fimDoPlanoTexto(contrato('a', { recorrencia: rec({ saida: { ate: '2027-04-23' } }) }), '2027-12-24')).toBe('Encerra em 23/04/2027');
  });

  it('mostra as tentativas que faltam até Clientes bloqueados', () => {
    const passos = (n) => passosDaRecusa({ status: 'recusada', tentativa: { n, em: '2027-03-24', proximaEm: '2027-03-27' } }).map((p) => `${p.dia}: ${p.texto}`);
    expect(passos(1)).toEqual(['24/03: Recusada (1 de 3)', '27/03: Tenta de novo', '30/03: Última tentativa', 'Se não passar: Entra em Clientes bloqueados']);
    expect(passos(2)).toEqual(['24/03: Recusada (2 de 3)', '27/03: Última tentativa', 'Se não passar: Entra em Clientes bloqueados']);
    expect(passosDaRecusa({ status: 'bloqueada', tentativa: { n: 3, em: '2027-03-30', proximaEm: null } })).toEqual([]);
  });
});

describe('o cartão no Mais ações', () => {
  const com = (recorrencia) => ({ id: 'k1', status: 'ativo', recorrenciaRegra: { renova: true }, recorrencia });
  const cartao = { bandeira: 'Visa', final: '4242', venceEm: '2029-08' };
  it('a situação em uma palavra', () => {
    const selo = (r) => seloDoCartao(com(r), '2027-03-24').texto;
    expect(selo(null)).toBe('Sem cartão');
    expect(selo({ status: 'ativa', cartaoId: 'c', cartao })).toBe('Ativo');
    expect(selo({ status: 'recusada', cartaoId: 'c', cartao })).toBe('Recusado');
    expect(selo({ status: 'bloqueada', cartaoId: 'c', cartao })).toBe('Recusado');
    expect(selo({ status: 'ativa', cartaoId: 'c', cartao: { ...cartao, venceEm: '2027-02' } })).toBe('Vencido');
    expect(selo({ status: 'ativa', cartaoId: 'c', cartao: { ...cartao, venceEm: '2027-04' } })).toBe('A vencer');
  });
  it('só o que é cobrado no cartão entra nas últimas cobranças', () => {
    const pago = (id, porId, via) => ({ id, contratoId: 'k1', status: 'pago', vencimento: '2027-01-24', valorCentavos: 100, recebimento: { data: '2027-01-24', valorCentavos: 100, porId }, pagamentoLink: via ? { via } : null });
    const lista = ultimasCobrancas({ contrato: com({ status: 'ativa' }), titulos: [pago('a', 'stripe', 'cartao'), pago('b', 'stripe', null), pago('c', 'u1', null)] });
    expect(lista.map((c) => c.id)).toEqual(['a']);
  });
  it('a faixa do encerramento sai no contrato cancelado', () => {
    const c = com({ status: 'ativa', saida: { ate: '2027-04-23' } });
    expect(faixaDoEncerramento(c)).toContain('Encerra em 23/04/2027');
    expect(faixaDoEncerramento({ ...c, status: 'cancelado' })).toBeNull();
    expect(faixaDoEncerramento(com({ status: 'ativa' }))).toBeNull();
  });
});

describe('a aba Recorrentes', () => {
  it('lê as parcelas até o fim do mês que vem', () => {
    expect(fimDoMesQueVem('2027-01-31')).toBe('2027-02-28');
    expect(fimDoMesQueVem('2026-12-24')).toBe('2027-01-31');
  });

  it('só os contratos de recorrência que valem, no recorte de quem olha', () => {
    const lista = [contrato('a'), contrato('b', { consultantId: 'u2', consultantAuthUid: 'uid2' }), contrato('c', { status: 'cancelado' }), contrato('d', { recorrenciaRegra: null }), contrato('e', { teste: true }), contrato('f', { recorrencia: rec({ status: 'encerrada' }) })];
    const ids = (o) => contratosDaAba(lista, o).map((c) => c.id);
    expect(ids()).toEqual(['a', 'b']);
    expect(ids({ resp: ['u2'] })).toEqual(['b']);
    expect(ids({ dono: 'uid1' })).toEqual(['a']);
  });

  it('soma o mês que vem, separa quem pede atenção e lista os próximos 7 dias', () => {
    const contratos = [
      contrato('emDia'),
      contrato('vencendo', { recorrencia: rec({ cartao: { ...VISA, venceEm: '2027-04' } }) }),
      contrato('semCartao', { recorrencia: { status: 'aguardando', linkAte: '2027-03-20' } }),
      contrato('recusado', { recorrencia: rec({ status: 'recusada', tentativa: { tituloId: 'recusado-2027-03-24', n: 1, em: HOJE, proximaEm: '2027-03-27', motivo: 'Sem limite no cartão' } }) }),
      contrato('bloqueado', { recorrencia: rec({ status: 'bloqueada', bloqueadaEm: '2027-03-20' }) }),
      contrato('saindo', { recorrencia: rec({ saida: { ate: '2027-04-10' } }) }),
      contrato('trancado', { status: 'trancado' }),
    ];
    const titulos = [
      parcela('emDia', '2027-03-28'), parcela('emDia', '2027-04-28'),
      parcela('vencendo', '2027-04-05', { valorCentavos: 20000 }),
      parcela('recusado', '2027-03-24'), parcela('semCartao', '2027-04-01'),
      parcela('bloqueado', '2027-04-02'),
      parcela('saindo', '2027-04-09', { valorCentavos: 5000 }), parcela('saindo', '2027-04-20'),
      parcela('trancado', '2027-03-25'),
    ];
    const p = painelDosRecorrentes({ contratos, titulos, hoje: HOJE });
    expect(p.ligados).toBe(4); // em dia, vencendo, recusado e de saída
    expect(p.previsto).toEqual({ mes: 'abril', centavos: 35000, qtd: 3 });
    expect(p.atencao.map((a) => a.contrato.id)).toEqual(['bloqueado', 'recusado', 'semCartao', 'vencendo']);
    expect(p.atencao[1].texto).toBe('Sem limite no cartão. Tenta de novo em 27/03');
    expect(p.atencao[2].texto).toBe('O link venceu em 20/03');
    expect(p.proximos.map((x) => `${x.contrato.id} ${x.dia}`)).toEqual(['recusado 2027-03-27', 'emDia 2027-03-28']);
    expect(resumoDaAtencao(p.atencao)).toBe('1 bloqueado, 1 recusado, 1 sem cartão, 1 cartão vencendo');
    expect(resumoDaAtencao([])).toBe('Tudo em ordem');
  });
});
