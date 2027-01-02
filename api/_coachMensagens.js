// As mensagens automáticas pelo app do aluno do STRONIX Coach (parte 4; proposta
// aprovada pelo Johnny em 16/12/2026: https://claude.ai/artifact/RFKBdNDjJnCxJF3UQqy5Xs).
// Uma ação do Coach, pela chave sck_, no POST do api/zap.js, sem aluno:
//
// - coach-mensagens-app: o Coach pergunta de 5 em 5 minutos (na mesma rodada
//   do aviso do Feed). Manda o resultado dos avisos da vez anterior
//   (`resultados`: [{ id, resultado }], com enviada, sem_app, limite ou
//   falhou) e recebe até `quer` itens novos do app ([{ id, leadId, texto }]).
//   Cada item sai daqui uma vez só: vira "no_app" numa transação antes de
//   voltar (melhor faltar um aviso que mandar dois). O item que o Coach não
//   confirma até o dia virar vira "falhou" na tarefa de hora em hora.
//
// Quem recebe, o texto e o limite do dia são da fila (src/lib/mensagens/fila.js),
// montada de hora em hora pelo api/_mensagens.js. Aqui só se entrega. Fora da
// janela dos Ajustes nada é entregue. Quem tem o app é o Coach que sabe: lá só
// recebe quem usa o app da academia (acesso_liberado ou conta de teste).
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { bancoReal, registrarNaFicha } from './_mensagens.js';
import {
  RESULTADOS_DO_APP, agoraEmBrasilia, itemParaOApp, naJanela, prontoParaOApp, resultadoDoApp,
} from '../src/lib/mensagens/fila.js';

const HORA = 60 * 60 * 1000;
// O Coach pergunta 12 vezes por hora, com até 5 pedidos por rodada; o resto é folga.
export const MENSAGENS_APP_LIMITE = Object.freeze({ limit: 150, windowMs: HORA });
// Itens por pedido e resultados por pedido.
export const MENSAGENS_APP_MAX = 50;
export const RESULTADOS_MAX = 100;

const ID_RE = /^[^/\s]{1,700}$/;

export const MENSAGENS_APP_TEXTOS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  resultados: `Mande até ${RESULTADOS_MAX} resultados.`,
  quer: `Peça de 0 a ${MENSAGENS_APP_MAX} mensagens.`,
});

export async function handleMensagensApp(req, res, abrirPeloCoach, db = bancoReal) {
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;

    const resultados = req.body?.resultados ?? [];
    if (!Array.isArray(resultados) || resultados.length > RESULTADOS_MAX) return responder(res, invalidData('resultados', MENSAGENS_APP_TEXTOS.resultados));
    const quer = req.body?.quer ?? 20;
    if (!Number.isInteger(quer) || quer < 0 || quer > MENSAGENS_APP_MAX) return responder(res, invalidData('quer', MENSAGENS_APP_TEXTOS.quer));

    const vez = await checkRateLimit(`coach-mensagens-app:${tenantId}`, MENSAGENS_APP_LIMITE);
    if (!vez.ok) return responder(res, refusal(429, 'limite', MENSAGENS_APP_TEXTOS.limite));

    const agora = db.agora();
    // O resultado da vez anterior: só fecha o item do app que ainda está saindo.
    let fechados = 0;
    const naFicha = [];
    for (const r of resultados) {
      if (!r || typeof r.id !== 'string' || !ID_RE.test(r.id) || !RESULTADOS_DO_APP.includes(r.resultado)) continue;
      const patch = resultadoDoApp(r.resultado, agora.toISOString());
      const feito = await db.trocarSeAinda(tenantId, r.id, (x) => x.canal === 'app' && x.status === 'no_app', patch);
      if (!feito) continue;
      fechados += 1;
      // Quem não tem o app não recebeu nada: fica só na aba Enviadas.
      if (patch.status !== 'pulada') naFicha.push({ item: feito, em: agora, entrega: patch.status, motivo: patch.motivo });
    }
    await registrarNaFicha(db, tenantId, naFicha);

    const academia = tenant?.displayName || null;
    if (quer === 0 || !naJanela(await db.ajustes(tenantId), agora)) return res.status(200).json({ academia, itens: [], fechados });

    const { dia: hoje } = agoraEmBrasilia(agora);
    const itens = [];
    for (const candidato of (await db.filaDoApp(tenantId, hoje, quer)).filter((x) => prontoParaOApp(x, hoje))) {
      const item = await db.trocarSeAinda(tenantId, candidato.id, (x) => prontoParaOApp(x, hoje), { status: 'no_app', motivo: null, entregueEm: agora.toISOString() });
      if (item) itens.push(itemParaOApp(item));
    }
    return res.status(200).json({ academia, itens, fechados });
  } catch (e) {
    throw scrubbedError('coach-mensagens-app', e);
  }
}
