// O responsável pela venda (spec 2026-11-29-responsavel-pela-venda): o aviso a
// quem vende o lead de outra pessoa, a troca do gestor com motivo obrigatório,
// a gravação no contrato e o lead que não muda de dono.
import { describe, it, expect } from 'vitest';
import { avisoDaVenda, avisoDaTroca, donoDoLead, responsavelDaVenda, textoDaTroca, vendedoresParaResponsavel, MOTIVO_OBRIGATORIO } from '../vendaResponsavel.js';
import { buildMatriculaWrites } from '../contracts.js';
import { contractEventOf } from '../timeline.js';

const lead = { id: 'l1', name: 'Mariana Souza', consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };
const ana = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant' };
const bruno = { id: 'bruno', name: 'Bruno Lima', authUid: 'uid-bruno', role: 'consultant' };
const gestor = { id: 'g1', name: 'Johnny', authUid: 'uid-g1', role: 'admin' };
const usersList = [ana, bruno, gestor, { id: 'p1', name: 'Heloísa', role: 'professor' }, { id: 'x', name: 'Saiu', role: 'consultant', active: false }];
const plan = { id: 'p1', name: 'Clube+ Start', value: 1200, durationMonths: 12 };
const venda = (extra) => buildMatriculaWrites({ lead, plan, value: 1200, startsAt: new Date(2026, 10, 20), appUser: gestor, now: new Date(2026, 10, 20, 15), ...extra });

describe('o aviso e a lista', () => {
  it('avisa só quando quem vende não é o dono do lead', () => {
    expect(avisoDaVenda({ lead, appUser: bruno })).toBe('Esta venda vai para a meta de Ana Souza, responsável pelo lead.');
    expect(avisoDaVenda({ lead, appUser: ana })).toBe('');
    // Lead sem dono: a venda fica com quem vende, sem aviso.
    expect(avisoDaVenda({ lead: { id: 'l2' }, appUser: bruno })).toBe('');
    expect(avisoDaTroca('Ana Souza', 'Bruno Lima')).toBe('Você está trocando o responsável pela venda: ela sai da meta de Ana Souza e vai para Bruno Lima.');
  });

  it('a lista é de quem vende, ativo e com nome', () => {
    expect(vendedoresParaResponsavel(usersList).map((u) => u.id)).toEqual(['ana', 'bruno', 'g1']);
    expect(donoDoLead(lead, bruno)).toEqual({ id: 'ana', name: 'Ana Souza', authUid: 'uid-ana' });
  });
});

describe('a troca', () => {
  it('sem troca, o responsável é o dono do lead', () => {
    expect(responsavelDaVenda({ lead, appUser: gestor, escolhidoId: 'ana', usersList })).toEqual({ responsavel: { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana' }, troca: null, problema: '' });
  });

  it('com troca, o motivo é obrigatório', () => {
    const sem = responsavelDaVenda({ lead, appUser: gestor, escolhidoId: 'bruno', usersList, motivo: '  ' });
    expect(sem.problema).toBe(MOTIVO_OBRIGATORIO);
    const com = responsavelDaVenda({ lead, appUser: gestor, escolhidoId: 'bruno', usersList, motivo: 'Fechou a venda na recepção' });
    expect(com).toEqual({
      responsavel: { id: 'bruno', name: 'Bruno Lima', authUid: 'uid-bruno' },
      troca: { deId: 'ana', deNome: 'Ana Souza', motivo: 'Fechou a venda na recepção', porId: 'g1', porNome: 'Johnny' },
      problema: '',
    });
  });
});

describe('a gravação', () => {
  it('sem troca, o contrato grava o dono do lead, como antes', () => {
    const w = venda();
    expect(w.contract).toMatchObject({ consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' });
    expect(w.contract).not.toHaveProperty('responsavelTrocado');
    expect(w.interactionText).not.toContain('Responsável pela venda');
  });

  it('com troca, o contrato grava o escolhido e a troca, e a linha do tempo leva o motivo', () => {
    const { responsavel, troca } = responsavelDaVenda({ lead, appUser: gestor, escolhidoId: 'bruno', usersList, motivo: 'Fechou a venda na recepção.' });
    const w = venda({ responsavel, troca });
    expect(w.contract).toMatchObject({
      consultantId: 'bruno', consultantName: 'Bruno Lima', consultantAuthUid: 'uid-bruno',
      responsavelTrocado: { deId: 'ana', deNome: 'Ana Souza', motivo: 'Fechou a venda na recepção.', porId: 'g1', porNome: 'Johnny' },
    });
    expect(w.interactionText).toMatch(/^Matrícula realizada — Plano Clube\+ Start/);
    expect(w.interactionText).toContain('Responsável pela venda: Bruno Lima, no lugar de Ana Souza. Motivo: Fechou a venda na recepção.');
    // O leitor do evento de contrato continua lendo o tipo, o plano e o valor.
    expect(contractEventOf(w.interactionText)).toMatchObject({ planName: 'Clube+ Start', value: 1200 });
    expect(textoDaTroca(responsavel, null)).toBe('');
  });

  it('o lead não muda de dono', () => {
    const { responsavel, troca } = responsavelDaVenda({ lead, appUser: gestor, escolhidoId: 'bruno', usersList, motivo: 'x' });
    const w = venda({ responsavel, troca });
    for (const k of ['consultantId', 'consultantName', 'consultantAuthUid']) expect(w.leadPatch).not.toHaveProperty(k);
  });

  it('a troca sem motivo é recusada na gravação', () => {
    expect(() => venda({ responsavel: { id: 'bruno', name: 'Bruno Lima', authUid: 'uid-bruno' }, troca: { deId: 'ana', deNome: 'Ana Souza', motivo: '' } }))
      .toThrow('A troca do responsável pela venda precisa de um motivo.');
  });
});
