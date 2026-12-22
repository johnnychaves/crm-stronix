// As contas da aba Frequência (lib/agenda/frequencia.js): as aulas do aluno em
// cada dia do mês, a linha do balão e as faltas em aula marcada.
import { describe, it, expect } from 'vitest';
import { aulasDoMes, faltasEm30, falaDasAulas, linhaDaAula, origemTexto } from '../agenda/frequencia.js';
import { chaveDaAula } from '../agenda/semana.js';

const GRADE = {
  id: 'g1', modalidadeId: 'pilates', name: 'Pilates', professorName: 'Leo', ativo: true,
  horarios: [{ id: 'h1', diaSemana: 1, inicio: '07:00', vagas: 4 }, { id: 'h2', diaSemana: 4, inicio: '18:00', vagas: 4 }],
};
const FIXOS = [{ id: 'g1_h1', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'pilates', alunos: [{ leadId: 'l1', nome: 'Carla', desde: '2026-11-02' }] }];
const aula = (dia, inicio, horarioId, reservas, extra = {}) => ({
  id: chaveDaAula('g1', dia, inicio), gradeId: 'g1', horarioId, modalidadeId: 'pilates', dia, inicio, status: 'aberta', reservas, ...extra,
});
// Quarta, 02/12/2026, 10h em Brasília.
const AGORA = new Date('2026-12-02T13:00:00Z');
const nome = () => 'Pilates';

describe('aulasDoMes', () => {
  const docs = [
    aula('2026-11-30', '07:00', 'h1', [{ leadId: 'l1', origem: 'fixo', status: 'presente' }]),
    aula('2026-12-03', '18:00', 'h2', [{ leadId: 'l1', origem: 'checkin', status: 'marcada' }]),
  ];

  it('põe em cada dia do mês as aulas do aluno, com o estado de cada uma', () => {
    const { porDia, porChave } = aulasDoMes({ leadId: 'l1', grades: [GRADE], fixos: FIXOS, docs, mes: '2026-12', agora: AGORA });
    expect(porDia.get('2026-12-03').map((a) => [a.inicio, a.estado, a.origem])).toEqual([['18:00', 'marcada', 'checkin']]);
    // O fixo das segundas que vêm aparece marcado, sem documento gravado.
    expect(porDia.get('2026-12-07').map((a) => [a.inicio, a.estado, a.origem])).toEqual([['07:00', 'marcada', 'fixo']]);
    // A segunda 30/11 é de novembro: fica fora dos dias, mas a chave é conhecida.
    expect(porDia.has('2026-11-30')).toBe(false);
    expect(porChave.has(chaveDaAula('g1', '2026-11-30', '07:00'))).toBe(true);
  });

  it('a aula que já passou só entra se foi gravada', () => {
    const { porDia } = aulasDoMes({ leadId: 'l1', grades: [GRADE], fixos: FIXOS, docs, mes: '2026-11', agora: AGORA });
    expect(porDia.get('2026-11-30')[0].estado).toBe('presente');
    // As segundas de novembro antes da 30 não foram gravadas: não viram histórico.
    expect(porDia.has('2026-11-23')).toBe(false);
  });

  it('dá o estado de cada desfecho', () => {
    const passadas = [
      aula('2026-11-05', '18:00', 'h2', [{ leadId: 'l1', origem: 'checkin', status: 'faltou' }]),
      aula('2026-11-12', '18:00', 'h2', [{ leadId: 'l1', origem: 'checkin', status: 'cancelada', canceladaNoPrazo: true }]),
      aula('2026-11-19', '18:00', 'h2', [{ leadId: 'l1', origem: 'fixo', status: 'cancelada', canceladaComo: 'trancado' }]),
      aula('2026-11-26', '18:00', 'h2', [{ leadId: 'l1', origem: 'fixo', status: 'cancelada', canceladaComo: 'academia' }], { status: 'cancelada' }),
      aula('2026-11-16', '07:00', 'h1', [{ leadId: 'l1', origem: 'fixo', status: 'marcada' }]),
    ];
    const { porDia } = aulasDoMes({ leadId: 'l1', grades: [GRADE], fixos: FIXOS, docs: passadas, mes: '2026-11', agora: AGORA });
    const estado = (d) => porDia.get(d)[0].estado;
    expect(estado('2026-11-05')).toBe('faltou');
    expect(estado('2026-11-12')).toBe('cancelou');
    const veio = aula('2026-11-05', '18:00', 'h2', [{ leadId: 'l1', origem: 'checkin', status: 'faltou', veioNaAcademia: true }]);
    const mes = aulasDoMes({ leadId: 'l1', grades: [GRADE], fixos: FIXOS, docs: [veio], mes: '2026-11', agora: AGORA });
    expect(mes.porDia.get('2026-11-05')[0].estado).toBe('veio');
    expect(porDia.get('2026-11-12')[0].noPrazo).toBe(true);
    expect(estado('2026-11-19')).toBe('liberada');
    expect(estado('2026-11-26')).toBe('academia');
    expect(estado('2026-11-16')).toBe('passou');
  });

  it('não põe a aula de outro aluno, e mês inválido devolve vazio', () => {
    const outro = [aula('2026-12-03', '18:00', 'h2', [{ leadId: 'x', origem: 'checkin', status: 'marcada' }])];
    expect(aulasDoMes({ leadId: 'l1', grades: [GRADE], fixos: [], docs: outro, mes: '2026-12', agora: AGORA }).porDia.size).toBe(0);
    expect(aulasDoMes({ leadId: 'l1', grades: [GRADE], fixos: FIXOS, docs, mes: 'dez', agora: AGORA }).porDia.size).toBe(0);
  });
});

