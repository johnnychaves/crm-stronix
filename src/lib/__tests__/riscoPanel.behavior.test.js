// @vitest-environment jsdom
// O bloco "Risco de abandono" de Configurações → Metas & ritmo (spec
// 2026-12-01-risco-de-abandono, seções 1 e 4): só para o gestor, com o módulo,
// a configuração lida e o modo catraca. Grava stronix_config/faltosos.risco
// com merge, um campo por vez, e recusa o valor que o normalizarRisco não
// aceitaria, dizendo o que falta.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { setDoc } from 'firebase/firestore';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { validarCampoDoRisco } from '../faltosos/configuracoes.js';
import { RISCO_PADRAO } from '../faltosos/risco.js';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('../firebase.js', () => ({ appId: 'academia-teste', CONFIG_PATH: 'stronix_config', CONFIG_FALTOSOS_ID: 'faltosos' }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...caminho) => ({ caminho: caminho.join('/') }),
  setDoc: vi.fn(async () => {}),
  serverTimestamp: () => 'agora',
}));
vi.mock('../../contexts/ToastContext.jsx', () => ({ useToast: () => toast }));

const { RiscoPanel } = await import('../../views/settings/RiscoPanel.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const GESTOR = { id: 'g1', name: 'Bruno', role: 'admin', tenantId: 'academia-teste', tenantModules: ['faltosos'] };
const CONFIG = { marcos: [7, 14], janelaUrgenteDias: 90, professorLinks: [], ultimaImportacao: null, ultimaContaCatraca: '2026-12-01', risco: RISCO_PADRAO, pronta: true };
const CAMINHO = 'artifacts/academia-teste/public/data/stronix_config/faltosos';

let root = null;
async function montar({ faltosos = CONFIG, appUser = GESTOR } = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(GeneralConfigContext.Provider, { value: { faltosos } }, h(RiscoPanel, { db: {}, appUser })));
  });
}
beforeEach(() => { setDoc.mockClear(); for (const fn of Object.values(toast)) fn.mockClear(); });
afterEach(async () => { await act(async () => { root?.unmount(); }); document.body.innerHTML = ''; root = null; });

// O campo pelo rótulo visível, dentro do grupo (fieldset) da legenda.
const campo = (rotulo, grupo = null) => {
  const raiz = grupo ? [...document.querySelectorAll('fieldset')].find((f) => f.querySelector('legend')?.textContent === grupo) : document;
  const label = [...raiz.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return label && document.getElementById(label.htmlFor);
};
const NOVO = 'Aluno novo sem ritmo';
const gravado = () => setDoc.mock.calls.map(([ref, dados, opcoes]) => [ref.caminho, dados, opcoes]);
async function digitarESair(el, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus(); el.blur();
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('validarCampoDoRisco', () => {
  it('aceita o valor no limite e na ordem', () => {
    expect(validarCampoDoRisco(RISCO_PADRAO, 'quedaAlto', '60')).toEqual({ valor: 60 });
    expect(validarCampoDoRisco(RISCO_PADRAO, 'novoMedio', 3)).toEqual({ valor: 3 });
  });
  it('diz o limite do campo', () => {
    expect(validarCampoDoRisco(RISCO_PADRAO, 'baseMinima', '0').erro).toBe('Use um número inteiro de 1 a 20.');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'diasNovo', '200').erro).toBe('Use um número inteiro de 14 a 180.');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'quedaAlto', '').erro).toBe('Use um número inteiro de 10 a 100.');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'novoAlto', '1,5').erro).toBe('Use um número inteiro de 0 a 10.');
  });
  it('diz a ordem que quebrou', () => {
    expect(validarCampoDoRisco(RISCO_PADRAO, 'quedaMedio', '50').erro).toBe('A queda do risco médio precisa ser menor que a do alto (50%).');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'quedaAlto', '30').erro).toBe('A queda do risco alto precisa ser maior que a do médio (30%).');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'novoAlto', '1').erro).toBe('O risco alto do aluno novo precisa ter menos vezes que o médio (1).');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'novoMedio', '0').erro).toBe('O risco médio do aluno novo precisa ter mais vezes que o alto (0).');
  });
});

