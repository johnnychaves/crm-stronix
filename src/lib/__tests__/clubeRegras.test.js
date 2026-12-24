import { describe, it, expect } from 'vitest';
import { clubeLigado, configDoClube, contaDesde, desdeAoLigar, ganhoAoLigar, pixAoMudar, pixDoPlano, pixLigados, planosDoPix } from '../clube/config.js';
import { camposDoPremio, DESENHOS, PREMIOS_PRONTOS, premiosDe, premiosDoApp, problemaDoPremio, rascunhoDe, RASCUNHO_NOVO } from '../clube/premios.js';
import {
  bloqueioDe, codigoLivre, devolver, diasNoMes, extratoDe, gastar, mesAnterior, novaEntrada, resgateVenceu, saldoDe, vencimentosDe,
} from '../clube/pontos.js';
import { acertoDoAmigo, acertoDoPix, amigoConta, cartaoDoAmigo, fatosDoAmigo } from '../clube/amigos.js';

const HOJE = '2026-12-24';
const dia = (d) => new Date(`${d}T12:00:00-03:00`);
const MODS = [{ id: 'm1', name: 'Musculação' }, { id: 'm2', name: 'Funcional' }, { id: 'm3', name: 'Pilates' }, { id: 'm4', name: 'Boxe' }];

const plano = (id, modalityIds, extra = {}) => ({ id, name: `Plano ${id}`, durationMonths: 12, modalityIds, ...extra });

