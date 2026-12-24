// As contas puras da transferência de contrato e do Dar dias (Registro geral,
// fase 2): o que barra, onde começa o contrato de quem recebe, o que cada lado
// grava, as linhas do Registro geral e a frase da janela.
import { describe, it, expect } from 'vitest';
import {
  MOTIVO_TRANSFERENCIA, SEM_DESTINO, SEM_MOTIVO, diasRestantes, fimComDias, fraseDaTransferencia, inicioDoDestino,
  montarDarDias, montarTransferencia, planoDaTransferencia, problemaDosDias, problemaParaDarDias, problemaParaTransferir,
  registroDaTransferencia,
} from '../transferencia.js';
import { contractOriginOf, historyStatusOf, HISTORY_STATUS, CONTRACT_ORIGIN } from '../contractHistory.js';
import { saiuPorTransferencia, recebidoPorTransferencia } from '../contracts.js';

const D = (y, m, d, hh = 0) => new Date(y, m - 1, d, hh);
const AGORA = D(2026, 12, 4, 15);
const contrato = (extra) => ({
  id: 'k1', leadId: 'l1', planId: 'p1', planName: 'Musculação Anual', status: 'ativo', value: 2278.8,
  startsAt: D(2026, 4, 26), endsAt: D(2027, 4, 26), trancamentoRegra: { permite: true, maxDias: 60, maxVezes: 2 }, ...extra,
});
const lead = { id: 'l1', name: 'Mariana Couto', currentContractId: 'k1', consultantId: 'c1', consultantAuthUid: 'u1', status: 'Venda', lifecycleBucket: 'cliente', clienteSince: D(2026, 4, 26) };
const pedro = { id: 'l2', name: 'Pedro Alves', status: 'Agendado', consultantId: 'c2', consultantName: 'Rui', consultantAuthUid: 'u2' };
const pedroCliente = { ...pedro, status: 'Venda', lifecycleBucket: 'cliente', clienteSince: D(2026, 1, 10), currentContractId: 'k9' };
const contratoDePedro = { id: 'k9', leadId: 'l2', planName: 'Funcional Trimestral', status: 'ativo', startsAt: D(2026, 10, 10), endsAt: D(2027, 1, 10) };
const titulo = (id, vencimento, extra) => ({ id, leadId: 'l1', contratoId: 'k1', rotulo: `Parcela ${id}`, ordem: 3, status: 'aberto', vencimento, valorCentavos: 18990, ...extra });
const appUser = { id: 'g1', name: 'Gil', authUid: 'ug', role: 'admin', tenantModules: ['faltosos'] };
const base = (extra) => ({
  contrato: contrato(), lead, destinoLead: pedro, modo: 'todos', parcelas: 'ficam', motivo: 'Mudou de cidade.',
  titulos: [], podePassarParcelas: true, agora: AGORA, ...extra,
});

