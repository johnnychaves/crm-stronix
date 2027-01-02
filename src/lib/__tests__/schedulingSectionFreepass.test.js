// Configurações → Agendamento é só do Stronilead: a academia escolhe quantas
// aulas experimentais oferece. Na Gestão quem diz isso é o freepass, e as
// modalidades têm página própria (ModalidadesPagina).
import { describe, it, expect, vi } from 'vitest';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', CONFIG_PATH: 'stronix_config', CONFIG_GENERAL_ID: 'general',
  MODALITIES_PATH: 'mod', UNITS_PATH: 'units', TAGS_PATH: 'tags', SOURCES_PATH: 'sources', LOSS_REASONS_PATH: 'loss', DORES_PATH: 'dores', db: {},
}));
const { SchedulingSection } = await import('../../views/settings/SchedulingSection.jsx');

const toast = { show() {}, success() {}, error() {}, info() {}, warning() {}, dismiss() {} };
const render = () => renderToString(h(ToastContext.Provider, { value: toast }, h(SchedulingSection, {
  db: {}, modalities: [{ id: 'm1', name: 'Pilates' }], units: [], trialClassOptions: [1, 2],
  leads: [], onLeadsChanged: () => {},
})));

describe('SchedulingSection', () => {
  it('mostra o painel de aulas experimentais e não o de freepass', () => {
    const html = render();
    expect(html).toContain('Aulas experimentais');
    expect(html).toContain('Novo pacote');
    expect(html).not.toContain('Novo freepass');
  });
});
