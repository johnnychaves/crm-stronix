import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  buildUniversalReferralLink, cpfDigitsOf, formatBirth, birthToIso, maskedCpf, identifyStudent, sendReferral,
  NOT_FOUND_MESSAGE, TOO_MANY_MESSAGE,
} from '../universalReferral.js';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const fetchDe = (status, corpo) => {
  const fn = vi.fn(async () => ({ status, json: async () => corpo }));
  vi.stubGlobal('fetch', fn);
  return fn;
};
const fetchSemRede = () => {
  const fn = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
  vi.stubGlobal('fetch', fn);
  return fn;
};
const corpoEnviado = (fn) => JSON.parse(fn.mock.calls[0][1].body);

describe('buildUniversalReferralLink', () => {
  it('é o endereço oficial mais /i/<academia>, sem ref', () => {
    expect(buildUniversalReferralLink('academia-alpha')).toBe('https://stronilead.com.br/i/academia-alpha');
  });

  it('na STRONIX Gestão, sai do gestaostronix.com.br', () => {
    expect(buildUniversalReferralLink('academia-alpha', ['faltosos', 'indicacao_universal'])).toBe('https://gestaostronix.com.br/i/academia-alpha');
  });
});

describe('máscaras e datas', () => {
  it('cpfDigitsOf tira tudo que não é dígito e corta em 11', () => {
    expect(cpfDigitsOf('529.982.247-25')).toBe('52998224725');
    expect(cpfDigitsOf('5299822472599')).toBe('52998224725');
  });

  it('formatBirth monta dd/mm/aaaa enquanto digita', () => {
    expect(formatBirth('2')).toBe('2');
    expect(formatBirth('2304')).toBe('23/04');
    expect(formatBirth('23041990')).toBe('23/04/1990');
    expect(formatBirth('230419901234')).toBe('23/04/1990');
  });

  it('birthToIso devolve AAAA-MM-DD para data real e null para o resto', () => {
    const agora = Date.UTC(2026, 10, 11);
    expect(birthToIso('23/04/1990', agora)).toBe('1990-04-23');
    expect(birthToIso('31/02/1990', agora)).toBeNull();
    expect(birthToIso('23/04/2027', agora)).toBeNull();
    expect(birthToIso('23/04/1899', agora)).toBeNull();
    expect(birthToIso('23/04/19', agora)).toBeNull();
    expect(birthToIso('', agora)).toBeNull();
  });

  it('maskedCpf mostra só os dois últimos dígitos', () => {
    expect(maskedCpf('529.982.247-25')).toBe('•••.•••.•••-25');
    expect(maskedCpf('529.982')).toBe('');
  });
});

describe('identifyStudent', () => {
  const pedido = { slug: 'academia-teste', cpf: '529.982.247-25', birthIso: '1990-04-23' };

  it('manda só os dígitos do CPF e a data em ISO, para o endereço sem query', async () => {
    const fn = fetchDe(200, { ok: true, token: 'passe-1', firstName: 'Maria' });
    await identifyStudent(pedido);
    expect(fn.mock.calls[0][0]).toBe('/api/tenant-resolve');
    expect(corpoEnviado(fn)).toEqual({
      action: 'referral-identify', slug: 'academia-teste', cpf: '52998224725', birthDate: '1990-04-23', website: '',
    });
  });

  it('200 com passe: ok', async () => {
    fetchDe(200, { ok: true, token: 'passe-1', firstName: 'Maria' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'ok', token: 'passe-1', firstName: 'Maria' });
  });

  it('404 nao_encontrado: erro. Outro 404 ou 403: indisponível', async () => {
    fetchDe(404, { error: 'nao_encontrado' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'erro' });
    fetchDe(404, { error: 'indisponivel' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'indisponivel' });
    fetchDe(403, { error: 'indisponivel' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'indisponivel' });
  });

  it('429: limite. Sem rede: rede. Outro status: falha', async () => {
    fetchDe(429, { error: 'limite' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'limite' });
    fetchSemRede();
    expect(await identifyStudent(pedido)).toEqual({ kind: 'rede' });
    fetchDe(500, {});
    expect(await identifyStudent(pedido)).toEqual({ kind: 'falha' });
  });
});

describe('sendReferral', () => {
  const pedido = { slug: 'academia-teste', token: 'passe-1', name: 'Pedro Lima', whatsapp: '(51) 9 8765-4321', modalidade: 'Musculação' };

  it('manda o passe no lugar do ref', async () => {
    const fn = fetchDe(200, { ok: true, firstName: 'Pedro' });
    await sendReferral(pedido);
    expect(corpoEnviado(fn)).toEqual({
      action: 'referral-signup', slug: 'academia-teste', token: 'passe-1', name: 'Pedro Lima',
      whatsapp: '(51) 9 8765-4321', modalidade: 'Musculação', website: '',
    });
  });

  it('200: ok com o primeiro nome do amigo', async () => {
    fetchDe(200, { ok: true, firstName: 'Pedro' });
    expect(await sendReferral(pedido)).toEqual({ kind: 'ok', firstName: 'Pedro' });
  });

  it('401: o passe acabou', async () => {
    fetchDe(401, { error: 'passe_expirado' });
    expect(await sendReferral(pedido)).toEqual({ kind: 'expirou' });
  });

  it('429 usa a mensagem do servidor; sem mensagem, a padrão', async () => {
    fetchDe(429, { error: 'limite_aluno', message: 'Você já indicou muitos amigos hoje. Fale com a recepção.' });
    expect(await sendReferral(pedido)).toEqual({ kind: 'limite', message: 'Você já indicou muitos amigos hoje. Fale com a recepção.' });
    fetchDe(429, {});
    expect((await sendReferral(pedido)).message).toBe(TOO_MANY_MESSAGE);
  });

  it('recusa do servidor mostra o texto dele; sem rede, rede', async () => {
    fetchDe(400, { error: 'Informe um WhatsApp válido, com DDD.' });
    expect(await sendReferral(pedido)).toEqual({ kind: 'falha', message: 'Informe um WhatsApp válido, com DDD.' });
    fetchSemRede();
    expect(await sendReferral(pedido)).toEqual({ kind: 'rede' });
  });

  it('a mensagem de "não encontrado" é a do mockup', () => {
    expect(NOT_FOUND_MESSAGE).toBe('Não encontramos um cadastro de aluno ativo com esses dados. Confira o CPF e a data de nascimento ou fale com a recepção.');
  });
});

