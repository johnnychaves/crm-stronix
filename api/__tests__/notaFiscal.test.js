import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A emissão das notas inteira, com o Firestore trocado pelo banco em memória da
// catraca e a Focus trocada por um fetch falso, que responde como a
// documentação dela (lida em 22/12/2026). Nada aqui fala com a Focus.
const ctx = vi.hoisted(() => ({ banco: null, auth: null, quem: null, limite: true, erros: [] }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  // O Firestore não deixa duas transações mexerem no mesmo documento ao mesmo
  // tempo, e o banco falso não imita isso: aqui elas andam uma por vez.
  let fila = Promise.resolve();
  const adminDb = {
    ...ctx.banco.adminDb,
    runTransaction: (fn) => {
      const vez = fila.then(() => ctx.banco.adminDb.runTransaction(fn));
      fila = vez.catch(() => {});
      return vez;
    },
  };
  return { adminDb, admin: ctx.banco.admin, adminAuth: {}, verifyRequest: async () => ctx.auth };
});
vi.mock('../_sentry.js', () => ({ captureError: async (e) => { ctx.erros.push(e.message); } }));
vi.mock('../_perfis.js', () => ({ podeNoServidor: async () => ctx.quem }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => ({ ok: ctx.limite }) }));

const { handleNotaAviso, handleNotaFiscal, handleNotasHora, NOTA_MSG } = await import('../_notaFiscal.js');
const { CHAVES_DA_NOTA } = await import('../../src/lib/notaFiscal/notas.js');

const ACAD = 'academia-teste';
const BASE = `artifacts/${ACAD}/public/data`;
const CPF = '52998224725';
const HOMOLOGACAO = 'https://homologacao.focusnfe.com.br';
const PRODUCAO = 'https://api.focusnfe.com.br';
const AGORA = new Date('2026-12-22T15:00:00Z'); // 12h em Brasília
const MIN = 60 * 1000;

const GESTOR = { pode: true, gestor: true, membro: { id: 'g1', role: 'admin', name: 'Ana Gestora' } };
const CONSULTOR = { pode: true, gestor: false, membro: { id: 'c1', role: 'consultor', name: 'Bruno' } };

// --- A Focus falsa: guarda as notas por referência. ---
let focus;
function criarFocus() {
  const f = { notas: new Map(), pedidos: [], hooks: [], emails: [], aoEmitir: null, aoConsultar: null, aoCancelar: null, ceps: [], aoCep: null, xmls: [], aoXml: null };
  const resp = (status, corpo) => ({ status, json: async () => { if (corpo === undefined) throw new Error('sem json'); return corpo; } });
  vi.stubGlobal('fetch', async (url, o) => {
    const u = new URL(url);
    // O CEP, no emissor e no ViaCEP, e o XML ficam em listas próprias.
    if (u.pathname.startsWith('/v2/ceps/') || u.hostname === 'viacep.com.br') {
      const onde = u.hostname === 'viacep.com.br' ? 'viacep' : 'focus';
      f.ceps.push(`${onde}:${/\d{8}/.exec(u.pathname)[0]}`);
      const r = f.aoCep?.(onde);
      if (r instanceof Error) throw r;
      return resp(...(r || [200, { codigo_ibge: '4314902' }]));
    }
    if (u.pathname.endsWith('.xml')) {
      f.xmls.push({ url, auth: o.headers.authorization });
      const r = { status: 200, xml: `<NFSe>${u.pathname}</NFSe>`, ...f.aoXml?.(u) };
      return { status: r.status, headers: new Headers(r.location ? { location: r.location } : {}), text: async () => r.xml };
    }
    const corpo = o.body ? JSON.parse(o.body) : null;
    f.pedidos.push({ metodo: o.method, servidor: u.origin, caminho: u.pathname.replace('/v2', ''), corpo, auth: o.headers.authorization });
    const caminho = u.pathname.replace('/v2', '');
    if (caminho === '/hooks') {
      if (o.method === 'POST') { f.hooks.push(corpo); return resp(200, { id: 'h1' }); }
      return resp(200, f.hooks);
    }
    if (o.method === 'POST' && caminho === '/nfsen') {
      const ref = u.searchParams.get('ref');
      const r = f.aoEmitir?.(ref, corpo);
      if (r instanceof Error) throw r;
      if (r) return resp(...r);
      f.notas.set(ref, { status: 'processando_autorizacao', ref });
      return resp(202, f.notas.get(ref));
    }
    if (caminho.endsWith('/email')) { f.emails.push(corpo.emails); return resp(200, {}); }
    const ref = caminho.split('/').at(-1);
    if (o.method === 'DELETE') {
      const r = f.aoCancelar?.(ref, corpo);
      if (r instanceof Error) throw r;
      if (r) return resp(...r);
      f.notas.set(ref, { ...f.notas.get(ref), status: 'cancelado' });
      return resp(200, { status: 'cancelado' });
    }
    const r = f.aoConsultar?.(ref);
    if (r instanceof Error) throw r;
    if (r) return resp(...r);
    return f.notas.has(ref) ? resp(200, f.notas.get(ref)) : resp(404, { codigo: 'nao_encontrado', mensagem: 'Nota não encontrada' });
  });
  f.autorizar = (ref, numero = '101') => f.notas.set(ref, {
    ref, status: 'autorizado', numero, codigo_verificacao: 'XYZ', url: `https://nfse.gov/${numero}`, url_danfse: `https://focus/${numero}.pdf`, caminho_xml_nota_fiscal: `/arquivos/${numero}.xml`,
  });
  f.emissoes = () => f.pedidos.filter((p) => p.metodo === 'POST' && p.caminho === '/nfsen');
  return f;
}

