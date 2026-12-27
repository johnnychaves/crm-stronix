// src/lib/__tests__/comissoesRegras.test.js
// As regras de comissão da academia (spec 2026-11-29-comissoes, seção 1): a
// configuração com o padrão, a validação e o que se grava, os textos da lista,
// o aviso de regras que pegam a mesma venda, o aviso da meta sem divisão e a
// migração da "Comissão por venda" dos contratos. Com os níveis de meta (spec
// 2026-11-29-niveis-de-meta, seção 4): o nível da regra, o padrão "só o mais
// alto", o aviso da meta sem o nível e o exemplo do cartão.
import { describe, expect, it } from 'vitest';
import {
  avisoDaRegraDeMeta, baseInicial, configDeComissoes, exemploDosNiveis, formaDoPremioTexto, parteDaEquipeTexto, filtrosDaRegraTexto, metaDaLinhaTexto, ordenarRegras, problemaDaRegra,
  quandoAntesTexto, quandoDaVenda, quandoDesde, rascunhoDaRegra, regraDaLinhaDeMetaTexto, regraLida, regraParaGravar, regrasDaMigracao, sobreposicoes, subtituloDaRegra,
  trocarQuando, usaRecebimento, usaVenda, valorDaRegraTexto,
} from '../comissoes/regras.js';

const CHAVES = ['contratos', 'fixoCentavos', 'metaNivelId', 'metaPlanoId', 'metaTipo', 'nome', 'origemPlanoId', 'percentual', 'percentualBase', 'pessoas', 'rateio', 'tipo', 'tiposVenda'];
const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }, { id: 'hiper', nome: 'Hipermeta' }];
const planos = [
  { id: 'p1', name: 'Clube+ Start', geraComissao: true },
  { id: 'p2', name: 'Flex', geraComissao: true },
  { id: 'p3', name: 'Cortesia', geraComissao: false },
];
const users = [{ id: 'a', name: 'Ana Souza' }, { id: 'b', name: 'Bruno Lima' }];
const venda = (x = {}) => ({ ...rascunhoDaRegra(null), nome: 'Matrícula nova', ...x });
const meta = (x = {}) => ({ ...rascunhoDaRegra({ tipo: 'meta' }), nome: 'Bateu a meta', metaTipo: 'faturamento', ...x });
const lida = (id, x) => regraLida(id, x);

describe('configuração', () => {
  it('sem documento é na venda, descontar, só o nível mais alto e não migrado; valor estranho volta ao padrão', () => {
    expect(configDeComissoes(undefined)).toEqual({ quando: 'venda', canceladaDepois: 'descontar', niveisMeta: 'alto', migrado: false, quandoAntes: [] });
    expect(configDeComissoes({ quando: 'x', canceladaDepois: 'y', niveisMeta: 'tudo', migrado: 'sim' })).toEqual({ quando: 'venda', canceladaDepois: 'descontar', niveisMeta: 'alto', migrado: false, quandoAntes: [] });
    expect(configDeComissoes({ quando: 'recebimento', canceladaDepois: 'manter', niveisMeta: 'soma', migrado: true })).toEqual({ quando: 'recebimento', canceladaDepois: 'manter', niveisMeta: 'soma', migrado: true, quandoAntes: [] });
  });
});

