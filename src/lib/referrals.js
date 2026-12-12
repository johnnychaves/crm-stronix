// Regras puras do sistema de INDICAÇÕES (referral): o funil de sistema, sua
// etapa de entrada, o plano idempotente da migração one-shot e o resumo da aba
// Indicações da ficha. Sem React e sem Firestore — o COMO gravar fica em
// referralsWrites.js (padrão contracts.js / contractsWrites.js).

import { isClientLead } from './leads.js';
import { isImportedContract } from './contracts.js';
import { normalize } from './globalSearch.js';
import { getSafeDateOrNull } from './dates.js';
import { enderecoDaAcademia } from './tenantSlug.js';

// Discriminador do funil de sistema. NUNCA casar por nome: o usuário pode ter
// um funil "Indicações" próprio — os dois convivem e só este flag diferencia.
export const REFERRAL_FUNNEL_KIND = 'referral';
export const REFERRAL_FUNNEL_NAME = 'Indicações';
// Nome da etapa 1 (fixa) do funil. Vira o lead.status dos indicados recém-
// criados — contrato semântico, como 'Negociação'.
export const REFERRAL_ENTRY_NAME = 'Aguardando ação';

// Origem gravada no lead indicado. O setup do funil cria uma origem com esse
// nome quando nenhuma do catálogo casa com /indica/.
export const REFERRAL_SOURCE_NAME = 'Indicação';

// A origem do catálogo que liga o modo indicação no cadastro (Novo lead): a de
// nome "Indicação" (sem acento nem caixa), se existir, ou a primeira que casa
// com /indica/, a mesma regra do setup do funil acima. Só uma: uma origem como
// "Indicação de empresa", ao lado dela, é uma origem comum.
export const referralSourceOf = (sources) => {
  const names = (sources || []).map((s) => s?.name).filter(Boolean);
  const key = (n) => normalize(n).trim();
  return names.find((n) => key(n) === key(REFERRAL_SOURCE_NAME))
    || names.find((n) => key(n).includes('indica'))
    || null;
};

export const isReferralFunnel = (f) => f?.systemKind === REFERRAL_FUNNEL_KIND;

// createdAt em ms aceitando Timestamp ({toMillis}/{seconds}), Date ou número.
// Sem createdAt → Infinity: perde o desempate para quem tem data real.
const createdAtMs = (f) => {
  const v = f?.createdAt;
  if (!v) return Infinity;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  return Infinity;
};

// Resolve O funil de indicações. Duplicata (corrida da migração em duas abas
// de admin) resolve determinístico: vence o createdAt mais antigo.
export const getReferralFunnel = (funnels) => {
  const refs = (funnels || []).filter(isReferralFunnel);
  if (refs.length === 0) return null;
  return refs.reduce((best, f) => (createdAtMs(f) < createdAtMs(best) ? f : best));
};

const sameStageName = (name, target) => normalize(name).trim() === normalize(target).trim();

// Etapa de entrada do funil, com self-heal caso a flag/etapa se perca por fora
// (console): isEntry → isSystem com o nome padrão → menor order.
export const getReferralEntryStage = (statuses, funnelId) => {
  if (!funnelId) return null;
  const inFunnel = (statuses || []).filter((s) => s.funnelId === funnelId);
  return (
    inFunnel.find((s) => s.isEntry) ||
    inFunnel.find((s) => s.isSystem && sameStageName(s.name, REFERRAL_ENTRY_NAME)) ||
    [...inFunnel].sort((a, b) => (a.order || 0) - (b.order || 0))[0] ||
    null
  );
};

// Reordena mantendo qualquer etapa de entrada no topo. Fecha o furo do reorder
// da FunnelsSection: soltar outra etapa na posição 0 empurrava a etapa de
// sistema para order 1 mesmo com o drag dela desabilitado.
export const pinEntryFirst = (stages) => {
  const list = Array.isArray(stages) ? stages : [];
  return [...list.filter((s) => s?.isEntry), ...list.filter((s) => !s?.isEntry)];
};

