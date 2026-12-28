// @vitest-environment jsdom
// A janela Lançar contrato da STRONIX Gestão, plano e começo: abre com a busca focada,
// os mais vendidos vêm primeiro, o começo tem as mesmas opções e recusas do
// ContractModal, e fechar com plano escolhido pergunta antes.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  avisoDaVigencia, botao, busca, clicar, dataDeInicio, digitar, escolherPlano, inicio, inicios, irAte, ligado, nomeDoPlano, nomesDosPlanos, passo, passoAtual, planos as planosNaTela, resumo, status, tecla, total,
} from './fixtures/passosDoLancar.js';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const appUser = { id: 'u1', name: 'Bruno', authUid: 'auth-1' };
const planos = [
  { id: 'p1', name: 'Musculação Trimestral', value: 510, durationMonths: 3, active: true, order: 1 },
  { id: 'p2', name: 'Musculação Semestral', value: 960, durationMonths: 6, active: true, order: 2 },
  { id: 'p3', name: 'Pilates Trimestral', value: 990, durationMonths: 3, active: true, order: 3 },
  { id: 'p4', name: 'Pilates Mensal', value: 349, durationMonths: 1, active: true, order: 4 },
  { id: 'p5', name: 'Plano Antigo', value: 100, durationMonths: 1, active: false, order: 5 },
];
// p2 vendeu 3, p1 vendeu 2, p3 vendeu 1: os mais vendidos são p2, p1 e p3.
const vendas = [{ planId: 'p2' }, { planId: 'p2' }, { planId: 'p2' }, { planId: 'p1' }, { planId: 'p1' }, { planId: 'p3' }];
const leadNovo = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação' };

let root = null;
async function montar(props, contratos = vendas, agora = D(2026, 10, 16, 10, 20), falsos = ['Date']) {
  vi.useFakeTimers({ toFake: falsos });
  vi.setSystemTime(agora);
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(GeneralConfigContext.Provider, { value: { planos, contratos, modalities: [] } },
      h(LancarContratoGaveta, { appUser, db: {}, onClose: () => {}, onDone: () => {}, ...props })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

const dialogo = () => document.body.querySelector('[data-slot="dialog-content"]');
const pergunta = () => [...document.body.querySelectorAll('[data-slot="dialog-content"]')].find((d) => d.textContent.includes('Descartar este lançamento?')) || null;
const marcados = () => planosNaTela().filter((b) => b.getAttribute('aria-pressed') === 'true').map(nomeDoPlano);

describe('Lançar contrato, o plano', () => {
  it('abre com a busca focada, os mais vendidos primeiro, nenhum marcado e sem deixar continuar', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    expect(passoAtual()).toBe('plano');
    expect(document.activeElement).toBe(busca());
    expect(nomesDosPlanos()).toEqual(['Musculação Semestral', 'Musculação Trimestral', 'Pilates Trimestral', 'Pilates Mensal']);
    expect(document.body.textContent).toContain('Mais vendidos primeiro');
    expect(document.body.textContent).not.toContain('Plano Antigo');
    expect(marcados()).toEqual([]);
    expect(resumo()).toContain('Escolha o plano para ver as datas e o valor.');
    expect(status()).toBe('Escolha um plano para continuar.');
    expect(ligado(botao('Continuar'))).toBe(false);
    await clicar(botao('Continuar'));
    expect(passoAtual()).toBe('plano');
  });

  it('digitar filtra os planos à venda, e o inativo não aparece', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await digitar(busca(), 'pilates');
    expect(nomesDosPlanos()).toEqual(['Pilates Trimestral', 'Pilates Mensal']);
    await digitar(busca(), 'antigo');
    expect(planosNaTela()).toHaveLength(0);
    expect(passo().querySelector('[role="status"]').textContent).toBe('Nenhum plano com esse nome.');
  });

  it('Enter na busca escolhe o primeiro, e sem nada digitado não escolhe ninguém', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await tecla(busca(), 'Enter');
    expect(marcados()).toEqual([]);
    await digitar(busca(), 'trimestral');
    await tecla(busca(), 'Enter');
    expect(marcados()).toEqual(['Musculação Trimestral']);
    expect(total()).toBe('R$ 510,00');
    expect(status()).toBe('');
    expect(ligado(botao('Continuar'))).toBe(true);
    expect(document.activeElement).toBe(busca());
  });

  it('escolher outro plano troca o marcado e o total', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await escolherPlano('Musculação Semestral');
    expect(total()).toBe('R$ 960,00');
    await escolherPlano('Pilates Trimestral');
    expect(marcados()).toEqual(['Pilates Trimestral']);
    expect(total()).toBe('R$ 990,00');
  });
});