describe('clube: configuração', () => {
  it('sem documento é desligado e tem os valores aprovados', () => {
    const c = configDoClube(null);
    expect(c.ligada).toBe(false);
    expect(c.ganhos).toMatchObject({
      primeiraAula: { ligada: true, pontos: 50 }, fechouPlano: { ligada: true, pontos: 200 },
      frequencia: { ligada: true, pontos: 20, minimo: 12 }, emDia: { ligada: false, pontos: 10 },
    });
    expect(c.prazos).toEqual({ meses: 12, diasCodigo: 30, diasPix: 7 });
  });
  it('só o true com o dia de início liga', () => {
    expect(clubeLigado({ ligada: true })).toBe(false);
    expect(clubeLigado({ ligada: 'sim', desde: HOJE })).toBe(false);
    expect(clubeLigado({ ligada: true, desde: HOJE })).toBe(true);
  });
  it('ligar guarda o dia; desligar e trocar o valor não mexem nele', () => {
    expect(ganhoAoLigar({ ligada: false }, true, HOJE)).toEqual({ ligada: true, desde: HOJE });
    expect(ganhoAoLigar({ ligada: true }, false, HOJE)).toEqual({ ligada: false, desligadaEm: HOJE });
    const ligado = { ligado: true, centavos: 5000 };
    expect(pixAoMudar(ligado, { ligado: true, centavos: 6000 }, HOJE)).toEqual({ ligado: true, centavos: 6000 });
    expect(pixAoMudar(ligado, { ligado: false, centavos: 5000 }, HOJE)).toEqual({ ligado: false, centavos: 5000, desligadaEm: HOJE });
    expect(pixAoMudar({ ligado: false, centavos: 5000 }, ligado, HOJE)).toEqual({ ...ligado, desde: HOJE });
    expect(pixAoMudar({ ligado: false, centavos: 0 }, ligado, HOJE)).toEqual({ ...ligado, desde: HOJE });
    const c = configDoClube({ ligada: true, desde: '2026-12-01', ganhos: { emDia: { ligada: true, desde: '2026-12-10' } } });
    expect(contaDesde(c, c.ganhos.emDia)).toBe('2026-12-10');
    expect(contaDesde(c, c.ganhos.frequencia)).toBe('2026-12-01');
  });
  it('desligar sem querer e ligar no mesmo dia não perde a contagem do mês', () => {
    const c = configDoClube({ ligada: true, desde: '2026-12-01', ganhos: { frequencia: { ligada: false, desligadaEm: HOJE } }, pix: { m1: { ligado: false, centavos: 5000, desligadaEm: HOJE } } });
    expect(ganhoAoLigar(c.ganhos.frequencia, true, HOJE)).toEqual({ ligada: true });
    expect(pixAoMudar(c.pix.m1, { ligado: true, centavos: 5000 }, HOJE)).toEqual({ ligado: true, centavos: 5000 });
    expect(ganhoAoLigar(c.ganhos.frequencia, true, '2027-01-10')).toEqual({ ligada: true, desde: '2027-01-10' });
  });
  it('valor fora do limite cai no padrão', () => {
    const c = configDoClube({ ganhos: { primeiraAula: { pontos: -5 }, frequencia: { minimo: 90, pontos: 1.5 } }, prazos: { meses: 0 } });
    expect(c.ganhos.primeiraAula.pontos).toBe(50);
    expect(c.ganhos.frequencia).toMatchObject({ ligada: true, pontos: 20, minimo: 12 });
    expect(c.prazos.meses).toBe(12);
  });
  // Johnny, 24/12/2026: escolher plano por plano quais dão o Pix.
  it('o plano em que ninguém mexeu paga como antes, e o gravado vence', () => {
    const planos = [plano('Start', ['m1']), plano('Move', ['m2']), plano('Tudo', ['m1', 'm3']), plano('Flex', ['m1'], { durationMonths: 1 }), plano('Boxe', ['m4'])];
    const pagam = (dados) => pixLigados(configDoClube(dados), planos, MODS).map((p) => [p.nome, p.centavos]);
    expect(pagam(null)).toEqual([['Tudo', 15000], ['Move', 10000], ['Start', 5000]]);
    // O que já estava gravado por modalidade continua valendo até alguém mexer no plano.
    expect(pagam({ pix: { m2: { ligado: true, centavos: 8000 }, m1: { ligado: false, centavos: 5000 } } })).toEqual([['Tudo', 15000], ['Move', 8000]]);
    expect(pagam({ pixPlanos: { Tudo: { ligado: false, centavos: 15000 }, Flex: { ligado: true, centavos: 2000 }, Start: { ligado: true, centavos: 6000 } } }))
      .toEqual([['Move', 10000], ['Start', 6000], ['Flex', 2000]]);
  });
  it('o plano curto nasce desligado, já com o valor de sugestão', () => {
    expect(pixDoPlano(configDoClube(null), plano('Flex', ['m3'], { durationMonths: 1 }), MODS)).toEqual({ ligado: false, centavos: 15000 });
    expect(pixDoPlano(configDoClube(null), plano('Boxe', ['m4']), MODS)).toEqual({ ligado: false, centavos: 0 });
    expect(pixDoPlano(configDoClube(null), plano('Vazio', []), MODS)).toEqual({ ligado: false, centavos: 0 });
  });
  it('o plano fora de venda sai do app e da lista', () => {
    const planos = [plano('Velho', ['m1'], { active: false }), plano('Novo', ['m1'])];
    expect(pixLigados(configDoClube(null), planos, MODS).map((p) => p.nome)).toEqual(['Novo']);
    expect(planosDoPix(planos, MODS).flatMap((g) => g.planos.map((p) => p.id))).toEqual(['Novo']);
  });
  it('a lista vem por modalidade, o mais longo antes, e a que tem várias no fim', () => {
    const planos = [plano('Flex', ['m1'], { durationMonths: 1, order: 1 }), plano('B', ['m1'], { order: 3 }), plano('A', ['m1'], { order: 2 }), plano('Tudo', ['m1', 'm3']), plano('Solto', []), plano('Move', ['m2'])];
    expect(planosDoPix(planos, MODS).map((g) => [g.nome, g.planos.map((p) => p.id)])).toEqual([
      ['Musculação', ['A', 'B', 'Flex']], ['Funcional', ['Move']], ['Mais de uma modalidade', ['Tudo']], ['Sem modalidade', ['Solto']],
    ]);
    expect(planosDoPix(null, null)).toEqual([]);
  });
  it('mudar o valor de um plano leva junto o dia em que o Pix da modalidade começou', () => {
    const antes = { ligado: true, centavos: 5000, desde: '2026-12-10' };
    expect(pixAoMudar(antes, { ligado: true, centavos: 7000 }, HOJE)).toEqual({ ligado: true, centavos: 7000, desde: '2026-12-10' });
    expect(pixAoMudar({ ...antes, ligado: false, desligadaEm: HOJE }, antes, HOJE)).toEqual({ ligado: true, centavos: 5000, desde: '2026-12-10' });
    expect(pixAoMudar({ ...antes, ligado: false, desligadaEm: '2026-12-20' }, antes, HOJE)).toEqual({ ligado: true, centavos: 5000, desde: HOJE });
  });

  // Bug de 24/12/2026: na STRONIX a modalidade se chama "Treinamento funcional",
  // e o Pix dela nascia desligado e em R$ 0, porque o nome tinha de ser igual.
  it('acha o Pix padrão pela palavra no nome da modalidade', () => {
    const pix = (name) => pixDoPlano(configDoClube(null), plano('p', ['x']), [{ id: 'x', name }]);
    expect(pix('Treinamento funcional')).toEqual({ ligado: true, centavos: 10000 });
    expect(pix('Musculação livre')).toEqual({ ligado: true, centavos: 5000 });
    expect(pix('Pilates (aparelhos)')).toEqual({ ligado: true, centavos: 15000 });
    expect(pix('Boxe')).toEqual({ ligado: false, centavos: 0 });
    expect(pix('Musculação e funcional')).toEqual({ ligado: false, centavos: 0 });
  });
  it('religar em até 30 dias continua a contagem; depois recomeça', () => {
    expect(desdeAoLigar(null, HOJE)).toBe(HOJE);
    expect(desdeAoLigar({ desde: '2026-10-01', desligadaEm: '2026-11-24' }, HOJE)).toBe('2026-10-01');
    expect(desdeAoLigar({ desde: '2026-10-01', desligadaEm: '2026-11-23' }, HOJE)).toBe(HOJE);
  });
});

