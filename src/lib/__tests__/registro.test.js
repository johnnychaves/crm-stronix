// src/lib/__tests__/registro.test.js
// A forma das linhas do Registro geral (src/lib/registro.js): as chaves, o
// antes e o depois, os dias que o fim do contrato andou e os textos prontos.
import { describe, expect, it } from 'vitest';
import {
  CHAVES_DO_REGISTRO, TIPOS_REGISTRO, CATEGORIAS_REGISTRO, CATEGORIAS_DO_SERVIDOR, dataTexto, diasEntre, diasTexto, montarRegistro,
  mudancasDoContrato, registroDoContrato, registroDaVenda, registroDoRecebimento, registroDoConsultor,
  registroDasParcelasDoContrato, registroDaParcela,
} from '../registro.js';

const appUser = { id: 'u1', name: 'Carlos Mendes', authUid: 'auth-1' };
const lead = { id: 'l1', name: 'Mariana Couto', currentPlanName: 'Musculação Anual' };
const semGravadas = CHAVES_DO_REGISTRO.filter((k) => k !== 'tenantId' && k !== 'em').sort();

describe('montarRegistro', () => {
  it('devolve todas as chaves do documento, menos academia e hora, que a gravação põe', () => {
    const r = montarRegistro({ tipo: 'consultor_trocado', leadId: 'l1', appUser });
    expect(Object.keys(r).sort()).toEqual(semGravadas);
    expect(r).toMatchObject({ categoria: 'responsaveis', titulo: 'Consultor responsável trocado', porAuthUid: 'auth-1', origem: 'tela', dias: null, motivo: null });
  });

  it('sem login vinculado ou sem lead, não monta (a regra recusaria o lote inteiro)', () => {
    expect(montarRegistro({ tipo: 'consultor_trocado', leadId: 'l1', appUser: { id: 'u1' } })).toBeNull();
    expect(montarRegistro({ tipo: 'consultor_trocado', leadId: null, appUser })).toBeNull();
  });

  it('recusa tipo que não existe', () => {
    expect(() => montarRegistro({ tipo: 'outro', leadId: 'l1', appUser })).toThrow();
  });

  it('corta textos longos e limita as listas', () => {
    const r = montarRegistro({
      tipo: 'parcela_cancelada', leadId: 'l1', appUser, motivo: 'x'.repeat(900),
      linhas: Array.from({ length: 30 }, (_, i) => ({ rotulo: `L${i}`, valor: 'y'.repeat(300) })),
    });
    expect(r.motivo.length).toBe(500);
    expect(r.linhas).toHaveLength(20);
    expect(r.linhas[0].valor.length).toBe(200);
  });

  it('linha sem valor fica de fora; mudança igual também', () => {
    const r = montarRegistro({ tipo: 'parcela_cancelada', leadId: 'l1', appUser, linhas: [{ rotulo: 'A', valor: null }, { rotulo: 'B', valor: '1' }] });
    expect(r.linhas).toEqual([{ rotulo: 'B', valor: '1' }]);
  });

  it('todo tipo tem uma categoria conhecida', () => {
    for (const t of Object.values(TIPOS_REGISTRO)) expect([...CATEGORIAS_REGISTRO, ...CATEGORIAS_DO_SERVIDOR]).toContain(t.categoria);
  });
});

describe('datas e dias', () => {
  it('formata AAAA-MM-DD sem fuso e Date em Brasília', () => {
    expect(dataTexto('2026-12-15')).toBe('15/12/2026');
    expect(dataTexto(new Date('2027-01-16T02:00:00Z'))).toBe('15/01/2027');
    expect(dataTexto(null)).toBeNull();
  });

  it('conta os dias do calendário entre os dois fins', () => {
    expect(diasEntre(new Date('2027-01-15T12:00:00-03:00'), new Date('2027-01-29T08:00:00-03:00'))).toBe(14);
    expect(diasEntre(null, new Date())).toBeNull();
    expect(diasTexto(14)).toBe('+14 dias');
    expect(diasTexto(-1)).toBe('−1 dia');
  });
});

