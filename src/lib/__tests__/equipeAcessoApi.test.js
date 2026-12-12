import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../firebase.js', () => ({ auth: { currentUser: { getIdToken: async () => 'tok' } } }));
vi.mock('../passwordPolicy.js', () => ({ generateTemporaryPassword: () => 'Senha@2026x' }));
const pedidos = [];
let respostas = [];
beforeEach(() => {
  pedidos.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    pedidos.push([url, JSON.parse(init.body), init.headers.Authorization]);
    const r = respostas.shift();
    if (r === 'rede') throw new TypeError('Failed to fetch');
    return { ok: r.status < 400, status: r.status, json: async () => r.body };
  }));
  vi.stubGlobal('window', { location: { origin: 'https://app' } });
});
const { darAcesso, desligarPessoa } = await import('../equipe/acessoApi.js');

describe('darAcesso', () => {
  it('senha temporária: cria pelo admin-users com a ficha, e o papel só para professor', async () => {
    respostas = [{ status: 200, body: { ok: true, authUid: 'uid-1', isExtra: false, fichaLigada: true } }];
    const r = await darAcesso({ fichaId: 'f1', nome: 'Paula', email: 'p@x.com', funcao: 'professor', professorId: 'p1', modo: 'senha' });
    expect(r).toEqual({ ok: true, authUid: 'uid-1', senha: 'Senha@2026x', isExtra: false, fichaLigada: true });
    expect(pedidos[0]).toEqual(['/api/admin-users', { action: 'create', name: 'Paula', email: 'p@x.com', password: 'Senha@2026x', allowExtra: false, fichaId: 'f1', role: 'professor', professorId: 'p1' }, 'Bearer tok']);
    // Só um pedido: o servidor liga o login à ficha, e o app não grava nada.
    expect(pedidos).toHaveLength(1);
  });
  it('senha temporária de consultor: sem papel, e o extra aceito vai junto', async () => {
    respostas = [{ status: 200, body: { ok: true, authUid: 'uid-2', isExtra: true, fichaLigada: false } }];
    const r = await darAcesso({ fichaId: 'f1', nome: 'Bruna', email: 'b@x.com', funcao: 'consultor', modo: 'senha', allowExtra: true });
    expect(r).toEqual({ ok: true, authUid: 'uid-2', senha: 'Senha@2026x', isExtra: true, fichaLigada: false });
    expect(pedidos[0][1]).toEqual({ action: 'create', name: 'Bruna', email: 'b@x.com', password: 'Senha@2026x', allowExtra: true, fichaId: 'f1' });
  });
  it('convite: manda a ficha e devolve o link', async () => {
    respostas = [{ status: 200, body: { token: 't0', tenantId: 'acad' } }];
    const r = await darAcesso({ fichaId: 'f1', nome: 'Bruna', email: 'b@x.com', funcao: 'consultor', modo: 'convite' });
    expect(r).toEqual({ ok: true, link: 'https://app/?invite=t0&t=acad' });
    expect(pedidos[0].slice(0, 2)).toEqual(['/api/invite-create', { email: 'b@x.com', role: 'consultant', allowExtra: false, fichaId: 'f1' }]);
  });
  it('convite da STRONIX Gestão aberto no stronilead.com.br: o link sai do gestaostronix.com.br', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://stronilead.com.br' } });
    respostas = [{ status: 200, body: { token: 't0', tenantId: 'acad' } }];
    const r = await darAcesso({ fichaId: 'f1', nome: 'Bruna', email: 'b@x.com', funcao: 'consultor', modo: 'convite', tenantModules: ['faltosos'] });
    expect(r.link).toBe('https://gestaostronix.com.br/?invite=t0&t=acad');
    // O tenantModules não vai ao servidor.
    expect(pedidos[0][1]).toEqual({ email: 'b@x.com', role: 'consultant', allowExtra: false, fichaId: 'f1' });
  });
  it('convite de gestor e de professor', async () => {
    respostas = [{ status: 200, body: { token: 't1', tenantId: 'acad' } }, { status: 200, body: { token: 't2', tenantId: 'acad' } }];
    await darAcesso({ fichaId: 'f1', nome: 'G', email: 'g@x.com', funcao: 'gestor', modo: 'convite' });
    await darAcesso({ fichaId: 'f2', nome: 'P', email: 'p@x.com', funcao: 'professor', professorId: 'p1', modo: 'convite' });
    expect(pedidos.map((p) => p[1])).toEqual([
      { email: 'g@x.com', role: 'admin', allowExtra: false, fichaId: 'f1' },
      { email: 'p@x.com', role: 'professor', allowExtra: false, fichaId: 'f2', professorId: 'p1' },
    ]);
  });
  it('vaga extra e erro do servidor', async () => {
    respostas = [
      { status: 409, body: { requiresExtraConfirmation: true, extraUserPrice: 49 } },
      { status: 409, body: { requiresExtraConfirmation: true, extraUserPrice: 49 } },
      { status: 422, body: { error: 'Essa pessoa não está mais na equipe. Atualize a tela.' } },
      { status: 409, body: { error: 'Esse e-mail já é login de outra conta.' } },
    ];
    expect(await darAcesso({ fichaId: 'f1', nome: 'B', email: 'b@x.com', funcao: 'consultor', modo: 'senha' })).toEqual({ extra: 49 });
    expect(await darAcesso({ fichaId: 'f1', nome: 'B', email: 'b@x.com', funcao: 'consultor', modo: 'convite' })).toEqual({ extra: 49 });
    expect(await darAcesso({ fichaId: 'f1', nome: 'B', email: 'b@x.com', funcao: 'consultor', modo: 'convite' })).toEqual({ erro: 'Essa pessoa não está mais na equipe. Atualize a tela.' });
    expect(await darAcesso({ fichaId: 'f1', nome: 'B', email: 'b@x.com', funcao: 'consultor', modo: 'senha' })).toEqual({ erro: 'Esse e-mail já é login de outra conta.' });
  });
  it('rede caída vira erro, sem lançar', async () => {
    respostas = ['rede'];
    const r = await darAcesso({ fichaId: 'f1', nome: 'B', email: 'b@x.com', funcao: 'consultor', modo: 'convite' });
    expect(r.erro).toMatch(/servidor/);
  });
  it('gestor com senha, função ou modo desconhecidos: recusa sem chamar o servidor', async () => {
    expect((await darAcesso({ fichaId: 'f1', nome: 'G', email: 'g@x.com', funcao: 'gestor', modo: 'senha' })).erro).toBeTruthy();
    expect((await darAcesso({ fichaId: 'f1', nome: 'X', email: 'x@x.com', funcao: 'outro', modo: 'convite' })).erro).toBeTruthy();
    expect((await darAcesso({ fichaId: 'f1', nome: 'X', email: 'x@x.com', funcao: 'professor', professorId: 'p1', modo: 'sem' })).erro).toBeTruthy();
    expect(pedidos).toEqual([]);
  });
});

