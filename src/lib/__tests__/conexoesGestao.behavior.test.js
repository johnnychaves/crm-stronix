// @vitest-environment jsdom
// Configurações → Conexões da STRONIX Gestão: Coach, TV, Stronizap e Pay,
// montadas de verdade, com o Firestore falso respondendo tenants/{id}.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { botao, clicar, desmontar, janela, montar, naJanela, rotulado, tela, toast } from './fixtures/paginaDasConfiguracoes.js';

const fs = vi.hoisted(() => ({ tenant: null, falha: false, assinaturas: 0 }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  doc: (_db, ...p) => ({ caminho: p.join('/') }),
  onSnapshot: (_ref, ok, erro) => {
    fs.assinaturas += 1;
    if (fs.falha) erro(new Error('negado'));
    else ok({ exists: () => fs.tenant != null, data: () => fs.tenant });
    return () => {};
  },
}));
vi.mock('../firebase.js', () => ({ db: {}, auth: { currentUser: { getIdToken: async () => 'tok' } } }));

const P = '../../views/configuracoes/paginas';
const { CoachPagina } = await import(`${P}/CoachPagina.jsx`);
const { TvPagina } = await import(`${P}/TvPagina.jsx`);
const { StronizapPagina } = await import(`${P}/StronizapPagina.jsx`);
const { PayPagina } = await import(`${P}/PayPagina.jsx`);
const { coachEstado } = await import('../coachIntegration.js');

