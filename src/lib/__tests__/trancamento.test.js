// As contas puras do trancamento com data de volta (spec
// 2026-12-04-trancamento): a ordem das conferências, a volta com data ou até o
// limite, o adiamento das parcelas e o ajuste na volta, o contato do dia da
// volta, e os textos do card.
import { describe, it, expect } from 'vitest';
import {
  VOLTA, parcelasVencidas, parcelasParaAdiar, trocasDasParcelas, ajusteDoAdiamento,
  planoDoTrancamento, planoDaVolta, contatoDaVolta, ehContatoDaVolta, contatoMovido, contatoLimpo,
  voltaFrase, montarTrancamento, montarReativacao, montarDesfazer, montarVoltaMudada, montarDesmarcar,
  iniciarMarcado, contagemDaVolta, faixaDoMarcado, NOTA_DA_VOLTA,
} from '../trancamento.js';
import { contractEventOf } from '../timeline.js';

const D = (y, m, d, hh = 0) => new Date(y, m - 1, d, hh);
const HOJE = '2026-12-10';
const AGORA = D(2026, 12, 10, 15);
const regra = { permite: true, maxDias: 90, maxVezes: 2 };
const contrato = (extra) => ({
  id: 'k1', planName: 'Clube+ Start', status: 'ativo', trancamentoRegra: regra,
  startsAt: D(2026, 1, 10), endsAt: D(2027, 1, 10), ...extra,
});
const lead = { id: 'l1', currentContractId: 'k1', currentPlanName: 'Clube+ Start' };
const titulo = (id, vencimento, extra) => ({ id, contratoId: 'k1', status: 'aberto', vencimento, valorCentavos: 10900, ...extra });
const plano = (extra) => planoDoTrancamento({ contrato: contrato(), trancaDia: HOJE, hojeDia: HOJE, agora: AGORA, ...extra });

describe('parcelas', () => {
  const lista = [
    titulo('a', '2026-12-01'), titulo('b', '2026-12-10'), titulo('c', '2027-01-10'),
    titulo('d', '2026-11-01', { status: 'pago' }), titulo('e', '2026-12-20', { contratoId: 'outro' }),
  ];
  it('vencida é a em aberto antes de hoje, de qualquer contrato', () => {
    expect(parcelasVencidas(lista, HOJE).map((t) => t.id)).toEqual(['a']);
  });
  it('adia só as em aberto do contrato a partir do dia do trancamento', () => {
    expect(parcelasParaAdiar(lista, 'k1', HOJE).map((t) => t.id)).toEqual(['b', 'c']);
  });
  it('a troca anda os dias e guarda o vencimento de antes', () => {
    expect(trocasDasParcelas(lista, ['b', 'd'], 30)).toEqual([{ id: 'b', de: '2026-12-10', para: '2027-01-09', trocasVencimento: [] }]);
    expect(trocasDasParcelas(lista, ['b'], 0)).toEqual([]);
  });
  it('o ajuste da volta é a diferença entre os dias parados e os adiados', () => {
    const adiadas = [titulo('b', '2027-01-09'), titulo('c', '2027-02-09')];
    const ad = { dias: 30, ids: ['b', 'c'] };
    expect(ajusteDoAdiamento(ad, adiadas, 20).map((t) => t.para)).toEqual(['2026-12-30', '2027-01-30']);
    expect(ajusteDoAdiamento(ad, adiadas, 0).map((t) => t.para)).toEqual(['2026-12-10', '2027-01-10']);
    expect(ajusteDoAdiamento(ad, adiadas, 30)).toEqual([]);
    expect(ajusteDoAdiamento(null, adiadas, 10)).toEqual([]);
  });
});

