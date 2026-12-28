// @vitest-environment jsdom
// Configurações → Conexões → Catraca, montada de verdade, com o Firestore falso
// respondendo tenants/{id} e a lista de quem ficou sem ligação.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { botao, clicar, desmontar, digitar, montar as montarPagina, naJanela, rotulado, sair, tela, toast } from './fixtures/paginaDasConfiguracoes.js';

const fs = vi.hoisted(() => ({ tenant: null, vinculos: [], assinaturas: 0, falhaLista: false, aparelhos: [], avisar: null }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  doc: (_db, ...p) => ({ tipo: 'doc', caminho: p.join('/') }),
  collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
  where: () => ({}),
  query: (col) => col,
  onSnapshot: (ref, ok, erro) => {
    fs.assinaturas += 1;
    if (ref.tipo !== 'doc' && fs.falhaLista) { erro(new Error('negado')); return () => {}; }
    if (ref.tipo === 'doc') {
      fs.avisar = () => ok({ exists: () => fs.tenant != null, data: () => fs.tenant });
      fs.avisar();
    } else ok({ docs: fs.vinculos.map((v) => ({ id: String(v.id), data: () => v })) });
    return () => {};
  },
}));
vi.mock('../firebase.js', () => ({
  appId: 'acad', CATRACA_VINCULOS_PATH: 'stronix_catraca_vinculos', db: {},
  auth: { currentUser: { getIdToken: async () => 'tok' } },
}));

const { CatracaPagina } = await import('../../views/configuracoes/paginas/CatracaPagina.jsx');
const { hojeEmBrasilia } = await import('../faltosos/dias.js');

const LEADS = [{ id: 'l1', name: 'Ana Souza' }, { id: 'l2', name: 'Bia Lima' }];
const KEY = `ctk_${'a'.repeat(48)}`;
let chamadas = [];
let recusar = false;
const montar = (props = {}) => montarPagina(CatracaPagina, { appUser: { tenantId: 'acad' }, leads: LEADS, ...props });
const minutosAtras = (n) => new Date(Date.now() - n * 60000);
const conectada = (mais = {}) => { fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1), ...mais } } }; };

