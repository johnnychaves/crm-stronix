// src/lib/__tests__/contratosRegras.test.js
// As regras da tela Contratos (spec 2026-11-28-contratos-e-configuracoes,
// seção 3): a leitura dos campos novos, os textos da tabela, o rascunho do
// editor, a validação, o que vai para stronix_planos e as linhas da tabela.
import { describe, it, expect } from 'vitest';
import {
  TIPOS_CONTRATO, tipoDoPlano, regraDeTrancamento, parcelasNoCartao, trancamentoTexto, parcelamentoTexto,
  duracaoTexto, adicionaisParaPlano, planosQueAceitam, rascunhoDoPlano, problemaDoContrato, planoDoRascunho, linhasDeContratos,
  regraDoContrato, trancamentoDisponivel, restaTrancamentoTexto, avisoDoTrancado, passouDoLimiteNaReativacao,
  parcelasAvisoTexto, regraDeComissao, comissaoDoContrato, comissaoTexto,
} from '../contratosRegras.js';

const planoNovo = (over = {}) => ({ ...rascunhoDoPlano(null), name: 'Clube+ Start', value: '1.308,00', durationMonths: '12', ...over });

describe('leitura dos campos do contrato', () => {
  it('sem os campos novos, o contrato é o de antes: sem recorrência, tranca sem limite, à vista', () => {
    expect(tipoDoPlano({})).toBe(TIPOS_CONTRATO.SEM_RECORRENCIA);
    expect(tipoDoPlano(null)).toBe(TIPOS_CONTRATO.SEM_RECORRENCIA);
    expect(regraDeTrancamento({})).toEqual({ permite: true, maxDias: null, maxVezes: null });
    expect(parcelasNoCartao({})).toBe(1);
  });

  it('lê os campos gravados e descarta número fora da faixa', () => {
    expect(tipoDoPlano({ tipo: 'com_recorrencia' })).toBe(TIPOS_CONTRATO.COM_RECORRENCIA);
    expect(tipoDoPlano({ tipo: 'outro' })).toBe(TIPOS_CONTRATO.SEM_RECORRENCIA);
    expect(regraDeTrancamento({ trancamento: { permite: true, maxDias: 90, maxVezes: 2 } })).toEqual({ permite: true, maxDias: 90, maxVezes: 2 });
    expect(regraDeTrancamento({ trancamento: { permite: true, maxDias: 0, maxVezes: 'x' } })).toEqual({ permite: true, maxDias: null, maxVezes: null });
    expect(regraDeTrancamento({ trancamento: { permite: false, maxDias: 90 } })).toEqual({ permite: false, maxDias: null, maxVezes: null });
    expect(parcelasNoCartao({ parcelasCartao: 12 })).toBe(12);
    expect(parcelasNoCartao({ parcelasCartao: 1 })).toBe(1);
    expect(parcelasNoCartao({ parcelasCartao: 30 })).toBe(1);
  });
});

describe('textos da tabela', () => {
  it('trancamento', () => {
    expect(trancamentoTexto({ permite: false })).toBe('Não tranca');
    expect(trancamentoTexto({ permite: true, maxDias: null, maxVezes: null })).toBe('Sem limite');
    expect(trancamentoTexto({ permite: true, maxDias: 90, maxVezes: 2 })).toBe('Até 90 dias, 2 vezes');
    expect(trancamentoTexto({ permite: true, maxDias: 1, maxVezes: null })).toBe('Até 1 dia');
    expect(trancamentoTexto({ permite: true, maxDias: null, maxVezes: 1 })).toBe('Até 1 vez');
  });

  it('parcelamento e duração', () => {
    expect(parcelamentoTexto(1)).toBe('À vista');
    expect(parcelamentoTexto(12)).toBe('Em até 12x no cartão');
    expect(duracaoTexto(1)).toBe('1 mês');
    expect(duracaoTexto(12)).toBe('12 meses');
  });
});

