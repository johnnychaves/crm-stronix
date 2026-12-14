import { describe, expect, it } from 'vitest';
import { ENDERECO_PADRAO, configParaGravar, ipDoLeitorValido, lerConfigDoApp } from '../main/config.js';

describe('config do app', () => {
  it('sem ligação, abre a primeira configuração', () => {
    const c = lerConfigDoApp(null);
    expect(c.ligado).toBe(false);
    expect(c.endereco).toBe(ENDERECO_PADRAO);
    expect(c.impressora.formato).toBe('cupom');
  });

  it('lê a ligação e descarta o que não confere', () => {
    const c = lerConfigDoApp({
      endereco: 'https://gestaostronix.com.br', tenant: 'stronix-crm-app', aparelhoId: '0123456789abcdef', modo: 'recepcao', nome: ' Recepção ',
      leitor: { ip: '8.8.8.8', usuario: 'admin' }, impressora: { nome: 'EPSON TM-T20', formato: 'xx' }, extra: 1,
    });
    expect(c.ligado).toBe(true);
    expect(c.nome).toBe('Recepção');
    expect(c.leitor.ip).toBeNull();
    expect(c.impressora).toEqual({ nome: 'EPSON TM-T20', formato: 'cupom' });
    expect(Object.keys(configParaGravar(c))).not.toContain('extra');
  });

  it('o leitor só fica na rede local', () => {
    expect(ipDoLeitorValido('192.168.0.40')).toBe(true);
    expect(ipDoLeitorValido('10.1.2.3')).toBe(true);
    expect(ipDoLeitorValido('172.20.0.1')).toBe(true);
    expect(ipDoLeitorValido('172.32.0.1')).toBe(false);
    expect(ipDoLeitorValido('192.168.0.256')).toBe(false);
    expect(ipDoLeitorValido('leitor.local')).toBe(false);
  });
});
