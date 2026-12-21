// O envio das réguas de follow-up dos leads (parte 2; proposta aprovada pelo
// Johnny em 21/12/2026: https://claude.ai/artifact/R8vqeZHtkoBAF4qnLkPeXC).
// Roda dentro da rodada de hora em hora das mensagens automáticas
// (api/_mensagens.js), depois das automações dos alunos.
//
// Em cada academia com régua ligada:
// 1. quem entrou desde a última rodada: o desfecho da aula (Faltou e Veio,
//    pelo appointmentOutcomeAt) e a mensagem da equipe sem resposta no
//    Stronizap (Cadastrou e não agendou, pelas linhas do dia e pelo
//    zapSignalAt);
// 2. dentro da janela dos Ajustes, o passo de cada lead na régua (quando
//    para, quando espera, qual etapa sai), com as regras de
//    src/lib/mensagens/reguasEnvio.js;
// 3. a mensagem entra na fila (stronix_mensagens_fila, a mesma das
//    automações, e por isso aparece na aba Enviadas) e vai para o Stronizap
//    sem número escolhido: o Stronizap manda pela conversa que o lead já tem.
//
// O estado de cada lead fica em stronix_mensagens_reguas_leads/{leadId}, que
// só o servidor grava.
import { adminDb } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { horariosDaPonte, janelaDosHorarios, listasDasGrades, temHorarios } from './_zapHorarios.js';
import { agoraEmBrasilia, fimDaJanela, idDaFila, naJanela } from '../src/lib/mensagens/fila.js';
import { normalizarConfig } from '../src/lib/mensagens/reguas.js';
import { somarDias } from '../src/lib/faltosos/dias.js';
import {
  chaveDaFila, entradaDoCadastro, entradaPorDesfecho, ms, nomeNaFila, passoDaRegua, terminouCom, textoDaEtapa,
  valoresDoLead,
} from '../src/lib/mensagens/reguasEnvio.js';

export const REGUAS_PATHS = Object.freeze({
  REGUAS: 'stronix_mensagens_reguas',
  CONFIG: 'stronix_mensagens_reguas_config',
  ESTADOS: 'stronix_mensagens_reguas_leads',
  LEADS: 'stronix_leads',
  INTERACTIONS: 'stronix_interactions',
  FUNNELS: 'stronix_funnels',
  GRADES: 'stronix_grades',
  MODALITIES: 'stronix_modalities',
  UNITS: 'stronix_units',
  AULAS: 'stronix_aulas',
});

const HORA = 60 * 60 * 1000;
// Na primeira rodada, e depois de muito tempo sem rodar, olha no máximo as
// últimas 2 horas: régua ligada hoje não puxa a aula da semana passada.
const OLHAR_ATRAS_MS = 2 * HORA;
const SINAIS_DA_EQUIPE = new Set(['pessoa_enviou', 'ia_enviou']);

const col = (t, nome) => dataCollection(t, nome);
const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

async function porIds(t, nome, ids) {
  const unicos = [...new Set(ids.filter(Boolean))];
  const out = [];
  for (let i = 0; i < unicos.length; i += 100) {
    const refs = unicos.slice(i, i + 100).map((id) => col(t, nome).doc(id));
    // O getAll recusa ser chamado sem nenhum documento.
    if (refs.length) out.push(...(await adminDb.getAll(...refs)).filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() })));
  }
  return out;
}

// --- O banco, de verdade (o teste troca por um de memória) -------------------

