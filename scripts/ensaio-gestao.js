// O ensaio da Gestão no Supabase antes da virada (etapa 4 da divisão).
// A academia de ensaio (supabase/gestao/ensaio.js) só existe no Supabase, com
// dados inventados. O gestor entra pelo convite que o SQL cria: o aceite, no
// projeto de ensaio, cria a conta do Firebase com a marca do Supabase.
//
//   node scripts/ensaio-gestao.js sql <email> <origem do projeto de ensaio>
//     Imprime o SQL que cria a academia de ensaio (aplicar no stronix-2-0 com o
//     OK do Johnny) e, num comentário no fim, o link do convite.
//   node scripts/ensaio-gestao.js desfazer
//     Imprime o SQL que apaga tudo da academia de ensaio.
// Não fala com banco nenhum.

import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { linkDoConvite, sqlDoEnsaio, sqlParaDesfazer } from '../supabase/gestao/ensaio.js';

const [acao, ...args] = process.argv.slice(2);

try {
  if (acao === 'sql' && args[0] && /^https:\/\/[a-z0-9.-]+$/.test(args[1] || '')) {
    const token = randomUUID();
    console.log(sqlDoEnsaio({ email: args[0], token, agoraMs: Date.now() }));
    console.log(`-- Convite: ${linkDoConvite(args[1], token)}`);
  } else if (acao === 'desfazer') {
    console.log(sqlParaDesfazer());
  } else {
    console.error('Uso: node scripts/ensaio-gestao.js sql <email> <https://origem> | desfazer');
    process.exit(1);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
