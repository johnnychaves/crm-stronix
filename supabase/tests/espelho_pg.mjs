// Roda pelo espelho.sh. Usa o banco.js de verdade num Postgres local com a
// migration do espelho, e o Firestore falso dos testes da função.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { banco } from '../functions/espelho/banco.js';
import { rodar } from '../functions/espelho/copia.js';
import { clienteFirestore } from '../functions/espelho/firestore.js';
import { firestoreFalso, contaDeTeste, d } from '../functions/espelho/__tests__/firestoreFalso.js';

const pg = createRequire(`${process.env.PG_DIR}/`)('pg');
const client = new pg.Client({ database: process.env.ESPELHO_TEST_DB });
await client.connect();
const q = async (t, p) => (await client.query(t, p)).rows;
const db = banco(q);
const A = 'artifacts/stx/public/data';
const LIM = { tamanho: 2, paginas: 2, segundos: 1e6 };

// O relógio da cópia anda com o do banco, porque o SQL usa now().
const [{ base }] = await q(`select extract(epoch from now()) * 1000 as base`);

const agora = () => new Date(Number(base) + (Date.now() - inicioTeste));
const inicioTeste = Date.now();

const docs = new Map([
  [`${A}/stronix_leads/L1`, d({ nome: 'Ana' }, '2026-12-04T05:00:00Z')],
  [`${A}/stronix_leads/L2`, d({ nome: 'Bia' })],
  [`${A}/stronix_leads/L3`, d({ nome: 'Caio' })],
  [`${A}/stronix_comissao_fechamentos/2026-11/pessoas/u1`, d({ total: 5 })],
  ['tenants/stx', d({ nome: 'STRONIX' })],
  ['tenants/stx/private/zap', d({ chave: 'segredo' })],
]);
const falso = firestoreFalso(docs);
const fs = clienteFirestore(await contaDeTeste(), { fetch: falso.fetch });

// Estado da carga inicial: L1 velho e u0, que depois sumiu do Firestore.
await q(`insert into espelho.copias (tipo, fim) values ('carga_inicial', now() - interval '1 day')`);
await q(`insert into espelho.documentos (caminho, colecao, tenant_id, doc_id, pai, dados, atualizado_em, copiado_em) values
  ($1, 'stronix_leads', 'stx', 'L1', $2, '{"nome":"velho"}', '2026-12-01', now() - interval '1 day'),
  ($3, 'pessoas', 'stx', 'u0', $4, '{}', '2026-12-01', now() - interval '1 day')`,
[`${A}/stronix_leads/L1`, A, `${A}/stronix_comissao_fechamentos/2026-11/pessoas/u0`, `${A}/stronix_comissao_fechamentos/2026-11`]);

async function ateTerminar() {
  for (let i = 0; i < 20; i++) {
    const r = await rodar({ fs, db, agora, limites: LIM });
    if (process.env.DEPURAR) console.log(JSON.stringify(r));
    if (r.feito === 'erro') throw new Error(r.erro);
    if (r.feito === 'feita' || r.feito === 'nada') return i + 1;
  }
  throw new Error('não terminou');
}

const chamadas = await ateTerminar();
assert.ok(chamadas > 2, 'deveria precisar de várias chamadas');
const [p] = await q(`select * from espelho.copias where tipo = 'continua'`);
assert.ok(p.fim && !p.erro && !p.cursor.trava_ate);
assert.equal(p.cursor.conferencia.diferencas, 0);
const vivos = await q(`select caminho, dados from espelho.documentos where apagado_em is null order by 1`);
assert.deepEqual(vivos.map((r) => r.caminho), [
  `${A}/stronix_comissao_fechamentos/2026-11/pessoas/u1`, `${A}/stronix_leads/L1`, `${A}/stronix_leads/L2`,
  `${A}/stronix_leads/L3`, 'tenants/stx']);
assert.equal(vivos.find((r) => r.caminho.endsWith('L1')).dados.nome, 'Ana');
const [u0] = await q(`select apagado_em from espelho.documentos where doc_id = 'u0'`);
assert.ok(u0.apagado_em, 'u0 deveria estar marcado como apagado');
const conf = await q(`select colecao, firestore, espelho, bate from espelho.conferencias order by colecao`);
assert.ok(conf.length >= 3 && conf.every((c) => c.bate), 'conferência deveria bater');
assert.equal(Number(conf.find((c) => c.colecao === 'stronix_leads').firestore), 3);

// A gravação não volta dado para trás.
await q(`update espelho.documentos set atualizado_em = '2030-01-01', dados = '{"nome":"futuro"}' where doc_id = 'L2'`);
const n = await db.gravarLinhas([{ caminho: `${A}/stronix_leads/L2`, colecao: 'stronix_leads', tenant_id: 'stx', doc_id: 'L2', pai: A, dados: { nome: 'Bia' }, atualizado_em: '2026-12-04T06:00:00Z' }]);
assert.equal(n, 0);

// Trava: duas chamadas não andam juntas; trava vencida é retomada.
const [aberta] = await q(`insert into espelho.copias (tipo, cursor) values ('manual', '{}') returning id`);
assert.equal(await db.travar(aberta.id, new Date(Date.now() + 60_000).toISOString()), true);
assert.equal(await db.travar(aberta.id, new Date(Date.now() + 60_000).toISOString()), false);
await q(`update espelho.copias set cursor = jsonb_build_object('trava_ate', (now() - interval '1 minute')::text) where id = $1`, [aberta.id]);
assert.equal(await db.travar(aberta.id, new Date(Date.now() + 60_000).toISOString()), true);
await q(`update espelho.copias set fim = now() where id = $1`, [aberta.id]);

// Leitura que volta vazia não apaga em massa.
for (let i = 0; i < 30; i++) {
  await q(`insert into espelho.documentos (caminho, colecao, tenant_id, doc_id, pai, dados, copiado_em)
    values ($1, 'stronix_aulas', 'stx', $2, $3, '{}', now() - interval '1 day')`, [`${A}/stronix_aulas/a${i}`, `a${i}`, A]);
}
await q(`update espelho.copias set inicio = inicio - interval '1 day' where tipo = 'continua'`);
await ateTerminar();
const [p2] = await q(`select cursor from espelho.copias where tipo = 'continua' order by id desc limit 1`);
assert.deepEqual(p2.cursor.avisos, [{ colecao: 'stronix_aulas', apagariam: 30 }]);
const [{ apagadas }] = await q(`select count(*)::int as apagadas from espelho.documentos where colecao = 'stronix_aulas' and apagado_em is not null`);
assert.equal(apagadas, 0);

await client.end();
console.log(`Espelho no Postgres: ok (${chamadas} chamadas na primeira passada).`);
