// A ordem, os textos e os destinos dos avisos do sino, do Início e do pop-up
// (lib/avisosTela.js). Pedido do Johnny em 24/12/2026: parcelas a vencer,
// vencidas, indicações e transferência de carteira primeiro.
import { describe, it, expect } from 'vitest';
import { bannersDosAvisos, gruposDosAvisos, resumoDasParcelas, tempoRelativo } from '../avisosTela.js';
import { buildNotificationFeed } from '../notifications.js';

const HOJE = '2026-12-24';
const NOW = new Date(2026, 11, 24, 12, 0);
const ha = (min) => new Date(NOW.getTime() - min * 60_000);
const T = 'acad';
const gestor = { id: 'g1', authUid: 'g1', role: 'admin', tenantModules: ['faltosos'] };
const consultor = { id: 'c1', authUid: 'c1', role: 'consultant' };
const parcela = (id, vencimento, valorCentavos = 10000) => ({ id, tituloId: id, nome: `Aluno ${id}`, rotulo: '2 de 10', valorCentavos, vencimento, href: `/acad/ficha/${id}/financeiro` });
const indicado = (id, min, extra) => ({ id, name: `Lead ${id}`, referralVia: 'link', referredByName: 'Maria', consultantId: 'c1', createdAt: ha(min), ...extra });
const passado = (id, min, extra) => ({ id, name: `Lead ${id}`, consultantId: 'c1', consultantChangedAt: ha(min), consultantChangedByName: 'Bruno', consultantChangedByAuthUid: 'x', ...extra });
const feedDe = (extra) => buildNotificationFeed({ appUser: gestor, now: NOW, ...extra });
const grupos = (extra, appUser = gestor) => gruposDosAvisos(feedDe({ appUser, ...extra }), { appUser, tenantId: T, hoje: HOJE });

describe('a ordem dos avisos', () => {
  it('parcelas a vencer, vencidas, indicações, transferências e o resto', () => {
    const g = grupos({
      appUser: consultor,
      aVencer: [parcela('a', HOJE)], parcelas: [parcela('b', '2026-12-20')],
      leads: [indicado('l1', 10)], handoffLeads: [passado('l2', 10)],
      aniversarios: [{ id: 'aniver:l3:2026', nome: 'João', href: '/acad/ficha/l3' }],
    }, consultor);
    expect(g.map((x) => x.id)).toEqual(['parcelas', 'indicacoes', 'transferencias', 'outros']);
    expect(g[0].itens.map((x) => x.tipo)).toEqual(['a-vencer', 'vencida']);
  });

  it('grupo sem aviso não aparece', () => {
    expect(grupos({})).toEqual([]);
  });
});

describe('as pilhas de parcelas', () => {
  it('a vencer diz quantas são hoje e leva ao A receber da janela', () => {
    const [{ itens: [p] }] = grupos({ aVencer: [parcela('a', HOJE), parcela('b', '2026-12-25'), parcela('c', '2026-12-27', 5050)] });
    expect(p.titulo).toBe('3 parcelas a vencer');
    expect(p.texto.replace(/\s/g, ' ')).toBe('1 hoje e 2 até 27/12 · R$ 250,50');
    expect(p.href).toBe('/acad/financeiro/a-receber?de=2026-12-24&ate=2026-12-27');
    expect(p.itens.map((i) => i.detalhe)).toEqual(['2 de 10, vence hoje', '2 de 10, vence amanhã', '2 de 10, vence em 27/12']);
  });

  it('a vencida leva ao Financeiro, e a do ano passado mostra o ano', () => {
    const [{ itens: [p] }] = grupos({ parcelas: [parcela('a', '2025-12-20')] });
    expect(p.titulo).toBe('1 parcela vencida');
    expect(p.href).toBe('/acad/financeiro');
    expect(p.itens[0].detalhe).toBe('2 de 10, venceu em 20/12/2025');
  });

  it('quem não abre o Financeiro não ganha link para ele', () => {
    const semTela = { ...consultor, acesso: { permissoes: ['tela.clientes'], atende: true } };
    const [{ itens: [uma] }] = grupos({ parcelas: [parcela('a', '2026-12-20')] }, semTela);
    expect(uma.href).toBe('/acad/ficha/a/financeiro');
    const [{ itens: [duas] }] = grupos({ parcelas: [parcela('a', '2026-12-20'), parcela('b', '2026-12-20')] }, semTela);
    expect(duas.href).toBeNull();
  });
});

