// A tela Transferir carteira: quem vai para quem, as páginas e a busca.
import { describe, it, expect } from 'vitest';
import { TIPO, MODO } from '../carteira/transferencia.js';
import {
  marcacaoDoModo, destinos, itensDoPedido, mesesDaJanela, diasDosMeses, paginas, pagina, buscar, situacaoDe, ESCOPOS,
} from '../carteira/telaTransferencia.js';

const alunos = [
  { id: 'a', nome: 'Ana', mod: 'muscu' },
  { id: 'b', nome: 'Bruno', mod: 'pilates' },
  { id: 'c', nome: 'Célia', mod: 'muscu' },
];
const professores = [{ id: 'p2', modalidadeIds: ['muscu'] }, { id: 'p3', modalidadeIds: ['pilates', 'muscu'] }];

describe('quem vai para quem', () => {
  it('total: todos marcados; o ajuste à mão desmarca', () => {
    const { base } = marcacaoDoModo({ modo: MODO.TOTAL, alunos });
    const m = destinos({ tipo: TIPO.PROFESSOR, modo: MODO.TOTAL, alunos, base, ajustes: new Map([['b', false]]), paraUnico: 'p2', modalidadeDe: (x) => x.mod, professores });
    expect([...m.entries()]).toEqual([['a', { para: 'p2' }], ['c', { para: 'p2' }]]);
  });

  it('professor de várias modalidades: quem recebe é por modalidade, e o que não dá a modalidade fica de fora', () => {
    const { base } = marcacaoDoModo({ modo: MODO.TOTAL, alunos });
    const m = destinos({ tipo: TIPO.PROFESSOR, modo: MODO.TOTAL, alunos, base, paraPorModalidade: { muscu: 'p2' }, paraUnico: 'p2', modalidadeDe: (x) => x.mod, professores });
    expect(m.get('b')).toEqual({ motivo: 'modalidade', para: 'p2' });
    const { itens, porPessoa } = itensDoPedido(m);
    expect(itens).toEqual([{ leadId: 'a', para: 'p2' }, { leadId: 'c', para: 'p2' }]);
    expect(porPessoa.get('p2')).toBe(2);
  });

  it('sem quem recebe, a linha diz que falta escolher', () => {
    const { base } = marcacaoDoModo({ modo: MODO.TOTAL, alunos });
    const m = destinos({ tipo: TIPO.CONSULTOR, modo: MODO.TOTAL, alunos, base });
    expect(m.get('a')).toEqual({ motivo: 'falta' });
    expect(itensDoPedido(m).itens).toEqual([]);
  });

  it('porcentagem: cada fatia vai para a pessoa dela', () => {
    const fatias = [{ pct: 34, para: 'u2' }, { pct: 33, para: 'u3' }];
    const { base } = marcacaoDoModo({ modo: MODO.PORCENTAGEM, alunos, fatias });
    const m = destinos({ tipo: TIPO.CONSULTOR, modo: MODO.PORCENTAGEM, alunos, base, fatias });
    expect(itensDoPedido(m).porPessoa).toEqual(new Map([['u2', 1], ['u3', 1]]));
  });

  it('turno: só quem costuma vir no turno', () => {
    const turno = { a: { turnos: ['noite'] }, b: null, c: { turnos: ['manha'] } };
    const r = marcacaoDoModo({ modo: MODO.TURNO, alunos, turno: 'noite', turnoDe: (x) => turno[x.id] });
    expect([...r.base.keys()]).toEqual(['a']);
    expect([...r.semDados]).toEqual(['b']);
  });
});

describe('leitura e lista', () => {
  it('os meses dos 90 dias e os dias juntados', () => {
    expect(mesesDaJanela('2026-12-11')).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(diasDosMeses([{ dias: { '2026-11-02': { hora: '07:00' } } }, { dias: { '2026-12-01': { hora: '19:00' } } }, null])).toEqual({
      '2026-11-02': { hora: '07:00' }, '2026-12-01': { hora: '19:00' },
    });
  });

  it('páginas de 30 e busca sem acento', () => {
    const lista = Array.from({ length: 61 }, (_, i) => ({ id: `l${i}`, nome: `N${i}` }));
    expect(paginas(61)).toBe(3);
    expect(paginas(0)).toBe(1);
    expect(pagina(lista, 3)).toEqual([lista[60]]);
    expect(buscar(alunos, 'celia').map((a) => a.id)).toEqual(['c']);
  });

  it('o consultor escolhe entre os três recortes de sempre', () => {
    expect(ESCOPOS[TIPO.CONSULTOR].map((e) => e.label)).toEqual(['Leads em aberto', 'Clientes ativos', 'Perdas']);
  });

  it('lead e perda são situações à parte', () => {
    expect(situacaoDe({ status: 'Agendado' })).toBe('lead');
    expect(situacaoDe({ status: 'Perda' })).toBe('perda');
  });
});