describe('clube: prêmios', () => {
  it('os prontos valem sem documento, e os três extras nascem fora do app', () => {
    const todos = premiosDe([]);
    expect(todos).toHaveLength(PREMIOS_PRONTOS.length);
    expect(todos.filter((p) => !p.ativo).map((p) => p.nome).sort()).toEqual(['Scoop de pré-treino', 'Scoop de whey', 'Whey protein']);
    expect(premiosDoApp(todos).map((p) => p.nome)).not.toContain('Whey protein');
    const desenhos = new Set(DESENHOS.map((d) => d.id));
    expect(todos.every((p) => desenhos.has(p.desenho) && !problemaDoPremio(rascunhoDe(p)))).toBe(true);
  });
  it('o documento vence o pronto, o excluído some e o novo entra pela ordem do preço', () => {
    const l = premiosDe([
      { id: 'pronto-agua-sem-gas', pontos: 60 }, { id: 'pronto-camiseta', excluido: true },
      { id: 'x1', nome: 'Toalha', pontos: 55, desenho: 'nada', ativo: true },
    ]);
    expect(l.find((p) => p.id === 'pronto-agua-sem-gas')).toMatchObject({ nome: 'Água sem gás', pontos: 60, estoque: null });
    expect(l.some((p) => p.id === 'pronto-camiseta')).toBe(false);
    expect(l.find((p) => p.id === 'x1')).toMatchObject({ desenho: 'presente', estoque: null });
    expect(l.map((p) => p.pontos)).toEqual([...l.map((p) => p.pontos)].sort((a, b) => a - b));
  });
  it('estoque zerado sai do app e continua na tela', () => {
    const l = premiosDe([{ id: 'pronto-agua-sem-gas', estoque: 0 }]);
    expect(l.some((p) => p.id === 'pronto-agua-sem-gas')).toBe(true);
    expect(premiosDoApp(l).some((p) => p.id === 'pronto-agua-sem-gas')).toBe(false);
  });
  it('editar grava só o que mudou, e o estoque só quando mexeram nele', () => {
    const p = premiosDe([{ id: 'pronto-agua-sem-gas', estoque: 10 }]).find((x) => x.id === 'pronto-agua-sem-gas');
    expect(camposDoPremio({ ...rascunhoDe(p), pontos: '55' }, p)).toEqual({ pontos: 55 });
    expect(camposDoPremio({ ...rascunhoDe(p), estoque: '' }, p)).toEqual({ estoque: null });
  });
  it('diz o que falta no prêmio', () => {
    expect(problemaDoPremio(RASCUNHO_NOVO).campo).toBe('nome');
    expect(problemaDoPremio({ ...RASCUNHO_NOVO, nome: 'Toalha' }).campo).toBe('pontos');
    expect(problemaDoPremio({ ...RASCUNHO_NOVO, nome: 'toalha', pontos: '10' }, [{ nome: 'Toalha' }]).campo).toBe('nome');
    expect(problemaDoPremio({ ...RASCUNHO_NOVO, nome: 'Toalha', pontos: '10', estoque: '-1' }).campo).toBe('estoque');
    expect(problemaDoPremio({ ...RASCUNHO_NOVO, nome: 'Toalha', pontos: '10' })).toBeNull();
  });
});

