// O WhatsApp das mensagens automáticas (parte 3): o que a linha dos Ajustes
// diz com o número escolhido, caído ou removido, e o telefone na tela.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../firebase.js', () => ({ auth: { currentUser: null } }));

const { resumoDoNumero, situacaoDoCanal, telefoneTexto, pedirAoZap } = await import('../mensagens/numeroZap.js');
const { auth } = await import('../firebase.js');

const ID = '0f8e2c1a-1b2c-4d5e-8f90-123456789abc';
const ligado = { id: ID, nome: 'Automações', telefone: '5551999990000', status: 'CONNECTED', conectado: true };

describe('número das automações', () => {
  it('sem número fixo, diz o caminho automático', () => {
    const r = resumoDoNumero({ zapCanalId: null }, [ligado]);
    expect(r.escolhido).toBeNull();
    expect(r.aviso).toBeNull();
    expect(r.texto).toMatch(/Sem número fixo/);
  });

  it('com o número conectado, diz o nome e o telefone, sem aviso', () => {
    const r = resumoDoNumero({ zapCanalId: ID, zapCanalNome: 'Velho' }, [ligado]);
    expect(r.texto).toBe('Sai só pelo número Automações, (51) 99999-0000.');
    expect(r.aviso).toBeNull();
  });

  it('caído avisa que espera; removido avisa que nada sai pelo WhatsApp', () => {
    expect(resumoDoNumero({ zapCanalId: ID }, [{ ...ligado, conectado: false, status: 'DISCONNECTED' }]).aviso).toMatch(/esperam/);
    expect(resumoDoNumero({ zapCanalId: ID, zapCanalNome: 'Automações' }, []).aviso).toMatch(/não existe mais/);
  });

  it('nas réguas dos leads, sem número fixo fala da conversa do lead', () => {
    expect(resumoDoNumero(null, [ligado], { quem: 'lead' }).texto).toMatch(/em que o lead já conversa/);
  });

  it('enquanto a lista não chegou, usa o nome gravado e não avisa nada', () => {
    const r = resumoDoNumero({ zapCanalId: ID, zapCanalNome: 'Automações' }, null);
    expect(r).toMatchObject({ aviso: null, texto: 'Sai só pelo número Automações.' });
  });

  it('situação em palavras e telefone no formato do Brasil', () => {
    expect(situacaoDoCanal(ligado).texto).toBe('Conectado');
    expect(situacaoDoCanal({ status: 'AWAITING_QR' }).texto).toBe('Esperando ler o QR');
    expect(situacaoDoCanal(null).texto).toBe('Não existe mais');
    expect(telefoneTexto('555133334444')).toBe('(51) 3333-4444');
    expect(telefoneTexto('')).toBe('');
  });

  it('sem login, o pedido não sai', async () => {
    await expect(pedirAoZap('mensagens-zap-canais')).rejects.toThrow('Entre de novo');
  });
  it('sem internet, a janela mostra uma frase nossa, nunca o erro do navegador', async () => {
    auth.currentUser = { getIdToken: async () => 'token' };
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    try {
      await expect(pedirAoZap('mensagens-zap-canais')).rejects.toMatchObject({ code: 'sem_internet', message: expect.stringMatching(/Sem conexão/) });
    } finally {
      vi.unstubAllGlobals();
      auth.currentUser = null;
    }
  });
});