describe('linhaDaAula e falaDasAulas', () => {
  const base = { modalidadeId: 'pilates', inicio: '07:00', origem: 'fixo', professorName: 'Leo' };

  it('escreve a linha do balão pelo estado', () => {
    expect(linhaDaAula({ ...base, estado: 'presente' }, nome)).toEqual({ tom: 'aula', titulo: 'Fez a aula de Pilates às 07:00', sub: 'Horário fixo, com Leo.' });
    expect(linhaDaAula({ ...base, estado: 'faltou' }, nome).titulo).toBe('Faltou à aula de Pilates às 07:00');
    expect(linhaDaAula({ ...base, estado: 'veio' }, nome)).toEqual({ tom: 'veio', titulo: 'Veio à academia, mas não fez a aula de Pilates às 07:00', sub: 'Horário fixo, com Leo. Contou na semana.' });
    expect(linhaDaAula({ ...base, estado: 'cancelou', noPrazo: false }, nome).sub).toBe('Cancelada fora do prazo. Contou na semana.');
    expect(linhaDaAula({ ...base, estado: 'cancelou', noPrazo: null }, nome).sub).toBe('Cancelada.');
    expect(linhaDaAula({ ...base, estado: 'liberada', canceladaComo: 'sem-contrato' }, nome).sub).toBe('Sem contrato no dia.');
    expect(linhaDaAula({ ...base, estado: 'marcada', origem: 'reposicao', excecao: true }, nome))
      .toEqual({ tom: 'marcada', titulo: 'Aula marcada: Pilates às 07:00', sub: 'Reposição, com exceção, com Leo.' });
    expect(origemTexto('checkin')).toBe('Aula avulsa');
  });

  it('a fala do dia junta as aulas para o leitor de tela', () => {
    expect(falaDasAulas([{ ...base, estado: 'presente' }, { ...base, inicio: '18:00', estado: 'passou' }], nome))
      .toBe('aula de Pilates às 07:00 feita, aula de Pilates às 18:00');
  });
});

describe('faltasEm30', () => {
  const docs = [
    { dia: '2026-11-20', reservas: [{ leadId: 'l1', status: 'faltou' }, { leadId: 'x', status: 'faltou' }] },
    { dia: '2026-11-22', reservas: [{ leadId: 'l1', status: 'faltou', veioNaAcademia: true }] },
    { dia: '2026-10-01', reservas: [{ leadId: 'l1', status: 'faltou' }] },
    { dia: '2026-11-25', reservas: [{ leadId: 'l1', status: 'cancelada', canceladaNoPrazo: false }] },
  ];

  it('conta só a falta do aluno nos últimos 30 dias', () => {
    expect(faltasEm30({ docs, leadId: 'l1', hojeDia: '2026-12-02' })).toBe(1);
  });

  it('é null enquanto nenhuma aula do aluno tem desfecho gravado', () => {
    expect(faltasEm30({ docs: [docs[3]], leadId: 'l1', hojeDia: '2026-12-02' })).toBeNull();
    expect(faltasEm30({ docs, leadId: 'l1', hojeDia: 'ontem' })).toBeNull();
  });

  it('com presença e sem falta, é zero', () => {
    expect(faltasEm30({ docs: [{ dia: '2026-11-30', reservas: [{ leadId: 'l1', status: 'presente' }] }], leadId: 'l1', hojeDia: '2026-12-02' })).toBe(0);
  });
});
