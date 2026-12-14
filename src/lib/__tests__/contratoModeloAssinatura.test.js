// Contrato para assinar (Modelos de contrato, etapa 2): as contas puras da
// regra do plano, de quem assina, da conferência, do passo do Lançar, da
// janela Assinatura e da lista Clientes bloqueados.
import { describe, it, expect } from 'vitest';
import {
  STATUS, regraDeAssinatura, assinaturaDoRascunho, problemaDaAssinatura, travaTexto, modelosParaEscolher,
  quemAssina, lerNascimento, confereIdentidade, cpfFinal, blocosCongelados, textoParaConferir, codigoDoDocumento,
  oQueFalta, situacaoDoEnvio, estaBloqueado, seloDaAssinatura, mensagemDoContrato,
  mascaraDeData, quandoAssinou, rotulosDaConferencia, lerDadosDaVenda, pedidosDoPasso, faltaDoPassoAssinatura,
  textoDoEnvio, linhasDosEnvios, linkDaAssinatura, versaoParaReenviar, listaDeBloqueados,
} from '../contratoModelos/assinatura.js';

const CPF = '52998224725';
const CPF_RESP = '11144477735';
const DIA = 86400000;
const AGORA = Date.parse('2026-12-14T15:00:00Z');

describe('regra do plano', () => {
  it('sem modelo não trava; prazo fora da faixa volta ao padrão', () => {
    expect(regraDeAssinatura({})).toEqual({ modeloId: null, bloquear: false, prazoDias: 7 });
    expect(regraDeAssinatura({ assinatura: { bloquear: true, prazoDias: 3 } }).bloquear).toBe(false);
    expect(regraDeAssinatura({ assinatura: { modeloId: 'm1', bloquear: true, prazoDias: 3 } })).toEqual({ modeloId: 'm1', bloquear: true, prazoDias: 3 });
    expect(regraDeAssinatura({ assinatura: { modeloId: 'm1', prazoDias: 999 } }).prazoDias).toBe(7);
  });
  it('o rascunho recusa prazo inválido só com a trava ligada', () => {
    expect(problemaDaAssinatura({ modeloId: 'm1', bloquear: true, prazoDias: '0' })?.field).toBe('prazoDias');
    expect(problemaDaAssinatura({ modeloId: 'm1', bloquear: false, prazoDias: '0' })).toBeNull();
    expect(assinaturaDoRascunho({ modeloId: '', bloquear: true, prazoDias: '3' })).toEqual({ modeloId: null, bloquear: false, prazoDias: 3 });
  });
  it('frase da trava e modelos oferecidos', () => {
    expect(travaTexto({ modeloId: 'm1', bloquear: true, prazoDias: 1 })).toBe('Bloqueia a catraca 1 dia depois do envio, se não assinar');
    expect(travaTexto({ modeloId: 'm1', bloquear: false })).toBe('Não bloqueia a catraca');
    const modelos = [{ id: 'a', versao: 1 }, { id: 'b', versao: 0 }, { id: 'c', versao: 2, arquivado: true }];
    expect(modelosParaEscolher(modelos, 'c').map((m) => m.id)).toEqual(['a', 'c']);
  });
});

describe('quem assina e a conferência', () => {
  it('o menor assina pelo responsável, com o CPF dele', () => {
    expect(quemAssina({ menor: true, nomeDoAluno: 'Bia', nomeDoResponsavel: ' Ana ', cpfDoResponsavel: '111.444.777-35' }))
      .toEqual({ papel: 'responsavel', nome: 'Ana', cpf: CPF_RESP });
    expect(quemAssina({ menor: false, nomeDoAluno: 'Bia', cpfDoAluno: CPF }).papel).toBe('aluno');
  });
  it('confere CPF e nascimento em qualquer formato, e recusa o que falta', () => {
    const guardado = { cpf: CPF, nascimento: '1990-12-13' };
    expect(lerNascimento('13/12/1990')).toBe('1990-12-13');
    expect(confereIdentidade({ cpf: '529.982.247-25', nascimento: '13/12/1990' }, guardado)).toBe(true);
    expect(confereIdentidade({ cpf: CPF, nascimento: '14/12/1990' }, guardado)).toBe(false);
    expect(confereIdentidade({ cpf: CPF, nascimento: '13/12/1990' }, { cpf: CPF })).toBe(false);
    expect(cpfFinal(CPF)).toBe('***.***.247-25');
    expect(rotulosDaConferencia('responsavel').nascimento).toBe('Data de nascimento do aluno');
  });
});

