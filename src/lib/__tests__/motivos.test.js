import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  MOMENTOS, MOTIVOS, faltaFrase, motivoComFrase, motivoDe, motivoServe, motivoTexto, nomeDoMotivoDe, opcoesDe,
} from '../motivos.js';
import { CONTRACT_CANCEL_REASONS } from '../contracts.js';
import { lossesOf } from '../crm/cohort.js';
import { cancellationsByReason } from '../operacional/base.js';
import { reasonColor } from '../operacional/view.js';
import { buildSetupState } from '../settingsSetup.js';

describe('a lista única de motivos', () => {
  it('é pura: a api também lê', () => {
    expect(readFileSync(new URL('../motivos.js', import.meta.url), 'utf8')).not.toMatch(/^import /m);
  });

  it('toda pergunta usa só motivos da lista, sem repetir', () => {
    for (const [momento, { pergunta, ids }] of Object.entries(MOMENTOS)) {
      expect(pergunta).toMatch(/\?$/);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.every((id) => MOTIVOS[id])).toBe(true);
      expect(opcoesDe(momento).map((o) => o.label)).toEqual(ids.map((id) => MOTIVOS[id]));
      expect(ids.slice(-2)).toEqual(['nao_disse', 'outro']);
    }
  });

  it('acha o motivo de hoje pelo id ou pelo nome, novo ou antigo', () => {
    for (const [id, nome] of Object.entries(MOTIVOS)) {
      expect(motivoDe(id)).toBe(id);
      expect(motivoDe(nome)).toBe(id);
    }
    expect(CONTRACT_CANCEL_REASONS.map(motivoDe)).not.toContain(null);
    expect(motivoTexto('Financeiro')).toBe('Preço');
    expect(motivoTexto(' foi para outra ACADEMIA ')).toBe('Outra academia');
    expect(motivoTexto('insatisfacao')).toBe('Não gostou da academia');
  });

  it('o motivo que a academia criou fica como está, e o vazio fica vazio', () => {
    expect(motivoDe('Só queria conhecer')).toBeNull();
    expect(motivoTexto(' Só queria conhecer ')).toBe('Só queria conhecer');
    expect(motivoTexto(null)).toBe('');
    expect(motivoDe('constructor')).toBeNull();
  });

  it('Outro pede uma frase, e os demais não', () => {
    expect(faltaFrase('Outro', '  ')).toBe(true);
    expect(faltaFrase('outro', 'Mudou o turno')).toBe(false);
    expect(faltaFrase('preco', '')).toBe(false);
    expect(motivoComFrase('outro', 'Mudou o turno.')).toBe('Outro. Mudou o turno');
    expect(motivoServe('falta', 'outra')).toBe(false);
    expect(motivoServe('renovar', 'Foi para outra academia')).toBe(true);
  });
});

describe('os relatórios com a lista única', () => {
  const dia = new Date('2026-12-10T12:00:00Z');
  const janela = { start: new Date('2026-12-01T00:00:00Z'), end: new Date('2027-01-01T00:00:00Z') };
  const saidas = ['Financeiro', 'Preço', 'Mudou de cidade'].map((cancelReason, i) => ({ id: `c${i}`, leadId: `l${i}`, cancelReason, cancelledAt: dia, status: 'cancelado' }));

  it('na Gestão, o motivo antigo soma com o de hoje; no Stronilead nada muda', () => {
    const nomes = (gestao) => cancellationsByReason(saidas, { ...janela, nomeDoMotivo: nomeDoMotivoDe(gestao) });
    expect(JSON.stringify(nomes(true))).toContain('Ficou longe');
    expect(JSON.stringify(nomes(true))).not.toContain('Financeiro');
    expect(JSON.stringify(nomes(false))).toContain('Financeiro');
  });

  it('a perda sem motivo continua "Sem motivo"', () => {
    const leads = [{ id: 'a', status: 'Perda', lostAt: dia, lossReason: '' }];
    expect(JSON.stringify(lossesOf(leads, { ...janela, inScope: () => true, nomeDoMotivo: motivoTexto }))).toContain('Sem motivo');
  });

  it('o nome antigo e o de hoje têm a mesma cor na rosca', () => {
    expect(reasonColor('Financeiro')).toBe(reasonColor('Preço'));
    expect(reasonColor('Mudou de cidade')).toBe(reasonColor('Ficou longe'));
    expect(reasonColor('Preço')).not.toBe(reasonColor('Falta de tempo'));
  });

  it('Configurações não cobra cadastrar motivo quando a lista é fixa', () => {
    const passo = (motivosFixos) => buildSetupState({ lossReasons: [], motivosFixos }).steps.find((s) => s.id === 'loss').done;
    expect(passo(true)).toBe(true);
    expect(passo(false)).toBe(false);
  });
});
