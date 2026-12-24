// As contas da aba Notas fiscais, do Ver recebimento e da ficha.
import { describe, expect, it } from 'vitest';
import { configNotaFiscal } from '../notaFiscal/config.js';
import {
  avisoAoDesfazer, avisoDoPrazo, cancelamentoRecusado, grupoDaNota, janelaDoMes, linhasDoContador, notasDoRecorte, notasDoTitulo, notasPorDia, pdfDaNota, precisamDeVoce,
  recebidosSemNota, resumoDoCartao, resumoDoMes, estadoDaNota, textoDaNota, notaEmDestaque, seloDaNota, semNotaDoMes, somarMeses, temNotaFiscal,
} from '../notaFiscalMes.js';

const HOJE = '2026-12-22';
const nota = (over = {}) => ({
  id: 'n1', leadId: 'l1', nome: 'Ana', contratoId: 'k1', plano: 'Clube+ Flow', comprovanteId: 'c1', tituloIds: ['t1'], parte: 1, partes: 1,
  valorCentavos: 10000, emitirEm: HOJE, forma: 'Pix', status: 'autorizada', donoAuthUid: 'uid1', tomador: { nome: 'Ana', cpfFinal: '09' },
  emissor: { numero: '482', codigoVerificacao: 'ABC', pdfUrl: 'https://f/482.pdf', xmlUrl: 'https://f/482.xml' }, ...over,
});

it('a tela da nota só existe para quem já ligou a emissão', () => {
  expect(temNotaFiscal(null)).toBe(false);
  expect(temNotaFiscal(configNotaFiscal(null))).toBe(false);
  expect(temNotaFiscal(configNotaFiscal({ notaFiscal: { desde: '2026-12-01' } }))).toBe(true);
});

it('os meses viram o ano, e a janela vai até o último dia', () => {
  expect(somarMeses('2026-12', 1)).toBe('2027-01');
  expect(somarMeses('2027-01', -2)).toBe('2026-11');
  expect(janelaDoMes('2028-02')).toEqual({ de: '2028-02-01', ate: '2028-02-29' });
});

describe('a situação de cada nota', () => {
  it('a que espera o Emitir de um repasse futuro conta com as agendadas, e hoje passa a pedir a pessoa', () => {
    const futura = nota({ status: 'aguardando', emitirEm: '2027-01-21', emissor: null });
    expect(grupoDaNota(futura, HOJE)).toBe('agendadas');
    expect(seloDaNota(futura, HOJE).texto).toBe('Emitir em 21/01');
    expect(grupoDaNota(futura, '2027-01-21')).toBe('voce');
    expect(precisamDeVoce([futura], HOJE)).toEqual([]);
  });
  it('precisam de você: a que não saiu vem antes, da mais antiga para a mais nova', () => {
    const lista = [
      nota({ id: 'espera', status: 'aguardando', emitirEm: '2026-12-01' }), nota({ id: 'erro2', status: 'erro', emitirEm: '2026-12-10' }),
      nota({ id: 'ok' }), nota({ id: 'erro1', status: 'erro', emitirEm: '2026-11-10' }),
    ];
    expect(precisamDeVoce(lista, HOJE).map((n) => n.id)).toEqual(['erro1', 'erro2', 'espera']);
  });
});

it('o mês em nota soma o que saiu e o que vai sair; a cancelada e a que não sai ficam fora', () => {
  const r = resumoDoMes([
    nota(), nota({ status: 'processando', valorCentavos: 200 }), nota({ status: 'erro', valorCentavos: 30 }),
    nota({ status: 'agendada', valorCentavos: 4 }), nota({ status: 'cancelada', valorCentavos: 9999 }), nota({ status: 'dispensada', valorCentavos: 9999 }),
  ], HOJE);
  expect(r.totalCentavos).toBe(10234);
  expect(r.emitidas).toEqual({ qtd: 1, centavos: 10000 });
  expect(r.canceladas.qtd).toBe(2);
});