beforeEach(() => {
  // Segunda, 30/11/2026, meio-dia em Brasília: dentro do horário padrão.
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-11-30T15:00:00Z'));
  Object.assign(fs, { tenant: null, vinculos: [], assinaturas: 0, falhaLista: false, aparelhos: [], avisar: null });
  chamadas = [];
  recusar = false;
  globalThis.fetch = vi.fn(async (_url, opcoes) => {
    const corpo = JSON.parse(opcoes.body);
    // A lista de computadores é lida ao abrir a tela; os testes olham só o que a pessoa faz.
    if (corpo.action === 'catraca-aparelhos') return { ok: true, json: async () => ({ aparelhos: fs.aparelhos }) };
    chamadas.push(corpo);
    if (recusar) return { ok: false, json: async () => ({ message: 'Não deu.' }) };
    return { ok: true, json: async () => ({ ok: true, key: KEY, removidas: 12 }) };
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => { await desmontar(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('situação e chave', () => {
  it('sem chave: mostra o estado e o botão de gerar', async () => {
    await montar();
    expect(tela()).toContain('Sem chave');
    expect(botao('Gerar chave')).toBeTruthy();
  });

  it('gerar mostra a chave uma vez e avisa para copiar', async () => {
    await montar();
    await clicar(botao('Gerar chave'));
    expect(chamadas[0]).toEqual({ action: 'catraca-generate' });
    expect(tela()).toContain(KEY);
    expect(tela()).toContain('Copie agora');
  });

  it('conectada: mostra a versão e as contagens de hoje', async () => {
    conectada({ version: '0.1.0', contagens: { [hojeEmBrasilia()]: { pessoas: 12, semVinculo: 3 } } });
    await montar();
    expect(tela()).toContain('Conectada');
    expect(tela()).toContain('Versão 0.1.0');
    expect(tela()).toContain('12 pessoas');
    expect(tela()).toContain('3 sem ligação com um aluno');
  });

  it('sem sinal dentro do horário: diz', async () => {
    conectada({ lastSeenAt: minutosAtras(30) });
    await montar();
    expect(tela()).toContain('Sem sinal');
  });

  it('log não entendido: mostra o aviso do formato', async () => {
    conectada({ formatChanged: true, unparsed: 14 });
    await montar();
    expect(tela()).toContain('Log não entendido');
    expect(tela()).toContain('14 blocos');
  });
});

describe('horário da academia', () => {
  it('o domingo grava na hora, e a tela já mostra a escolha', async () => {
    conectada();
    await montar();
    await clicar(rotulado('Domingo'));
    expect(chamadas).toEqual([{ action: 'catraca-config', funcionamento: { dias: [0, 1, 2, 3, 4, 5, 6], de: '06:00', ate: '22:00' } }]);
    expect(rotulado('Domingo').getAttribute('aria-pressed')).toBe('true');
  });

  it('duas trocas seguidas: a segunda leva a primeira junto', async () => {
    conectada();
    await montar();
    await act(async () => { rotulado('Domingo').click(); });
    await act(async () => { rotulado('Sábado').click(); });
    expect(chamadas.at(-1).funcionamento.dias).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('a gravação recusada volta ao que era', async () => {
    recusar = true;
    conectada();
    await montar();
    await clicar(rotulado('Domingo'));
    expect(toast.error).toHaveBeenCalledWith('Não deu.');
    expect(rotulado('Domingo').getAttribute('aria-pressed')).toBe('false');
  });

  it('o último dia não sai, e a hora grava ao sair do campo', async () => {
    conectada({ funcionamento: { dias: [1], de: '06:00', ate: '22:00' } });
    await montar();
    await clicar(rotulado('Segunda'));
    expect(chamadas).toEqual([]);
    await digitar(rotulado('Fecha'), '21:00');
    await sair(rotulado('Fecha'));
    expect(chamadas.at(-1).funcionamento).toEqual({ dias: [1], de: '06:00', ate: '21:00' });
  });
});

describe('alunos sem ligação', () => {
  it('abre a pessoa, busca o aluno pelo nome e liga', async () => {
    conectada();
    fs.vinculos = [{ id: 10, nome: 'Ana S.', semVinculo: true, conflito: false }];
    await montar();
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.includes('Ana S.')));
    await digitar(document.querySelector('input[type="search"]'), 'ana');
    expect(tela()).toContain('Ana Souza');
    expect(tela()).not.toContain('Bia Lima');
    await clicar(rotulado('Ligar a Ana Souza'));
    expect(chamadas.at(-1)).toEqual({ action: 'catraca-vincular', idCliente: 10, leadId: 'l1' });
  });

  it('cliente em conflito diz que mais de um aluno combina', async () => {
    conectada();
    fs.vinculos = [{ id: 11, semVinculo: true, conflito: true }];
    await montar();
    expect(tela()).toContain('Mais de um aluno combina');
    expect(tela()).toContain('Cliente 11');
  });

  it('mostra seis e o resto no botão', async () => {
    conectada();
    fs.vinculos = Array.from({ length: 9 }, (_, i) => ({ id: 100 + i, semVinculo: true }));
    await montar();
    expect(tela()).not.toContain('Cliente 108');
    await clicar(botao('Mostrar os 9'));
    expect(tela()).toContain('Cliente 108');
  });

  it('falha na leitura mostra o aviso, e não a frase de lista vazia', async () => {
    conectada();
    fs.falhaLista = true;
    await montar();
    expect(document.querySelector('[role="alert"]').textContent).toContain('Não deu para ler a lista');
    expect(tela()).not.toContain('Ninguém agora');
  });
});

describe('portão de ociosidade', () => {
  it('com a tela em pausa, nenhuma assinatura é aberta', async () => {
    await montar({ ativa: false });
    expect(fs.assinaturas).toBe(0);
  });
  it('ativa, assina o documento e a lista', async () => {
    await montar();
    expect(fs.assinaturas).toBe(2);
  });
});

describe('fotos dos alunos', () => {
  const FACIAL = 'Usar a foto do reconhecimento facial';
  const TIRAR = 'Tirar as fotos do reconhecimento facial';

  it('a do reconhecimento facial vem ligada, e desligar grava', async () => {
    conectada({ contagens: { [hojeEmBrasilia()]: { fotosGravadas: 40, fotosPuladas: 2 } } });
    await montar();
    expect(tela()).toContain('Fotos que chegaram hoje40');
    expect(rotulado(FACIAL).getAttribute('aria-checked')).toBe('true');
    await clicar(rotulado(FACIAL));
    expect(chamadas).toEqual([{ action: 'catraca-config', usarFotoFacial: false }]);
  });

  it('tirar pede confirmação e diz quantas saíram', async () => {
    conectada();
    await montar();
    await clicar(botao(TIRAR));
    await naJanela('Voltar');
    expect(chamadas).toEqual([]);
    await clicar(botao(TIRAR));
    await naJanela('Tirar as fotos');
    expect(chamadas).toEqual([{ action: 'catraca-remover-fotos-faciais' }]);
    expect(toast.success).toHaveBeenCalledWith('12 fotos removidas.');
  });
});

describe('avisos na recepção e computadores', () => {
  const DIAS_VENCIDO = 'Contrato vencido, a partir de, em dias';

  it('cada mudança grava os quatro avisos juntos, com o que já tinha mudado', async () => {
    conectada({ avisos: { vencido: { ligado: true, dias: 3 } } });
    await montar();
    await clicar(rotulado('Contrato trancado'));
    expect(rotulado(DIAS_VENCIDO).value).toBe('3');
    await digitar(rotulado(DIAS_VENCIDO), '7');
    await sair(rotulado(DIAS_VENCIDO));
    expect(chamadas.at(-1)).toEqual({ action: 'catraca-config', avisos: {
      vencido: { ligado: true, dias: 7 }, trancado: { ligado: false }, semContrato: { ligado: true }, parcela: { ligado: true, dias: 5 },
    } });
  });

  it('dias fora do limite não gravam', async () => {
    conectada();
    await montar();
    const parcela = rotulado('Parcela em atraso, a partir de, em dias');
    await digitar(parcela, '200');
    await sair(parcela);
    expect(tela()).toContain('Use um número de 0 a 90.');
    expect(chamadas).toEqual([]);
  });

  it('lista os computadores e desliga um com confirmação', async () => {
    conectada();
    fs.aparelhos = [
      { id: 'a1', nome: 'Balcão', modo: 'recepcao', vistoEm: minutosAtras(2).toISOString(), versao: '1.0.0', revogado: false },
      { id: 'a2', nome: 'Sala dos professores', modo: 'impressao', vistoEm: null, versao: null, revogado: true },
    ];
    await montar();
    expect(tela()).toContain('Recepção, ligado agora, versão 1.0.0');
    expect(tela()).toContain('Só impressão de treinos, desligado');
    expect(rotulado('Desligar Sala dos professores')).toBe(null);
    await clicar(rotulado('Desligar Balcão'));
    await naJanela('Desligar');
    expect(chamadas).toEqual([{ action: 'catraca-aparelho-desligar', aparelhoId: 'a1' }]);
  });
});
