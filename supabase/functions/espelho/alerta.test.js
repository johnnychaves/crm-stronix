import { describe, expect, it } from 'vitest';
import { criarAlerta, criarEnvioResend, diaAnterior } from './alerta.js';
import { rodar } from './rodar.js';
import { copiaDaNoite } from './copia.js';
import { bancoFalso, fsFalso } from './falsos.js';

const D = 'artifacts/t1/public/data';

function base() {
  return {
    'tenants/t1': { nome: 'Academia' },
    [`${D}/stronix_leads/a`]: { nome: 'A' },
    [`${D}/stronix_leads/b`]: { nome: 'B' },
  };
}

function caixa() {
  const enviados = [];
  return { enviados, enviar: async (m) => { enviados.push(m); } };
}

describe('criarEnvioResend', () => {
  it('manda pelo Resend com a chave no cabeçalho', async () => {
    const pedidos = [];
    const enviar = criarEnvioResend({
      chave: 're_x', para: 'quem@exemplo.com', de: 'Espelho <a@b.c>',
      fetch: async (url, op) => { pedidos.push({ url, op }); return { ok: true }; },
    });
    await enviar({ assunto: 'Oi', texto: 'corpo' });
    expect(pedidos[0].url).toBe('https://api.resend.com/emails');
    expect(pedidos[0].op.headers.authorization).toBe('Bearer re_x');
    expect(JSON.parse(pedidos[0].op.body)).toEqual({ from: 'Espelho <a@b.c>', to: ['quem@exemplo.com'], subject: 'Oi', text: 'corpo' });
  });

  it('sem chave ou destinatário, falha sem chamar a rede', async () => {
    let chamou = false;
    const enviar = criarEnvioResend({ chave: '', para: 'x@y.z', de: 'a', fetch: async () => { chamou = true; } });
    await expect(enviar({ assunto: 'a', texto: 'b' })).rejects.toThrow('sem_configuracao');
    expect(chamou).toBe(false);
  });
});

describe('criarAlerta', () => {
  const agora = () => new Date('2026-12-05T07:30:00Z');

  it('manda uma vez por dia para cada tipo', async () => {
    const banco = bancoFalso();
    const { enviados, enviar } = caixa();
    const alerta = criarAlerta({ banco, enviar, agora });
    expect(await alerta.avisar('noite', 'Título', ['linha'])).toEqual({ enviado: true });
    expect(await alerta.avisar('noite', 'Título', ['linha'])).toEqual({ enviado: false, motivo: 'ja_avisado' });
    expect(await alerta.avisar('hora', 'Outro', ['x'])).toEqual({ enviado: true });
    expect(enviados.map((e) => e.assunto)).toEqual(['[Espelho STRONIX] Título', '[Espelho STRONIX] Outro']);
    expect(banco.alertas[0]).toMatchObject({ dia: '2026-12-05', chave: 'noite', enviado: true });
  });

  it('o aviso que não saiu tenta de novo na próxima vez, e nunca lança', async () => {
    const banco = bancoFalso();
    let falhar = true;
    const alerta = criarAlerta({
      banco, agora,
      enviar: async () => { if (falhar) throw new Error('Resend respondeu 500'); },
    });
    expect(await alerta.avisar('hora', 'T', [])).toEqual({ enviado: false, motivo: 'Resend respondeu 500' });
    expect(banco.alertas[0]).toMatchObject({ enviado: false, erro: 'Resend respondeu 500' });
    falhar = false;
    expect(await alerta.avisar('hora', 'T', [])).toEqual({ enviado: true });
    expect(banco.alertas[0]).toMatchObject({ enviado: true, erro: null, tentativas: 2 });
  });
});

describe('diaAnterior', () => {
  it('volta um dia, virando mês e ano', () => {
    expect(diaAnterior('2026-12-05')).toBe('2026-12-04');
    expect(diaAnterior('2027-01-01')).toBe('2026-12-31');
  });
});