describe('o recebido sem nota pelo sistema', () => {
  const pago = (over, rec) => ({ id: 't9', contratoId: 'k1', status: 'pago', valorCentavos: 5000, ...over, recebimento: { valorCentavos: 5000, forma: 'Dinheiro', data: '2026-12-10', ...rec } });
  const config = configNotaFiscal({ notaFiscal: { ligada: true, desde: '2026-12-05', formas: { Dinheiro: 'nao' } } });

  it('separa pela forma que não emite, produto e avulsa, do maior para o menor', () => {
    const r = recebidosSemNota([
      pago(), pago({ id: 'a' }, { multaCentavos: 100 }), pago({ id: 'b', contratoId: null }, { forma: 'Pix', valorCentavos: 700 }),
      pago({ id: 'c', tipo: 'produto' }, { forma: 'Pix', valorCentavos: 900 }), pago({ id: 'd' }, { forma: 'Pix' }),
    ], { config, notas: [] });
    expect(semNotaDoMes(r)).toEqual({ centavos: 11700, partes: [{ rotulo: 'Dinheiro', centavos: 10100 }, { rotulo: 'Produtos', centavos: 900 }, { rotulo: 'Avulsas', centavos: 700 }] });
  });
  it('a parcela da Next Fit aparece com o nome dela', () => {
    const r = recebidosSemNota([pago({ origem: 'nextfit' }, { forma: 'Pix' }), pago({ id: 'g' }, { forma: 'Pix' })], { config, notas: [] });
    expect(semNotaDoMes(r)).toEqual({ centavos: 5000, partes: [{ rotulo: 'Parcelas da Next Fit', centavos: 5000 }] });
  });
  it('não conta o que entrou antes de ligar nem a parcela que tem nota', () => {
    expect(recebidosSemNota([pago({}, { data: '2026-12-04' })], { config, notas: [] })).toEqual([]);
    expect(recebidosSemNota([pago()], { config, notas: [nota({ tituloIds: ['t9'] })] })).toEqual([]);
  });
  it('com a emissão desligada não diz nada', () => {
    expect(recebidosSemNota([pago()], { config: { ...config, ligada: false }, notas: [] })).toEqual([]);
  });
});

it('o recorte por consultor vai pelo contrato e, na avulsa, pelo dono da nota', () => {
  const lista = [nota({ id: 'a' }), nota({ id: 'b', contratoId: 'k2' }), nota({ id: 'c', contratoId: null, donoAuthUid: 'uid1' })];
  const contratos = new Map([['k1', { consultantId: 'u1' }], ['k2', { consultantId: 'u2' }]]);
  const users = [{ id: 'u1', authUid: 'uid1' }, { id: 'u2', authUid: 'uid2' }];
  expect(notasDoRecorte(lista, ['u1'], contratos, users).map((n) => n.id)).toEqual(['a', 'c']);
  expect(notasDoRecorte(lista, [], contratos, users)).toBe(lista);
  expect(notasDoRecorte(null, ['u1'], contratos, users)).toBe(null);
});