describe('rascunho, validação e gravação', () => {
  it('o rascunho de um plano gravado traz os campos para o editor', () => {
    const d = rascunhoDoPlano({ id: 'p1', name: 'Flow', value: 2988, durationMonths: 12, modalityIds: ['m1'], active: false, trancamento: { permite: true, maxDias: 90, maxVezes: null }, parcelasCartao: 10 });
    expect(d).toMatchObject({ id: 'p1', name: 'Flow', durationMonths: '12', modalityIds: ['m1'], active: false, trancaPermite: true, trancaDias: '90', trancaVezes: '', parcelaPermite: true, parcelas: '10' });
    expect(d.value).not.toBe('');
  });

  it('o contrato novo nasce como o ausente', () => {
    expect(rascunhoDoPlano(null)).toEqual({
      tipo: 'sem_recorrencia', valorMensal: '', renova: false, avisoDias: '30',
      id: null, name: '', value: '', durationMonths: '1', modalityIds: [], active: true,
      trancaPermite: true, trancaDias: '', trancaVezes: '', parcelaPermite: false, parcelas: '',
      geraComissao: true, percentualMeta: '100', adicionaisAceitos: [], agenda: {},
    });
  });

  it('diz o primeiro problema, na ordem dos campos', () => {
    const planos = [{ id: 'p1', name: 'Clube+ Start' }];
    expect(problemaDoContrato(planoNovo({ name: ' ' }), planos)).toMatchObject({ field: 'name' });
    expect(problemaDoContrato(planoNovo({ name: 'clube+ start ' }), planos)).toMatchObject({ field: 'name', message: 'Já existe um contrato com esse nome.' });
    expect(problemaDoContrato(planoNovo({ id: 'p1' }), planos)).toBeNull();
    expect(problemaDoContrato(planoNovo({ durationMonths: '0' }), [])).toMatchObject({ field: 'durationMonths' });
    expect(problemaDoContrato(planoNovo({ value: 'abc' }), [])).toMatchObject({ field: 'value' });
    expect(problemaDoContrato(planoNovo({ trancaDias: '400' }), [])).toMatchObject({ field: 'trancaDias' });
    expect(problemaDoContrato(planoNovo({ trancaVezes: '0' }), [])).toMatchObject({ field: 'trancaVezes' });
    expect(problemaDoContrato(planoNovo({ trancaPermite: false, trancaDias: '400' }), [])).toBeNull();
    expect(problemaDoContrato(planoNovo({ parcelaPermite: true, parcelas: '1' }), [])).toMatchObject({ field: 'parcelas' });
    expect(problemaDoContrato(planoNovo({ parcelaPermite: true, parcelas: '12' }), [])).toBeNull();
  });

  it('a agenda entra no rascunho, grava null na modalidade nova e vem por último na validação', () => {
    expect(rascunhoDoPlano(null).agenda).toEqual({});
    const d = planoNovo({ modalityIds: ['m1'], agenda: {} });
    expect(planoDoRascunho(d).agenda).toEqual({ m1: { aulasSemana: null, noApp: true, reposicoes: { quantidade: 0, periodo: 'mes' } } });
    const plano = rascunhoDoPlano({ name: 'Flow', value: 100, modalityIds: ['m1'], agenda: { m1: { aulasSemana: 2, reposicoes: { quantidade: 1, periodo: 'semana' } } } });
    expect(plano.agenda.m1).toEqual({ aulasSemana: '2', noApp: true, reposicoes: '1', periodo: 'semana' });
    const ruim = { m1: { aulasSemana: '20', noApp: true, reposicoes: '0', periodo: 'mes' } };
    expect(problemaDoContrato(planoNovo({ modalityIds: ['m1'], agenda: ruim }), [])).toMatchObject({ field: 'agenda', campo: 'aulasSemana', modalidadeId: 'm1' });
    expect(problemaDoContrato(planoNovo({ modalityIds: ['m1'], agenda: ruim, percentualMeta: '101' }), [])).toMatchObject({ field: 'percentualMeta' });
  });

  it('grava o tipo, a regra de trancamento e o parcelamento', () => {
    expect(planoDoRascunho(planoNovo({ modalityIds: ['m1'], trancaDias: '90', trancaVezes: '2', parcelaPermite: true, parcelas: '12' }))).toEqual({
      name: 'Clube+ Start', value: 1308, durationMonths: 12, modalityIds: ['m1'], active: true,
      tipo: 'sem_recorrencia', trancamento: { permite: true, maxDias: 90, maxVezes: 2 }, parcelasCartao: 12,
      geraComissao: true, percentualMeta: 100, adicionaisAceitos: [],
      agenda: { m1: { aulasSemana: null, noApp: true, reposicoes: { quantidade: 0, periodo: 'mes' } } },
    });
    expect(planoDoRascunho(planoNovo({ trancaPermite: false, trancaDias: '90' }))).toMatchObject({
      trancamento: { permite: false, maxDias: null, maxVezes: null }, parcelasCartao: 1,
    });
    expect(planoDoRascunho(planoNovo())).toMatchObject({ trancamento: { permite: true, maxDias: null, maxVezes: null } });
  });
});

