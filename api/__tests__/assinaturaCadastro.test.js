// O que a venda digita no passo "Contrato para assinar" vai para o cadastro do
// lead pelo servidor (patchDoCadastro), com os derivados que a busca (cpfDigits)
// e os avisos de aniversário (birthMonthDay) leem. A data é meia-noite de
// Brasília, como a do Cadastro da ficha.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../_firebaseAdmin.js', () => ({ admin: {}, adminDb: {}, adminAuth: {}, verifyRequest: async () => null }));
vi.mock('../_sentry.js', () => ({ withSentry: (h) => h, captureError: async () => {} }));

const { patchDoCadastro } = await import('../_assinatura.js');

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
