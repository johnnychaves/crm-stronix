// @vitest-environment jsdom
// A gaveta do Registro geral (src/components/profile/registro/RegistroGaveta.jsx),
// em jsdom: junta as linhas gravadas com as de antes (da Linha do tempo, só
// até a primeira gravada), mostra o antes e o depois na linha fechada, abre o
// detalhe no clique, filtra pela busca e diz quando a leitura falhou. A leitura
// é um dublê do useRegistroDaFicha.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const leitura = vi.hoisted(() => ({ estado: { linhas: null, erro: false } }));
vi.mock('../../hooks/useRegistroDaFicha.js', () => ({ useRegistroDaFicha: () => leitura.estado }));
const dispensas = vi.hoisted(() => []);
vi.mock('../rotinasWrites.js', () => ({ dismissIntro: (args) => { dispensas.push(args); return Promise.resolve(); } }));
const { RegistroGaveta } = await import('../../components/profile/registro/RegistroGaveta.jsx');
const { RegistroDaFicha } = await import('../../views/ficha/RegistroDaFicha.jsx');
// As duas telas usam o useRegistroGeral: cada caso roda nas duas.
const TELAS = [['Stronilead', RegistroGaveta], ['Gestão', RegistroDaFicha]];
const { legadoDaInteracao, legadoDaLinhaDoTempo, filtrarRegistro, linhasDoRegistro, pessoasDoRegistro, linhasParaCsv } = await import('../registroLeitura.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const lead = { id: 'l1', name: 'Mariana Couto' };
const gravada = {
  id: 'r1', leadId: 'l1', categoria: 'contrato', tipo: 'contrato_corrigido', titulo: 'Contrato corrigido', alvo: 'Musculação Anual',
  mudancas: [{ rotulo: 'Fim do contrato', antes: '15/01/2027', depois: '29/01/2027' }], linhas: [], dias: 14,
  motivo: 'Compensação da reforma', porId: 'c1', porNome: 'Carlos Mendes', em: new Date('2026-12-03T13:15:00Z'),
};
const interacoes = [
  // Depois da primeira gravada: a mesma mudança já tem linha própria.
  { id: 'i1', text: 'Contrato corrigido — Plano Musculação Anual (R$ 2.279,00).', type: 'status_change', createdAt: new Date('2026-12-03T13:15:01Z'), consultantName: 'Carlos Mendes', actorId: 'c1' },
  { id: 'i2', text: 'Responsável alterado de [Beatriz Lima] para [Ana Souza].', type: 'status_change', createdAt: new Date('2026-06-30T18:12:00Z'), consultantName: 'Carlos Mendes', actorId: 'c1' },
  { id: 'i3', text: 'Vencimento da parcela 5 de 12 trocado de 10/12 para 15/12. Motivo: Salário.', type: 'financeiro', createdAt: new Date('2026-11-20T12:05:00Z'), consultantName: 'Ana Souza', actorId: 'a1' },
  { id: 'i4', text: 'Anotação qualquer', type: 'note', createdAt: new Date('2026-11-01T12:00:00Z') },
];

let root; let host; let Tela = RegistroGaveta;
function montar(props = {}) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(h(Tela, { open: true, onOpenChange: () => {}, db: {}, lead, interactions: interacoes, ...props })));
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); document.body.innerHTML = ''; });

