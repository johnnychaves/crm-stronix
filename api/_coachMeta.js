// A Meta diária do professor no STRONIX Coach: os faltosos e os em risco, com o
// contato voltando para a ficha daqui (decisão do Johnny, 22/12/2026: o
// professor usa um sistema só). Do Coach, pela chave sck_, pelo POST do
// api/zap.js. Ações:
// - coach-meta { professorId }: a lista de um professor ou, sem ele, da academia;
// - coach-meta-contato { pessoa, leadId, chave, canal, resultado, ... };
// - coach-meta-voltou { pessoa, leadId, chave }.
// Quem vê o quê o Coach confere antes; na gravação, o papel e o professor da
// pessoa são relidos aqui. Regras no _coachMetaRegras.js, banco no _coachMetaDados.js.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { academiaAtiva } from './_coachEquipe.js';
import { hojeDe, lerContato, lerPedidoDaMeta, lerPessoa, META_MENSAGENS, montarMeta } from './_coachMetaRegras.js';
import { gravarContato, gravarJaVoltou, lerMeta, pessoaDaEquipe } from './_coachMetaDados.js';

const HORA = 60 * 60 * 1000;
export const META_LEITURA_LIMITE = Object.freeze({ limit: 600, windowMs: HORA });
export const META_GRAVACAO_LIMITE = Object.freeze({ limit: 600, windowMs: HORA });

const STATUS_DO_ERRO = { sumiu: 404, deOutro: 403, mudou: 409 };
const recusa = (erro) => (STATUS_DO_ERRO[erro]
  ? refusal(STATUS_DO_ERRO[erro], erro === 'deOutro' ? 'de_outro' : erro, META_MENSAGENS[erro])
  : invalidData(erro, META_MENSAGENS[erro]));

export async function handleMeta(req, res, abrirPeloCoach) {
  const acao = req.body?.action;
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    if (!academiaAtiva(tenant)) return responder(res, refusal(403, 'academia_bloqueada', META_MENSAGENS.bloqueada));
    const lendo = acao === 'coach-meta';
    const limite = await checkRateLimit(`${lendo ? 'coach-meta' : 'coach-meta-gravar'}:${tenantId}`, lendo ? META_LEITURA_LIMITE : META_GRAVACAO_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', META_MENSAGENS.limite));

    const agora = new Date();
    if (lendo) {
      const pedido = lerPedidoDaMeta(req.body);
      if (!pedido) return responder(res, invalidData('professorId', META_MENSAGENS.pedido));
      const dados = await lerMeta(tenantId, pedido.professorId);
      return res.status(200).json(montarMeta({ ...dados, tenant, hojeDia: hojeDe(agora), agora }));
    }
    if (acao !== 'coach-meta-contato' && acao !== 'coach-meta-voltou') return res.status(400).json({ error: 'Ação inválida' });

    const lida = lerPessoa(req.body);
    const contato = lerContato(req.body);
    if (!lida || !contato) return responder(res, invalidData('pedido', META_MENSAGENS.pedido));
    const pessoa = lida.uid ? await pessoaDaEquipe(tenantId, lida.uid) : lida;
    if (!pessoa) return responder(res, refusal(403, 'sem_acesso', META_MENSAGENS.pessoa));
    if (acao === 'coach-meta-contato' && !contato.canal) return responder(res, recusa('canal'));
    const r = acao === 'coach-meta-contato'
      ? await gravarContato(tenantId, contato, pessoa, hojeDe(agora))
      : await gravarJaVoltou(tenantId, contato, pessoa);
    return r.erro ? responder(res, recusa(r.erro)) : res.status(200).json(r);
  } catch (e) {
    throw scrubbedError(String(acao || 'coach-meta').slice(0, 40), e);
  }
}
