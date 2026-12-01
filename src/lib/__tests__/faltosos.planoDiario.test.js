// A conta diária dos faltosos pela catraca (src/lib/faltosos/planoDiario.js).
// Spec: docs/superpowers/specs/2026-12-01-faltosos-pela-catraca-design.md.
import { describe, it, expect } from 'vitest';
import { planejarDia } from '../faltosos/planoDiario.js';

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