describe('o documento congelado', () => {
  it('os campos viram texto e o código de verificação muda com uma letra', () => {
    const blocos = [{ t: 'p', c: [{ x: 'Eu, ', b: true }, { k: 'aluno.nome' }] }];
    const cong = blocosCongelados(blocos, { 'aluno.nome': 'Bia' });
    expect(cong).toEqual([{ t: 'p', c: [{ x: 'Eu, ', b: true }, { x: 'Bia' }] }]);
    const outro = blocosCongelados(blocos, { 'aluno.nome': 'Bie' });
    expect(textoParaConferir(cong)).not.toBe(textoParaConferir(outro));
    expect(codigoDoDocumento('2026-12-13', 'k7p2')).toBe('CTR-20261213-K7P2');
    expect(codigoDoDocumento('2026-12-13', 'o0')).toBe('CTR-20261213-XXXX');
  });
  it('o CPF de quem assina e o nascimento sempre entram no que falta', () => {
    expect(oQueFalta([], {}, { menor: true }).cadastro).toEqual(['responsavel.cpf', 'aluno.nascimento']);
    expect(oQueFalta([], { 'aluno.cpf': CPF, 'aluno.nascimento': '1990-12-13' }).nenhum).toBe(true);
  });
});

describe('situação, trava e selo', () => {
  const base = { status: STATUS.ENVIADO, bloquear: true, bloqueiaEm: AGORA - DIA, expiraEm: AGORA - 1 };
  it('o link vencido continua bloqueando', () => {
    expect(situacaoDoEnvio(base, AGORA)).toBe('vencido');
    expect(estaBloqueado(base, AGORA)).toBe(true);
    expect(estaBloqueado({ ...base, status: STATUS.ASSINADO }, AGORA)).toBe(false);
    expect(estaBloqueado({ ...base, bloquear: false }, AGORA)).toBe(false);
    expect(estaBloqueado({ ...base, bloqueiaEm: AGORA + DIA }, AGORA)).toBe(false);
  });
  it('selo: assinado, não assinado, versão nova esperando, nunca mandado', () => {
    const curta = () => '13/12';
    expect(seloDaAssinatura({ assinadoEm: 'x', assinadoId: 'a', ultimoId: 'a', ultimoStatus: 'assinado' }, curta)).toEqual({ tom: 'ok', texto: 'Assinado em 13/12', pendenteNovo: false });
    expect(seloDaAssinatura({ assinadoEm: 'x', assinadoId: 'a', ultimoId: 'b', ultimoStatus: 'enviado' }, curta).pendenteNovo).toBe(true);
    expect(seloDaAssinatura({ ultimoId: 'b' }, curta).texto).toBe('Não assinado');
    expect(seloDaAssinatura(null, curta)).toBeNull();
  });
  it('a mensagem não leva CPF e diz de quem é o contrato para o responsável', () => {
    const m = mensagemDoContrato({ academia: 'STRONIX', nome: 'Ana Souza', link: 'https://x/assinar/a/b', papel: 'responsavel', nomeDoAluno: 'Bia Souza' });
    expect(m).toContain('Olá, Ana!');
    expect(m).toContain('O contrato de Bia está pronto');
    expect(m).toContain('CPF do responsável');
    expect(m).not.toMatch(/\d{11}/);
  });
});

describe('página pública', () => {
  it('máscara da data e hora da assinatura em Brasília', () => {
    expect(mascaraDeData('13121990')).toBe('13/12/1990');
    expect(mascaraDeData('131')).toBe('13/1');
    expect(quandoAssinou('2026-12-14T13:51:00Z')).toBe('14/12/2026 às 10:51');
    expect(quandoAssinou('')).toBe('');
  });
});

describe('o passo "Contrato para assinar"', () => {
  const previa = (extra = {}) => ({
    modelo: { id: 'm1', nome: 'Contrato padrão', versao: 2 },
    faltam: { cadastro: [], academia: [], outros: [] },
    canais: { email: { pode: false }, zap: { pode: true } },
    ...extra,
  });
  it('lê os dados digitados: CPF válido, data certa, e-mail em minúsculas', () => {
    const pedidos = ['aluno.cpf', 'aluno.nascimento', 'aluno.email', 'aluno.rg'];
    expect(lerDadosDaVenda({ 'aluno.cpf': '529.982.247-25', 'aluno.nascimento': '13/12/1990', 'aluno.email': 'Bia@X.com', 'aluno.rg': '123' }, pedidos, '2026-12-14'))
      .toEqual({ valores: { 'aluno.cpf': CPF, 'aluno.nascimento': '1990-12-13', 'aluno.email': 'bia@x.com', 'aluno.rg': '123' }, problema: null });
    expect(lerDadosDaVenda({ 'aluno.cpf': '11111111111' }, ['aluno.cpf']).problema).toMatch(/não é um CPF válido/);
    expect(lerDadosDaVenda({ 'aluno.nascimento': '31/02/1990' }, ['aluno.nascimento']).problema).toMatch(/data de nascimento/);
    expect(lerDadosDaVenda({ 'aluno.nascimento': '13/12/2030' }, ['aluno.nascimento'], '2026-12-14').problema).toMatch(/data de nascimento/);
    expect(lerDadosDaVenda({}, ['aluno.cpf']).problema).toMatch(/^Preencha/);
    expect(lerDadosDaVenda({ 'aluno.endereco': 'x' }, ['aluno.endereco'])).toEqual({ valores: {}, problema: null });
  });
  it('o endereço fica para a ficha; o resto se pede na venda', () => {
    expect(pedidosDoPasso(previa({ faltam: { cadastro: ['aluno.cpf', 'aluno.endereco'] } }))).toEqual({ pedidos: ['aluno.cpf'], naFicha: ['aluno.endereco'] });
  });
  it('o que falta para continuar', () => {
    expect(faltaDoPassoAssinatura({ mandar: false })).toBeNull();
    expect(faltaDoPassoAssinatura({ mandar: true, previa: null })).toMatch(/Lendo/);
    expect(faltaDoPassoAssinatura({ mandar: true, previa: previa({ faltam: { cadastro: [], academia: ['academia.cnpj'] } }) })).toMatch(/Perfil da academia/);
    expect(faltaDoPassoAssinatura({ mandar: true, previa: previa({ faltam: { cadastro: ['aluno.endereco'], academia: [] } }) })).toMatch(/aba Cadastro/);
    expect(faltaDoPassoAssinatura({ mandar: true, previa: previa(), canais: { email: true, zap: false } })).toMatch(/Escolha por onde/);
    expect(faltaDoPassoAssinatura({ mandar: true, previa: previa(), canais: { email: true, zap: false }, dados: { 'aluno.email': 'a@b.com' } })).toBeNull();
    expect(faltaDoPassoAssinatura({ mandar: true, previa: previa(), canais: { zap: true } })).toBeNull();
  });
  it('o aviso depois do envio diz o que não foi', () => {
    expect(textoDoEnvio({ canais: { email: { situacao: 'mandado' }, zap: { situacao: 'mandado' } } }).tom).toBe('ok');
    const r = textoDoEnvio({ canais: { email: { situacao: 'mandado' }, zap: { situacao: 'manual' } } });
    expect(r.tom).toBe('aviso');
    expect(r.texto).toContain('Pelo WhatsApp não foi');
  });
});

