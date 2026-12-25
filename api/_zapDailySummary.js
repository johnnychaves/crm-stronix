// Ação daily-summary da ponte: os números do resumo diário que o Stronizap manda no WhatsApp. Só lê.
import { instanteDeBrasilia } from './_horarioDeBrasilia.js';
import { normalizeContracts } from '../src/lib/operacional/base.js';
import { deriveLeadState } from '../src/lib/leadState.js';
import { medirMetas } from '../src/lib/metas/medir.js';
import { niveisDaAcademia } from '../src/lib/metas/niveis.js';
import { nomeDaMeta } from '../src/lib/metas/metas.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { leadsDeTeste, semTitulosDeTeste } from '../src/lib/clienteTeste.js';
import {
  contarConversas, vendasDoDia, experimentaisMarcadasNoDia, experimentaisDos7Dias,
  pessoasDoResumo, metasDoResumo, montarResumo,
} from './_resumoDiario.js';

const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
const UM_DIA_MS = 24 * 60 * 60 * 1000;
export const MAX_CONVERSAS = 2000;

// O Firestore devolve Timestamp; os módulos puros esperam Date.
const DATAS_DO_LEAD = [
  'currentContractStartsAt', 'currentContractEndsAt', 'inUseContractEndsAt',
  'appointmentScheduledFor', 'nextFollowUp', 'lastInteractionAt', 'birthDate', 'createdAt',
];
const DATAS_DA_AULA = ['scheduledFor', 'createdAt'];
const comDatas = (doc, campos) => {
  const out = { ...doc };
  for (const c of campos) if (out[c]) out[c] = getSafeDateOrNull(out[c]);
  return out;
};

export function lerPedido(body) {
  const { dia, ate, conversas } = body ?? {};
  if (typeof dia !== 'string' || !DIA_RE.test(dia) || !instanteDeBrasilia(dia, '00:00')) return null;
  if (!Array.isArray(conversas) || conversas.length > MAX_CONVERSAS) return null;
  const fimPedido = ate ? new Date(ate) : null;
  if (fimPedido && Number.isNaN(fimPedido.getTime())) return null;
  // `ate` no começo do dia ou antes dele não tem o que somar.
  if (fimPedido && fimPedido <= instanteDeBrasilia(dia, '00:00')) return null;
  const limpas = conversas
    .filter((c) => c && typeof c.telefone === 'string')
    .map((c) => ({ telefone: c.telefone, email: typeof c.email === 'string' ? c.email : null }));
  return { dia, ate: fimPedido, conversas: limpas };
}

/** `ler(nome)` devolve os docs da coleção da academia; `lerDoc(nome, id)` um doc ou null. */
export async function resumoDaAcademia({ tenantId, tenant, pedido, ler, lerDoc }) {
  const inicio = instanteDeBrasilia(pedido.dia, '00:00');
  const amanha = new Date(inicio.getTime() + UM_DIA_MS);
  const fim = pedido.ate && pedido.ate < amanha ? pedido.ate : amanha;
  const janela = { start: inicio, end: fim };
  const mes = pedido.dia.slice(0, 7);

  const [users, fichas, leadsBrutos, contratosBrutos, aulasBrutas, planos, titulosBrutos, metasDoc, configMetas] = await Promise.all([
    ler('stronix_users'), ler('stronix_equipe'), ler('stronix_leads'), ler('stronix_contratos'), ler('stronix_aulas'),
    ler('stronix_planos'), ler('stronix_titulos'), lerDoc('stronix_metas', mes), lerDoc('stronix_config', 'metas'),
  ]);
  const leads = leadsBrutos.map((l) => comDatas(l, DATAS_DO_LEAD));
  const aulas = aulasBrutas.map((a) => comDatas(a, DATAS_DA_AULA));
  const contratos = normalizeContracts(contratosBrutos);
  // As parcelas do cliente de teste ficam fora da Receita (clienteTeste.js).
  const titulos = semTitulosDeTeste(titulosBrutos, leadsDeTeste(contratosBrutos));
  const pessoas = pessoasDoResumo(users, fichas);
  const userIdPorEmail = new Map(pessoas.map((p) => [p.email, p.userId]));
  const leadPorId = new Map(leads.map((l) => [l.id, l]));

  // shortcut: medirMetas e janelaDoMes usam o fuso do servidor (UTC na Vercel); a meta pode diferir da tela nas 3 últimas horas do mês.
  const medidas = medirMetas({ metas: metasDoc?.metas ?? [], mes, agora: fim, contratos, titulos, fit: titulos, niveis: niveisDaAcademia(configMetas) });

  return montarResumo({
    dia: pedido.dia,
    academia: { nome: tenant?.displayName ?? tenantId, slug: tenantId, modulos: tenant },
    pessoas,
    conversas: contarConversas({ conversas: pedido.conversas, leads, estadoDe: (l) => deriveLeadState(l, fim, 30)?.key, userIdPorEmail }),
    vendas: vendasDoDia(contratos, janela),
    experimentais: experimentaisMarcadasNoDia(aulas, janela),
    experimentais7d: experimentaisDos7Dias(aulas, { fim, leadOf: (id) => leadPorId.get(id) }),
    metas: metasDoResumo(medidas, (m) => nomeDaMeta(m, planos)),
  });
}