export const bancoDasReguas = {
  reguasLigadas: async (t) => docs(await col(t, REGUAS_PATHS.REGUAS).where('ligada', '==', true).get()),
  configReguas: async (t) => { const s = await col(t, REGUAS_PATHS.CONFIG).doc('leads').get(); return s.exists ? s.data() : null; },
  estadosAtivos: async (t) => docs(await col(t, REGUAS_PATHS.ESTADOS).where('status', '==', 'ativa').limit(2000).get()),
  estadosPorIds: async (t, ids) => porIds(t, REGUAS_PATHS.ESTADOS, ids),
  // `novo`: o estado inteiro de uma rodada nova (por cima do que havia). Sem
  // ele, junta (as etapas feitas se somam).
  gravarRegua: async (t, leadId, dados, { novo = false } = {}) => {
    await col(t, REGUAS_PATHS.ESTADOS).doc(leadId).set({ tenantId: t, leadId, ...dados, atualizadoEm: new Date() }, { merge: !novo });
  },
  leadsPorIds: async (t, ids) => porIds(t, REGUAS_PATHS.LEADS, ids),
  leadsComDesfechoDesde: async (t, desde) => docs(await col(t, REGUAS_PATHS.LEADS).where('appointmentOutcomeAt', '>=', desde).get()),
  leadsComSinalDesde: async (t, desde) => docs(await col(t, REGUAS_PATHS.LEADS).where('zapSignalAt', '>=', desde).get()),
  // As linhas do Stronizap de mensagem da equipe (a primeira de cada dia).
  linhasDaEquipeDesde: async (t, desde) => docs(await col(t, REGUAS_PATHS.INTERACTIONS).where('createdAt', '>=', desde).get())
    .filter((i) => i.type === 'zap_signal' && SINAIS_DA_EQUIPE.has(i.signal))
    .map((i) => ({ leadId: i.leadId, em: ms(i.createdAt) })),
  linhasPorIds: async (t, ids) => (await porIds(t, REGUAS_PATHS.INTERACTIONS, ids)).map((i) => ({ leadId: i.leadId, em: ms(i.createdAt) })),
  funis: async (t) => docs(await col(t, REGUAS_PATHS.FUNNELS).get()).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
  // As modalidades (para o preço) e os próximos horários livres de aula
  // experimental da Grade, a mesma conta do balão do Stronizap.
  catalogoDasReguas: async (t, agora) => {
    const [modalidades, units, grades] = await Promise.all([
      col(t, REGUAS_PATHS.MODALITIES).get().then(docs),
      col(t, REGUAS_PATHS.UNITS).get().then(docs),
      col(t, REGUAS_PATHS.GRADES).get().then(docs),
    ]);
    const listas = listasDasGrades(grades);
    if (!listas || !temHorarios(listas)) return { modalidades, aula: [] };
    const { de, ate } = janelaDosHorarios(agora);
    const registros = docs(await col(t, REGUAS_PATHS.AULAS).where('scheduledFor', '>=', de).where('scheduledFor', '<', ate).get());
    return { modalidades, aula: horariosDaPonte({ listas, modalities: modalidades, units, registros, now: agora }).aula };
  },
};

// --- Uma academia numa rodada -------------------------------------------------

const agrupar = (linhas) => {
  const m = new Map();
  for (const l of linhas) if (l.leadId && Number.isFinite(l.em)) m.set(l.leadId, [...(m.get(l.leadId) || []), l.em]);
  return m;
};