describe('linhas da tabela', () => {
  const planos = [
    { id: 'a', name: 'Antigo', active: false, modalityIds: ['m1'] },
    { id: 'b', name: 'Start', modalityIds: ['m1'] },
    { id: 'c', name: 'Flow', modalityIds: ['m2', 'm1'] },
  ];
  const tipos = [
    { id: 'f1', name: 'Pilates 2 aulas', modalidadeId: 'm2', ativo: false },
    { id: 'f2', name: 'Musculação 7 dias', modalidadeId: 'm1', ativo: true },
  ];

  it('os inativos vão para o fim, e a contagem é a de cada tipo', () => {
    const r = linhasDeContratos(planos, tipos, {});
    expect(r.contratos.map((p) => p.id)).toEqual(['b', 'c', 'a']);
    expect(r.freepass.map((t) => t.id)).toEqual(['f2', 'f1']);
    expect(r.contagem).toEqual({ todos: 5, contratos: 3, freepass: 2, adicionais: 0 });
  });

  it('o tipo esconde o outro bloco, e a contagem segue a modalidade', () => {
    expect(linhasDeContratos(planos, tipos, { tipo: 'freepass' }).contratos).toEqual([]);
    expect(linhasDeContratos(planos, tipos, { tipo: 'contratos' }).freepass).toEqual([]);
    const r = linhasDeContratos(planos, tipos, { modalidade: 'm2' });
    expect(r.contratos.map((p) => p.id)).toEqual(['c']);
    expect(r.freepass.map((t) => t.id)).toEqual(['f1']);
    expect(r.contagem).toEqual({ todos: 2, contratos: 1, freepass: 1, adicionais: 0 });
  });
});

