import { describe, it, expect } from 'vitest';
import {
  ENTRA_NO_STRONIZAP, ESTADO_DA_LOJA, LOJA_ACADEMIAS_DE_TESTE, diasDeTesteDe, estadoDaLoja, fimDoTesteTexto, lojaDaGestao, lojaLiberada, novoDaLoja, paginaDaLoja,
  notaDoEstado, precoTexto, seloDoEstado, usuariosTexto, podeCancelarNaLoja, textoDaPrevia, diaTexto,
  podeDesfazerNaLoja, canceladoAte,
} from '../loja.js';

const TESTE = LOJA_ACADEMIAS_DE_TESTE[0];

describe('lojaLiberada', () => {
  it('só no Stronilead, em todas as academias', () => {
    expect(lojaLiberada({ tenantId: TESTE, tenantModules: [] })).toBe(true);
    expect(lojaLiberada({ tenantId: TESTE, tenantModules: ['faltosos'] })).toBe(false);
    expect(lojaLiberada({ tenantId: 'shape-one', tenantModules: [] })).toBe(true);
    expect(lojaLiberada({ tenantId: 'shape-one', tenantModules: ['faltosos'] })).toBe(false);
    expect(lojaLiberada({ tenantId: TESTE, superAdminOnly: true })).toBe(false);
    expect(lojaLiberada(null)).toBe(false);
  });
});

describe('a Loja da STRONIX Gestão', () => {
  const gestor = { tenantId: 'stronix-crm-app', tenantModules: ['faltosos'], role: 'admin' };
  const doStronilead = { ...gestor, tenantModules: [] };
  it('é de quem configura a nota fiscal, e nunca do Stronilead', () => {
    expect(lojaDaGestao(gestor)).toBe(true);
    expect(lojaDaGestao({ ...gestor, role: 'consultant' })).toBe(false);
    expect(lojaDaGestao({ ...gestor, role: 'consultant', acesso: { permissoes: ['cfg.contratos'] } })).toBe(true);
    expect(lojaDaGestao(doStronilead)).toBe(false);
    expect(lojaDaGestao({ ...gestor, superAdminOnly: true })).toBe(false);
    expect(lojaDaGestao(null)).toBe(false);
  });
  it('cada sistema abre só a página do produto dele', () => {
    expect(paginaDaLoja(gestor, 'notaFiscal')).toBe('notaFiscal');
    expect(paginaDaLoja(gestor, 'stronizap')).toBe(null);
    expect(paginaDaLoja(doStronilead, 'stronizap')).toBe('stronizap');
    expect(paginaDaLoja(doStronilead, 'notaFiscal')).toBe(null);
    expect(novoDaLoja(gestor).description).toContain('nota fiscal');
    expect(novoDaLoja(doStronilead).description).toContain('Stronizap');
  });
});

const dados = (conta, extra = {}) => ({ aberta: true, podeAtivar: true, conectado: true, oferta: null, conta, ...extra });

describe('estadoDaLoja', () => {
  it('carregando, erro e Loja fechada', () => {
    expect(estadoDaLoja(null, { carregando: true })).toBe(ESTADO_DA_LOJA.CARREGANDO);
    expect(estadoDaLoja(null, { erro: new Error('x') })).toBe(ESTADO_DA_LOJA.ERRO);
    expect(estadoDaLoja({ aberta: false, podeAtivar: true })).toBe(ESTADO_DA_LOJA.FECHADA);
  });

  it('sem conta: o gestor testa, o resto pede ao gestor', () => {
    expect(estadoDaLoja(dados({ situacao: 'nenhuma' }))).toBe(ESTADO_DA_LOJA.TESTAR);
    expect(estadoDaLoja(dados({ situacao: 'nenhuma' }, { podeAtivar: false }))).toBe(ESTADO_DA_LOJA.PEDIR_AO_GESTOR);
  });

  it('com conta: teste, ativa, pausada, suspensa e desligada', () => {
    expect(estadoDaLoja(dados({ situacao: 'teste', ponteLigada: true }))).toBe(ESTADO_DA_LOJA.TESTE);
    expect(estadoDaLoja(dados({ situacao: 'ativa', ponteLigada: true }))).toBe(ESTADO_DA_LOJA.ATIVA);
    expect(estadoDaLoja(dados({ situacao: 'bloqueada', ponteLigada: true }))).toBe(ESTADO_DA_LOJA.BLOQUEADA);
    expect(estadoDaLoja(dados({ situacao: 'suspensa', ponteLigada: true }))).toBe(ESTADO_DA_LOJA.SUSPENSA);
    // Desligada aqui (chave revogada) ou lá (crmEnabled falso).
    expect(estadoDaLoja(dados({ situacao: 'ativa', ponteLigada: true }, { conectado: false }))).toBe(ESTADO_DA_LOJA.DESLIGADA);
    expect(estadoDaLoja(dados({ situacao: 'teste', ponteLigada: false }))).toBe(ESTADO_DA_LOJA.DESLIGADA);
  });

  it('quem já tem conta entra pelo botão, menos a suspensa', () => {
    expect(ENTRA_NO_STRONIZAP.has(ESTADO_DA_LOJA.TESTE)).toBe(true);
    expect(ENTRA_NO_STRONIZAP.has(ESTADO_DA_LOJA.BLOQUEADA)).toBe(true);
    expect(ENTRA_NO_STRONIZAP.has(ESTADO_DA_LOJA.SUSPENSA)).toBe(false);
    expect(ENTRA_NO_STRONIZAP.has(ESTADO_DA_LOJA.TESTAR)).toBe(false);
  });

  it('uma leitura nova falhando mantém o que já se sabia', () => {
    const d = dados({ situacao: 'ativa', ponteLigada: true });
    expect(estadoDaLoja(d, { carregando: true, erro: new Error('x') })).toBe(ESTADO_DA_LOJA.ATIVA);
  });
});