// Bug do code review de 26/12/2026: trocar "Quando a venda conta" valia para
// todas as vendas, e a venda já comissionada pagava de novo nas parcelas (ou as
// parcelas que faltavam nunca pagavam). Decisão do Johnny: cada venda segue a
// regra do dia dela.
describe('a troca de "Quando a venda conta"', () => {
  const trocada = configDeComissoes({ quando: 'recebimento', quandoAntes: [{ quando: 'venda', ate: '2026-11-10' }] });

  it('a venda de antes segue a regra de antes, e a do dia da troca em diante, a nova', () => {
    expect(quandoDaVenda(trocada, '2026-11-09')).toBe('venda');
    expect(quandoDaVenda(trocada, '2026-11-10')).toBe('recebimento');
    expect(quandoDaVenda(configDeComissoes(null), '2026-11-10')).toBe('venda');
    const duas = configDeComissoes({ quando: 'venda', quandoAntes: [{ quando: 'recebimento', ate: '2026-12-01' }, { quando: 'venda', ate: '2026-11-10' }] });
    expect(['2026-11-01', '2026-11-20', '2026-12-05'].map((d) => quandoDaVenda(duas, d))).toEqual(['venda', 'recebimento', 'venda']);
  });

  it('o que se grava: a escolha de antes com o dia da troca, e nada quando a escolha é a mesma', () => {
    expect(trocarQuando(null, 'recebimento', '2026-11-10')).toEqual({ quando: 'recebimento', quandoAntes: [{ quando: 'venda', ate: '2026-11-10' }] });
    expect(trocarQuando(null, 'venda', '2026-11-10')).toBeNull();
    expect(trocarQuando(trocada, 'venda', '2026-12-01')).toEqual({ quando: 'venda', quandoAntes: [{ quando: 'venda', ate: '2026-11-10' }, { quando: 'recebimento', ate: '2026-12-01' }] });
  });

  it('voltar atrás no mesmo dia não deixa rastro', () => {
    const ida = trocarQuando(null, 'recebimento', '2026-11-10');
    expect(trocarQuando(ida, 'venda', '2026-11-10')).toEqual({ quando: 'venda', quandoAntes: [] });
  });

  it('o mês olha parcelas enquanto houver venda no recebimento, e contratos enquanto houver venda na venda', () => {
    expect([usaVenda(trocada, '2026-10'), usaRecebimento(trocada, '2026-10')]).toEqual([true, false]);
    expect([usaVenda(trocada, '2026-11'), usaRecebimento(trocada, '2026-11')]).toEqual([true, true]);
    // A venda antiga ainda pode ser cancelada depois, então a parte dela continua.
    expect([usaVenda(trocada, '2027-02'), usaRecebimento(trocada, '2027-02')]).toEqual([true, true]);
    expect([usaVenda(null, '2026-11'), usaRecebimento(null, '2026-11')]).toEqual([true, false]);
  });

  it('linha estragada no documento é ignorada', () => {
    expect(configDeComissoes({ quandoAntes: [null, { quando: 'x', ate: '2026-11-10' }, { quando: 'venda', ate: '2026-13-40' }, { quando: 'venda', ate: 10 }] }).quandoAntes).toEqual([]);
    expect(configDeComissoes({ quandoAntes: 'x' }).quandoAntes).toEqual([]);
  });

  it('os textos da tela', () => {
    expect(quandoDesde(configDeComissoes(null))).toBeNull();
    expect(quandoDesde(trocada)).toBe('10/11/2026');
    const duas = configDeComissoes({ quando: 'venda', quandoAntes: [{ quando: 'venda', ate: '2026-11-10' }, { quando: 'recebimento', ate: '2026-12-01' }] });
    expect(quandoAntesTexto(duas)).toEqual(['Vendas de 10/11/2026 a 30/11/2026: no recebimento', 'Vendas até 09/11/2026: na venda']);
  });
});

describe('regra por venda', () => {
  it('pede o nome e um valor: fixo, percentual ou os dois', () => {
    expect(problemaDaRegra(venda({ nome: ' ' }))).toMatchObject({ field: 'nome' });
    expect(problemaDaRegra(venda())).toMatchObject({ field: 'fixo', message: 'Informe quanto a regra paga: um valor fixo, um percentual ou os dois.' });
    expect(problemaDaRegra(venda({ fixo: '0' }))).toMatchObject({ field: 'fixo' });
    expect(problemaDaRegra(venda({ fixo: '30' }))).toBeNull();
    expect(problemaDaRegra(venda({ percentual: '5' }))).toBeNull();
    expect(problemaDaRegra(venda({ fixo: '30', percentual: '2,5' }))).toBeNull();
  });

  it('o percentual vai até 100, com até duas casas', () => {
    expect(problemaDaRegra(venda({ percentual: '101' }))).toMatchObject({ field: 'percentual' });
    expect(problemaDaRegra(venda({ percentual: '2,555' }))).toMatchObject({ field: 'percentual' });
    expect(problemaDaRegra(venda({ percentual: 'abc' }))).toMatchObject({ field: 'percentual' });
    expect(problemaDaRegra(venda({ percentual: '100' }))).toBeNull();
    expect(problemaDaRegra(venda({ fixo: 'abc' }))).toMatchObject({ field: 'fixo' });
  });

  it('escolher contratos ou pessoas pede pelo menos um', () => {
    expect(problemaDaRegra(venda({ fixo: '30', contratosModo: 'escolher' }))).toMatchObject({ field: 'contratos' });
    expect(problemaDaRegra(venda({ fixo: '30', pessoasModo: 'escolher' }))).toMatchObject({ field: 'pessoas' });
    expect(problemaDaRegra(venda({ fixo: '30', contratosModo: 'escolher', contratos: ['p1'], pessoasModo: 'escolher', pessoas: ['a'] }))).toBeNull();
  });

  it('grava sempre as mesmas chaves, com a meta como null e os quatro tipos como todos', () => {
    const g = regraParaGravar(venda({ fixo: '30', percentual: '2', tiposVenda: ['renovacao'], contratosModo: 'escolher', contratos: ['p1'] }));
    expect(Object.keys(g).sort()).toEqual(CHAVES);
    expect(g).toEqual({
      tipo: 'venda', nome: 'Matrícula nova', fixoCentavos: 3000, percentual: 2, tiposVenda: ['renovacao'],
      contratos: ['p1'], pessoas: [], metaTipo: null, metaPlanoId: null, metaNivelId: null, rateio: null, percentualBase: null, origemPlanoId: null,
    });
    expect(regraParaGravar(venda({ percentual: '5', tiposVenda: ['upgrade', 'nova', 'retorno', 'renovacao'] })).tiposVenda).toEqual([]);
    // Os contratos escolhidos e depois "Todos" não ficam gravados.
    expect(regraParaGravar(venda({ percentual: '5', contratosModo: 'todos', contratos: ['p1'] })).contratos).toEqual([]);
  });

  it('o rascunho de uma regra gravada volta ao mesmo que se grava', () => {
    const g = regraParaGravar(venda({ fixo: '30,50', percentual: '2,5', pessoasModo: 'escolher', pessoas: ['a'] }));
    expect(regraParaGravar(rascunhoDaRegra(lida('r1', g)))).toEqual(g);
  });
});