describe('o que barra a transferência', () => {
  it('conta os dias que restam de hoje ao fim', () => {
    expect(diasRestantes(contrato(), AGORA)).toBe(143);
  });
  it('só o contrato ativo ou a vencer, sem renovação marcada nem trancamento marcado', () => {
    expect(problemaParaTransferir({ contrato: contrato(), lead, agora: AGORA })).toBeNull();
    expect(problemaParaTransferir({ contrato: contrato({ status: 'trancado' }), lead, agora: AGORA })).toMatch(/trancado/);
    expect(problemaParaTransferir({ contrato: contrato({ endsAt: D(2026, 11, 1) }), lead, agora: AGORA })).toMatch(/vencido/);
    expect(problemaParaTransferir({ contrato: contrato(), lead: { ...lead, currentContractId: 'k2' }, agora: AGORA })).toMatch(/renovação marcada/);
    expect(problemaParaTransferir({ contrato: contrato({ trancaMarcadaDia: '2026-12-20' }), lead, agora: AGORA })).toMatch(/trancamento marcado/);
  });
  it('parcela vencida barra antes de tudo, e a leitura que falhou também', () => {
    const p = planoDaTransferencia(base({ titulos: [titulo('a', '2026-11-10')] }));
    expect(p.problema).toBe('Mariana tem parcela vencida. Para transferir, o contrato precisa estar em dia.');
    expect(p.vencidas.map((t) => t.id)).toEqual(['a']);
    expect(planoDaTransferencia(base({ titulosErro: true })).problema).toMatch(/Não deu para ler/);
  });
  it('pede quem recebe, outra pessoa, e o motivo', () => {
    expect(planoDaTransferencia(base({ destinoLead: null })).problema).toBe(SEM_DESTINO);
    expect(planoDaTransferencia(base({ destinoLead: lead })).problema).toMatch(/outra pessoa/);
    const semMotivo = planoDaTransferencia(base({ motivo: '  ' }));
    expect(semMotivo.problema).toBe(SEM_MOTIVO);
    expect(semMotivo.inicio).toBeTruthy();
  });
  it('só uma parte: de 1 até um dia a menos que o total', () => {
    expect(planoDaTransferencia(base({ modo: 'parte', diasParte: 143 })).problema).toMatch(/de 1 a 142/);
    expect(planoDaTransferencia(base({ modo: 'parte', diasParte: 0 })).problema).toMatch(/de 1 a 142/);
    const ok = planoDaTransferencia(base({ modo: 'parte', diasParte: 60 }));
    expect(ok.problema).toBeNull();
    expect(ok.dias).toBe(60);
    expect(ok.origemFimNovo).toEqual(D(2027, 2, 25));
  });
  it('passar as parcelas pede quem cancela parcela', () => {
    const titulos = [titulo('b', '2026-12-10')];
    expect(planoDaTransferencia(base({ titulos, parcelas: 'passam', podePassarParcelas: false })).problema).toMatch(/cancela parcela/);
    expect(planoDaTransferencia(base({ titulos, parcelas: 'passam', podePassarParcelas: true })).problema).toBeNull();
    // Sem parcela em aberto não há o que passar.
    expect(planoDaTransferencia(base({ parcelas: 'passam', podePassarParcelas: false })).problema).toBeNull();
  });
  it('a taxa ligada pede valor e quem paga', () => {
    expect(planoDaTransferencia(base({ taxa: { ligada: true, centavos: null, quem: 'origem' } })).problema).toMatch(/valor da taxa/);
    expect(planoDaTransferencia(base({ taxa: { ligada: true, centavos: 99999999, quem: 'origem' } })).problema).toMatch(/limite/);
    expect(planoDaTransferencia(base({ taxa: { ligada: true, centavos: 5000, quem: 'origem' } })).problema).toBeNull();
    expect(planoDaTransferencia(base({ taxa: { ligada: false, centavos: null } })).problema).toBeNull();
  });
});

describe('onde começa o contrato de quem recebe', () => {
  it('sem contrato valendo, começa hoje', () => {
    const r = inicioDoDestino({ destinoLead: pedro, agora: AGORA });
    expect(r).toEqual({ inicio: D(2026, 12, 4), emendado: false, problema: null });
  });
  it('com contrato valendo, no dia seguinte ao fim dele', () => {
    const r = inicioDoDestino({ destinoLead: pedroCliente, destinoContrato: contratoDePedro, agora: AGORA });
    expect(r.inicio).toEqual(D(2027, 1, 11));
    expect(r.emendado).toBe(true);
  });
  it('contrato vencido começa hoje; trancado barra', () => {
    expect(inicioDoDestino({ destinoLead: pedroCliente, destinoContrato: { ...contratoDePedro, endsAt: D(2026, 11, 1) }, agora: AGORA }).inicio).toEqual(D(2026, 12, 4));
    expect(inicioDoDestino({ destinoLead: pedroCliente, destinoContrato: { ...contratoDePedro, status: 'trancado' }, agora: AGORA }).problema).toMatch(/Pedro tem contrato trancado/);
  });
});

