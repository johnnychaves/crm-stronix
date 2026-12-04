// Entrada da função espelho no Supabase (Deno).
// Modos: ?modo=noite (cópia completa, retomável) e ?modo=conferir (conferência do dia).
// Quem chama é o pg_cron, com o cabeçalho x-espelho-segredo. Não há JWT (verify_jwt = false).
// O segredo esperado mora só no Vault ('espelho_segredo'): a função o lê pelo banco,
// então o valor nunca passa por variável de ambiente nem por quem publica.
// Nenhum dado de aluno sai na resposta: só contagens e caminhos.

import postgres from 'npm:postgres@3.4.5';
import { criarBanco } from './banco.js';
import { criarFirestore } from './firestore.js';
import { criarObterToken } from './token.js';
import { copiaDaNoite } from './copia.js';
import { conferir } from './conferencia.js';

const MODOS = new Set(['noite', 'conferir']);

function mesmoTexto(a: string, b: string) {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let dif = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) dif |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return dif === 0;
}

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

let sql: ReturnType<typeof postgres> | null = null;
let obterToken: ReturnType<typeof criarObterToken> | null = null;
let segredoEsperado: string | null = null;

async function lerSegredo() {
  if (segredoEsperado) return segredoEsperado;
  sql ??= postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2 });
  const linhas = await sql.unsafe(
    "select decrypted_secret from vault.decrypted_secrets where name = 'espelho_segredo' limit 1",
  );
  segredoEsperado = String(linhas[0]?.decrypted_secret || '');
  return segredoEsperado;
}

Deno.serve(async (req) => {
  const recebido = req.headers.get('x-espelho-segredo') || '';
  if (!recebido) return json({ erro: 'nao_autorizado' }, 401);
  let segredo = '';
  try {
    segredo = await lerSegredo();
  } catch (e) {
    console.error(`espelho: segredo ilegível (${String((e as Error)?.message || e).slice(0, 120)})`);
    return json({ erro: 'falhou' }, 500);
  }
  if (!segredo || !mesmoTexto(recebido, segredo)) return json({ erro: 'nao_autorizado' }, 401);

  const modo = new URL(req.url).searchParams.get('modo') || '';
  if (!MODOS.has(modo)) return json({ erro: 'modo_invalido' }, 400);

  try {
    obterToken ??= criarObterToken({ contaJson: Deno.env.get('FIREBASE_LEITURA_JSON') || '' });
    const consulta = (t: string, p?: unknown[]) => sql!.unsafe(t, p as never);
    const banco = criarBanco(consulta);
    const fs = criarFirestore({ projectId: obterToken.projectId, obterToken });

    const r = modo === 'noite' ? await copiaDaNoite({ fs, banco }) : await conferir({ fs, banco });
    return json({ modo, ...r });
  } catch (e) {
    // A mensagem não leva dado de aluno: vem do token, do banco ou do Firestore.
    console.error(`espelho ${modo} falhou: ${String((e as Error)?.message || e).slice(0, 300)}`);
    return json({ erro: 'falhou' }, 500);
  }
});
