// @vitest-environment jsdom
// O passo do pagamento da janela Lançar contrato da STRONIX Gestão: organiza o total em
// títulos (à vista, entrada e parcelas, parcelado), com a data de cada um editável. Não
// escolhe forma de pagamento nem recebe nada. As datas editadas valem só enquanto o que
// gera as parcelas não muda.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  botao, campoDesconto, chave, clicar, data, dataDeInicio, digitar, escolherPlano, inicio, irAte, jeito, jeitos, ligado, linhas, motivo, opcao, passo, porVezes, resumo, status, texto, total, vezes,
} from './fixtures/passosDoLancar.js';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const catalogo = [{ id: 'ad-musc', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true }];
const planos = [
  { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12, active: true, order: 1, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc'] },
  { id: 'lim', name: 'Limitado', value: 1000, durationMonths: 6, active: true, order: 2, modalityIds: ['m-pil'], parcelasCartao: 6 },
  { id: 'vista', name: 'Só à vista', value: 600, durationMonths: 3, active: true, order: 3, modalityIds: ['m-pil'], parcelasCartao: 1 },
  { id: 'dois', name: 'Em dois', value: 800, durationMonths: 4, active: true, order: 4, modalityIds: ['m-pil'], parcelasCartao: 2 },
];
const appUser = { id: 'u1', name: 'Bruno', authUid: 'auth-1' };
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação' };

let root = null;
async function montar() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(GeneralConfigContext.Provider, { value: { planos, contratos: [], adicionais: catalogo, modalities: [] } },
      h(LancarContratoGaveta, { appUser, db: {}, onClose: () => {}, onDone: () => {}, lead, mode: 'matricula' })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const irAParcelas = async (nome) => { await escolherPlano(nome); await irAte('pagamento'); };
const parcelado = async (n) => { await jeito('Parcelado'); await porVezes(n); };
const entrada = () => document.body.querySelector('input[aria-label="Valor da entrada"]');
const datas = async () => (await linhas()).map((l) => l.data);
const valores = async () => (await linhas()).map((l) => l.valor);
const rotulos = async () => (await linhas()).map((l) => l.rotulo);
const saidas = () => ({ depois: botao('Receber depois'), agora: botao('Receber agora') });
const JEITOS = ['À vista', 'Entrada e parcelas', 'Parcelado'];

describe('as parcelas do lançamento', () => {
  it('abre à vista, com um título só para hoje, e o foco no título do passo', async () => {
    await montar();
    await irAParcelas('Limitado');
    expect(document.activeElement.textContent).toBe('Como vai pagar?');
    expect(jeitos()).toEqual(JEITOS);
    expect(opcao('Como vai pagar', 'À vista').getAttribute('aria-pressed')).toBe('true');
    expect(await linhas()).toHaveLength(0);
    expect(data('Parcela única').value).toBe('2026-12-10');
    expect(total()).toBe('R$ 1.000,00');
  });

  it('o limite do plano é o teto das parcelas', async () => {
    await montar();
    await irAParcelas('Limitado');
    await jeito('Parcelado');
    expect(texto(passo())).toContain('R$ 500,00 cada, até 6x neste plano');
    for (let i = 0; i < 10; i += 1) await clicar(botao('Mais uma parcela'));
    expect(vezes()).toBe(6);
    expect(await linhas()).toHaveLength(6);
    expect(botao('Mais uma parcela').disabled).toBe(true);
  });

  it('plano só à vista (limite 1) não oferece entrada nem parcelado', async () => {
    await montar();
    await irAParcelas('Só à vista');
    expect(jeitos()).toEqual([]);
    expect(data('Parcela única')).not.toBeNull();
    expect(ligado(saidas().depois)).toBe(true);
  });

  it('com limite 2 os três jeitos existem, e o teto é 2', async () => {
    await montar();
    await irAParcelas('Em dois');
    expect(jeitos()).toEqual(JEITOS);
    await jeito('Parcelado');
    expect(passo().textContent).toContain('até 2x neste plano');
    expect(botao('Mais uma parcela').disabled).toBe(true);
  });

  it('sem regra de parcelas no plano o teto é 12', async () => {
    await montar();
    await irAParcelas('Flow');
    await jeito('Parcelado');
    expect(passo().textContent).toContain('até 12x neste plano');
  });

  it('a soma dos títulos é sempre o total, com o resto dos centavos na primeira parcela', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    expect(await valores()).toEqual(['R$ 333,34', 'R$ 333,33', 'R$ 333,33']);
    expect(await datas()).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
    expect(await rotulos()).toEqual(['1 de 3', '2 de 3', '3 de 3']);
    expect(passo().textContent).toContain('Os próximos vencem todo dia 10.');
  });

  it('entrada e parcelas: o campo nasce em reais e o restante se divide', async () => {
    await montar();
    await irAParcelas('Limitado');
    await jeito('Entrada e parcelas');
    expect(status()).toBe('Informe o valor da entrada.');
    expect(ligado(saidas().depois)).toBe(false);
    await digitar(entrada(), '25000');
    expect(entrada().value).toBe('250,00');
    expect(await rotulos()).toEqual(['Entrada', '1 de 2', '2 de 2']);
    expect(await valores()).toEqual(['R$ 250,00', 'R$ 375,00', 'R$ 375,00']);
    expect(ligado(saidas().depois)).toBe(true);
  });

  it('entrada igual ou maior que o total é recusada com a frase do problema', async () => {
    await montar();
    await irAParcelas('Limitado');
    await jeito('Entrada e parcelas');
    await digitar(entrada(), '100000');
    expect(await linhas()).toHaveLength(0);
    expect(status()).toBe('A entrada precisa ser menor que o total.');
    expect(ligado(saidas().depois)).toBe(false);
    expect(ligado(saidas().agora)).toBe(false);
  });

  it('editar a data a marca, e "Voltar às datas do contrato" desfaz', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    expect(botao('Voltar às datas do contrato')).toBeNull();
    await linhas();
    await digitar(data('2 de 3'), '2027-01-20');
    expect((await linhas()).map((l) => l.editada)).toEqual([false, true, false]);
    expect(await datas()).toEqual(['2026-12-10', '2027-01-20', '2027-02-10']);
    await clicar(botao('Voltar às datas do contrato'));
    expect(await datas()).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
    expect((await linhas()).some((l) => l.editada)).toBe(false);
  });

  it('mudar o jeito, as parcelas ou a entrada descarta as datas editadas, e voltar ao mesmo valor não as ressuscita', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    await linhas();
    await digitar(data('2 de 3'), '2027-01-20');
    await porVezes(4);
    await porVezes(3);
    expect(await datas()).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
    await digitar(data('2 de 3'), '2027-01-20');
    await jeito('Entrada e parcelas');
    await porVezes(2);
    await digitar(entrada(), '10000');
    expect((await linhas()).some((l) => l.editada)).toBe(false);
    await linhas();
    await digitar(data('1 de 2'), '2027-01-20');
    expect((await linhas()).some((l) => l.editada)).toBe(true);
    await digitar(entrada(), '20000');
    expect((await linhas()).some((l) => l.editada)).toBe(false);
  });

  it('mudar o total ou o início descarta as datas editadas', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    await linhas();
    await digitar(data('2 de 3'), '2027-01-20');
    // O valor: um desconto de 10%.
    await irAte('valor');
    await clicar(chave('Dar desconto'));
    await digitar(campoDesconto(), '10');
    await clicar(motivo('Campanha'));
    await irAte('pagamento');
    expect(await valores()).toEqual(['R$ 300,00', 'R$ 300,00', 'R$ 300,00']);
    expect(await datas()).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
    // O início: outra data.
    await digitar(data('2 de 3'), '2027-01-20');
    await irAte('valor');
    await clicar(inicio('Em outro dia'));
    await digitar(dataDeInicio(), '2027-01-05');
    await irAte('pagamento');
    expect(await datas()).toEqual(['2027-01-05', '2027-02-05', '2027-03-05']);
  });

  it('data fora de ordem avisa ao lado e no rodapé, e as duas saídas travam', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    await linhas();
    await digitar(data('3 de 3'), '2026-12-20');
    const frase = 'As datas precisam seguir a ordem das parcelas.';
    expect(passo().querySelector('p[data-assunto="grave"]').textContent).toBe(frase);
    expect(status()).toBe(frase);
    // Uma região viva só: o leitor de tela não ouve a mesma frase duas vezes.
    expect(passo().querySelector('[role="status"]')).toBeNull();
    expect(ligado(saidas().depois)).toBe(false);
    expect(ligado(saidas().agora)).toBe(false);
  });

  it('não pergunta forma de pagamento nem recebe nada', async () => {
    await montar();
    await irAParcelas('Limitado');
    expect(passo().querySelector('select, [role="combobox"], [role="radio"]')).toBeNull();
    expect(passo().textContent).not.toMatch(/Pix|Boleto|Dinheiro|Cartão|Débito/);
  });

  it('sem problema, as duas saídas ficam ligadas e o rodapé não pede nada', async () => {
    await montar();
    await irAParcelas('Limitado');
    expect(ligado(saidas().depois)).toBe(true);
    expect(ligado(saidas().agora)).toBe(true);
    expect(status()).toBe('');
  });

  it('sem valor a receber diz "Nada a receber" e só existe "Lançar contrato"', async () => {
    await montar();
    await escolherPlano('Limitado');
    await irAte('valor');
    await clicar(chave('Dar desconto'));
    await digitar(campoDesconto(), '100');
    await clicar(motivo('Campanha'));
    await irAte('pagamento');
    expect(total()).toBe('R$ 0,00');
    expect(passo().textContent).toContain('Nada a receber');
    expect(await linhas()).toHaveLength(0);
    expect(saidas()).toEqual({ depois: null, agora: null });
    expect(ligado(botao('Lançar contrato'))).toBe(true);
  });

  it('o resumo leva o adicional até o pagamento, e trocar de jeito mantém o foco no botão', async () => {
    await montar();
    await escolherPlano('Flow');
    await clicar(chave('Incluir Musculação'));
    await irAte('pagamento');
    expect(resumo()).toContain('MusculaçãoR$ 118,80');
    const b = opcao('Como vai pagar', 'Parcelado');
    b.focus();
    await clicar(b);
    expect(document.activeElement).toBe(opcao('Como vai pagar', 'Parcelado'));
  });
});
