// A Comunidade no app do aluno, pela ponte com o STRONIX Coach (chave sck_):
// - coach-comunidade { leadId, colegas, dupla, convites }: a meta do mês, o ranking, o mural, a
//   disputa dos times, o que é da própria pessoa e o nome e a foto dos `colegas` que
//   podem aparecer. As conquistas (os selos), os aplausos e a dupla são do Coach; daqui
//   sai só quem pode ser citado e, com `dupla`, os treinos por semana dos dois. Os
//   `convites` são os colegas da dupla e dos convites: só ali o cliente de teste tem nome.
// - coach-comunidade-metas { metas }: os dias por semana de cada aluno, uma vez
//   por dia, para o mural de quem está em dia com a própria meta.
//
// Do colega sai o nome curto, a foto do cadastro (só o link cifrado do
// _comunidadeFoto.js), os dias e as semanas seguidas. Nunca o id, o endereço da foto,
// o telefone nem o motivo de um nome não aparecer.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import {
  guardarMetas, lerAberturaDaSemana, lerBase, lerConfigDaComunidade, lerHorasDoAluno, lerLead, lerMetas, lerRetrato, motivoDoLead, nomeDoTeste,
} from './_comunidadeDados.js';
import { linksDasFotos } from './_comunidadeFoto.js';
import { hojeEmBrasilia, somarDias } from '../src/lib/faltosos/dias.js';
import { metaDoMes, nomeDoMes, somarMes, ultimoDiaDoMes } from '../src/lib/comunidade/config.js';
import { bateuAPropriaMeta, diaDaMeta, META_PADRAO, meuLugar, MURAL_MAX, primeirosLugares, segundaDe } from '../src/lib/comunidade/contas.js';
import { disputaDaPessoa, treinosPorSemana } from '../src/lib/comunidade/times.js';

const HORA = 60 * 60 * 1000;
export const COMUNIDADE_LIMITES = Object.freeze({
  aluno: { limit: 120, windowMs: HORA },
  academia: { limit: 6000, windowMs: HORA },
  metas: { limit: 20, windowMs: HORA },
});
const LEAD_RE = /^[A-Za-z0-9_-]{1,128}$/;
const ACOES = new Set(['coach-comunidade', 'coach-comunidade-metas']);
export const COLEGAS_MAX = 60;
// Quantas semanas da dupla o Coach confere a cada abertura.
export const SEMANAS_DA_DUPLA = 6;
const METAS_MAX = 5000;

export const COMUNIDADE_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  leadId: 'Aluno inválido.',
  aluno: 'Aluno não encontrado.',
  pedido: 'Pedido inválido.',
});

