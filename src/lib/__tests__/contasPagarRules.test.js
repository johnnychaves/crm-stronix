// As contas a pagar (stronix_contas_pagar) moram no firestore.rules, publicado
// à mão. O teste chama as gravações de verdade com um Firestore falso e cobra:
//   1. as chaves gravadas são as do hasOnly e do hasAll de cada caminho;
//   2. os limites e as listas da regra são os do contas.js;
//   3. cada caminho pede a permissão dele, e ninguém apaga;
//   4. a conta que mudou em outra aba é recusada, sem gravar nada.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), n: 0, gravou: [], arquivos: [] }));
vi.mock('../firebase.js', () => ({
  appId: 'acad',
  storage: {},
  CONTAS_PAGAR_PATH: 'stronix_contas_pagar',
  PAGAR_RECORRENTES_PATH: 'stronix_pagar_recorrentes',
  FORNECEDORES_PATH: 'stronix_fornecedores',
  CONFIG_PATH: 'stronix_config',
  CONFIG_CONTAS_PAGAR_ID: 'contasPagar',
}));
vi.mock('firebase/storage', () => ({
  ref: (_s, path) => path,
  uploadBytes: async (path) => { m.arquivos.push(path); },
  deleteObject: async (path) => { m.arquivos = m.arquivos.filter((p) => p !== path); },
  getDownloadURL: async (path) => `https://storage/${path}`,
}));
vi.mock('firebase/firestore', () => {
  const aplicar = (ref, dados) => {
    const novo = { ...m.store.get(ref.id), ...dados };
    for (const k of Object.keys(novo)) if (novo[k] === 'APAGAR') delete novo[k];
    m.store.set(ref.id, novo);
    m.gravou.push({ id: ref.id, caminho: ref.path, dados });
  };
  return {
    collection: (_db, ...p) => ({ path: p.join('/') }),
    doc: (a, ...p) => (p.length ? { id: p[p.length - 1], path: p.slice(0, -1).join('/') } : { id: `novo${(m.n += 1)}`, path: a.path }),
    deleteField: () => 'APAGAR',
    serverTimestamp: () => 'SERVIDOR',
    setDoc: async (ref, dados) => aplicar(ref, dados),
    updateDoc: async (ref, dados) => aplicar(ref, dados),
    writeBatch: () => {
      const ops = [];
      return { set: (r, d) => ops.push([r, d]), commit: async () => ops.forEach(([r, d]) => aplicar(r, d)) };
    },
    runTransaction: async (_db, fn) => {
      const ops = [];
      const r = await fn({
        get: async (ref) => ({ exists: () => m.store.has(ref.id), data: () => m.store.get(ref.id) }),
        update: (ref, d) => ops.push([ref, d]),
        set: (ref, d) => ops.push([ref, d]),
      });
      ops.forEach(([ref, d]) => aplicar(ref, d));
      return r;
    },
  };
});

