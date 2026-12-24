import { describe, it, expect } from 'vitest';
import {
  chamarHoje, contatoNoPedido, contatoNoVencimento, juntarPedidos, pedidoDe, pedidoNovo, podeMarcarPedido, prazoDaConversa, semanaDoTime, situacaoDoPedido, vencimentoDe,
} from '../coordenacao.js';

const dia = (d) => new Date(`${d}T12:00:00-03:00`);
const HOJE = '2026-12-23';
const quando = { agora: dia(HOJE), hojeDia: HOJE, tolerancia: 15 };
const cliente = (fim, extra = {}) => ({
  id: 'l1', lifecycleBucket: 'cliente', lifecycleStage: 'cliente', currentContractId: 'k1', currentContractStatus: 'ativo',
  currentContractStartsAt: dia('2026-01-01'), currentContractEndsAt: dia(fim), ...extra,
});
const quem = { id: 'm-r', name: 'Renata', authUid: 'u-r' };

describe('vencimento', () => {
  it('60 dias é renovação, 61 é só acompanhar, 91 não aparece; vencido vale até a tolerância', () => {
    const area = (fim) => vencimentoDe(cliente(fim), quando)?.area ?? null;
    expect([area('2027-02-21'), area('2027-02-22'), area('2027-03-23'), area('2027-03-24')]).toEqual(['renovacao', 'depois', 'depois', null]);
    expect([area('2026-12-22'), area('2026-12-08'), area('2026-12-07')]).toEqual(['vencido', 'vencido', null]);
  });
  it('quem renova sozinho no cartão sai da lista, e volta se vencer ou trocar de contrato', () => {
    const area = (fim, extra) => vencimentoDe(cliente(fim, extra), quando)?.area ?? null;
    expect(area('2027-01-20', { renovacaoAutomatica: 'k1' })).toBeNull();
    expect(area('2026-12-22', { renovacaoAutomatica: 'k1' })).toBe('vencido');
    expect(area('2027-01-20', { renovacaoAutomatica: 'k0' })).toBe('renovacao');
    expect(area('2027-01-20', { currentContractId: undefined })).toBe('renovacao');
  });
  it('contrato novo começa conversa nova', () => {
    const lead = cliente('2027-01-20');
    const v = vencimentoDe(lead, quando);
    const contato = contatoNoVencimento(lead, v, { canal: 'whatsapp', resultado: 'vai_renovar', observacao: '', quem, agora: dia(HOJE), hojeDia: HOJE, area: 'renovacao' });
    expect(chamarHoje({ ...lead, contatoDaCoordenacao: contato }, v, HOJE)).toBe(false);
    const novo = cliente('2027-01-25', { currentContractId: 'k2', contatoDaCoordenacao: contato });
    expect(chamarHoje(novo, vencimentoDe(novo, quando), HOJE)).toBe(true);
  });
});

describe('quem quer cancelar', () => {
  it('o prazo é o fim do próximo dia útil', () => {
    expect([prazoDaConversa('2026-12-23'), prazoDaConversa('2026-12-25'), prazoDaConversa('2026-12-26')]).toEqual(['2026-12-24', '2026-12-28', '2026-12-28']);
  });
  it('só marca quem tem contrato valendo e nenhuma conversa aberta', () => {
    const novo = pedidoNovo({ origem: 'gestao', quem, motivo: 'tempo', observacao: '', agora: dia(HOJE), hojeDia: HOJE });
    expect(podeMarcarPedido(cliente('2027-01-20'), quando)).toBe(null);
    expect(podeMarcarPedido(cliente('2027-01-20', { currentContractStatus: 'cancelado' }), quando)).toBe('semContrato');
    expect(podeMarcarPedido(cliente('2027-01-20', { pedidoCancelar: novo }), quando)).toBe('jaAberto');
  });
  it('o "quer cancelar" da Meta antiga, que só mora no estado de falta, também abre a conversa', () => {
    const estado = { querCancelarEm: dia(HOJE), querCancelarPorNome: 'Ana' };
    const p = pedidoDe(cliente('2027-01-20'), estado);
    expect(p).toMatchObject({ porNome: 'Ana', origem: 'professor' });
    expect(situacaoDoPedido(p, { valendo: true, ultimaPresenca: null, hojeDia: HOJE })).toBe('conversar');
    const depois = contatoNoPedido(p, { canal: 'ligacao', resultado: 'trancar', observacao: '', pedirAoGestor: '', quem, agora: dia(HOJE), hojeDia: HOJE });
    // O pedido gravado no lead vence o do estado, que é mais velho.
    expect(pedidoDe(cliente('2027-01-20', { pedidoCancelar: { ...depois, abertoEm: dia(HOJE) } }), estado).estado).toBe('trancar');
  });
  it('o sino mostra cada aluno uma vez', () => {
    const r = juntarPedidos([{ id: 'l1', querCancelarAluno: 'Bia' }, { id: 'l2', querCancelarAluno: 'Caio' }], [{ id: 'l1', name: 'Bia', pedidoCancelar: { abertoEm: 5, porNome: 'Renata' } }]);
    expect(r.map((x) => [x.id, x.querCancelarPorNome ?? null])).toEqual([['l1', 'Renata'], ['l2', null]]);
  });
});

it('a semana do time começa na segunda', () => {
  expect([semanaDoTime('2026-12-21'), semanaDoTime('2026-12-27'), semanaDoTime('2026-12-28')]).toEqual(['2026-12-21', '2026-12-21', '2026-12-28']);
});