describe('a leitura', () => {
  it('lê a troca de consultor, o vencimento e o evento de contrato da Linha do tempo', () => {
    expect(legadoDaInteracao(interacoes[1])).toMatchObject({ categoria: 'responsaveis', legado: true, mudancas: [{ rotulo: 'Consultor', antes: 'Beatriz Lima', depois: 'Ana Souza' }] });
    expect(legadoDaInteracao(interacoes[2])).toMatchObject({ categoria: 'financeiro', titulo: 'Vencimento da parcela trocado', mudancas: [{ rotulo: 'Vencimento', antes: '10/12', depois: '15/12' }] });
    expect(legadoDaInteracao(interacoes[0])).toMatchObject({ categoria: 'contrato', titulo: 'Contrato corrigido', alvo: 'Musculação Anual' });
    expect(legadoDaInteracao(interacoes[3])).toBeNull();
  });

  it('as de antes param na primeira linha gravada', () => {
    const g = linhasDoRegistro([gravada]);
    expect(legadoDaLinhaDoTempo(interacoes, g).map((r) => r.id)).toEqual(['i-i2', 'i-i3']);
    expect(legadoDaLinhaDoTempo(interacoes, []).map((r) => r.id)).toEqual(['i-i1', 'i-i2', 'i-i3']);
  });

  it('filtra por tipo, pessoa, período e busca sem acento', () => {
    const agora = new Date('2026-12-04T12:00:00Z');
    const todas = [...linhasDoRegistro([gravada]), ...legadoDaLinhaDoTempo(interacoes, linhasDoRegistro([gravada]))];
    expect(filtrarRegistro(todas, { cats: ['financeiro'] }, agora).map((r) => r.id)).toEqual(['i-i3']);
    expect(filtrarRegistro(todas, { pessoa: 'a1' }, agora)).toHaveLength(1);
    expect(filtrarRegistro(todas, { periodo: '30' }, agora).map((r) => r.id)).toEqual(['r1', 'i-i3']);
    expect(filtrarRegistro(todas, { busca: 'compensacao' }, agora).map((r) => r.id)).toEqual(['r1']);
    expect(pessoasDoRegistro(todas)).toEqual([{ id: 'a1', nome: 'Ana Souza' }, { id: 'c1', nome: 'Carlos Mendes' }]);
  });

  it('a planilha diz a fonte de cada linha', () => {
    const [r] = linhasParaCsv(linhasDoRegistro([gravada]));
    expect(r).toMatchObject({ data: '03/12/2026', hora: '10:15', tipo: 'Contrato', mudancas: 'Fim do contrato: 15/01/2027 → 29/01/2027', fonte: 'Registro geral' });
  });
});

describe.each(TELAS)('a gaveta (%s)', (_nome, tela) => {
  beforeEach(() => { Tela = tela; });
  it('mostra as linhas por mês, com o antes e o depois, e abre o detalhe no clique', () => {
    leitura.estado = { linhas: [gravada], erro: false };
    montar();
    const texto = document.body.textContent;
    expect(texto).toContain('Registro geral');
    expect(texto).toContain('Mariana Couto · 3 registros');
    expect(texto).toContain('dezembro de 2026');
    expect(texto).toContain('+14 dias');
    const botao = [...document.querySelectorAll('button[aria-expanded]')].find((b) => b.textContent.includes('Contrato corrigido'));
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    act(() => botao.click());
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.textContent).toContain('Motivo: Compensação da reforma');
  });

  it('a busca filtra, e o Limpar volta tudo', () => {
    leitura.estado = { linhas: [gravada], erro: false };
    montar();
    const input = document.querySelector('input[placeholder^="Buscar"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    act(() => { setter.call(input, 'Beatriz'); input.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(document.body.textContent).toContain('1 de 3 registros');
    expect(document.body.textContent).not.toContain('Contrato corrigido');
    const limpar = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Limpar');
    act(() => limpar.click());
    expect(document.body.textContent).toContain('3 registros');
  });

  it('a falha da leitura diz que falhou, nunca "nenhum registro"', () => {
    leitura.estado = { linhas: null, erro: true };
    montar();
    expect(document.querySelector('[role="alert"]').textContent).toContain('Não deu para ler o registro');
    expect(document.body.textContent).not.toContain('Nenhum registro');
  });

  it('o Exportar só aparece para quem exporta', () => {
    leitura.estado = { linhas: [gravada], erro: false };
    montar();
    expect([...document.querySelectorAll('button')].some((b) => b.textContent.includes('Exportar'))).toBe(false);
    act(() => root.unmount()); host.remove();
    montar({ podeExportar: true });
    expect([...document.querySelectorAll('button')].some((b) => b.textContent.includes('Exportar'))).toBe(true);
  });
});