describe('tempo limite do pedido', () => {
  const pedidoId = { slug: 'academia-teste', cpf: '529.982.247-25', birthIso: '1990-04-23' };
  const pedidoEnvio = { slug: 'academia-teste', token: 'passe-1', name: 'Pedro Lima', whatsapp: '(51) 9 8765-4321', modalidade: '' };

  // Um fetch que nunca responde sozinho: só termina se o sinal for abortado.
  const fetchPenduradoAteAbortar = () => {
    const fn = vi.fn((_url, opts) => new Promise((_resolve, reject) => {
      opts.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
    }));
    vi.stubGlobal('fetch', fn);
    return fn;
  };
  afterEach(() => { vi.useRealTimers(); });

  it('sem resposta, o pedido é abandonado aos 20 segundos (nem antes) e vira "sem rede"', async () => {
    vi.useFakeTimers();
    const fn = fetchPenduradoAteAbortar();
    let resultado = null;
    identifyStudent(pedidoId).then((r) => { resultado = r; });
    await vi.advanceTimersByTimeAsync(19999);
    expect(resultado).toBeNull();
    expect(fn.mock.calls[0][1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(fn.mock.calls[0][1].signal.aborted).toBe(true);
    expect(resultado).toEqual({ kind: 'rede' });
  });

  it('o envio do amigo também vira "sem rede" aos 20 segundos', async () => {
    vi.useFakeTimers();
    fetchPenduradoAteAbortar();
    let resultado = null;
    sendReferral(pedidoEnvio).then((r) => { resultado = r; });
    await vi.advanceTimersByTimeAsync(19999);
    expect(resultado).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(resultado).toEqual({ kind: 'rede' });
  });

  it('com resposta a tempo o relógio é desligado: nenhum temporizador fica para trás', async () => {
    vi.useFakeTimers();
    fetchDe(200, { ok: true, token: 'passe-1', firstName: 'Maria' });
    await identifyStudent(pedidoId);
    expect(vi.getTimerCount()).toBe(0);
    fetchSemRede();
    await sendReferral(pedidoEnvio);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('o fetch recebe o sinal de um AbortController', async () => {
    const fn = fetchDe(200, { ok: true, token: 'passe-1', firstName: 'Maria' });
    await identifyStudent(pedidoId);
    await sendReferral(pedidoEnvio);
    expect(fn.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(fn.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('um erro de tempo esgotado do próprio navegador também vira "sem rede"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('The operation timed out.', 'TimeoutError'); }));
    expect(await identifyStudent(pedidoId)).toEqual({ kind: 'rede' });
    expect(await sendReferral(pedidoEnvio)).toEqual({ kind: 'rede' });
  });

  it('sem AbortController no navegador, o pedido sai sem sinal e sem temporizador, e funciona', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('AbortController', undefined);
    const fn = fetchDe(200, { ok: true, token: 'passe-1', firstName: 'Maria' });
    expect(await identifyStudent(pedidoId)).toEqual({ kind: 'ok', token: 'passe-1', firstName: 'Maria' });
    expect(fn.mock.calls[0][1].signal).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('corpo da resposta que não é um objeto', () => {
  const pedidoId = { slug: 'academia-teste', cpf: '529.982.247-25', birthIso: '1990-04-23' };
  const pedidoEnvio = { slug: 'academia-teste', token: 'passe-1', name: 'Pedro Lima', whatsapp: '(51) 9 8765-4321', modalidade: '' };

  it('200 com corpo null: falha, sem lançar', async () => {
    fetchDe(200, null);
    expect(await identifyStudent(pedidoId)).toEqual({ kind: 'falha' });
    const envio = await sendReferral(pedidoEnvio);
    expect(envio.kind).toBe('falha');
  });

  it('corpo que não é JSON (a leitura falha): falha, sem lançar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } })));
    expect(await identifyStudent(pedidoId)).toEqual({ kind: 'falha' });
    expect((await sendReferral(pedidoEnvio)).kind).toBe('falha');
  });

  it('o 401 e o 429 continuam sendo lidos pelo status, mesmo com corpo null', async () => {
    fetchDe(401, null);
    expect(await sendReferral(pedidoEnvio)).toEqual({ kind: 'expirou' });
    fetchDe(429, null);
    expect(await identifyStudent(pedidoId)).toEqual({ kind: 'limite' });
  });
});
