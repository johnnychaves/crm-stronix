// As regras puras das mensagens automáticas (src/lib/mensagens): o texto, os
// modelos prontos, a validação do editor e quem recebe cada automação.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GATILHOS, VARIAVEIS } from '../mensagens/catalogo.js';
import { preencher, variaveisDoTexto, variaveisDesconhecidas } from '../mensagens/texto.js';
import { MODELOS, MODELOS_RECOMENDADOS } from '../mensagens/modelos.js';
import {
  camposParaGravar, faltaTexto, problemaDaAutomacao, quandoTexto, rascunhoDoModelo, rascunhoEmBranco, trocarGatilho, trocarReferencia,
} from '../mensagens/automacoes.js';
import { AJUSTES_PADRAO, janelaTexto, normalizarAjustes, problemaDosAjustes } from '../mensagens/ajustes.js';
import { linkDaParcela, quandoRelativo, quemRecebe } from '../mensagens/publico.js';

describe('texto', () => {
  it('lê as variáveis e acha as que o gatilho não conhece', () => {
    expect(variaveisDoTexto('Oi, [primeiro_nome]! [valor] [primeiro_nome]')).toEqual(['primeiro_nome', 'valor']);
    expect(variaveisDesconhecidas('[valor] e [volta]', 'parcela_vencimento')).toEqual(['volta']);
  });

  it('sem o link de pagamento, a linha do link sai da mensagem', () => {
    const texto = 'Oi, [primeiro_nome]!\n\nPara pagar agora: [link_pagamento]\n\nEquipe [academia]';
    expect(preencher(texto, { primeiro_nome: 'Ana', academia: 'STRONIX' })).toEqual({ texto: 'Oi, Ana!\n\nEquipe STRONIX', faltam: [] });
    expect(preencher(texto, { primeiro_nome: 'Ana', academia: 'STRONIX', link_pagamento: 'https://x.y/1' }).texto)
      .toBe('Oi, Ana!\n\nPara pagar agora: https://x.y/1\n\nEquipe STRONIX');
  });

  it('a variável obrigatória sem valor segura a mensagem', () => {
    expect(preencher('Sua parcela de [valor]', {})).toEqual({ texto: 'Sua parcela de [valor]', faltam: ['valor'] });
  });

  it('só o link de pagamento, o comprovante e o consultor são opcionais', () => {
    expect(Object.values(VARIAVEIS).filter((v) => v.opcional).map((v) => v.id).sort()).toEqual(['consultor', 'link_comprovante', 'link_pagamento']);
  });
});

describe('modelos prontos', () => {
  it('todo modelo passa na validação, com variáveis do próprio gatilho', () => {
    for (const m of MODELOS) {
      expect(GATILHOS[m.gatilho], m.id).toBeTruthy();
      const r = rascunhoDoModelo(m);
      // O editor deixa ligar o canal que o modelo não marcou: os três textos existem.
      expect(problemaDaAutomacao({ ...r, canais: ['app', 'zap', 'email'] }, AJUSTES_PADRAO), m.id).toBeNull();
    }
  });

  it('os ids não se repetem, e seis vêm marcados na primeira abertura', () => {
    expect(new Set(MODELOS.map((m) => m.id)).size).toBe(MODELOS.length);
    expect(MODELOS_RECOMENDADOS).toEqual(['parcela_3_dias', 'parcela_hoje', 'parcela_vencida', 'boas_vindas', 'contrato_15_dias', 'aniversario']);
  });
});