describe('no Stronilead (sem o Stronix 2.0)', () => {
  beforeEach(() => { Tela = RegistroGaveta; });
  it('esconde o trancamento e o Financeiro, gravados ou lidos da Linha do tempo', () => {
    const trancada = { ...gravada, id: 'r0', tipo: 'contrato_trancado', titulo: 'Contrato trancado', mudancas: [], dias: null, motivo: 'Viagem', em: new Date('2026-12-01T13:00:00Z') };
    const antigas = [
      ...interacoes,
      { id: 'i5', text: 'Contrato trancado — Plano Musculação Anual (R$ 2.279,00).', type: 'status_change', createdAt: new Date('2026-05-02T12:00:00Z'), consultantName: 'Carlos Mendes', actorId: 'c1' },
    ];
    leitura.estado = { linhas: [gravada, trancada], erro: false };
    montar({ gestao: false, interactions: antigas });
    const texto = document.body.textContent;
    expect(texto).toContain('Mariana Couto · 2 registros');
    expect(texto).toContain('Contrato corrigido');
    expect(texto).toContain('Consultor');
    expect(texto).not.toContain('trancado');
    expect(texto).not.toContain('Vencimento');
  });

  it('com o Stronix 2.0 continua tudo', () => {
    const trancada = { ...gravada, id: 'r0', tipo: 'contrato_trancado', titulo: 'Contrato trancado', mudancas: [], dias: null, em: new Date('2026-12-01T13:00:00Z') };
    leitura.estado = { linhas: [gravada, trancada], erro: false };
    montar();
    expect(document.body.textContent).toContain('Contrato trancado');
  });
});

// O tutorial em balões (Johnny, 11/12/2026: "igual como é feito no STRONIX
// Coach"): abre sozinho na primeira vez, Esc fecha só ele e grava o "já viu";
// quem já viu abre pelo "Como usar".
describe.each(TELAS)('o tutorial do Registro geral (%s)', (nome, tela) => {
  // O "já viu" fica na memória da sessão, por pessoa: cada tela tem a sua.
  const novato = { id: `u-novo-${nome}` };
  beforeEach(() => { Tela = tela; });
  afterEach(() => { vi.useRealTimers(); dispensas.length = 0; });
  const passeio = () => document.querySelector('[data-slot="passeio"]');
  const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

  it('abre sozinho na primeira vez, anda pelos passos, e o Esc fecha só ele e grava a marca', () => {
    vi.useFakeTimers();
    leitura.estado = { linhas: [gravada], erro: false };
    montar({ appUser: novato, gestao: false });
    expect(passeio()).toBeNull();
    act(() => { vi.advanceTimersByTime(700); });
    expect(passeio()).not.toBeNull();
    expect(passeio().textContent).toContain('1 de 5');
    expect(passeio().textContent).toContain('Registro geral');
    act(() => botao('Começar').click());
    act(() => { vi.advanceTimersByTime(3000); });
    expect(passeio().textContent).toContain('2 de 5');
    expect(passeio().textContent).toContain('Busque o que procura');
    act(() => { passeio().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(passeio()).toBeNull();
    expect(document.body.textContent).toContain('Mariana Couto');
    expect(dispensas).toEqual([{ db: {}, userId: novato.id, introId: 'registro-geral' }]);
  });

  it('quem já viu não vê de novo sozinho, mas abre pelo "Como usar"', () => {
    vi.useFakeTimers();
    leitura.estado = { linhas: [gravada], erro: false };
    montar({ appUser: { id: 'u-visto', introsDismissed: { 'registro-geral': true } } });
    act(() => { vi.advanceTimersByTime(700); });
    expect(passeio()).toBeNull();
    act(() => botao('Como usar').click());
    expect(passeio()).not.toBeNull();
    act(() => { vi.advanceTimersByTime(3000); });
    act(() => botao('Pular').click());
    expect(passeio()).toBeNull();
    expect(dispensas).toEqual([]);
  });
});
