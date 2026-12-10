// src/lib/__tests__/horariosExpRules.test.js
// A regra de stronix_exp_vagas (a vaga do horário de aula experimental e de
// visita) e a gravação que ela aceita. Como o agendaRules.test.js, lê o texto
// do firestore.rules, que o Johnny publica à mão no console: cada caso cobra a
// condição que faz o pedido passar ou ser recusado.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const chamadas = vi.hoisted(() => ({ set: [], setDoc: [] }));
vi.mock('firebase/firestore', () => ({
  collection: (...p) => ({ caminho: p.slice(1).join('/') }),
  doc: (...p) => ({ caminho: p.slice(1).join('/') }),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  query: (...a) => a,
  where: (...a) => a,
  serverTimestamp: () => 'AGORA',
  setDoc: (...a) => { chamadas.setDoc.push(a); return Promise.resolve(); },
}));
vi.mock('../firebase.js', () => ({
  appId: 'acad',
  AULAS_PATH: 'stronix_aulas',
  CONFIG_PATH: 'stronix_config',
  CONFIG_GENERAL_ID: 'general',
  EXP_VAGAS_PATH: 'stronix_exp_vagas',
}));

const { CHAVES_DA_VAGA, TIPOS_DE_HORARIO, idDaVaga } = await import('../agenda/horariosExp.js');
const { CAMPO_DOS_HORARIOS, gravarVagaNoLote, salvarHorariosExp } = await import('../agenda/horariosExpWrites.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const inicioDoBloco = RULES.indexOf('match /artifacts/{appId}/public/data/stronix_exp_vagas/{id}');
const BLOCO = RULES.slice(inicioDoBloco, RULES.indexOf('\n    }\n', inicioDoBloco));
const funcao = (nome) => {
  const i = RULES.indexOf(`function ${nome}(`);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
};
const OK = funcao('vagaExpOk');
const VENCIDA = funcao('vagaExpVencida');
const lista = (texto, nome) => texto
  .match(new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`))[1]
  .split(',').map((s) => s.trim().replace(/'/g, '')).sort();
const regraDe = (acao) => BLOCO.match(new RegExp(`allow ${acao}: if ([\\s\\S]*?);(?:\\n|$)`))?.[1] ?? '';

describe('regra de stronix_exp_vagas', () => {
  it('o bloco existe, com as funções antes dele', () => {
    expect(inicioDoBloco).toBeGreaterThan(-1);
    expect(RULES.indexOf('function vagaExpOk(')).toBeLessThan(inicioDoBloco);
  });

  it('as chaves de hasOnly e hasAll são as de CHAVES_DA_VAGA', () => {
    expect(lista(OK, 'hasOnly')).toEqual([...CHAVES_DA_VAGA].sort());
    expect(lista(OK, 'hasAll')).toEqual([...CHAVES_DA_VAGA].sort());
  });

  it('lê e cria só quem é da academia ativa com o Stronix 2.0', () => {
    for (const acao of ['read', 'create', 'update']) {
      const r = regraDe(acao);
      expect(r, acao).toContain('inTenant(appId)');
      expect(r, acao).toContain('tenantActive(appId)');
      expect(r, acao).toContain("hasModule(appId, 'faltosos')");
    }
  });

  it('o id é o horário, o dia e o número da vaga, e ninguém apaga', () => {
    expect(regraDe('create')).toContain("id == request.resource.data.horarioId + '_' + request.resource.data.dia + '_' + string(request.resource.data.n)");
    expect(BLOCO).toContain('allow delete: if false;');
  });

  it('a vaga só vale com o registro gravado no mesmo lote, no mesmo instante e agendado', () => {
    expect(OK).toContain('request.resource.data.porUid == request.auth.uid');
    expect(OK).toContain('request.resource.data.em == request.time');
    expect(OK).toContain('existsAfter(vagaExpAula(appId, request.resource.data.aulaId))');
    expect(OK).toContain('.data.scheduledFor == request.resource.data.inicio');
    expect(OK).toContain(".data.status == 'agendada'");
  });

  it('só se regrava a vaga vencida: registro sumido, cancelado ou em outro horário', () => {
    const upd = regraDe('update');
    expect(upd).toContain('vagaExpVencida(appId)');
    expect(upd).toContain('request.resource.data.horarioId == resource.data.horarioId');
    expect(upd).toContain('request.resource.data.dia == resource.data.dia');
    expect(upd).toContain('request.resource.data.n == resource.data.n');
    expect(VENCIDA).toContain('!existsAfter(vagaExpAula(appId, resource.data.aulaId))');
    expect(VENCIDA).toContain("status == 'cancelled'");
    expect(VENCIDA).toContain('.data.scheduledFor != resource.data.inicio');
  });
});

describe('gravação', () => {
  it('a vaga vai no lote com o id e as chaves que a regra pede', () => {
    const batch = { set: (...a) => chamadas.set.push(a) };
    const inicio = new Date(2026, 11, 14, 14, 0);
    gravarVagaNoLote(batch, { db: {}, horario: { id: 'he_aaaa1111', vagas: 2 }, inicio, n: 2, aulaId: 'aula1', appUser: { authUid: 'u1' } });
    const [ref, dados] = chamadas.set.at(-1);
    expect(ref.caminho).toBe(`artifacts/acad/public/data/stronix_exp_vagas/${idDaVaga('he_aaaa1111', '2026-12-14', 2)}`);
    expect(ref.caminho.endsWith('he_aaaa1111_2026-12-14_2')).toBe(true);
    expect(Object.keys(dados).sort()).toEqual([...CHAVES_DA_VAGA].sort());
    expect(dados).toMatchObject({ tenantId: 'acad', horarioId: 'he_aaaa1111', dia: '2026-12-14', n: 2, inicio, aulaId: 'aula1', porUid: 'u1', em: 'AGORA' });
  });

  it('o cadastro grava a lista inteira do tipo em stronix_config/general, com merge', async () => {
    await salvarHorariosExp({}, TIPOS_DE_HORARIO.AULA, [{ id: 'he_aaaa1111', diaSemana: 1, inicio: '14:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] }]);
    const [ref, dados, opcoes] = chamadas.setDoc.at(-1);
    expect(ref.caminho).toBe('artifacts/acad/public/data/stronix_config/general');
    expect(Object.keys(dados).sort()).toEqual([CAMPO_DOS_HORARIOS.aula, 'updatedAt'].sort());
    expect(dados.horariosExperimental).toHaveLength(1);
    expect(opcoes).toEqual({ merge: true });
    await expect(salvarHorariosExp({}, 'outro', [])).rejects.toThrow();
  });
});
