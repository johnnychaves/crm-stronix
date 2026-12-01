import process from 'node:process';
import { describe, it, expect, beforeAll } from 'vitest';

let resumoDaPresenca;
beforeAll(async () => {
  process.env.TZ = 'UTC';
  ({ resumoDaPresenca } = await import('../presencaResumo.js'));
});

const lead = (ultimoDia, ultimaHora, dias) => ({ presenca: { ultimoDia, ultimaHora, dias } });
const HOJE = '2026-11-27';

describe('resumoDaPresenca', () => {
  it('sem presença, devolve null', () => {
    expect(resumoDaPresenca({}, HOJE)).toBeNull();
    expect(resumoDaPresenca({ presenca: { ultimoDia: 'x' } }, HOJE)).toBeNull();
  });

  it('veio hoje', () => {
    const r = resumoDaPresenca(lead('2026-11-27', '09:58', ['2026-11-27']), HOJE);
    expect(r).toMatchObject({ diasSemVir: 0, longo: 'Hoje às 09:58', curto: 'veio hoje', vezes30: 1, vezesTexto: '1 vez', tom: 'ok' });
    expect(r.marcas).toHaveLength(30);
    expect(r.marcas[29]).toBe(true);
  });

  it('ontem, há poucos dias e há muitos dias', () => {
    expect(resumoDaPresenca(lead('2026-11-26', '18:40', ['2026-11-26']), HOJE)).toMatchObject({ longo: 'Ontem às 18:40', curto: 'veio ontem', tom: 'ok' });
    expect(resumoDaPresenca(lead('2026-11-20', '07:00', ['2026-11-20']), HOJE)).toMatchObject({ curto: 'veio há 7 dias', tom: 'ok' });
    expect(resumoDaPresenca(lead('2026-11-15', '07:10', ['2026-11-15']), HOJE)).toMatchObject({ longo: 'Há 12 dias, em 15/11 às 07:10', curto: 'não vem há 12 dias', tom: 'warn' });
    expect(resumoDaPresenca(lead('2026-11-01', '19:05', ['2026-11-01']), HOJE)).toMatchObject({ curto: 'não vem há 26 dias', tom: 'late', vezes30: 1, vezesTexto: '1 vez' });
    // 30 dias antes de hoje já fica fora da janela (hoje e os 29 anteriores).
    expect(resumoDaPresenca(lead('2026-10-28', '19:05', ['2026-10-28']), HOJE)).toMatchObject({ curto: 'não vem há 30 dias', vezes30: 0, vezesTexto: '0 vezes' });
  });

  it('põe o ano quando é outro e conta os 30 dias na virada do ano', () => {
    const r = resumoDaPresenca(lead('2026-12-20', '07:00', ['2026-12-20', '2026-12-30']), '2027-01-05');
    expect(r.longo).toBe('Há 16 dias, em 20/12/2026 às 07:00');
    expect(r.vezes30).toBe(2);
  });

  it('sem hora, não escreve "às"', () => {
    expect(resumoDaPresenca(lead('2026-11-26', null, ['2026-11-26']), HOJE).longo).toBe('Ontem');
  });

  it('dia no futuro conta como hoje', () => {
    expect(resumoDaPresenca(lead('2026-11-28', '07:00', ['2026-11-28']), HOJE)).toMatchObject({ diasSemVir: 0, curto: 'veio hoje' });
  });
});