const w = await import('../contasPagar/contasWrites.js');
const anexos = await import('../contasPagar/anexosWrites.js');
const { ANEXOS_MAX, caminhoServe, EXTENSOES, NOME_DO_ARQUIVO_MAX, TAMANHO_MAX, TIPOS_DE_ANEXO } = await import('../contasPagar/anexos.js');
const cad = await import('../contasPagar/cadastrosWrites.js');
const { contaVazia, FORMAS_DE_PAGAR, LIMITES_DA_CONTA, VEZES_MIN } = await import('../contasPagar/contas.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const blocoDe = (caminho) => {
  const i = RULES.indexOf(`/${caminho}} {`);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
};
const BLOCO = blocoDe('stronix_contas_pagar/{contaId');
const funcao = (nome, bloco = BLOCO) => {
  const i = bloco.indexOf(`function ${nome}(`);
  return bloco.slice(i, bloco.indexOf('\n      }\n', i));
};
const allow = (acao, bloco = BLOCO) => bloco.slice(bloco.indexOf(`allow ${acao}:`)).split(';')[0];
const lista = (trecho, nome) => trecho.match(new RegExp(`\\.${nome}\\(\\[([^\\]]*)\\]\\)`))[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
const chaves = (o) => Object.keys(o).sort();

const db = {};
const appUser = { id: 'g1', name: 'Gestora' };
const HOJE = '2026-12-26';
const rascunho = (o) => ({ ...contaVazia({ vencimento: '2026-12-10' }), descricao: 'Luz', categoriaId: 'utilidades', valor: '100,00', ...o });
const lancar = async (o, mais) => w.lancarConta({ db, appUser, rascunho: rascunho(o), hoje: HOJE, ...mais });
const gravadas = (caminho) => m.gravou.filter((g) => g.caminho.endsWith(caminho));
const pagar = (contas, o) => w.pagarContas({ db, appUser, contas, pagoCentavos: 10000, forma: 'Pix', data: HOJE, hoje: HOJE, ...o });
const agora = (c) => ({ ...m.store.get(c.id), id: c.id });

beforeEach(() => { m.store.clear(); m.gravou.length = 0; });

describe('lançar', () => {
  it('grava exatamente as chaves da regra, na única e na parcelada', async () => {
    const regra = allow('create');
    expect(lista(regra, 'hasOnly')).toEqual(lista(regra, 'hasAll'));
    const [uma] = await lancar();
    const parcelas = await lancar({ repete: 'parcelas', vezes: '3', valor: '100,00', competencia: '2026-11' });
    for (const c of [uma, ...parcelas]) expect(chaves(m.store.get(c.id))).toEqual(lista(regra, 'hasOnly'));
    expect(m.store.get(uma.id)).toMatchObject({ status: 'aberto', origem: 'manual', parcela: null, grupoId: null, criadoEm: 'SERVIDOR', competencia: '2026-12' });
    expect(parcelas.map((c) => c.valorCentavos)).toEqual([3334, 3333, 3333]);
    expect(parcelas.map((c) => c.competencia)).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(new Set(parcelas.map((c) => c.grupoId)).size).toBe(1);
  });

  it('os limites da regra são os do código', () => {
    const campos = funcao('camposOk');
    expect(campos).toContain(`texto(d.descricao, ${LIMITES_DA_CONTA.descricao})`);
    expect(campos).toContain(`textoOuNada(d.fornecedorNome, ${LIMITES_DA_CONTA.fornecedor})`);
    expect(campos).toContain(`textoOuNada(d.codigoBarras, ${LIMITES_DA_CONTA.codigoBarras})`);
    expect(campos).toContain(`textoOuNada(d.pix, ${LIMITES_DA_CONTA.pix})`);
    expect(campos).toContain(`textoOuNada(d.obs, ${LIMITES_DA_CONTA.obs})`);
    expect(campos).toContain(`d.valorCentavos <= ${LIMITES_DA_CONTA.valorCentavos}`);
    expect(funcao('parcelaOk')).toContain(`d.parcela.de >= ${VEZES_MIN} && d.parcela.de <= ${LIMITES_DA_CONTA.vezes}`);
    expect(funcao('pagamentoOk')).toContain(`p.forma in [${FORMAS_DE_PAGAR.map((f) => `'${f}'`).join(', ')}]`);
    expect(funcao('contaCancelada')).toContain(`motivo, ${LIMITES_DA_CONTA.motivo})`);
    expect(funcao('estornoOk')).toContain(`e.motivo, ${LIMITES_DA_CONTA.motivo})`);
  });

  it('rascunho com problema não grava', async () => {
    await expect(lancar({ valor: '' })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.gravou).toEqual([]);
  });
});

describe('o que muda depois', () => {
  it('editar só mexe nas chaves da edição', async () => {
    const [c] = await lancar();
    m.gravou.length = 0;
    await w.editarConta({ db, appUser, conta: c, rascunho: rascunho({ valor: '120,00', obs: 'nova' }) });
    expect(chaves(m.gravou[0].dados)).toEqual(lista(funcao('contaEditada'), 'hasOnly'));
    expect(agora(c)).toMatchObject({ valorCentavos: 12000, obs: 'nova', status: 'aberto' });
  });

  it('pagar guarda o valor pago, os juros e quem pagou', async () => {
    const [c] = await lancar();
    m.gravou.length = 0;
    await pagar([c], { pagoCentavos: 10350 });
    const [{ dados }] = m.gravou;
    expect(chaves(dados)).toEqual(['pagamento', 'status']);
    expect(chaves(dados.pagamento)).toEqual(lista(funcao('pagamentoOk'), 'hasOnly'));
    expect(lista(funcao('pagamentoOk'), 'hasAll')).toEqual(lista(funcao('pagamentoOk'), 'hasOnly'));
    expect(dados.pagamento).toMatchObject({ valorCentavos: 10350, jurosCentavos: 350, descontoCentavos: 0, porId: 'g1', registradoEm: 'SERVIDOR' });
  });

  it('várias juntas pagam cada uma o próprio valor', async () => {
    const contas = await lancar({ repete: 'parcelas', vezes: '3' });
    await pagar(contas, { pagoCentavos: 999 });
    expect(contas.map((c) => agora(c).pagamento.valorCentavos)).toEqual([3334, 3333, 3333]);
  });

  it('desfazer volta a conta e guarda o pagamento inteiro', async () => {
    const [c] = await lancar();
    await pagar([c]);
    const pagamento = agora(c).pagamento;
    m.gravou.length = 0;
    await w.desfazerPagamento({ db, appUser, conta: agora(c), motivo: ' Paguei a errada ', agora: new Date('2026-12-26T12:00:00Z') });
    expect(chaves(m.gravou[0].dados)).toEqual(lista(funcao('pagamentoDesfeito'), 'hasOnly'));
    const d = agora(c);
    expect(d).toMatchObject({ status: 'aberto' });
    expect('pagamento' in d).toBe(false);
    expect(chaves(d.estornos[0])).toEqual(lista(funcao('estornoOk'), 'hasOnly'));
    expect(d.estornos[0]).toMatchObject({ motivo: 'Paguei a errada', pagamento });
  });

  it('cancelar leva as próximas em aberto e pula a que já foi paga', async () => {
    const [a, b, c] = await lancar({ repete: 'parcelas', vezes: '3' });
    await pagar([b]);
    m.gravou.length = 0;
    expect(await w.cancelarContas({ db, appUser, conta: a, proximas: [b, c], motivo: 'Lançada por engano' })).toBe(2);
    const regra = funcao('contaCancelada');
    for (const { dados } of m.gravou) {
      expect(chaves(dados)).toEqual(['cancelamento', 'status']);
      expect(chaves(dados.cancelamento)).toEqual(lista(regra, 'hasAll'));
    }
    expect([a, b, c].map((x) => agora(x).status)).toEqual(['cancelado', 'pago', 'cancelado']);
  });

  it('a conta que mudou em outra aba é recusada, sem gravar', async () => {
    const [c] = await lancar();
    await w.editarConta({ db, appUser, conta: c, rascunho: rascunho({ valor: '90,00' }) });
    m.gravou.length = 0;
    await expect(pagar([c])).rejects.toMatchObject({ code: 'mudou', message: w.CONTA_MUDOU });
    await pagar([agora(c)]);
    m.gravou.length = 0;
    await expect(pagar([agora(c)])).rejects.toMatchObject({ code: 'mudou' });
    await expect(w.cancelarContas({ db, appUser, conta: agora(c), motivo: 'x' })).rejects.toMatchObject({ code: 'mudou' });
    await expect(w.desfazerPagamento({ db, appUser, conta: agora(c), motivo: '  ' })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.gravou).toEqual([]);
  });
});

describe('os arquivos da conta', () => {
  const pdf = { name: 'boleto dezembro.pdf', type: 'application/pdf', size: 2048 };
  const anexar = (conta, arquivo = pdf, tipo = 'boleto') => anexos.anexarNaConta({ db, appUser, conta, arquivo, tipo, agora: 0 });
  beforeEach(() => { m.arquivos = []; });

  it('sobe para a pasta da conta e só mexe nos anexos, com as chaves da regra', async () => {
    const [conta] = await lancar();
    m.gravou = [];
    const item = await anexar(conta);
    expect(m.arquivos).toEqual([item.path]);
    expect(caminhoServe({ tenantId: 'acad', contaId: conta.id, path: item.path })).toBe(true);
    expect(m.gravou.map((g) => chaves(g.dados))).toEqual([['anexos']]);
    expect(chaves(item)).toEqual(lista(funcao('anexoOk'), 'hasOnly'));
    expect(chaves(item)).toEqual(lista(funcao('anexoOk'), 'hasAll'));
    await anexar(conta, { ...pdf, name: 'pago.png', type: 'image/png' }, 'comprovante');
    expect(m.store.get(conta.id).anexos.map((a) => a.tipo)).toEqual(['boleto', 'comprovante']);
    await anexos.tirarAnexo({ db, conta, anexo: item });
    expect(m.store.get(conta.id).anexos.map((a) => a.tipo)).toEqual(['comprovante']);
    expect(m.arquivos).toHaveLength(1);
  });

  it('a conta que foi cancelada ou que encheu no meio não deixa arquivo solto', async () => {
    const [conta] = await lancar();
    m.store.set(conta.id, { ...m.store.get(conta.id), status: 'cancelado' });
    await expect(anexar(conta)).rejects.toMatchObject({ code: 'invalido' });
    m.store.set(conta.id, { ...m.store.get(conta.id), status: 'aberto', anexos: Array.from({ length: ANEXOS_MAX }, (_, i) => ({ id: String(i) })) });
    await expect(anexar(conta)).rejects.toMatchObject({ code: 'invalido' });
    expect(m.arquivos).toEqual([]);
  });

  it('arquivo de outro tipo, vazio ou grande demais nem sobe', async () => {
    const [conta] = await lancar();
    for (const ruim of [null, { ...pdf, type: 'text/html' }, { ...pdf, type: '' }, { ...pdf, size: 0 }, { ...pdf, size: TAMANHO_MAX + 1 }]) {
      await expect(anexar(conta, ruim)).rejects.toMatchObject({ code: 'invalido' });
    }
    expect(m.arquivos).toEqual([]);
  });

  it('caminho de fora da pasta da conta não se abre nem se apaga', async () => {
    const [conta] = await lancar();
    const path = 'tenants/acad/pagar/outra/11111111-1111-1111-1111-111111111111.pdf';
    m.arquivos = [path];
    m.store.set(conta.id, { ...m.store.get(conta.id), anexos: [{ id: 'x', path }] });
    await expect(anexos.abrirAnexo({ conta, anexo: { id: 'x', path } })).rejects.toMatchObject({ code: 'invalido' });
    await anexos.tirarAnexo({ db, conta, anexo: { id: 'x', path } });
    expect(m.arquivos).toEqual([path]);
    expect(m.store.get(conta.id).anexos).toEqual([]);
  });

  it('os limites são os mesmos na tela, no Firestore e no Storage', () => {
    const regraStorage = readFileSync(fileURLToPath(new URL('../../../docs/superpowers/specs/2026-12-26-contas-a-pagar-storage.rules', import.meta.url)), 'utf8');
    const ok = funcao('anexoOk');
    expect(ok).toContain(`a.tamanho <= ${TAMANHO_MAX}`);
    expect(ok).toContain(`texto(a.nome, ${NOME_DO_ARQUIVO_MAX})`);
    expect(ok).toContain(`a.tipo in [${TIPOS_DE_ANEXO.map((t) => `'${t.id}'`).join(', ')}]`);
    expect(funcao('anexosOk')).toContain(`agora.size() <= ${ANEXOS_MAX}`);
    const tipos = `in [${Object.keys(EXTENSOES).map((t) => `'${t}'`).join(', ')}]`;
    expect(ok).toContain(`a.contentType ${tipos}`);
    expect(regraStorage).toContain(`request.resource.contentType ${tipos}`);
    expect(regraStorage).toContain(`request.resource.size <= ${TAMANHO_MAX / 1024 / 1024} * 1024 * 1024`);
    expect(regraStorage).not.toMatch(/allow (read|list|write|update)/);
  });
});

describe('a conta que se repete todo mês', () => {
  const MODELO = blocoDe('stronix_pagar_recorrentes/{modeloId');
  const todoMes = (o) => lancar({ repete: 'mensal', vencimento: '2026-12-31', ...o });
  const modeloGravado = () => { const { id } = gravadas('recorrentes')[0]; return { ...m.store.get(id), id }; };

  it('grava o modelo e os dois primeiros meses, com as chaves da regra e id fixo', async () => {
    const contas = await todoMes({ estimado: true });
    const modelo = modeloGravado();
    const regra = allow('create', MODELO);
    expect(chaves(modelo).filter((k) => k !== 'id')).toEqual(lista(regra, 'hasOnly'));
    expect(lista(regra, 'hasAll')).toEqual(lista(regra, 'hasOnly'));
    expect(modelo).toMatchObject({ dia: 31, inicio: '2026-12', geradoAte: '2027-01', ativo: true, estimado: true });
    expect(contas.map((c) => c.id)).toEqual([`rec-${modelo.id}-2026-12`, `rec-${modelo.id}-2027-01`]);
    for (const c of contas) expect(chaves(m.store.get(c.id))).toEqual(lista(allow('create'), 'hasOnly'));
    expect(contas[0]).toMatchObject({ origem: 'recorrencia', recorrenciaId: modelo.id, valorEstimado: true, competencia: '2026-12' });
    expect(funcao('origemOk')).toContain("contaId == 'rec-' + d.recorrenciaId + '-' + d.vencimento[0:7]");
  });

  it('pagar a de valor estimado grava o valor de verdade, sem juros nem desconto', async () => {
    const [c] = await todoMes({ estimado: true });
    m.gravou.length = 0;
    await pagar([agora(c)], { pagoCentavos: 13290 });
    expect(chaves(m.gravou[0].dados)).toEqual(lista(funcao('contaPaga'), 'hasOnly'));
    expect(agora(c)).toMatchObject({ valorCentavos: 13290, valorEstimado: false, pagamento: { valorCentavos: 13290, jurosCentavos: 0, descontoCentavos: 0 } });
  });

  it('a estimativa confirmada em outra aba recusa o pagamento antigo', async () => {
    const [c] = await todoMes({ estimado: true });
    const vista = agora(c);
    await w.editarConta({ db, appUser, conta: vista, rascunho: { ...rascunho({ vencimento: '2026-12-31' }), estimado: false } });
    expect(agora(c).valorEstimado).toBe(false);
    await expect(pagar([vista], { pagoCentavos: 13290 })).rejects.toMatchObject({ code: 'mudou' });
  });

  it('mudar o modelo não mexe no que já nasceu, e só toca as chaves da regra', async () => {
    const [c] = await todoMes();
    const modelo = modeloGravado();
    m.gravou.length = 0;
    const { rascunhoDoModelo } = await import('../contasPagar/recorrentes.js');
    await cad.editarModelo({ db, appUser, modelo, rascunho: { ...rascunhoDoModelo(modelo), valor: '150,00', dia: '5' }, hoje: HOJE });
    expect(m.gravou).toHaveLength(1);
    const permitidas = lista(allow('update', MODELO), 'hasOnly');
    for (const k of chaves(m.gravou[0].dados)) expect(permitidas).toContain(k);
    expect(m.store.get(modelo.id)).toMatchObject({ valorCentavos: 15000, dia: 5, inicio: '2026-12' });
    expect(agora(c)).toMatchObject({ valorCentavos: 10000, vencimento: '2026-12-31' });
  });

  it('ligar de novo pula os meses parados e lança do próximo vencimento em diante', async () => {
    await todoMes({ vencimento: '2026-12-10' });
    const modelo = modeloGravado();
    await cad.ligarModelo({ db, appUser, modelo, ativo: false, hoje: HOJE });
    m.gravou.length = 0;
    await cad.ligarModelo({ db, appUser, modelo, ativo: true, hoje: '2027-04-20' });
    expect(gravadas('contas_pagar').map((g) => g.dados.vencimento)).toEqual(['2027-05-10']);
    expect(m.store.get(modelo.id)).toMatchObject({ ativo: true, geradoAte: '2027-05' });
  });

  it('limites do modelo são os do código', () => {
    const f = funcao('modeloOk', MODELO);
    for (const [campo, max] of [['descricao', 'descricao'], ['fornecedorNome', 'fornecedor'], ['pix', 'pix'], ['obs', 'obs']]) expect(f).toContain(`texto(d.${campo}, ${LIMITES_DA_CONTA[max]})`);
    expect(f).toContain(`d.valorCentavos <= ${LIMITES_DA_CONTA.valorCentavos}`);
  });
});

describe('os fornecedores e as categorias', () => {
  const FORNECEDOR = blocoDe('stronix_fornecedores/{fornecedorId');

  it('o nome novo vira fornecedor no lançamento, e o de sempre é reaproveitado', async () => {
    const [c] = await lancar({ fornecedorNome: ' Imobiliária  Sul ', pix: 'sul@x.com' }, { fornecedores: [] });
    const [{ id, dados }] = gravadas('fornecedores');
    const regra = allow('create', FORNECEDOR);
    expect(chaves(dados)).toEqual(lista(regra, 'hasOnly'));
    expect(lista(regra, 'hasAll')).toEqual(lista(regra, 'hasOnly'));
    expect(dados).toMatchObject({ nome: 'Imobiliária Sul', pix: 'sul@x.com', categoriaId: 'utilidades', ativo: true });
    expect(agora(c)).toMatchObject({ fornecedorId: id, fornecedorNome: 'Imobiliária Sul' });
    m.gravou.length = 0;
    const [outra] = await lancar({ fornecedorNome: 'imobiliaria sul' }, { fornecedores: [{ id, nome: 'Imobiliária Sul' }] });
    expect(gravadas('fornecedores')).toEqual([]);
    expect(agora(outra)).toMatchObject({ fornecedorId: id, fornecedorNome: 'Imobiliária Sul' });
  });

  it('mudar o dia de uma comissão não faz da pessoa da equipe um fornecedor', async () => {
    const [c] = await lancar({ fornecedorNome: 'Ana Souza' });
    m.store.set(c.id, { ...m.store.get(c.id), origem: 'comissao' });
    m.gravou.length = 0;
    await w.editarConta({ db, appUser, conta: agora(c), rascunho: rascunho({ fornecedorNome: 'Ana Souza', vencimento: '2026-12-15' }), fornecedores: [] });
    expect(gravadas('fornecedores')).toEqual([]);
    expect(agora(c)).toMatchObject({ vencimento: '2026-12-15', fornecedorNome: 'Ana Souza', fornecedorId: null });
  });

  it('com a lista por ler, a conta fica só com o nome', async () => {
    const [c] = await lancar({ fornecedorNome: 'CEEE' });
    expect(gravadas('fornecedores')).toEqual([]);
    expect(agora(c)).toMatchObject({ fornecedorId: null, fornecedorNome: 'CEEE' });
  });

  it('salvar e desligar só mexem nas chaves da regra', async () => {
    const rasc = { nome: 'CEEE', documento: '', contato: '51 3333-0000', pix: '', categoriaId: 'utilidades' };
    await cad.salvarFornecedor({ db, appUser, rascunho: rasc, fornecedores: [] });
    const [{ id }] = m.gravou;
    m.gravou.length = 0;
    const f = { id, nome: 'CEEE', ativo: true };
    await cad.salvarFornecedor({ db, appUser, fornecedor: f, rascunho: { ...rasc, pix: 'x' }, fornecedores: [f] });
    await cad.ligarFornecedor({ db, appUser, fornecedor: f, ativo: false });
    const permitidas = lista(allow('update', FORNECEDOR), 'hasOnly');
    for (const { dados } of m.gravou) for (const k of chaves(dados)) expect(permitidas).toContain(k);
    await expect(cad.salvarFornecedor({ db, appUser, rascunho: { ...rasc, nome: 'ceee' }, fornecedores: [f] })).rejects.toMatchObject({ code: 'invalido' });
    const ok = funcao('fornecedorOk', FORNECEDOR);
    for (const [campo, max] of [['nome', 'fornecedor'], ['documento', 'documento'], ['contato', 'contato'], ['pix', 'pix'], ['categoriaId', 'categoria']]) expect(ok).toContain(`textoOuNada(d.${campo}, ${LIMITES_DA_CONTA[max]})`);
  });

  it('das categorias padrão só grava a que mudou, e uma tem de ficar ligada', async () => {
    const { categoriasDe } = await import('../contasPagar/contas.js');
    const lista0 = categoriasDe(null);
    const nova = lista0.map((c, i) => (i === 0 ? { ...c, ativa: false } : c)).concat({ id: 'cat-abc12345', nome: 'Eventos', dica: '', ativa: true });
    await cad.salvarCategorias({ db, appUser, categorias: nova });
    expect(m.store.get('contasPagar').categorias).toEqual([{ id: lista0[0].id, nome: lista0[0].nome, ativa: false }, { id: 'cat-abc12345', nome: 'Eventos', ativa: true }]);
    await expect(cad.salvarCategorias({ db, appUser, categorias: lista0.map((c) => ({ ...c, ativa: false })) })).rejects.toMatchObject({ code: 'invalido' });
    expect(cad.problemaDaCategoria('eventos', nova)).toContain('Já existe');
    expect(RULES).toContain("(id == 'contasPagar' && pode(appId, ['pagar.categorias']))");
  });

  it('ver é de quem vê, gravar é de quem lança, e ninguém apaga', () => {
    for (const bloco of [FORNECEDOR, blocoDe('stronix_pagar_recorrentes/{modeloId')]) {
      expect(allow('read', bloco)).toContain("pode(appId, ['pagar.ver']) && daAcademia()");
      for (const acao of ['create', 'update']) expect(allow(acao, bloco)).toContain("pode(appId, ['pagar.lancar']) && daAcademia()");
      expect(allow('delete', bloco)).toContain('if false');
      for (const t of ['inTenant(appId)', 'tenantActive(appId)', "hasModule(appId, 'faltosos')"]) expect(funcao('daAcademia', bloco)).toContain(t);
    }
  });
});

it('cada caminho pede a permissão dele, na academia e com o módulo', () => {
  for (const t of ['inTenant(appId)', 'tenantActive(appId)', "hasModule(appId, 'faltosos')"]) expect(funcao('daAcademia')).toContain(t);
  for (const acao of ['read', 'create', 'update']) expect(allow(acao)).toContain('daAcademia()');
  expect(allow('read')).toContain("pode(appId, ['pagar.ver'])");
  expect(allow('create')).toContain("pode(appId, ['pagar.lancar'])");
  expect(funcao('contaEditada')).toContain("pode(appId, ['pagar.lancar'])");
  expect(funcao('contaPaga')).toContain("pode(appId, ['pagar.pagar'])");
  expect(funcao('pagamentoDesfeito')).toContain("pode(appId, ['pagar.cancelar'])");
  expect(funcao('contaCancelada')).toContain("pode(appId, ['pagar.cancelar'])");
  expect(allow('delete')).toContain('if false');
});
