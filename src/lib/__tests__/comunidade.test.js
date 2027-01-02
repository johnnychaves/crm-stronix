import { describe, it, expect } from 'vitest';
import { configDaComunidade, metaDoMes, metaSugerida, problemaDaMeta, somarMes, ultimoDiaDoMes } from '../comunidade/config.js';
import {
  baseDoAluno, bateuAPropriaMeta, diaDaMeta, diasQueContam, ehMenor, mesesDaBase, meuLugar, montarRetrato, motivoSemNome, primeirosLugares, segundaDe, semanasSeguidas,
} from '../comunidade/contas.js';

const MES = '2027-01';
// Janeiro de 2027: dia 1º é sexta; as segundas são 4, 11, 18 e 25.
const d = (...dias) => dias.map((n) => `2027-01-${String(n).padStart(2, '0')}`);

describe('a chave e a meta do mês', () => {
  it('nasce desligada e ignora o que não é meta', () => {
    expect(configDaComunidade(null)).toEqual({ ligada: false, metas: {} });
    expect(configDaComunidade({ ligada: 'sim', metas: { '2027-13': { alvo: 100 }, [MES]: { alvo: 3.5, premio: ' Café ' } } }))
      .toEqual({ ligada: false, metas: { [MES]: { alvo: null, premio: 'Café' } } });
  });
  it('sugere pelo melhor dos três últimos meses, e a escrita vence', () => {
    const totais = [{ mes: '2026-09', total: 9000 }, { mes: '2026-10', total: 3666 }, { mes: '2026-11', total: 3862 }, { mes: '2026-12', total: 3772 }];
    expect(metaSugerida(totais)).toBe(4000);
    expect(metaSugerida([])).toBe(null);
    expect(metaSugerida([{ total: 95 }])).toBe(100);
    expect(metaDoMes({ metas: {} }, MES, totais)).toEqual({ alvo: 4000, premio: '', escrita: false });
    expect(metaDoMes({ metas: { [MES]: { alvo: 4200, premio: 'Café' } } }, MES, totais)).toEqual({ alvo: 4200, premio: 'Café', escrita: true });
  });
  it('confere o número e o prêmio', () => {
    expect(problemaDaMeta({ alvo: 4000, premio: 'Café' })).toBe(null);
    expect(problemaDaMeta({ alvo: null }).campo).toBe('alvo');
    expect(problemaDaMeta({ alvo: 5 }).campo).toBe('alvo');
    expect(problemaDaMeta({ alvo: 4000, premio: 'x'.repeat(121) }).campo).toBe('premio');
  });
  it('anda pelos meses', () => {
    expect(somarMes('2027-01', -1)).toBe('2026-12');
    expect(somarMes('2026-12', 1)).toBe('2027-01');
    expect(ultimoDiaDoMes('2028-02')).toBe('2028-02-29');
    expect(mesesDaBase(MES)).toHaveLength(12);
    expect(mesesDaBase(MES).at(-1)).toBe('2026-12');
  });
});

describe('os dias e as semanas', () => {
  it('a semana começa na segunda', () => {
    expect(segundaDe('2027-01-04')).toBe('2027-01-04');
    expect(segundaDe('2027-01-10')).toBe('2027-01-04');
    expect(segundaDe('2027-01-03')).toBe('2026-12-28');
  });
  it('conta até 5 por semana e um por dia', () => {
    expect(diasQueContam(d(4, 5, 6, 7, 8, 9, 10))).toBe(5);
    expect(diasQueContam([...d(4, 4, 5), ...d(11)])).toBe(3);
  });
  it('as semanas seguidas atravessam o mês', () => {
    // Treinou nas semanas de 14, 21 e 28 de dezembro (30/12 fica na semana do dia 1º).
    const base = baseDoAluno(['2026-12-02', '2026-12-15', '2026-12-22', '2026-12-30'], MES);
    expect(base).toEqual({ seguidas: 2, cauda: ['2026-12-22', '2026-12-30'] });
    expect(semanasSeguidas({ base, dias: [], mes: MES, hoje: '2027-01-05' })).toBe(3);
    expect(semanasSeguidas({ base, dias: d(5), mes: MES, hoje: '2027-01-05' })).toBe(4);
    // Passou a semana de 4 a 10 sem vir: recomeça.
    expect(semanasSeguidas({ base, dias: d(12), mes: MES, hoje: '2027-01-12' })).toBe(1);
    expect(semanasSeguidas({ base, dias: [], mes: MES, hoje: '2027-01-12' })).toBe(0);
    expect(semanasSeguidas({ base: undefined, dias: d(12), mes: MES, hoje: '2027-01-12' })).toBe(1);
  });
  it('bateu a própria meta na semana passada ou já nesta', () => {
    const conta = { base: undefined, hoje: '2027-01-12' };
    expect(bateuAPropriaMeta({ ...conta, dias: d(4, 6, 8), alvo: 3 })).toBe(true);
    expect(bateuAPropriaMeta({ ...conta, dias: d(4, 6), alvo: 3 })).toBe(false);
    expect(bateuAPropriaMeta({ ...conta, dias: d(11, 12) })).toBe(true); // sem treino montado: 2
    expect(bateuAPropriaMeta({ base: { cauda: ['2026-12-28', '2026-12-30'] }, dias: [], hoje: '2027-01-04', alvo: 2 })).toBe(true);
  });
  it('acha o dia em que a meta bateu', () => {
    expect(diaDaMeta([10, 0, 15, 5], 25, MES)).toBe('2027-01-03');
    expect(diaDaMeta([10, 0], 25, MES)).toBe(null);
    expect(diaDaMeta([10], null, MES)).toBe(null);
  });
});

