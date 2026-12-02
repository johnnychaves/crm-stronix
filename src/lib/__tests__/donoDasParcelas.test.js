// O dono das parcelas (perfis de acesso, PR 5).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { atualizacoesDeDono, donoDaParcela } from '../financeiro/donoDasParcelas.js';

describe('atualizacoesDeDono', () => {
  it('só as parcelas com dono diferente, pagas e canceladas inclusive', () => {
    const t = [
      { id: 'a', donoAuthUid: 'u1', status: 'aberto' },
      { id: 'b', donoAuthUid: 'u2', status: 'pago' },
      { id: 'c', status: 'cancelado' },
      { id: 'd', donoAuthUid: null },
    ];
    expect(atualizacoesDeDono(t, 'u2')).toEqual(['a', 'c', 'd']);
    expect(atualizacoesDeDono(t, null)).toEqual(['a', 'b']);
    expect(atualizacoesDeDono([], 'u1')).toEqual([]);
  });
});

describe('donoDaParcela', () => {
  const leads = new Map([['l1', { consultantAuthUid: 'u1' }], ['l2', {}]]);
  it('o dono do lead, null sem dono ou sem lead, e não mexe em quem já tem o campo', () => {
    expect(donoDaParcela({ leadId: 'l1' }, leads)).toBe('u1');
    expect(donoDaParcela({ leadId: 'l2' }, leads)).toBeNull();
    expect(donoDaParcela({ leadId: 'sumiu' }, leads)).toBeNull();
    expect(donoDaParcela({ leadId: 'l1', donoAuthUid: null }, leads)).toBeUndefined();
  });
});

describe('a regra aceita a troca de dono das parcelas', () => {
  it('muda só o donoAuthUid, para o dono do lead, por quem troca o responsável', () => {
    const regra = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
    expect(regra).toContain(".affectedKeys().hasOnly(['donoAuthUid'])");
    expect(regra).toContain("podePadrao(appId, ['lead.responsavel', 'cfg.manutencao'])));");
  });
});

describe('donoFiltro', async () => {
  const { donoFiltro } = await import('../acesso.js');
  it('o uid só quando a área está em "Só os dele"', () => {
    const meu = { role: 'consultant', authUid: 'u1', acesso: { perfilId: 'x', permissoes: [], alcance: { financeiro: 'meu' }, versao: 1 } };
    expect(donoFiltro(meu, 'financeiro')).toBe('u1');
    expect(donoFiltro(meu, 'leads')).toBeNull();
    expect(donoFiltro({ role: 'admin', authUid: 'g1' }, 'financeiro')).toBeNull();
    expect(donoFiltro({ role: 'consultant', authUid: 'c1' }, 'financeiro')).toBeNull();
  });
});

describe('a regra de leitura das parcelas', () => {
  it('lê toda a academia ou só as parcelas da pessoa', () => {
    const regra = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
    expect(regra).toContain('function alcanceTudo(appId, area)');
    expect(regra).toContain("(alcanceTudo(appId, 'financeiro') || resource.data.get('donoAuthUid', null) == request.auth.uid)");
  });
});