describe('automação', () => {
  const base = () => ({ ...rascunhoEmBranco(), nome: 'Lembrete', gatilho: 'parcela_vencimento', quando: { referencia: 'antes', dias: [3], hora: '09:00' }, canais: ['zap'], textos: { app: '', zap: 'Oi [primeiro_nome]', email: '', assunto: '' } });

  it('diz o que falta no rodapé', () => {
    expect(faltaTexto(rascunhoEmBranco())).toBe('Falta: nome, o que dispara e um canal.');
    expect(faltaTexto({ ...base(), canais: [] })).toBe('Falta: um canal.');
    expect(faltaTexto(base())).toBeNull();
  });

  it('recusa dia fora do limite, horário fora da janela e texto vazio do canal marcado', () => {
    expect(problemaDaAutomacao(base())).toBeNull();
    expect(problemaDaAutomacao({ ...base(), quando: { referencia: 'antes', dias: [31], hora: '09:00' } }).campo).toBe('quando');
    expect(problemaDaAutomacao({ ...base(), quando: { referencia: 'antes', dias: [3], hora: '21:00' } }, AJUSTES_PADRAO).texto).toMatch('entre 08:00 e 20:00');
    expect(problemaDaAutomacao({ ...base(), canais: ['zap', 'email'] }).campo).toBe('texto-email');
    expect(problemaDaAutomacao({ ...base(), textos: { ...base().textos, zap: 'Volta em [volta]' } }).texto).toMatch('[volta]');
  });

  it('cada canal é independente: só grava os marcados, na ordem do catálogo', () => {
    const c = camposParaGravar({ ...base(), canais: ['email', 'zap'], textos: { app: '', zap: 'a', email: 'b', assunto: 'c' } });
    expect(c.canais).toEqual(['zap', 'email']);
    expect(c.tipo).toBe('servico');
    expect(c.publico).toEqual({ soDeContrato: false });
  });

  it('o texto do "quando"', () => {
    expect(quandoTexto(base())).toBe('3 dias antes do vencimento, às 09:00');
    expect(quandoTexto({ gatilho: 'parcela_vencimento', quando: { referencia: 'depois', dias: [10, 3], hora: '10:00' } })).toBe('3 e 10 dias depois do vencimento, às 10:00');
    expect(quandoTexto({ gatilho: 'aniversario', quando: { referencia: 'no_dia', dias: [0], hora: '08:30' } })).toBe('No dia do aniversário, às 08:30');
    expect(quandoTexto({ gatilho: 'contrato_venda', quando: { referencia: 'fato', dias: [], hora: null } })).toBe('Na hora da venda');
  });

  it('trocar o gatilho leva o quando ao padrão dele', () => {
    expect(trocarGatilho(base(), 'contrato_venda').quando).toEqual({ referencia: 'fato', dias: [], hora: null });
    expect(trocarGatilho(base(), 'contrato_venda').publico).toEqual({ venda: 'nova' });
    expect(trocarReferencia(base(), 'no_dia').quando.dias).toEqual([0]);
  });
});

describe('ajustes', () => {
  it('o padrão é segunda a sábado, das 8h às 20h, 2 por aluno, nascendo sem a primeira escolha', () => {
    expect(normalizarAjustes(null)).toEqual({
      horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6], maxPorAluno: 2, comecou: false, zapCanalId: null, zapCanalNome: null,
    });
    expect(janelaTexto(normalizarAjustes(null))).toBe('de segunda a sábado, das 08:00 às 20:00');
    expect(normalizarAjustes({ horaInicio: '20:00', horaFim: '08:00' }).horaInicio).toBe('08:00');
    expect(problemaDosAjustes({ ...AJUSTES_PADRAO, dias: [] })).toMatch('dia');
  });

  it('o WhatsApp das automações só vale com o id de canal no formato certo', () => {
    const id = '0f8e2c1a-1b2c-4d5e-8f90-123456789abc';
    expect(normalizarAjustes({ zapCanalId: id, zapCanalNome: '  Automações  ' })).toMatchObject({ zapCanalId: id, zapCanalNome: 'Automações' });
    expect(normalizarAjustes({ zapCanalId: id })).toMatchObject({ zapCanalNome: 'WhatsApp' });
    expect(normalizarAjustes({ zapCanalId: 'qualquer', zapCanalNome: 'X' })).toMatchObject({ zapCanalId: null, zapCanalNome: null });
    expect(normalizarAjustes({ zapCanalId: id, zapCanalNome: 'x'.repeat(90) }).zapCanalNome).toHaveLength(60);
  });
});