describe('planoDoTrancamento', () => {
  it('a parcela vencida vem antes de tudo e barra até quem passa do limite', () => {
    const p = plano({ titulos: [titulo('a', '2026-12-01')], podePassar: true, motivoAcima: 'x', nome: 'Ana' });
    expect(p.problema).toBe('Ana tem 1 parcela vencida e só pode trancar em dia.');
    expect(p.liberavel).toBe(false);
    expect(p.vencidas).toHaveLength(1);
  });
  it('parcela em aberto em dia não barra; a leitura que falhou barra', () => {
    expect(plano({ titulos: [titulo('b', HOJE)] }).problema).toBeNull();
    expect(plano({ titulosErro: true }).problema).toMatch(/Não deu para ler as parcelas/);
  });
  it('sem o Stronix 2.0 (titulos null) a parcela não é conferida', () => {
    expect(plano({ titulos: null }).problema).toBeNull();
  });
  it('o contrato que não permite vem depois da parcela', () => {
    const c = contrato({ trancamentoRegra: { permite: false } });
    expect(planoDoTrancamento({ contrato: c, trancaDia: HOJE, hojeDia: HOJE, agora: AGORA }).problema).toBe('Este contrato não permite trancamento.');
  });
  it('confere o dia: antes do início, antes da reativação, depois do fim', () => {
    expect(plano({ trancaDia: '2025-12-31' }).problema).toMatch(/a partir do início do contrato, 10\/01\/2026/);
    expect(planoDoTrancamento({ contrato: contrato({ resumedAt: D(2026, 12, 12) }), trancaDia: HOJE, hojeDia: HOJE, agora: AGORA }).problema)
      .toMatch(/reativado em 12\/12\/2026/);
    expect(plano({ trancaDia: '2027-02-01' }).problema).toMatch(/termina em 10\/01\/2027/);
    expect(plano({ trancaDia: '' }).problema).toBe('Informe a data do trancamento.');
  });
  it('sem data vai até o limite que resta e o fim anda junto', () => {
    const p = plano();
    expect(p).toMatchObject({ voltaTipo: VOLTA.LIMITE, voltaDia: '2027-03-10', dias: 90, problema: null, marcado: false, fimNovoDia: '2027-04-10' });
  });
  it('sem limite de dias, sem data fica sem volta', () => {
    const c = contrato({ trancamentoRegra: { permite: true, maxDias: null, maxVezes: null } });
    const p = planoDoTrancamento({ contrato: c, trancaDia: HOJE, hojeDia: HOJE, agora: AGORA });
    expect(p).toMatchObject({ voltaDia: null, dias: null, problema: null });
  });
  it('com data confere a ordem: vazia, depois do trancamento, a partir de amanhã', () => {
    expect(plano({ voltaTipo: VOLTA.DATA }).problema).toBe('Informe a data de volta.');
    expect(plano({ voltaTipo: VOLTA.DATA, voltaDia: HOJE }).problema).toBe('A volta vem depois do dia do trancamento.');
    expect(plano({ voltaTipo: VOLTA.DATA, trancaDia: '2026-12-01', voltaDia: HOJE }).problema).toBe('A volta precisa ser a partir de amanhã.');
    expect(plano({ voltaTipo: VOLTA.DATA, voltaDia: '2027-01-09' })).toMatchObject({ dias: 30, problema: null });
  });
  it('acima do limite de dias: o consultor é barrado, o gestor passa com motivo', () => {
    const c = contrato({ pausedDaysTotal: 70, pauseHistory: [{}] });
    const base = { contrato: c, trancaDia: HOJE, hojeDia: HOJE, agora: AGORA, voltaTipo: VOLTA.DATA, voltaDia: '2027-01-09' };
    const consultor = planoDoTrancamento(base);
    expect(consultor.problema).toBe('Passa 10 dias do limite. A volta pode ser até 30/12/2026.');
    expect(consultor).toMatchObject({ acimaDias: 10, liberavel: false });
    expect(planoDoTrancamento({ ...base, podePassar: true }).liberavel).toBe(true);
    expect(planoDoTrancamento({ ...base, podePassar: true, motivoAcima: 'Cirurgia' }).problema).toBeNull();
  });
  it('sem dia sobrando, o "até o limite" não serve e diz o que fazer', () => {
    const c = contrato({ pausedDaysTotal: 90, pauseHistory: [{}] });
    const p = planoDoTrancamento({ contrato: c, trancaDia: HOJE, hojeDia: HOJE, agora: AGORA, podePassar: true });
    expect(p.problema).toBe('Este contrato já usou os 90 dias de trancamento. Para passar do limite, escolha a data de volta e explique o motivo.');
    expect(p.liberavel).toBe(true);
  });
  it('sem vez sobrando também barra, e o gestor passa com motivo', () => {
    const c = contrato({ pauseHistory: [{}, {}] });
    const base = { contrato: c, trancaDia: HOJE, hojeDia: HOJE, agora: AGORA, voltaTipo: VOLTA.DATA, voltaDia: '2027-01-09' };
    expect(planoDoTrancamento(base).problema).toBe('Este contrato já usou as 2 vezes de trancamento.');
    expect(planoDoTrancamento({ ...base, podePassar: true, motivoAcima: 'ok' }).problema).toBeNull();
  });
  it('dia futuro é trancamento marcado', () => {
    expect(plano({ trancaDia: '2026-12-20' })).toMatchObject({ marcado: true, voltaDia: '2027-03-20' });
  });
});