export async function handleComunidadeDoApp(req, res, abrirPeloCoach) {
  const acao = req.body?.action;
  if (!ACOES.has(acao)) return res.status(400).json({ error: 'Ação inválida' });
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const agora = new Date();
    const c = { req, res, tenantId: acesso.tenantId, tenant: acesso.tenant, agora, hoje: hojeEmBrasilia(agora) };
    return acao === 'coach-comunidade' ? await ver(c) : await receberMetas(c);
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

async function ver({ req, res, tenantId, tenant, agora, hoje }) {
  const { leadId, colegas = [], dupla = null, convites = [] } = req.body;
  if (typeof leadId !== 'string' || !LEAD_RE.test(leadId)) return responder(res, invalidData('leadId', COMUNIDADE_MENSAGENS.leadId));
  for (const [campo, ids] of Object.entries({ colegas, convites })) {
    if (!Array.isArray(ids) || ids.length > COLEGAS_MAX || ids.some((id) => typeof id !== 'string' || !LEAD_RE.test(id))) {
      return responder(res, invalidData(campo, COMUNIDADE_MENSAGENS.pedido));
    }
  }
  if (dupla !== null && (typeof dupla !== 'string' || !LEAD_RE.test(dupla) || dupla === leadId)) return responder(res, invalidData('dupla', COMUNIDADE_MENSAGENS.pedido));
  const limites = await Promise.all([
    checkRateLimit(`coach-comunidade:${tenantId}`, COMUNIDADE_LIMITES.academia),
    checkRateLimit(`coach-comunidade:${tenantId}:${leadId}`, COMUNIDADE_LIMITES.aluno),
  ]);
  if (limites.some((l) => !l.ok)) return responder(res, refusal(429, 'limite', COMUNIDADE_MENSAGENS.limite));
  const config = await lerConfigDaComunidade(tenantId);
  // Desligada é o comum: nada mais é lido.
  if (!config.ligada) return res.status(200).json({ ligada: false });

  const mes = hoje.slice(0, 7);
  const seg = segundaDe(hoje);
  const de = [`${mes}-01`, dupla ? somarDias(seg, -7 * (SEMANAS_DA_DUPLA - 1)) : seg].sort()[0];
  const [lead, base, horas, metas, abertura, horasDaDupla] = await Promise.all([
    lerLead(tenantId, leadId), lerBase(tenantId, mes, { agora, hoje }), lerHorasDoAluno(tenantId, leadId, { de, hoje }), lerMetas(tenantId, hoje),
    lerAberturaDaSemana(tenantId, { agora, hoje }), dupla ? lerHorasDoAluno(tenantId, dupla, { de, hoje }) : null,
  ]);
  const dias = Object.keys(horas).filter((d) => d.slice(0, 7) === mes).sort();
  if (!lead) return responder(res, refusal(404, 'aluno_nao_encontrado', COMUNIDADE_MENSAGENS.aluno));
  const retrato = await lerRetrato(tenantId, mes, { agora, hoje, base, abertura });

  const meta = metaDoMes(config, mes, base.totais);
  const antes = somarMes(mes, -1);
  const doAntes = base.totais.find((t) => t.mes === antes);
  const metaDeAntes = doAntes ? metaDoMes(config, antes, base.totais.filter((t) => t.mes < antes)) : null;
  const { lista, empatados } = primeirosLugares(retrato.noRanking);
  const nome = retrato.nomes[leadId] ?? nomeDoTeste(lead, { agora, hoje });
  const alvo = metas.dados[leadId] ?? META_PADRAO;
  const naMeta = bateuAPropriaMeta({ base: base.alunos[leadId], dias, hoje, alvo });
  // O próprio aluno sai do mural: o app o mostra à parte, na frente.
  const mural = retrato.mural.filter((id) => id !== leadId);
  const noMural = mural.slice(0, MURAL_MAX);
  const fotoDo = linksDasFotos(tenant, tenantId, retrato.fotos);
  const daDupla = [...new Set(dupla ? [dupla, ...convites] : convites)];
  const nomes = { ...retrato.nomes };
  await Promise.all(daDupla.filter((id) => !nomes[id]).map(async (id) => { nomes[id] = nomeDoTeste(await lerLead(tenantId, id), { agora, hoje }); }));
  const citados = [...new Set([...daDupla, ...colegas])].filter((id) => nomes[id]);
  const porSemana = (h) => treinosPorSemana(Object.keys(h), { hoje, semanas: SEMANAS_DA_DUPLA });
  return res.status(200).json({
    ligada: true,
    hoje,
    mes: { id: mes, nome: nomeDoMes(mes), dias: Number(ultimoDiaDoMes(mes).slice(8)) },
    meta: {
      alvo: meta.alvo,
      premio: meta.premio,
      total: retrato.total,
      porDia: retrato.porDia,
      bateuEm: diaDaMeta(retrato.porDia, meta.alvo, mes),
    },
    anterior: doAntes ? { nome: nomeDoMes(antes), total: doAntes.total, bateu: metaDeAntes.alvo != null && doAntes.total >= metaDeAntes.alvo } : null,
    ranking: { lista: lista.map(({ id, ...p }) => ({ ...p, foto: fotoDo(id), eu: id === leadId })), empatados, pessoas: retrato.noRanking.length },
    mural: { total: mural.length + (naMeta ? 1 : 0), nomes: noMural.map((id) => retrato.nomes[id]), fotos: noMural.map(fotoDo) },
    eu: {
      ...meuLugar({ leadId, noRanking: retrato.noRanking, dias, base: base.alunos[leadId], mes, hoje }),
      diasDoMes: dias.map((d) => Number(d.slice(8))),
      nome,
      alvo,
      naMeta,
      semNome: motivoDoLead(lead, hoje),
    },
    times: disputaDaPessoa({ abertura, semana: retrato.semana, leadId, horas, hoje }),
    // Os treinos por semana dos dois, só para o Coach conferir as semanas da dupla.
    dupla: dupla ? { eu: porSemana(horas), par: porSemana(horasDaDupla) } : null,
    nomes: Object.fromEntries(citados.map((id) => [id, nomes[id]])),
    fotos: Object.fromEntries(citados.filter((id) => retrato.fotos[id]).map((id) => [id, fotoDo(id)])),
    // O Coach manda os dias por semana dos alunos quando os daqui não são de hoje.
    pedirMetas: !metas.deHoje,
  });
}

async function receberMetas({ req, res, tenantId, agora, hoje }) {
  const metas = req.body?.metas;
  const pares = metas && typeof metas === 'object' && !Array.isArray(metas) ? Object.entries(metas) : null;
  if (!pares || pares.length > METAS_MAX || pares.some(([id, n]) => !LEAD_RE.test(id) || !Number.isInteger(n) || n < 1 || n > 7)) {
    return responder(res, invalidData('metas', COMUNIDADE_MENSAGENS.pedido));
  }
  const limite = await checkRateLimit(`coach-comunidade-metas:${tenantId}`, COMUNIDADE_LIMITES.metas);
  if (!limite.ok) return responder(res, refusal(429, 'limite', COMUNIDADE_MENSAGENS.limite));
  const config = await lerConfigDaComunidade(tenantId);
  if (config.ligada) await guardarMetas(tenantId, Object.fromEntries(pares), { agora, hoje });
  return res.status(200).json({ ok: true });
}