describe('contrato', () => {
  const contract = { id: 'c1', planName: 'Musculação Anual', value: 2400, endsAt: new Date('2027-01-15T12:00:00-03:00'), status: 'ativo' };

  it('só as chaves do patch que mudaram', () => {
    expect(mudancasDoContrato(contract, { endsAt: new Date('2027-01-29T12:00:00-03:00'), planName: 'Musculação Anual', value: 2279 })).toEqual([
      { rotulo: 'Fim do contrato', antes: '15/01/2027', depois: '29/01/2027' },
      { rotulo: 'Valor', antes: 'R$ 2.400,00', depois: 'R$ 2.279,00' },
    ]);
  });

  it('o Corrigir que muda o fim guarda os dias e o motivo; o contrato ligado entra com o rótulo dele', () => {
    const r = registroDoContrato({
      acao: 'corrigir', lead, appUser, contract,
      contractPatch: { endsAt: new Date('2027-01-29T12:00:00-03:00') },
      linkedContract: { endsAt: new Date('2027-02-01T12:00:00-03:00') },
      linkedContractPatch: { endsAt: new Date('2027-01-28T12:00:00-03:00') },
      motivo: 'Compensação da reforma',
    });
    expect(r).toMatchObject({ tipo: 'contrato_corrigido', categoria: 'contrato', alvo: 'Musculação Anual', dias: 14, motivo: 'Compensação da reforma', contratoId: 'c1', leadNome: 'Mariana Couto' });
    expect(r.mudancas.map((m) => m.rotulo)).toEqual(['Fim do contrato', 'Fim do contrato (contrato ligado)']);
  });

  it('trancar mostra a situação de antes e de depois', () => {
    const r = registroDoContrato({ acao: 'trancar', lead, appUser, contract, contractPatch: { status: 'trancado' }, motivo: 'Viagem' });
    expect(r.mudancas).toEqual([{ rotulo: 'Situação', antes: 'Ativo', depois: 'Trancado' }]);
    expect(r.dias).toBeNull();
  });

  it('ação desconhecida não registra', () => {
    expect(registroDoContrato({ acao: 'outra', lead, appUser, contract, contractPatch: {} })).toBeNull();
  });

  it('a venda traz valor, vigência, responsável, parcelas e o fim do renovado', () => {
    const r = registroDaVenda({
      lead, appUser, contratoId: 'c2', renovacao: true,
      contract: { planName: 'Musculação Anual', value: 2400, startsAt: new Date('2027-01-10T12:00:00-03:00'), endsAt: new Date('2028-01-10T12:00:00-03:00'), consultantName: 'Ana Souza' },
      previousContract: contract, previousPatch: { endsAt: new Date('2027-01-09T12:00:00-03:00') },
      titulos: [{ valorCentavos: 120000 }, { valorCentavos: 120000 }],
    });
    expect(r.tipo).toBe('renovacao_lancada');
    expect(r.linhas).toEqual([
      { rotulo: 'Valor', valor: 'R$ 2.400,00' },
      { rotulo: 'Vigência', valor: '10/01/2027 a 10/01/2028' },
      { rotulo: 'Responsável pela venda', valor: 'Ana Souza' },
      { rotulo: 'Parcelas', valor: '2 parcelas, R$ 2.400,00' },
    ]);
    expect(r.mudancas).toEqual([{ rotulo: 'Fim do contrato renovado', antes: '15/01/2027', depois: '09/01/2027' }]);
  });

  it('a venda com troca de responsável vira mudança, com o motivo', () => {
    const r = registroDaVenda({ lead, appUser, contratoId: 'c3', contract: { planName: 'P', value: 100, consultantName: 'Ana', responsavelTrocado: { deNome: 'Bia', motivo: 'Ana atendeu' } } });
    expect(r.tipo).toBe('contrato_lancado');
    expect(r.mudancas).toEqual([{ rotulo: 'Responsável pela venda', antes: 'Bia', depois: 'Ana' }]);
    expect(r.motivo).toBe('Ana atendeu');
  });

  it('as parcelas do desfecho: valor novo, canceladas com rótulo e a nova', () => {
    const r = registroDasParcelasDoContrato({
      tipo: 'parcelas_corrigidas', lead, appUser, contratoId: 'c1',
      corrigidas: [{ id: 't1', rotulo: 'Parcela 5 de 12', vencimento: '2026-12-15', de: 18990, para: 17000 }],
      canceladas: ['t2', 't9'],
      nova: { valorCentavos: 5000, vencimento: '2027-01-05' },
      parcelas: [{ id: 't2', rotulo: 'Parcela 6 de 12', vencimento: '2027-01-15', valorCentavos: 18990 }],
    });
    expect(r.mudancas).toEqual([{ rotulo: 'Parcela 5 de 12, vence 15/12/2026', antes: 'R$ 189,90', depois: 'R$ 170,00' }]);
    expect(r.linhas).toEqual([
      { rotulo: 'Cancelada: Parcela 6 de 12, vence 15/01/2027', valor: 'R$ 189,90' },
      { rotulo: 'Cancelada', valor: '1 parcela' },
      { rotulo: 'Nova: Diferença do contrato', valor: 'R$ 50,00, vence 05/01/2027' },
    ]);
    expect(r.tituloIds).toEqual(['t1', 't2', 't9']);
  });

  it('sem parcela mexida, nada', () => {
    expect(registroDasParcelasDoContrato({ tipo: 'parcelas_corrigidas', lead, appUser })).toBeNull();
  });
});

