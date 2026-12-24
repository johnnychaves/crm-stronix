// O Clube de recompensas no app do aluno do STRONIX Coach (Johnny, 23/12/2026,
// proposta https://claude.ai/artifact/NtGJa3x7g4CacoyNtZnaWA). A Gestão é a dona
// dos pontos, dos prêmios e das trocas; o app só mostra o que está ligado aqui,
// e o Coach não guarda nada. Ações do Coach, pela chave sck_, no POST do
// api/zap.js:
// - coach-clube: tudo o que as telas do Clube mostram. Desligado na Loja, só
//   { ligado: false }, e o app fica como era.
// - coach-clube-trocar: troca os pontos por um prêmio e devolve o código.
// O Coach confere quem é o aluno antes de chamar; aqui chega o `leadId`.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import {
  acertarIndicacoes, lerCatalogo, lerConfigDoClube, lerEntradas, lerLead, lerPremios, lerPresenca, lerResgates, lerTitulos, trocarPontos, vencerResgates,
} from './_clubeDados.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { enderecoDoProdutoDe } from '../src/lib/produto.js';
import { buildReferralShareLink } from '../src/lib/referrals.js';
import { contaDesde, pixLigados } from '../src/lib/clube/config.js';
import { premiosDoApp } from '../src/lib/clube/premios.js';
import {
  ABERTOS_MAX, BLOQUEIO, bloqueioDe, diasNoMes, EXTRATO_MAX, extratoDe, nomeDoMes, RESGATE, saldoDe, vencimentosDe, venceLogo,
} from '../src/lib/clube/pontos.js';

const HORA = 60 * 60 * 1000;
export const CLUBE_LIMITES = Object.freeze({
  aluno: { limit: 120, windowMs: HORA },
  trocar: { limit: 20, windowMs: HORA },
  academia: { limit: 6000, windowMs: HORA },
});

const LEAD_RE = /^[A-Za-z0-9_-]{1,128}$/;
const PEDIDO_RE = /^[A-Za-z0-9-]{16,64}$/;
const ACOES = new Set(['coach-clube', 'coach-clube-trocar']);

export const CLUBE_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  leadId: 'Aluno inválido.',
  aluno: 'Aluno não encontrado.',
  pedidoInvalido: 'Pedido inválido.',
  desligado: 'O clube está fechado agora.',
  premio: 'Este prêmio saiu do clube. Escolha outro.',
  acabou: 'Este prêmio acabou. Escolha outro.',
  pontos: 'Os seus pontos não chegam para este prêmio.',
  abertos: `Você já tem ${ABERTOS_MAX} prêmios para retirar. Passe na recepção antes de trocar mais.`,
  codigos: 'Não deu para gerar o código agora. Tente de novo daqui a pouco.',
  pedido: 'Não deu para trocar agora. Tente de novo.',
  parcela: 'Há uma parcela em atraso. Seus pontos ficam guardados até você acertar.',
  sem_contrato: 'Para trocar os pontos é preciso ter um plano ativo.',
});