describe('montarTransferencia', () => {
  const titulos = [titulo('b', '2026-12-10'), titulo('c', '2027-01-10', { ordem: 4 })];

  it('todos os dias: a origem termina hoje como Transferido e quem recebe ganha o contrato sem valor', () => {
    const plano = planoDaTransferencia(base({ titulos }));
    const m = montarTransferencia({ plano, contrato: contrato(), lead, destinoLead: pedro, modo: 'todos', parcelas: 'ficam', motivo: 'Mudou de cidade.', appUser, agora: AGORA, novoContratoId: 'kn' });
    expect(m.origem.contractPatch.status).toBe('cancelado');
    expect(m.origem.contractPatch.cancelReason).toBe(MOTIVO_TRANSFERENCIA);
    expect(m.origem.contractPatch.transferidoPara).toMatchObject({ leadId: 'l2', contratoId: 'kn', dias: 143 });
    expect(saiuPorTransferencia({ ...contrato(), ...m.origem.contractPatch })).toBe(true);
    const c = m.destino.contract;
    expect(c).toMatchObject({ leadId: 'l2', planName: 'Musculação Anual', value: 0, listValue: 0, durationMonths: 0, consultantId: 'c2' });
    expect(c.startsAt).toEqual(D(2026, 12, 4));
    expect(c.endsAt).toEqual(D(2027, 4, 26));
    expect(c.trancamentoRegra).toEqual(contrato().trancamentoRegra);
    expect(c.transferidoDe).toMatchObject({ leadId: 'l1', contratoId: 'k1', dias: 143 });
    expect(recebidoPorTransferencia(c)).toBe(true);
    expect(m.destino.setStatusVenda).toBe(true);
    expect(m.destino.stampClienteSince).toBe(true);
    expect(m.parcelasCanceladas).toEqual([]);
    expect(m.taxa).toBeNull();
    expect(m.origem.interactionText).toMatch(/^Contrato transferido — Plano Musculação Anual — 143 dias para Pedro Alves/);
  });

  it('as parcelas que passam são canceladas na origem e recriadas iguais', () => {
    const plano = planoDaTransferencia(base({ titulos, parcelas: 'passam' }));
    const m = montarTransferencia({ plano, contrato: contrato(), lead, destinoLead: pedro, modo: 'todos', parcelas: 'passam', motivo: 'x', appUser, agora: AGORA, novoContratoId: 'kn' });
    expect(m.parcelasCanceladas).toEqual(['b', 'c']);
    expect(m.parcelasNovas).toEqual([
      { rotulo: 'Parcela b', ordem: 3, valorCentavos: 18990, vencimento: '2026-12-10', descricao: 'Transferida de Mariana' },
      { rotulo: 'Parcela c', ordem: 4, valorCentavos: 18990, vencimento: '2027-01-10', descricao: 'Transferida de Mariana' },
    ]);
    expect(m.motivoDasParcelas).toBe('Transferida para Pedro Alves');
  });

  // Sem a origem, a parcela importada ganharia nota fiscal ao ser recebida.
  it('a parcela da Next Fit que passa continua sendo da Next Fit', () => {
    const daNextFit = titulos.map((t) => ({ ...t, origem: 'nextfit' }));
    const plano = planoDaTransferencia(base({ titulos: daNextFit, parcelas: 'passam' }));
    const m = montarTransferencia({ plano, contrato: contrato(), lead, destinoLead: pedro, modo: 'todos', parcelas: 'passam', motivo: 'x', appUser, agora: AGORA, novoContratoId: 'kn' });
    expect(m.parcelasNovas.map((p) => p.origem)).toEqual(['nextfit', 'nextfit']);
  });

  it('só uma parte: a origem encurta e continua, com as parcelas', () => {
    const plano = planoDaTransferencia(base({ titulos, modo: 'parte', diasParte: 60 }));
    const m = montarTransferencia({ plano, contrato: contrato(), lead, destinoLead: pedro, modo: 'parte', parcelas: 'passam', motivo: 'x', appUser, agora: AGORA, novoContratoId: 'kn' });
    expect(m.origem.contractPatch.endsAt).toEqual(D(2027, 2, 25));
    expect(m.origem.contractPatch.diasAjustados).toBe(-60);
    expect(m.origem.contractPatch.status).toBeUndefined();
    expect(m.origem.leadPatch).toEqual({ currentContractEndsAt: D(2027, 2, 25) });
    expect(m.parcelasCanceladas).toEqual([]);
    expect(m.destino.contract.endsAt).toEqual(D(2027, 2, 2));
  });

  it('quem já é cliente não muda de fase e recebe emendado', () => {
    const plano = planoDaTransferencia(base({ destinoLead: pedroCliente, destinoContrato: contratoDePedro }));
    const m = montarTransferencia({ plano, contrato: contrato(), lead, destinoLead: pedroCliente, destinoContrato: contratoDePedro, modo: 'todos', motivo: 'x', appUser, agora: AGORA, novoContratoId: 'kn' });
    expect(m.destino.setStatusVenda).toBe(false);
    expect(m.destino.stampClienteSince).toBe(false);
    expect(m.destino.contract.startsAt).toEqual(D(2027, 1, 11));
  });

  it('a taxa vai para quem paga, com vencimento hoje', () => {
    const taxa = { ligada: true, centavos: 5000, quem: 'destino' };
    const plano = planoDaTransferencia(base({ taxa }));
    const m = montarTransferencia({ plano, contrato: contrato(), lead, destinoLead: pedro, taxa, motivo: 'x', appUser, agora: AGORA, novoContratoId: 'kn' });
    expect(m.taxa).toEqual({ lado: 'destino', valorCentavos: 5000, vencimento: '2026-12-04' });
  });

  it('recusa um plano com problema', () => {
    const plano = planoDaTransferencia(base({ destinoLead: null }));
    expect(() => montarTransferencia({ plano, contrato: contrato(), lead, destinoLead: null, motivo: 'x', appUser, agora: AGORA, novoContratoId: 'kn' })).toThrow(SEM_DESTINO);
  });
});

