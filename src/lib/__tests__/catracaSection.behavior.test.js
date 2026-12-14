// @vitest-environment jsdom
// A tela Configurações → Conexões → Catraca, montada de verdade, com o
// Firestore falso respondendo tenants/{id} e a lista de quem ficou sem vínculo.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const fs = vi.hoisted(() => ({ tenant: null, vinculos: [], assinaturas: 0, falhaLista: false, aparelhos: [] }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    doc: (_db, ...p) => ({ tipo: 'doc', caminho: p.join('/') }),
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    where: () => ({}),
    query: (col) => col,
    onSnapshot: (ref, ok, erro) => {
      fs.assinaturas += 1;
      if (ref.tipo !== 'doc' && fs.falhaLista) { erro(new Error('negado')); return () => {}; }
      if (ref.tipo === 'doc') ok({ exists: () => fs.tenant != null, data: () => fs.tenant });
      else ok({ docs: fs.vinculos.map((v) => ({ id: String(v.id), data: () => v })) });
      return () => {};
    },
  };
});
vi.mock('../firebase.js', () => ({
  appId: 'acad', CATRACA_VINCULOS_PATH: 'stronix_catraca_vinculos', db: {},
  auth: { currentUser: { getIdToken: async () => 'tok' } },
}));

const { CatracaSection } = await import('../../views/settings/CatracaSection.jsx');
const { hojeEmBrasilia } = await import('../faltosos/dias.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const LEADS = [{ id: 'l1', name: 'Ana Souza' }, { id: 'l2', name: 'Bia Lima' }];
const KEY = `ctk_${'a'.repeat(48)}`;

let root = null;
let chamadas = [];
async function montar(props = {}) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(CatracaSection, { db: {}, appUser: { tenantId: 'acad' }, leads: LEADS, ...props })));
  });
}
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const digitar = (input, valor) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const minutosAtras = (n) => new Date(Date.now() - n * 60000);

beforeEach(() => {
  // Segunda, 30/11/2026, meio-dia em Brasília: dentro do horário padrão.
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-11-30T15:00:00Z'));
  fs.tenant = null;
  fs.vinculos = [];
  fs.assinaturas = 0;
  fs.falhaLista = false;
  chamadas = [];
  fs.aparelhos = [];
  globalThis.fetch = vi.fn(async (url, opcoes) => {
    const corpo = JSON.parse(opcoes.body);
    // A lista de computadores é lida ao abrir a tela; os testes olham só o que a pessoa faz.
    if (corpo.action === 'catraca-aparelhos') return { ok: true, json: async () => ({ ok: true, aparelhos: fs.aparelhos }) };
    chamadas.push({ url, corpo });
    return { ok: true, json: async () => ({ ok: true, key: KEY, keyPrefix: KEY.slice(0, 12) }) };
  });
  vi.stubGlobal('confirm', () => true);
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('situação e chave', () => {
  it('sem chave: mostra o estado e o botão de gerar', async () => {
    await montar();
    expect(document.body.textContent).toContain('Sem chave');
    expect(botao('Gerar chave')).toBeTruthy();
  });

  it('gerar chama a api, mostra a chave uma vez e avisa para copiar', async () => {
    await montar();
    await act(async () => { botao('Gerar chave').click(); });
    expect(chamadas[0]).toEqual({ url: '/api/zap', corpo: { action: 'catraca-generate' } });
    expect(document.body.textContent).toContain(KEY);
    expect(document.body.textContent).toContain('Copie agora');
  });

  it('conectada: mostra a versão, a hora do último sinal e as contagens de hoje', async () => {
    fs.tenant = { integrations: { catraca: {
      keyHash: 'h', keyPrefix: 'ctk_aaaaaaaa', lastSeenAt: minutosAtras(1), lastPassAt: minutosAtras(3), version: '0.1.0', unparsed: 0,
      contagens: { [hojeEmBrasilia()]: { pessoas: 12, semVinculo: 3 } },
    } } };
    await montar();
    const texto = document.body.textContent;
    expect(texto).toContain('Conectada');
    expect(texto).toContain('0.1.0');
    expect(texto).toMatch(/12 pessoas/);
    expect(texto).toMatch(/3 sem vínculo/);
  });

  it('sem sinal dentro do horário: avisa em vermelho', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(30) } } };
    await montar();
    expect(document.body.textContent).toContain('Sem sinal');
  });

  it('log não entendido: mostra o aviso do formato', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1), formatChanged: true, unparsed: 14 } } };
    await montar();
    expect(document.body.textContent).toContain('Log não entendido');
    expect(document.body.textContent).toMatch(/14 blocos/);
  });
});

describe('horário de funcionamento', () => {
  it('liga o domingo e salva pela api', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    await montar();
    expect(botao('Salvar horário').disabled).toBe(true);
    await act(async () => { botao('Dom').click(); });
    expect(botao('Salvar horário').disabled).toBe(false);
    await act(async () => { botao('Salvar horário').click(); });
    expect(chamadas.at(-1).corpo).toEqual({ action: 'catraca-config', funcionamento: { dias: [0, 1, 2, 3, 4, 5, 6], de: '06:00', ate: '22:00' } });
  });
});