export async function handleClubeDoApp(req, res, abrirPeloCoach) {
  const acao = req.body?.action;
  if (!ACOES.has(acao)) return res.status(400).json({ error: 'Ação inválida' });
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    const leadId = req.body?.leadId;
    if (typeof leadId !== 'string' || !LEAD_RE.test(leadId)) return responder(res, invalidData('leadId', CLUBE_MENSAGENS.leadId));
    const limites = await Promise.all([
      checkRateLimit(`coach-clube:${tenantId}`, CLUBE_LIMITES.academia),
      checkRateLimit(`coach-clube:${tenantId}:${leadId}`, CLUBE_LIMITES.aluno),
      acao === 'coach-clube-trocar' ? checkRateLimit(`coach-clube-trocar:${tenantId}:${leadId}`, CLUBE_LIMITES.trocar) : { ok: true },
    ]);
    if (limites.some((l) => !l.ok)) return responder(res, refusal(429, 'limite', CLUBE_MENSAGENS.limite));
    const config = await lerConfigDoClube(tenantId);
    // Desligado é o comum: nada mais é lido.
    if (!config.ligada) {
      return acao === 'coach-clube' ? res.status(200).json({ ligado: false }) : responder(res, refusal(409, 'desligado', CLUBE_MENSAGENS.desligado));
    }
    const lead = await lerLead(tenantId, leadId);
    if (!lead) return responder(res, refusal(404, 'aluno_nao_encontrado', CLUBE_MENSAGENS.aluno));
    const agora = new Date();
    const c = { req, res, tenantId, tenant, lead, config, agora, hojeDia: hojeEmBrasilia(agora) };
    return acao === 'coach-clube' ? await ver(c) : await trocar(c);
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

// O código como o app mostra. O que cada entrada pagou fica no servidor.
const codigoParaOApp = (r) => ({
  id: r.id, premioId: r.premioId, premioNome: r.premioNome, desenho: r.desenho, retirar: r.retirar, pontos: r.pontos, codigo: r.codigo, valeAte: r.valeAte,
});

const pontosSeLigado = (g) => (g.ligada ? g.pontos : null);

async function ver({ res, tenantId, tenant, lead, config, agora, hojeDia }) {
  const mes = hojeDia.slice(0, 7);
  const [catalogo, premios, titulos, lidos, presenca] = await Promise.all([
    lerCatalogo(tenantId), lerPremios(tenantId), lerTitulos(tenantId, lead.id), lerResgates(tenantId, lead.id),
    config.ganhos.frequencia.ligada ? lerPresenca(tenantId, lead.id, mes) : null,
  ]);
  // O acerto vem antes da leitura dos pontos: quem abre o app depois da aula do
  // amigo já vê o que ganhou.
  const [amigos, venceu] = await Promise.all([
    acertarIndicacoes({ tenantId, lead, config, catalogo, hojeDia }),
    vencerResgates(tenantId, lidos, hojeDia),
  ]);
  const [entradas, resgates] = await Promise.all([lerEntradas(tenantId, lead.id), venceu ? lerResgates(tenantId, lead.id) : lidos]);
  const vencimentos = vencimentosDe(entradas, hojeDia);
  const { primeiraAula, fechouPlano, frequencia, emDia } = config.ganhos;
  const conta = contaDesde(config, frequencia);
  return res.status(200).json({
    ligado: true,
    hoje: hojeDia,
    pontos: saldoDe(entradas, hojeDia),
    vencimentos,
    venceLogo: venceLogo(vencimentos[0], hojeDia) ? vencimentos[0] : null,
    bloqueio: bloqueioDe({ lead, titulos, agora, hojeDia }),
    premios: premiosDoApp(premios).map(({ id, nome, sub, pontos, desenho, retirar }) => ({ id, nome, sub, pontos, desenho, retirar })),
    codigos: resgates.filter((r) => r.status === RESGATE.ABERTO).sort((a, b) => (a.valeAte < b.valeAte ? -1 : 1)).map(codigoParaOApp),
    link: buildReferralShareLink(enderecoDoProdutoDe(tenant), tenantId, lead.id),
    ganhos: {
      primeiraAula: pontosSeLigado(primeiraAula),
      fechouPlano: pontosSeLigado(fechouPlano),
      frequencia: frequencia.ligada ? { pontos: frequencia.pontos, minimo: frequencia.minimo } : null,
      emDia: pontosSeLigado(emDia),
    },
    pix: pixLigados(config, catalogo.planos, catalogo.modalidades).map(({ nome, centavos }) => ({ nome, centavos })),
    prazos: config.prazos,
    frequencia: frequencia.ligada
      ? { mes: nomeDoMes(mes), veio: diasNoMes(presenca, conta), minimo: frequencia.minimo, pontos: frequencia.pontos, desde: conta > `${mes}-01` ? conta : null }
      : null,
    amigos,
    extrato: extratoDe(entradas, resgates, hojeDia).slice(0, EXTRATO_MAX),
  });
}

async function trocar({ req, res, tenantId, lead, config, agora, hojeDia }) {
  const { premioId, pedido } = req.body || {};
  if (typeof premioId !== 'string' || !LEAD_RE.test(premioId)) return responder(res, invalidData('premioId', CLUBE_MENSAGENS.pedidoInvalido));
  if (typeof pedido !== 'string' || !PEDIDO_RE.test(pedido)) return responder(res, invalidData('pedido', CLUBE_MENSAGENS.pedidoInvalido));
  const [titulos, meus] = await Promise.all([lerTitulos(tenantId, lead.id), lerResgates(tenantId, lead.id)]);
  // O pedido repetido devolve o código mesmo que algo tenha mudado depois dele.
  const bloqueio = meus.some((r) => r.id === pedido && r.status === RESGATE.ABERTO) ? null : bloqueioDe({ lead, titulos, agora, hojeDia });
  if (bloqueio) return responder(res, refusal(409, bloqueio, CLUBE_MENSAGENS[bloqueio === BLOQUEIO.PARCELA ? 'parcela' : 'sem_contrato']));
  await vencerResgates(tenantId, meus, hojeDia);
  const r = await trocarPontos({ tenantId, lead, premioId, pedido, config, hojeDia });
  if (r.recusa) return responder(res, refusal(409, r.recusa, CLUBE_MENSAGENS[r.recusa]));
  return res.status(r.repetido ? 200 : 201).json({ codigo: codigoParaOApp(r.resgate) });
}