describe('o Registro geral da transferência', () => {
  it('uma linha em cada ficha, com os dias de cada lado, e a cobrança da taxa', () => {
    const taxa = { ligada: true, centavos: 5000, quem: 'origem' };
    const plano = planoDaTransferencia(base({ taxa }));
    const montado = montarTransferencia({ plano, contrato: contrato(), lead, destinoLead: pedro, taxa, motivo: 'Mudou.', appUser, agora: AGORA, novoContratoId: 'kn' });
    const linhas = registroDaTransferencia({ montado, plano, contrato: contrato(), lead, destinoLead: pedro, modo: 'todos', parcelas: 'ficam', appUser, motivo: 'Mudou.', novoContratoId: 'kn', taxaId: 't9', agora: AGORA });
    expect(linhas.map((l) => [l.tipo, l.leadId, l.dias])).toEqual([
      ['contrato_transferido', 'l1', -143],
      ['contrato_recebido', 'l2', 143],
      ['cobranca_lancada', 'l1', null],
    ]);
    expect(linhas[0].contratoId).toBe('k1');
    expect(linhas[1].contratoId).toBe('kn');
  });
});

describe('a frase da janela', () => {
  it('diz o que acontece com as datas, as parcelas e a taxa', () => {
    const titulos = [titulo('b', '2026-12-10')];
    const taxa = { ligada: true, centavos: 5000, quem: 'origem' };
    const plano = planoDaTransferencia(base({ titulos, taxa }));
    const f = fraseDaTransferencia({ plano, contrato: contrato(), lead, destinoLead: pedro, modo: 'todos', parcelas: 'ficam', taxa, agora: AGORA });
    expect(f).toMatch(/^O contrato de Mariana termina hoje, 04\/12\/2026, como Transferido\. Pedro ganha o Musculação Anual de 04\/12\/2026 a 26\/04\/2027 \(143 dias\), sem valor: não entra no faturamento, nas metas de venda nem na comissão\. A parcela em aberto continua com Mariana\. A taxa de R\$\s50,00 vira uma cobrança avulsa de Mariana\. Fica no Registro geral das duas fichas\.$/);
    expect(f).not.toMatch(/ — /);
  });
});