describe('planoDaVolta', () => {
  const trancado = contrato({ status: 'trancado', pausedAt: D(2026, 12, 1), pausedDaysTotal: 30, pauseHistory: [{}] });
  it('o restante desconta só as pausas encerradas', () => {
    const p = planoDaVolta({ contrato: trancado, voltaTipo: VOLTA.LIMITE, hojeDia: HOJE });
    expect(p).toMatchObject({ trancaDia: '2026-12-01', diasRestantes: 60, voltaDia: '2027-01-30', dias: 60, problema: null });
  });
  it('mudar a volta não conta vez nova', () => {
    const c = { ...trancado, pauseHistory: [{}, {}] };
    expect(planoDaVolta({ contrato: c, voltaDia: '2027-01-01', hojeDia: HOJE }).problema).toBeNull();
  });
});

describe('o contato do dia da volta', () => {
  it('nasce às 9h de Brasília só sem outro próximo contato', () => {
    const c = contatoDaVolta(lead, '2027-01-09');
    expect(c.nextFollowUp.toISOString()).toBe('2027-01-09T12:00:00.000Z');
    expect(c).toMatchObject({ nextFollowUpType: 'Mensagem', nextFollowUpNote: NOTA_DA_VOLTA });
    expect(contatoDaVolta({ ...lead, nextFollowUp: D(2026, 12, 15) }, '2027-01-09')).toEqual({});
    expect(contatoDaVolta(lead, null)).toEqual({});
  });
  it('acompanha a volta nova e sai quando ainda não chegou', () => {
    const comContato = { ...lead, ...contatoDaVolta(lead, '2027-01-09') };
    expect(ehContatoDaVolta(comContato)).toBe(true);
    expect(contatoMovido(comContato, '2027-01-20').nextFollowUp.toISOString()).toBe('2027-01-20T12:00:00.000Z');
    expect(contatoMovido(lead, '2027-01-20')).toEqual({});
    expect(contatoLimpo(comContato, AGORA)).toMatchObject({ nextFollowUp: null, nextFollowUpNote: null });
    expect(contatoLimpo(comContato, D(2027, 1, 9, 10))).toEqual({});
    expect(contatoLimpo({ ...lead, nextFollowUp: D(2027, 1, 9), nextFollowUpNote: 'Outro', nextFollowUpType: 'Mensagem' }, AGORA)).toEqual({});
  });
});

