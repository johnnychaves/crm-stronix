// O que a venda digita no passo "Contrato para assinar" vai para o cadastro do
// lead pelo servidor (patchDoCadastro), com os derivados que a busca (cpfDigits)
// e os avisos de aniversário (birthMonthDay) leem. A data é meia-noite de
// Brasília, como a do Cadastro da ficha.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../_firebaseAdmin.js', () => ({ admin: {}, adminDb: {}, adminAuth: {}, verifyRequest: async () => null }));
vi.mock('../_sentry.js', () => ({ withSentry: (h) => h, captureError: async () => {} }));

const { origemDoLink, patchDoCadastro, travaDoEnvio } = await import('../_assinatura.js');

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
});