describe('o Histórico mostra Transferido e a origem do contrato recebido', () => {
  it('saída e entrada', () => {
    const plano = planoDaTransferencia(base());
    const m = montarTransferencia({ plano, contrato: contrato(), lead, destinoLead: pedro, motivo: 'x', appUser, agora: AGORA, novoContratoId: 'kn' });
    expect(historyStatusOf({ ...contrato(), ...m.origem.contractPatch }, [], AGORA)).toBe(HISTORY_STATUS.TRANSFERIDO);
    expect(contractOriginOf({ id: 'kn', ...m.destino.contract }, []).kind).toBe(CONTRACT_ORIGIN.TRANSFERENCIA);
  });
});

describe('Dar dias', () => {
  it('vale no ativo, trancado e agendado, só no último contrato', () => {
    expect(problemaParaDarDias({ contrato: contrato(), lead, agora: AGORA })).toBeNull();
    expect(problemaParaDarDias({ contrato: contrato({ status: 'trancado' }), lead, agora: AGORA })).toBeNull();
    expect(problemaParaDarDias({ contrato: contrato({ startsAt: D(2027, 1, 1) }), lead, agora: AGORA })).toBeNull();
    expect(problemaParaDarDias({ contrato: contrato({ status: 'cancelado' }), lead, agora: AGORA })).toMatch(/cancelado/);
    expect(problemaParaDarDias({ contrato: contrato(), lead: { ...lead, currentContractId: 'k2' }, agora: AGORA })).toMatch(/renovação marcada/);
  });
  it('pede dias inteiros até o teto e o motivo da lista', () => {
    const p = (dias, motivo = 'Cortesia') => problemaDosDias({ contrato: contrato(), lead, dias, motivo, agora: AGORA });
    expect(p(15)).toBeNull();
    expect(p(0)).toMatch(/quantos dias/);
    expect(p(1.5)).toMatch(/quantos dias/);
    expect(p(400)).toMatch(/até 366/);
    expect(p(15, null)).toBe('Escolha o motivo.');
  });
  it('soma ao fim, acumula os dias ajustados e escreve a linha do tempo', () => {
    const c = contrato({ diasAjustados: -10 });
    const r = montarDarDias({ contrato: c, lead, dias: 15, motivo: 'Indicação', obs: 'Indicou três amigos.', appUser, agora: AGORA });
    expect(fimComDias(c, 15)).toEqual(D(2027, 5, 11));
    expect(r.contractPatch.endsAt).toEqual(D(2027, 5, 11));
    expect(r.contractPatch.diasAjustados).toBe(5);
    expect(r.contractPatch.diasDados).toEqual([{ dias: 15, motivo: 'Indicação', obs: 'Indicou três amigos.', porId: 'g1', porNome: 'Gil', em: AGORA }]);
    expect(r.leadPatch).toEqual({ currentContractEndsAt: D(2027, 5, 11) });
    expect(r.interactionText).toBe('Dias de bônus — Plano Musculação Anual — +15 dias, Indicação (Indicou três amigos.). O término vai de 26/04/2027 para 11/05/2027.');
    expect(r.motivoDoRegistro).toBe('Indicação · Indicou três amigos.');
  });
});