describe('Lançar contrato, o começo', () => {
  it('Continuar leva ao valor, o plano fica na linha dos passos e o foco vai ao título', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await escolherPlano('Musculação Semestral');
    await clicar(botao('Continuar'));
    expect(passoAtual()).toBe('valor');
    expect(document.activeElement.textContent).toBe('Quando começa e por quanto?');
    expect(document.body.querySelector('nav[aria-label="Passos"]').textContent).toContain('Musculação Semestral');
    // Matrícula: hoje ou outro dia.
    expect(inicios()).toHaveLength(2);
    expect(inicio('Hoje').getAttribute('aria-pressed')).toBe('true');
    expect(inicio('Em outro dia')).not.toBeNull();
    expect(ligado(botao('Continuar'))).toBe(true);
    expect(avisoDaVigencia()).toBeNull();
    expect(resumo()).toContain('16/10/2026 a 16/04/2027');
  });

  it('digitar a data não repete a vigência em voz alta: só o anunciador fala, uma vez', async () => {
    const atual = { id: 'c1abcdef', leadId: 'l2', planId: 'p3', planName: 'Pilates Trimestral', value: 897, durationMonths: 3, status: 'trancado', startsAt: D(2026, 9, 12), endsAt: D(2026, 12, 12), createdAt: D(2026, 9, 12) };
    const lead = { id: 'l2', name: 'Camila', lifecycleStage: 'cliente', currentContractId: 'c1abcdef', currentPlanName: 'Pilates Trimestral', currentContractValue: 897, currentContractStartsAt: atual.startsAt, currentContractEndsAt: atual.endsAt, currentContractStatus: 'trancado' };
    await montar({ lead, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1abcdef' }, [atual], D(2026, 10, 16, 10, 20), ['Date', 'setTimeout', 'clearTimeout']);
    await escolherPlano('Pilates Trimestral');
    await irAte('valor');
    await clicar(inicio('Em outro dia'));
    await digitar(dataDeInicio(), '2026-11-02');
    await act(async () => { vi.advanceTimersByTime(800); });
    const vivas = [...dialogo().querySelectorAll('[aria-live], [role="status"], [role="alert"]')].filter((el) => el.textContent.includes('Este contrato está trancado'));
    expect(vivas.map((el) => el.dataset.slot)).toEqual(['contract-announcer']);
    expect(vivas[0].textContent.split('Este contrato está trancado').length - 1).toBe(1);
    // O aviso à vista não é região viva, e o rodapé só diz onde olhar.
    expect(avisoDaVigencia().closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    expect(status()).toBe('Veja o aviso da vigência.');
  });

  it('voltar ao plano não apaga a data escolhida', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await escolherPlano('Musculação Semestral');
    await irAte('valor');
    await clicar(inicio('Em outro dia'));
    await digitar(dataDeInicio(), '2026-11-20');
    await irAte('plano');
    expect(marcados()).toEqual(['Musculação Semestral']);
    await irAte('valor');
    expect(dataDeInicio().value).toBe('2026-11-20');
    expect(avisoDaVigencia().textContent).toContain('A vigência só começa em 20/11/2026');
    expect(resumo()).toContain('20/11/2026 a 20/05/2027');
  });

  it('o foco nunca cai no body ao trocar de passo', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await escolherPlano('Musculação Semestral');
    for (const p of ['valor', 'pagamento', 'valor', 'plano']) {
      await irAte(p);
      expect(passoAtual()).toBe(p);
      expect(document.activeElement).not.toBe(document.body);
    }
  });
});