describe('rodar conferir', () => {
  async function preparado(docs, quando = '2026-12-04T06:00:00Z') {
    const banco = bancoFalso();
    await copiaDaNoite({ fs: fsFalso(docs), banco, agora: () => new Date(quando) });
    return banco;
  }

  it('tudo certo: nenhum aviso', async () => {
    const docs = base();
    const banco = await preparado(docs);
    const { enviados, enviar } = caixa();
    const alerta = criarAlerta({ banco, enviar, agora: () => new Date('2026-12-04T07:30:00Z') });
    await rodar({ modo: 'conferir', fs: fsFalso(docs), banco, alerta, agora: () => new Date('2026-12-04T07:30:00Z') });
    expect(enviados).toEqual([]);
  });

  it('avisa só quando a mesma coleção não bate dois dias seguidos', async () => {
    const docs = base();
    const banco = await preparado(docs);
    docs[`${D}/stronix_leads/c`] = { nome: 'C' };
    const { enviados, enviar } = caixa();

    const dia1 = () => new Date('2026-12-04T07:30:00Z');
    await rodar({ modo: 'conferir', fs: fsFalso(docs), banco, alerta: criarAlerta({ banco, enviar, agora: dia1 }), agora: dia1 });
    expect(enviados).toEqual([]);

    // Noite do dia 2 sem copiar o lead novo (a cópia "esqueceu"), para a diferença repetir.
    banco.copias.push({ id: banco.copias.length + 1, tipo: 'noite', inicio: '2026-12-05T06:00:00.000Z', fim: '2026-12-05T06:01:00.000Z', erro: null, cursor: {} });
    const dia2 = () => new Date('2026-12-05T07:30:00Z');
    await rodar({ modo: 'conferir', fs: fsFalso(docs), banco, alerta: criarAlerta({ banco, enviar, agora: dia2 }), agora: dia2 });
    expect(enviados).toHaveLength(1);
    expect(enviados[0].assunto).toBe('[Espelho STRONIX] A conferência não bateu dois dias seguidos');
    expect(enviados[0].texto).toContain(`${D}/stronix_leads: Firestore 3, espelho 2`);
    expect(enviados[0].texto).not.toContain('"nome"');
  });

  it('avisa quando a cópia da noite não terminou', async () => {
    const docs = base();
    const banco = await preparado(docs);
    const { enviados, enviar } = caixa();
    const tarde = () => new Date('2026-12-05T07:30:00Z');
    banco.copias.push({ id: 2, tipo: 'noite', inicio: '2026-12-05T06:00:00.000Z', fim: null, erro: 'Firestore respondeu 403', cursor: {} });
    await rodar({ modo: 'conferir', fs: fsFalso(docs), banco, alerta: criarAlerta({ banco, enviar, agora: tarde }), agora: tarde });
    expect(enviados[0].assunto).toBe('[Espelho STRONIX] A cópia da noite não terminou');
    expect(enviados[0].texto).toContain('nº 2 começou às 03:00');
    expect(enviados[0].texto).toContain('Firestore respondeu 403');
  });
});

