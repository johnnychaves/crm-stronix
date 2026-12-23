// A conta diária dos faltosos pela catraca (src/lib/faltosos/planoDiario.js).
// Spec: docs/superpowers/specs/2026-12-01-faltosos-pela-catraca-design.md.
import { describe, it, expect } from 'vitest';
import { planejarDia } from '../faltosos/planoDiario.js';
import { somarDias } from '../faltosos/dias.js';

// Instante escrito no horário de Brasília, e o fim de contrato como o app
// grava: meia-noite de Brasília do dia.
const brt = (s) => new Date(`${s}:00-03:00`);
const fim = (dia) => brt(`${dia}T00:00`);

const HOJE = '2026-12-02';
const AGORA = brt('2026-12-02T06:10');
const PROFS = new Set(['p1']);

const cliente = (extra = {}) => ({
  id: 'l1',
  lifecycleBucket: 'cliente',
  professorId: 'p1',
  currentContractId: 'c1',
  currentContractStatus: 'ativo',
  currentContractStartsAt: fim('2026-01-01'),
  currentContractEndsAt: fim('2027-06-01'),
  ...extra,
});
const presenca = (ultimoDia, dias = [ultimoDia]) => ({ presenca: { ultimoDia, ultimaHora: '07:00', dias } });

const rodar = (over = {}) => planejarDia({
  clientes: [cliente(presenca('2026-11-25'))],
  estados: {},
  professoresAtivos: PROFS,
  config: {},
  hojeDia: HOJE,
  agora: AGORA,
  contaAnterior: null,
  inicioHistorico: null,
  ...over,
});
const doc1 = (r) => r.estados.find((e) => e.leadId === 'l1')?.doc;