describe('textos', () => {
  it('preço em reais, com centavos só quando há', () => {
    expect(precoTexto(19700)).toBe('R$ 197');
    expect(precoTexto(19790)).toBe('R$ 197,90');
    expect(precoTexto(19705)).toBe('R$ 197,05');
    expect(precoTexto(129900)).toBe('R$ 1.299');
    expect(precoTexto(null)).toBeNull();
    expect(precoTexto(-1)).toBeNull();
  });

  it('usuários do plano: "para até 3 usuários", e nada sem o número', () => {
    expect(usuariosTexto({ usuarios: 3 })).toBe('para até 3 usuários');
    expect(usuariosTexto({ usuarios: 1 })).toBe('para 1 usuário');
    expect(usuariosTexto({ usuarios: null })).toBeNull();
    expect(usuariosTexto({ usuarios: -1 })).toBeNull();
    expect(usuariosTexto(null)).toBeNull();
  });

  it('dias de teste: os da oferta, senão 7', () => {
    expect(diasDeTesteDe({ oferta: { diasDeTeste: 7 } })).toBe(7);
    expect(diasDeTesteDe({ oferta: { diasDeTeste: 14 } })).toBe(14);
    expect(diasDeTesteDe({ oferta: null })).toBe(7);
    expect(diasDeTesteDe(null)).toBe(7);
  });

  it('fim do teste no dia de Brasília', () => {
    // 02:00 UTC de 19/12 ainda é 18/12 em Brasília.
    expect(fimDoTesteTexto('2026-12-19T02:00:00.000Z')).toBe('18/12');
    expect(fimDoTesteTexto('lixo')).toBeNull();
  });

  it('selo e nota de cada estado', () => {
    const d = dados({ situacao: 'teste', testeAte: '2026-12-18T16:00:00.000Z', ponteLigada: true });
    expect(seloDoEstado(ESTADO_DA_LOJA.TESTE, d)).toBe('Em teste até 18/12');
    expect(seloDoEstado(ESTADO_DA_LOJA.TESTAR, d)).toBe('7 dias grátis');
    expect(seloDoEstado(ESTADO_DA_LOJA.ATIVA, d)).toBe('Ativo');
    expect(notaDoEstado(ESTADO_DA_LOJA.PEDIR_AO_GESTOR, d)).toBe('Quem ativa o teste é o gestor da academia.');
    expect(notaDoEstado(ESTADO_DA_LOJA.TESTAR, d)).toBe('Sem cartão. 7 dias para testar com a equipe.');
    expect(notaDoEstado(ESTADO_DA_LOJA.ATIVA, d)).toBeNull();
  });
});

describe('cancelamento na Loja', () => {
  const conta = { situacao: 'ativa', ponteLigada: true, assinante: true, acessoAte: null };
  it('o selo e a nota dizem até quando vai o acesso cancelado', () => {
    const d = { conta: { ...conta, acessoAte: '2027-01-15' } };
    expect(diaTexto('2027-01-15')).toBe('15/01');
    expect(diaTexto('15/01/2027')).toBeNull();
    expect(seloDoEstado(ESTADO_DA_LOJA.ATIVA, d)).toBe('Cancelado · acesso até 15/01');
    expect(notaDoEstado(ESTADO_DA_LOJA.ATIVA, d)).toContain('funciona até 15/01');
  });

  it('a pausa diz o motivo certo', () => {
    const nota = (bloqueio) => notaDoEstado(ESTADO_DA_LOJA.BLOQUEADA, { conta: { situacao: 'bloqueada', bloqueio } });
    expect(nota('TRIAL_EXPIRED')).toContain('O teste acabou');
    expect(nota('SUBSCRIPTION_ENDED')).toContain('cancelada e terminou');
    expect(nota('PAYMENT_OVERDUE')).toContain('mensalidade em aberto');
    expect(nota(null)).toContain('mensalidade em aberto');
  });

  it('só o gestor, com assinatura e sem cancelamento marcado, vê o Cancelar', () => {
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.ATIVA, { podeCancelar: true, conta })).toBe(true);
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.ATIVA, { podeCancelar: false, conta })).toBe(false);
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.ATIVA, { podeCancelar: true, conta: { ...conta, assinante: false } })).toBe(false);
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.ATIVA, { podeCancelar: true, conta: { ...conta, acessoAte: '2027-01-15' } })).toBe(false);
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.TESTE, { podeCancelar: true, conta })).toBe(false);
  });

  it('a prévia em palavras', () => {
    expect(textoDaPrevia({ tipo: 'fim_do_periodo', ultimoDia: '2027-01-15' })).toContain('até 15/01');
    expect(textoDaPrevia({ tipo: 'desfazer_ativacao', ultimoDia: null })).toContain('nada é cobrado');
    expect(textoDaPrevia({ tipo: 'atrasada', ultimoDia: '2026-12-11' })).toContain('acaba na hora');
    expect(textoDaPrevia(null)).toBeNull();
  });
});

