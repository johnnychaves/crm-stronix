// As ações da catraca em POST /api/zap (roteadas por api/zap.js): o programa que
// lê o log do Controle de acesso da Next Fit manda as passagens, o vínculo e o
// sinal de vida, e o gestor gera a chave e ajusta a configuração pela tela.
// Spec: docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md.
import { responder, abrirPelaChave } from './_catracaBase.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';

const GESTOR = new Set(['catraca-generate', 'catraca-revoke', 'catraca-config', 'catraca-vincular']);

export async function handleCatraca(req, res) {
  const acao = req.body?.action;
  if (acao === 'catraca-status') return handleStatus(req, res);
  return res.status(400).json({ error: 'Ação inválida' });
}

// Provisório: as tarefas seguintes trocam isto pelos handlers de verdade.
async function handleStatus(req, res) {
  const acesso = await abrirPelaChave(req);
  if (acesso.refusal) return responder(res, acesso.refusal);
  return res.status(200).json({ ok: true, aviso: MSG.rateLimited, gestor: GESTOR.size });
}