// PR 3: a regra copiada para o contrato vendido (trancamentoRegra) e o que
// resta dela. Os dias usados seguem a conta que o Reativar grava
// (buildContractResume): o pausedDaysTotal mais os dias da pausa aberta até o
// início do dia de hoje.
describe('trancamento do contrato vendido', () => {
  const D = (y, m, d, hh = 0) => new Date(y, m - 1, d, hh);
  const hoje = D(2026, 12, 10, 15);
  const regra = { permite: true, maxDias: 90, maxVezes: 2 };

  it('contrato sem regra tranca sem limite, como antes', () => {
    expect(regraDoContrato({})).toEqual({ permite: true, maxDias: null, maxVezes: null });
    const d = trancamentoDisponivel({ status: 'ativo', pausedDaysTotal: 400, pauseHistory: [{}, {}, {}] }, hoje);
    expect(d).toMatchObject({ pode: true, motivo: null, diasRestantes: null, vezesRestantes: null, passouDias: 0 });
    expect(restaTrancamentoTexto(d)).toBeNull();
    expect(avisoDoTrancado(d)).toBeNull();
  });

  it('soma o que já parou e a pausa aberta, e conta as vezes pelo histórico', () => {
    const ativo = { status: 'ativo', trancamentoRegra: regra, pausedDaysTotal: 30, pauseHistory: [{}] };
    expect(trancamentoDisponivel(ativo, hoje)).toMatchObject({ diasUsados: 30, vezesUsadas: 1, diasRestantes: 60, vezesRestantes: 1, pode: true });
    expect(restaTrancamentoTexto(trancamentoDisponivel(ativo, hoje))).toBe('Restam 60 dias e 1 vez de trancamento.');
    const trancado = { ...ativo, status: 'trancado', pausedAt: D(2026, 11, 30) };
    expect(trancamentoDisponivel(trancado, hoje)).toMatchObject({ diasUsados: 40, vezesUsadas: 2, diasRestantes: 50, vezesRestantes: 0 });
    expect(avisoDoTrancado(trancamentoDisponivel(trancado, hoje))).toEqual({ texto: 'Restam 50 dias de trancamento', alerta: false });
  });

  it('o trancado que passou do limite avisa em alerta, e no dia do limite diz que chegou', () => {
    const base = { status: 'trancado', trancamentoRegra: regra, pausedDaysTotal: 80, pauseHistory: [] };
    expect(avisoDoTrancado(trancamentoDisponivel({ ...base, pausedAt: D(2026, 11, 30) }, hoje))).toEqual({ texto: 'Chega ao limite de trancamento hoje', alerta: false });
    expect(avisoDoTrancado(trancamentoDisponivel({ ...base, pausedAt: D(2026, 11, 27) }, hoje))).toEqual({ texto: 'Passou do limite de trancamento há 3 dias', alerta: true });
    expect(avisoDoTrancado(trancamentoDisponivel({ ...base, pausedAt: D(2026, 11, 29) }, hoje))).toEqual({ texto: 'Passou do limite de trancamento há 1 dia', alerta: true });
    expect(avisoDoTrancado(trancamentoDisponivel({ ...base, pausedAt: D(2026, 12, 1) }, hoje))).toEqual({ texto: 'Resta 1 dia de trancamento', alerta: false });
  });

  it('barra quando não sobra dia ou vez, e quando o contrato não tranca', () => {
    const semDias = { status: 'ativo', trancamentoRegra: regra, pausedDaysTotal: 90, pauseHistory: [{}] };
    expect(trancamentoDisponivel(semDias, hoje)).toMatchObject({ pode: false, motivo: 'Este contrato já usou os 90 dias de trancamento.' });
    const semVezes = { status: 'ativo', trancamentoRegra: regra, pausedDaysTotal: 10, pauseHistory: [{}, {}] };
    expect(trancamentoDisponivel(semVezes, hoje)).toMatchObject({ pode: false, motivo: 'Este contrato já usou as 2 vezes de trancamento.' });
    const umaVez = { status: 'ativo', trancamentoRegra: { permite: true, maxDias: null, maxVezes: 1 }, pauseHistory: [{}] };
    expect(trancamentoDisponivel(umaVez, hoje)).toMatchObject({ pode: false, motivo: 'Este contrato já usou a vez de trancamento.' });
    const naoTranca = { status: 'ativo', trancamentoRegra: { permite: false } };
    expect(trancamentoDisponivel(naoTranca, hoje)).toMatchObject({ pode: false, motivo: 'Este contrato não permite trancamento.' });
  });

  it('o que resta fala no singular e no plural', () => {
    const so = (r, usados = {}) => restaTrancamentoTexto(trancamentoDisponivel({ status: 'ativo', trancamentoRegra: r, ...usados }, hoje));
    expect(so({ permite: true, maxDias: 1, maxVezes: null })).toBe('Resta 1 dia de trancamento.');
    expect(so({ permite: true, maxDias: null, maxVezes: 2 })).toBe('Restam 2 vezes de trancamento.');
    expect(so({ permite: true, maxDias: 30, maxVezes: 3 }, { pauseHistory: [{}, {}] })).toBe('Restam 30 dias e 1 vez de trancamento.');
    expect(so({ permite: false })).toBeNull();
  });

  it('na reativação, quanto o total passou do limite', () => {
    const c = { trancamentoRegra: regra, pausedDaysTotal: 70 };
    expect(passouDoLimiteNaReativacao(c, 20)).toBe(0);
    expect(passouDoLimiteNaReativacao(c, 25)).toBe(5);
    expect(passouDoLimiteNaReativacao({ pausedDaysTotal: 500 }, 30)).toBe(0);
    expect(passouDoLimiteNaReativacao({ trancamentoRegra: { permite: true, maxDias: null, maxVezes: 1 }, pausedDaysTotal: 500 }, 30)).toBe(0);
  });

  it('o aviso do parcelamento na venda', () => {
    expect(parcelasAvisoTexto({ parcelasCartao: 12 })).toBe('Pode parcelar em até 12x no cartão');
    expect(parcelasAvisoTexto({})).toBe('Só à vista');
  });
});