// --- Atalhos ---
function resposta() {
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; }, setHeader() {} };
  return { saida, res };
}
async function hora() {
  const { saida, res } = resposta();
  await handleNotasHora({ method: 'GET', headers: { authorization: 'Bearer segredo-do-cron' }, query: { acao: 'notas-hora' } }, res);
  return saida;
}
async function chamar(action, corpo = {}) {
  const { saida, res } = resposta();
  await handleNotaFiscal({ method: 'POST', headers: {}, body: { action, ...corpo } }, res);
  return saida;
}
async function aviso(corpo, segredo = 'segredo-do-aviso') {
  const { saida, res } = resposta();
  await handleNotaAviso({ method: 'POST', headers: { 'x-nota-segredo': segredo }, query: { acao: 'nota-aviso' }, body: corpo }, res);
  return saida;
}
const nota = (id) => ctx.banco.ler(`${BASE}/stronix_notas/${id}`);
const notas = () => ctx.banco.listar(`${BASE}/stronix_notas`).map((k) => ctx.banco.ler(k));
const passar = (ms) => vi.setSystemTime(new Date(Date.now() + ms));

function comprovante(id, extra = {}) {
  const c = {
    tenantId: ACAD, leadId: 'lead1', contratoId: 'c1', status: 'valido', aluno: 'Ana Souza', plano: 'Plano Anual',
    itens: [{ tituloId: 't1', rotulo: '1/1', valorCentavos: 19990 }], tituloIds: ['t1'],
    forma: 'Pix', vezesCartao: null, data: '2026-12-22', donoAuthUid: 'uid-c1', criadoEm: new Date(Date.now() - MIN), ...extra,
  };
  ctx.banco.semear(`${BASE}/stronix_comprovantes/${id}`, c);
  return c;
}
const desfazer = (id) => {
  const c = ctx.banco.ler(`${BASE}/stronix_comprovantes/${id}`);
  ctx.banco.semear(`${BASE}/stronix_comprovantes/${id}`, {
    ...c, status: 'cancelado', cancelamento: { motivo: 'valor errado', porId: 'g1', porNome: 'Ana Gestora', em: new Date() },
  });
};
const configurar = (nf = {}) => ctx.banco.semear(`${BASE}/stronix_config/financeiro`, {
  notaFiscal: { ligada: true, desde: '2026-12-01', cnpj: '11222333000181', inscricaoMunicipal: '27614921', codigoTributacao: '060401', codigoNbs: '126023000', ...nf },
});
const ENDERECO = { cep: '90010-150', street: 'Rua dos Andradas', number: '100', complement: 'ap 12', neighborhood: 'Centro Histórico', city: 'Porto Alegre', state: 'RS' };
const lead = (extra = {}) => ctx.banco.semear(`${BASE}/stronix_leads/lead1`, { name: 'Ana Souza', cpf: CPF, email: 'ana@exemplo.com', whatsapp: '(51) 99999-8888', address: ENDERECO, ...extra });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: AGORA });
  ctx.banco.limpar();
  ctx.erros = [];
  ctx.limite = true;
  ctx.auth = { uid: 'uid-g1', tenantId: ACAD };
  ctx.quem = GESTOR;
  focus = criarFocus();
  vi.stubEnv('CRON_SECRET', 'segredo-do-cron');
  vi.stubEnv('FOCUS_NFE_TOKEN', 'token-falso');
  vi.stubEnv('FOCUS_NFE_AMBIENTE', 'producao');
  vi.stubEnv('FOCUS_NFE_ACADEMIA', ACAD);
  vi.stubEnv('FOCUS_NFE_AVISO_SEGREDO', 'segredo-do-aviso');
  ctx.banco.semear(`tenants/${ACAD}`, { status: 'active', modules: ['faltosos'] });
  configurar();
  lead();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('a tarefa de hora em hora', () => {
  it('confere o segredo e, sem emissor, não faz nada', async () => {
    const { saida, res } = resposta();
    await handleNotasHora({ headers: { authorization: 'Bearer errado' } }, res);
    expect(saida.status).toBe(401);
    vi.stubEnv('FOCUS_NFE_TOKEN', '');
    comprovante('cmp1');
    expect((await hora()).corpo).toEqual({ ok: true, desligada: true });
    expect(notas()).toHaveLength(0);
    vi.stubEnv('CRON_SECRET', '');
    expect((await hora()).status).toBe(503);
  });

  it('Pix: cria, manda e, quando a prefeitura responde, guarda número, PDF e XML', async () => {
    comprovante('cmp1');
    expect((await hora()).corpo.falhas).toEqual([]);
    expect(nota('cmp1_1')).toMatchObject({ status: 'processando', tentativas: 1, valorCentavos: 19990, tomador: { nome: 'Ana Souza', papel: 'aluno', cpfFinal: '4725' }, emissor: { ref: 'cmp1p1', ambiente: 'producao' } });
    expect(Object.keys(nota('cmp1_1')).sort()).toEqual([...CHAVES_DA_NOTA].sort());
    expect(JSON.stringify(nota('cmp1_1'))).not.toContain(CPF);
    const [p] = focus.emissoes();
    expect(p.servidor).toBe(PRODUCAO);
    expect(p.auth).toBe(`Basic ${Buffer.from('token-falso:').toString('base64')}`);
    expect(p.corpo).toMatchObject({ cpf_tomador: CPF, valor_servico: 199.9, data_competencia: '2026-12-22' });

    focus.autorizar('cmp1p1');
    passar(60 * MIN);
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'autorizada', emissor: { numero: '101', pdfUrl: 'https://focus/101.pdf', xmlUrl: `${PRODUCAO}/arquivos/101.xml` } });
    expect(focus.emissoes()).toHaveLength(1);
  });

  it('parcela importada da Next Fit: recebida, não cria nota', async () => {
    ctx.banco.semear(`${BASE}/stronix_titulos/nf-1`, { origem: 'nextfit' });
    comprovante('cmp1', { itens: [{ tituloId: 'nf-1', rotulo: '3/12', valorCentavos: 19990 }], tituloIds: ['nf-1'] });
    expect((await hora()).corpo.falhas).toEqual([]);
    expect(notas()).toHaveLength(0);
    expect(focus.emissoes()).toHaveLength(0);
  });

  it('rodar de novo não repete nota, nem com duas rodadas ao mesmo tempo', async () => {
    comprovante('cmp1');
    await Promise.all([hora(), hora()]);
    await hora();
    expect(notas()).toHaveLength(1);
    expect(focus.emissoes()).toHaveLength(1);
  });

  it('cartão em 10x: dez notas, nada sai hoje, e cada uma sai no dia do repasse', async () => {
    comprovante('cmp1', { forma: 'Cartão de crédito', vezesCartao: 10, itens: [{ tituloId: 't1', rotulo: '1/1', valorCentavos: 120000 }] });
    await hora();
    expect(notas()).toHaveLength(10);
    expect(notas().every((n) => n.status === 'agendada')).toBe(true);
    expect(focus.emissoes()).toHaveLength(0);
    vi.setSystemTime(new Date('2027-01-21T15:00:00Z'));
    await hora();
    expect(focus.emissoes().map((p) => p.corpo.valor_servico)).toEqual([120]);
    expect(nota('cmp1_1').status).toBe('processando');
    expect(nota('cmp1_2').status).toBe('agendada');
  });

  it('sem CPF a nota para com o motivo, e sai sozinha quando o cadastro é completado', async () => {
    lead({ cpf: '' });
    comprovante('cmp1');
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'erro', erro: { tipo: 'cadastro', mensagem: 'Falta o CPF do aluno.' } });
    expect(focus.emissoes()).toHaveLength(0);
    lead();
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'processando', erro: null });
  });

  it('o endereço e o telefone vão na nota, com o município pelo CEP procurado uma vez só', async () => {
    comprovante('cmp1');
    comprovante('cmp2');
    await hora();
    expect(focus.emissoes()).toHaveLength(2);
    expect(focus.emissoes()[0].corpo).toMatchObject({
      codigo_municipio_tomador: 4314902, cep_tomador: '90010150', logradouro_tomador: 'Rua dos Andradas', numero_tomador: '100',
      complemento_tomador: 'ap 12', bairro_tomador: 'Centro Histórico', telefone_tomador: '51999998888',
    });
    comprovante('cmp3');
    const antes = focus.ceps.length;
    await hora();
    expect(focus.emissoes()).toHaveLength(3);
    expect(focus.ceps).toHaveLength(antes);
    // Nada do endereço fica no documento da nota.
    expect(JSON.stringify(nota('cmp1_1'))).not.toMatch(/Andradas|90010/);
  });

  it('sem o endereço completo a nota espera e diz o que falta', async () => {
    lead({ address: { cep: '90010-150', street: 'Rua dos Andradas', number: '', neighborhood: '' } });
    comprovante('cmp1');
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'erro', erro: { tipo: 'cadastro', mensagem: 'Falta no endereço do aluno: número e bairro.' } });
    expect(focus.ceps).toHaveLength(0);
    lead();
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'processando', erro: null });
  });

  it('CEP que o emissor não tem é procurado no ViaCEP; a recusa ali não para a rodada', async () => {
    focus.aoCep = (onde) => (onde === 'focus' ? [403, { codigo: 'permissao_negada' }] : [200, { ibge: '4304606' }]);
    comprovante('cmp1');
    await hora();
    expect(focus.ceps).toEqual(['focus:90010150', 'viacep:90010150']);
    expect(focus.emissoes()[0].corpo.codigo_municipio_tomador).toBe(4304606);
  });

  it('CEP que não existe pede o cadastro, e só tenta de novo quando ele muda', async () => {
    focus.aoCep = (onde) => (onde === 'focus' ? [404, { codigo: 'nao_encontrado' }] : [200, { erro: 'true' }]);
    comprovante('cmp1');
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'erro', erro: { tipo: 'cadastro', mensagem: 'O CEP 90010-150 do aluno não existe. Corrija no cadastro.' } });
    const antes = focus.ceps.length;
    await hora();
    expect(focus.ceps).toHaveLength(antes);
    focus.aoCep = null;
    lead({ address: { ...ENDERECO, cep: '90010-160' } });
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'processando', erro: null });
  });

  it('ninguém respondeu o CEP: a nota fica na fila e vai na hora seguinte', async () => {
    focus.aoCep = () => new Error('caiu');
    comprovante('cmp1');
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'pendente', tentativas: 0 });
    focus.aoCep = null;
    await hora();
    expect(nota('cmp1_1').status).toBe('processando');
  });

  it('envio sem resposta não vira segunda nota: confere antes e só reenvia se o emissor não tem', async () => {
    comprovante('cmp1');
    // O emissor recebeu, mas a resposta se perdeu.
    focus.aoEmitir = (ref) => { focus.notas.set(ref, { status: 'processando_autorizacao' }); return new Error('caiu'); };
    await hora();
    expect(nota('cmp1_1').status).toBe('processando');
    focus.autorizar('cmp1p1');
    passar(60 * MIN);
    await hora();
    expect(nota('cmp1_1').status).toBe('autorizada');
    expect(focus.emissoes()).toHaveLength(1);
  });

  it('o emissor que nunca recebeu ganha a nota de novo, com a mesma referência, até desistir', async () => {
    comprovante('cmp1');
    focus.aoEmitir = () => new Error('caiu');
    for (let i = 0; i < 7; i += 1) { await hora(); passar(60 * MIN); }
    expect(new Set(focus.pedidos.filter((p) => p.metodo === 'GET').map((p) => p.caminho))).toEqual(new Set(['/nfsen/cmp1p1']));
    expect(focus.emissoes()).toHaveLength(5);
    expect(nota('cmp1_1')).toMatchObject({ status: 'erro', erro: { tipo: 'conexao' } });
  });

  it('a recusa dos dados vira erro com a mensagem; a de referência repetida não', async () => {
    comprovante('cmp1');
    focus.aoEmitir = () => [422, { codigo: 'requisicao_invalida', mensagem: 'Código de tributação inválido' }];
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'erro', erro: { tipo: 'dados', codigo: 'requisicao_invalida', mensagem: 'Código de tributação inválido' } });

    comprovante('cmp2');
    focus.autorizar('cmp2p1', '102');
    focus.aoEmitir = () => [422, { codigo: 'already_processed', mensagem: 'A nota já foi autorizada' }];
    await hora();
    expect(nota('cmp2_1')).toMatchObject({ status: 'autorizada', emissor: { numero: '102' } });
  });

  it('a prefeitura recusa: a nota diz por quê', async () => {
    comprovante('cmp1');
    await hora();
    focus.notas.set('cmp1p1', { status: 'erro_autorizacao', erros: [{ codigo: 'E1', mensagem: 'Tomador inválido.' }] });
    passar(60 * MIN);
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'erro', erro: { tipo: 'prefeitura', codigo: 'E1', mensagem: 'Tomador inválido.' } });
  });

  // O ensaio de 24/12/2026: a prefeitura não registrou a academia no cadastro
  // nacional, e a nota com a inscrição municipal era recusada (E0120).
  describe('a inscrição municipal que a prefeitura não registrou', () => {
    const E0120 = { codigo: 'E0120', mensagem: 'IM do prestador não deve ser informado, pois não existem informações complementares registradas no CNC NFS-e do município emissor informado na DPS.' };
    const E0116 = { codigo: 'E0116', mensagem: 'A IM deve ser informada para o emitente prestador do serviço na DPS, conforme informações complementares registradas no CNC NFS-e do município emissor informado na DPS.' };
    const recusar = (...erros) => focus.notas.set('cmp1p1', { status: 'erro_autorizacao', erros });
    const inscricoes = () => focus.emissoes().map((p) => p.corpo.inscricao_municipal_prestador ?? null);

    it('a nota sai de novo na hora, sem ela, e as próximas já vão sem', async () => {
      comprovante('cmp1');
      await hora();
      recusar(E0120);
      expect((await aviso({ ref: 'cmp1p1' })).status).toBe(200);
      expect(inscricoes()).toEqual(['27614921', null]);
      expect(nota('cmp1_1')).toMatchObject({ status: 'processando', erro: null });
      focus.autorizar('cmp1p1');
      await aviso({ ref: 'cmp1p1' });
      expect(nota('cmp1_1').status).toBe('autorizada');
      comprovante('cmp2');
      await hora();
      expect(inscricoes()).toEqual(['27614921', null, null]);
    });

    // O ensaio de 24/12/2026: o reenvio chegou antes de o emissor fechar a
    // tentativa recusada, e a nota virava erro até alguém clicar de novo.
    it('o emissor ainda está fechando a tentativa anterior: a nota espera e vai sozinha', async () => {
      comprovante('cmp1');
      await hora();
      recusar(E0120);
      focus.aoEmitir = () => [422, { codigo: 'em_processamento', mensagem: 'Nota fiscal em processamento' }];
      await aviso({ ref: 'cmp1p1' });
      expect(nota('cmp1_1')).toMatchObject({ status: 'pendente', erro: null, tentativas: 2 });
      focus.aoEmitir = null;
      passar(60 * MIN);
      await hora();
      expect(nota('cmp1_1')).toMatchObject({ status: 'processando', erro: null });
      expect(inscricoes()).toEqual(['27614921', null, null]);
    });

    it('o emissor que nunca termina: a nota para com o motivo, sem tentar para sempre', async () => {
      comprovante('cmp1');
      await hora();
      recusar(E0120);
      focus.aoEmitir = () => [422, { codigo: 'em_processamento', mensagem: 'Nota fiscal em processamento' }];
      await aviso({ ref: 'cmp1p1' });
      for (let i = 0; i < 6; i += 1) { passar(60 * MIN); await hora(); }
      expect(focus.emissoes()).toHaveLength(5);
      expect(nota('cmp1_1')).toMatchObject({ status: 'erro', erro: { tipo: 'dados', mensagem: 'Nota fiscal em processamento' } });
    });

    it('as que saíram juntas com a inscrição se acertam todas', async () => {
      comprovante('cmp1');
      comprovante('cmp2');
      await hora();
      for (const ref of ['cmp1p1', 'cmp2p1']) focus.notas.set(ref, { status: 'erro_autorizacao', erros: [E0120] });
      await aviso({ ref: 'cmp1p1' });
      await aviso({ ref: 'cmp2p1' });
      expect(notas().map((n) => n.status)).toEqual(['processando', 'processando']);
      expect(inscricoes()).toEqual(['27614921', '27614921', null, null]);
    });

    it('a prefeitura passou a registrar: ela volta; pedindo os dois, a nota para com o erro', async () => {
      comprovante('cmp1');
      await hora();
      recusar(E0120);
      await aviso({ ref: 'cmp1p1' });
      recusar(E0116);
      await aviso({ ref: 'cmp1p1' });
      expect(inscricoes()).toEqual(['27614921', null, '27614921']);
      for (const e of [E0120, E0116, E0120, E0116]) { recusar(e); await aviso({ ref: 'cmp1p1' }); }
      expect(focus.emissoes()).toHaveLength(5);
      expect(nota('cmp1_1')).toMatchObject({ status: 'erro', erro: { tipo: 'prefeitura' } });
    });

    it('outra recusa sobre a inscrição continua virando erro', async () => {
      comprovante('cmp1');
      await hora();
      recusar({ codigo: 'E1', mensagem: 'IM do tomador inválida.' });
      await aviso({ ref: 'cmp1p1' });
      expect(nota('cmp1_1')).toMatchObject({ status: 'erro', erro: { codigo: 'E1' } });
      expect(focus.emissoes()).toHaveLength(1);
    });
  });

  it('chave recusada: a nota volta para a fila, a rodada para e avisa uma vez, sem o token', async () => {
    for (let i = 1; i <= 8; i += 1) comprovante(`cmp${i}`);
    focus.aoEmitir = () => [401, undefined];
    const r = await hora();
    expect(r.corpo.falhas).toEqual(['credencial']);
    expect(notas().every((n) => n.status === 'pendente' && n.tentativas === 0)).toBe(true);
    expect(focus.emissoes().length).toBeLessThanOrEqual(5);
    expect(ctx.erros).toEqual(['nota: o emissor recusou o token']);
  });

  it('recebimento desfeito: dispensa a que não saiu e cancela a que saiu', async () => {
    comprovante('cmp1', { forma: 'Cartão de crédito', vezesCartao: 3, data: '2026-12-22' });
    comprovante('cmp2');
    await hora();
    focus.autorizar('cmp2p1');
    passar(60 * MIN);
    await hora();
    desfazer('cmp1');
    desfazer('cmp2');
    passar(60 * MIN);
    await hora();
    expect(['cmp1_1', 'cmp1_2', 'cmp1_3'].map((id) => nota(id).status)).toEqual(['dispensada', 'dispensada', 'dispensada']);
    expect(nota('cmp2_1')).toMatchObject({ status: 'cancelada', cancelamento: { motivo: 'Recebimento desfeito: valor errado', porNome: 'Ana Gestora' } });
    expect(focus.pedidos.at(-1)).toMatchObject({ metodo: 'DELETE', caminho: '/nfsen/cmp2p1', corpo: { justificativa: 'Cancelamento: Recebimento desfeito: valor errado' } });
  });

  it('desfeito com a nota no emissor: cancela assim que ela é autorizada', async () => {
    comprovante('cmp1');
    await hora();
    desfazer('cmp1');
    focus.autorizar('cmp1p1');
    passar(60 * MIN);
    await hora();
    expect(nota('cmp1_1').status).toBe('cancelada');
  });

  it('cancelamento sem resposta é pedido de novo; recusado, a nota continua valendo', async () => {
    comprovante('cmp1');
    await hora();
    focus.autorizar('cmp1p1');
    passar(60 * MIN);
    await hora();
    focus.aoCancelar = () => new Error('caiu');
    desfazer('cmp1');
    await hora();
    expect(nota('cmp1_1').status).toBe('cancelando');
    focus.aoCancelar = () => [200, { status: 'erro_cancelamento', erros: [{ codigo: 'E9', mensagem: 'Prazo de cancelamento vencido.' }] }];
    passar(60 * MIN);
    await hora();
    expect(nota('cmp1_1')).toMatchObject({ status: 'autorizada', cancelamento: { erro: 'Prazo de cancelamento vencido.' } });
    // E não insiste sozinha.
    const antes = focus.pedidos.filter((p) => p.metodo === 'DELETE').length;
    passar(60 * MIN);
    await hora();
    expect(focus.pedidos.filter((p) => p.metodo === 'DELETE')).toHaveLength(antes);
  });

  it('desligada: não cria nem manda, mas confere o que já saiu', async () => {
    comprovante('cmp1');
    await hora();
    configurar({ ligada: false });
    comprovante('cmp2');
    focus.autorizar('cmp1p1');
    passar(60 * MIN);
    await hora();
    expect(nota('cmp1_1').status).toBe('autorizada');
    expect(nota('cmp2_1')).toBeUndefined();
  });

  it('recebimento de antes de ligar fica sem nota', async () => {
    comprovante('cmp1', { data: '2026-11-30' });
    await hora();
    expect(notas()).toHaveLength(0);
  });
});

