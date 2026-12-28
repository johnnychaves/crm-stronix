import { describe, it, expect } from 'vitest';
import { montarContato, montarJaVoltou, textoDoContato, conferirMesmaTarefa, TAREFA_MUDOU } from '../faltosos/contatoDeFalta.js';
import { ABSENCE_CONTACT_TYPE } from '../leads.js';

const AGORA = { __serverTime: true };
const lead = { id: 'l1', name: 'Marina Albuquerque', consultantId: 'c1', consultantAuthUid: 'ac1' };
const quem = { id: 'u6', authUid: 'a6', name: 'Heloísa Prado' };
const estado = { leadId: 'l1', status: 'faltando', professorId: 'p1', urgente: false, inicioFalta: '2026-10-14',
  tarefa: { marco: 30, urgente: false, status: 'pendente', inicioFalta: '2026-10-14', criadaEm: '2026-11-23', importacaoId: 'f', feitaEm: null, feitaPor: null, feitaPorNome: null, canal: null, resultado: null } };

describe('montarContato', () => {
  it('interação no nome de quem registrou e tarefa feita', () => {
    const r = montarContato({ lead, estado, quem, canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'viagem', observacao: ' Volta segunda. ', agora: AGORA });
    expect(r.interacao).toMatchObject({
      type: ABSENCE_CONTACT_TYPE, leadId: 'l1', leadName: 'Marina Albuquerque', consultantName: 'Heloísa Prado',
      leadConsultantId: 'c1', leadConsultantAuthUid: 'ac1', actorId: 'u6', actorAuthUid: 'a6', createdAt: AGORA,
      canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'viagem', marco: 30, urgente: false, inicioFalta: '2026-10-14', professorId: 'p1',
      text: 'Contato de falta (30 dias), WhatsApp: vai voltar (Viagem). Volta segunda.',
    });
    expect(r.estadoPatch).toEqual({
      tarefa: { ...estado.tarefa, status: 'feita', feitaEm: AGORA, feitaPor: 'u6', feitaPorNome: 'Heloísa Prado', canal: 'whatsapp', resultado: 'vai_voltar' },
    });
  });

  it('quer cancelar marca o estado para o sino', () => {
    const r = montarContato({ lead, estado, quem, canal: 'ligacao', resultado: 'quer_cancelar', motivo: 'preco', observacao: '', agora: AGORA });
    expect(r.estadoPatch).toMatchObject({ querCancelarEm: AGORA, querCancelarPorNome: 'Heloísa Prado', querCancelarAluno: 'Marina Albuquerque' });
    expect(r.interacao.text).toBe('Contato de falta (30 dias), Ligação: quer cancelar (Preço).');
  });

  it('no urgente, o texto diz urgente', () => {
    const r = montarContato({ lead, estado: { ...estado, urgente: true }, quem, canal: 'pessoalmente', resultado: 'respondeu', motivo: 'nao_disse', observacao: '', agora: AGORA });
    expect(r.interacao.text).toBe('Contato de falta (urgente), Pessoalmente: respondeu (Não disse).');
  });

  // Lista única (27/12/2026): quem respondeu diz o porquê, e sem resposta não
  // há o que perguntar.
  it('pede o motivo quando houve conversa, e a frase no Outro', () => {
    const montar = (mais) => montarContato({ lead, estado, quem, canal: 'whatsapp', agora: AGORA, ...mais });
    for (const resultado of ['respondeu', 'vai_voltar', 'quer_cancelar']) {
      expect(() => montar({ resultado }), resultado).toThrow('Escolha o motivo.');
      expect(() => montar({ resultado, motivo: 'inventado' }), resultado).toThrow('Escolha o motivo.');
    }
    expect(() => montar({ resultado: 'respondeu', motivo: 'outro', observacao: '  ' })).toThrow('pede uma frase');
    expect(montar({ resultado: 'respondeu', motivo: 'outro', observacao: 'Mudou o turno' }).interacao).toMatchObject({ motivo: 'outro', text: expect.stringContaining('Mudou o turno') });
    expect(montar({ resultado: 'nao_respondeu', motivo: 'preco' }).interacao.motivo ?? null).toBeNull();
  });

  // A regra professorFaltosoOk não aceita chave nova na tarefa.
  it('o motivo mora na interação, nunca na tarefa', () => {
    const r = montarContato({ lead, estado, quem, canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'tempo', agora: AGORA });
    expect(r.interacao.motivo).toBe('tempo');
    expect(r.estadoPatch.tarefa).not.toHaveProperty('motivo');
  });

  it('recusa tarefa que não está pendente, canal ou resultado desconhecido', () => {
    const feita = { ...estado, tarefa: { ...estado.tarefa, status: 'feita' } };
    expect(() => montarContato({ lead, estado: feita, quem, canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'tempo', agora: AGORA })).toThrow();
    const outroPeriodo = { ...estado, tarefa: { ...estado.tarefa, inicioFalta: '2026-08-01' } };
    expect(() => montarContato({ lead, estado: outroPeriodo, quem, canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'tempo', agora: AGORA })).toThrow();
    expect(() => montarContato({ lead, estado, quem, canal: 'fax', resultado: 'vai_voltar', motivo: 'tempo', agora: AGORA })).toThrow();
    expect(() => montarContato({ lead, estado, quem, canal: 'whatsapp', resultado: 'talvez', agora: AGORA })).toThrow();
  });
});

