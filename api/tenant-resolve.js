import { adminDb, admin } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { checkRateLimit, clientIp } from './_rateLimit.js';
import { withSentry } from './_sentry.js';
import { TENANT_SLUG_READ_RE, isReservedTenantSlug, idDaAcademia } from '../src/lib/tenantSlug.js';
import {
  onlyDigits,
  buildLeadSearchFields,
  pickReferralFunnel,
  pickDefaultFunnel,
  pickEntryStage,
  referralIndicadoText,
  referralIndicouText,
  referralLinkAttemptText,
  referralLinkGenericText
} from './_referral.js';
import { isPasswordResetAction, handlePasswordReset, rateKeyIp, isJsonBody } from './_passwordResetRoute.js';
import { isNpsAction, handleNps } from './_npsPublico.js';
import { isComprovanteAction, handleComprovante } from './_comprovantePublico.js';
import { isAssinaturaAction, handleAssinaturaPublica } from './_assinaturaPublica.js';
import { isCartaoAction, handleCartaoPublico } from './_payRecorrencia.js';
import { isMensagensSairAction, handleMensagensSair } from './_mensagensSair.js';
import { zapMatchKey } from './_zapPhone.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { produtoDe } from '../src/lib/produto.js';
import { normalizeAccent } from '../src/lib/accentColor.js';
import { signReferralPass, verifyReferralPass, PASS_TTL_SEC } from './_referralPass.js';
import { parseIdentifyInput, matchStudent, isEligibleStudent, cpfRateKey } from './_referralIdentify.js';

// Resolve PÚBLICO de organização por slug (?slug=ironfit).
// GET (intacto): usado pela tela de login (App.jsx) para mostrar a MARCA da
// academia identificada pela URL. Retorna apenas dados públicos (nome e
// produto: Stronilead ou STRONIX Gestão).
//
// FASE 2 das INDICAÇÕES (docs/indicacoes.md): este é o único endpoint 100%
// público do app e a Vercel está no limite de 12 funções, então a página
// /i/{slug} usa DUAS actions POST aqui:
//   { action:'referral-info',   slug, ref } → marca + 1º nome de quem indicou
//   { action:'referral-signup', slug, ref, name, whatsapp, cpf?, modalidade?,
//     website (honeypot) } → cria o lead indicado via Admin SDK: rate limit
//     por IP e por academia, dedupe SILENCIOSO em duas chaves (telefone/CPF —
//     resposta de sucesso igual pra não vazar quem é aluno), funil Indicações
//     → etapa de entrada, consultor herdado do CLIENTE dono do link.
//
// ESQUECI A SENHA (docs/superpowers/specs/2026-09-28-esqueci-a-senha-design.md):
// mais duas actions POST públicas, pelo mesmo motivo do limite de funções:
//   { action:'password-reset-request', email } → 200 antes do trabalho, com conta ou sem
//   { action:'password-reset-confirm', email, code, newPassword }
// Tudo mora em _passwordResetRoute.js e nos arquivos _passwordReset*.js.
//
// PESQUISA DE NPS DOS ALUNOS (perfil do professor, PR 5): nps-info, nps-check e
// nps-answer, para a página /avaliar/<academia>/<código>. Tudo em _npsPublico.js.
//
// CONTRATO PARA ASSINAR (modelos de contrato, etapa 2): assinatura-info,
// assinatura-abrir e assinatura-assinar, para a página /assinar/<academia>/<id>.
// Tudo em _assinaturaPublica.js.
// CARTÃO DO PLANO RECORRENTE (STRONIX Pay): cartao-info e cartao-comecar, para a
// página /cartao/<academia>/<id>. Tudo em _payRecorrencia.js.
// MENSAGENS AUTOMÁTICAS: mensagens-sair-info e mensagens-sair, para a página
// /sair/<academia>/<token> do e-mail de relacionamento. Tudo em _mensagensSair.js.
//
// COMPROVANTE DO RECEBIMENTO (Financeiro C, PR 2): comprovante-info, para a
// página /c/<academia>/<id>. Tudo em _comprovantePublico.js.