describe('Lançar contrato, renovação', () => {
  const comecou = D(2026, 9, 12);
  const fim = D(2026, 12, 12);
  const atual = { id: 'c1abcdef', leadId: 'l2', planId: 'p3', planName: 'Pilates Trimestral', value: 897, durationMonths: 3, status: 'ativo', startsAt: comecou, endsAt: fim, createdAt: comecou };
  const leadCliente = {
    id: 'l2', name: 'Camila Rezende', lifecycleStage: 'cliente', currentContractId: 'c1abcdef', currentPlanName: 'Pilates Trimestral',
    currentContractValue: 897, currentContractStartsAt: comecou, currentContractEndsAt: fim, currentContractStatus: 'ativo',
  };
  const props = { lead: leadCliente, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1abcdef' };
  const irAoInicio = async () => { await escolherPlano('Pilates Trimestral'); await irAte('valor'); };
  const naoContinua = async () => {
    expect(ligado(botao('Continuar'))).toBe(false);
    await clicar(botao('Continuar'));
    expect(passoAtual()).toBe('valor');
    expect(avisoDaVigencia().dataset.assunto).toBe('grave');
    expect(status()).toBe('Veja o aviso da vigência.');
  };

  it('mostra o contrato anterior no cabeçalho, sem plano marcado, e o Início abre emendando', async () => {
    await montar(props, [atual]);
    expect(dialogo().textContent).toContain('Renovar');
    expect(dialogo().textContent).toContain('Contrato atual: Pilates Trimestral, vence em 12/12/2026');
    expect(marcados()).toEqual([]);
    await irAoInicio();
    expect(inicios()).toHaveLength(3);
    expect(['Quando o de agora terminar', 'Hoje', 'Em outro dia'].map((n) => inicios().indexOf(inicio(n)))).toEqual([0, 1, 2]);
    expect(inicios()[0].getAttribute('aria-pressed')).toBe('true');
    expect(inicios()[0].textContent).toContain('sem nenhum dia parado');
    expect(avisoDaVigencia()).toBeNull();
  });

  it('contrato atual trancado: o aviso mostra a trava e o Continuar não anda', async () => {
    const trancado = { ...atual, status: 'trancado' };
    await montar({ ...props, lead: { ...leadCliente, currentContractStatus: 'trancado' }, currentContract: trancado }, [trancado]);
    await irAoInicio();
    expect(avisoDaVigencia().textContent).toContain('Este contrato está trancado');
    await naoContinua();
  });

  it('contrato cancelado e contrato que ainda não começou também são recusados', async () => {
    const cancelado = { ...atual, status: 'cancelado' };
    await montar({ ...props, lead: { ...leadCliente, currentContractStatus: 'cancelado' }, currentContract: cancelado }, [cancelado]);
    await irAoInicio();
    expect(avisoDaVigencia().textContent).toContain('Este contrato foi cancelado');
    await naoContinua();
  });

  it('contrato que ainda não começou é recusado', async () => {
    const futuro = { ...atual, startsAt: D(2026, 11, 1), endsAt: D(2027, 2, 1) };
    await montar({ ...props, lead: { ...leadCliente, currentContractStartsAt: futuro.startsAt, currentContractEndsAt: futuro.endsAt }, currentContract: futuro }, [futuro]);
    await irAoInicio();
    expect(avisoDaVigencia().textContent).toContain('ainda não começou');
    await naoContinua();
  });

  it('contrato que já tem renovação de pé é recusado', async () => {
    const renovacao = { id: 'c2xyz', leadId: 'l2', renewedFromId: 'c1abcdef', planName: 'Pilates Semestral', status: 'ativo', startsAt: D(2026, 12, 13), endsAt: D(2027, 6, 13) };
    await montar(props, [atual, renovacao]);
    await irAoInicio();
    expect(avisoDaVigencia().textContent).toContain('Este contrato já foi renovado');
    await naoContinua();
  });

  it('início a menos de dois dias do início do contrato renovado é recusado', async () => {
    await montar(props, [atual]);
    await irAoInicio();
    await clicar(inicio('Em outro dia'));
    await digitar(dataDeInicio(), '2026-09-13');
    expect(avisoDaVigencia().textContent).toContain('A renovação precisa começar a partir de 14/09/2026');
    await naoContinua();
  });

  it('começar hoje, com o atual vigente, avisa que o atual passa a terminar antes', async () => {
    await montar(props, [atual]);
    await irAoInicio();
    await clicar(inicio('Hoje'));
    expect(avisoDaVigencia().textContent).toContain('antes do previsto');
    expect(avisoDaVigencia().dataset.assunto).toBe('grave');
    expect(ligado(botao('Continuar'))).toBe(true);
  });
});

describe('Lançar contrato, fechar', () => {
  const fechar = () => clicar(botao('Fechar'));
  it('sem nada escolhido, fechar não pergunta', async () => {
    const onClose = vi.fn();
    await montar({ lead: leadNovo, mode: 'matricula', onClose });
    await fechar();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(pergunta()).toBeNull();
  });

  it('com plano escolhido, pergunta: Continuar lançando mantém, Descartar fecha', async () => {
    const onClose = vi.fn();
    await montar({ lead: leadNovo, mode: 'matricula', onClose });
    await escolherPlano('Musculação Semestral');
    await fechar();
    expect(onClose).not.toHaveBeenCalled();
    expect(pergunta()).not.toBeNull();
    await clicar(botao('Continuar lançando'));
    expect(pergunta()).toBeNull();
    expect(marcados()).toEqual(['Musculação Semestral']);
    expect(onClose).not.toHaveBeenCalled();
    await fechar();
    await clicar(botao('Descartar'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