describe('montarJaVoltou', () => {
  it('fecha a tarefa como voltou, sem interação', () => {
    expect(montarJaVoltou({ estado, quem, agora: AGORA })).toEqual({
      tarefa: { ...estado.tarefa, status: 'voltou', feitaEm: AGORA, feitaPor: 'u6', feitaPorNome: 'Heloísa Prado', canal: null, resultado: null },
    });
  });
});

it('a observação vai até 500 caracteres', () => {
  expect(textoDoContato({ marco: 7, urgente: false, canal: 'whatsapp', resultado: 'respondeu', observacao: 'x'.repeat(600) }).length).toBeLessThanOrEqual(560);
});

// A tarefa de risco de abandono (status 'risco', da conta diária pela catraca)
// usa o mesmo Registrar contato e o mesmo Já voltou, com a frase própria.
describe('tarefa de risco de abandono', () => {
  const risco = { leadId: 'l1', status: 'risco', professorId: 'p1', inicioFalta: '2026-08-01',
    tarefa: { tipo: 'risco', marco: null, urgente: false, status: 'pendente', inicioFalta: '2026-11-28', criadaEm: '2026-11-28', importacaoId: 'catraca-2026-11-28', feitaEm: null, feitaPor: null, feitaPorNome: null, canal: null, resultado: null } };

  it('registra o contato com a frase do risco, sem marco', () => {
    const r = montarContato({ lead, estado: risco, quem, canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'treino', observacao: '', agora: AGORA });
    expect(r.interacao).toMatchObject({ marco: null, urgente: false, inicioFalta: '2026-11-28', professorId: 'p1', text: 'Contato de risco de abandono, WhatsApp: vai voltar (Não gostou do treino).' });
    expect(r.estadoPatch.tarefa).toMatchObject({ tipo: 'risco', status: 'feita', canal: 'whatsapp', resultado: 'vai_voltar' });
  });

  it('não tem Já voltou: o aluno em risco nunca saiu', () => {
    expect(() => montarJaVoltou({ estado: risco, quem, agora: AGORA })).toThrow(/Já voltou/);
  });

  it('recusa a tarefa de risco já feita', () => {
    const feita = { ...risco, tarefa: { ...risco.tarefa, status: 'feita' } };
    expect(() => montarJaVoltou({ estado: feita, quem, agora: AGORA })).toThrow();
  });
});

describe('conferirMesmaTarefa: a gravação para quando a tarefa mudou com a janela aberta', () => {
  it('a mesma tarefa passa', () => {
    expect(() => conferirMesmaTarefa(estado, { ...estado, urgente: true })).not.toThrow();
  });

  it('marco trocado, risco virado falta, tarefa já fechada ou estado sumido param com o código', () => {
    const marco = { ...estado, tarefa: { ...estado.tarefa, marco: 60 } };
    const falta = { ...estado, tarefa: { ...estado.tarefa, tipo: 'risco' } };
    const feita = { ...estado, tarefa: { ...estado.tarefa, status: 'feita' } };
    for (const atual of [marco, falta, feita, null]) {
      expect(() => conferirMesmaTarefa(estado, atual)).toThrow(expect.objectContaining({ code: TAREFA_MUDOU }));
    }
  });
});
