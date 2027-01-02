// O que a venda digita no passo "Contrato para assinar" vai para o cadastro do
// lead pelo servidor (patchDoCadastro), com os derivados que a busca (cpfDigits)
// e os avisos de aniversário (birthMonthDay) leem. A data é meia-noite de
// Brasília, como a do Cadastro da ficha.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../_firebaseAdmin.js', () => ({ admin: {}, adminDb: {}, adminAuth: {}, verifyRequest: async () => null }));
vi.mock('../_sentry.js', () => ({ withSentry: (h) => h, captureError: async () => {} }));

const { mandarZap, origemDoLink, patchDoCadastro, prazoDaTravaEm, travaDoEnvio } = await import('../_assinatura.js');

describe('patchDoCadastro', () => {
  it('formata o CPF, guarda os números e a data em Brasília', () => {
    const p = patchDoCadastro({ 'aluno.cpf': '52998224725', 'aluno.nascimento': '1990-06-13', 'aluno.email': 'bia@x.com', 'aluno.rg': '123' });
    expect(p).toMatchObject({ cpf: '529.982.247-25', cpfDigits: '52998224725', email: 'bia@x.com', rg: '123', birthMonthDay: '06-13' });
    expect(p.birthDate.toISOString()).toBe('1990-06-13T03:00:00.000Z');
  });
  it('o CPF do responsável vai para guardianCpf; o que não veio não entra', () => {
    expect(patchDoCadastro({ 'responsavel.cpf': '11144477735' })).toEqual({ guardianCpf: '111.444.777-35' });
    expect(patchDoCadastro({})).toEqual({});
  });
});

// Revisão de 14/12/2026: o reenvio com a versão nova para quem já assinou
// travava a catraca e punha o aluno em Clientes bloqueados, mas a versão
// assinada vale até ele assinar a nova.
describe('travaDoEnvio', () => {
  it('trava quando o plano pede e ninguém assinou', () => {
    expect(travaDoEnvio({ bloquear: true }, {})).toBe(true);
    expect(travaDoEnvio({ bloquear: true }, { ultimoId: 'a', ultimoStatus: 'enviado' })).toBe(true);
  });
  it('não trava o reenvio para quem já assinou uma versão', () => {
    expect(travaDoEnvio({ bloquear: true }, { assinadoId: 'v2', assinadaVersao: 2 })).toBe(false);
  });
  it('não trava quando o plano não pede', () => {
    expect(travaDoEnvio({ bloquear: false }, {})).toBe(false);
    expect(travaDoEnvio(null, null)).toBe(false);
  });
});

// Code review de 15/12/2026: o endereço do link vinha do cabeçalho Origin do
// pedido. Quem chamasse a api com outra origem mandava ao aluno, pelo e-mail e
// pelo WhatsApp da academia, um link para outro site pedindo CPF e nascimento.
describe('origemDoLink', () => {
  const gestao = { modules: ['faltosos'] };
  it('em produção sai sempre do endereço do produto, nunca do Origin', () => {
    expect(origemDoLink(gestao, 'https://golpe.example', 'production')).toBe('https://gestaostronix.com.br');
    expect(origemDoLink(gestao, '', 'production')).toBe('https://gestaostronix.com.br');
  });
  it('fora de produção (preview, local) segue a origem aberta, como antes', () => {
    expect(origemDoLink(gestao, 'https://crm-stronix-git-x.vercel.app', 'preview')).toBe('https://crm-stronix-git-x.vercel.app');
  });

  // Bug de 24/12/2026: o aviso da cobrança recusada, mandado sozinho no preview,
  // levava o link da produção, sem a página do cartão, e caía no login do app.
  it('sem origem, o aviso do preview aponta para o próprio preview', () => {
    expect(origemDoLink(gestao, undefined, 'preview', 'crm-stronix-git-x.vercel.app')).toBe('https://crm-stronix-git-x.vercel.app');
    expect(origemDoLink(gestao, undefined, 'production', 'crm-stronix-git-x.vercel.app')).toBe('https://gestaostronix.com.br');
  });
});

// Code review de 24/12/2026: cada reenvio recomeçava o prazo, e o aluno que
// nunca assina nunca era bloqueado.
describe('prazoDaTravaEm', () => {
  const DIA = 86400000;
  const agora = new Date('2026-12-24T12:00:00Z');
  const regra = { bloquear: true, prazoDias: 7 };
  const em = (ms) => ({ toMillis: () => ms });
  const esperando = (extra) => ({ ultimoStatus: 'enviado', bloquear: true, ultimosTermos: 'A', bloqueiaEm: em(agora.getTime() + 2 * DIA), ...extra });

  it('o primeiro envio conta do envio', () => {
    expect(prazoDaTravaEm({}, { regra, termos: 'A', agora })).toBe(agora.getTime() + 7 * DIA);
  });
  it('o reenvio do mesmo contrato mantém o prazo, também o que já passou', () => {
    expect(prazoDaTravaEm(esperando(), { regra, termos: 'A', agora })).toBe(agora.getTime() + 2 * DIA);
    expect(prazoDaTravaEm(esperando({ bloqueiaEm: em(agora.getTime() - DIA) }), { regra, termos: 'A', agora })).toBe(agora.getTime() - DIA);
  });
  it('o contrato corrigido tem prazo novo', () => {
    expect(prazoDaTravaEm(esperando(), { regra, termos: 'B', agora })).toBe(agora.getTime() + 7 * DIA);
  });
  it('o envio de antes sem trava não conta', () => {
    expect(prazoDaTravaEm(esperando({ bloquear: false, bloqueiaEm: null }), { regra, termos: 'A', agora })).toBe(agora.getTime() + 7 * DIA);
  });
});

// O contrato ia pelo WhatsApp conectado mais antigo, sem olhar o escolhido em
// Mensagens → Ajustes.
describe('mandarZap', () => {
  const pedido = { tenantId: 'a', telefone: '51999990000', texto: 'oi' };
  const canalId = 'c-pos-vendas';
  const caiu = (code) => ({ ok: false, status: 409, dados: { code, error: 'x' } });

  it('sai pelo WhatsApp escolhido para os alunos', async () => {
    const ponte = vi.fn(async () => ({ ok: true, dados: {} }));
    expect(await mandarZap({ ...pedido, canalId }, ponte)).toEqual({ situacao: 'mandado' });
    expect(ponte.mock.calls).toEqual([['enviar-texto', { ...pedido, canalId }]]);
  });
  it('sem escolha, vai como antes', async () => {
    const ponte = vi.fn(async () => ({ ok: true, dados: {} }));
    await mandarZap(pedido, ponte);
    expect(ponte.mock.calls).toEqual([['enviar-texto', pedido]]);
  });
  it.each(['sem_canal', 'canal_sumiu'])('escolhido fora (%s): vai pelo número da conversa', async (code) => {
    const ponte = vi.fn().mockResolvedValueOnce(caiu(code)).mockResolvedValueOnce({ ok: true, dados: {} });
    expect(await mandarZap({ ...pedido, canalId }, ponte)).toEqual({ situacao: 'mandado' });
    expect(ponte.mock.calls[1]).toEqual(['enviar-texto', pedido]);
  });
  it('sem resposta não tenta de novo, para não mandar duas vezes', async () => {
    const ponte = vi.fn(async () => ({ ok: false, status: 0, dados: {} }));
    expect((await mandarZap({ ...pedido, canalId }, ponte)).situacao).toBe('manual');
    expect(ponte).toHaveBeenCalledTimes(1);
  });
});
