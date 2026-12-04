// Edge Function `espelho` (Deno). Chamada pelo pg_cron (supabase/cron/espelho_cron.sql).
// Segredos: FIREBASE_LEITURA_JSON (conta de serviço só leitura) e
// ESPELHO_CRON_SEGREDO (o mesmo valor que o cron manda em x-espelho-segredo).
// SUPABASE_DB_URL já vem do próprio Supabase. Publicar com --no-verify-jwt:
// quem barra é a conferência do segredo abaixo.
/* global Deno, EdgeRuntime */

import postgres from 'npm:postgres@3.4.5';
import { clienteFirestore } from './firestore.js';
import { banco } from './banco.js';
import { rodar } from './copia.js';

function mesmoTexto(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !b) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function umaVez() {
  const sql = postgres(Deno.env.get('SUPABASE_DB_URL'), { prepare: false, max: 1 });
  try {
    const fs = clienteFirestore(JSON.parse(Deno.env.get('FIREBASE_LEITURA_JSON') || '{}'));
    const r = await rodar({ fs, db: banco((t, p) => sql.unsafe(t, p)) });
    console.log('espelho', JSON.stringify(r)); // só fase, ids e mensagens de erro, sem dado de aluno
    return r;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('método', { status: 405 });
  if (!mesmoTexto(req.headers.get('x-espelho-segredo'), Deno.env.get('ESPELHO_CRON_SEGREDO'))) {
    return new Response('não autorizado', { status: 401 });
  }
  // ?esperar=1 roda e devolve o resumo (para testar à mão). Sem ele, responde
  // na hora e segue em segundo plano, porque o pg_net não espera 2 minutos.
  if (new URL(req.url).searchParams.get('esperar') === '1') {
    try {
      return Response.json(await umaVez());
    } catch (e) {
      return Response.json({ feito: 'erro', erro: String(e?.message || e).slice(0, 200) }, { status: 500 });
    }
  }
  EdgeRuntime.waitUntil(umaVez().catch((e) => console.error('espelho falhou', String(e?.message || e).slice(0, 200))));
  return Response.json({ aceito: true }, { status: 202 });
});