describe('regra por meta batida', () => {
  it('pede a meta, o contrato da meta de vendas e um valor só', () => {
    expect(problemaDaRegra(meta({ metaTipo: '' }))).toMatchObject({ field: 'metaTipo' });
    expect(problemaDaRegra(meta({ metaTipo: 'vendas_contrato' }))).toMatchObject({ field: 'metaPlanoId' });
    expect(problemaDaRegra(meta())).toMatchObject({ field: 'fixo' });
    expect(problemaDaRegra(meta({ fixo: '350' }))).toBeNull();
  });

  it('o percentual só vale nas metas em dinheiro', () => {
    expect(problemaDaRegra(meta({ metaValor: 'percentual', percentual: '2' }))).toBeNull();
    expect(problemaDaRegra(meta({ metaTipo: 'receita', metaValor: 'percentual', percentual: '2' }))).toBeNull();
    expect(problemaDaRegra(meta({ metaTipo: 'alunos', metaValor: 'percentual', percentual: '2' }))).toMatchObject({ field: 'metaValor' });
  });

  it('grava as listas vazias e só o valor escolhido', () => {
    const g = regraParaGravar(meta({ metaTipo: 'vendas_contrato', metaPlanoId: 'p1', fixo: '350', percentual: '2', tiposVenda: ['nova'] }));
    expect(Object.keys(g).sort()).toEqual(CHAVES);
    expect(g).toMatchObject({ tipo: 'meta', fixoCentavos: 35000, percentual: null, tiposVenda: [], contratos: [], pessoas: [], metaTipo: 'vendas_contrato', metaPlanoId: 'p1' });
    const pct = regraParaGravar(meta({ metaValor: 'percentual', percentual: '2', fixo: '350' }));
    expect(pct).toMatchObject({ fixoCentavos: null, percentual: 2, metaPlanoId: null });
  });
});