describe('o ensaio', () => {
  beforeEach(() => vi.stubEnv('FOCUS_NFE_AMBIENTE', 'homologacao'));

  it('só o cliente de teste gera nota, e no servidor de teste', async () => {
    comprovante('cmp1');
    ctx.banco.semear(`${BASE}/stronix_leads/leadT`, { name: 'Aluno Teste', cpf: CPF, teste: true });
    comprovante('cmpT', { leadId: 'leadT' });
    await hora();
    expect(notas().map((n) => n.leadId)).toEqual(['leadT']);
    expect(focus.pedidos.every((p) => p.servidor === HOMOLOGACAO)).toBe(true);
  });

  it('virou produção: a nota de teste na fila não sai, e a do ensaio não é consultada', async () => {
    lead({ teste: true });
    comprovante('cmp1');
    await hora();
    focus.aoEmitir = () => [429, undefined];
    comprovante('cmp2');
    await hora();
    expect(nota('cmp2_1').status).toBe('pendente');
    vi.stubEnv('FOCUS_NFE_AMBIENTE', 'producao');
    focus.pedidos.length = 0;
    passar(60 * MIN);
    await hora();
    expect(nota('cmp2_1').status).toBe('dispensada');
    expect(focus.pedidos).toHaveLength(0);
  });
});

