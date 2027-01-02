// @vitest-environment jsdom
// src/lib/__tests__/comprovanteScreen.behavior.test.js
// A página pública do comprovante (/c/<academia>/<id>, Financeiro C, PR 2):
// o recibo claro em A4, o cupom de 80 mm pelo botão, a impressão, o
// cancelado, o não encontrado e o título da aba sem o nome do aluno. O
// servidor é um fetch falso.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ComprovanteScreen } from '../../views/public/ComprovanteScreen.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ID = 'Ab12Cd34Ef56Gh78Ij90';
const COMP = {
  codigo: 'REC-20261201-X7K2', status: 'valido', aluno: 'Mariana Teste', plano: 'Clube+ Start', comContrato: true,
  itens: [{ rotulo: '2 de 10', descricao: null, vencimento: '2026-11-20', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }],
  dispensado: false, totalCentavos: 13390, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: null, data: '2026-12-01',
  recebidoPorNome: 'Ana Souza', canceladoEm: null,
};
const RESPOSTA = { found: true, academia: 'Academia Exemplo', logoUrl: null, local: 'Porto Alegre - RS', comprovante: COMP };

let root = null;
let resposta = null;
beforeEach(() => {
  resposta = { status: 200, body: RESPOSTA };
  globalThis.fetch = vi.fn(async () => {
    if (resposta instanceof Error) throw resposta;
    return { status: resposta.status, json: async () => resposta.body };
  });
  window.print = vi.fn();
  document.title = '';
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
});

async function montar() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(ComprovanteScreen, { slug: 'academia-exemplo', id: ID })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const corpo = () => document.body.textContent;
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const pagina = () => document.querySelector('.cpv');
const regraDaFolha = () => document.querySelector('.cpv style').textContent;