describe('a meta individual na regra por meta batida', () => {
  const pct = (x = {}) => meta({ metaValor: 'percentual', percentual: '1', ...x });

  it('lê a base só na regra por meta batida com percentual, e a de antes vale "tudo o que fez"', () => {
    expect(lida('r', { tipo: 'meta', metaTipo: 'faturamento', percentual: 1 }).percentualBase).toBe('feito');
    expect(lida('r', { tipo: 'meta', metaTipo: 'faturamento', percentual: 1, percentualBase: 'excedente' }).percentualBase).toBe('excedente');
    expect(lida('r', { tipo: 'meta', metaTipo: 'faturamento', percentual: 1, percentualBase: 'sorteio' }).percentualBase).toBe('feito');
    expect(lida('r', { tipo: 'meta', metaTipo: 'faturamento', fixoCentavos: 100, percentualBase: 'alvo' }).percentualBase).toBeNull();
    expect(lida('r', { tipo: 'venda', percentual: 5, percentualBase: 'alvo' }).percentualBase).toBeNull();
    expect(rascunhoDaRegra(lida('r', { tipo: 'meta', metaTipo: 'faturamento', percentual: 1, percentualBase: 'alvo' })).percentualBase).toBe('alvo');
    expect(rascunhoDaRegra(null).percentualBase).toBe('feito');
  });

  it('pede a base no percentual e pelo menos uma pessoa quando escolhe pessoas', () => {
    expect(problemaDaRegra(pct({ percentualBase: '' }))).toMatchObject({ field: 'percentualBase', message: 'Escolha sobre o quê o percentual incide.' });
    expect(problemaDaRegra(pct({ percentualBase: 'excedente' }))).toBeNull();
    expect(problemaDaRegra(pct({ pessoasModo: 'escolher', pessoas: [] }))).toMatchObject({ field: 'pessoas' });
    expect(problemaDaRegra(meta({ fixo: '100', pessoasModo: 'escolher', pessoas: [] }))).toMatchObject({ field: 'pessoas' });
    expect(problemaDaRegra(pct({ pessoasModo: 'escolher', pessoas: ['a'] }))).toBeNull();
  });

  it('grava as pessoas e a base, com a base null no valor fixo e nos outros tipos', () => {
    const g = regraParaGravar(pct({ percentualBase: 'alvo', pessoasModo: 'escolher', pessoas: ['a'] }));
    expect(Object.keys(g).sort()).toEqual(CHAVES);
    expect(g).toMatchObject({ tipo: 'meta', percentual: 1, fixoCentavos: null, percentualBase: 'alvo', pessoas: ['a'] });
    expect(regraParaGravar(meta({ fixo: '100', percentualBase: 'alvo', pessoasModo: 'escolher', pessoas: ['b'] }))).toMatchObject({ percentualBase: null, pessoas: ['b'] });
    expect(regraParaGravar(venda({ percentual: '5', percentualBase: 'alvo' })).percentualBase).toBeNull();
    expect(regraParaGravar(pct({ pessoasModo: 'todos', pessoas: ['a'] })).pessoas).toEqual([]);
  });

  it('o valor da lista diz a base, e as etiquetas mostram as pessoas', () => {
    const r = (x) => lida('r', { tipo: 'meta', metaTipo: 'faturamento', percentual: 1, ...x });
    expect(valorDaRegraTexto(r({}))).toBe('1% do que fez');
    expect(valorDaRegraTexto(r({ percentualBase: 'excedente' }))).toBe('1% do que passou da meta');
    expect(valorDaRegraTexto(r({ percentual: 1.5, percentualBase: 'alvo' }))).toBe('1,5% do valor da meta');
    expect(filtrosDaRegraTexto(r({ pessoas: ['a', 'b'] }), { usersList: users })).toEqual(['Faturamento', 'parte de cada um', 'Ana Souza, Bruno Lima']);
    expect(filtrosDaRegraTexto(r({}), { usersList: users })).toEqual(['Faturamento', 'parte de cada um']);
  });

  it('o texto da regra numa linha diz a base, e a linha de valor fixo ou de antes fica só com o nome', () => {
    expect(regraDaLinhaDeMetaTexto({ nome: 'Meta individual', percentual: 1, percentualBase: 'excedente' })).toBe('Meta individual · 1% do que passou da meta');
    expect(regraDaLinhaDeMetaTexto({ nome: 'Meta individual', percentual: 2 })).toBe('Meta individual · 2% do que fez');
    expect(regraDaLinhaDeMetaTexto({ nome: 'Bateu a meta', percentual: null, percentualBase: null })).toBe('Bateu a meta');
    expect(regraDaLinhaDeMetaTexto({ nome: 'Bateu a meta' })).toBe('Bateu a meta');
  });
});

describe('o nível da regra por meta batida', () => {
  it('lê e grava o nível, com a Meta como null; a regra por venda nunca tem nível', () => {
    expect(lida('r', { tipo: 'meta', metaTipo: 'faturamento', fixoCentavos: 1 }).metaNivelId).toBeNull();
    expect(lida('r', { tipo: 'meta', metaTipo: 'faturamento', fixoCentavos: 1, metaNivelId: 'meta' }).metaNivelId).toBeNull();
    expect(lida('r', { tipo: 'meta', metaTipo: 'faturamento', fixoCentavos: 1, metaNivelId: 'super' }).metaNivelId).toBe('super');
    expect(lida('r', { tipo: 'venda', fixoCentavos: 1, metaNivelId: 'super' }).metaNivelId).toBeNull();
    expect(rascunhoDaRegra(null).metaNivelId).toBe('meta');
    expect(regraParaGravar(meta({ fixo: '300', metaNivelId: 'super' })).metaNivelId).toBe('super');
    expect(regraParaGravar(meta({ fixo: '300', metaNivelId: 'meta' })).metaNivelId).toBeNull();
    expect(regraParaGravar(venda({ fixo: '30', metaNivelId: 'super' })).metaNivelId).toBeNull();
    const g = regraParaGravar(meta({ fixo: '300', metaNivelId: 'hiper' }));
    expect(regraParaGravar(rascunhoDaRegra(lida('r', g)))).toEqual(g);
  });

  it('o nível precisa estar na lista da academia', () => {
    expect(problemaDaRegra(meta({ fixo: '300', metaNivelId: 'sumiu' }), { niveis: NIVEIS })).toMatchObject({ field: 'metaNivelId', message: 'Escolha o nível da meta.' });
    expect(problemaDaRegra(meta({ fixo: '300', metaNivelId: 'super' }), { niveis: NIVEIS })).toBeNull();
    expect(problemaDaRegra(meta({ fixo: '300' }), { niveis: [{ id: 'meta', nome: 'Meta' }] })).toBeNull();
  });

  it('a etiqueta do nível, o aviso da meta sem o nível e a linha da conta', () => {
    const s = lida('s', { tipo: 'meta', metaTipo: 'faturamento', fixoCentavos: 30000, metaNivelId: 'super' });
    const m = lida('m', { tipo: 'meta', metaTipo: 'faturamento', fixoCentavos: 20000 });
    expect(filtrosDaRegraTexto(s, { planos, niveis: NIVEIS })).toEqual(['Faturamento', 'Supermeta', 'parte de cada um']);
    expect(filtrosDaRegraTexto(m, { planos, niveis: NIVEIS })).toEqual(['Faturamento', 'Meta', 'parte de cada um']);
    // Com um nível só, a etiqueta da Meta não aparece.
    expect(filtrosDaRegraTexto(m, { planos, niveis: [{ id: 'meta', nome: 'Meta' }] })).toEqual(['Faturamento', 'parte de cada um']);
    const metas = [{ tipo: 'faturamento', alvo: 100, divisao: [{ userId: 'a', alvo: 100 }] }];
    expect(avisoDaRegraDeMeta(s, metas, 'novembro', planos, NIVEIS)).toBe('A meta de faturamento de novembro não tem a Supermeta, então ninguém recebe.');
    expect(avisoDaRegraDeMeta(s, [{ ...metas[0], niveis: { super: { alvo: 120, divisao: [] } } }], 'novembro', planos, NIVEIS))
      .toBe('A Supermeta de faturamento de novembro não está dividida entre os consultores, então ninguém recebe.');
    expect(avisoDaRegraDeMeta(s, [{ ...metas[0], niveis: { super: { alvo: 120, divisao: [{ userId: 'a', alvo: 120 }] } } }], 'novembro', planos, NIVEIS)).toBeNull();
    expect(metaDaLinhaTexto({ metaNome: 'Faturamento', nivelNome: 'Supermeta' })).toBe('Faturamento · Supermeta');
    // A linha congelada antes dos níveis é da Meta.
    expect(metaDaLinhaTexto({ metaTipo: 'receita' })).toBe('Receita · Meta');
  });

  it('o exemplo do cartão muda com a escolha', () => {
    expect(exemploDosNiveis('alto', NIVEIS)).toBe('Exemplo: a Ana bateu a Supermeta do faturamento. Ela recebe R$ 300, a regra da Supermeta. A da Meta não paga, porque a Supermeta é mais alta.');
    expect(exemploDosNiveis('soma', NIVEIS)).toBe('Exemplo: a Ana bateu a Supermeta do faturamento. Ela recebe R$ 500: a Meta (R$ 200) mais a Supermeta (R$ 300).');
    expect(exemploDosNiveis('alto', [{ id: 'meta', nome: 'Base' }])).toContain('a regra da Supermeta. A da Base não paga');
  });
});