// Mesma regra de leitura do endereço do app (src/lib/tenantSlug.js).
const SLUG_RE = TENANT_SLUG_READ_RE;
const LEADS_PATH = 'stronix_leads';
const INTERACTIONS_PATH = 'stronix_interactions';
const FUNNELS_PATH = 'stronix_funnels';
const STATUSES_PATH = 'stronix_statuses';
const MODALITIES_PATH = 'stronix_modalities';

// Link universal de indicação (docs/superpowers/specs/2026-11-11-link-universal-
// de-indicacao-design.md).
const DAY_MS = 24 * 60 * 60 * 1000;
// Toda resposta do referral-identify que passa do limite do CPF demora no mínimo
// isto, para o tempo não dizer se o CPF existe. O 415, o 429, o 400 de formato, o
// erro de academia e o módulo desligado saem antes do piso, porque não dependem
// de o CPF existir. Mesmo raciocínio do piso da troca de senha
// (api/_passwordResetRoute.js). O log guarda quanto o trabalho levou: um valor
// perto do piso pede piso maior.
const IDENTIFY_MIN_MS = 1200;
const IDENTIFY_NOT_FOUND = Object.freeze({
  status: 404,
  body: {
    error: 'nao_encontrado',
    message: 'Não encontramos um cadastro de aluno ativo com esses dados. Confira o CPF e a data de nascimento ou fale com a recepção.'
  }
});
const TOO_MANY = { error: 'limite', message: 'Muitas tentativas. Espere alguns minutos e tente de novo.' };
const PASS_EXPIRED = { error: 'passe_expirado', message: 'Sua sessão acabou. Confirme seus dados de novo.' };
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const referralSecret = () => process.env.FIREBASE_ADMIN_PRIVATE_KEY;

export default withSentry(async function handler(req, res) {
  if (req.method === 'POST') {
    // "Esqueci a senha": as duas ações públicas moram aqui, e não numa função
    // nova (docs/superpowers/specs/2026-09-28-esqueci-a-senha-design.md).
    if (isPasswordResetAction(req.body?.action)) return handlePasswordReset(req, res);
    // A página pública da pesquisa de NPS (/avaliar), pelo mesmo motivo.
    if (isNpsAction(req.body?.action)) return handleNps(req, res);
    // A página pública do comprovante do recebimento (/c), pelo mesmo motivo.
    if (isComprovanteAction(req.body?.action)) return handleComprovante(req, res);
    // A página pública de assinatura do contrato (/assinar), pelo mesmo motivo.
    if (isAssinaturaAction(req.body?.action)) return handleAssinaturaPublica(req, res);
    // A página do cartão do plano recorrente (/cartao).
    if (isCartaoAction(req.body?.action)) return handleCartaoPublico(req, res);
    // O "Não quero mais receber" do e-mail das mensagens automáticas (/sair).
    if (isMensagensSairAction(req.body?.action)) return handleMensagensSair(req, res);
    return handleReferral(req, res);
  }
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  // O apelido do endereço (stronix-academia) vira o id da academia.
  const slug = idDaAcademia(String(req.query?.slug || '').trim().toLowerCase());

  // Palavra reservada (pipeline, api, console...) nunca é academia: é alguém
  // que abriu /pipeline sem o nome da academia. Responde na hora, sem gastar
  // o limitador por IP e sem ler o banco.
  if (isReservedTenantSlug(slug)) {
    return res.status(200).json({ found: false });
  }

  // Endpoint público — limita enumeração de slugs por IP (limite generoso, é
  // chamado a cada abertura da tela de login). Fail-open se a checagem falhar.
  const rl = await checkRateLimit(`tenant-resolve:${clientIp(req)}`, { limit: 60, windowMs: 5 * 60 * 1000 });
  if (!rl.ok) {
    return res.status(429).json({ error: 'Muitas requisições. Aguarde um momento.' });
  }

  if (!slug || !SLUG_RE.test(slug)) {
    return res.status(400).json({ error: 'Slug inválido.' });
  }

  try {
    const snap = await adminDb.collection('tenants').doc(slug).get();
    if (!snap.exists) {
      return res.status(200).json({ found: false });
    }
    const data = snap.data() || {};
    return res.status(200).json({
      found: true,
      tenantId: snap.id,
      displayName: data.displayName || snap.id,
      // Stronilead ou STRONIX Gestão (src/lib/produto.js). Público como o
      // nome: a tela de entrada vai usar para a marca e o endereço.
      produto: produtoDe(data)
    });
  } catch (err) {
    console.error('tenant-resolve:', err?.message || err);
    return res.status(500).json({ error: 'Erro ao resolver organização.' });
  }
});

