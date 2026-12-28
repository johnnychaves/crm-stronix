// O que o cartão do Pipeline da Gestão diz, com a cor da gravidade.
import { describe, it, expect } from 'vitest';
import { avisoDoCartao, detalheDoCartao, fraseDoQuadro, situacaoDoCartao, somaDosContratos, vencendoEm30 } from '../pipelineCartao.js';

const AGORA = new Date(2026, 11, 23, 10, 0); // quarta
const em = (dia, h = 9, min = 0) => new Date(2026, 11, dia, h, min);
const lead = (extra) => ({ id: 'l', name: 'Ana', status: 'Contato', nextFollowUp: null, ...extra });
const situacao = (extra) => { const s = situacaoDoCartao(lead(extra), AGORA); return [s.texto, s.tom]; };

describe('situação do cartão', () => {
  it('sem próximo passo pede atenção', () => {
    expect(situacao({})).toEqual(['Sem próximo passo', 'atencao']);
  });
  it('o atrasado é grave e diz há quanto tempo', () => {
    expect(situacao({ nextFollowUp: em(23, 9), nextFollowUpType: 'Mensagem' })).toEqual(['Mensagem atrasada, era às 09:00', 'grave']);
    expect(situacao({ nextFollowUp: em(22), nextFollowUpType: 'Ligação' })).toEqual(['Ligação atrasada desde ontem', 'grave']);
    expect(situacao({ nextFollowUp: em(20), nextFollowUpType: 'Visita' })).toEqual(['Visita atrasada há 3 dias', 'grave']);
  });
  it('o marcado diz o dia, e só o de hoje fica forte', () => {
    expect(situacao({ nextFollowUp: em(23, 15, 30), nextFollowUpType: 'Aula experimental' })).toEqual(['Aula hoje, 15:30', 'normal']);
    expect(situacao({ nextFollowUp: em(24) })).toEqual(['Mensagem amanhã, 09:00', 'apagado']);
    expect(situacao({ nextFollowUp: em(26) })).toEqual(['Mensagem sábado, 09:00', 'apagado']);
    expect(situacao({ nextFollowUp: em(30) })).toEqual(['Mensagem 30/12, 09:00', 'apagado']);
  });
  it('em Renovações conta dias do calendário: o que acaba hoje à noite vence hoje', () => {
    const r = (dia, h) => situacao({ _renewalCard: true, currentContractEndsAt: em(dia, h) });
    expect(r(23, 23)).toEqual(['Vence hoje', 'grave']);
    expect(r(24, 0)).toEqual(['Vence amanhã', 'grave']);
    expect(r(30, 0)).toEqual(['Vence em 7 dias', 'grave']);
    expect(r(31, 0)).toEqual(['Vence em 8 dias', 'atencao']);
    expect(situacao({ _renewalCard: true, currentContractEndsAt: new Date(2027, 1, 10) })).toEqual(['Vence em 49 dias', 'normal']);
  });
  it('a venda é verde e a perda diz o motivo sem cor', () => {
    expect(situacao({ status: 'Venda', convertedAt: em(23) })).toEqual(['Fechou hoje', 'tranquilo']);
    expect(situacao({ status: 'Venda', convertedAt: em(5) })).toEqual(['Fechou em 05/12', 'tranquilo']);
    expect(situacao({ status: 'Perda', lossReason: 'Preço' })).toEqual(['Preço', 'apagado']);
    expect(situacao({ status: 'Perda' })).toEqual(['Sem motivo', 'apagado']);
  });
});

describe('segunda linha', () => {
  it('o silêncio só aparece a partir de 4 dias', () => {
    expect(avisoDoCartao(lead(), null, AGORA)).toBe('Ninguém falou ainda');
    expect(avisoDoCartao(lead(), em(20, 9).getTime(), AGORA)).toBeNull();
    expect(avisoDoCartao(lead(), em(19, 9).getTime(), AGORA)).toBe('Sem contato há 4 dias');
    expect(avisoDoCartao(lead({ status: 'Perda' }), null, AGORA)).toBeNull();
  });
  it('em Renovações diz se o contato do marco foi feito', () => {
    const r = lead({ _renewalCard: true, _renewalDays: 30 });
    expect(avisoDoCartao(r, null, AGORA)).toBe('Aguardando contato');
    expect(avisoDoCartao({ ...r, renewalHandledCheckpoints: [30] }, null, AGORA)).toBe('Contato já feito');
  });
  it('a linha de baixo é a origem do lead ou o plano do cliente', () => {
    expect(detalheDoCartao(lead({ source: 'Instagram', dor: 'Emagrecer' }), false)).toBe('Instagram · Emagrecer');
    expect(detalheDoCartao(lead({ currentPlanName: 'Anual', source: 'Instagram' }), true)).toBe('Anual');
  });
});

describe('contas do quadro', () => {
  it('soma só o contrato que tem valor', () => {
    expect(somaDosContratos([{ currentContractValue: 100 }, { currentContractValue: null }, { currentContractValue: '50' }])).toBe(150);
  });
  it('a frase diz o total e a etapa mais cheia', () => {
    const p = [{ name: 'Contato', count: 2 }, { name: 'Agendado', count: 5 }];
    expect(fraseDoQuadro(p)).toBe('7 leads em aberto, mais em Agendado.');
    expect(fraseDoQuadro([{ name: 'Contato', count: 0 }])).toBe('Nenhum lead em aberto.');
    expect(fraseDoQuadro([{ name: 'Venceu', count: 1 }], { clientes: true })).toBe('1 cliente em aberto.');
    const vencendo = vencendoEm30([{ currentContractEndsAt: em(30) }, { currentContractEndsAt: new Date(2027, 2, 1) }], AGORA);
    expect(fraseDoQuadro(p, { clientes: true, vencendo })).toBe('7 clientes em aberto, 1 com o contrato vencendo em até 30 dias.');
  });
});