describe('o prêmio da equipe em percentual da meta', () => {
  const premio = (x = {}) => ({ ...rascunhoDaRegra({ tipo: 'equipe' }), nome: 'Prêmio da Supermeta', metaTipo: 'faturamento', metaNivelId: 'super', ...x });
  const pct = (x = {}) => premio({ metaValor: 'percentual', percentual: '1,5', ...x });

  it('começa no valor fixo e na base do primeiro nível, e lê a base só no prêmio em percentual', () => {
    expect(rascunhoDaRegra({ tipo: 'equipe' })).toMatchObject({ metaValor: 'fixo', percentualBase: 'alvoBase' });
    expect(rascunhoDaRegra(lida('p', { tipo: 'equipe', metaTipo: 'faturamento', percentual: 1.5, percentualBase: 'alvo' }))).toMatchObject({ metaValor: 'percentual', percentual: '1,5', percentualBase: 'alvo' });
    expect(lida('p', { tipo: 'equipe', metaTipo: 'faturamento', percentual: 1.5 }).percentualBase).toBe('alvoBase');
    expect(lida('p', { tipo: 'equipe', metaTipo: 'faturamento', fixoCentavos: 100, percentualBase: 'alvo' }).percentualBase).toBeNull();
    // A regra por meta batida não aceita a base do primeiro nível.
    expect(lida('m', { tipo: 'meta', metaTipo: 'faturamento', percentual: 1, percentualBase: 'alvoBase' }).percentualBase).toBe('feito');
    expect(problemaDaRegra(meta({ metaValor: 'percentual', percentual: '1', percentualBase: 'alvoBase' }))).toMatchObject({ field: 'percentualBase' });
    expect(baseInicial('equipe')).toBe('alvoBase');
    expect(baseInicial('meta')).toBe('feito');
  });

  it('pede o percentual, a base e a meta em dinheiro', () => {
    expect(problemaDaRegra(pct({ percentual: '' }))).toMatchObject({ field: 'percentual', message: 'Informe o percentual da meta.' });
    expect(problemaDaRegra(pct({ percentual: '101' }))).toMatchObject({ field: 'percentual' });
    expect(problemaDaRegra(pct({ percentualBase: 'feito' }))).toMatchObject({ field: 'percentualBase', message: 'Escolha sobre qual nível o percentual incide.' });
    expect(problemaDaRegra(pct({ metaTipo: 'alunos' }))).toMatchObject({ field: 'metaValor', message: 'O percentual só vale nas metas em dinheiro.' });
    expect(problemaDaRegra(pct())).toBeNull();
    expect(problemaDaRegra(pct({ metaTipo: 'receita', percentualBase: 'alvo' }))).toBeNull();
  });

  it('grava o percentual e a base sem o fixo, ou o fixo sem o percentual e sem a base', () => {
    const g = regraParaGravar(pct({ fixo: '2.500', percentualBase: 'alvo' }));
    expect(Object.keys(g).sort()).toEqual(CHAVES);
    expect(g).toMatchObject({ tipo: 'equipe', fixoCentavos: null, percentual: 1.5, percentualBase: 'alvo', rateio: 'proporcional' });
    expect(regraParaGravar(premio({ fixo: '2.500', percentual: '1,5' }))).toMatchObject({ fixoCentavos: 250000, percentual: null, percentualBase: null });
  });

  it('o valor da lista diz o percentual e o nível da base, pelo nome da lista da academia', () => {
    const r = (x) => lida('p', { tipo: 'equipe', metaTipo: 'faturamento', metaNivelId: 'super', percentual: 1.5, ...x });
    const niveis = [{ id: 'meta', nome: 'Meta 1' }, { id: 'super', nome: 'Supermeta' }];
    expect(valorDaRegraTexto(r({}), { niveis })).toBe('1,5% da Meta 1');
    expect(valorDaRegraTexto(r({ percentualBase: 'alvo' }), { niveis })).toBe('1,5% da Supermeta');
    expect(valorDaRegraTexto(r({}))).toBe('1,5% da Meta');
    expect(valorDaRegraTexto(lida('f', { tipo: 'equipe', metaTipo: 'faturamento', fixoCentavos: 150000 }))).toBe('R$ 1.500');
  });

  it('a forma do prêmio na linha da conta', () => {
    expect(formaDoPremioTexto({ percentual: 1.5, baseNome: 'Meta' })).toBe('1,5% da Meta');
    expect(formaDoPremioTexto({ percentual: null })).toBeNull();
    expect(formaDoPremioTexto({})).toBeNull();
  });
});