describe('parcelas e consultor', () => {
  it('o recebimento soma os títulos e diz forma, restante e dispensa', () => {
    const r = registroDoRecebimento({
      lead, appUser, forma: 'Cartão de crédito', vezesCartao: 3, data: '2026-12-03', vencimentoRestante: '2026-12-20',
      dispensa: 'Primeiro atraso', comprovante: 'REC-20261203-7KQ2',
      itens: [
        { titulo: { id: 't1', contratoId: 'c1', rotulo: 'Parcela 4 de 12' }, pagoCentavos: 18990, acrescimoCentavos: 0, restanteCentavos: 0 },
        { titulo: { id: 't2', contratoId: 'c1', rotulo: 'Parcela 5 de 12' }, pagoCentavos: 10000, acrescimoCentavos: 0, restanteCentavos: 8990 },
      ],
    });
    expect(r).toMatchObject({ tipo: 'parcela_recebida', alvo: 'Parcela 4 de 12, Parcela 5 de 12', contratoId: 'c1', tituloIds: ['t1', 't2'], motivo: 'Multa e juros dispensados: Primeiro atraso' });
    expect(r.linhas).toEqual([
      { rotulo: 'Valor', valor: 'R$ 289,90' },
      { rotulo: 'Forma', valor: 'Cartão de crédito em 3x' },
      { rotulo: 'Data do pagamento', valor: '03/12/2026' },
      { rotulo: 'Restante', valor: 'R$ 89,90, vence 20/12/2026' },
      { rotulo: 'Comprovante', valor: 'REC-20261203-7KQ2' },
    ]);
  });

  it('a avulsa leva a descrição no nome, e o lead sai da parcela quando a tela não manda', () => {
    const r = registroDaParcela({ tipo: 'parcela_cancelada', appUser, titulo: { id: 't3', leadId: 'l9', contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta' } });
    expect(r).toMatchObject({ leadId: 'l9', alvo: 'Avulsa · Camiseta', contratoId: null, tituloIds: ['t3'] });
  });

  it('a troca de consultor diz de quem para quem, pela ficha ou pelo Migrar leads', () => {
    expect(registroDoConsultor({ lead, appUser, deNome: 'Beatriz Lima', paraNome: 'Ana Souza', parcelas: 2 })).toMatchObject({
      tipo: 'consultor_trocado', mudancas: [{ rotulo: 'Consultor', antes: 'Beatriz Lima', depois: 'Ana Souza' }],
      linhas: [{ rotulo: 'Parcelas que mudaram de dono', valor: '2' }],
    });
    expect(registroDoConsultor({ lead, appUser, deNome: null, paraNome: 'Ana', via: 'migrar' })).toMatchObject({
      tipo: 'consultor_migrado', mudancas: [{ rotulo: 'Consultor', antes: 'Sem responsável', depois: 'Ana' }], linhas: [],
    });
  });
});