describe('planejarDia', () => {
  it('1. última presença no limite do menor marco abre o período com a tarefa', () => {
    const r = rodar();
    expect(r.estados).toHaveLength(1);
    const d = doc1(r);
    expect(d).toMatchObject({
      leadId: 'l1', status: 'faltando', inicioFalta: '2026-11-25', ultimaPresenca: '2026-11-25',
      professorId: 'p1', urgente: false, fonte: 'catraca', atualizadoNaContaDe: HOJE,
    });
    expect(d.tarefa).toMatchObject({ marco: 7, status: 'pendente', inicioFalta: '2026-11-25', criadaEm: HOJE, importacaoId: `catraca-${HOJE}` });
    expect(r.resumo).toMatchObject({ abertos: 1, subiram: 1, urgentesNovos: 0, voltaram: 0, encerrados: 0, semProfessor: 0 });
  });

  it('2. a segunda rodada do dia não muda nada', () => {
    const d = doc1(rodar());
    const r = rodar({ estados: { l1: d }, contaAnterior: HOJE });
    expect(r.estados).toEqual([]);
    expect(r.resumo).toMatchObject({ abertos: 0, subiram: 0 });
  });

  it('3. um dia depois, abaixo do marco seguinte, nada muda', () => {
    const d = doc1(rodar());
    const r = rodar({ estados: { l1: d }, contaAnterior: HOJE, hojeDia: '2026-12-03', agora: brt('2026-12-03T06:10') });
    expect(r.estados).toEqual([]);
  });

  it('4. passou do marco seguinte: a tarefa pendente sobe no mesmo card', () => {
    const d = doc1(rodar());
    const r = rodar({ estados: { l1: d }, contaAnterior: '2026-12-08', hojeDia: '2026-12-09', agora: brt('2026-12-09T06:10') });
    const novo = doc1(r);
    expect(novo.tarefa).toMatchObject({ marco: 14, status: 'pendente', criadaEm: HOJE, importacaoId: 'catraca-2026-12-09' });
    expect(novo.atualizadoNaContaDe).toBe('2026-12-09');
    expect(r.resumo).toMatchObject({ abertos: 0, subiram: 1 });
  });

  it('5. conta pulada: o marco cruzado no meio cria a tarefa igual', () => {
    const r = rodar({ contaAnterior: '2026-11-29' });
    expect(doc1(r).tarefa).toMatchObject({ marco: 7, status: 'pendente' });
  });

  it('o cliente de teste não abre período nem risco', () => {
    const r = rodar({ clientes: [cliente({ ...presenca('2026-11-25'), teste: true })] });
    expect(r.estados).toEqual([]);
    expect(r.riscos).toEqual([]);
  });

  it('6. abaixo do menor marco e sem estado: nada', () => {
    const r = rodar({ clientes: [cliente(presenca('2026-11-27'))] });
    expect(r.estados).toEqual([]);
  });

  it('7. período aberto com presença depois do início fecha como volta', () => {
    const aberto = { leadId: 'l1', status: 'faltando', inicioFalta: '2026-11-10', ultimaPresenca: '2026-11-10',
      tarefa: { marco: 14, status: 'pendente', inicioFalta: '2026-11-10' } };
    const r = rodar({ estados: { l1: aberto }, clientes: [cliente(presenca('2026-11-29', ['2026-11-10', '2026-11-28', '2026-11-29']))] });
    const d = doc1(r);
    expect(d).toMatchObject({ status: 'voltou', voltouEm: '2026-11-28', inicioFalta: '2026-11-10', ultimaPresenca: '2026-11-29' });
    expect(d.tarefa.status).toBe('voltou');
    expect(r.resumo).toMatchObject({ voltaram: 1, abertos: 0 });
    expect(r.voltas).toEqual([{ leadId: 'l1', inicioFalta: '2026-11-10', voltouEm: '2026-11-28' }]);
    expect(rodar().voltas).toEqual([]);
  });

  it('13. primeira conta, sem contaAnterior: olha 7 dias para trás, como a primeira importação', () => {
    // 10 dias sem vir: o marco de 7 caiu dentro da semana e vira tarefa.
    const dez = rodar({ clientes: [cliente(presenca('2026-11-22'))] });
    expect(doc1(dez).tarefa).toMatchObject({ marco: 7, status: 'pendente' });
    // 40 dias: o marco de 30 caiu antes da semana. Abre o período, sem tarefa.
    const quarenta = rodar({ clientes: [cliente(presenca('2026-10-23'))] });
    expect(doc1(quarenta)).toMatchObject({ status: 'faltando', inicioFalta: '2026-10-23', tarefa: null });
    expect(quarenta.resumo.subiram).toBe(0);
  });

  it('7b. voltou e a presença nova já passou do marco: abre o período novo', () => {
    const aberto = { leadId: 'l1', status: 'faltando', inicioFalta: '2026-11-10', ultimaPresenca: '2026-11-10',
      tarefa: { marco: 7, status: 'feita', inicioFalta: '2026-11-10' } };
    const r = rodar({ estados: { l1: aberto }, clientes: [cliente(presenca('2026-11-25', ['2026-11-10', '2026-11-20', '2026-11-25']))] });
    const d = doc1(r);
    expect(d).toMatchObject({ status: 'faltando', inicioFalta: '2026-11-25', voltouEm: null });
    expect(d.tarefa).toMatchObject({ marco: 7, status: 'pendente', inicioFalta: '2026-11-25' });
    expect(r.resumo).toMatchObject({ voltaram: 1, abertos: 1, subiram: 1 });
  });

  it.each([
    ['vencido', { currentContractEndsAt: fim('2026-11-20') }],
    ['cancelado', { currentContractStatus: 'cancelado' }],
    ['sem contrato', { currentContractId: null, currentContractStatus: null, currentContractStartsAt: null, currentContractEndsAt: null }],
    ['trancado', { currentContractStatus: 'trancado' }],
  ])('8. contrato %s encerra o período aberto, e sem período nada', (_, extra) => {
    const aberto = { leadId: 'l1', status: 'faltando', inicioFalta: '2026-11-10', ultimaPresenca: '2026-11-10',
      tarefa: { marco: 14, status: 'pendente', inicioFalta: '2026-11-10' } };
    const lead = cliente({ ...presenca('2026-11-10'), ...extra });
    const r = rodar({ estados: { l1: aberto }, clientes: [lead] });
    expect(doc1(r)).toMatchObject({ status: 'encerrado', urgente: false });
    expect(doc1(r).tarefa.status).toBe('encerrada');
    expect(r.resumo.encerrados).toBe(1);
    expect(rodar({ clientes: [lead] }).estados).toEqual([]);
  });

  it('8b. período aberto de quem saiu dos clientes é encerrado', () => {
    const aberto = { leadId: 'l9', status: 'faltando', inicioFalta: '2026-11-10', ultimaPresenca: '2026-11-10', tarefa: null };
    const r = rodar({ estados: { l9: aberto } });
    expect(r.estados.find((e) => e.leadId === 'l9').doc.status).toBe('encerrado');
  });

  it('9. sem presença: conta do início do contrato, nunca antes do histórico', () => {
    const doContrato = rodar({ clientes: [cliente({ currentContractStartsAt: fim('2026-11-25') })] });
    expect(doc1(doContrato)).toMatchObject({ inicioFalta: '2026-11-25', status: 'faltando' });
    const doHistorico = rodar({ clientes: [cliente()], inicioHistorico: '2026-11-25' });
    expect(doc1(doHistorico)).toMatchObject({ inicioFalta: '2026-11-25' });
    const semNada = rodar({ clientes: [cliente({ currentContractStartsAt: null })] });
    expect(semNada.estados).toEqual([]);
  });

  it('10. professor que não está ativo vira null e conta em semProfessor', () => {
    const r = rodar({ clientes: [cliente({ ...presenca('2026-11-25'), professorId: 'p-inativo' })] });
    expect(doc1(r).professorId).toBeNull();
    expect(r.resumo.semProfessor).toBe(1);
  });

  it('11. contrato terminando dentro da janela do urgente dá o selo', () => {
    const r = rodar({ clientes: [cliente({ ...presenca('2026-11-25'), currentContractEndsAt: fim('2027-01-15') })] });
    expect(doc1(r)).toMatchObject({ urgente: true, contratoTerminaEm: '2027-01-15' });
    expect(doc1(r).tarefa).toMatchObject({ marco: 7, urgente: true });
    expect(r.resumo.urgentesNovos).toBe(1);
  });

  it('12. "voltou" guardado com a mesma última presença e abaixo do marco continua', () => {
    const voltou = { leadId: 'l1', status: 'voltou', inicioFalta: '2026-11-10', ultimaPresenca: '2026-11-28', voltouEm: '2026-11-28',
      tarefa: { marco: 14, status: 'voltou', inicioFalta: '2026-11-10' } };
    const r = rodar({ estados: { l1: voltou }, clientes: [cliente(presenca('2026-11-28'))] });
    expect(r.estados).toEqual([]);
  });

  it('14. sem presença e sem vínculo na catraca: fica de fora e conta em semVinculo', () => {
    // Sem presença e sem vínculo: não abre.
    const fora = rodar({ clientes: [cliente({ currentContractStartsAt: fim('2026-11-01') })], ligados: new Set() });
    expect(fora.estados).toEqual([]);
    expect(fora.resumo.semVinculo).toBe(1);
    // Ligado e nunca passou: conta do início do contrato, como antes.
    const ligado = rodar({ clientes: [cliente({ currentContractStartsAt: fim('2026-11-01') })], ligados: new Set(['l1']) });
    expect(doc1(ligado)).toMatchObject({ status: 'faltando', inicioFalta: '2026-11-01' });
    expect(ligado.resumo.semVinculo).toBe(0);
    // Com presença no resumo, o vínculo não importa.
    expect(doc1(rodar({ ligados: new Set() }))).toMatchObject({ status: 'faltando' });
    // Período aberto de quem perdeu o vínculo fica como está.
    const aberto = { leadId: 'l1', status: 'faltando', inicioFalta: '2026-10-01', ultimaPresenca: '2026-10-01', professorId: 'p1',
      tarefa: { marco: 30, status: 'pendente', inicioFalta: '2026-10-01' } };
    const r = rodar({ estados: { l1: aberto }, clientes: [cliente()], ligados: new Set() });
    expect(r.estados).toEqual([]);
    expect(r.resumo).toMatchObject({ semVinculo: 1, encerrados: 0 });
  });
});