describe('o prêmio da equipe', () => {
  const NIVEIS = [{ id: 'meta', nome: 'Meta' }, { id: 'super', nome: 'Supermeta' }];
  const premio = (x = {}) => ({ ...rascunhoDaRegra({ tipo: 'equipe' }), nome: 'Prêmio da Supermeta', metaTipo: 'faturamento', fixo: '2.500', ...x });

  it('o valor é obrigatório, o jeito de dividir vem proporcional, e o nível e as pessoas são conferidos', () => {
    expect(rascunhoDaRegra({ tipo: 'equipe' })).toMatchObject({ tipo: 'equipe', rateio: 'proporcional', metaNivelId: 'meta' });
    expect(problemaDaRegra(premio({ fixo: '' }))).toMatchObject({ field: 'fixo', message: 'Informe o valor do prêmio, em reais.' });
    expect(problemaDaRegra(premio({ fixo: '0' }))).toMatchObject({ field: 'fixo' });
    expect(problemaDaRegra(premio({ metaTipo: '' }))).toMatchObject({ field: 'metaTipo' });
    expect(problemaDaRegra(premio({ rateio: 'sorteio' }))).toMatchObject({ field: 'rateio' });
    expect(problemaDaRegra(premio({ metaNivelId: 'sumiu' }), { niveis: NIVEIS })).toMatchObject({ field: 'metaNivelId' });
    expect(problemaDaRegra(premio({ pessoasModo: 'escolher' }))).toMatchObject({ field: 'pessoas' });
    expect(problemaDaRegra(premio({ metaNivelId: 'super' }), { niveis: NIVEIS })).toBeNull();
  });

  it('grava o prêmio no fixo, sem percentual, com o rateio, o nível e as pessoas', () => {
    const g = regraParaGravar(premio({ metaNivelId: 'super', rateio: 'igual', percentual: '5', pessoasModo: 'escolher', pessoas: ['a'], tiposVenda: ['nova'] }));
    expect(Object.keys(g).sort()).toEqual(CHAVES);
    expect(g).toEqual({
      tipo: 'equipe', nome: 'Prêmio da Supermeta', fixoCentavos: 250000, percentual: null, tiposVenda: [], contratos: [], pessoas: ['a'],
      metaTipo: 'faturamento', metaPlanoId: null, metaNivelId: 'super', rateio: 'igual', percentualBase: null, origemPlanoId: null,
    });
    expect(regraParaGravar(rascunhoDaRegra(lida('p', g)))).toEqual(g);
    // O rateio estranho volta ao proporcional; os outros tipos têm rateio null.
    expect(lida('p', { ...g, rateio: 'x' }).rateio).toBe('proporcional');
    expect(lida('m', { tipo: 'meta', metaTipo: 'faturamento', fixoCentavos: 1, rateio: 'igual' }).rateio).toBeNull();
    expect(regraParaGravar(meta({ fixo: '1', rateio: 'igual' })).rateio).toBeNull();
  });

  it('os textos, as etiquetas, a ordem e o aviso sem a meta ou o nível', () => {
    const r = lida('p', { tipo: 'equipe', nome: 'Prêmio', metaTipo: 'faturamento', metaNivelId: 'super', fixoCentavos: 250000, rateio: 'proporcional' });
    expect(valorDaRegraTexto(r)).toBe('R$ 2.500');
    expect(subtituloDaRegra(r)).toBe('Prêmio da equipe');
    expect(filtrosDaRegraTexto(r, { planos, niveis: NIVEIS })).toEqual(['Faturamento', 'Supermeta', 'Proporcional ao que cada um fez']);
    expect(filtrosDaRegraTexto({ ...r, rateio: 'igual', pessoas: ['a'] }, { planos, usersList: users, niveis: NIVEIS })).toEqual(['Faturamento', 'Supermeta', 'Igual entre todos', 'Ana Souza']);
    expect(ordenarRegras([r, lida('m', { tipo: 'meta', nome: 'A' }), lida('v', { tipo: 'venda', nome: 'Z' })]).map((x) => x.tipo)).toEqual(['venda', 'meta', 'equipe']);
    expect(avisoDaRegraDeMeta(r, [], 'novembro', planos, NIVEIS)).toBe('Ainda não há meta de faturamento em novembro.');
    expect(avisoDaRegraDeMeta(r, [{ tipo: 'faturamento', alvo: 100, divisao: [] }], 'novembro', planos, NIVEIS)).toBe('A meta de faturamento de novembro não tem a Supermeta, então ninguém recebe.');
    // A meta sem divisão vale para o prêmio, que é pelo total da academia.
    expect(avisoDaRegraDeMeta(r, [{ tipo: 'faturamento', alvo: 100, divisao: [], niveis: { super: { alvo: 120, divisao: [] } } }], 'novembro', planos, NIVEIS)).toBeNull();
    expect(parteDaEquipeTexto({ metaTipo: 'faturamento', feito: 2144000, feitoEquipe: 5360000 })).toBe('40% do que a equipe vendeu');
    expect(parteDaEquipeTexto({ metaTipo: 'alunos', feito: 1, feitoEquipe: 4 })).toBe('25% dos alunos da equipe');
  });
});

