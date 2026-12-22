// As réguas de follow-up dos leads (src/lib/mensagens/reguas.js): os modelos
// prontos passam na validação, a validação aponta a etapa certa, a ordem do
// tempo, os textos e os preços.
import { describe, expect, it } from 'vitest';
import {
  CONFIG_PADRAO, REGUA_IDS, VARIAVEIS_DA_REGUA, camposParaGravar, diaDaEtapa, entraTexto, etapaNova, lerPreco,
  normalizarConfig, ordenarEtapas, passeDaModalidade, passesDaModalidade, precoParaCampo, precoTexto, preencherRegua, problemaDaConfig,
  problemaDaRegua, quandoCurto, quandoDaEtapa, rascunhoDaRegua, reguaDoModelo, resumoDaRegua, tamanhoDoPasse,
  trocarTipo, trocarUnidade, validadeTexto, valoresDeExemplo,
} from '../mensagens/reguas.js';
import { variaveisDaRegua } from '../mensagens/reguas.js';

const AJUSTES = { horaInicio: '08:00', horaFim: '20:00' };
const com = (r, i, patch) => ({ ...r, etapas: r.etapas.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

describe('modelos prontos', () => {
  it('as três réguas passam na validação, com uma oferta de passe e só variáveis conhecidas', () => {
    for (const id of REGUA_IDS) {
      const r = reguaDoModelo(id);
      expect(problemaDaRegua(r, AJUSTES), id).toBeNull();
      expect(r.etapas.filter((e) => e.tipo === 'passe')).toHaveLength(1);
      for (const e of r.etapas) for (const v of variaveisDaRegua(e.texto)) expect(VARIAVEIS_DA_REGUA[v], `${id} ${v}`).toBeTruthy();
    }
  });

  it('nasce como na proposta: faltou com aula e visita, veio só com aula, cadastro sem as duas', () => {
    expect(reguaDoModelo('faltou').entrada).toEqual({ aula: true, visita: true, funis: [] });
    expect(reguaDoModelo('veio').entrada).toEqual({ aula: true, visita: false, funis: [] });
    expect(reguaDoModelo('cadastro').entrada).toEqual({ aula: false, visita: false, funis: [] });
    expect(reguaDoModelo('faltou').paradas).toEqual({ pausaEquipe: true, fimSemResposta: 'deixar' });
    expect(reguaDoModelo('outra')).toBeNull();
  });

  it('o modelo é uma cópia: mexer no rascunho não muda o próximo', () => {
    const a = reguaDoModelo('faltou');
    a.etapas[0].quando.n = 9;
    expect(reguaDoModelo('faltou').etapas[0].quando.n).toBe(2);
  });

  it('a cortesia diz "sem custo", e nenhum modelo usa sábado', () => {
    const textos = REGUA_IDS.flatMap((id) => reguaDoModelo(id).etapas.map((e) => e.texto)).join('\n');
    expect(textos).toContain('sem custo');
    expect(textos.toLowerCase()).not.toContain('sábado');
  });
});

describe('validação', () => {
  it('nome, entrada e etapas', () => {
    const r = reguaDoModelo('faltou');
    expect(problemaDaRegua({ ...r, nome: '  ' })).toMatchObject({ campo: 'nome' });
    expect(problemaDaRegua({ ...r, entrada: { aula: false, visita: false, funis: [] } })).toMatchObject({ campo: 'entrada' });
    expect(problemaDaRegua({ ...reguaDoModelo('cadastro'), entrada: { aula: false, visita: false, funis: [] } })).toBeNull();
    expect(problemaDaRegua({ ...r, etapas: [] })).toMatchObject({ campo: 'etapas' });
    expect(problemaDaRegua({ ...r, id: 'x' })).toMatchObject({ campo: 'regua' });
  });

  it('aponta a etapa com o número dela', () => {
    const r = reguaDoModelo('faltou');
    expect(problemaDaRegua(com(r, 1, { texto: '' }))).toMatchObject({ campo: 'etapa', etapaId: 'f2', texto: 'Etapa 2: escreva o texto do WhatsApp.' });
    expect(problemaDaRegua(com(r, 2, { texto: 'Ligar para [primeiro_nome]' }))).toMatchObject({ etapaId: 'f3' });
    expect(problemaDaRegua(com(r, 0, { texto: 'Oi [nome_errado]' })).texto).toContain('a régua não conhece');
    expect(problemaDaRegua(com(r, 0, { texto: 'Oi [passes_semana]' })).texto).toContain('só a oferta de passe conhece');
    // Variável com número: o leitor das automações dos alunos não via [horario_3].
    expect(problemaDaRegua(com(r, 0, { texto: 'Tenho [horario_3]' })).texto).toContain('[horario_3], que a régua não conhece');
  });

  it('horas só na régua que conta da aula, e nunca na ligação', () => {
    const c = reguaDoModelo('cadastro');
    expect(problemaDaRegua(com(c, 0, { quando: { unidade: 'horas', n: 2, hora: null } })).texto).toContain('última mensagem sem resposta');
    const f = reguaDoModelo('faltou');
    expect(problemaDaRegua(com(f, 2, { quando: { unidade: 'horas', n: 2, hora: null } })).texto).toContain('Meta diária');
    expect(problemaDaRegua(com(f, 0, { quando: { unidade: 'horas', n: 13, hora: null } })).texto).toContain('de 1 a 12');
  });

  it('o horário fica dentro da janela dos Ajustes', () => {
    const r = com(reguaDoModelo('faltou'), 1, { quando: { unidade: 'dias', n: 2, hora: '21:00' } });
    expect(problemaDaRegua(r, AJUSTES).texto).toContain('entre 08:00 e 20:00');
    expect(problemaDaRegua(r, null)).toBeNull();
  });

  it('no máximo uma mensagem por dia, mas ligação no mesmo dia pode', () => {
    const r = reguaDoModelo('faltou');
    expect(problemaDaRegua(com(r, 1, { quando: { unidade: 'dias', n: 6, hora: '09:00' } })).texto).toContain('no dia 6');
    expect(problemaDaRegua(com(r, 2, { quando: { unidade: 'dias', n: 2, hora: null } }))).toBeNull();
  });

  it('uma oferta de passe só, com validade de 1 a 7 dias', () => {
    const r = reguaDoModelo('veio');
    expect(problemaDaRegua(com(r, 4, trocarTipo(r.etapas[4], 'passe'))).campo).toBe('etapas');
    expect(problemaDaRegua(com(r, 3, { validadeDias: 8 })).texto).toContain('de 1 a 7');
    expect(problemaDaRegua(com(r, 1, { validadeDias: 3 })).texto).toContain('só a oferta de passe');
  });
});

describe('etapas', () => {
  it('ordem do tempo: horas no dia 0, depois os dias e o horário', () => {
    const r = reguaDoModelo('faltou');
    const bagunca = [r.etapas[4], r.etapas[2], r.etapas[0], r.etapas[3], r.etapas[1]];
    expect(ordenarEtapas(bagunca).map((e) => e.id)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5']);
    expect(diaDaEtapa(r.etapas[0])).toBe(0);
    expect(camposParaGravar({ ...r, etapas: bagunca }).etapas.map((e) => e.id)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5']);
  });

  it('trocar o tipo e a unidade', () => {
    const r = reguaDoModelo('faltou');
    expect(trocarTipo(r.etapas[0], 'tarefa').quando).toEqual({ unidade: 'dias', n: 1, hora: null });
    expect(trocarTipo(r.etapas[2], 'zap').quando.hora).toBe('10:00');
    expect(trocarTipo(r.etapas[2], 'passe').validadeDias).toBe(3);
    expect(trocarTipo(r.etapas[3], 'zap').validadeDias).toBeNull();
    expect(trocarUnidade(r.etapas[1], 'horas').quando).toEqual({ unidade: 'horas', n: 2, hora: null });
    expect(trocarUnidade(r.etapas[0], 'dias').quando).toEqual({ unidade: 'dias', n: 1, hora: '10:00' });
  });

  it('a etapa nova sai um dia depois da última', () => {
    const e = etapaNova(reguaDoModelo('faltou').etapas);
    expect(e).toMatchObject({ tipo: 'zap', quando: { unidade: 'dias', n: 11, hora: '10:00' }, validadeDias: null });
    expect(e.id).toMatch(/^e_[a-z0-9]{6}$/);
  });

  it('o que se grava: hora null na ligação e nas horas, entrada da régua de cadastro sem aula e visita', () => {
    const c = reguaDoModelo('cadastro');
    const g = camposParaGravar({ ...c, entrada: { aula: true, visita: true, funis: ['a', 'a'] } });
    expect(g.entrada).toEqual({ aula: false, visita: false, funis: ['a'] });
    expect(g.etapas.find((e) => e.tipo === 'tarefa').quando.hora).toBeNull();
    expect(Object.keys(g).sort()).toEqual(['entrada', 'etapas', 'nome', 'paradas']);
    for (const e of g.etapas) expect(Object.keys(e).sort()).toEqual(['id', 'quando', 'texto', 'tipo', 'titulo', 'validadeDias']);
  });

  it('a régua gravada volta igual para o editor', () => {
    const r = reguaDoModelo('veio');
    const volta = rascunhoDaRegua({ id: 'veio', ...camposParaGravar(r) });
    expect(volta).toEqual({ ...r, etapas: ordenarEtapas(r.etapas) });
  });
});

describe('textos', () => {
  it('quando, curto, resumo e quem entra', () => {
    const f = reguaDoModelo('faltou');
    expect(quandoDaEtapa(f.etapas[0], 'aula')).toBe('2 horas depois da aula');
    expect(quandoDaEtapa(f.etapas[1], 'aula')).toBe('2 dias depois, às 10:00');
    expect(quandoDaEtapa(f.etapas[2], 'aula')).toBe('4 dias depois');
    expect(quandoDaEtapa(reguaDoModelo('cadastro').etapas[0], 'sem_resposta')).toBe('1 dia sem resposta, às 10:00');
    expect(quandoCurto(f.etapas[0])).toBe('+2 h');
    expect(quandoCurto(f.etapas[4])).toBe('10 dias');
    expect(resumoDaRegua(f)).toBe('4 mensagens e 1 ligação em 10 dias, com uma oferta de passe livre.');
    expect(entraTexto(f)).toBe('Quando a aula experimental ou a visita é marcada como "Não compareceu".');
    expect(entraTexto(reguaDoModelo('veio'))).toContain('"Compareceu"');
  });

  it('prévia: troca as variáveis, deixa as que faltam', () => {
    expect(preencherRegua('Oi, [primeiro_nome]! [preco_a_partir]', { primeiro_nome: 'Bruna', preco_a_partir: null })).toBe('Oi, Bruna! [preco_a_partir]');
  });

  it('valores de exemplo: a modalidade com preço, o passe padrão dela e a validade', () => {
    const modalidades = [{ id: 'm1', name: 'Pilates' }, { id: 'm2', name: 'Funcional' }];
    const freepassTypes = [{ id: 't1', name: '7 dias', modalidadeId: 'm2', kind: 'dias', quantity: 7, padrao: true, ativo: true }];
    const v = valoresDeExemplo({ config: { precos: { m2: 10900 }, passesSemana: 8 }, modalidades, freepassTypes, academia: 'STRONIX Academia', hoje: '2026-12-21', validadeDias: 4 });
    expect(v).toMatchObject({ modalidade: 'Funcional', preco_a_partir: 'R$ 109 por mês', passes_semana: '8', tamanho_passe: '7 dias', validade_oferta: 'sexta', academia: 'STRONIX Academia' });
    expect(valoresDeExemplo({ config: CONFIG_PADRAO, modalidades, freepassTypes, hoje: '2026-12-21' })).toMatchObject({ modalidade: 'Pilates', preco_a_partir: null, tamanho_passe: null });
    expect(passeDaModalidade(freepassTypes, 'm1')).toBeNull();
    expect(tamanhoDoPasse({ kind: 'aulas', quantity: 1 })).toBe('1 aula');
    expect(validadeTexto('2026-12-31', 1)).toBe('sexta');
  });
});

describe('preços e passes', () => {
  it('lê o preço digitado', () => {
    expect(lerPreco('109')).toBe(10900);
    expect(lerPreco('109,9')).toBe(10990);
    expect(lerPreco('R$ 1.234,50')).toBe(123450);
    expect(lerPreco('')).toBeNull();
    expect(lerPreco('abc')).toBeNaN();
    expect(lerPreco('0')).toBeNaN();
    expect(lerPreco('10.9')).toBeNaN();
  });

  it('mostra o preço', () => {
    expect(precoParaCampo(10900)).toBe('109');
    expect(precoParaCampo(123450)).toBe('1.234,50');
    expect(precoTexto(10990)).toBe('R$ 109,90 por mês');
    expect(precoTexto(null)).toBe('');
  });

  it('normaliza e valida a configuração', () => {
    expect(normalizarConfig(null)).toEqual({ precos: {}, passes: {}, passesSemana: 10, passeEsgotado: 'pular', comecou: false, zapCanalId: null, zapCanalNome: null });
    expect(normalizarConfig({ precos: { a: 100, b: -1, c: 'x' }, passesSemana: 500, passeEsgotado: 'esperar', comecou: true }))
      .toEqual({ precos: { a: 100 }, passes: {}, passesSemana: 10, passeEsgotado: 'esperar', comecou: true, zapCanalId: null, zapCanalNome: null });
    expect(problemaDaConfig({ ...CONFIG_PADRAO })).toBeNull();
    expect(problemaDaConfig({ ...CONFIG_PADRAO, passesSemana: 0 })).toContain('de 1 a 100');
    expect(problemaDaConfig({ ...CONFIG_PADRAO, precos: { a: 1.5 } })).toContain('preço');
  });
});

describe('o WhatsApp das réguas (escolhido em "Preços e passes")', () => {
  const ID = '0f8e2c1a-1b2c-4d5e-8f90-123456789abc';
  it('guarda o número escolhido com o nome; sem número, os dois ficam null', () => {
    expect(normalizarConfig({ zapCanalId: ID, zapCanalNome: '  Pré-vendas ' })).toMatchObject({ zapCanalId: ID, zapCanalNome: 'Pré-vendas' });
    expect(normalizarConfig({ zapCanalId: ID })).toMatchObject({ zapCanalId: ID, zapCanalNome: 'WhatsApp' });
  });
  it('id fora do formato vale como sem número (a conversa do lead)', () => {
    expect(normalizarConfig({ zapCanalId: 'abc', zapCanalNome: 'X' })).toMatchObject({ zapCanalId: null, zapCanalNome: null });
  });
});

describe('o freepass que a régua oferece (escolhido em "Preços e passes")', () => {
  const tipos = [
    { id: 'fp_p', name: 'Padrão', modalidadeId: 'm1', padrao: true, ativo: true, kind: 'dias', quantity: 7 },
    { id: 'fp_15', name: '15 dias', modalidadeId: 'm1', padrao: false, ativo: true, kind: 'dias', quantity: 15 },
    { id: 'fp_off', name: 'Desligado', modalidadeId: 'm1', padrao: false, ativo: false, kind: 'dias', quantity: 3 },
    { id: 'fp_m2', name: 'Pilates', modalidadeId: 'm2', padrao: false, ativo: true, kind: 'aulas', quantity: 3 },
  ];
  it('vale o escolhido; sem escolha, desligado ou de outra modalidade, o padrão', () => {
    expect(passeDaModalidade(tipos, 'm1')?.id).toBe('fp_p');
    expect(passeDaModalidade(tipos, 'm1', { m1: 'fp_15' })?.id).toBe('fp_15');
    expect(passeDaModalidade(tipos, 'm1', { m1: 'fp_off' })?.id).toBe('fp_p');
    expect(passeDaModalidade(tipos, 'm1', { m1: 'fp_m2' })?.id).toBe('fp_p');
    expect(passeDaModalidade(tipos, 'm2')).toBeNull();
    expect(passeDaModalidade(tipos, 'm2', { m2: 'fp_m2' })?.id).toBe('fp_m2');
    expect(passesDaModalidade(tipos, 'm1').map((t) => t.id)).toEqual(['fp_p', 'fp_15']);
  });
  it('a configuração guarda só ids de freepass', () => {
    expect(normalizarConfig({ passes: { m1: 'fp_15', m2: 7, m3: 'não é id' } }).passes).toEqual({ m1: 'fp_15' });
    expect(normalizarConfig(null).passes).toEqual({});
  });
});