describe('o aviso do emissor', () => {
  it('confere o segredo, relê a nota no emissor e ignora a que não é daqui', async () => {
    comprovante('cmp1');
    await hora();
    expect((await aviso({ ref: 'cmp1p1', status: 'autorizado' }, 'errado')).status).toBe(401);
    // O corpo diz autorizado, mas quem manda é a consulta.
    expect((await aviso({ ref: 'cmp1p1', status: 'autorizado', numero: '999' })).status).toBe(200);
    expect(nota('cmp1_1').status).toBe('processando');
    focus.autorizar('cmp1p1');
    await aviso({ ref: 'cmp1p1' });
    expect(nota('cmp1_1')).toMatchObject({ status: 'autorizada', emissor: { numero: '101' } });
    expect((await aviso({ ref: 'outra' })).status).toBe(200);
    expect((await aviso({ ref: '../x' })).status).toBe(200);
    expect((await aviso(undefined)).status).toBe(200);
    vi.stubEnv('FOCUS_NFE_AVISO_SEGREDO', '');
    expect((await aviso({ ref: 'cmp1p1' }, '')).status).toBe(503);
  });
});

describe('a equipe', () => {
  it('recusa quem não pode, a academia sem o módulo e a ação desconhecida', async () => {
    ctx.auth = null;
    expect((await chamar('nota-emitir', { notaId: 'x' })).status).toBe(401);
    ctx.auth = { uid: 'uid-c1', tenantId: ACAD };
    ctx.quem = CONSULTOR;
    expect((await chamar('nota-cancelar', { notaId: 'x', motivo: 'm' })).status).toBe(403);
    expect((await chamar('nota-ligar', { ligar: true })).status).toBe(403);
    ctx.quem = GESTOR;
    ctx.banco.semear(`tenants/${ACAD}`, { status: 'active', modules: [] });
    expect((await chamar('nota-situacao')).status).toBe(403);
    expect((await chamar('nota-outra')).status).toBe(400);
  });

  it('nota-recebimento: a nota do Pix sai na hora, e o desfazer resolve na hora', async () => {
    comprovante('cmp1');
    const r = await chamar('nota-recebimento', { tituloId: 't1' });
    expect(r).toMatchObject({ status: 200, corpo: { notas: [{ id: 'cmp1_1', status: 'processando' }] } });
    focus.autorizar('cmp1p1');
    await aviso({ ref: 'cmp1p1' });
    desfazer('cmp1');
    await chamar('nota-recebimento', { tituloId: 't1' });
    expect(nota('cmp1_1').status).toBe('cancelada');
  });

  it('desfazer uma parcela de um recebimento de duas: a outra ganha a nota do comprovante refeito', async () => {
    comprovante('cmp1', { tituloIds: ['t1', 't2'], itens: [{ rotulo: '1/2', valorCentavos: 100 }, { rotulo: '2/2', valorCentavos: 200 }], forma: 'Cartão de crédito', vezesCartao: 1 });
    await chamar('nota-recebimento', { tituloId: 't1' });
    desfazer('cmp1');
    comprovante('cmp2', { tituloIds: ['t2'], itens: [{ rotulo: '2/2', valorCentavos: 200 }], forma: 'Cartão de crédito', vezesCartao: 1 });
    await chamar('nota-recebimento', { tituloId: 't1' });
    expect(nota('cmp1_1').status).toBe('dispensada');
    expect(nota('cmp2_1')).toMatchObject({ status: 'agendada', valorCentavos: 200 });
  });

  it('nota-emitir: a que espera a mão sai; a do repasse futuro não', async () => {
    configurar({ formas: { Dinheiro: 'manual', 'Cartão de crédito': 'manual' } });
    comprovante('cmp1', { forma: 'Dinheiro' });
    comprovante('cmp2', { forma: 'Cartão de crédito', vezesCartao: 2 });
    await hora();
    expect(nota('cmp1_1').status).toBe('aguardando');
    expect(focus.emissoes()).toHaveLength(0);
    expect(await chamar('nota-emitir', { notaId: 'cmp1_1' })).toMatchObject({ status: 200, corpo: { nota: { status: 'processando' } } });
    const r = await chamar('nota-emitir', { notaId: 'cmp2_1' });
    expect(r.status).toBe(409);
    expect(r.corpo.message).toMatch(/entra em 21\/01\/2027/);
    expect((await chamar('nota-emitir', { notaId: 'cmp1_1' })).corpo.message).toBe(NOTA_MSG.mudou);
    expect(focus.emissoes()).toHaveLength(1);
  });

  it('dois cliques em Emitir mandam uma nota só', async () => {
    configurar({ formas: { Dinheiro: 'manual' } });
    comprovante('cmp1', { forma: 'Dinheiro' });
    await hora();
    await Promise.all([chamar('nota-emitir', { notaId: 'cmp1_1' }), chamar('nota-emitir', { notaId: 'cmp1_1' })]);
    expect(focus.emissoes()).toHaveLength(1);
  });

  it('nota-cancelar: pede motivo, cancela e deixa a linha no Registro geral', async () => {
    comprovante('cmp1');
    await hora();
    focus.autorizar('cmp1p1');
    await aviso({ ref: 'cmp1p1' });
    expect((await chamar('nota-cancelar', { notaId: 'cmp1_1', motivo: ' ' })).status).toBe(400);
    expect(await chamar('nota-cancelar', { notaId: 'cmp1_1', motivo: 'valor errado' })).toMatchObject({ status: 200, corpo: { nota: { status: 'cancelada' } } });
    const linhas = ctx.banco.listar(`${BASE}/stronix_registro`).map((k) => ctx.banco.ler(k));
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ tipo: 'nota_cancelada', leadId: 'lead1', motivo: 'valor errado', porAuthUid: 'uid-g1', tenantId: ACAD });
  });

  it('cancelamento recusado pela prefeitura volta com a mensagem dela', async () => {
    comprovante('cmp1');
    await hora();
    focus.autorizar('cmp1p1');
    await aviso({ ref: 'cmp1p1' });
    focus.aoCancelar = () => [422, { codigo: 'x', mensagem: 'Fora do prazo.' }];
    expect(await chamar('nota-cancelar', { notaId: 'cmp1_1', motivo: 'teste' })).toMatchObject({ status: 409, corpo: { message: 'Fora do prazo.' } });
    expect(nota('cmp1_1').status).toBe('autorizada');
  });

  it('nota-dispensar: só a que não saiu', async () => {
    comprovante('cmp1', { forma: 'Cartão de crédito', vezesCartao: 2 });
    comprovante('cmp2');
    await hora();
    expect(await chamar('nota-dispensar', { notaId: 'cmp1_2', motivo: 'chargeback' })).toMatchObject({ status: 200, corpo: { nota: { status: 'dispensada' } } });
    expect((await chamar('nota-dispensar', { notaId: 'cmp2_1', motivo: 'x' })).status).toBe(409);
  });

  describe('nota-parar-contrato', () => {
    const contrato = (extra = {}) => ctx.banco.semear(`${BASE}/stronix_contratos/c1`, { leadId: 'lead1', status: 'cancelado', cancelledAt: new Date('2026-12-22T03:00:00Z'), ...extra });
    const noCartao = (id, extra = {}) => comprovante(id, { forma: 'Cartão de crédito', vezesCartao: 4, data: '2026-11-25', itens: [{ tituloId: 't1', rotulo: '1/1', valorCentavos: 40000 }], ...extra });
    const linhas = () => ctx.banco.listar(`${BASE}/stronix_registro`).map((k) => ctx.banco.ler(k));
    beforeEach(() => configurar({ desde: '2026-11-01', repasse: { primeiroDias: 27, intervaloDias: 30 } }));

    it('para só as notas dos repasses que ainda não chegaram, deste contrato, com uma linha no Registro geral', async () => {
      contrato();
      noCartao('cmp1');
      noCartao('cmp2', { contratoId: 'c2' });
      await hora();
      focus.autorizar('cmp1p1');
      await aviso({ ref: 'cmp1p1' });
      expect(nota('cmp1_1')).toMatchObject({ status: 'autorizada', emitirEm: '2026-12-22' });
      expect(await chamar('nota-parar-contrato', { contratoId: 'c1' })).toEqual({ status: 200, corpo: { paradas: 3 } });
      expect([1, 2, 3, 4].map((n) => nota(`cmp1_${n}`).status)).toEqual(['autorizada', 'dispensada', 'dispensada', 'dispensada']);
      expect(nota('cmp1_2').cancelamento).toMatchObject({ motivo: 'Contrato cancelado, com devolução do que falta no cartão', porId: 'g1' });
      expect([2, 3, 4].map((n) => nota(`cmp2_${n}`).status)).toEqual(['agendada', 'agendada', 'agendada']);
      expect(linhas()).toHaveLength(1);
      expect(linhas()[0]).toMatchObject({ tipo: 'nota_dispensada', leadId: 'lead1', contratoId: 'c1', porAuthUid: 'uid-g1' });
      // De novo não acha mais nada, e nada sai no dia do repasse.
      expect((await chamar('nota-parar-contrato', { contratoId: 'c1' })).corpo).toEqual({ paradas: 0 });
      expect(linhas()).toHaveLength(1);
      const antes = focus.emissoes().filter((p) => p.corpo).length;
      vi.setSystemTime(new Date('2027-01-21T15:00:00Z'));
      await hora();
      expect(nota('cmp1_2').status).toBe('dispensada');
      expect(focus.emissoes().length).toBe(antes + 1); // só a do outro contrato
    });

    it('o contrato que acaba mais para a frente mantém as notas até o último dia dele', async () => {
      contrato({ cancelledAt: new Date('2027-01-25T03:00:00Z') });
      noCartao('cmp1');
      await hora();
      expect((await chamar('nota-parar-contrato', { contratoId: 'c1' })).corpo).toEqual({ paradas: 2 });
      expect(nota('cmp1_2')).toMatchObject({ status: 'agendada', emitirEm: '2027-01-21' });
    });

    it('recusa o contrato que não está cancelado e quem não pode, e respeita o "Só os dele"', async () => {
      contrato({ status: 'ativo' });
      noCartao('cmp1');
      await hora();
      expect(await chamar('nota-parar-contrato', { contratoId: 'c1' })).toMatchObject({ status: 409, corpo: { message: NOTA_MSG.contratoValendo } });
      contrato();
      ctx.quem = CONSULTOR;
      expect((await chamar('nota-parar-contrato', { contratoId: 'c1' })).status).toBe(403);
      ctx.auth = { uid: 'uid-c9', tenantId: ACAD };
      ctx.quem = { pode: true, gestor: false, membro: { id: 'c9', role: 'consultor', name: 'Caio', acesso: { permissoes: ['fin.desfazer', 'tela.financeiro'], alcance: { financeiro: 'meu' } } } };
      expect((await chamar('nota-parar-contrato', { contratoId: 'c1' })).corpo).toEqual({ paradas: 0 });
      expect((await chamar('nota-parar-contrato', { contratoId: 'a/b' })).status).toBe(400);
      expect(nota('cmp1_2').status).toBe('agendada');
    });
  });

  it('nota-email: manda para o e-mail do cadastro', async () => {
    comprovante('cmp1');
    await hora();
    expect((await chamar('nota-email', { notaId: 'cmp1_1' })).status).toBe(409);
    focus.autorizar('cmp1p1');
    await aviso({ ref: 'cmp1p1' });
    expect(await chamar('nota-email', { notaId: 'cmp1_1' })).toEqual({ status: 200, corpo: { para: 'ana@exemplo.com' } });
    expect(focus.emails).toEqual([['ana@exemplo.com']]);
    lead({ email: '' });
    expect((await chamar('nota-email', { notaId: 'cmp1_1' })).corpo.message).toBe(NOTA_MSG.semEmail);
  });

  it('"Só os dele": a nota de outra carteira não existe', async () => {
    comprovante('cmp1');
    await hora();
    ctx.auth = { uid: 'uid-outro', tenantId: ACAD };
    ctx.quem = { pode: true, gestor: false, membro: { id: 'c2', role: 'consultor', name: 'Caio', acesso: { atende: true, permissoes: ['tela.financeiro', 'fin.receber', 'financeiro.meu'], alcance: { financeiro: 'meu' } } } };
    expect((await chamar('nota-emitir', { notaId: 'cmp1_1' })).status).toBe(404);
  });

  it('nota-ligar: confere a chave, aponta o aviso uma vez e vale de hoje em diante', async () => {
    configurar({ ligada: false, desde: null });
    comprovante('cmp1', { criadoEm: new Date('2026-12-22T12:00:00Z') });
    expect((await chamar('nota-situacao')).corpo).toMatchObject({ conectado: true, ambiente: 'producao', ligada: false, falta: [] });
    expect((await chamar('nota-ligar', { ligar: true })).corpo).toEqual({ ligada: true, desde: '2026-12-22' });
    expect(focus.hooks).toHaveLength(1);
    expect(focus.hooks[0]).toMatchObject({ event: 'nfsen', cnpj: '11222333000181', authorization: 'segredo-do-aviso', authorization_header: 'x-nota-segredo' });
    expect(focus.hooks[0].url).toMatch(/^https:\/\/.*gestaostronix\.com\.br\/api\/zap\?acao=nota-aviso$/);
    // O recebimento de hoje cedo, antes de ligar, também entra.
    await hora();
    expect(nota('cmp1_1').status).toBe('processando');
    await chamar('nota-ligar', { ligar: false });
    expect(ctx.banco.ler(`${BASE}/stronix_config/financeiro`).notaFiscal).toMatchObject({ ligada: false, cnpj: '11222333000181' });
    await chamar('nota-ligar', { ligar: true });
    expect(focus.hooks).toHaveLength(1);
  });

  it('nota-ligar não liga sem o emissor, com dado faltando ou com a chave recusada', async () => {
    configurar({ ligada: false, desde: null, codigoTributacao: '' });
    expect((await chamar('nota-ligar', { ligar: true })).corpo.error).toBe('falta_configurar');
    configurar({ ligada: false, desde: null });
    vi.stubGlobal('fetch', async () => ({ status: 401, json: async () => { throw new Error('html'); } }));
    expect((await chamar('nota-ligar', { ligar: true })).corpo.message).toBe(NOTA_MSG.credencial);
    vi.stubEnv('FOCUS_NFE_TOKEN', '');
    expect((await chamar('nota-ligar', { ligar: true })).corpo.error).toBe('sem_emissor');
    expect(ctx.banco.ler(`${BASE}/stronix_config/financeiro`).notaFiscal.ligada).toBe(false);
  });
});

