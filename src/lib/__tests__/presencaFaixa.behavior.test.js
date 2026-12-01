// @vitest-environment jsdom
// A faixa da última presença no bloco Agora e o selo da fila "Depois"
// (spec 2026-12-01-meta-ultima-presenca).
import { describe, it, expect, afterEach } from 'vitest';
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { PresencaFaixa, PresencaSelo } from '../../components/dailygoal/PresencaFaixa.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz, alvo;
const montar = (el) => {
  alvo = document.createElement('div');
  document.body.append(alvo);
  raiz = createRoot(alvo);
  act(() => raiz.render(el));
  return alvo;
};
afterEach(() => { act(() => raiz?.unmount()); alvo?.remove(); });

const HOJE = '2026-11-27';
const lead = { presenca: { ultimoDia: '2026-11-26', ultimaHora: '18:40', dias: ['2026-11-20', '2026-11-26'] } };

describe('PresencaFaixa', () => {
  it('mostra a última presença e as vezes nos 30 dias, com os tracinhos escondidos do leitor', () => {
    const el = montar(createElement(PresencaFaixa, { lead, hojeDia: HOJE }));
    expect(el.textContent).toContain('Última presença Ontem às 18:40');
    expect(el.textContent).toContain('2 vezes nos últimos 30 dias');
    const tracos = el.querySelector('[data-slot="presenca-tracos"]');
    expect(tracos.getAttribute('aria-hidden')).toBe('true');
    expect(tracos.children).toHaveLength(30);
  });

  it('diz "no freepass" quando pedido', () => {
    const el = montar(createElement(PresencaFaixa, { lead, hojeDia: HOJE, freepass: true }));
    expect(el.textContent).toContain('nos últimos 30 dias, no freepass');
  });

  it('sem presença, não desenha nada', () => {
    expect(montar(createElement(PresencaFaixa, { lead: {}, hojeDia: HOJE })).innerHTML).toBe('');
  });
});

describe('PresencaSelo', () => {
  it('mostra o texto curto, nunca só a cor', () => {
    expect(montar(createElement(PresencaSelo, { lead, hojeDia: HOJE })).textContent).toContain('veio ontem');
  });

  it('sem presença, não desenha nada', () => {
    expect(montar(createElement(PresencaSelo, { lead: {}, hojeDia: HOJE })).innerHTML).toBe('');
  });
});

describe('ligação', () => {
  it('o AgoraCard e o AgoraFalta mostram a faixa', () => {
    for (const f of ['src/components/dailygoal/foco/AgoraCard.jsx', 'src/components/dailygoal/professor/AgoraFalta.jsx']) {
      expect(readFileSync(f, 'utf8')).toMatch(/<PresencaFaixa /);
    }
  });

  it('a linha da fila tem o selo e a MetaFocoScreen passa o dia', () => {
    expect(readFileSync('src/components/dailygoal/foco/FocoParts.jsx', 'utf8')).toMatch(/<PresencaSelo lead=\{e\.lead\} hojeDia=\{hojeDia\} \/>/);
    expect(readFileSync('src/components/dailygoal/foco/MetaFocoScreen.jsx', 'utf8')).toMatch(/<FilaDepois [^>]*hojeDia=/);
  });
});