describe('janela Assinatura', () => {
  it('envios do mais novo para o mais antigo, com o assinado e a mensagem', () => {
    const docs = [
      { id: 'a', status: 'substituido', enviadoEm: AGORA - 2 * DIA },
      { id: 'b', status: 'assinado', enviadoEm: AGORA - DIA, assinatura: { em: '2026-12-14T10:00:00Z', nome: 'Bia' }, mensagem: 'oi', canais: { zap: { para: '5551', situacao: 'manual' } } },
    ];
    const linhas = linhasDosEnvios(docs, AGORA);
    expect(linhas.map((l) => l.id)).toEqual(['b', 'a']);
    expect(linhas[0].assinatura.em).toBe(Date.parse('2026-12-14T10:00:00Z'));
    expect(linhas[0].canais[0]).toEqual({ canal: 'zap', nome: 'WhatsApp', para: '5551', situacao: 'não foi' });
    expect(linhas[0].mensagem).toBe('oi');
    expect(linhas[1].rotulo).toBe('Trocado por um envio mais novo');
  });
  it('link e versão para reenviar', () => {
    expect(linkDaAssinatura('https://gestaostronix.com.br/', 'stronix-academia', 'X'.repeat(24))).toBe(`https://gestaostronix.com.br/assinar/stronix-academia/${'X'.repeat(24)}`);
    expect(versaoParaReenviar({ versaoDoModelo: 5, assinadaVersao: 4 })).toBe(5);
    expect(versaoParaReenviar({ versaoDoModelo: 5, assinadaVersao: 4, ultimaVersao: 5 })).toBeNull();
    expect(versaoParaReenviar({ versaoDoModelo: 5 })).toBeNull();
  });
});

describe('Clientes bloqueados', () => {
  const env = (id, extra) => ({ id, leadId: `l-${id}`, contratoId: `c-${id}`, nomeDoAluno: id, status: 'enviado', bloquear: true, expiraEm: AGORA + DIA, ...extra });
  it('separa os bloqueados dos que vão bloquear, e deixa de fora quem não trava', () => {
    const docs = [
      env('velho', { bloqueiaEm: AGORA - 5 * DIA }),
      env('novo', { bloqueiaEm: AGORA - DIA, abertoEm: AGORA - DIA }),
      env('logo', { bloqueiaEm: AGORA + 2 * DIA }),
      env('longe', { bloqueiaEm: AGORA + 10 * DIA }),
      env('semTrava', { bloquear: false, bloqueiaEm: AGORA - DIA }),
      env('assinou', { status: 'assinado', bloqueiaEm: AGORA - DIA }),
    ];
    const r = listaDeBloqueados(docs, AGORA);
    expect(r.bloqueados.map((l) => l.nome)).toEqual(['velho', 'novo']);
    expect(r.bloqueados[1].abriu).toBe(true);
    expect(r.vaoBloquear.map((l) => l.nome)).toEqual(['logo']);
    expect(r.bloqueados[0].motivo).toBe('Contrato não assinado');
  });
  it('contrato cancelado ou vencido sai da lista', () => {
    const docs = [env('a', { bloqueiaEm: AGORA - DIA }), env('b', { bloqueiaEm: AGORA - DIA })];
    expect(listaDeBloqueados(docs, AGORA, 3, (id) => id !== 'c-b').bloqueados.map((l) => l.nome)).toEqual(['a']);
  });
});