// Comissão no contrato (spec 2026-11-29-comissao-no-contrato-e-metas, Parte 1).
describe('comissão no contrato', () => {
  it('o plano sem os campos gera comissão, sem valor por venda e com 100% na meta', () => {
    expect(regraDeComissao({})).toEqual({ geraComissao: true, comissaoPorVendaCentavos: 0, percentualMeta: 100 });
    expect(regraDeComissao(null)).toEqual({ geraComissao: true, comissaoPorVendaCentavos: 0, percentualMeta: 100 });
  });

  it('lê os três campos, e o que sai da faixa volta ao padrão', () => {
    expect(regraDeComissao({ geraComissao: false, comissaoPorVendaCentavos: 3000, percentualMeta: 50 })).toEqual({ geraComissao: false, comissaoPorVendaCentavos: 3000, percentualMeta: 50 });
    expect(regraDeComissao({ percentualMeta: 0 }).percentualMeta).toBe(0);
    expect(regraDeComissao({ percentualMeta: 120 }).percentualMeta).toBe(100);
    expect(regraDeComissao({ comissaoPorVendaCentavos: -5 }).comissaoPorVendaCentavos).toBe(0);
    expect(regraDeComissao({ comissaoPorVendaCentavos: 12.5 }).comissaoPorVendaCentavos).toBe(0);
  });

  it('o contrato vendido lê a cópia, e sem ela vale o padrão', () => {
    expect(comissaoDoContrato({})).toEqual({ geraComissao: true, comissaoPorVendaCentavos: 0, percentualMeta: 100 });
    expect(comissaoDoContrato({ comissaoRegra: { geraComissao: true, comissaoPorVendaCentavos: 3000, percentualMeta: 50 } }).percentualMeta).toBe(50);
  });

  // O valor por venda mora nas regras de Comissões (spec 2026-11-29-comissoes):
  // a coluna não o mostra mais, nem quando o plano ainda tem o campo antigo.
  it('o texto da coluna Comissão', () => {
    expect(comissaoTexto({ geraComissao: true, comissaoPorVendaCentavos: 3000, percentualMeta: 50 })).toBe('50% na meta');
    expect(comissaoTexto({ geraComissao: true, comissaoPorVendaCentavos: 0, percentualMeta: 100 })).toBe('100% na meta');
    expect(comissaoTexto({ geraComissao: false, comissaoPorVendaCentavos: 0, percentualMeta: 100 })).toBe('Não gera');
    expect(comissaoTexto({ geraComissao: false, comissaoPorVendaCentavos: 0, percentualMeta: 50 })).toBe('Não gera, 50% na meta');
  });

  // A "Comissão por venda" saiu da gaveta (spec 2026-11-29-comissoes): o
  // rascunho não tem o campo, e a gravação, com merge, não leva a chave, para o
  // valor antigo ficar no plano até a migração das Comissões.
  it('o rascunho, a validação e a gravação do Gera comissão e do percentual da meta', () => {
    const d = rascunhoDoPlano({ name: 'Flow', value: 2988, geraComissao: true, comissaoPorVendaCentavos: 3000, percentualMeta: 50 });
    expect(d).toMatchObject({ geraComissao: true, percentualMeta: '50' });
    expect(d).not.toHaveProperty('comissao');
    expect(problemaDoContrato(planoNovo({ percentualMeta: '101' }), [])).toMatchObject({ field: 'percentualMeta', message: 'O percentual da meta vai de 0 a 100.' });
    expect(problemaDoContrato(planoNovo({ percentualMeta: '' }), [])).toMatchObject({ field: 'percentualMeta' });
    const gravado = planoDoRascunho(planoNovo({ percentualMeta: '50' }));
    expect(gravado).toMatchObject({ geraComissao: true, percentualMeta: 50 });
    expect(gravado).not.toHaveProperty('comissaoPorVendaCentavos');
    expect(planoDoRascunho(planoNovo({ geraComissao: false, percentualMeta: '0' }))).toMatchObject({ geraComissao: false, percentualMeta: 0 });
  });
});