describe('quem ficou sem vínculo', () => {
  it('lista o cliente, busca o aluno pelo nome e liga pela api', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    fs.vinculos = [{ id: 10, nome: 'Ana S.', semVinculo: true, conflito: false }];
    await montar();
    expect(document.body.textContent).toContain('Ana S.');
    const busca = document.querySelector('input[type="search"]');
    await act(async () => { digitar(busca, 'ana'); });
    expect(document.body.textContent).toContain('Ana Souza');
    expect(document.body.textContent).not.toContain('Bia Lima');
    const ligar = document.querySelector('button[aria-label="Ligar a Ana Souza"]');
    expect(ligar?.textContent.trim()).toBe('Ligar');
    await act(async () => { ligar.click(); });
    expect(chamadas.at(-1).corpo).toEqual({ action: 'catraca-vincular', idCliente: 10, leadId: 'l1' });
  });

  it('lista vazia explica quando o nome aparece', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    await montar();
    expect(document.body.textContent).toContain('Quem estiver com contrato valendo e não tiver aluno aparece aqui');
  });

  it('cliente em conflito diz que mais de um aluno combina', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    fs.vinculos = [{ id: 11, semVinculo: true, conflito: true }];
    await montar();
    expect(document.body.textContent).toContain('Mais de um aluno combina');
    expect(document.body.textContent).toContain('Cliente 11');
  });
});

describe('portão de ociosidade e erro da lista', () => {
  it('com listenersActive falso, nenhuma assinatura é aberta', async () => {
    await montar({ listenersActive: false });
    expect(fs.assinaturas).toBe(0);
  });

  it('com listenersActive verdadeiro, assina o documento e a lista', async () => {
    await montar();
    expect(fs.assinaturas).toBe(2);
  });

  it('falha na leitura da lista mostra o aviso, e não a frase de lista vazia', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    fs.falhaLista = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar();
    const alerta = [...document.querySelectorAll('[role="alert"]')].find((n) => n.textContent.includes('clientes sem vínculo'));
    expect(alerta?.textContent).toContain('Não deu para ler a lista de clientes sem vínculo. Recarregue a página.');
    expect(document.body.textContent).not.toContain('Quem estiver com contrato valendo e não tiver aluno aparece aqui');
  });
});

describe('fotos dos alunos', () => {
  const interruptor = () => document.getElementById('catraca-foto-facial');

  it('mostra as contagens de hoje e a chave da foto facial ligada por padrão', async () => {
    fs.tenant = { integrations: { catraca: {
      keyHash: 'h', lastSeenAt: minutosAtras(1), contagens: { [hojeEmBrasilia()]: { fotosGravadas: 40, fotosPuladas: 2 } },
    } } };
    await montar();
    expect(document.body.textContent).toMatch(/40 fotos gravadas/);
    expect(document.body.textContent).toMatch(/2 puladas/);
    expect(interruptor().getAttribute('aria-checked')).toBe('true');
  });

  it('desligar a foto facial salva pela api', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    await montar();
    await act(async () => { interruptor().click(); });
    expect(chamadas.at(-1).corpo).toEqual({ action: 'catraca-config', usarFotoFacial: false });
  });

  it('remover as fotos faciais pede confirmação, chama a api e diz quantas saíram', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    globalThis.fetch = vi.fn(async (url, opcoes) => {
      chamadas.push({ url, corpo: JSON.parse(opcoes.body) });
      return { ok: true, json: async () => ({ ok: true, removidas: 12 }) };
    });
    await montar();
    await act(async () => { botao('Remover as fotos do cadastro facial').click(); });
    expect(chamadas.at(-1).corpo).toEqual({ action: 'catraca-remover-fotos-faciais' });
    expect(toast.success).toHaveBeenCalledWith('12 fotos removidas.');
  });

  it('sem confirmar, nada é removido', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    vi.stubGlobal('confirm', () => false);
    await montar();
    await act(async () => { botao('Remover as fotos do cadastro facial').click(); });
    expect(chamadas).toEqual([]);
  });
});

describe('avisos na recepção e computadores', () => {
  it('liga e desliga os avisos, muda os dias e salva os quatro de uma vez', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', avisos: { vencido: { ligado: true, dias: 3 } } } } };
    await montar();
    const salvar = botao('Salvar avisos');
    expect(salvar.disabled).toBe(true);
    await act(async () => { document.getElementById('catraca-aviso-trancado').click(); });
    const [diasVencido] = [...document.querySelectorAll('input[type="number"]')];
    expect(diasVencido.value).toBe('3');
    await act(async () => { digitar(diasVencido, '7'); });
    await act(async () => { botao('Salvar avisos').click(); });
    expect(chamadas).toEqual([{ url: '/api/zap', corpo: { action: 'catraca-config', avisos: {
      vencido: { ligado: true, dias: 7 }, trancado: { ligado: false }, semContrato: { ligado: true }, parcela: { ligado: true, dias: 5 },
    } } }]);
  });

  it('dias fora do limite não salvam', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h' } } };
    await montar();
    const dias = document.querySelectorAll('input[type="number"]')[1];
    await act(async () => { digitar(dias, '200'); });
    expect(document.body.textContent).toContain('Os dias vão de 0 a 90.');
    expect(botao('Salvar avisos').disabled).toBe(true);
  });

  it('lista os computadores e desliga um com confirmação', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h' } } };
    fs.aparelhos = [
      { id: 'a1', nome: 'Recepção', modo: 'recepcao', vistoEm: minutosAtras(2).toISOString(), versao: '1.0.0', revogado: false },
      { id: 'a2', nome: 'Sala dos professores', modo: 'impressao', vistoEm: null, versao: null, revogado: true },
    ];
    await montar();
    await act(async () => {});
    expect(document.body.textContent).toContain('Recepção, com a catraca · Ligado agora · versão 1.0.0');
    expect(document.body.textContent).toContain('Só impressão de treinos · Desligado');
    const desligar = document.querySelector('button[aria-label="Desligar Recepção"]');
    expect(document.querySelector('button[aria-label="Desligar Sala dos professores"]')).toBeNull();
    await act(async () => { desligar.click(); });
    expect(chamadas).toEqual([{ url: '/api/zap', corpo: { action: 'catraca-aparelho-desligar', aparelhoId: 'a1' } }]);
  });
});