describe('as notas de uma parcela', () => {
  it('recebida de novo depois de desfeita, valem as do comprovante mais novo, na ordem das partes', () => {
    const em = (s) => ({ toMillis: () => Date.parse(s) });
    const lista = [
      nota({ id: 'velha', status: 'cancelada', criadoEm: em('2026-12-01T10:00:00Z') }),
      nota({ id: 'n2', comprovanteId: 'c2', parte: 2, criadoEm: em('2026-12-02T10:00:00Z') }), nota({ id: 'n1', comprovanteId: 'c2', parte: 1, criadoEm: em('2026-12-02T10:00:00Z') }),
      nota({ id: 'outra', tituloIds: ['t2'], criadoEm: em('2026-12-09T10:00:00Z') }),
    ];
    expect(notasDoTitulo(lista, 't1').map((n) => n.id)).toEqual(['n1', 'n2']);
    expect(notasDoTitulo(null, 't1')).toEqual([]);
  });
  it('o Desfazer diz o que acontece com elas', () => {
    expect(avisoAoDesfazer([])).toBe('');
    expect(avisoAoDesfazer([nota()])).toBe('A nota fiscal emitida é cancelada junto.');
    expect(avisoAoDesfazer([nota(), nota(), nota({ status: 'agendada' }), nota({ status: 'agendada' })])).toBe('As 2 notas fiscais emitidas são canceladas junto, e as 2 que ainda não saíram não saem mais.');
    expect(avisoAoDesfazer([nota({ status: 'cancelada' })])).toBe('');
  });
  it('cancelar tem o mês da nota como prazo, e o mês que já fechou avisa do contador', () => {
    const saiu = (autorizadaEm) => nota({ emissor: { autorizadaEm } });
    expect(avisoDoPrazo(saiu('2026-12-10T15:00:00Z'), '2026-12-22')).toBe('Cancele até 31/12, o último dia do mês em que a nota saiu.');
    expect(avisoDoPrazo(saiu('2026-11-10T15:00:00Z'), '2026-12-22')).toBe('Esta nota saiu em novembro, e esse mês já fechou no contador. Fale com ele antes de cancelar.');
    // 1h da manhã de 1º de janeiro em Londres ainda é dezembro em Brasília.
    expect(avisoDoPrazo(saiu('2027-01-01T01:00:00Z'), '2027-01-02')).toContain('saiu em dezembro, e');
    expect(avisoAoDesfazer([saiu('2026-11-10T15:00:00Z')], '2026-12-22')).toBe('A nota fiscal emitida é cancelada junto. Tem nota de um mês que já fechou: fale com o contador antes.');
    expect(avisoAoDesfazer([saiu('2026-12-10T15:00:00Z')], '2026-12-22')).toBe('A nota fiscal emitida é cancelada junto.');
  });
  it('no cartão, diz quantas saíram, a próxima e a última', () => {
    const r = resumoDoCartao([nota({ partes: 3 }), nota({ parte: 3, partes: 3, status: 'agendada', emitirEm: '2027-02-22' }), nota({ parte: 2, partes: 3, status: 'agendada', emitirEm: '2027-01-21' })], HOJE);
    expect(r.titulo).toBe('1 de 3 notas emitidas');
    expect(r.frase).toBe('A próxima sai em 21/01/2027.');
    expect(r.lista.map((n) => n.parte)).toEqual([1, 2, 3]);
  });
});

it('a recusa do cancelamento só aparece na nota que segue valendo', () => {
  expect(cancelamentoRecusado(nota({ cancelamento: { erro: 'Fora do prazo.' } }))).toBe('Fora do prazo.');
  expect(cancelamentoRecusado(nota({ status: 'cancelada', cancelamento: { erro: 'x' } }))).toBe('');
});

it('a lista por dia: o mais novo primeiro, as agendadas pelo calendário, sem somar a cancelada', () => {
  const lista = [nota({ emitirEm: '2026-12-20' }), nota({ id: 'h' }), nota({ id: 'x', status: 'cancelada' }), nota({ id: 'g', status: 'agendada', emitirEm: '2026-12-30' }), nota({ id: 'f', status: 'agendada', emitirEm: '2026-12-28' }), nota({ id: 'e', status: 'erro' })];
  const dias = notasPorDia(lista, { hoje: HOJE });
  expect(dias.map((d) => [d.rotulo, d.centavos, d.notas.length])).toEqual([['Hoje, 22/12', 10000, 2], ['20/12, domingo', 10000, 1]]);
  expect(notasPorDia(lista, { filtro: 'agendadas', hoje: HOJE }).map((d) => d.dia)).toEqual(['2026-12-28', '2026-12-30']);
});