// Risco de abandono: o lead ganha `risco`, e o risco que vira tarefa abre o
// estado `risco` no mesmo documento dos faltosos.
// Spec: docs/superpowers/specs/2026-12-01-risco-de-abandono-design.md.
describe('planejarDia e o risco de abandono', () => {
  const ha = (...ns) => ns.map((n) => somarDias(HOJE, -n));
  // Antes: `a` vezes nas 4 semanas anteriores; agora: `b` vezes de ontem para trás.
  const padrao = (a, b) => [
    ...ha(...Array.from({ length: a }, (_, i) => 15 + (i % 4) * 7 + Math.floor(i / 4))),
    ...ha(...Array.from({ length: b }, (_, i) => 1 + i)),
  ];
  const comDias = (dias, extra = {}) => cliente({ presenca: { ultimoDia: [...dias].sort().at(-1), ultimaHora: '07:00', dias }, ...extra });
  const riscos1 = (r) => r.riscos.find((x) => x.leadId === 'l1');
  const TAREFA_DE_RISCO = {
    tipo: 'risco', status: 'pendente', marco: null, urgente: false, inicioFalta: HOJE, criadaEm: HOJE, importacaoId: `catraca-${HOJE}`,
    feitaEm: null, feitaPor: null, feitaPorNome: null, canal: null, resultado: null,
  };

  it('R1. risco alto sem estado: grava o risco no lead e abre a tarefa do professor', () => {
    const r = rodar({ clientes: [comDias(padrao(12, 2))] });
    expect(riscos1(r).risco).toMatchObject({
      nivel: 'alto', tipo: 'queda', antes: 6, agora: 2, queda: 66, desde: HOJE, calculadoEm: HOJE,
      motivo: 'Vinha 3 vezes por semana, veio só 2 nas últimas 2 semanas.',
    });
    expect(doc1(r)).toMatchObject({ leadId: 'l1', status: 'risco', professorId: 'p1', fonte: 'catraca', atualizadoNaContaDe: HOJE });
    expect(doc1(r).tarefa).toEqual(TAREFA_DE_RISCO);
    expect(r.resumo).toMatchObject({ riscosAbertos: 1, riscosFechados: 0, abertos: 0 });
  });

  it('R2. a segunda rodada do dia não muda nada', () => {
    const p = rodar({ clientes: [comDias(padrao(12, 2))] });
    const lead = comDias(padrao(12, 2), { risco: riscos1(p).risco });
    const r = rodar({ clientes: [lead], estados: { l1: doc1(p) }, contaAnterior: HOJE });
    expect(r.estados).toEqual([]);
    expect(r.riscos).toEqual([]);
  });

  it('R3. só o calculadoEm não conta como mudança; o desde fica enquanto o nível fica', () => {
    const atual = riscos1(rodar({ clientes: [comDias(padrao(12, 2))] })).risco;
    const ontem = { ...atual, calculadoEm: '2026-12-01' };
    expect(rodar({ clientes: [comDias(padrao(12, 2), { risco: ontem })] }).riscos).toEqual([]);
    // Mesmo nível com números diferentes: grava, com o desde de antes.
    const mudou = rodar({ clientes: [comDias(padrao(12, 2), { risco: { ...ontem, agora: 3, desde: '2026-11-28' } })] });
    expect(riscos1(mudou).risco).toMatchObject({ agora: 2, desde: '2026-11-28', calculadoEm: HOJE });
    // Outro nível: o desde vira hoje.
    const subiu = rodar({ clientes: [comDias(padrao(12, 2), { risco: { ...ontem, nivel: 'medio', desde: '2026-11-28' } })] });
    expect(riscos1(subiu).risco).toMatchObject({ nivel: 'alto', desde: HOJE });
  });

  it('R4. o risco que some grava null no lead e fecha a tarefa como voltou', () => {
    const p = rodar({ clientes: [comDias(padrao(12, 2))] });
    const lead = comDias(padrao(12, 6), { risco: riscos1(p).risco });
    const r = rodar({ clientes: [lead], estados: { l1: doc1(p) } });
    expect(riscos1(r)).toEqual({ leadId: 'l1', risco: null });
    expect(doc1(r)).toMatchObject({ status: 'ok' });
    expect(doc1(r).tarefa).toMatchObject({ tipo: 'risco', status: 'voltou' });
    expect(r.resumo).toMatchObject({ riscosFechados: 1 });
  });

  it('R5. sem risco e sem risco guardado: nada', () => {
    const r = rodar({ clientes: [comDias(padrao(12, 6))] });
    expect(r.riscos).toEqual([]);
    expect(r.estados).toEqual([]);
  });

  // O médio é só do aluno novo: matriculou há 25 dias e veio 1 vez.
  const novoMedio = (extra = {}) => comDias(ha(3), { clienteSince: fim(somarDias(HOJE, -25)), ...extra });

  it('R6. risco médio só vira tarefa com o tarefaMedio ligado', () => {
    const sem = rodar({ clientes: [novoMedio()] });
    expect(riscos1(sem).risco).toMatchObject({ nivel: 'medio' });
    expect(sem.estados).toEqual([]);
    const com = rodar({ clientes: [novoMedio()], config: { risco: { tarefaMedio: true } } });
    expect(doc1(com)).toMatchObject({ status: 'risco', tarefa: { tipo: 'risco', status: 'pendente' } });
  });

  it('R7. caiu de alto para médio sem o tarefaMedio: a tarefa fecha', () => {
    const p = rodar({ clientes: [comDias(padrao(12, 2))] });
    const r = rodar({ clientes: [novoMedio({ risco: riscos1(p).risco })], estados: { l1: doc1(p) } });
    expect(riscos1(r).risco).toMatchObject({ nivel: 'medio', desde: HOJE });
    expect(doc1(r)).toMatchObject({ status: 'ok', tarefa: { status: 'voltou' } });
  });

  it('R8. a tarefa que o professor já fez não volta enquanto o risco fica', () => {
    const p = rodar({ clientes: [comDias(padrao(12, 2))] });
    const feita = { ...doc1(p), tarefa: { ...doc1(p).tarefa, status: 'feita', feitaPor: 'u-prof', resultado: 'respondeu' } };
    const r = rodar({ clientes: [comDias(padrao(12, 2), { risco: riscos1(p).risco })], estados: { l1: feita } });
    expect(r.estados).toEqual([]);
  });

  it('R9. passou do marco de falta: o faltoso tem precedência, a tarefa de risco fecha e o lead perde o risco', () => {
    // Vinha toda semana e parou há 10 dias, no mesmo dia em que a tarefa de risco nasceu.
    const dia = '2026-11-22';
    const estado = { leadId: 'l1', status: 'risco', professorId: 'p1', urgente: false, contratoTerminaEm: '2027-06-01',
      tarefa: { ...TAREFA_DE_RISCO, inicioFalta: dia, criadaEm: dia, importacaoId: `catraca-${dia}` } };
    const lead = comDias(['2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15', dia], { risco: { nivel: 'alto', tipo: 'queda', desde: dia } });
    const r = rodar({ clientes: [lead], estados: { l1: estado } });
    expect(doc1(r)).toMatchObject({ status: 'faltando', inicioFalta: dia, ultimaPresenca: dia });
    expect(doc1(r).tarefa).toMatchObject({ marco: 7, status: 'pendente', inicioFalta: dia, criadaEm: HOJE });
    expect(doc1(r).tarefa.tipo).toBeUndefined();
    expect(riscos1(r)).toEqual({ leadId: 'l1', risco: null });
    expect(r.resumo).toMatchObject({ abertos: 1 });
  });

  it('R10. o faltoso aberto não ganha risco', () => {
    const r = rodar();
    expect(doc1(r).status).toBe('faltando');
    expect(r.riscos).toEqual([]);
  });

  it.each([
    ['vencido', { currentContractEndsAt: fim('2026-11-20') }],
    ['trancado', { currentContractStatus: 'trancado' }],
  ])('R11. contrato %s encerra o estado de risco e tira o risco do lead', (_, extra) => {
    const p = rodar({ clientes: [comDias(padrao(12, 2))] });
    const r = rodar({ clientes: [comDias(padrao(12, 2), { risco: riscos1(p).risco, ...extra })], estados: { l1: doc1(p) } });
    expect(doc1(r)).toMatchObject({ status: 'encerrado', tarefa: { tipo: 'risco', status: 'encerrada' } });
    expect(riscos1(r)).toEqual({ leadId: 'l1', risco: null });
    expect(r.resumo).toMatchObject({ riscosFechados: 1, encerrados: 0 });
  });

  it('R12. estado de risco de quem saiu dos clientes é encerrado', () => {
    const p = rodar({ clientes: [comDias(padrao(12, 2))] });
    const r = rodar({ clientes: [], estados: { l1: doc1(p) } });
    expect(doc1(r)).toMatchObject({ status: 'encerrado', tarefa: { status: 'encerrada' } });
    expect(r.riscos).toEqual([]);
  });

  it('R13. sem presença e sem vínculo, o risco não é medido', () => {
    const lead = cliente({ clienteSince: fim(somarDias(HOJE, -25)) });
    expect(rodar({ clientes: [lead], ligados: new Set() }).riscos).toEqual([]);
  });

  it('R14. o "voltou" guardado que vira risco continua sem reabrir o período no dia seguinte', () => {
    // Voltou entre a importação e a catraca, sem presença nova no resumo: o
    // aluno novo sem ritmo abre o risco, e o período antigo não reabre.
    // A volta foi há mais de 14 dias: a espera depois da volta já passou.
    const voltou = { leadId: 'l1', status: 'voltou', inicioFalta: '2026-11-10', ultimaPresenca: '2026-11-10', voltouEntre: { de: '2026-11-11', ate: '2026-11-15' },
      tarefa: { marco: 14, status: 'voltou', inicioFalta: '2026-11-10' } };
    const lead = cliente({ ...presenca('2026-11-10'), clienteSince: fim('2026-11-01') });
    const r = rodar({ clientes: [lead], estados: { l1: voltou }, contaAnterior: '2026-12-01' });
    expect(doc1(r)).toMatchObject({ status: 'risco', inicioFalta: '2026-11-10', voltouEntre: { de: '2026-11-11', ate: '2026-11-15' } });
    const amanha = rodar({
      clientes: [{ ...lead, risco: riscos1(r).risco }], estados: { l1: doc1(r) }, contaAnterior: HOJE,
      hojeDia: '2026-12-03', agora: brt('2026-12-03T06:10'),
    });
    expect(doc1(amanha)?.status ?? 'risco').toBe('risco');
  });

  it('R17. quem voltou da falta há menos de 14 dias não ganha tarefa de risco (o lead.risco continua medido)', () => {
    const voltou = { leadId: 'l1', status: 'voltou', professorId: 'p1', inicioFalta: somarDias(HOJE, -13), ultimaPresenca: somarDias(HOJE, -1),
      voltouEm: somarDias(HOJE, -1), tarefa: { marco: 7, status: 'feita', inicioFalta: somarDias(HOJE, -13), criadaEm: somarDias(HOJE, -6), feitaEm: fim(somarDias(HOJE, -2)) } };
    const r = rodar({ clientes: [comDias([...padrao(12, 2).filter((d) => d < somarDias(HOJE, -13)), somarDias(HOJE, -1)])], estados: { l1: voltou } });
    expect(r.riscos[0]?.risco?.nivel).toBe('alto');
    expect(doc1(r)).toBeUndefined();
    // Passados os 14 dias da volta, a tarefa abre.
    const depois = rodar({ clientes: [comDias(padrao(12, 2))], estados: { l1: { ...voltou, voltouEm: somarDias(HOJE, -14) } } });
    expect(doc1(depois)).toMatchObject({ status: 'risco', tarefa: { tipo: 'risco', status: 'pendente' } });
  });

  it('R16. o trancamento do contrato atual (ou do em uso) dentro das 6 semanas segura a queda', () => {
    const pausa = { pausedAt: fim(somarDias(HOJE, -20)), resumedAt: fim(somarDias(HOJE, -10)) };
    const atual = rodar({ clientes: [comDias(padrao(12, 2))], contratos: { c1: { pauseHistory: [pausa] } } });
    expect(atual.riscos).toEqual([]);
    expect(atual.estados).toEqual([]);
    const emUso = rodar({
      clientes: [comDias(padrao(12, 2), { currentContractId: 'c2', inUseContractId: 'c1', inUseContractStatus: 'ativo', inUseContractEndsAt: fim('2027-01-01') })],
      contratos: { c1: { pauseHistory: [pausa] } },
    });
    expect(emUso.riscos).toEqual([]);
    // Sem o documento do contrato, a queda é medida.
    expect(rodar({ clientes: [comDias(padrao(12, 2))], contratos: { outro: { pauseHistory: [pausa] } } }).riscos).toHaveLength(1);
  });

  describe('histerese: tarefa de risco nova só 14 dias depois da última', () => {
    const fechadoHa = (n, tarefa = {}) => ({
      leadId: 'l1', status: 'ok', professorId: 'p1', urgente: false, contratoTerminaEm: '2027-06-01', ultimoRiscoEm: somarDias(HOJE, -n),
      tarefa: { ...TAREFA_DE_RISCO, status: 'voltou', criadaEm: somarDias(HOJE, -30), inicioFalta: somarDias(HOJE, -30), ...tarefa },
    });

    it('fechada há menos de 14 dias: o risco volta, mas a tarefa não nasce', () => {
      const r = rodar({ clientes: [comDias(padrao(12, 2))], estados: { l1: fechadoHa(13) } });
      expect(riscos1(r).risco).toMatchObject({ nivel: 'alto' });
      expect(r.estados).toEqual([]);
      expect(r.resumo.riscosAbertos).toBe(0);
    });

    it('fechada há 14 dias ou mais: nasce outra', () => {
      const r = rodar({ clientes: [comDias(padrao(12, 2))], estados: { l1: fechadoHa(14) } });
      expect(doc1(r)).toMatchObject({ status: 'risco', ultimoRiscoEm: HOJE, tarefa: { tipo: 'risco', status: 'pendente', criadaEm: HOJE } });
    });

    it('feita pelo professor há menos de 14 dias (sem ultimoRiscoEm) também segura', () => {
      const feitaEm = { toDate: () => brt(`${somarDias(HOJE, -5)}T15:00`) };
      const estado = { ...fechadoHa(30, { status: 'feita', feitaEm }), ultimoRiscoEm: undefined };
      expect(rodar({ clientes: [comDias(padrao(12, 2))], estados: { l1: estado } }).estados).toEqual([]);
    });

    it('abrir e fechar a tarefa gravam o ultimoRiscoEm', () => {
      const p = rodar({ clientes: [comDias(padrao(12, 2))] });
      expect(doc1(p).ultimoRiscoEm).toBe(HOJE);
      const r = rodar({ clientes: [comDias(padrao(12, 6), { risco: riscos1(p).risco })], estados: { l1: { ...doc1(p), ultimoRiscoEm: '2026-11-20' } } });
      expect(doc1(r)).toMatchObject({ status: 'ok', ultimoRiscoEm: HOJE });
    });
  });

  it('R17. o lead só é regravado quando nível, tipo, antes, agora ou queda mudam', () => {
    const atual = riscos1(rodar({ clientes: [comDias(padrao(12, 2))] })).risco;
    const velho = { ...atual, motivo: 'texto de ontem', semanas: [9, 9, 9, 9, 9, 9], calculadoEm: '2026-11-20' };
    expect(rodar({ clientes: [comDias(padrao(12, 2), { risco: velho })] }).riscos).toEqual([]);
    const outraQueda = rodar({ clientes: [comDias(padrao(12, 2), { risco: { ...velho, queda: 70 } })] });
    expect(riscos1(outraQueda).risco).toMatchObject({ queda: 66, motivo: atual.motivo, semanas: atual.semanas, calculadoEm: HOJE });
  });

  describe('R18. quem sai da conta perde o risco do lead', () => {
    const comRisco = { nivel: 'alto', tipo: 'queda', antes: 6, agora: 2, queda: 66, desde: '2026-11-20' };

    it('sem presença e sem vínculo', () => {
      const lead = cliente({ risco: comRisco });
      expect(rodar({ clientes: [lead], ligados: new Set() }).riscos).toEqual([{ leadId: 'l1', risco: null }]);
      expect(rodar({ clientes: [cliente()], ligados: new Set() }).riscos).toEqual([]);
    });

    it('fora dos clientes', () => {
      const r = rodar({ clientes: [], comRiscoFora: [{ id: 'l2', risco: comRisco }, { id: 'l3', risco: null }] });
      expect(r.riscos).toEqual([{ leadId: 'l2', risco: null }]);
      // Quem é cliente segue a conta normal, mesmo se vier nas duas listas.
      const dentro = rodar({ clientes: [comDias(padrao(12, 2), { risco: { ...comRisco, desde: HOJE } })], comRiscoFora: [{ id: 'l1', risco: comRisco }] });
      expect(dentro.riscos).toEqual([]);
    });
  });

  it('R15. a config do risco sai do stronix_config/faltosos.risco', () => {
    const r = rodar({ clientes: [comDias(padrao(8, 1))], config: { risco: { vinhaSemana: 2, caiuSemana: 1 } } });
    expect(riscos1(r).risco).toMatchObject({ nivel: 'alto' });
    expect(doc1(r)).toMatchObject({ status: 'risco' });
  });

  // O contato registrado no STRONIX Coach combina o dia em que o aluno volta para a lista.
  describe('a volta para a lista (voltaEm)', () => {
    const feita = (voltaEm) => ({ ...TAREFA_DE_RISCO, criadaEm: '2026-11-20', status: 'feita', feitaEm: new Date('2026-11-29T12:00:00Z'), feitaPorNome: 'Ana', canal: 'whatsapp', resultado: 'nao_respondeu', voltaEm });

    it('R18. em risco: no dia, a tarefa abre de novo e a feita fica em ultimaFeita; antes dele, nada muda', () => {
      const p = rodar({ clientes: [comDias(padrao(12, 2))] });
      const lead = comDias(padrao(12, 2), { risco: riscos1(p).risco });
      const estado = (voltaEm) => ({ ...doc1(p), tarefa: feita(voltaEm) });
      expect(rodar({ clientes: [lead], estados: { l1: estado(somarDias(HOJE, 1)) } }).estados).toEqual([]);
      expect(rodar({ clientes: [lead], estados: { l1: estado(null) } }).estados).toEqual([]);
      const r = rodar({ clientes: [lead], estados: { l1: estado(HOJE) } });
      expect(doc1(r)).toMatchObject({ status: 'risco', tarefa: { tipo: 'risco', status: 'pendente', criadaEm: HOJE, resultado: null }, ultimaFeita: { resultado: 'nao_respondeu' } });
      expect(doc1(r).tarefa.voltaEm).toBeUndefined();
    });

    it('R19. faltoso: continua sem vir, volta com o mesmo marco; quem veio treinar não volta', () => {
      const parado = somarDias(HOJE, -10);
      const p = rodar({ clientes: [comDias([parado])] });
      const estado = { ...doc1(p), tarefa: { ...doc1(p).tarefa, criadaEm: somarDias(HOJE, -3), status: 'feita', feitaEm: new Date('2026-11-29T12:00:00Z'), canal: 'ligacao', resultado: 'respondeu', voltaEm: HOJE } };
      const r = rodar({ clientes: [comDias([parado])], estados: { l1: estado }, contaAnterior: somarDias(HOJE, -1) });
      expect(doc1(r)).toMatchObject({ status: 'faltando', tarefa: { status: 'pendente', marco: 7, inicioFalta: parado, criadaEm: HOJE }, ultimaFeita: { resultado: 'respondeu' } });
      const veio = rodar({ clientes: [comDias([parado, somarDias(HOJE, -1)])], estados: { l1: estado }, contaAnterior: somarDias(HOJE, -1) });
      expect(doc1(veio)).toMatchObject({ status: 'voltou', tarefa: { status: 'feita' } });
    });

    // Bug do code review de 23/12/2026: passar do marco 14 devolvia à lista quem
    // tinha marcado a volta para daí a uns dias.
    it('R20. marcou o dia da volta: passar de um marco não reabre antes; vencido o dia, abre no marco de agora', () => {
      const parado = somarDias(HOJE, -14);
      const doDia = (dia, extra = {}) => ({
        leadId: 'l1', professorId: 'p1', status: 'faltando', inicioFalta: parado, ultimaPresenca: parado, urgente: false, contratoTerminaEm: '2027-06-01',
        tarefa: { marco: 7, urgente: false, status: 'feita', inicioFalta: parado, criadaEm: somarDias(HOJE, -7), feitaEm: fim(somarDias(HOJE, -2)), canal: 'whatsapp', resultado: 'vai_voltar', dia, voltaEm: dia && somarDias(dia, 1), ...extra },
      });
      const conta = (estado, over = {}) => rodar({ clientes: [cliente(presenca(parado))], estados: { l1: estado }, contaAnterior: somarDias(HOJE, -1), ...over });
      expect(doc1(conta(doDia(somarDias(HOJE, 3))))?.tarefa.status ?? 'feita').toBe('feita');
      // Sem dia marcado, o marco novo abre a tarefa, como sempre.
      expect(doc1(conta(doDia(null, { voltaEm: somarDias(HOJE, 3) }))).tarefa).toMatchObject({ marco: 14, status: 'pendente' });
      // Venceu dias depois de passar do 14: volta no 14, e não no 7.
      expect(doc1(conta(doDia(somarDias(HOJE, -1)), { contaAnterior: HOJE })).tarefa).toMatchObject({ marco: 14, status: 'pendente', criadaEm: HOJE });
      // O contrato que passa a ficar urgente continua abrindo.
      expect(doc1(conta(doDia(somarDias(HOJE, 3)), { clientes: [cliente({ ...presenca(parado), currentContractEndsAt: fim('2026-12-20') })] })).tarefa).toMatchObject({ urgente: true, status: 'pendente' });
    });
  });
});