const ent = (id, pontos, venceEm, extra = {}) => ({ id, tipo: 'aula', pontos, restam: pontos, dia: '2026-01-10', venceEm, amigoNome: 'Ana S.', ...extra });

describe('clube: pontos', () => {
  it('a entrada vence 12 meses depois e vale até o próprio dia', () => {
    const e = { id: 'a', ...novaEntrada({ tipo: 'aula', leadId: 'l', pontos: 50, dia: '2026-01-10', meses: 12 }) };
    expect(e.venceEm).toBe('2027-01-10');
    expect(saldoDe([e], '2027-01-10')).toBe(50);
    expect(saldoDe([e], '2027-01-11')).toBe(0);
  });
  it('gasta primeiro o que vence antes e nunca o vencido', () => {
    const l = [ent('c', 200, '2027-06-01'), ent('a', 50, '2027-01-10'), ent('velho', 500, '2026-12-23')];
    expect(gastar(l, 80, HOJE)).toEqual([{ id: 'a', pontos: 50, restam: 0 }, { id: 'c', pontos: 30, restam: 170 }]);
    expect(gastar(l, 251, HOJE)).toBeNull();
    expect(gastar(l, 0, HOJE)).toBeNull();
  });
  it('a devolução volta para a mesma entrada, sem passar do que ela tinha', () => {
    const l = [ent('a', 50, '2027-01-10', { restam: 0 }), ent('c', 200, '2027-06-01', { restam: 190 })];
    expect(devolver([{ id: 'a', pontos: 50 }, { id: 'c', pontos: 30 }, { id: 'sumiu', pontos: 9 }], l)).toEqual([{ id: 'a', restam: 50 }, { id: 'c', restam: 200 }]);
  });
  it('o que devolve com o prazo vencido não volta a valer', () => {
    const l = [ent('a', 50, '2026-12-20', { restam: 0 })];
    const [v] = devolver([{ id: 'a', pontos: 50 }], l);
    expect(saldoDe([{ ...l[0], ...v }], HOJE)).toBe(0);
  });
  it('junta os vencimentos do mesmo dia', () => {
    expect(vencimentosDe([ent('a', 50, '2027-01-10'), ent('b', 20, '2027-01-10'), ent('c', 5, '2027-02-01')], HOJE))
      .toEqual([{ dia: '2027-01-10', pontos: 70 }, { dia: '2027-02-01', pontos: 5 }]);
  });
  it('a soma do extrato é o saldo, com troca, vencido e troca cancelada', () => {
    const entradas = [ent('a', 50, '2026-12-01', { restam: 10 }), ent('b', 200, '2027-06-01', { restam: 190 })];
    const resgates = [
      { id: 'r1', status: 'entregue', pontos: 50, premioNome: 'Água sem gás', dia: '2026-11-01' },
      { id: 'r2', status: 'vencido', pontos: 80, premioNome: 'Isotônico', dia: '2026-10-01' },
    ];
    const x = extratoDe(entradas, resgates, HOJE);
    expect(x.reduce((s, l) => s + l.pontos, 0)).toBe(saldoDe(entradas, HOJE));
    expect(x.map((l) => l.titulo)).toEqual(['Pontos que venceram', 'Trocou por Água sem gás', 'Ana S. fez a primeira aula', 'Ana S. fez a primeira aula']);
  });
  it('sem contrato ou com parcela vencida não troca', () => {
    const lead = { currentContractId: 'k', currentContractStatus: 'ativo', currentContractStartsAt: dia('2026-01-01'), currentContractEndsAt: dia('2027-06-01') };
    const q = { agora: dia(HOJE), hojeDia: HOJE };
    expect(bloqueioDe({ lead, titulos: [], ...q })).toBeNull();
    expect(bloqueioDe({ lead, titulos: [{ status: 'aberto', vencimento: '2026-12-23' }], ...q })).toBe('parcela');
    expect(bloqueioDe({ lead, titulos: [{ status: 'aberto', vencimento: HOJE }], ...q })).toBeNull();
    expect(bloqueioDe({ lead: { ...lead, currentContractEndsAt: dia('2026-11-01') }, titulos: [], ...q })).toBe('sem_contrato');
    expect(bloqueioDe({ lead: { ...lead, currentContractStatus: 'trancado' }, titulos: [], ...q })).toBeNull();
  });
  it('o código não repete um que está aberto', () => {
    expect(codigoLivre(['1000', '1001'], () => 0)).toBe('1002');
    expect(codigoLivre(Array.from({ length: 9000 }, (_, i) => String(1000 + i)), () => 0)).toBeNull();
    expect(resgateVenceu({ status: 'aberto', valeAte: HOJE }, HOJE)).toBe(false);
    expect(resgateVenceu({ status: 'aberto', valeAte: '2026-12-23' }, HOJE)).toBe(true);
  });
  it('conta os dias do mês só a partir do começo do clube', () => {
    const p = { dias: { '2026-12-01': {}, '2026-12-10': {}, '2026-12-11': {} } };
    expect(diasNoMes(p, '2026-12-10')).toBe(2);
    expect(diasNoMes(null, '2026-12-10')).toBe(0);
    expect(mesAnterior('2027-01')).toBe('2026-12');
  });
});