// `mandar` é o mandarWhatsApp das automações (a mesma entrega ao Stronizap,
// aqui sem número escolhido). Devolve o que fez, sem nome de lead.
export async function rodarReguas(db, { tenantId, tenant, agora, ajustes, estado = {}, ate, mandar }) {
  const resumo = { entraram: 0, mandadas: 0, pararam: 0 };
  const agoraMs = agora.getTime();
  const reguas = new Map((await db.reguasLigadas(tenantId)).filter((r) => r.ligada === true).map((r) => [r.id, r]));
  const ativos = await db.estadosAtivos(tenantId);
  const marcarRodada = () => db.gravarEstado(tenantId, { reguasDesde: agora.toISOString() });
  if (!reguas.size && !ativos.length) return marcarRodada().then(() => resumo);

  const desde = new Date(Math.max(ms(estado.reguasDesde) ?? 0, agoraMs - OLHAR_ATRAS_MS));
  const saidas = await db.saidas(tenantId);
  const ctx = { agora, saidas, funis: reguas.size ? await db.funis(tenantId) : [] };
  const leads = new Map();
  const estados = new Map(ativos.map((e) => [e.leadId, e]));

  // 1. Quem entrou desde a última rodada.
  const daAula = ['faltou', 'veio'].map((id) => reguas.get(id)).filter(Boolean);
  const cadastro = reguas.get('cadastro');
  const porDesfecho = daAula.length ? await db.leadsComDesfechoDesde(tenantId, desde) : [];
  const linhas = cadastro ? agrupar(await db.linhasDaEquipeDesde(tenantId, desde)) : new Map();
  const comSinal = cadastro ? await db.leadsComSinalDesde(tenantId, desde) : [];
  for (const l of [...porDesfecho, ...comSinal]) leads.set(l.id, l);
  const semLer = [...linhas.keys()].filter((id) => !leads.has(id));
  for (const l of semLer.length ? await db.leadsPorIds(tenantId, semLer) : []) leads.set(l.id, l);
  const candidatos = [...leads.keys()].filter((id) => !estados.has(id));
  for (const e of candidatos.length ? await db.estadosPorIds(tenantId, candidatos) : []) estados.set(e.leadId || e.id, e);

  for (const lead of porDesfecho) {
    for (const r of daAula) {
      const novo = entradaPorDesfecho(r, lead, ctx, estados.get(lead.id) || null);
      if (!novo) continue;
      await db.gravarRegua(tenantId, lead.id, novo, { novo: true });
      estados.set(lead.id, { leadId: lead.id, ...novo });
      resumo.entraram += 1;
    }
  }
  if (cadastro) {
    for (const id of new Set([...linhas.keys(), ...comSinal.map((l) => l.id)])) {
      const lead = leads.get(id);
      if (!lead) continue;
      const r = entradaDoCadastro(cadastro, lead, { ...ctx, linhas: linhas.get(id) || [] }, estados.get(id) || null);
      if (r?.novo) {
        await db.gravarRegua(tenantId, id, r.novo, { novo: true });
        estados.set(id, { leadId: id, ...r.novo });
        resumo.entraram += 1;
      } else if (r?.base) {
        await db.gravarRegua(tenantId, id, { base: r.base });
        estados.set(id, { ...estados.get(id), base: r.base });
      }
    }
  }

  // 2. O passo de cada lead, só dentro da janela dos Ajustes.
  if (!naJanela(ajustes, agora)) { await marcarRodada(); return resumo; }
  const { dia: hoje } = agoraEmBrasilia(agora);
  const ontem = somarDias(hoje, -1);
  const correndo = [...estados.values()].filter((e) => e.status === 'ativa');
  const faltaLer = correndo.map((e) => e.leadId).filter((id) => !leads.has(id));
  for (const l of faltaLer.length ? await db.leadsPorIds(tenantId, faltaLer) : []) leads.set(l.id, l);
  const idsDasLinhas = correndo.flatMap((e) => [`zap-${e.leadId}-${hoje}-equipe`, `zap-${e.leadId}-${ontem}-equipe`]);
  const linhasDaEquipe = agrupar(idsDasLinhas.length ? await db.linhasPorIds(tenantId, idsDasLinhas) : []);
  const academia = tenant?.displayName || tenantId;
  let config = null;
  let catalogo = null;
  const novos = [];

  for (const e of correndo) {
    if (Date.now() > ate) break;
    const lead = leads.get(e.leadId) || null;
    const regua = reguas.get(e.reguaId) || null;
    const p = passoDaRegua({ estado: e, regua, lead, agora, saidas, ajustes, linhasDaEquipe: linhasDaEquipe.get(e.leadId) || [] });
    const patch = { ...p.patch };
    const marcar = { ...p.marcar };
    if (p.etapa) {
      config ??= normalizarConfig(await db.configReguas(tenantId));
      catalogo ??= await db.catalogoDasReguas(tenantId, agora);
      const valores = valoresDoLead({ lead, config, modalidades: catalogo.modalidades, aula: catalogo.aula, academia, agora });
      const { texto, faltam } = textoDaEtapa(p.etapa, valores);
      const item = {
        id: idDaFila(chaveDaFila(e, lead.id, p.etapa.id), 'zap'),
        automacaoId: `regua:${regua.id}`, automacaoNome: nomeNaFila(regua), gatilho: 'regua', tipo: 'relacionamento',
        canal: 'zap', leadId: lead.id, nome: String(lead.name || '').slice(0, 120), viaResponsavel: false, dia: hoje,
        assunto: null,
        ...(faltam.length
          ? { status: 'pulada', motivo: 'sem_dado', detalhe: faltam.join(', '), texto: null }
          : { status: 'agendada', motivo: null, detalhe: null, texto }),
      };
      marcar[p.etapa.id] = faltam.length ? 'sem_dado' : 'enviada';
      if (!faltam.length) patch.ultimaMsgDia = hoje;
      if (await db.criarItem(tenantId, item) && item.status === 'agendada') novos.push(item);
      if (terminouCom(e, regua, marcar)) Object.assign(patch, { status: 'terminou', motivo: null });
    }
    if (Object.keys(marcar).length) patch.feitas = marcar;
    if (Object.keys(patch).length) await db.gravarRegua(tenantId, e.leadId, patch);
    if (patch.status === 'parou') resumo.pararam += 1;
  }

  // 3. Para o Stronizap: as de agora e as de hoje que ficaram (Stronizap fora).
  const ja = new Set(novos.map((x) => x.id));
  const ficaram = (await db.filaPorStatus(tenantId, 'agendada')).filter((x) => x.gatilho === 'regua' && x.dia === hoje && !ja.has(x.id));
  const semLead = ficaram.map((x) => x.leadId).filter((id) => !leads.has(id));
  for (const l of semLead.length ? await db.leadsPorIds(tenantId, semLead) : []) leads.set(l.id, l);
  const itens = [...novos, ...ficaram];
  if (itens.length) await mandar(db, { tenantId, itens, leads, agora, fim: fimDaJanela(ajustes, hoje) });
  resumo.mandadas = itens.length;
  await marcarRodada();
  return resumo;
}
