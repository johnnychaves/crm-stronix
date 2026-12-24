// O Clube de recompensas no firestore.rules, publicado à mão. O teste chama as
// gravações do navegador (src/lib/clubeWrites.js) com um Firestore falso e cobra:
//   1. o que se grava num prêmio cabe nas chaves e nos limites da regra;
//   2. só a chave da Loja mexe nos campos que a regra guarda para o gestor;
//   3. pontos, códigos e Pix o navegador não grava, e ninguém apaga prêmio.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ atual: null, writes: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', CONFIG_PATH: 'stronix_config' }));
vi.mock('firebase/firestore', () => {
  const grava = (ref, data, opcoes) => { m.writes.push({ path: ref.path, data, opcoes }); };
  return {
    doc: (base, ...p) => (base?.col ? { id: 'novo', path: `${base.col}/novo` } : { id: p.at(-1), path: p.join('/') }),
    collection: (_db, ...p) => ({ col: p.join('/') }),
    serverTimestamp: () => 'SERVIDOR',
    setDoc: async (...a) => grava(...a),
    runTransaction: async (_db, fn) => fn({ get: async () => ({ exists: () => m.atual != null, data: () => m.atual }), set: grava }),
  };
});

const { excluirPremio, ligarClube, salvarConfigDoClube, salvarPremio } = await import('../clubeWrites.js');
const { CAMPOS_DA_CHAVE } = await import('../clube/config.js');
const { CLUBE_PATHS } = await import('../clube/caminhos.js');
const { camposDoPremio, ESTOQUE_MAX, NOME_MAX, PREMIO_PONTOS_MAX, RASCUNHO_NOVO, RETIRAR_MAX, SUB_MAX } = await import('../clube/premios.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const entre = (de, ate) => { const i = RULES.indexOf(de); expect(i, de).toBeGreaterThan(-1); return RULES.slice(i, RULES.indexOf(ate, i)); };
const blocoDe = (col) => entre(`match /artifacts/{appId}/public/data/${col}/{id} {`, '\n    }\n');
const PREMIO_OK = entre('function premioDoClubeOk()', '\n    }\n');
const chaves = PREMIO_OK.match(/hasOnly\(\[([^\]]*)\]\)/)[1].split(',').map((s) => s.trim().replace(/'/g, ''));
const appUser = { id: 'g1' };
const HOJE = '2026-12-23';

beforeEach(() => { m.atual = null; m.writes.length = 0; });
const ultima = () => m.writes.at(-1);

describe('os prêmios', () => {
  it('criar, mudar e tirar gravam só chaves que a regra aceita, com merge', async () => {
    const campos = camposDoPremio({ ...RASCUNHO_NOVO, nome: 'Toalha', sub: 'Azul', pontos: '120', estoque: '5' });
    expect(await salvarPremio({ db: {}, campos, appUser })).toBe('novo');
    expect(Object.keys(ultima().data).sort()).toEqual(chaves.filter((c) => c !== 'excluido').sort());
    await salvarPremio({ db: {}, id: 'pronto-barrinha', campos: { ativo: false }, appUser });
    expect(ultima()).toEqual({ path: `artifacts/acad/public/data/${CLUBE_PATHS.PREMIOS}/pronto-barrinha`, data: { ativo: false, atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' }, opcoes: { merge: true } });
    await excluirPremio({ db: {}, id: 'pronto-barrinha', appUser });
    expect(ultima().data).toEqual({ excluido: true, atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' });
    for (const w of m.writes) for (const k of Object.keys(w.data)) expect(chaves).toContain(k);
  });

  it('os limites da regra são os do formulário', () => {
    expect(PREMIO_OK).toContain(`d.get('nome', 'x').size() <= ${NOME_MAX}`);
    expect(PREMIO_OK).toContain(`d.get('sub', '').size() <= ${SUB_MAX}`);
    expect(PREMIO_OK).toContain(`d.get('retirar', '').size() <= ${RETIRAR_MAX}`);
    expect(PREMIO_OK).toContain(`d.get('pontos', 1) <= ${PREMIO_PONTOS_MAX}`);
    expect(PREMIO_OK).toContain(`d.estoque <= ${ESTOQUE_MAX}`);
    expect(PREMIO_OK).toContain('d.atualizadoEm == request.time');
  });

  it('grava quem cuida do clube, com o módulo, e ninguém apaga', () => {
    const bloco = blocoDe(CLUBE_PATHS.PREMIOS);
    expect(bloco).toMatch(/allow create, update: if pode\(appId, \['clube\.montar'\]\)[^;]*hasModule\(appId, 'faltosos'\)[^;]*premioDoClubeOk\(\)/);
    expect(bloco).toContain('allow delete: if false;');
  });
});

describe('a chave e a configuração', () => {
  const linha = entre("|| (id == 'clube'", ';');
  it('a regra guarda para o gestor os três campos da chave', () => {
    const travados = linha.match(/hasAny\(\[([^\]]*)\]\)/)[1].split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(travados).toEqual([...CAMPOS_DA_CHAVE]);
    // Sem documento, quem não é gestor não cria: o clube nasceria sem a chave.
    expect(linha).toContain('resource != null');
  });

  it('ligar e desligar só mexem na chave; mudar os pontos nunca mexe nela', async () => {
    await ligarClube({ db: {}, ligar: true, appUser, hojeDia: HOJE });
    expect(ultima().data).toEqual({ ligada: true, desde: HOJE, desligadaEm: null, atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' });
    m.atual = { ligada: true, desde: '2026-12-01' };
    await ligarClube({ db: {}, ligar: false, appUser, hojeDia: HOJE });
    expect(ultima().data).toEqual({ ligada: false, desligadaEm: HOJE, atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' });
    await salvarConfigDoClube({ db: {}, patch: { ganhos: { emDia: { ligada: true } } }, appUser });
    expect(ultima().opcoes).toEqual({ merge: true });
    for (const c of CAMPOS_DA_CHAVE) expect(ultima().data).not.toHaveProperty(c);
  });

  it('ligar o que já está ligado em outra aba não grava de novo', async () => {
    m.atual = { ligada: true, desde: '2026-12-01' };
    await ligarClube({ db: {}, ligar: true, appUser, hojeDia: HOJE });
    expect(m.writes).toEqual([]);
  });
});

describe('pontos, códigos e Pix', () => {
  it('o navegador só lê os códigos e o Pix, e nem lê os pontos', () => {
    for (const col of [CLUBE_PATHS.RESGATES, CLUBE_PATHS.PIX]) {
      expect(blocoDe(col)).toContain('allow read: if veClube(appId);');
      expect(blocoDe(col)).toContain('allow write: if false;');
    }
    for (const col of [CLUBE_PATHS.PONTOS, CLUBE_PATHS.ESTADO]) expect(RULES).not.toContain(`/data/${col}/`);
    const ve = entre('function veClube(appId)', '\n    }\n');
    for (const t of ["podePadrao(appId, ['clube.entregar', 'clube.montar'])", '!professorDeFabrica(appId)', "hasModule(appId, 'faltosos')"]) expect(ve).toContain(t);
  });
});