describe('Stronizap no boleto do Stronilead', () => {
  const boleto = (conta) => ({ podeCancelar: true, conta: { ponteLigada: true, assinante: false, cobranca: 'stronilead', ...conta } });

  it('o gestor cancela também no teste, e nunca duas vezes', () => {
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.TESTE, boleto({ situacao: 'teste' }))).toBe(true);
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.ATIVA, boleto({ situacao: 'ativa' }))).toBe(true);
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.TESTE, boleto({ situacao: 'teste', acessoAte: '2026-12-18' }))).toBe(false);
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.TESTE, { ...boleto({ situacao: 'teste' }), podeCancelar: false })).toBe(false);
    expect(podeCancelarNaLoja(ESTADO_DA_LOJA.BLOQUEADA, boleto({ situacao: 'bloqueada' }))).toBe(false);
  });

  it('o teste cancelado mostra até quando, e o cancelado que terminou ainda desfaz', () => {
    const d = boleto({ situacao: 'teste', acessoAte: '2026-12-18' });
    expect(canceladoAte(ESTADO_DA_LOJA.TESTE, d)).toBe('18/12');
    expect(seloDoEstado(ESTADO_DA_LOJA.TESTE, d)).toBe('Cancelado · acesso até 18/12');
    expect(podeDesfazerNaLoja(ESTADO_DA_LOJA.TESTE, d)).toBe(true);
    expect(podeDesfazerNaLoja(ESTADO_DA_LOJA.BLOQUEADA, boleto({ situacao: 'bloqueada', bloqueio: 'SUBSCRIPTION_ENDED' }))).toBe(true);
    expect(podeDesfazerNaLoja(ESTADO_DA_LOJA.BLOQUEADA, boleto({ situacao: 'bloqueada', bloqueio: 'PAYMENT_OVERDUE' }))).toBe(false);
    // A conta cobrada pelo Stronizap desfaz lá depois do fim, como antes.
    expect(podeDesfazerNaLoja(ESTADO_DA_LOJA.BLOQUEADA, { podeCancelar: true, conta: { situacao: 'bloqueada', bloqueio: 'SUBSCRIPTION_ENDED' } })).toBe(false);
  });

  it('as notas falam do boleto do Stronilead', () => {
    expect(notaDoEstado(ESTADO_DA_LOJA.TESTE, boleto({ situacao: 'teste' }))).toContain('entra sozinho na mensalidade do Stronilead');
    expect(notaDoEstado(ESTADO_DA_LOJA.ATIVA, boleto({ situacao: 'ativa', acessoAte: '2027-01-09' }))).toContain('sai da mensalidade do Stronilead');
    expect(notaDoEstado(ESTADO_DA_LOJA.BLOQUEADA, boleto({ situacao: 'bloqueada', bloqueio: 'PAYMENT_OVERDUE' }))).toContain('Plano e faturas');
    // Sem o boleto, o teste segue como antes.
    expect(notaDoEstado(ESTADO_DA_LOJA.TESTE, { conta: { situacao: 'teste' } })).toContain('Escolha um plano');
  });

  it('a prévia do boleto em palavras', () => {
    expect(textoDaPrevia({ tipo: 'boleto', ultimoDia: '2026-12-18', noTeste: true, saiDe: null })).toContain('nada é cobrado');
    expect(textoDaPrevia({ tipo: 'boleto', ultimoDia: '2027-01-09', noTeste: false, saiDe: '2027-01-10' })).toContain('a partir do boleto de 10/01');
    expect(textoDaPrevia({ tipo: 'boleto', ultimoDia: '2026-12-28', noTeste: false, saiDe: null })).toContain('para hoje, 28/12');
    expect(textoDaPrevia({ tipo: 'boleto', ultimoDia: null })).toBeNull();
  });
});