// Plano IDEMPOTENTE da migração one-shot (App.jsx): o que falta criar neste
// tenant. Puro e testável — o effect só executa as ops.
// - createFunnel: doc do funil (sem createdAt — o executor carimba serverTimestamp)
// - createStages: etapas faltantes; sem funnelId quando o funil ainda vai
//   nascer (o executor injeta o id devolvido pelo addDoc do funil)
// - createSource: origem 'Indicação' quando nenhuma do catálogo casa /indica/
export const planReferralSetupOps = ({ funnels, statuses, sources } = {}) => {
  const existing = getReferralFunnel(funnels);
  const createFunnel = existing
    ? null
    : {
        name: REFERRAL_FUNNEL_NAME,
        systemKind: REFERRAL_FUNNEL_KIND,
        // NUNCA default: o fallback legado de isItemInFunnel despejaria os
        // leads sem funnelId dentro do funil de indicações.
        isDefault: false,
        order: (funnels || []).length
      };

  const stagesInFunnel = existing
    ? (statuses || []).filter((s) => s.funnelId === existing.id)
    : [];
  const hasEntry = stagesInFunnel.some(
    (s) => s.isEntry || (s.isSystem && sameStageName(s.name, REFERRAL_ENTRY_NAME))
  );
  const hasNegociacao = stagesInFunnel.some((s) => sameStageName(s.name, 'Negociação'));

  const createStages = [];
  if (!existing) {
    createStages.push(
      { name: REFERRAL_ENTRY_NAME, color: 'teal', order: 0, isSystem: true, isEntry: true },
      { name: 'Negociação', color: 'purple', order: 1, isSystem: true }
    );
  } else {
    if (!hasEntry) {
      createStages.push({
        name: REFERRAL_ENTRY_NAME, color: 'teal', order: 0,
        funnelId: existing.id, isSystem: true, isEntry: true
      });
    }
    if (!hasNegociacao) {
      createStages.push({
        name: 'Negociação', color: 'purple',
        order: stagesInFunnel.length + (hasEntry ? 0 : 1),
        funnelId: existing.id, isSystem: true
      });
    }
  }

  const hasIndicaSource = (sources || []).some((s) => normalize(s?.name).includes('indica'));
  const createSource = hasIndicaSource ? null : { name: 'Indicação' };

  return { createFunnel, createStages, createSource };
};

// Resumo da aba Indicações. Precedência espelha deriveLeadBucket: convertido
// que depois virou Perda continua contando como aluno.
// "Virou aluno" para a aba Indicações. Cliente cujo único contrato veio de
// planilha com valor 0 é freepass importado (a importação promove o lead a
// cliente), não matrícula: segue como indicado em andamento. Importado com
// valor real, e qualquer venda feita no sistema, continuam sendo aluno.
export const isReferralStudent = (lead) => {
  if (!isClientLead(lead)) return false;
  const freepass = isImportedContract(lead) && lead?.currentContractValue === 0;
  return !freepass;
};

export const summarizeReferrals = (leads) => {
  const list = Array.isArray(leads) ? leads : [];
  let alunos = 0;
  let perdidos = 0;
  list.forEach((l) => {
    if (isReferralStudent(l)) alunos += 1;
    else if (l?.status === 'Perda') perdidos += 1;
  });
  return { total: list.length, alunos, andamento: list.length - alunos - perdidos, perdidos };
};

const referredAtMs = (l) => {
  const d = getSafeDateOrNull(l?.referredAt) || getSafeDateOrNull(l?.createdAt);
  return d ? d.getTime() : 0;
};

// Lista da aba: vínculo mais recente primeiro (createdAt cobre o cadastro
// normal, referredAt cobre o vínculo retroativo feito depois).
export const sortReferrals = (leads) =>
  [...(leads || [])].sort((a, b) => referredAtMs(b) - referredAtMs(a));

// Indicações antigas SEM dono: entraram com origem "Indicação" antes da
// feature existir, então não têm indicador. Alimenta a ferramenta de
// Configurações que pergunta quem indicou cada uma.
// - casa qualquer grafia da origem ('Indicacao', 'Indicação de aluno'…)
// - vale para todos os estados (ativo, cliente e perda)
// - `referrerUnknown` é o "já checamos, ninguém sabe" — sai da fila sem inventar
//   vínculo (sem ele a lista nunca esvaziaria)
// `referralFunnelId` amplia a fila: quem está DENTRO do funil de Indicações
// sem vínculo também precisa de dono, mesmo que a origem diga outra coisa
// (é o caso dos leads trazidos de um funil de indicações antigo, feito à mão).
export const pendingReferralOwners = (leads, referralFunnelId = null) =>
  (leads || [])
    .filter((l) => {
      if (l?.referredById || l?.referrerUnknown) return false;
      const pelaOrigem = normalize(l?.source).includes('indica');
      const peloFunil = Boolean(referralFunnelId) && l?.funnelId === referralFunnelId;
      return pelaOrigem || peloFunil;
    })
    .sort((a, b) => (getSafeDateOrNull(b?.createdAt)?.getTime() || 0) - (getSafeDateOrNull(a?.createdAt)?.getTime() || 0));

