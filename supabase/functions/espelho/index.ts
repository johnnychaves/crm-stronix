// Entrada da função espelho no Supabase (Deno).
// Modos: ?modo=noite (cópia completa, retomável), ?modo=hora (as coleções que mudam)
// ?modo=conferir (conferência do dia) e ?modo=teste (manda um e-mail de teste, sem ler o Firestore). Os avisos por e-mail saem pelo Resend
// (segredos RESEND_API_KEY e ESPELHO_ALERTA_PARA; ESPELHO_ALERTA_DE é opcional).
// Quem chama é o pg_cron, com o cabeçalho x-espelho-segredo. Não há JWT (verify_jwt = false).
// O segredo esperado mora só no Vault ('espelho_segredo'): a função o lê pelo banco,
// então o valor nunca passa por variável de ambiente nem por quem publica.
// Nenhum dado de aluno sai na resposta: só contagens e caminhos.

import postgres from 'npm:postgres@3.4.5';
import { criarBanco } from './banco.js';
import { criarFirestore } from './firestore.js';
import { criarObterToken } from './token.js';
import { rodar } from './rodar.js';
import { criarAlerta, criarEnvioResend } from './alerta.js';

const MODOS = new Set(['noite', 'hora', 'conferir', 'teste']);
const REMETENTE = 'Espelho STRONIX <nao-responda@stronilead.com.br>';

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

  const consulta = (t: string, p?: unknown[]) => sql!.unsafe(t, p as never);
  const banco = criarBanco(consulta);
  const alerta = criarAlerta({
    banco,
    enviar: criarEnvioResend({
      chave: Deno.env.get('RESEND_API_KEY') || '',
      para: Deno.env.get('ESPELHO_ALERTA_PARA') || '',
      de: Deno.env.get('ESPELHO_ALERTA_DE') || REMETENTE,
    }),
  });

  if (modo === 'teste') {
    const r = await alerta.avisar('teste', 'Teste do aviso por e-mail', [
      'Este é um teste do aviso do espelho. Se ele chegou, os alertas estão funcionando.',
    ]);
    return json({ modo, ...r }, r.enviado || r.motivo === 'ja_avisado' ? 200 : 500);
  }

  try {
    obterToken ??= criarObterToken({ contaJson: Deno.env.get('FIREBASE_LEITURA_JSON') || '' });
    const fs = criarFirestore({ projectId: obterToken.projectId, obterToken });
    const r = await rodar({ modo, fs, banco, alerta });
    return json({ modo, ...r });
  } catch (e) {
    // A mensagem não leva dado de aluno: vem do token, do banco ou do Firestore.
    const msg = String((e as Error)?.message || e).slice(0, 300);
    console.error(`espelho ${modo} falhou: ${msg}`);
    await alerta.avisar(`${modo}_falhou`, `A chamada ${modo} do espelho falhou`, [
      `A função espelho (modo ${modo}) parou com: ${msg}`,
    ]);
    return json({ erro: 'falhou' }, 500);
  }
});