describe('nota-xmls, para o ZIP do contador', () => {
  const guardar = (id, over = {}) => ctx.banco.semear(`${BASE}/stronix_notas/${id}`, {
    tenantId: ACAD, status: 'autorizada', emitirEm: '2026-12-20', donoAuthUid: 'uid-c1',
    emissor: { ref: id, ambiente: 'producao', numero: id.replace(/\D/g, ''), xmlUrl: `${PRODUCAO}/arquivos/${id}.xml` }, ...over,
  });
  const pedir = (extra = {}) => chamar('nota-xmls', { mes: '2026-12', ...extra });

  it('traz as emitidas e as canceladas do mês, e conta a que está sem arquivo', async () => {
    guardar('n1');
    guardar('n2', { status: 'cancelada' });
    guardar('n3', { emissor: { ambiente: 'producao', numero: '3', xmlUrl: null } });
    guardar('n4', { status: 'agendada', emissor: null });
    guardar('n5', { emitirEm: '2026-11-30' });
    const { status, corpo } = await pedir();
    expect(status).toBe(200);
    expect(corpo).toMatchObject({ faltaram: 1, total: 3, acabou: true, proximo: null, espera: false });
    expect(corpo.arquivos).toEqual([{ nome: 'nfse-1.xml', xml: '<NFSe>/arquivos/n1.xml</NFSe>' }, { nome: 'nfse-2-cancelada.xml', xml: '<NFSe>/arquivos/n2.xml</NFSe>' }]);
  });

  it('o token não segue o desvio para o armazenamento, e outro endereço não é buscado', async () => {
    guardar('n1');
    focus.aoXml = (u) => (u.hostname === 'api.focusnfe.com.br' ? { status: 302, location: 'https://focus.s3.sa-east-1.amazonaws.com/n1.xml?assinado=1' } : null);
    expect((await pedir()).corpo.arquivos).toHaveLength(1);
    expect(focus.xmls.map((x) => Boolean(x.auth))).toEqual([true, false]);

    focus.xmls = [];
    focus.aoXml = () => ({ status: 302, location: 'https://outro.exemplo.com/n1.xml' });
    guardar('n2', { emissor: { ambiente: 'producao', numero: '2', xmlUrl: 'https://focusnfe.com.br.exemplo.com/n2.xml' } });
    expect((await pedir()).corpo).toMatchObject({ arquivos: [], faltaram: 2 });
    expect(focus.xmls.map((x) => x.url)).toEqual([`${PRODUCAO}/arquivos/n1.xml`]);
  });

  it('vem em lotes de 40, e o limite do emissor diz de onde continuar', async () => {
    for (let i = 10; i < 55; i += 1) guardar(`n${i}`);
    const um = (await pedir()).corpo;
    expect(um).toMatchObject({ total: 45, proximo: 'n49', acabou: false });
    expect(um.arquivos).toHaveLength(40);
    const dois = (await pedir({ depois: um.proximo })).corpo;
    expect(dois).toMatchObject({ proximo: null, acabou: true });
    expect(dois.arquivos).toHaveLength(5);

    focus.aoXml = (u) => (u.pathname.includes('n13') ? { status: 429 } : null);
    const parou = (await pedir()).corpo;
    expect(parou).toMatchObject({ proximo: 'n12', acabou: false, espera: true });
    expect(parou.arquivos).toHaveLength(3);
  });

  it('confere o mês, o emissor, a chave e "Só os dele"', async () => {
    expect((await pedir({ mes: '2026-13' })).status).toBe(400);
    expect((await pedir({ depois: '../x' })).status).toBe(400);
    guardar('n1');
    guardar('n2', { donoAuthUid: 'uid-outro' });
    ctx.quem = { ...CONSULTOR, membro: { ...CONSULTOR.membro, acesso: { permissoes: ['tela.financeiro'], alcance: { financeiro: 'meu' } } } };
    ctx.auth = { uid: 'uid-c1', tenantId: ACAD };
    expect((await pedir()).corpo.total).toBe(1);
    focus.aoXml = () => ({ status: 401 });
    expect((await pedir()).status).toBeGreaterThanOrEqual(400);
    vi.stubEnv('FOCUS_NFE_TOKEN', '');
    expect((await pedir()).corpo.message ?? '').toBe(NOTA_MSG.semEmissor);
  });
});
