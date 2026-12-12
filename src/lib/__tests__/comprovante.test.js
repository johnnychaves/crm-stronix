// src/lib/__tests__/comprovante.test.js
// O comprovante do recebimento (spec 2026-12-01-financeiro-c, Parte 2): a
// cópia que não muda, o código, o link público, o nome de cada linha, a forma
// e a mensagem do Enviar. Nunca leva CPF, telefone nem endereço do aluno.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  codigoDoComprovante, linkDoComprovante, itemDoComprovante, montarComprovante, comprovanteDoRecebimento,
  nomeDoItem, formaTexto, mensagemDoComprovante, CHAVES_DO_COMPROVANTE, ID_COMPROVANTE_RE, STATUS_COMPROVANTE,
} from '../financeiro/comprovante.js';

const ID = 'x7k2AbCdEfGhIjKlMnOp';
const T2 = { id: 't2', leadId: 'l1', contratoId: 'k1', rotulo: '2 de 10', vencimento: '2026-11-20', valorCentavos: 13080 };
const ITEM = itemDoComprovante(T2, { pagoCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 });
const BASE = {
  id: ID, tenantId: 'acad', leadId: 'l1', contratoId: 'k1', aluno: ' Mariana Teste ', plano: 'Clube+ Start', itens: [ITEM],
  forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', data: '2026-12-01', recebidoPorId: 'c1', recebidoPorNome: 'Ana Souza',
};

