// @vitest-environment jsdom
// O passo Parcelas da gaveta de lançamento (Stronix 2.0): organiza o total em títulos
// (à vista, entrada mais parcelado, parcelado), com a data de cada um editável. Não
// escolhe forma de pagamento nem recebe nada. As datas editadas valem só enquanto o que
// gera as parcelas não muda.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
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

const campo = () => document.body.querySelector('[role="combobox"]');
const opcoes = () => [...document.body.querySelectorAll('[role="option"]')];
const botao = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === t) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (el, v) => { await act(async () => { setValor.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
const texto = (el) => el.textContent.replace(/\s/g, ' ');
const statusDoRodape = () => document.body.querySelector('[data-slot="lancar-status"]').textContent;
const total = () => texto(document.body.querySelector('[data-slot="lancar-total"]'));
const linhas = () => [...document.body.querySelectorAll('[data-slot="parcela-linha"]')];
const datas = () => linhas().map((l) => l.querySelector('input[type="date"]').value);
const campoData = (i) => linhas()[i].querySelector('input[type="date"]');
const jeitos = () => [...document.body.querySelectorAll('[role="radiogroup"][aria-label="Como o cliente vai pagar"] [role="radio"]')];
const jeito = (nome) => jeitos().find((r) => r.textContent.startsWith(nome));
const chave = () => document.body.querySelector('[role="switch"][aria-label="Dar desconto"]');
const escolher = async (nome) => {
  await clicar(campo());
  await digitar(campo(), nome);
  await clicar(opcoes().find((o) => o.querySelector('[title]').getAttribute('title') === nome));
};
const irAParcelas = async (nome) => {
  await escolher(nome);
  await clicar(botao('Continuar'));
  await clicar(botao('Continuar'));
  await clicar(botao('Configurar parcelas'));
};
const parcelado = async (n) => {
  await clicar(jeito('Parcelado'));
  for (let i = 2; i < n; i += 1) await clicar(document.body.querySelector('button[aria-label="Mais uma parcela"]'));
};
const saidas = () => ({ depois: botao('Lançar e receber depois'), agora: botao('Receber agora') });

describe('o passo Parcelas', () => {
  it('abre à vista, com um título só, e o foco no cabeçalho do passo', async () => {
    await montar();
    await irAParcelas('Limitado');
    expect(document.activeElement.textContent).toBe('Parcelas');
    expect(jeitos().map((r) => ['À vista', 'Entrada + parcelado', 'Parcelado'].find((n) => r.textContent.startsWith(n)))).toEqual(['À vista', 'Entrada + parcelado', 'Parcelado']);
    expect(jeito('À vista').getAttribute('aria-checked')).toBe('true');
    expect(linhas()).toHaveLength(1);
    expect(texto(linhas()[0])).toContain('Parcela única');
    expect(texto(linhas()[0])).toContain('R$ 1.000,00');
    expect(datas()).toEqual(['2026-12-10']);
  });

  it('o limite do plano é o teto das parcelas; sem regra no plano, 12', async () => {
    await montar();
    await irAParcelas('Limitado');
    await clicar(jeito('Parcelado'));
    expect(document.body.textContent).toContain('Até 6x neste plano');
    const mais = () => document.body.querySelector('button[aria-label="Mais uma parcela"]');
    for (let i = 0; i < 10; i += 1) await clicar(mais());
    expect(texto(document.body.querySelector('[data-slot="parcelas-passo"]'))).toContain('6x');
    expect(linhas()).toHaveLength(6);
    expect(mais().disabled).toBe(true);
  });

  it('plano só à vista (limite 1) não oferece entrada nem parcelado; com limite 2, oferece os três', async () => {
    await montar();
    await irAParcelas('Só à vista');
    expect(jeitos().map((r) => r.textContent.split(/Um|Entrada e|Parcelas/)[0])).toEqual(['À vista']);
    expect(linhas()).toHaveLength(1);
  });

  it('com limite 2 os três jeitos existem, e o teto é 2', async () => {
    await montar();
    await irAParcelas('Em dois');
    expect(jeitos()).toHaveLength(3);
    await clicar(jeito('Parcelado'));
    expect(document.body.textContent).toContain('Até 2x neste plano');
    expect(document.body.querySelector('button[aria-label="Mais uma parcela"]').disabled).toBe(true);
  });

  it('a região do aviso das datas fica no DOM e não é escondida quando vazia; a entrada não repete rótulo e aria-label', async () => {
    await montar();
    await irAParcelas('Limitado');
    const aviso = document.body.querySelector('[data-slot="parcelas-passo"] [role="status"]');
    expect(aviso).not.toBeNull();
    expect(aviso.className).not.toContain('empty:hidden');
    await clicar(jeito('Entrada + parcelado'));
    const entrada = document.body.querySelector('input[aria-label="Valor da entrada"]');
    expect(document.body.querySelector(`label[for="${entrada.id}"]`)).toBeNull();
    expect(entrada.getAttribute('aria-describedby')).toBeTruthy();
  });

  it('sem regra de parcelas no plano o teto é 12', async () => {
    await montar();
    await irAParcelas('Flow');
    await clicar(jeito('Parcelado'));
    expect(document.body.textContent).toContain('Até 12x neste plano');
  });

  it('a soma dos títulos é sempre o total, com o resto dos centavos na primeira parcela', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    expect(linhas().map((l) => texto(l.querySelector('[data-slot="parcela-valor"]')))).toEqual(['R$ 333,34', 'R$ 333,33', 'R$ 333,33']);
    expect(document.body.textContent).toContain('Soma dos títulos: R$ 1.000,00');
    expect(datas()).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
    expect(linhas().map((l) => l.querySelector('[data-slot="parcela-rotulo"]').textContent)).toEqual(['1 de 3', '2 de 3', '3 de 3']);
  });

  it('entrada mais parcelado: o campo tem máscara de reais e o restante se divide', async () => {
    await montar();
    await irAParcelas('Limitado');
    await clicar(jeito('Entrada + parcelado'));
    expect(statusDoRodape()).toBe('Informe o valor da entrada.');
    await digitar(document.body.querySelector('input[aria-label="Valor da entrada"]'), '25000');
    expect(document.body.querySelector('input[aria-label="Valor da entrada"]').value).toBe('250,00');
    expect(linhas().map((l) => l.querySelector('[data-slot="parcela-rotulo"]').textContent)).toEqual(['Entrada', '1 de 2', '2 de 2']);
    expect(linhas().map((l) => texto(l.querySelector('[data-slot="parcela-valor"]')))).toEqual(['R$ 250,00', 'R$ 375,00', 'R$ 375,00']);
    expect(document.body.textContent).toContain('Soma dos títulos: R$ 1.000,00');
  });

  it('cada linha mostra rótulo e valor, e a frase do recebimento aparece uma vez só', async () => {
    await montar();
    await irAParcelas('Limitado');
    await clicar(jeito('Entrada + parcelado'));
    await digitar(document.body.querySelector('input[aria-label="Valor da entrada"]'), '25000');
    const textos = linhas().map((l) => l.textContent);
    expect(textos[0]).toContain('Entrada');
    expect(textos[0]).toContain('R$ 250,00');
    expect(textos[1]).toContain('1 de 2');
    expect(textos[2]).toContain('2 de 2');
    expect(document.body.textContent).not.toContain('Aqui só se organiza');
    expect(document.body.textContent.split('O recebimento é a tela seguinte.')).toHaveLength(2);
  });

  it('entrada igual ou maior que o total é recusada com a frase do problema', async () => {
    await montar();
    await irAParcelas('Limitado');
    await clicar(jeito('Entrada + parcelado'));
    await digitar(document.body.querySelector('input[aria-label="Valor da entrada"]'), '100000');
    expect(linhas()).toHaveLength(0);
    expect(document.body.textContent).toContain('A entrada precisa ser menor que o total.');
    expect(statusDoRodape()).toBe('A entrada precisa ser menor que o total.');
    expect(saidas().depois.disabled).toBe(true);
  });

  it('editar a data a destaca, e "Voltar às datas padrão" desfaz', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    expect(botao('Voltar às datas padrão')).toBeNull();
    await digitar(campoData(1), '2027-01-20');
    expect(linhas()[1].hasAttribute('data-editada')).toBe(true);
    expect(linhas()[0].hasAttribute('data-editada')).toBe(false);
    expect(datas()).toEqual(['2026-12-10', '2027-01-20', '2027-02-10']);
    await clicar(botao('Voltar às datas padrão'));
    expect(datas()).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
    expect(linhas().some((l) => l.hasAttribute('data-editada'))).toBe(false);
  });

  it('mudar o jeito, as parcelas ou a entrada descarta as datas editadas, e voltar ao mesmo valor não as ressuscita', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    await digitar(campoData(1), '2027-01-20');
    await clicar(document.body.querySelector('button[aria-label="Mais uma parcela"]'));
    await clicar(document.body.querySelector('button[aria-label="Menos uma parcela"]'));
    expect(datas()).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
    await digitar(campoData(1), '2027-01-20');
    await clicar(jeito('Entrada + parcelado'));
    await digitar(document.body.querySelector('input[aria-label="Valor da entrada"]'), '10000');
    await digitar(campoData(1), '2027-01-20');
    await digitar(document.body.querySelector('input[aria-label="Valor da entrada"]'), '20000');
    expect(linhas().some((l) => l.hasAttribute('data-editada'))).toBe(false);
  });

  it('mudar o total ou o início descarta as datas editadas', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    await digitar(campoData(1), '2027-01-20');
    // O valor: dá um desconto de 10% e volta.
    await clicar(document.body.querySelector('[data-passo="Valor e desconto"] button'));
    await clicar(chave());
    await digitar(document.body.querySelector('[data-slot="desconto-campo"] input'), '10');
    await clicar(botao('Campanha'));
    await clicar(botao('Configurar parcelas'));
    expect(linhas().map((l) => texto(l.querySelector('[data-slot="parcela-valor"]')))).toEqual(['R$ 300,00', 'R$ 300,00', 'R$ 300,00']);
    expect(datas()).toEqual(['2026-12-10', '2027-01-10', '2027-02-10']);
    // O início: outra data.
    await digitar(campoData(1), '2027-01-20');
    await clicar(document.body.querySelector('[data-passo="Início"] button'));
    await clicar([...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes('Outra data')));
    await digitar(document.body.querySelector('input[type="date"]'), '2027-01-05');
    await clicar(botao('Continuar'));
    expect(datas()).toEqual(['2027-01-05', '2027-02-05', '2027-03-05']);
  });

  it('data fora de ordem avisa, e as duas saídas ficam desligadas com o motivo no rodapé', async () => {
    await montar();
    await irAParcelas('Limitado');
    await parcelado(3);
    await digitar(campoData(2), '2026-12-20');
    const aviso = document.body.querySelector('[data-slot="parcelas-passo"] [role="status"]');
    expect(aviso.textContent).toBe('As datas precisam seguir a ordem das parcelas.');
    expect(statusDoRodape()).toBe('As datas precisam seguir a ordem das parcelas.');
    expect(saidas().depois.disabled).toBe(true);
    expect(saidas().agora.disabled).toBe(true);
  });

  it('não pergunta forma de pagamento nem recebe nada, e diz que o recebimento é a tela seguinte', async () => {
    await montar();
    await irAParcelas('Limitado');
    const passo = document.body.querySelector('[data-slot="parcelas-passo"]');
    expect(passo.querySelector('select, [role="combobox"]')).toBeNull();
    expect(jeitos()).toHaveLength(3);
    expect(document.body.querySelectorAll('[role="radio"]')).toHaveLength(3);
    expect(passo.textContent).not.toMatch(/Pix|Boleto|Dinheiro|Cartão|Débito/);
    expect(document.body.textContent).toContain('O recebimento é a tela seguinte.');
  });

  it('as duas saídas ficam ligadas quando não há problema, e o rodapé diz que está pronto', async () => {
    await montar();
    await irAParcelas('Limitado');
    expect(saidas().depois.disabled).toBe(false);
    expect(saidas().agora.disabled).toBe(false);
    expect(statusDoRodape()).toBe('Pronto para lançar.');
  });

  it('sem valor a receber diz "Nada a receber." e só existe "Lançar e receber depois"', async () => {
    await montar();
    await escolher('Limitado');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    await clicar(chave());
    await digitar(document.body.querySelector('[data-slot="desconto-campo"] input'), '100');
    await clicar(botao('Campanha'));
    await clicar(botao('Configurar parcelas'));
    expect(total()).toContain('R$ 0,00');
    expect(document.body.textContent).toContain('Nada a receber.');
    expect(linhas()).toHaveLength(0);
    expect(saidas().depois).not.toBeNull();
    expect(saidas().agora).toBeNull();
  });

  it('o passo Valor vira uma linha feita com o resumo, e trocar de jeito mantém o foco no grupo', async () => {
    await montar();
    await escolher('Flow');
    await clicar([...document.body.querySelectorAll('button')].find((b) => b.textContent.includes('Incluir Musculação')));
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    await clicar(botao('Configurar parcelas'));
    const feito = document.body.querySelector('[data-passo="Valor e desconto"][data-estado="feito"]');
    expect(feito.textContent).toContain('Sem desconto, com Musculação');
    await clicar(jeito('Parcelado'));
    expect(document.activeElement).toBe(jeito('Parcelado'));
  });
});