describe('planejarDia: a tarefa feita que dá lugar a outra fica em ultimaFeita', () => {
  it('o contato do marco 7 continua no estado quando o aluno chega ao 14', () => {
    const ultima = somarDias(HOJE, -14);
    const feita = { marco: 7, urgente: false, status: 'feita', inicioFalta: ultima, criadaEm: somarDias(HOJE, -7), feitaEm: fim(somarDias(HOJE, -2)), canal: 'whatsapp', resultado: 'vai_voltar' };
    const atual = { leadId: 'l1', professorId: 'p1', status: 'faltando', inicioFalta: ultima, ultimaPresenca: ultima, urgente: false, tarefa: feita };
    const r = rodar({ clientes: [cliente(presenca(ultima))], estados: { l1: atual }, contaAnterior: somarDias(HOJE, -1) });
    expect(doc1(r).tarefa).toMatchObject({ marco: 14, status: 'pendente' });
    expect(doc1(r).ultimaFeita).toEqual(feita);
  });

  it('a tarefa que só muda de marco, ainda pendente, não vira ultimaFeita', () => {
    const ultima = somarDias(HOJE, -14);
    const pendente = { marco: 7, urgente: false, status: 'pendente', inicioFalta: ultima, criadaEm: somarDias(HOJE, -7), feitaEm: null };
    const atual = { leadId: 'l1', professorId: 'p1', status: 'faltando', inicioFalta: ultima, ultimaPresenca: ultima, urgente: false, tarefa: pendente };
    const r = rodar({ clientes: [cliente(presenca(ultima))], estados: { l1: atual }, contaAnterior: somarDias(HOJE, -1) });
    expect(doc1(r).tarefa).toMatchObject({ marco: 14, status: 'pendente' });
    expect(doc1(r).ultimaFeita).toBeUndefined();
  });
});