describe('textos da lista', () => {
  it('o valor, o subtítulo e os filtros', () => {
    const a = lida('r1', { tipo: 'venda', nome: 'Renovação', fixoCentavos: 3000, percentual: 2, tiposVenda: ['renovacao'], contratos: ['p1', 'p2'] });
    expect(valorDaRegraTexto(a)).toBe('R$ 30 + 2%');
    expect(valorDaRegraTexto(lida('r', { tipo: 'venda', percentual: 5 }))).toBe('5%');
    expect(valorDaRegraTexto(lida('r', { tipo: 'venda', fixoCentavos: 3050 }))).toBe('R$ 30,50');
    expect(valorDaRegraTexto(lida('r', { tipo: 'meta', metaTipo: 'faturamento', fixoCentavos: 35000 }))).toBe('R$ 350');
    expect(valorDaRegraTexto(lida('r', { tipo: 'meta', metaTipo: 'faturamento', percentual: 2.5 }))).toBe('2,5% do que fez');
    expect(filtrosDaRegraTexto(a, { planos })).toEqual(['Renovação', 'Clube+ Start, Flex']);
    expect(filtrosDaRegraTexto(lida('r', { tipo: 'venda', percentual: 5, pessoas: ['b'] }), { planos, usersList: users })).toEqual(['Todos os tipos', 'Todos os contratos', 'Bruno Lima']);
    expect(filtrosDaRegraTexto(lida('r', { tipo: 'meta', metaTipo: 'vendas_contrato', metaPlanoId: 'p1', fixoCentavos: 1 }), { planos })).toEqual(['Vendas Clube+ Start', 'parte de cada um']);
    expect(subtituloDaRegra(a)).toBe('Por venda');
    expect(subtituloDaRegra(lida('r', { tipo: 'venda', origemPlanoId: 'p1' }))).toBe('Por venda · veio do contrato');
    expect(subtituloDaRegra(lida('r', { tipo: 'meta' }))).toBe('Por meta batida');
  });

  it('as regras por venda vêm antes das por meta, pelo nome', () => {
    const r = ordenarRegras([lida('1', { tipo: 'meta', nome: 'A' }), lida('2', { tipo: 'venda', nome: 'Zeta' }), lida('3', { tipo: 'venda', nome: 'Beta' })]);
    expect(r.map((x) => x.id)).toEqual(['3', '2', '1']);
  });
});