describe('rodar conferir, tabelas da Gestão', () => {
  async function preparado(docs) {
    const banco = bancoFalso();
    await copiaDaNoite({ fs: fsFalso(docs), banco, agora: () => new Date('2026-12-04T06:00:00Z') });
    return banco;
  }
  const dia1 = () => new Date('2026-12-04T07:30:00Z');
  const dia2 = () => new Date('2026-12-05T07:30:00Z');
  const noite2 = (banco) => banco.copias.push({ id: banco.copias.length + 1, tipo: 'noite', inicio: '2026-12-05T06:00:00.000Z', fim: '2026-12-05T06:01:00.000Z', erro: null, cursor: {} });

  it('tudo batendo: nenhum aviso, e devolve o resumo', async () => {
    const docs = base();
    const banco = await preparado(docs);
    banco.medidasDasTabelas = [{ tabela: 'leads', medida: 'linhas', no_espelho: 2, na_tabela: 2 }];
    const { enviados, enviar } = caixa();
    const r = await rodar({ modo: 'conferir', fs: fsFalso(docs), banco, alerta: criarAlerta({ banco, enviar, agora: dia1 }), agora: dia1 });
    expect(enviados).toEqual([]);
    expect(r.tabelas).toEqual({ medidas: 1, diferencas: [] });
  });

  it('avisa só quando a mesma medida não bate dois dias seguidos', async () => {
    const docs = base();
    const banco = await preparado(docs);
    const { enviados, enviar } = caixa();

    banco.medidasDasTabelas = [{ tabela: 'contratos', medida: 'soma_valor_centavos', academia_id: 't1', no_espelho: 100, na_tabela: 90 }];
    await rodar({ modo: 'conferir', fs: fsFalso(docs), banco, alerta: criarAlerta({ banco, enviar, agora: dia1 }), agora: dia1 });
    expect(enviados).toEqual([]);

    noite2(banco);
    banco.medidasDasTabelas = [
      { tabela: 'contratos', medida: 'soma_valor_centavos', academia_id: 't1', no_espelho: 100, na_tabela: 90 },
      { tabela: 'leads', medida: 'linhas', academia_id: 't1', no_espelho: 3, na_tabela: 2 },
    ];
    const r = await rodar({ modo: 'conferir', fs: fsFalso(docs), banco, alerta: criarAlerta({ banco, enviar, agora: dia2 }), agora: dia2 });
    expect(enviados).toHaveLength(1);
    expect(enviados[0].assunto).toBe('[Espelho STRONIX] As tabelas da Gestão não bateram com o espelho dois dias seguidos');
    expect(enviados[0].texto).toContain('contratos, soma_valor_centavos (t1): espelho 100, tabela 90');
    // A de leads é nova hoje: ainda não avisa.
    expect(enviados[0].texto).not.toContain('leads, linhas');
    expect(r.tabelas.diferencas).toEqual(['contratos:soma_valor_centavos', 'leads:linhas']);
  });

  it('a conferência das tabelas que falha avisa e não derruba a do espelho', async () => {
    const docs = base();
    const banco = await preparado(docs);
    banco.falhaDasTabelas = 'relation "gestao.leads" does not exist';
    const { enviados, enviar } = caixa();
    const r = await rodar({ modo: 'conferir', fs: fsFalso(docs), banco, alerta: criarAlerta({ banco, enviar, agora: dia1 }), agora: dia1 });
    expect(r.tabelas).toEqual({ erro: true });
    expect(await banco.temConferencia('2026-12-04')).toBe(true);
    expect(enviados).toHaveLength(1);
    expect(enviados[0].assunto).toBe('[Espelho STRONIX] A conferência das tabelas da Gestão falhou');
    expect(enviados[0].texto).toContain('gestao.leads');
  });
});

describe('rodar hora', () => {
  it('avisa a cópia de hora abandonada e a conferência que não rodou', async () => {
    const banco = bancoFalso();
    await copiaDaNoite({ fs: fsFalso(base()), banco, agora: () => new Date('2026-12-04T06:00:00Z') });
    banco.andar(4 * 3600_000);
    const { enviados, enviar } = caixa();
    let t = Date.parse('2026-12-04T10:20:00Z');
    const agora = () => new Date(t);
    const alerta = criarAlerta({ banco, enviar, agora });

    await rodar({ modo: 'hora', fs: fsFalso(base(), { falhaEm: 'stronix_leads' }), banco, alerta, agora });
    expect(enviados.map((e) => e.assunto)).toEqual(['[Espelho STRONIX] A conferência de hoje não rodou']);

    t += 60 * 60_000;
    banco.andar(60 * 60_000);
    await rodar({ modo: 'hora', fs: fsFalso(base()), banco, alerta, agora });
    expect(enviados.map((e) => e.assunto)).toEqual([
      '[Espelho STRONIX] A conferência de hoje não rodou',
      '[Espelho STRONIX] A cópia de hora em hora não terminou',
    ]);
    expect(enviados[1].texto).toContain('Firestore respondeu 500');
  });
});