// Plano para trazer um funil INTEIRO para o de Indicações do sistema. Nasceu
// da migração real: quem já tinha um funil de indicações feito à mão precisa
// juntar os dois sem saber quem indicou quem.
//
// Regras do mapeamento de etapa:
// - 'Venda' e 'Perda' são colunas de TODO funil (sentinelas), então ficam;
// - etapa com nome equivalente no destino é preservada (Negociação → Negociação);
// - o resto cai na etapa de entrada, que é onde uma indicação começa;
// - destino sem etapa de entrada não inventa status: mantém o que o lead tinha.
//
// Devolve só o plano. Quem grava é o caller — assim isto cabe em teste.
export const planReferralFunnelMerge = ({ leads, statuses, fromFunnelId, referralFunnelId } = {}) => {
  const vazio = { moves: [], total: 0, semDono: 0 };
  if (!fromFunnelId || !referralFunnelId || fromFunnelId === referralFunnelId) return vazio;

  const destino = (statuses || []).filter((s) => s.funnelId === referralFunnelId);
  const entrada = getReferralEntryStage(statuses, referralFunnelId);
  const porNome = new Map(destino.map((s) => [normalize(s.name).trim(), s.name]));

  const alvo = (status) => {
    const atual = String(status || '');
    if (atual === 'Venda' || atual === 'Perda') return atual;
    const equivalente = porNome.get(normalize(atual).trim());
    if (equivalente) return equivalente;
    return entrada?.name || atual;
  };

  const doFunil = (leads || []).filter((l) => l?.funnelId === fromFunnelId);
  return {
    moves: doFunil.map((l) => ({ id: l.id, funnelId: referralFunnelId, status: alvo(l.status) })),
    total: doFunil.length,
    semDono: doFunil.filter((l) => !l?.referredById && !l?.referrerUnknown).length
  };
};

// Textos dos eventos de timeline (type 'referral') — fonte única para
// referralsWrites, contracts e testes.
export const referralIndicadoText = (referrerName) => `🤝 Indicado por ${referrerName}`;
export const referralIndicouText = (leadName) => `🤝 Indicou ${leadName}`;
export const referralConvertedText = (leadName) => `🎉 ${leadName} que você indicou fechou matrícula`;

// --- Fase 2: link compartilhável -------------------------------------------

// URL pública da página de indicação de um cliente. O slug do tenant É o appId
// (id do doc em /tenants) e o ref é o id do doc do cliente. O segmento /i/ é
// reservado no roteamento do App (1 letra nunca colide com slug real, 3+).
export const buildReferralShareLink = (origin, slug, leadId) =>
  `${String(origin || '').replace(/\/+$/, '')}/i/${enderecoDaAcademia(slug)}?ref=${encodeURIComponent(String(leadId || ''))}`;

// Mensagem pronta pro consultor mandar o link PRO PRÓPRIO CLIENTE repassar.
export const buildReferralWhatsAppText = ({ firstName, link }) =>
  `Oi${firstName ? ` ${firstName}` : ''}! Esse é o seu link de indicação 🤝\n` +
  `Manda pros amigos que querem treinar: quando alguém se cadastrar por ele, a indicação entra no seu nome.\n${link}`;

// Cadastro rápido de indicação pela ficha do cliente (botão Indicações e aba
// Indicações). Monta o formulário no formato do Novo lead, para o
// buildNewLeadDoc gravar igual aos outros cadastros: funil Indicações, etapa
// de entrada e origem Indicação. Dor e modalidade são opcionais.
export const quickReferralForm = ({ name = '', whatsapp = '', dor = '', modalidade = '' } = {}, { funnelId = null, entryStageName = '' } = {}) => ({
  name: String(name || '').trim(),
  whatsapp: whatsapp || '',
  source: REFERRAL_SOURCE_NAME,
  funnelId,
  status: entryStageName || '',
  dor: dor || '',
  modalidade: modalidade || '',
});

// O que falta para gravar: 'name' (menos de 2 letras, a regra do Novo lead) ou
// 'whatsapp' (menos de 10 dígitos). null quando dá para gravar.
export const quickReferralIssue = ({ name = '', whatsapp = '' } = {}) => {
  if (String(name || '').trim().length < 2) return 'name';
  if (String(whatsapp || '').replace(/\D/g, '').length < 10) return 'whatsapp';
  return null;
};