describe('quem recebe', () => {
  const hoje = '2026-12-16';
  const agora = new Date('2026-12-16T12:00:00-03:00');
  const fim = (dia) => new Date(`${dia}T00:00:00-03:00`);
  const ana = { id: 'ana', name: 'Ana Souza', whatsapp: '51999990000', email: 'ana@x.com', currentPlanName: 'Clube', currentContractEndsAt: fim('2026-12-31'), currentContractStatus: 'ativo', birthMonthDay: '12-16', currentContractStartsAt: fim('2026-01-01') };
  const bia = { id: 'bia', name: 'Bia Lima', whatsapp: '', email: 'bia@x.com', currentPlanName: 'Flow', currentContractEndsAt: fim('2027-06-01'), currentContractStatus: 'ativo', currentContractStartsAt: fim('2026-06-01') };
  const teo = {
    id: 'teo', name: 'Téo Costa', isMinor: true, birthDate: fim('2015-03-01'), whatsapp: '', guardian: { name: 'Carla Costa', phone: '51988887777' },
    currentPlanName: 'Kids', currentContractEndsAt: fim('2027-01-01'), currentContractStatus: 'ativo', currentContractStartsAt: fim('2026-01-01'),
  };
  const teste = { ...ana, id: 'teste', name: 'Teste', teste: true };
  const titulo = (id, leadId, vencimento, extra = {}) => ({ id, leadId, vencimento, status: 'aberto', valorCentavos: 18990, rotulo: 'Parcela 3 de 12', contratoId: 'c1', ...extra });
  const dados = {
    leads: [ana, bia, teo, teste],
    titulos: [titulo('t1', 'ana', '2026-12-19'), titulo('t2', 'bia', '2026-12-19'), titulo('t3', 'teo', '2026-12-19'), titulo('t4', 'teste', '2026-12-19'), titulo('t5', 'ana', '2026-12-20')],
    contratos: [],
    academia: 'STRONIX',
  };
  const auto = { id: 'a1', gatilho: 'parcela_vencimento', quando: { referencia: 'antes', dias: [3], hora: '09:00' }, publico: {} };

  it('3 dias antes: as parcelas que vencem em hoje + 3, sem o cliente de teste', () => {
    const { linhas } = quemRecebe(auto, dados, hoje, agora);
    expect(linhas.map((l) => l.leadId)).toEqual(['ana', 'bia', 'teo']);
    expect(linhas[0].valores).toMatchObject({ primeiro_nome: 'Ana', valor: 'R$ 189,90', vencimento: '19/12', quando: 'no sábado', link_pagamento: null });
    expect(linhas[0].chave).toBe('a1:t1:antes:3');
  });

  it('cada canal vê se alcança: sem WhatsApp, só o e-mail; o menor pelo responsável', () => {
    const { linhas } = quemRecebe(auto, dados, hoje, agora);
    const bia1 = linhas.find((l) => l.leadId === 'bia');
    expect([bia1.zap, bia1.email]).toEqual([false, true]);
    const teo1 = linhas.find((l) => l.leadId === 'teo');
    expect(teo1).toMatchObject({ zap: true, email: false, viaResponsavel: true, contato: 'Carla Costa' });
  });

  it('a parcela paga ou de outro dia não entra', () => {
    const pago = { ...dados, titulos: [titulo('t1', 'ana', '2026-12-19', { status: 'pago' })] };
    expect(quemRecebe(auto, pago, hoje, agora).linhas).toEqual([]);
  });

  it('parcela recebida: a mensalidade do STRONIX Fit não manda recibo da academia', () => {
    const recebida = { id: 'a2', gatilho: 'parcela_recebida', quando: { referencia: 'fato' }, publico: {} };
    const pago = { status: 'pago', recebimento: { valorCentavos: 3990, data: hoje } };
    const r = quemRecebe(recebida, { ...dados, titulos: [titulo('t1', 'ana', hoje, pago), titulo('fit-ch_1', 'bia', hoje, { ...pago, contratoId: null, origem: 'fit' })] }, hoje, agora);
    expect(r.linhas.map((l) => l.leadId)).toEqual(['ana']);
  });

  it('aniversário de hoje com contrato valendo', () => {
    const r = quemRecebe({ gatilho: 'aniversario', quando: { referencia: 'no_dia', dias: [0], hora: '08:30' } }, dados, hoje, agora);
    expect(r.linhas.map((l) => l.leadId)).toEqual(['ana']);
  });

  it('fim do contrato em 15 dias, e a experimental ainda sem prévia', () => {
    const r = quemRecebe({ gatilho: 'contrato_fim', quando: { referencia: 'antes', dias: [15], hora: '10:00' } }, dados, hoje, agora);
    expect(r.linhas.map((l) => [l.leadId, l.valores.fim])).toEqual([['ana', '31/12']]);
    expect(quemRecebe({ gatilho: 'experimental_depois', quando: { referencia: 'depois', dias: [1], hora: '11:00' } }, dados, hoje, agora).semPrevia).toBe(true);
  });

  it('"quando" por extenso, contado do dia em que sai', () => {
    expect(quandoRelativo('2026-12-16', hoje)).toBe('hoje');
    expect(quandoRelativo('2026-12-17', hoje)).toBe('amanhã');
    expect(quandoRelativo('2026-12-30', hoje)).toBe('em 30/12');
  });
});