describe('a página do comprovante', () => {
  it('pede o comprovante pela academia e pelo id', async () => {
    await montar();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, opcoes] = fetch.mock.calls[0];
    expect(url).toBe('/api/tenant-resolve');
    expect(JSON.parse(opcoes.body)).toEqual({ action: 'comprovante-info', slug: 'academia-exemplo', id: ID });
  });

  it('mostra o recibo claro, em A4, e o título da aba só com a academia', async () => {
    await montar();
    for (const t of [
      'Academia Exemplo', 'REC-20261201-X7K2', 'Pagamento recebido', 'Mariana Teste', 'Clube+ Start', 'Parcela 2 de 10',
      'venceu em 20/11/2026', 'Multa', 'R$ 2,62', 'Juros', 'R$ 0,48', 'Total pago', 'R$ 133,90', 'Cartão de crédito, 1x',
      '01/12/2026', 'Ana Souza', 'Porto Alegre - RS', 'Comprovante gerado pelo STRONIX Gestão',
    ]) expect(corpo(), t).toContain(t);
    expect(pagina().dataset.formato).toBe('a4');
    expect(regraDaFolha()).toContain('size: A4');
    expect(document.title).toBe('Comprovante · Academia Exemplo');
  });

  it('pede aos buscadores para não indexar enquanto está na tela, e tira o pedido ao sair', async () => {
    await montar();
    const metas = () => document.head.querySelectorAll('meta[name="robots"]');
    expect(metas()).toHaveLength(1);
    expect(metas()[0].getAttribute('content')).toBe('noindex');
    await act(async () => { root.unmount(); });
    root = null;
    expect(metas()).toHaveLength(0);
  });

  it('a parcela que vence no dia do pagamento diz "venceu em"; a de depois, "vence em"', async () => {
    resposta = { status: 200, body: { ...RESPOSTA, comprovante: { ...COMP, itens: [
      { ...COMP.itens[0], vencimento: '2026-12-01' },
      { ...COMP.itens[0], rotulo: '3 de 10', vencimento: '2026-12-20' },
    ] } } };
    await montar();
    expect(corpo()).toContain('venceu em 01/12/2026');
    expect(corpo()).toContain('vence em 20/12/2026');
    expect(corpo()).not.toContain('vence em 01/12/2026');
  });

  it('com a nota emitida, mostra o número, o código e o botão de baixar', async () => {
    resposta.body = { ...RESPOSTA, comprovante: { ...COMP, notas: [{ numero: '482', verificacao: 'ABC-123', pdf: 'https://focus/482.pdf' }] } };
    await montar();
    expect(corpo()).toContain('NFS-e nº 482');
    expect(corpo()).toContain('ABC-123');
    const baixar = [...document.querySelectorAll('.cpv-acoes a')].find((a) => a.textContent === 'Baixar a nota fiscal');
    expect(baixar.getAttribute('href')).toBe('https://focus/482.pdf');
    expect(baixar.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('com uma nota por repasse, cada número é o link da sua nota, sem o botão', async () => {
    resposta.body = { ...RESPOSTA, comprovante: { ...COMP, notas: [{ numero: '482', verificacao: null, pdf: 'https://focus/482.pdf' }, { numero: '510', verificacao: null, pdf: null }] } };
    await montar();
    expect([...document.querySelectorAll('.cpv-notas a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['nº 482', 'https://focus/482.pdf']]);
    expect(document.querySelector('.cpv-notas').textContent).toContain('nº 510');
    expect(corpo()).not.toContain('Baixar a nota fiscal');
  });

  it('sem nota, nada de nota fiscal aparece', async () => {
    await montar();
    expect(corpo().toLowerCase()).not.toContain('nota');
  });

  it('com a logo, mostra a imagem com o nome da academia', async () => {
    resposta = { status: 200, body: { ...RESPOSTA, logoUrl: 'https://x/logo.png' } };
    await montar();
    const img = document.querySelector('.cpv-logo img');
    expect(img.getAttribute('src')).toBe('https://x/logo.png');
    expect(img.getAttribute('alt')).toBe('Academia Exemplo');
  });

  it('Imprimir chama a impressão do navegador, e os botões ficam na área que a impressão esconde', async () => {
    await montar();
    expect(document.querySelector('.cpv-acoes').contains(botao('Imprimir ou salvar PDF'))).toBe(true);
    await clicar(botao('Imprimir ou salvar PDF'));
    expect(window.print).toHaveBeenCalledTimes(1);
  });

  it('Cupom 80 mm troca para o cupom antes de imprimir; Ver o recibo volta', async () => {
    await montar();
    let naHora = null;
    window.print.mockImplementation(() => { naHora = { formato: pagina().dataset.formato, folha: regraDaFolha() }; });
    await clicar(botao('Cupom 80 mm'));
    expect(window.print).toHaveBeenCalledTimes(1);
    expect(naHora).toEqual({ formato: 'cupom', folha: expect.stringContaining('size: 80mm auto') });
    for (const t of ['COMPROVANTE DE PAGAMENTO', 'Aluno: Mariana Teste', 'Plano: Clube+ Start', '130,80', 'TOTAL', 'Recebido por: Ana Souza', 'Obrigado!']) {
      expect(corpo(), t).toContain(t);
    }
    await clicar(botao('Ver o recibo'));
    expect(pagina().dataset.formato).toBe('a4');
  });

  it('trocar entre o recibo e o cupom leva o foco ao botão que volta', async () => {
    await montar();
    const cupom = botao('Cupom 80 mm');
    cupom.focus();
    await clicar(cupom);
    expect(document.activeElement).toBe(botao('Ver o recibo'));
    await clicar(botao('Ver o recibo'));
    expect(document.activeElement).toBe(botao('Cupom 80 mm'));
  });

  it('a avulsa mostra a descrição, e a dispensa aparece sem o motivo', async () => {
    resposta = { status: 200, body: { ...RESPOSTA, comprovante: { ...COMP, comContrato: false, plano: null, dispensado: true, itens: [{ ...COMP.itens[0], rotulo: 'Avulsa', descricao: 'Camiseta', multaCentavos: 0, jurosCentavos: 0 }] } } };
    await montar();
    expect(corpo()).toContain('Camiseta');
    expect(corpo()).toContain('Multa e juros dispensados');
  });

  it('o cancelado diz o dia', async () => {
    resposta = { status: 200, body: { ...RESPOSTA, comprovante: { ...COMP, status: 'cancelado', canceladoEm: '2026-12-02' } } };
    await montar();
    expect(corpo()).toContain('Este comprovante foi cancelado em 02/12/2026.');
  });

  it('o cancelado não diz que o pagamento vale: título desfeito, total riscado e a faixa em role=status', async () => {
    resposta = { status: 200, body: { ...RESPOSTA, comprovante: { ...COMP, status: 'cancelado', canceladoEm: '2026-12-02' } } };
    await montar();
    expect(document.querySelector('h1').textContent).toBe('Pagamento desfeito');
    expect(corpo()).not.toContain('Pagamento recebido');
    expect(corpo()).not.toContain('Total pago');
    expect(document.querySelector('.cpv-total del').textContent).toBe('R$ 133,90');
    expect(document.querySelector('.cpv-cancelado').getAttribute('role')).toBe('status');
    await clicar(botao('Cupom 80 mm'));
    expect(document.querySelector('.cpv-cupom del').textContent).toBe('R$ 133,90');
    expect(document.querySelector('.cpv-cancelado').getAttribute('role')).toBe('status');
  });

  it('não encontrado, limite e falha têm o próprio texto, sem botão', async () => {
    resposta = { status: 200, body: { found: false } };
    await montar();
    expect(corpo()).toContain('Não encontramos este comprovante.');
    expect(document.querySelectorAll('button')).toHaveLength(0);
    expect(document.title).toBe('Comprovante');
    await act(async () => { root.unmount(); });
    resposta = { status: 429, body: { error: 'x' } };
    await montar();
    expect(corpo()).toContain('Muitas tentativas.');
    await act(async () => { root.unmount(); });
    resposta = new Error('sem rede');
    await montar();
    expect(corpo()).toContain('Não deu para abrir agora.');
  });
});