describe('clube: amigos', () => {
  const config = configDoClube({ ligada: true, desde: '2026-12-01' });
  const amigo = { id: 'f1', referredById: 'l1', createdAt: dia('2026-12-05') };
  const planos = [plano('p1', ['m2'], { name: 'Plano Clube + Move' }), plano('p2', ['m1', 'm3']), plano('p3', ['m2'], { durationMonths: 1 })];
  const contrato = (extra = {}) => ({ id: 'k1', leadId: 'f1', planId: 'p1', status: 'ativo', durationMonths: 12, startsAt: dia('2026-12-10'), ...extra });
  const pago = (extra = {}) => ({ id: 't1', contratoId: 'k1', status: 'pago', recebimento: { data: '2026-12-10' }, ...extra });
  const fatos = (o = {}) => fatosDoAmigo({ aulas: [], contratos: [], titulos: [], planos, modalidades: MODS, config, ...o });

  it('só o cadastro novo, feito depois que o clube ligou', () => {
    expect(amigoConta(amigo, 'l1', '2026-12-01')).toBe(true);
    expect(amigoConta({ ...amigo, createdAt: dia('2026-11-30') }, 'l1', '2026-12-01')).toBe(false);
    expect(amigoConta({ ...amigo, importBatchId: 'b', source: 'Importação Next Fit' }, 'l1', '2026-12-01')).toBe(false);
    expect(amigoConta(amigo, 'l2', '2026-12-01')).toBe(false);
  });
  it('a primeira aula conta só com o Compareceu, e visita não conta', () => {
    const aulas = [
      { status: 'agendada', scheduledFor: dia('2026-12-08') }, { type: 'visita', status: 'attended', scheduledFor: dia('2026-12-07') },
      { status: 'attended', scheduledFor: dia('2026-12-12') }, { status: 'attended', scheduledFor: dia('2026-12-09') },
    ];
    expect(fatos({ aulas }).aulaEm).toBe('2026-12-09');
    expect(fatos({ aulas: aulas.slice(0, 2) }).aulaEm).toBeNull();
  });
  it('o plano conta com a primeira parcela paga, e o Pix libera 7 dias depois', () => {
    expect(fatos({ contratos: [contrato()] })).toMatchObject({ plano: null, pix: null });
    const f = fatos({ contratos: [contrato()], titulos: [pago({ id: 't2', recebimento: { data: '2027-01-10' } }), pago()] });
    expect(f.plano).toMatchObject({ contratoId: 'k1', pagoEm: '2026-12-10' });
    expect(f.pix).toMatchObject({ centavos: 10000, nome: 'Plano Clube + Move', liberaEm: '2026-12-17' });
  });
  it('o plano sem Pix dá só os pontos; com duas modalidades vale o Pix maior', () => {
    expect(fatos({ contratos: [contrato({ planId: 'p3', durationMonths: 1 })], titulos: [pago()] })).toMatchObject({ plano: { meses: 1 }, pix: null });
    expect(fatos({ contratos: [contrato({ planId: 'p2' })], titulos: [pago()] }).pix.centavos).toBe(15000);
  });
  it('quem decide é o plano que o amigo fechou, curto ou longo', () => {
    const c = configDoClube({ ligada: true, desde: '2026-12-01', pixPlanos: { p1: { ligado: false, centavos: 10000 }, p3: { ligado: true, centavos: 3000, desde: '2026-12-10' } } });
    const pix = (planId, cfg = c) => fatos({ contratos: [contrato({ planId })], titulos: [pago()], config: cfg }).pix;
    expect(pix('p1')).toBeNull();
    expect(pix('p3')).toMatchObject({ centavos: 3000 });
    expect(pix('p3', configDoClube({ ligada: true, desde: '2026-12-01', pixPlanos: { p3: { ligado: true, centavos: 3000, desde: '2026-12-11' } } }))).toBeNull();
    expect(pix('sumiu')).toBeNull();
  });
  it('não conta importado, renovação, transferência, avulsa nem o cancelado dentro do prazo', () => {
    const t = [pago()];
    for (const extra of [{ importSource: 'nf' }, { renewedFromId: 'k0' }, { transferidoDe: { leadId: 'z' } }, { status: 'cancelado', cancelledAt: dia('2026-12-16') }]) {
      expect(fatos({ contratos: [contrato(extra)], titulos: t }).plano).toBeNull();
    }
    expect(fatos({ contratos: [contrato()], titulos: [pago({ origem: 'cobranca' })] }).plano).toBeNull();
    expect(fatos({ contratos: [contrato({ status: 'cancelado', cancelledAt: dia('2026-12-17') })], titulos: t }).plano).not.toBeNull();
  });
  it('credita uma vez, e desfaz só o que ninguém gastou', () => {
    const base = { leadId: 'l1', amigo, nome: 'Ana S.', config };
    const cheio = { aulaEm: '2026-12-09', plano: { pagoEm: '2026-12-10' }, pix: null };
    const vazio = { aulaEm: null, plano: null, pix: null };
    const a = acertoDoAmigo({ ...base, fatos: cheio });
    expect(a.criar.map((c) => [c.id, c.dados.pontos, c.dados.venceEm])).toEqual([['aula_f1', 50, '2027-12-09'], ['plano_f1', 200, '2027-12-10']]);
    const gravados = { aula_f1: { pontos: 50, restam: 50 }, plano_f1: { pontos: 200, restam: 120 } };
    expect(acertoDoAmigo({ ...base, fatos: cheio, gravados })).toEqual({ criar: [], tirar: [], passar: [] });
    expect(acertoDoAmigo({ ...base, fatos: vazio, gravados })).toEqual({ criar: [], tirar: ['aula_f1'], passar: [] });
    const semAula = configDoClube({ ligada: true, desde: '2026-12-01', ganhos: { primeiraAula: { ligada: false } } });
    expect(acertoDoAmigo({ ...base, config: semAula, fatos: cheio }).criar.map((c) => c.id)).toEqual(['plano_f1']);
  });
  it('o Pix pago nunca muda, e o que estava a pagar cai se o pagamento foi desfeito', () => {
    const base = { leadId: 'l1', leadNome: 'Marina', amigo, nome: 'Ana S.' };
    const f = fatos({ contratos: [contrato()], titulos: [pago()] });
    expect(acertoDoPix({ ...base, fatos: f }).criar).toMatchObject({ valorCentavos: 10000, status: 'a_pagar', liberaEm: '2026-12-17' });
    expect(acertoDoPix({ ...base, fatos: f, gravado: { status: 'a_pagar', contratoId: f.pix.contratoId } })).toBeNull();
    // Desligar o Pix do plano não tira o que já foi prometido.
    expect(acertoDoPix({ ...base, fatos: { ...f, pix: null }, gravado: { status: 'a_pagar', contratoId: f.pix.contratoId } })).toBeNull();
    expect(acertoDoPix({ ...base, fatos: fatos(), gravado: { status: 'a_pagar' } })).toEqual({ cancelar: true });
    expect(acertoDoPix({ ...base, fatos: fatos(), gravado: { status: 'pago' } })).toBeNull();
    expect(acertoDoPix({ ...base, fatos: f, gravado: { status: 'cancelado' } }).criar.status).toBe('a_pagar');
  });
  it('o cartão do amigo diz em que passo ele está', () => {
    const c = (f, hojeDia = HOJE) => cartaoDoAmigo({ amigo, nome: 'Ana S.', fatos: f, hojeDia });
    expect(c(fatos(), '2026-12-07')).toMatchObject({ passo: 0, linha: 'Cadastrou no dia 05/12. A academia vai chamar.' });
    expect(c(fatos()).linha).toBe('Cadastrou no dia 05/12.');
    expect(c({ aulaEm: '2026-12-09', plano: null, pix: null })).toMatchObject({ passo: 1, linha: 'Fez a primeira aula no dia 09/12.' });
    expect(c(fatos({ contratos: [contrato()], titulos: [pago()] }))).toMatchObject({ passo: 2, linha: 'Fechou o Plano Clube + Move.', pix: null });
  });
});