describe('regras que pegam a mesma venda', () => {
  const nova = lida('n', { tipo: 'venda', nome: 'Matrícula nova', percentual: 5, tiposVenda: ['nova'] });
  const start = lida('s', { tipo: 'venda', nome: 'Venda de Clube+ Start', fixoCentavos: 3000, contratos: ['p1'] });

  it('avisa com o exemplo da venda que as duas pegam', () => {
    expect(sobreposicoes([nova, start], planos)).toEqual([{
      ids: ['n', 's'],
      texto: '"Matrícula nova" e "Venda de Clube+ Start" pegam a mesma venda: uma matrícula nova de Clube+ Start paga R$ 30 + 5%.',
    }]);
    const todas = lida('t', { tipo: 'venda', nome: 'Toda venda', percentual: 1 });
    expect(sobreposicoes([todas, lida('u', { tipo: 'venda', nome: 'Outra', percentual: 2 })], planos)[0].texto)
      .toBe('"Toda venda" e "Outra" pegam a mesma venda: uma venda paga 3%.');
  });

  it('tipos, contratos ou pessoas sem nada em comum não avisam', () => {
    const renov = lida('r', { tipo: 'venda', nome: 'Renovação', percentual: 2, tiposVenda: ['renovacao'] });
    expect(sobreposicoes([nova, renov], planos)).toEqual([]);
    const flex = lida('f', { tipo: 'venda', nome: 'Flex', percentual: 2, contratos: ['p2'] });
    expect(sobreposicoes([start, flex], planos)).toEqual([]);
    const ana = lida('a', { tipo: 'venda', nome: 'Ana', percentual: 2, pessoas: ['a'] });
    const bruno = lida('b', { tipo: 'venda', nome: 'Bruno', percentual: 2, pessoas: ['b'] });
    expect(sobreposicoes([ana, bruno], planos)).toEqual([]);
  });

  it('o contrato que não gera comissão e a regra por meta não entram', () => {
    const c1 = lida('c1', { tipo: 'venda', nome: 'Cortesia 1', percentual: 2, contratos: ['p3'] });
    const c2 = lida('c2', { tipo: 'venda', nome: 'Cortesia 2', percentual: 2, contratos: ['p3'] });
    expect(sobreposicoes([c1, c2], planos)).toEqual([]);
    const m = lida('m', { tipo: 'meta', nome: 'Meta', metaTipo: 'faturamento', fixoCentavos: 100 });
    expect(sobreposicoes([nova, m], planos)).toEqual([]);
  });
});

describe('aviso da regra por meta', () => {
  const r = lida('m', { tipo: 'meta', metaTipo: 'faturamento', fixoCentavos: 35000 });
  it('sem a meta no mês, com a meta sem divisão e com a meta dividida', () => {
    expect(avisoDaRegraDeMeta(r, [], 'novembro', planos)).toBe('Ainda não há meta de faturamento em novembro.');
    expect(avisoDaRegraDeMeta(r, [{ tipo: 'faturamento', divisao: [] }], 'novembro', planos))
      .toBe('A meta de faturamento de novembro não está dividida entre os consultores, então ninguém recebe.');
    expect(avisoDaRegraDeMeta(r, [{ tipo: 'faturamento', divisao: [{ userId: 'a', alvo: 1 }] }], 'novembro', planos)).toBeNull();
    expect(avisoDaRegraDeMeta(r, null, 'novembro', planos)).toBeNull();
  });
  it('a meta de vendas de um contrato confere o contrato', () => {
    const v = lida('v', { tipo: 'meta', metaTipo: 'vendas_contrato', metaPlanoId: 'p1', fixoCentavos: 1 });
    expect(avisoDaRegraDeMeta(v, [{ tipo: 'vendas_contrato', planoId: 'p2', divisao: [] }], 'novembro', planos))
      .toBe('Ainda não há meta de vendas Clube+ Start em novembro.');
  });
});

describe('migração da comissão por venda dos contratos', () => {
  it('o contrato com valor vira a regra "Venda de <contrato>", e o sem valor não vira', () => {
    const r = regrasDaMigracao([
      { id: 'p1', name: 'Clube+ Start', comissaoPorVendaCentavos: 3000 },
      { id: 'p2', name: 'Flex', comissaoPorVendaCentavos: 0 },
      { id: 'p3', name: 'Cortesia', geraComissao: false, comissaoPorVendaCentavos: 1500 },
    ]);
    expect(r.map((x) => x.id)).toEqual(['contrato-p1', 'contrato-p3']);
    const { id, ...gravado } = r[0];
    expect(id).toBe('contrato-p1');
    expect(Object.keys(gravado).sort()).toEqual(CHAVES);
    expect(gravado).toEqual({
      tipo: 'venda', nome: 'Venda de Clube+ Start', fixoCentavos: 3000, percentual: null, tiposVenda: [],
      contratos: ['p1'], pessoas: [], metaTipo: null, metaPlanoId: null, metaNivelId: null, rateio: null, percentualBase: null, origemPlanoId: 'p1',
    });
    expect(regrasDaMigracao([{ id: 'p9', name: 'x'.repeat(100), comissaoPorVendaCentavos: 100 }])[0].nome).toHaveLength(80);
  });
});