describe('desligarPessoa', () => {
  const pedido = { fichaId: 'f1', data: '2026-11-26', tipoDesligamento: 'acordo', motivo: 'mudou', substitutos: { m1: 'p2' } };
  it('manda a ação desligar e devolve os alunos passados', async () => {
    respostas = [{ status: 200, body: { ok: true, alunosPassados: 3 } }];
    expect(await desligarPessoa(pedido)).toEqual({ ok: true, alunosPassados: 3 });
    expect(pedidos[0].slice(0, 2)).toEqual(['/api/admin-users', { action: 'desligar', ...pedido }]);
  });
  it('a recusa volta com o texto do servidor, e a falha no meio com o que já foi feito', async () => {
    respostas = [
      { status: 409, body: { error: 'Essa pessoa já está desligada.' } },
      { status: 500, body: { error: 'Erro interno ao desligar. Desligue de novo para terminar.', feito: { alunosPassados: 2, professorInativo: false, acessoExcluido: false } } },
    ];
    expect(await desligarPessoa(pedido)).toEqual({ erro: 'Essa pessoa já está desligada.', feito: null });
    expect(await desligarPessoa(pedido)).toEqual({ erro: 'Erro interno ao desligar. Desligue de novo para terminar.', feito: { alunosPassados: 2, professorInativo: false, acessoExcluido: false } });
  });
  it('sem rede, não lança', async () => {
    respostas = ['rede'];
    expect((await desligarPessoa(pedido)).erro).toMatch(/servidor/);
  });
});