describe('o link da pilha para quem não é gestor', () => {
  // O aviso conta só as parcelas do consultor, e o Financeiro abria com a academia toda.
  it('leva o filtro da pessoa, menos com "Só os dele", que a tela já filtra', () => {
    const dados = { aVencer: [parcela('a', HOJE)], parcelas: [parcela('b', '2026-12-20')] };
    const [{ itens }] = grupos(dados, { ...consultor, tenantModules: ['faltosos'] });
    expect(itens.map((p) => p.href)).toEqual(['/acad/financeiro/a-receber?de=2026-12-24&ate=2026-12-27&resp=c1', '/acad/financeiro?resp=c1']);
    const soOsDele = { ...consultor, tenantModules: ['faltosos'], acesso: { permissoes: ['tela.financeiro'], alcance: { financeiro: 'meu' }, atende: true } };
    const [{ itens: dele }] = grupos(dados, soOsDele);
    expect(dele.map((p) => p.href)).toEqual(['/acad/financeiro/a-receber?de=2026-12-24&ate=2026-12-27', '/acad/financeiro']);
  });
});

describe('a transferência de carteira', () => {
  const lote = { id: 'tr1', total: 12 };
  it('uma pessoa leva à ficha; o lote vira uma linha com os nomes', () => {
    const [g] = grupos({ handoffLeads: [passado('u', 5), passado('v', 9, { consultantChangedLote: lote }), passado('w', 9, { consultantChangedLote: lote, lifecycleBucket: 'cliente' })] }, consultor);
    expect(g.itens[0]).toMatchObject({ titulo: 'Lead u passou para você', texto: 'Passado por Bruno', leadId: 'u' });
    expect(g.itens[1]).toMatchObject({ titulo: '12 pessoas na sua carteira', texto: 'Passadas por Bruno', total: 12 });
    expect(g.itens[1].itens.map((i) => i.detalhe)).toEqual(['Lead', 'Aluno']);
  });
});

describe('o pop-up', () => {
  const desde = ha(30).getTime();
  const banners = (extra, resto) => bannersDosAvisos({ feed: feedDe({ appUser: consultor, ...extra }), desde, ...resto });

  it('mostra o que chegou depois de abrir, do mais antigo para o mais novo', () => {
    const b = banners({ leads: [indicado('novo', 2, { modalidade: 'Pilates' }), indicado('velho', 120)], handoffLeads: [passado('p', 8)] });
    expect(b.map((x) => x.key)).toEqual([`h-p-${ha(8).getTime()}`, 'r-novo']);
    expect(b[0].texto).toBe('Bruno passou Lead p para você.');
    expect(b[1]).toMatchObject({ titulo: 'Nova indicação', texto: 'Maria indicou Lead novo, para Pilates.', leadId: 'novo' });
  });

  it('não repete o que já saiu da tela nem o que já foi lido', () => {
    const leads = [indicado('a', 2)];
    expect(banners({ leads }, { fechados: new Set(['r-a']) })).toEqual([]);
    expect(banners({ leads, lastSeenReferralsAt: NOW.getTime() })).toEqual([]);
  });

  it('três ou mais viram um aviso só', () => {
    const b = banners({ leads: ['a', 'b', 'c'].map((id) => indicado(id, 2)) });
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ titulo: '3 novas indicações', leadId: null, chaves: ['r-a', 'r-b', 'r-c'] });
  });

  it('o grupo que cresce é o mesmo aviso, e o que chega depois de ele sair é outro', () => {
    const leads = ['a', 'b', 'c', 'd'].map((id, i) => indicado(id, 9 - i));
    const [tres] = banners({ leads: leads.slice(0, 3) });
    const [quatro] = banners({ leads });
    expect(quatro.key).toBe(tres.key);
    const novos = ['e', 'f'].map((id) => indicado(id, 1));
    const [depois] = banners({ leads: [...leads, ...novos] }, { fechados: new Set(tres.chaves) });
    expect(depois).toMatchObject({ titulo: '3 novas indicações' });
    expect(depois.key).not.toBe(tres.key);
  });

  it('o mesmo lead que passa de novo é aviso novo; o lote não repete enquanto chega', () => {
    const [antes] = banners({ handoffLeads: [passado('p', 8)] });
    const fechados = new Set(antes.chaves);
    expect(banners({ handoffLeads: [passado('p', 8)] }, { fechados })).toEqual([]);
    expect(banners({ handoffLeads: [passado('p', 1)] }, { fechados })).toHaveLength(1);
    const lote = { consultantChangedLote: { id: 't', total: 40 } };
    const [doLote] = banners({ handoffLeads: [passado('a', 3, lote)] });
    expect(banners({ handoffLeads: [passado('a', 3, lote), passado('b', 1, lote)] }, { fechados: new Set(doLote.chaves) })).toEqual([]);
  });

  it('a transferência em lote diz quantas pessoas são', () => {
    const [b] = banners({ handoffLeads: [passado('a', 1, { consultantChangedLote: { id: 't', total: 40 } })] });
    expect(b.texto).toBe('Bruno passou 40 pessoas para você.');
  });
});