describe('comprovante.js', () => {
  it('não importa pacote: a api/ também lê este arquivo', () => {
    const src = readFileSync(new URL('../financeiro/comprovante.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});

describe('código, link e id', () => {
  it('o código é a data do recebimento e os 4 primeiros caracteres do id, em maiúsculas', () => {
    expect(codigoDoComprovante('2026-12-01', ID)).toBe('REC-20261201-X7K2');
  });

  it('o link é o endereço oficial, com a academia e o id', () => {
    expect(linkDoComprovante('academia-alpha', ID)).toBe(`https://stronilead.com.br/c/academia-alpha/${ID}`);
  });

  it('na STRONIX Gestão, o link sai do gestaostronix.com.br', () => {
    expect(linkDoComprovante('academia-alpha', ID, ['faltosos'])).toBe(`https://gestaostronix.com.br/c/academia-alpha/${ID}`);
  });

  it('o id do Firestore tem 20 letras e números', () => {
    expect(ID_COMPROVANTE_RE.test(ID)).toBe(true);
    expect(ID_COMPROVANTE_RE.test('curto')).toBe(false);
    expect(ID_COMPROVANTE_RE.test(`${ID.slice(0, 19)}-`)).toBe(false);
  });
});

describe('montarComprovante', () => {
  it('monta a cópia com as chaves da spec, sem o criadoEm, e soma o total', () => {
    const c = montarComprovante(BASE);
    expect(Object.keys(c).sort()).toEqual(CHAVES_DO_COMPROVANTE.filter((k) => k !== 'criadoEm').sort());
    expect(c).toMatchObject({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', codigo: 'REC-20261201-X7K2', status: STATUS_COMPROVANTE.VALIDO,
      aluno: 'Mariana Teste', plano: 'Clube+ Start', totalCentavos: 13390, tituloIds: ['t2'],
      forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', data: '2026-12-01',
      recebidoPorId: 'c1', recebidoPorNome: 'Ana Souza', acrescimoDispensado: null, cancelamento: null,
    });
    expect(ITEM).toEqual({ tituloId: 't2', rotulo: '2 de 10', descricao: null, vencimento: '2026-11-20', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 });
  });

  it('a dispensa guarda só o motivo', () => {
    expect(montarComprovante({ ...BASE, dispensaMotivo: ' Primeira vez ' }).acrescimoDispensado).toEqual({ motivo: 'Primeira vez' });
  });

  it('sem plano e sem contrato, os dois ficam null', () => {
    const c = montarComprovante({ ...BASE, contratoId: undefined, plano: '  ' });
    expect(c.contratoId).toBe(null);
    expect(c.plano).toBe(null);
  });

  it('nunca leva CPF, telefone nem endereço', () => {
    const json = JSON.stringify(montarComprovante(BASE));
    expect(json).not.toMatch(/cpf|whatsapp|telefone|endereco|phone/i);
  });
});

describe('comprovanteDoRecebimento (Gerar comprovante)', () => {
  const pago = { ...T2, status: 'pago', recebimento: { valorCentavos: 13080, forma: 'Pix', vezesCartao: null, bandeira: null, data: '2026-11-25', porId: 'c9', porNome: 'Bia' } };

  it('usa o recebimento gravado e quem recebeu; o recebimento antigo, sem multa, conta zero', () => {
    const c = comprovanteDoRecebimento({ id: ID, tenantId: 'acad', lead: { id: 'l1', name: 'Mariana Teste' }, plano: 'Clube+ Start', titulo: pago });
    expect(c).toMatchObject({
      codigo: 'REC-20261125-X7K2', leadId: 'l1', contratoId: 'k1', aluno: 'Mariana Teste', totalCentavos: 13080,
      forma: 'Pix', recebidoPorId: 'c9', recebidoPorNome: 'Bia', tituloIds: ['t2'], acrescimoDispensado: null,
    });
    expect(c.itens[0]).toMatchObject({ valorCentavos: 13080, multaCentavos: 0, jurosCentavos: 0 });
  });

  it('a dispensa do recebimento vira o motivo, e a multa e os juros entram no total', () => {
    const comDispensa = { ...pago, recebimento: { ...pago.recebimento, multaCentavos: 0, jurosCentavos: 0, acrescimoDispensado: { motivo: 'Primeira vez', multaCentavos: 262, jurosCentavos: 48 } } };
    expect(comprovanteDoRecebimento({ id: ID, tenantId: 'acad', lead: {}, titulo: comDispensa }).acrescimoDispensado).toEqual({ motivo: 'Primeira vez' });
    const comAcrescimo = { ...pago, recebimento: { ...pago.recebimento, multaCentavos: 262, jurosCentavos: 48 } };
    expect(comprovanteDoRecebimento({ id: ID, tenantId: 'acad', lead: {}, titulo: comAcrescimo }).totalCentavos).toBe(13390);
  });
});

describe('textos', () => {
  it('o nome da linha: no contrato o rótulo legível, na avulsa a descrição', () => {
    expect(nomeDoItem({ rotulo: '2 de 10', descricao: null }, true)).toBe('Parcela 2 de 10');
    expect(nomeDoItem({ rotulo: 'Entrada', descricao: 'Matrícula' }, true)).toBe('Entrada');
    expect(nomeDoItem({ rotulo: 'Avulsa', descricao: 'Camiseta' }, false)).toBe('Camiseta');
  });

  it('a forma diz a bandeira e, no crédito, as vezes', () => {
    expect(formaTexto({ forma: 'Cartão de crédito', vezesCartao: 3, bandeira: 'Visa' })).toBe('Cartão de crédito Visa, 3x');
    expect(formaTexto({ forma: 'Cartão de crédito', vezesCartao: null, bandeira: null })).toBe('Cartão de crédito, 1x');
    expect(formaTexto({ forma: 'Cartão de débito', vezesCartao: 1, bandeira: 'Elo' })).toBe('Cartão de débito Elo');
    expect(formaTexto({ forma: 'Pix' })).toBe('Pix');
  });

  it('a mensagem do Enviar', () => {
    const c = { contratoId: 'k1', plano: 'Clube+ Start', totalCentavos: 13390, itens: [ITEM] };
    expect(mensagemDoComprovante({ primeiroNome: 'Mariana', comprovante: c, link: 'L' }))
      .toBe('Olá, Mariana! Recebemos R$ 133,90 da Parcela 2 de 10 do Clube+ Start. Seu comprovante: L');
    expect(mensagemDoComprovante({ primeiroNome: 'Mariana', comprovante: { ...c, itens: [{ ...ITEM, rotulo: 'Restante' }] }, link: 'L' }))
      .toBe('Olá, Mariana! Recebemos R$ 133,90 do Restante do Clube+ Start. Seu comprovante: L');
    expect(mensagemDoComprovante({ primeiroNome: 'Mariana', comprovante: { ...c, itens: [ITEM, ITEM] }, link: 'L' }))
      .toBe('Olá, Mariana! Recebemos R$ 133,90 de 2 parcelas do Clube+ Start. Seu comprovante: L');
    const avulsa = { contratoId: null, plano: null, totalCentavos: 5000, itens: [{ rotulo: 'Avulsa', descricao: 'Camiseta', valorCentavos: 5000 }] };
    expect(mensagemDoComprovante({ primeiroNome: '', comprovante: avulsa, link: 'L' }))
      .toBe('Olá! Recebemos R$ 50,00 referente a Camiseta. Seu comprovante: L');
  });
});