// Adicional de modalidade (spec 2026-11-30-adicional-de-modalidade-design): o
// plano guarda os ids que aceita, e a tabela ganha um bloco no fim.
describe('adicionais aceitos pelo plano', () => {
  const catalogo = [
    { id: 'a1', name: 'Musculação', modalidadeId: 'm1', valorMensal: 9.9, ativo: true },
    { id: 'a2', name: 'Pilates', modalidadeId: 'm2', valorMensal: 20, ativo: true },
    { id: 'a3', name: 'Funcional', modalidadeId: 'm3', valorMensal: 15, ativo: false },
  ];

  it('o plano antigo, sem a chave, rascunha lista vazia', () => {
    expect(rascunhoDoPlano({ name: 'Flow', value: 100 }).adicionaisAceitos).toEqual([]);
    expect(rascunhoDoPlano({ name: 'Flow', value: 100, adicionaisAceitos: 'x' }).adicionaisAceitos).toEqual([]);
    expect(rascunhoDoPlano({ name: 'Flow', value: 100, adicionaisAceitos: ['a1'] }).adicionaisAceitos).toEqual(['a1']);
  });

  it('só se oferece o adicional ativo cuja modalidade o plano ainda não tem', () => {
    expect(adicionaisParaPlano(catalogo, ['m2']).map((a) => a.id)).toEqual(['a1']);
    expect(adicionaisParaPlano(catalogo, []).map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(adicionaisParaPlano(null, ['m1'])).toEqual([]);
  });

  it('só descarta o aceito redundante: conhecido e com a modalidade já no plano', () => {
    const d = planoNovo({ modalityIds: ['m2'], adicionaisAceitos: ['a1', 'a2', 'a3', 'sumiu', 'a1'] });
    // a2 é redundante (o plano tem m2); o desligado a3, o desconhecido e o a1 ficam, sem repetir.
    expect(planoDoRascunho(d, catalogo).adicionaisAceitos).toEqual(['a1', 'a3', 'sumiu']);
    expect(planoDoRascunho(planoNovo({ modalityIds: ['m2'], adicionaisAceitos: [] }), catalogo).adicionaisAceitos).toEqual([]);
  });

  it('catálogo vazio, ausente ou não carregado não apaga os aceitos', () => {
    const d = planoNovo({ modalityIds: ['m2'], adicionaisAceitos: ['a1', 'a2'] });
    expect(planoDoRascunho(d, []).adicionaisAceitos).toEqual(['a1', 'a2']);
    expect(planoDoRascunho(d).adicionaisAceitos).toEqual(['a1', 'a2']);
    expect(planoDoRascunho(d, null).adicionaisAceitos).toEqual(['a1', 'a2']);
  });

  it('diz quais planos aceitam um adicional', () => {
    const planos = [{ id: 'p1', adicionaisAceitos: ['a1'] }, { id: 'p2' }, { id: 'p3', adicionaisAceitos: ['a1', 'a2'] }];
    expect(planosQueAceitam('a1', planos).map((p) => p.id)).toEqual(['p1', 'p3']);
    expect(planosQueAceitam(null, planos)).toEqual([]);
  });

  it('a tabela leva o bloco dos adicionais, com filtro e contagem', () => {
    const planos = [{ id: 'b', name: 'Start', modalityIds: ['m1'] }];
    const tipos = [{ id: 'f1', name: 'Pilates', modalidadeId: 'm2' }];
    const r = linhasDeContratos(planos, tipos, { adicionais: catalogo });
    expect(r.adicionais.map((a) => a.id)).toEqual(['a1', 'a2', 'a3']);
    expect(r.contagem).toEqual({ todos: 5, contratos: 1, freepass: 1, adicionais: 3 });
    expect(linhasDeContratos(planos, tipos, { adicionais: catalogo, tipo: 'adicionais' })).toMatchObject({ contratos: [], freepass: [] });
    expect(linhasDeContratos(planos, tipos, { adicionais: catalogo, tipo: 'contratos' }).adicionais).toEqual([]);
    expect(linhasDeContratos(planos, tipos, { adicionais: catalogo, tipo: 'freepass' }).adicionais).toEqual([]);
    const m2 = linhasDeContratos(planos, tipos, { adicionais: catalogo, modalidade: 'm2' });
    expect(m2.adicionais.map((a) => a.id)).toEqual(['a2']);
    expect(m2.contagem.adicionais).toBe(1);
  });

  it('o adicional fora da venda vai para o fim do bloco', () => {
    const r = linhasDeContratos([], [], { adicionais: [catalogo[2], catalogo[0]] });
    expect(r.adicionais.map((a) => a.id)).toEqual(['a1', 'a3']);
  });
});