describe('o resumo das parcelas', () => {
  const resumo = (x) => { const r = resumoDasParcelas({ hoje: HOJE, ...x }); return r && { ...r, texto: r.texto.replace(/\s/g, ' ') }; };
  it('fala das de hoje e conta as vencidas; sem elas, das próximas; depois, das vencidas', () => {
    const vencida = parcela('v', '2026-12-01');
    expect(resumo({ aVencer: [parcela('a', HOJE), parcela('b', '2026-12-26')], parcelas: [vencida] }))
      .toEqual({ tipo: 'a-vencer', titulo: '1 parcela vence hoje', texto: 'R$ 100,00 para receber. 1 outra já venceu.' });
    expect(resumo({ aVencer: [parcela('b', '2026-12-26')] }).titulo).toBe('1 parcela vence até 27/12');
    expect(resumo({ parcelas: [vencida] })).toMatchObject({ tipo: 'vencida', titulo: '1 parcela vencida' });
    expect(resumo({})).toBeNull();
  });
});

describe('tempoRelativo', () => {
  it('conta por dia do calendário', () => {
    expect([ha(0), ha(5), ha(180), ha(60 * 13), ha(60 * 24 * 3)].map((d) => tempoRelativo(d, NOW))).toEqual(['agora', 'há 5 min', 'há 3 h', 'ontem', 'há 3 dias']);
  });
});

describe('as contas a pagar no sino', () => {
  const conta = (id, nome, vencimento, valorCentavos = 10000, rotulo = '') => ({ id: `pagar-hoje:${id}`, contaId: id, nome, rotulo, valorCentavos, vencimento, href: `/acad/financeiro/contas-a-pagar?vence=${vencimento}` });
  const limpo = (t) => t.replace(/\s/g, ' ');

  it('uma conta diz o nome dela; várias viram uma linha só, depois das transferências', () => {
    const g = grupos({
      contasAtrasadas: [conta('a', 'Aluguel', '2026-12-20', 1200000)],
      contasDeHoje: [conta('l', 'Luz', HOJE, 84000), conta('e', 'Esteira', HOJE, 50000, '2 de 3')],
      parcelas: [parcela('b', '2026-12-20')],
      aniversarios: [{ id: 'aniver:l3:2026', nome: 'João', href: '/acad/ficha/l3' }],
    });
    expect(g.map((x) => x.id)).toEqual(['parcelas', 'contas', 'outros']);
    const [atrasada, deHoje] = g[1].itens;
    expect([atrasada.titulo, limpo(atrasada.texto)]).toEqual(['Conta atrasada: Aluguel', 'R$ 12.000,00 para pagar']);
    expect([deHoje.titulo, limpo(deHoje.texto)]).toEqual(['2 contas vencem hoje', 'R$ 1.340,00 para pagar']);
    expect(deHoje.itens.map((i) => i.detalhe)).toEqual(['Vence hoje', '2 de 3, vence hoje']);
    expect(deHoje.href).toMatch(/^\/acad\/financeiro\/contas-a-pagar/);
  });
});