describe('as gravações', () => {
  const parcelas = [titulo('b', '2026-12-10'), titulo('c', '2027-01-10')];
  it('trancar hoje: pausa, volta, adiamento, contato e um texto que a linha do tempo lê', () => {
    const p = plano({ voltaTipo: VOLTA.DATA, voltaDia: '2027-01-09' });
    const r = montarTrancamento({ contrato: contrato(), lead, plano: p, trancaDia: HOJE, quando: D(2026, 12, 10), motivo: 'Viagem', obs: 'Volta em janeiro.', adiar: true, parcelas });
    expect(r.marcado).toBe(false);
    expect(r.contractPatch).toMatchObject({ status: 'trancado', voltaDia: '2027-01-09', voltaTipo: 'data', pauseNote: 'Volta em janeiro.', adiamento: { dias: 30, ids: ['b', 'c'] }, trancaMarcadaDia: null });
    expect(r.titulosAdiados.map((t) => t.para)).toEqual(['2027-01-09', '2027-02-09']);
    expect(r.leadPatch).toMatchObject({ currentContractStatus: 'trancado', nextFollowUpNote: NOTA_DA_VOLTA });
    expect(r.interactionText).toContain(' Volta marcada para 09/01/2027. Observação: Volta em janeiro. 2 parcelas em aberto adiadas em 30 dias.');
    expect(contractEventOf(r.interactionText)).toMatchObject({ kind: 'trancamento', planName: 'Clube+ Start' });
  });
  it('sem adiar, as parcelas ficam', () => {
    const r = montarTrancamento({ contrato: contrato(), lead, plano: plano(), trancaDia: HOJE, quando: D(2026, 12, 10), motivo: 'Viagem', parcelas });
    expect(r.titulosAdiados).toEqual([]);
    expect(r.contractPatch.adiamento).toBeNull();
    expect(r.interactionText).toContain('Sem data de volta: volta sozinho em 10/03/2027, no fim do limite.');
  });
  it('acima do limite grava o motivo no texto', () => {
    const c = contrato({ pausedDaysTotal: 70, pauseHistory: [{}] });
    const p = planoDoTrancamento({ contrato: c, trancaDia: HOJE, hojeDia: HOJE, agora: AGORA, voltaTipo: VOLTA.DATA, voltaDia: '2027-01-09', podePassar: true, motivoAcima: 'Cirurgia.' });
    const r = montarTrancamento({ contrato: c, lead, plano: p, trancaDia: HOJE, quando: D(2026, 12, 10), motivo: 'Saúde', motivoAcima: 'Cirurgia.' });
    expect(r.interactionText).toMatch(/ Acima do limite de trancamento: Cirurgia\.$/);
  });
  it('dia futuro marca, sem trancar, e o servidor começa no dia', () => {
    const p = plano({ trancaDia: '2026-12-20', voltaTipo: VOLTA.DATA, voltaDia: '2027-01-19' });
    const r = montarTrancamento({ contrato: contrato(), lead, plano: p, trancaDia: '2026-12-20', quando: D(2026, 12, 20), motivo: 'Viagem', adiar: true, parcelas: [titulo('c', '2027-01-10')], por: { id: 'u1', name: 'Bruno' } });
    expect(r.marcado).toBe(true);
    expect(r.contractPatch).toEqual({
      trancaMarcadaDia: '2026-12-20',
      trancaMarcada: { voltaDia: '2027-01-19', voltaTipo: 'data', motivo: 'Viagem', obs: null, acimaMotivo: null, porId: 'u1', porNome: 'Bruno' },
      adiamento: { dias: 30, ids: ['c'] },
    });
    expect(r.interactionText).toMatch(/^Trancamento marcado para 20\/12\/2026 — Plano Clube\+ Start — Viagem\. Volta marcada para 19\/01\/2027\./);
    const marcado = contrato({ ...r.contractPatch });
    expect(faixaDoMarcado(marcado).texto).toBe('Trancamento marcado de 20/12/2026 a 19/01/2027, 30 dias. Tranca e volta sozinho, e o término vai para 09/02/2027.');
    const ini = iniciarMarcado({ contrato: marcado, lead, quando: D(2026, 12, 20) });
    expect(ini.contractPatch).toMatchObject({ status: 'trancado', voltaDia: '2027-01-19', adiamento: { dias: 30, ids: ['c'] }, trancaMarcadaDia: null, trancaMarcada: null });
    expect(ini.interactionText).toContain('Trancamento marcado antes, começou na data.');
  });
  it('reativar antes ajusta as parcelas; a volta sozinha não mexe no contato', () => {
    const c = contrato({ status: 'trancado', pausedAt: D(2026, 12, 10), voltaDia: '2027-01-09', voltaTipo: 'data', adiamento: { dias: 30, ids: ['b'] } });
    const adiadas = [titulo('b', '2027-01-09')];
    const comContato = { ...lead, ...contatoDaVolta(lead, '2027-01-09') };
    const r = montarReativacao({ contrato: c, lead: comContato, quando: D(2026, 12, 30), titulos: adiadas, agora: D(2026, 12, 30, 10) });
    expect(r.pausedDays).toBe(20);
    expect(r.titulosAdiados.map((t) => t.para)).toEqual(['2026-12-30']);
    expect(r.contractPatch).toMatchObject({ voltaDia: null, adiamento: null });
    expect(r.leadPatch.nextFollowUp).toBeNull();
    const auto = montarReativacao({ contrato: c, lead: comContato, quando: D(2027, 1, 9), titulos: adiadas, automatico: true });
    expect(auto.titulosAdiados).toEqual([]);
    expect(auto.leadPatch.nextFollowUp).toBeUndefined();
    expect(auto.interactionText).toContain('Voltou sozinho na data marcada.');
  });
  it('desfazer volta tudo como antes', () => {
    const c = contrato({ status: 'trancado', pausedAt: D(2026, 12, 10), adiamento: { dias: 30, ids: ['b'] } });
    const r = montarDesfazer({ contrato: c, lead, motivo: 'Lançado no aluno errado.', titulos: [titulo('b', '2027-01-09')], agora: AGORA });
    expect(r.contractPatch).toEqual({ status: 'ativo', pausedAt: null, pauseReason: null, voltaDia: null, voltaTipo: null, pauseNote: null, adiamento: null });
    expect(r.leadPatch).toMatchObject({ currentContractStatus: 'ativo' });
    expect(r.titulosAdiados.map((t) => t.para)).toEqual(['2026-12-10']);
    expect(r.interactionText).toBe('Trancamento desfeito — Plano Clube+ Start. O trancamento de 10/12/2026 não conta: a vigência e o limite ficam como antes. 1 parcela voltou à data de antes. Motivo: Lançado no aluno errado.');
  });
  it('mudar a volta anda as parcelas e o contato', () => {
    const c = contrato({ status: 'trancado', pausedAt: D(2026, 12, 10), voltaDia: '2027-01-09', voltaTipo: 'data', adiamento: { dias: 30, ids: ['b'] } });
    const comContato = { ...lead, ...contatoDaVolta(lead, '2027-01-09') };
    const p = planoDaVolta({ contrato: c, voltaDia: '2027-01-19', hojeDia: HOJE });
    const r = montarVoltaMudada({ contrato: c, lead: comContato, plano: p, titulos: [titulo('b', '2027-01-09')] });
    expect(r.contractPatch).toEqual({ voltaDia: '2027-01-19', voltaTipo: 'data', adiamento: { dias: 40, ids: ['b'] } });
    expect(r.titulosAdiados.map((t) => t.para)).toEqual(['2027-01-19']);
    expect(r.leadPatch.nextFollowUp.toISOString()).toBe('2027-01-19T12:00:00.000Z');
    expect(r.interactionText).toBe('Volta do trancamento mudada de 09/01/2027 para 19/01/2027 — Plano Clube+ Start. 1 parcela adiada acompanhou a data nova.');
  });
  it('desmarcar devolve as parcelas e tira a marca', () => {
    const c = contrato({ trancaMarcadaDia: '2026-12-20', trancaMarcada: {}, adiamento: { dias: 30, ids: ['c'] } });
    const r = montarDesmarcar({ contrato: c, lead, titulos: [titulo('c', '2027-02-09')], agora: AGORA });
    expect(r.contractPatch).toEqual({ trancaMarcadaDia: null, trancaMarcada: null, adiamento: null });
    expect(r.titulosAdiados.map((t) => t.para)).toEqual(['2027-01-10']);
    expect(r.interactionText).toBe('Trancamento marcado para 20/12/2026 desmarcado — Plano Clube+ Start. 1 parcela voltou à data de antes.');
  });
});

describe('o card', () => {
  it('conta os dias até a volta', () => {
    const c = contrato({ status: 'trancado', pausedAt: D(2026, 12, 1), voltaDia: '2027-01-09', voltaTipo: 'limite' });
    expect(contagemDaVolta(c, HOJE)).toEqual({ label: 'Volta em', days: 30, note: '09/01/2027, no fim do limite · trancado desde 01/12/2026' });
    expect(contagemDaVolta(c, '2027-01-09').label).toBe('Volta hoje');
    expect(contagemDaVolta({ ...c, voltaDia: null }, HOJE)).toBeNull();
    expect(contagemDaVolta({ ...c, status: 'ativo' }, HOJE)).toBeNull();
  });
  it('a faixa do marcado sem volta', () => {
    expect(faixaDoMarcado(contrato({ trancaMarcadaDia: '2026-12-20', trancaMarcada: {} })).texto)
      .toBe('Trancamento marcado de 20/12/2026, sem data de volta. Tranca sozinho no dia.');
    expect(faixaDoMarcado(contrato())).toBeNull();
  });
  it('a frase da volta', () => {
    expect(voltaFrase({ voltaDia: null })).toBe(' Sem data de volta.');
  });
});