// ---------------------------------------------------------------------------
// Fase 2 — actions públicas da página /i/{slug}
// ---------------------------------------------------------------------------

async function handleReferral(req, res) {
  const action = req.body?.action;
  if (action === 'referral-info') return referralInfo(req, res);
  if (action === 'referral-identify') return referralIdentify(req, res);
  if (action === 'referral-signup') return referralSignup(req, res);
  return res.status(405).json({ error: 'Método não permitido' });
}

const firstNameOf = (name) => String(name || '').trim().split(/\s+/)[0] || '';
const fmtCpf = (d) => `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;

// Tenant público: existe e não está suspenso/arquivado (mesmo par de checagens
// do invite-accept/impersonate).
async function loadPublicTenant(slugRaw) {
  const slug = idDaAcademia(String(slugRaw || '').trim().toLowerCase());
  if (!slug || !SLUG_RE.test(slug)) return { error: [400, 'Link inválido.'] };
  const snap = await adminDb.collection('tenants').doc(slug).get();
  if (!snap.exists) return { error: [404, 'Academia não encontrada — confira o link.'] };
  const tenant = snap.data() || {};
  if (tenant.archived === true || tenant.status === 'suspended') {
    return { error: [403, 'Esta academia está indisponível no momento.'] };
  }
  return { slug, tenant };
}

// Indicador válido = doc existe E é CLIENTE (lifecycleBucket denormalizado).
// Ref inválido não derruba a página: ela degrada pra versão sem personalização.
// Com `strict`, a falha de leitura sobe em vez de virar "sem indicador": o caminho
// do passe precisa dela para responder 500, e não "sua sessão acabou".
async function loadReferrer(slug, refId, { strict = false } = {}) {
  const id = String(refId || '').trim();
  if (!id || id.length > 64) return null;
  try {
    const snap = await dataCollection(slug, LEADS_PATH).doc(id).get();
    if (!snap.exists) return null;
    const d = snap.data() || {};
    if (d.lifecycleBucket !== 'cliente') return null;
    return { id: snap.id, ...d };
  } catch (err) {
    if (strict) throw err;
    return null;
  }
}

// Marca da academia + primeiro nome do indicador + modalidades pros chips.
// Só dados público-inofensivos: nunca o nome completo do cliente, nunca
// telefone/consultor.
async function referralInfo(req, res) {
  const rl = await checkRateLimit(`referral-info:${clientIp(req)}`, { limit: 60, windowMs: 5 * 60 * 1000 });
  if (!rl.ok) return res.status(429).json({ error: 'Muitas requisições. Aguarde um momento.' });

  try {
    const loaded = await loadPublicTenant(req.body?.slug);
    if (loaded.error) return res.status(loaded.error[0]).json({ error: loaded.error[1] });
    const { slug, tenant } = loaded;

    // refInvalido só quando a leitura disse que o indicador não existe mais ou não é
    // cliente. A falha de leitura não acusa o convite: a página abre sem o nome.
    let referrer = null;
    let refInvalido = false;
    try {
      referrer = await loadReferrer(slug, req.body?.ref, { strict: true });
      refInvalido = Boolean(req.body?.ref) && !referrer;
    } catch (err) {
      console.error('referral-info: indicador', err?.code || 'erro');
    }

    let modalities = [];
    try {
      const ms = await dataCollection(slug, MODALITIES_PATH).get();
      modalities = ms.docs
        .map((d) => ({ order: d.data()?.order || 0, name: d.data()?.name }))
        .filter((m) => m.name)
        .sort((a, b) => a.order - b.order)
        .map((m) => m.name)
        .slice(0, 12);
    } catch {
      modalities = [];
    }

    return res.status(200).json({
      found: true,
      displayName: tenant.displayName || slug,
      logoUrl: tenant.settings?.logoUrl || null,
      // O link universal é escuro: usa o logo de fundo escuro, como a pesquisa de NPS, e
      // o logo geral quando a academia não tem o escuro. A cor de destaque vem da academia.
      logoDarkUrl: tenant.settings?.logoFundoEscuroUrl || tenant.settings?.logoUrl || null,
      accentColor: normalizeAccent(tenant.settings?.accentColor),
      referrerFirstName: referrer ? firstNameOf(referrer.name) : null,
      refInvalido,
      // Ligado, a página sem ref abre o passo a passo do link universal.
      universal: hasModule(tenant, MODULES.INDICACAO_UNIVERSAL),
      modalities
    });
  } catch (err) {
    console.error('referral-info:', err?.message || err);
    return res.status(500).json({ error: 'Erro ao carregar a página. Tente de novo.' });
  }
}

// Identifica o aluno por CPF e nascimento e devolve o passe. Qualquer causa de
// "não achei" dá a mesma resposta, no mesmo tempo. O CPF e o nascimento nunca
// vão para o log, para uma chave de limite nem para a URL.
async function referralIdentify(req, res) {
  // O 415 sai antes de qualquer limite: um <form> de outro site chega sem
  // preflight, com o IP de quem abriu a página, e não pode gastar a cota dele.
  if (!isJsonBody(req)) return res.status(415).json({ error: 'formato', message: 'Pedido inválido.' });

  // Os limites de IP vêm primeiro e em sequência, e o do dia só é consultado se o
  // da janela passou: pedido barrado não gasta mais nada. São folgados de
  // propósito, porque o wifi da academia põe vários alunos atrás do mesmo IP.
  // Quem barra o chute de verdade é a chave do CPF.
  const ip = rateKeyIp(clientIp(req));
  const rlJanela = await checkRateLimit(`referral-identify:${ip}`, { limit: 30, windowMs: 15 * 60 * 1000 });
  if (!rlJanela.ok) return res.status(429).json(TOO_MANY);
  const rlDia = await checkRateLimit(`referral-identify-day:${ip}`, { limit: 200, windowMs: DAY_MS });
  if (!rlDia.ok) return res.status(429).json(TOO_MANY);

  try {
    const loaded = await loadPublicTenant(req.body?.slug);
    if (loaded.error) return res.status(loaded.error[0]).json({ error: 'indisponivel', message: loaded.error[1] });
    const { slug, tenant } = loaded;
    if (!hasModule(tenant, MODULES.INDICACAO_UNIVERSAL)) {
      return res.status(404).json({ error: 'indisponivel', message: 'Este link ainda não está ativo.' });
    }

    const input = parseIdentifyInput(req.body, Date.now());
    if (input.error) {
      return res.status(400).json({ error: 'dados_invalidos', field: input.error.field, message: input.error.message });
    }
    // O limite do CPF falha fechado: é a única defesa real contra o chute da data
    // de nascimento, então com o limitador fora do ar o pedido é recusado.
    const rlCpf = await checkRateLimit(cpfRateKey(referralSecret(), slug, input.cpfDigits), { limit: 8, windowMs: DAY_MS, failClosed: true });
    if (!rlCpf.ok) return res.status(429).json(TOO_MANY);
    // O da academia vem por último e com o endereço normalizado, para só o pedido
    // que vai ler o banco gastar a cota dela.
    const rlAcademia = await checkRateLimit(`referral-identify:slug:${slug}`, { limit: 400, windowMs: 60 * 60 * 1000 });
    if (!rlAcademia.ok) return res.status(429).json(TOO_MANY);

    const started = Date.now();
    const floor = sleep(IDENTIFY_MIN_MS);
    let out;
    try {
      if (String(req.body?.website || '').trim()) {
        console.info('referral-identify', { slug, motivo: 'honeypot' });
        out = IDENTIFY_NOT_FOUND;
      } else {
        // 25 e não 5: com mais cadastros do mesmo CPF do que o limite, a regra
        // "zero ou mais de um elegível = recusa" poderia errar.
        const snap = await dataCollection(slug, LEADS_PATH).where('cpfDigits', '==', input.cpfDigits).limit(25).get();
        const leads = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const found = matchStudent(leads, { birthIso: input.birthIso, now: new Date() });
        if (found.ok) {
          const token = signReferralPass(referralSecret(), { tenant: slug, leadId: found.lead.id });
          out = { status: 200, body: { ok: true, token, firstName: firstNameOf(found.lead.name), expiresInSec: PASS_TTL_SEC } };
        } else {
          console.info('referral-identify', { slug, motivo: found.reason });
          out = IDENTIFY_NOT_FOUND;
        }
      }
    } catch (err) {
      // Só o código: a mensagem do Firestore pode repetir o valor da consulta.
      console.error('referral-identify:', err?.code || 'erro');
      out = { status: 500, body: { error: 'erro', message: 'Não foi possível confirmar agora. Tente de novo.' } };
    }
    console.info('referral-identify: respondido', { slug, status: out.status, ms: Date.now() - started });
    await floor;
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('referral-identify:', err?.code || 'erro');
    return res.status(500).json({ error: 'erro', message: 'Não foi possível confirmar agora. Tente de novo.' });
  }
}

async function referralSignup(req, res) {
  // Duas chaves: por IP (spam de formulário) e por academia (flood distribuído).
  const slugKey = idDaAcademia(String(req.body?.slug || '').trim().toLowerCase()).slice(0, 64);
  const [rlIp, rlSlug] = await Promise.all([
    checkRateLimit(`referral-signup:${clientIp(req)}`, { limit: 8, windowMs: 10 * 60 * 1000 }),
    checkRateLimit(`referral-signup:slug:${slugKey}`, { limit: 120, windowMs: 60 * 60 * 1000 })
  ]);
  if (!rlIp.ok || !rlSlug.ok) {
    return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
  }

  try {
    const loaded = await loadPublicTenant(req.body?.slug);
    if (loaded.error) return res.status(loaded.error[0]).json({ error: loaded.error[1] });
    const { slug, tenant } = loaded;

    // Honeypot: bot preencheu o campo invisível → sucesso silencioso, zero writes.
    if (String(req.body?.website || '').trim()) {
      return res.status(200).json({ ok: true, firstName: firstNameOf(req.body?.name) });
    }

    const name = String(req.body?.name || '').trim().slice(0, 120);
    const whatsapp = String(req.body?.whatsapp || '').trim().slice(0, 30);
    const whatsappDigits = onlyDigits(whatsapp);
    const cpfDigits = onlyDigits(String(req.body?.cpf || '').slice(0, 20));
    const modalidade = String(req.body?.modalidade || '').trim().slice(0, 60) || null;

    if (name.length < 2) return res.status(400).json({ error: 'Informe seu nome.' });
    if (whatsappDigits.length < 10) return res.status(400).json({ error: 'Informe um WhatsApp válido, com DDD.' });
    if (cpfDigits && cpfDigits.length !== 11) {
      return res.status(400).json({ error: 'CPF incompleto — confira os 11 dígitos ou deixe em branco.' });
    }

    const leadsCol = dataCollection(slug, LEADS_PATH);
    const interactionsCol = dataCollection(slug, INTERACTIONS_PATH);
    const now = admin.firestore.FieldValue.serverTimestamp();
    // Link universal: quem se identificou manda o passe no lugar do ref. O aluno
    // é conferido de novo, porque o contrato pode ter acabado entre a
    // identificação e o envio. A cota diária da aluna conta toda tentativa que
    // passa da validação, a repetida inclusive.
    const hasToken = req.body?.token != null && req.body.token !== '';
    let referrer;
    if (hasToken) {
      const pass = hasModule(tenant, MODULES.INDICACAO_UNIVERSAL)
        ? verifyReferralPass(referralSecret(), req.body.token, slug)
        : null;
      if (!pass) return res.status(401).json(PASS_EXPIRED);
      const cap = await checkRateLimit(`referral-signup:ref:${pass.leadId}`, { limit: 10, windowMs: DAY_MS });
      if (!cap.ok) {
        return res.status(429).json({ error: 'limite_aluno', message: 'Você já indicou muitos amigos hoje. Fale com a recepção.' });
      }
      referrer = await loadReferrer(slug, pass.leadId, { strict: true });
      if (!referrer || !isEligibleStudent(referrer)) return res.status(401).json(PASS_EXPIRED);
    } else {
      referrer = await loadReferrer(slug, req.body?.ref);
    }

    // SEM INDICADOR VÁLIDO NÃO GRAVA NADA. Este endpoint é público: qualquer
    // pessoa na internet alcança ele com o slug da academia, que é descobrível.
    // Enquanto o cadastro sem `ref` era aceito, o lead caía no funil padrão —
    // o mesmo que o time trabalha todo dia — e o formulário virava um canal
    // aberto de injeção em qualquer academia. O link compartilhado sempre leva
    // o ref, então quem chega aqui sem ele editou a URL ou veio de um cliente
    // que foi apagado. A página segue abrindo sem personalização (referral-info
    // continua degradando); só o envio é que exige o indicador.
    if (!referrer) {
      return res.status(403).json({ error: 'Este link de indicação não é mais válido. Peça um novo a quem indicou você.' });
    }

    // Dedupe em DUAS chaves (telefone sempre; CPF quando veio). Cadastro já
    // existente → MESMA resposta de sucesso (não vazar quem é aluno) + evento
    // na timeline do existente pro time decidir — sem auto-vínculo nem mudança
    // de funil (decisões de 2026-08-07, docs/indicacoes.md). O telefone vai
    // pela chave do Stronizap (DDD mais os 8 últimos), como no Novo lead: o
    // mesmo celular sem o nono dígito ou com 55 na frente é a mesma pessoa.
    const [byPhone, byCpf] = await Promise.all([
      leadsCol.where('zapMatchKey', '==', zapMatchKey(whatsappDigits)).limit(1).get(),
      cpfDigits ? leadsCol.where('cpfDigits', '==', cpfDigits).limit(1).get() : Promise.resolve(null)
    ]);
    const dupDoc = (!byPhone.empty && byPhone.docs[0]) || (byCpf && !byCpf.empty && byCpf.docs[0]) || null;

    if (dupDoc) {
      const dup = dupDoc.data() || {};
      await interactionsCol.add({
        leadId: dupDoc.id,
        leadName: dup.name || null,
        consultantName: null,
        leadConsultantId: dup.consultantId ?? null,
        leadConsultantAuthUid: dup.consultantAuthUid ?? null,
        actorId: null,
        actorAuthUid: null,
        text: referralLinkAttemptText(referrer?.name),
        type: 'referral',
        createdAt: now
      });
      return res.status(200).json({ ok: true, firstName: firstNameOf(name) });
    }

    // Funil de destino: com indicador válido, o de Indicações (systemKind);
    // sem indicador (ref inválido/apagado) ou sem o funil de sistema, cai no
    // default — o coorte do funil de Indicações fica 100% vinculado.
    const funnelsSnap = await dataCollection(slug, FUNNELS_PATH).get();
    const funnels = funnelsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const withReferrer = Boolean(referrer);
    const referralFunnel = withReferrer ? pickReferralFunnel(funnels) : null;
    const targetFunnel = referralFunnel || pickDefaultFunnel(funnels);
    if (!targetFunnel) {
      return res.status(503).json({ error: 'A academia ainda está configurando o sistema. Tente de novo mais tarde.' });
    }
    const statusesSnap = await dataCollection(slug, STATUSES_PATH).where('funnelId', '==', targetFunnel.id).get();
    const entry = pickEntryStage(statusesSnap.docs.map((d) => ({ id: d.id, ...d.data() })), targetFunnel.id);
    const statusName = entry?.name || '';

    // Mesmo shape do AddLeadModal (dor fica null — o formulário público não
    // pergunta). Consultor HERDADO do cliente dono do link; sem indicador o
    // lead entra sem dono e o admin distribui.
    const batch = adminDb.batch();
    const leadRef = leadsCol.doc();
    batch.set(leadRef, {
      name,
      whatsapp,
      source: 'Indicação',
      funnelId: targetFunnel.id,
      status: statusName,
      tags: [],
      birthDate: null,
      cpf: cpfDigits ? fmtCpf(cpfDigits) : null,
      email: null,
      sexo: null,
      dor: null,
      modalidade,
      referredById: withReferrer ? referrer.id : null,
      referredByName: withReferrer ? (referrer.name || null) : null,
      referredAt: withReferrer ? now : null,
      // Marca de origem do cadastro. É o que o sino do header usa para avisar
      // "entrou uma indicação pelo link" sem confundir com o cadastro manual.
      referralVia: 'link',
      consultantId: withReferrer ? (referrer.consultantId ?? null) : null,
      consultantName: withReferrer ? (referrer.consultantName ?? null) : null,
      consultantAuthUid: withReferrer ? (referrer.consultantAuthUid ?? null) : null,
      ...buildLeadSearchFields({ name, whatsapp, cpf: cpfDigits }),
      lifecycleBucket: 'ativo',
      lastInteractionAt: now,
      interactionsCount: 1,
      createdAt: now,
      nextFollowUp: null,
      nextFollowUpType: null,
      appointmentType: null,
      appointmentScheduledFor: null
    });

    const secFields = {
      leadConsultantId: withReferrer ? (referrer.consultantId ?? null) : null,
      leadConsultantAuthUid: withReferrer ? (referrer.consultantAuthUid ?? null) : null
    };

    // Evento no INDICADO (conta no interactionsCount: 1 acima).
    batch.set(interactionsCol.doc(), {
      leadId: leadRef.id,
      leadName: name,
      consultantName: null,
      ...secFields,
      actorId: null,
      actorAuthUid: null,
      text: withReferrer ? referralIndicadoText(referrer.name || 'cliente') : referralLinkGenericText(),
      type: 'referral',
      createdAt: now
    });

    // Evento no INDICADOR — sem patch no doc dele (indicação não é contato
    // real; mesma decisão do fluxo manual).
    if (withReferrer) {
      batch.set(interactionsCol.doc(), {
        leadId: referrer.id,
        leadName: referrer.name || null,
        consultantName: null,
        ...secFields,
        actorId: null,
        actorAuthUid: null,
        text: referralIndicouText(name),
        type: 'referral',
        createdAt: now
      });
    }

    await batch.commit();
    return res.status(200).json({ ok: true, firstName: firstNameOf(name) });
  } catch (err) {
    console.error('referral-signup:', err?.message || err);
    return res.status(500).json({ error: 'Não foi possível concluir o cadastro. Tente de novo.' });
  }
}