describe('bloco Risco de abandono', () => {
  it('fora do modo catraca, sem o módulo, para quem não é gestor ou antes da leitura, não desenha nada', async () => {
    for (const p of [
      { faltosos: { ...CONFIG, ultimaContaCatraca: null } },
      { appUser: { ...GESTOR, tenantModules: [] } },
      { appUser: { ...GESTOR, role: 'consultant' } },
      { faltosos: { ...CONFIG, pronta: false } },
      { faltosos: { ...CONFIG, erro: true } },
    ]) {
      await montar(p);
      expect(document.body.textContent, JSON.stringify(p)).toBe('');
      await act(async () => { root.unmount(); });
      document.body.innerHTML = '';
    }
  });

  it('mostra os campos com o que vale hoje e o aviso da próxima conta', async () => {
    await montar({ faltosos: { ...CONFIG, risco: { ...RISCO_PADRAO, quedaAlto: 60 } } });
    expect(document.querySelector('h3').textContent).toBe('Risco de abandono');
    expect(document.body.textContent).toContain('Vale a partir da próxima conta.');
    expect(campo('Risco alto a partir de uma queda de').value).toBe('60');
    expect(campo('Risco médio a partir de uma queda de').value).toBe('30');
    expect(campo('Só conta quem vinha pelo menos').value).toBe('4');
    expect(campo('É aluno novo até').value).toBe('60');
    expect(campo('Risco alto com até', NOVO).value).toBe('0');
    expect(campo('Risco médio com até', NOVO).value).toBe('1');
    expect(document.querySelector('input[type="checkbox"]').checked).toBe(false);
  });

  it('sem risco gravado na configuração, mostra os padrões', async () => {
    const { risco, ...semRisco } = CONFIG; // eslint-disable-line no-unused-vars
    await montar({ faltosos: semRisco });
    expect(campo('Risco alto a partir de uma queda de').value).toBe('50');
  });

  it('grava um campo por vez, com merge', async () => {
    await montar();
    await digitarESair(campo('Risco alto a partir de uma queda de'), '60');
    expect(gravado()).toEqual([[CAMINHO, { risco: { quedaAlto: 60 }, updatedAt: 'agora' }, { merge: true }]]);
    expect(toast.success).toHaveBeenCalledWith('Salvo. Vale a partir da próxima conta.');
  });

  it('o valor recusado não grava, avisa o que falta e volta para o salvo', async () => {
    await montar();
    const el = campo('Risco médio a partir de uma queda de');
    await digitarESair(el, '70');
    expect(setDoc).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('A queda do risco médio precisa ser menor que a do alto (50%).');
    expect(el.value).toBe('30');
  });

  it('o mesmo valor não grava', async () => {
    await montar();
    await digitarESair(campo('É aluno novo até'), '60');
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('a chave do risco médio grava na hora', async () => {
    await montar();
    await act(async () => { document.querySelector('input[type="checkbox"]').click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(gravado()).toEqual([[CAMINHO, { risco: { tarefaMedio: true }, updatedAt: 'agora' }, { merge: true }]]);
  });

  it('Metas & ritmo monta o bloco logo depois do Faltosos', () => {
    const pace = readFileSync('src/views/settings/PaceSection.jsx', 'utf8');
    expect(pace).toContain("import { RiscoPanel } from './RiscoPanel.jsx';");
    expect(pace).toMatch(/<FaltososPanel db=\{db\} appUser=\{appUser\} \/>\s*(\{\/\*[^]*?\*\/\}\s*)?<RiscoPanel db=\{db\} appUser=\{appUser\} \/>/);
  });
});