// Mesmo leitor de imports do faltosos.imports.test.js: a api/ vai ler estes
// arquivos para montar a fila, então nada de pacote nem Firebase.
const IMPORT_RE = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g;
const semComentario = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/.*$/gm, '$1');
describe('as regras não chegam a pacote', () => {
  it.each(['catalogo.js', 'texto.js', 'modelos.js', 'automacoes.js', 'ajustes.js', 'publico.js'])('%s', (nome) => {
    const visto = new Set();
    const pacotes = new Set();
    const visitar = (arq) => {
      if (visto.has(arq)) return;
      visto.add(arq);
      for (const m of semComentario(readFileSync(arq, 'utf8')).matchAll(IMPORT_RE)) {
        const spec = m[1] ?? m[2];
        if (spec.startsWith('.')) visitar(path.resolve(path.dirname(arq), spec));
        else pacotes.add(spec);
      }
    };
    visitar(fileURLToPath(new URL(`../mensagens/${nome}`, import.meta.url)));
    expect([...pacotes]).toEqual([]);
    expect([...visto].some((a) => a.endsWith('firebase.js') || a.endsWith('dailyGoal.js'))).toBe(false);
  });
});

describe('link de pagamento do STRONIX Pay', () => {
  const link = { id: 'pl_1', url: 'https://pay.exemplo/x', status: 'ativo', expiraEm: '2026-12-20T23:59:59-03:00' };
  it('usa o link ativo que vale até hoje ou depois', () => {
    expect(linkDaParcela(link, '2026-12-16')).toBe('https://pay.exemplo/x');
    expect(linkDaParcela(link, '2026-12-20')).toBe('https://pay.exemplo/x');
  });
  it('deixa de fora o vencido, o pago, o cancelado e o que falta conferir', () => {
    expect(linkDaParcela(link, '2026-12-21')).toBeNull();
    for (const status of ['pago', 'cancelado', 'conferir']) expect(linkDaParcela({ ...link, status }, '2026-12-16')).toBeNull();
    expect(linkDaParcela(null, '2026-12-16')).toBeNull();
    expect(linkDaParcela({ ...link, url: '' }, '2026-12-16')).toBeNull();
  });
});