describe('quem aparece com o nome', () => {
  it('menor pela data ou pela marca, e a data vence a marca antiga', () => {
    expect(ehMenor({ nascimento: '2009-01-15' }, '2027-01-14')).toBe(true);
    expect(ehMenor({ nascimento: '2009-01-14', isMinor: true }, '2027-01-14')).toBe(false);
    expect(ehMenor({ isMinor: true }, '2027-01-14')).toBe(true);
    expect(ehMenor({}, '2027-01-14')).toBe(false);
  });
  it('a recepção tira de quem pediu, e o menor espera o responsável', () => {
    const hoje = '2027-01-14';
    expect(motivoSemNome({}, hoje)).toBe(null);
    expect(motivoSemNome({ comunidadeSemNome: true }, hoje)).toBe('pediu');
    expect(motivoSemNome({ isMinor: true }, hoje)).toBe('menor');
    expect(motivoSemNome({ isMinor: true, comunidadeResponsavelOk: true }, hoje)).toBe(null);
    expect(motivoSemNome({ isMinor: true, comunidadeResponsavelOk: true, comunidadeSemNome: true }, hoje)).toBe('pediu');
  });
});

describe('o retrato do mês', () => {
  const alunos = [{ id: 'ana', nome: 'Ana S.', foto: 'v1' }, { id: 'bia', nome: 'Bia C.' }, { id: 'caio', nome: null, foto: 'v9' }, { id: 'davi', nome: 'Davi R.' }];
  const presencas = [
    { leadId: 'ana', dias: d(4, 5, 6) }, { leadId: 'bia', dias: d(4, 5, 6) }, { leadId: 'caio', dias: d(4, 5, 6, 7) },
    { leadId: 'saiu', dias: d(4) }, { leadId: 'ana', dias: ['2026-12-31'] },
  ];
  const r = montarRetrato({ mes: MES, hoje: '2027-01-07', alunos, presencas: presencas.slice(0, 4), bases: { bia: { seguidas: 9, cauda: ['2026-12-29'] } } });
  it('todos somam, inclusive quem está sem o nome e quem já saiu', () => {
    expect(r.porDia).toEqual([0, 0, 0, 4, 3, 3, 1]);
    expect(r.total).toBe(11);
  });
  it('sem nome não aparece no ranking, no mural, nos nomes nem nas fotos', () => {
    expect(r.noRanking.map((p) => p.nome)).toEqual(['Bia C.', 'Ana S.']);
    expect(r.noRanking[0]).toEqual({ id: 'bia', nome: 'Bia C.', dias: 3, semanas: 11 });
    expect(r.mural).toEqual(['ana', 'bia']);
    expect(r.nomes).toEqual({ ana: 'Ana S.', bia: 'Bia C.', davi: 'Davi R.' });
    expect(r.fotos).toEqual({ ana: 'v1' });
  });
  it('ignora dia de outro mês e dia que ainda não chegou', () => {
    const outro = montarRetrato({ mes: MES, hoje: '2027-01-07', alunos, presencas: [{ leadId: 'ana', dias: ['2026-12-31', ...d(7, 20)] }] });
    expect(outro.total).toBe(1);
  });
});

describe('os lugares', () => {
  const p = (id, dias, semanas) => ({ id, nome: id, dias, semanas });
  it('empate divide o lugar, e quem não coube na lista é contado', () => {
    const lista = [p('a', 9, 5), p('b', 9, 5), p('c', 9, 2), ...Array.from({ length: 10 }, (_, i) => p(`x${i}`, 4, 1))];
    const r = primeirosLugares(lista);
    expect(r.lista.map((x) => x.lugar).slice(0, 4)).toEqual([1, 1, 3, 4]);
    expect(r.lista).toHaveLength(10);
    expect(r.empatados).toBe(3);
    expect(primeirosLugares([])).toEqual({ lista: [], empatados: 0 });
  });
  it('o próprio lugar só na metade de cima, e quantas pessoas passa hoje', () => {
    const noRanking = [p('a', 5, 3), p('b', 3, 3), p('c', 3, 1), p('eu', 2, 1)];
    const conta = { leadId: 'eu', noRanking, base: undefined, mes: MES, hoje: '2027-01-07' };
    expect(meuLugar({ ...conta, dias: d(4, 5) })).toEqual({ dias: 2, treinos: 2, semanas: 1, treinouHoje: false, lugar: null, passa: 1 });
    expect(meuLugar({ ...conta, dias: d(4, 5, 6, 7) })).toMatchObject({ dias: 4, treinouHoje: true, lugar: 2, passa: 0 });
    // Já fez os 5 da semana: treinar mais um dia não muda o ranking.
    expect(meuLugar({ ...conta, hoje: '2027-01-09', dias: d(4, 5, 6, 7, 8) })).toMatchObject({ dias: 5, passa: 0 });
    expect(meuLugar({ ...conta, dias: [] })).toMatchObject({ dias: 0, lugar: null, passa: 0 });
  });
});