const appUser = { tenantId: 'acad', tenantModules: ['faltosos'] };
let chamadas = [];
let resposta = null;
beforeEach(() => {
  Object.assign(fs, { tenant: null, falha: false, assinaturas: 0 });
  chamadas = [];
  resposta = () => ({ ok: true, status: 200, json: async () => ({ ok: true }) });
  globalThis.fetch = vi.fn(async (url, opcoes) => {
    const corpo = JSON.parse(opcoes.body);
    chamadas.push({ url, corpo, auth: opcoes.headers.Authorization });
    return resposta(corpo);
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => { await desmontar(); vi.restoreAllMocks(); });
const comChave = (key) => { resposta = () => ({ ok: true, json: async () => ({ key }) }); };

describe('coachEstado', () => {
  it('lê o estado gravado pelo servidor', () => {
    expect(coachEstado(null)).toBe('desligado');
    expect(coachEstado({ keyHash: 'h', estado: 'ligado', revokedAt: null })).toBe('ligado');
    expect(coachEstado({ keyHash: 'h', estado: 'ligando', revokedAt: null })).toBe('ligando');
    expect(coachEstado({ keyHash: 'h', estado: 'erro', revokedAt: new Date() })).toBe('erro');
    expect(coachEstado({ keyHash: 'h', estado: 'desligado', revokedAt: new Date() })).toBe('desligado');
  });
});

describe('STRONIX Coach', () => {
  const abrir = () => montar(CoachPagina, { appUser });
  const chave = () => rotulado('STRONIX Coach');

  it('desligado: diz que nenhum aluno recebe convite', async () => {
    await abrir();
    expect(tela()).toContain('Desligado');
    expect(tela()).toContain('não manda convite, código nem e-mail a nenhum aluno');
    expect(chave().getAttribute('aria-checked')).toBe('false');
  });

  it('ligar confirma, chama coach-ligar com o token e não mostra chave nenhuma', async () => {
    await abrir();
    await clicar(chave());
    expect(chamadas).toEqual([]);
    await naJanela('Ligar');
    expect(chamadas).toEqual([{ url: '/api/zap', corpo: { action: 'coach-ligar' }, auth: 'Bearer tok' }]);
    expect(toast.success).toHaveBeenCalledWith('STRONIX Coach ligado.');
    expect(tela()).not.toMatch(/sck_/);
  });

  it('não liga sem confirmar', async () => {
    await abrir();
    await clicar(chave());
    await naJanela('Voltar');
    expect(chamadas).toEqual([]);
  });

  it('ligado: desligar confirma e chama coach-desligar', async () => {
    fs.tenant = { integrations: { coach: { keyHash: 'h', keyPrefix: 'sck_abcd', estado: 'ligado', revokedAt: null } } };
    await abrir();
    expect(tela()).not.toContain('sck_abcd');
    await clicar(chave());
    await naJanela('Desligar');
    expect(chamadas[0].corpo).toEqual({ action: 'coach-desligar' });
  });

  it('erro: mostra o aviso e o tentar de novo', async () => {
    fs.tenant = { integrations: { coach: { keyHash: 'h', estado: 'erro', revokedAt: new Date() } } };
    await abrir();
    expect(tela()).toContain('não confirmou a ligação');
    expect(botao('Tentar de novo')).toBeTruthy();
  });

  it('a recusa do servidor vira aviso com a mensagem dele', async () => {
    resposta = () => ({ ok: false, status: 503, json: async () => ({ error: 'ponte_desligada', message: 'A ponte não está configurada.' }) });
    await abrir();
    await clicar(chave());
    await naJanela('Ligar');
    expect(toast.error).toHaveBeenCalledWith('A ponte não está configurada.');
  });

  it('leitura que falha não oferece ligar nem desligar', async () => {
    fs.falha = true;
    await abrir();
    expect(tela()).toContain('Não deu para ler');
    expect(chave()).toBe(null);
  });

  it('com a tela em pausa, nada é assinado', async () => {
    await montar(CoachPagina, { appUser, ativa: false });
    expect(fs.assinaturas).toBe(0);
  });
});

describe('STRONIX TV', () => {
  const KEY = `tvk_${'a'.repeat(48)}`;

  it('mostra o endereço do produto e o identificador da academia', async () => {
    await montar(TvPagina, { appUser });
    expect(tela()).toContain('https://gestaostronix.com.br/api/zap');
    expect(tela()).toContain('acad');
  });

  it('gerar mostra a chave uma vez só', async () => {
    comChave(KEY);
    await montar(TvPagina, { appUser });
    await clicar(botao('Gerar chave'));
    expect(chamadas[0].corpo).toEqual({ action: 'tv-generate' });
    expect(tela()).toContain(KEY);
    await clicar(botao('Já copiei'));
    expect(tela()).not.toContain(KEY);
  });

  it('com chave: gerar outra e revogar perguntam antes', async () => {
    fs.tenant = { integrations: { tv: { keyHash: 'h', keyPrefix: 'tvk_aaaaaaaa', lastSeenAt: new Date('2026-12-03T15:00:00Z') } } };
    await montar(TvPagina, { appUser });
    expect(tela()).toContain('tvk_aaaaaaaa');
    expect(tela()).not.toContain('Nenhum ainda');
    await clicar(botao('Gerar outra'));
    expect(janela().textContent).toContain('para de funcionar na hora');
    await naJanela('Voltar');
    expect(chamadas).toEqual([]);
    await clicar(botao('Revogar'));
    await naJanela('Revogar');
    expect(chamadas.at(-1).corpo).toEqual({ action: 'tv-revoke' });
  });

  it('leitura que falha não oferece gerar por cima da chave em uso', async () => {
    fs.falha = true;
    await montar(TvPagina, { appUser });
    expect(botao('Gerar chave')).toBe(undefined);
  });
});

describe('Stronizap', () => {
  it('sem chave: mostra o endereço e o identificador, e gera', async () => {
    comChave('szk_nova');
    await montar(StronizapPagina, { appUser });
    expect(tela()).toContain('https://gestaostronix.com.br');
    expect(rotulado('Copiar identificador da academia')).toBeTruthy();
    await clicar(botao('Gerar chave'));
    expect(chamadas[0].corpo).toEqual({ action: 'generate' });
    expect(tela()).toContain('szk_nova');
  });

  it('conectado: revogar pergunta antes', async () => {
    fs.tenant = { integrations: { zap: { keyHash: 'h', keyPrefix: 'szk_ab12' } } };
    await montar(StronizapPagina, { appUser });
    await clicar(botao('Revogar'));
    await naJanela('Revogar');
    expect(chamadas[0].corpo).toEqual({ action: 'revoke' });
  });
});

describe('STRONIX Pay', () => {
  const situacao = (s) => { resposta = () => ({ ok: true, status: 200, json: async () => s }); };

  it('sem a chave da Stripe não liga, e diz onde pôr', async () => {
    situacao({ ligado: false, chave: false, ambiente: null, aviso: false });
    await montar(PayPagina);
    expect(rotulado('STRONIX Pay').disabled).toBe(true);
    expect(tela()).toContain('PAY_STRIPE_SECRET_KEY');
  });

  it('desligar confirma antes', async () => {
    situacao({ ligado: true, chave: true, ambiente: 'producao', aviso: true });
    await montar(PayPagina);
    await clicar(rotulado('STRONIX Pay'));
    expect(chamadas.map((c) => c.corpo.action)).toEqual(['pay-situacao']);
    await naJanela('Desligar');
    expect(chamadas.map((c) => c.corpo.action)).toEqual(['pay-situacao', 'pay-desligar', 'pay-situacao']);
  });

  it('com a chave de teste, avisa que nenhum pagamento é de verdade', async () => {
    situacao({ ligado: true, chave: true, ambiente: 'teste', aviso: true });
    await montar(PayPagina);
    expect(tela()).toContain('Nenhum pagamento é de verdade.');
  });
});
