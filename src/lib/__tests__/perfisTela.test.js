// As contas da tela de um perfil de acesso (perfis livres, PR 2).
import { describe, it, expect } from 'vitest';
import { ACTIONS as A, AREAS, CATALOGO_IDS, PERFIS_FABRICA, problemaDoPerfil } from '../acesso.js';
import {
  GRUPOS_DE_AREAS, IDS_DO_MAPA, SOBRE_A_AREA, AREA_COACH, MODELOS_DE_PERFIL, areaDoMapa, seloDaArea, menuDoPerfil,
  resumoDoPerfil, areasMudadas, diferencaDaArea, nivelNoPerfil,
} from '../perfisTela.js';

const consultor = { ...PERFIS_FABRICA.consultor, permissoes: [...PERFIS_FABRICA.consultor.permissoes], alcance: {} };
const professor = { ...PERFIS_FABRICA.professor, permissoes: [...PERFIS_FABRICA.professor.permissoes], alcance: {} };

describe('o mapa das áreas', () => {
  it('cobre todas as áreas do catálogo, uma vez, mais o STRONIX Coach', () => {
    expect([...IDS_DO_MAPA].sort()).toEqual([...AREAS.map((a) => a.id), AREA_COACH].sort());
    expect(new Set(IDS_DO_MAPA).size).toBe(IDS_DO_MAPA.length);
    expect(GRUPOS_DE_AREAS).toHaveLength(3);
    for (const id of IDS_DO_MAPA) expect(SOBRE_A_AREA[id]).toHaveLength(2);
  });

  it('o selo diz o estado em texto', () => {
    expect(seloDaArea(areaDoMapa('leads'), consultor)).toEqual({ nivel: 'edit', texto: '4 de 5' });
    expect(seloDaArea(areaDoMapa('leads'), { ...consultor, permissoes: [A.TELA_LEADS] })).toEqual({ nivel: 'view', texto: 'Só vê' });
    expect(seloDaArea(areaDoMapa('config'), consultor)).toEqual({ nivel: 'off', texto: 'Desligada' });
    expect(seloDaArea(areaDoMapa('visao'), { ...consultor, permissoes: [A.TELA_CRM] })).toEqual({ nivel: 'edit', texto: '1 de 3' });
    expect(seloDaArea(areaDoMapa(AREA_COACH), professor)).toEqual({ nivel: 'edit', texto: 'Professor' });
    expect(seloDaArea(areaDoMapa(AREA_COACH), consultor)).toEqual({ nivel: 'off', texto: 'Sem acesso' });
    expect(nivelNoPerfil(areaDoMapa(AREA_COACH), { coach: 'coordenacao' })).toBe('edit');
  });
});

describe('o resumo do perfil', () => {
  it('conta as áreas ligadas, o Atende leads, o alcance e o Coach', () => {
    expect(resumoDoPerfil(professor)).toEqual({ ligadas: 3, total: 16, atende: false, soOsDele: false, coach: 'Professor' });
    expect(resumoDoPerfil({ ...consultor, alcance: { financeiro: 'meu' } })).toMatchObject({ atende: true, soOsDele: true, coach: 'Sem acesso' });
  });

  it('o menu segue o que o perfil abre, e marca a tela que só vê', () => {
    const nomes = (r) => menuDoPerfil(r).map((i) => (i.soVe ? `${i.nome} (só vê)` : i.nome));
    expect(nomes(professor)).toEqual(['Início', 'Meta diária', 'Clientes (só vê)', 'Agenda (só vê)']);
    const coord = MODELOS_DE_PERFIL.find((m) => m.id === 'coordenador');
    expect(nomes(coord)).toEqual(expect.arrayContaining(['Visão geral', 'Agenda', 'Grade de horários', 'Ocupação', 'Rotinas', 'Carreira', 'Configurações']));
    expect(nomes({ meta: 'consultor', permissoes: [] })).toEqual(['Início', 'Meta diária']);
    expect(nomes({ meta: 'nenhuma', permissoes: [] })).toEqual(['Início']);
    expect(nomes({ meta: 'nenhuma', permissoes: [A.META_VER_OUTROS] })).toEqual(['Início', 'Meta diária']);
  });
});

describe('o que mudou e a comparação', () => {
  it('as áreas mudadas contam permissões, alcance, Atende leads e Coach', () => {
    expect(areasMudadas(consultor, consultor)).toEqual([]);
    const sem = { ...consultor, permissoes: consultor.permissoes.filter((p) => p !== A.LEAD_PERDA) };
    expect(areasMudadas(sem, consultor)).toEqual(['leads']);
    expect(areasMudadas({ ...consultor, atende: false }, consultor)).toEqual(['leads']);
    expect(areasMudadas({ ...consultor, coach: 'professor' }, consultor)).toEqual([AREA_COACH]);
    expect(areasMudadas({ ...consultor, alcance: { clientes: 'meu' } }, consultor)).toEqual(['clientes']);
    expect(areasMudadas({ ...consultor, alcance: { clientes: 'tudo' } }, consultor)).toEqual([]);
    expect(areasMudadas(consultor, null)).toEqual([]);
  });

  it('a diferença de uma área conta o que sobra e o que falta', () => {
    expect(diferencaDaArea(areaDoMapa('clientes'), professor, consultor)).toEqual({ mais: 0, menos: 4, outro: false });
    expect(diferencaDaArea(areaDoMapa('leads'), consultor, professor)).toEqual({ mais: 5, menos: 0, outro: true });
    expect(diferencaDaArea(areaDoMapa(AREA_COACH), consultor, professor)).toEqual({ mais: 0, menos: 0, outro: true });
    expect(diferencaDaArea(areaDoMapa('leads'), consultor, null)).toEqual({ mais: 0, menos: 0, outro: false });
  });
});

describe('os modelos do "Começar de"', () => {
  it('são perfis válidos, só com permissões do catálogo', () => {
    for (const m of MODELOS_DE_PERFIL) {
      expect(problemaDoPerfil({ ...m, nome: `Novo ${m.nome}` }, { nomesUsados: [], comModulo: true })).toBe('');
      expect(m.permissoes.every((p) => CATALOGO_IDS.includes(p))).toBe(true);
    }
    expect(MODELOS_DE_PERFIL.map((m) => m.id)).toEqual(['consultor', 'coordenador', 'professor', 'recepcao']);
  });

  it('a Recepção não cadastra lead (o lead nasce com quem cadastra) e não atende', () => {
    const recep = MODELOS_DE_PERFIL.find((m) => m.id === 'recepcao');
    expect(recep.atende).toBe(false);
    expect(recep.permissoes).not.toContain(A.LEAD_CRIAR);
  });
});