it('a planilha do contador leva as emitidas e as canceladas, pelo número, sem o CPF inteiro', () => {
  const linhas = linhasDoContador([nota({ emissor: { numero: '10' } }), nota({ emissor: { numero: '9' }, status: 'cancelada' }), nota({ status: 'agendada' })]);
  expect(linhas.map((l) => [l.numero, l.situacao, l.valor, l.dia, l.cpfFinal])).toEqual([['9', 'Cancelada', '100,00', '22/12/2026', '09'], ['10', 'Emitida', '100,00', '22/12/2026', '09']]);
  expect(pdfDaNota({ emissor: { url: 'https://nfse/1' } })).toBe('https://nfse/1');
});

describe('a janela Recebimento', () => {
  const doze = (st) => Array.from({ length: 12 }, (_, i) => nota({ id: `n${i + 1}`, parte: i + 1, partes: 12, status: st(i), emitirEm: `2027-${String(i + 1).padStart(2, '0')}-20` }));
  const resumo = (st) => { const { titulo, frase } = resumoDoCartao(doze(st), HOJE); return [titulo, frase]; };

  it('o título diz em que pé estão as 12 notas', () => {
    expect(resumo(() => 'agendada')).toEqual(['12 notas agendadas', 'Uma por mês, no dia em que a maquininha repassa o dinheiro.']);
    expect(resumo(() => 'aguardando')[0]).toBe('12 notas para você emitir');
    expect(resumo((i) => (i < 5 ? 'autorizada' : i === 5 ? 'erro' : 'agendada'))).toEqual(['5 de 12 notas emitidas', '1 nota precisa de você. A próxima sai em 20/07/2027.']);
    expect(resumo((i) => (i < 5 ? 'autorizada' : i === 5 ? 'cancelada' : 'dispensada'))).toEqual(['As notas pararam', '5 notas emitidas. As outras foram canceladas ou não vão sair.']);
    expect(resumo(() => 'dispensada')[0]).toBe('Sem nota fiscal');
    expect(resumo(() => 'autorizada')[0]).toBe('As 12 notas saíram');
  });

  it('abre na nota que precisa de alguém, senão na próxima, senão na última', () => {
    const abre = (st) => notaEmDestaque(doze(st), HOJE).parte;
    expect(abre((i) => (i < 5 ? 'autorizada' : i === 7 ? 'erro' : 'agendada'))).toBe(8);
    expect(abre((i) => (i < 5 ? 'autorizada' : 'agendada'))).toBe(6);
    expect(abre(() => 'autorizada')).toBe(12);
    expect(notaEmDestaque([], HOJE)).toBe(null);
  });

  it('cada situação tem a palavra do quadrinho e a frase', () => {
    expect(estadoDaNota(nota({ status: 'dispensada' }), HOJE)).toEqual({ id: 'fora', nome: 'Não vai sair' });
    expect(estadoDaNota(nota({ status: 'aguardando', emitirEm: '2027-01-21' }), HOJE)).toEqual({ id: 'agendada', nome: 'Você emite' });
    expect(textoDaNota(nota({ status: 'agendada', emitirEm: '2027-01-21' }), HOJE).linha).toBe('Sai sozinha em 21/01/2027.');
    expect(textoDaNota(nota({ status: 'cancelada', cancelamento: { motivo: 'Aluno desistiu.' } }), HOJE).linha).toBe('Nº 482. Motivo: Aluno desistiu.');
    expect(textoDaNota(nota({ status: 'cancelando' }), HOJE).titulo).toBe('Cancelando a nota fiscal');
    expect(textoDaNota(nota({ cancelamento: { erro: 'Fora do prazo.' } }), HOJE).linha).toContain('segue valendo: Fora do prazo.');
  });

  it('a nota que saiu depois do dia marcado mostra o dia em que saiu, em Brasília', () => {
    const n = nota({ emitirEm: '2026-12-20', emissor: { numero: '482', autorizadaEm: '2026-12-23T01:30:00Z' } });
    expect(textoDaNota(n, HOJE).linha).toBe('Nº 482, emitida em 22/12/2026.');
  });
});
