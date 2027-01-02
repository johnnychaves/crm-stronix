// O contrato para assinar, do lado do servidor (etapa 2 dos modelos de
// contrato; proposta aprovada pelo Johnny em 14/12/2026:
// https://claude.ai/artifact/F3AFBcmvunhJ7TeZPhGnHf). As ações vêm pelo POST
// do api/zap.js (sem função nova na Vercel), da equipe logada, pelo ID token:
// - assinatura-previa: o que a venda vai mandar (modelo, quem assina, os dados
//   que faltam e por onde dá para mandar), antes de lançar.
// - assinatura-enviar: congela o texto preenchido do contrato vendido num
//   documento de stronix_assinaturas, grava o resumo no contrato e manda o
//   link por e-mail (Resend) e pelo Stronizap. Serve também ao Reenviar da
//   ficha: o envio que esperava dá lugar ao novo; o já assinado continua
//   valendo até o aluno assinar o novo.
//
// Só a Gestão (módulo faltosos). Quem manda é quem vende (contrato.editar).
// O documento é gravado só aqui (o navegador só lê) e a página pública
// (api/_assinaturaPublica.js) só grava a assinatura.
import crypto from 'node:crypto';
import { admin, verifyRequest } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { lerAcademia } from './_coachDados.js';
import { readTenantPrivate } from './_tenantPrivate.js';
import { sendMail, mailStatus } from './_mail.js';
import { chamarStronizap } from './_loja.js';
import { captureError } from './_sentry.js';
import { ASSINATURAS, hashDoTexto } from './_assinaturaBase.js';
import { diaDeBrasilia, instanteDeBrasilia, isoDoDia } from './_horarioDeBrasilia.js';
import { ACTIONS, can } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { canalDosAjustes } from '../src/lib/mensagens/ajustes.js';
import { origemDosLinks } from '../src/lib/produto.js';
import { enderecoDaAcademia } from '../src/lib/tenantSlug.js';
import { contactOf, isMinorNow } from '../src/lib/guardian.js';
import { formatCPF } from '../src/lib/masks.js';
import { readTenantProfile } from '../src/lib/gymProfile.js';
import { academiaDoPerfil, contratoDeExemplo, valoresDosCampos } from '../src/lib/contratoModelos/campos.js';
import { normalizarBlocos } from '../src/lib/contratoModelos/documento.js';
import {
  CAMPOS_DO_CADASTRO, DIA_MS, LETRAS_DO_CODIGO, LINK_DIAS, STATUS, blocosCongelados, codigoDoDocumento, contratoParaOsCampos,
  lerDadosDaVenda, listaDeCampos, menorSemResponsavel, mensagemDoContrato, oQueFalta, quemAssina, regraDeAssinatura,
  termosDoContrato, textoDoMenorSemResponsavel,
} from '../src/lib/contratoModelos/assinatura.js';

export { ASSINATURAS, hashDoTexto };
const HORA = 60 * 60 * 1000;
export const ASSINATURA_LIMITE = Object.freeze({ limit: 300, windowMs: HORA });

export const ASSINATURA_MSG = Object.freeze({
  login: 'Entre de novo na Gestão.',
  foraDaEquipe: 'Só quem é da equipe da academia manda contrato.',
  semPermissao: 'O seu acesso não manda contrato para assinar.',
  soGestao: 'O contrato para assinar é da STRONIX Gestão.',
  limite: 'Muitos pedidos. Tente de novo daqui a pouco.',
  invalido: 'Pedido inválido.',
  semContrato: 'Não achamos esse contrato.',
  semModelo: 'Esse contrato de venda não tem modelo para assinar. Escolha um em Configurações, Contratos.',
  modeloFora: 'O modelo ligado a esse contrato foi arquivado ou ainda não foi publicado.',
  cancelado: 'Contrato cancelado não vai para assinar.',
  jaAssinado: 'O aluno já assinou essa mesma versão do contrato.',
  semCanal: 'Escolha por onde mandar: e-mail ou Stronizap.',
});

// --- Contas puras do servidor (testadas à parte) ----------------------------

// O dia de Brasília do instante, ao meio-dia UTC: o servidor roda em UTC e os
// campos leem o dia pelo relógio local (getDate). Sem data, null.
export function noDiaDeBrasilia(v) {
  const d = v && typeof v.toDate === 'function' ? v.toDate() : (v instanceof Date ? v : (v ? new Date(v) : null));
  if (!d || Number.isNaN(d.getTime())) return null;
  const [a, m, dia] = isoDoDia(diaDeBrasilia(d)).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, dia, 12));
}

// 24 letras e números sorteados: o id do documento e o segredo do link.
const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export function idSorteado(tamanho = 24, bytes = crypto.randomBytes) {
  const b = bytes(tamanho * 2);
  let s = '';
  for (let i = 0; i < b.length && s.length < tamanho; i += 1) {
    // 62 * 4 = 248: descarta 248..255 para não pender para as primeiras letras.
    if (b[i] < 248) s += ALFABETO[b[i] % 62];
  }
  return s.length === tamanho ? s : idSorteado(tamanho, bytes);
}

export function sorteioDoCodigo(bytes = crypto.randomBytes) {
  const b = bytes(4);
  return Array.from(b, (x) => LETRAS_DO_CODIGO[x % LETRAS_DO_CODIGO.length]).join('');
}

// O lead com as datas trocadas pelo dia de Brasília, para os campos.
const leadNoDia = (lead) => ({ ...lead, birthDate: noDiaDeBrasilia(lead.birthDate) });

// O nome da academia no remetente, sem o que quebraria o cabeçalho.
export const remetenteDa = (academia) => {
  const nome = String(academia || '').replace(/[^\p{L}\p{N} .&-]/gu, '').trim().slice(0, 60);
  return `${nome || 'Academia'} <nao-responda@stronilead.com.br>`;
};

// Os campos do documento a partir do que foi lido do banco.
export function montarValores({ lead, contrato, plano, modalidades, tenant, perfil, agora }) {
  const academia = academiaDoPerfil(readTenantProfile({ ...tenant, profile: perfil?.profile ?? tenant?.profile }), tenant?.displayName || '');
  const hoje = noDiaDeBrasilia(agora);
  const contratoCampos = contrato
    ? contratoParaOsCampos(contrato, plano, modalidades, noDiaDeBrasilia)
    : null;
  return valoresDosCampos({ lead: leadNoDia(lead), contrato: contratoCampos, academia, hoje });
}

// O envio trava a catraca só quando o plano pede e o aluno ainda não assinou
// nenhuma versão deste contrato. No reenvio para quem já assinou, a versão
// assinada vale até ele assinar a nova (decisão do Johnny, 14/12/2026), então
// ele não entra em Clientes bloqueados.
export const travaDoEnvio = (regra, resumo) => Boolean(regra?.bloquear) && !resumo?.assinadoId;

// O instante em que a trava começa. Reenviar o mesmo contrato não recomeça o
// prazo: vale o do envio que ainda esperava, senão cada reenvio adiaria o
// bloqueio e ninguém seria bloqueado (code review de 24/12/2026). O contrato
// corrigido (outros termos) é um texto novo, e o prazo é o dele.
export function prazoDaTravaEm(resumo, { regra, termos, agora }) {
  const novo = agora.getTime() + regra.prazoDias * DIA_MS;
  if (resumo?.ultimoStatus !== STATUS.ENVIADO || !resumo.bloquear || resumo.ultimosTermos !== termos) return novo;
  const antes = resumo.bloqueiaEm?.toMillis?.() ?? null;
  return antes == null ? novo : Math.min(antes, novo);
}

// Por onde dá para mandar: e-mail com o e-mail do aluno; Stronizap com o
// WhatsApp do contato (o responsável do menor) e a integração ligada.
export function canaisPossiveis(lead, tenant, agora = new Date()) {
  const email = typeof lead?.email === 'string' && /^\S+@\S+\.\S+$/.test(lead.email.trim()) ? lead.email.trim() : null;
  const contato = contactOf(lead, agora);
  const telefone = String(contato.phone || '').replace(/\D/g, '');
  const zapLigado = Boolean(tenant?.integrations?.zap?.keyHash) && !tenant?.integrations?.zap?.revokedAt;
  return {
    email: email ? { pode: true, para: email } : { pode: false, motivo: 'O cadastro não tem e-mail.' },
    zap: !zapLigado
      ? { pode: false, motivo: 'O Stronizap não está ligado.' }
      : (telefone.length >= 10 ? { pode: true, para: telefone } : { pode: false, motivo: 'O cadastro não tem WhatsApp.' }),
  };
}

// A origem do link mandado ao aluno. Em produção sai sempre do endereço do
// produto: o cabeçalho Origin vem de quem chama a api, e um Origin de outro
// site mandaria pelo e-mail e pelo WhatsApp da academia um link de fora pedindo
// CPF e nascimento (code review de 15/12/2026). No preview e no local segue a
// origem aberta, como os links que a pessoa copia na tela; o aviso que sai
// sozinho não tem origem, e no preview vale o endereço do próprio preview, senão
// o link do teste cai na produção, que ainda não tem a página (24/12/2026).
export function origemDoLink(tenant, origem, ambiente = process.env.VERCEL_ENV, doPreview = process.env.VERCEL_BRANCH_URL) {
  if (ambiente === 'production') return origemDosLinks(tenant, '');
  return origemDosLinks(tenant, origem || (doPreview ? `https://${doPreview}` : ''));
}

// --- Leitura -------------------------------------------------------------------

async function abrirPelaEquipe(req) {
  const auth = await verifyRequest(req);
  if (!auth?.tenantId) return { refusal: refusal(401, 'nao_autenticado', ASSINATURA_MSG.login) };
  const quem = await podeNoServidor(auth.tenantId, auth.uid, ACTIONS.CONTRATO_EDITAR);
  if (!quem.membro) return { refusal: refusal(403, 'fora_da_equipe', ASSINATURA_MSG.foraDaEquipe) };
  if (!can(quem.membro, ACTIONS.CONTRATO_EDITAR)) return { refusal: refusal(403, 'sem_permissao', ASSINATURA_MSG.semPermissao) };
  const tenant = await lerAcademia(auth.tenantId);
  if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) return { refusal: refusal(403, 'so_gestao', ASSINATURA_MSG.soGestao) };
  const limite = await checkRateLimit(`assinatura:${auth.tenantId}`, ASSINATURA_LIMITE);
  if (!limite.ok) return { refusal: refusal(429, 'limite', ASSINATURA_MSG.limite) };
  return { auth, tenantId: auth.tenantId, tenant, membro: quem.membro };
}

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

// O modelo e a versão publicada que o plano usa. Recusa sem modelo, arquivado
// ou nunca publicado.
async function lerModeloDoPlano(tenantId, plano) {
  const regra = regraDeAssinatura(plano);
  if (!regra.modeloId) return { recusa: refusal(409, 'sem_modelo', ASSINATURA_MSG.semModelo) };
  const mSnap = await dataCollection(tenantId, 'stronix_contrato_modelos').doc(regra.modeloId).get();
  const modelo = mSnap.exists ? mSnap.data() : null;
  if (!modelo || modelo.arquivado === true || !Number.isInteger(modelo.versao) || modelo.versao < 1) {
    return { recusa: refusal(409, 'modelo_fora', ASSINATURA_MSG.modeloFora) };
  }
  const vSnap = await dataCollection(tenantId, 'stronix_contrato_modelo_versoes').doc(`${regra.modeloId}_${modelo.versao}`).get();
  if (!vSnap.exists) return { recusa: refusal(409, 'modelo_fora', ASSINATURA_MSG.modeloFora) };
  const v = vSnap.data();
  return { regra, modelo: { id: regra.modeloId, nome: v.nome || modelo.nome || '', versao: modelo.versao, blocos: normalizarBlocos(v.blocos) } };
}

async function lerModalidades(tenantId) {
  const snap = await dataCollection(tenantId, 'stronix_modalities').get();
  return snap.docs.map((d) => ({ id: d.id, name: d.data()?.name || '' }));
}

// Os dados conferidos pelo lerDadosDaVenda, nos campos do lead, com os
// derivados que a busca e os avisos de aniversário leem.
export function patchDoCadastro(v = {}) {
  const patch = {};
  if (v['aluno.cpf']) { patch[CAMPOS_DO_CADASTRO['aluno.cpf']] = formatCPF(v['aluno.cpf']); patch.cpfDigits = v['aluno.cpf']; }
  if (v['responsavel.cpf']) patch[CAMPOS_DO_CADASTRO['responsavel.cpf']] = formatCPF(v['responsavel.cpf']);
  if (v['aluno.rg']) patch[CAMPOS_DO_CADASTRO['aluno.rg']] = v['aluno.rg'];
  if (v['aluno.email']) patch[CAMPOS_DO_CADASTRO['aluno.email']] = v['aluno.email'];
  if (v['aluno.nascimento']) {
    patch[CAMPOS_DO_CADASTRO['aluno.nascimento']] = instanteDeBrasilia(v['aluno.nascimento'], '00:00');
    patch.birthMonthDay = v['aluno.nascimento'].slice(5);
  }
  return patch;
}

const dadosDo = (snap) => (snap?.exists ? { id: snap.id, ...snap.data() } : null);

// --- Ações ---------------------------------------------------------------------

export async function handleAssinatura(req, res) {
  const acao = req.body?.action;
  try {
    if (acao === 'assinatura-previa') return await handlePrevia(req, res);
    if (acao === 'assinatura-enviar') return await handleEnviar(req, res);
  } catch (err) {
    const limpo = new Error(`${acao} falhou (${err?.code ?? 'sem código'})`);
    limpo.stack = `${limpo.message}\n${String(err?.stack || '').split('\n').slice(1).join('\n')}`;
    console.error(limpo.message);
    await captureError(limpo, req);
    return res.status(500).json({ error: 'erro', message: 'Não deu para mandar o contrato agora. Tente de novo pela ficha, em Contratos.' });
  }
  return res.status(400).json({ error: 'acao_invalida', message: ASSINATURA_MSG.invalido });
}

// { leadId, planoId } → o que a venda vai mandar. Sem modelo no plano,
// { modelo: null }. Os dados que faltam saem do cadastro de agora.
async function handlePrevia(req, res) {
  const aberto = await abrirPelaEquipe(req);
  if (aberto.refusal) return responder(res, aberto.refusal);
  const { tenantId, tenant } = aberto;
  const { leadId, planoId } = req.body || {};
  if (!ID_RE.test(String(leadId || '')) || !ID_RE.test(String(planoId || ''))) return responder(res, refusal(400, 'dados_invalidos', ASSINATURA_MSG.invalido));
  const [lSnap, pSnap, perfil, modalidades] = await Promise.all([
    dataCollection(tenantId, 'stronix_leads').doc(leadId).get(),
    dataCollection(tenantId, 'stronix_planos').doc(planoId).get(),
    readTenantPrivate(tenantId, tenant),
    lerModalidades(tenantId),
  ]);
  const lead = dadosDo(lSnap);
  const plano = dadosDo(pSnap);
  if (!lead || !plano) return responder(res, refusal(404, 'nao_achado', ASSINATURA_MSG.semContrato));
  if (!regraDeAssinatura(plano).modeloId) return res.status(200).json({ modelo: null });
  const lido = await lerModeloDoPlano(tenantId, plano);
  if (lido.recusa) return res.status(200).json({ modelo: null, problema: lido.recusa.body.message });
  const agora = new Date();
  // O menor sem o responsável na ficha não recebe contrato: a venda avisa e
  // segue sem mandar.
  if (menorSemResponsavel(lead, agora)) return res.status(200).json({ modelo: null, problema: textoDoMenorSemResponsavel(lead.name) });
  // O contrato ainda não existe: os campos dele saem do plano, começando hoje.
  // Eles nunca faltam; o que importa aqui é o cadastro e a academia.
  const valores = montarValores({ lead, contrato: null, plano, modalidades, tenant, perfil, agora });
  Object.assign(valores, Object.fromEntries(Object.entries(valoresDosCampos({ contrato: contratoDeExemplo(plano, modalidades, noDiaDeBrasilia(agora)) }))
    .filter(([k]) => k.startsWith('contrato.'))));
  const menor = isMinorNow(lead, agora);
  const falta = oQueFalta(lido.modelo.blocos, valores, { menor });
  const quem = quemAssina({ menor, nomeDoAluno: lead.name, cpfDoAluno: lead.cpf, nomeDoResponsavel: lead.guardian?.name, cpfDoResponsavel: lead.guardianCpf });
  return res.status(200).json({
    modelo: { id: lido.modelo.id, nome: lido.modelo.nome, versao: lido.modelo.versao },
    regra: { bloquear: lido.regra.bloquear, prazoDias: lido.regra.prazoDias },
    quem: { papel: quem.papel, nome: quem.nome },
    faltam: { cadastro: falta.cadastro, academia: falta.academia },
    canais: canaisPossiveis(lead, tenant, agora),
  });
}

// { contratoId, canais: { email, zap } } → { id, codigo, link, canais }.
async function handleEnviar(req, res) {
  const aberto = await abrirPelaEquipe(req);
  if (aberto.refusal) return responder(res, aberto.refusal);
  const { tenantId, tenant, membro } = aberto;
  const contratoId = String(req.body?.contratoId || '');
  const quer = { email: req.body?.canais?.email === true, zap: req.body?.canais?.zap === true };
  if (!ID_RE.test(contratoId)) return responder(res, refusal(400, 'dados_invalidos', ASSINATURA_MSG.invalido));
  if (!quer.email && !quer.zap) return responder(res, refusal(400, 'sem_canal', ASSINATURA_MSG.semCanal));

  const contratoRef = dataCollection(tenantId, 'stronix_contratos').doc(contratoId);
  const contrato = dadosDo(await contratoRef.get());
  if (!contrato || !contrato.leadId) return responder(res, refusal(404, 'nao_achado', ASSINATURA_MSG.semContrato));
  if (contrato.status === 'cancelado') return responder(res, refusal(409, 'cancelado', ASSINATURA_MSG.cancelado));
  const [lSnap, pSnap, perfil, modalidades] = await Promise.all([
    dataCollection(tenantId, 'stronix_leads').doc(contrato.leadId).get(),
    contrato.planId ? dataCollection(tenantId, 'stronix_planos').doc(contrato.planId).get() : null,
    readTenantPrivate(tenantId, tenant),
    lerModalidades(tenantId),
  ]);
  const lead = dadosDo(lSnap);
  const plano = dadosDo(pSnap);
  if (!lead) return responder(res, refusal(404, 'nao_achado', ASSINATURA_MSG.semContrato));
  const lido = await lerModeloDoPlano(tenantId, plano);
  if (lido.recusa) return responder(res, lido.recusa);

  const agora = new Date();
  if (menorSemResponsavel(lead, agora)) return responder(res, refusal(422, 'menor_sem_responsavel', textoDoMenorSemResponsavel(lead.name)));
  const menor = isMinorNow(lead, agora);
  // Os dados que a venda pediu no passo: gravados no cadastro antes de montar
  // o texto, só nos campos que faltavam (vazios, ou o CPF incompleto ou
  // errado, que conta como falta).
  if (req.body?.dados && typeof req.body.dados === 'object') {
    const antes = oQueFalta(lido.modelo.blocos, montarValores({ lead, contrato, plano, modalidades, tenant, perfil, agora }), { menor });
    const lidos = lerDadosDaVenda(req.body.dados, antes.cadastro, isoDoDia(diaDeBrasilia(agora)));
    if (lidos.problema) return responder(res, refusal(422, 'dados_invalidos', lidos.problema));
    const patch = patchDoCadastro(lidos.valores);
    if (Object.keys(patch).length) {
      await dataCollection(tenantId, 'stronix_leads').doc(lead.id).update({ ...patch, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
      Object.assign(lead, patch);
    }
  }
  const valores = montarValores({ lead, contrato, plano, modalidades, tenant, perfil, agora });
  const falta = oQueFalta(lido.modelo.blocos, valores, { menor });
  if (!falta.nenhum) {
    const faltam = [...falta.cadastro, ...falta.academia, ...falta.outros];
    return responder(res, refusal(422, 'faltam_dados', `Falta no cadastro: ${listaDeCampos(faltam)}.`, { faltam }));
  }
  const quem = quemAssina({ menor, nomeDoAluno: lead.name, cpfDoAluno: lead.cpf, nomeDoResponsavel: lead.guardian?.name, cpfDoResponsavel: lead.guardianCpf });
  const nascimento = lead.birthDate ? isoDoDia(diaDeBrasilia(noDiaDeBrasilia(lead.birthDate))) : null;
  const possiveis = canaisPossiveis(lead, tenant, agora);
  const canais = {
    email: quer.email && possiveis.email.pode,
    zap: quer.zap && possiveis.zap.pode,
  };
  if (!canais.email && !canais.zap) {
    return responder(res, refusal(409, 'sem_canal', (quer.email ? possiveis.email.motivo : possiveis.zap.motivo) || ASSINATURA_MSG.semCanal));
  }

  const blocos = blocosCongelados(lido.modelo.blocos, valores);
  const hash = hashDoTexto(blocos);
  const id = idSorteado();
  const codigo = codigoDoDocumento(isoDoDia(diaDeBrasilia(agora)), sorteioDoCodigo());
  const col = dataCollection(tenantId, ASSINATURAS);
  const ref = col.doc(id);
  const regra = lido.regra;
  const expira = admin.firestore.Timestamp.fromMillis(agora.getTime() + LINK_DIAS * DIA_MS);
  // Os termos do contrato que vão no texto: o Corrigir que mudar um deles
  // deixa este envio sem valer (api/_assinaturaPublica.js) e a ficha pede o
  // reenvio.
  const termos = termosDoContrato(contrato);

  await col.firestore.runTransaction(async (tx) => {
    const atual = dadosDo(await tx.get(contratoRef));
    // O texto saiu do contrato lido antes: corrigido no meio, não manda.
    if (!atual || atual.status === 'cancelado' || termosDoContrato(atual) !== termos) {
      throw Object.assign(new Error('contrato mudou'), { code: 'contrato-mudou' });
    }
    const resumo = atual.assinatura && typeof atual.assinatura === 'object' ? atual.assinatura : {};
    const trava = travaDoEnvio(regra, resumo);
    const bloqueia = trava ? admin.firestore.Timestamp.fromMillis(prazoDaTravaEm(resumo, { regra, termos, agora })) : null;
    // O envio que ainda esperava perde o link: vale só o mais novo.
    if (resumo.ultimoId && resumo.ultimoStatus === STATUS.ENVIADO) {
      const velho = await tx.get(col.doc(resumo.ultimoId));
      if (velho.exists && velho.data()?.status === STATUS.ENVIADO) {
        tx.update(velho.ref, { status: STATUS.SUBSTITUIDO, substituidoEm: admin.firestore.FieldValue.serverTimestamp(), substituidoPor: id });
      }
    }
    tx.create(ref, {
      tenantId,
      leadId: lead.id,
      contratoId,
      planoId: contrato.planId || null,
      modeloId: lido.modelo.id,
      modeloNome: lido.modelo.nome,
      versao: lido.modelo.versao,
      codigo,
      papel: quem.papel,
      nome: quem.nome,
      nomeDoAluno: lead.name || '',
      planoNome: contrato.planName || plano?.name || '',
      conferir: { cpf: quem.cpf, nascimento },
      blocos,
      hash,
      termos,
      status: STATUS.ENVIADO,
      bloquear: trava,
      prazoDias: trava ? regra.prazoDias : null,
      bloqueiaEm: bloqueia,
      expiraEm: expira,
      canais: {
        email: canais.email ? { para: possiveis.email.para, situacao: 'mandando' } : null,
        zap: canais.zap ? { para: possiveis.zap.para, situacao: 'mandando' } : null,
      },
      enviadoEm: admin.firestore.FieldValue.serverTimestamp(),
      enviadoPorId: membro.id,
      enviadoPorNome: membro.name || null,
      abertoEm: null,
      aberturas: 0,
      assinatura: null,
    });
    tx.update(contratoRef, {
      assinatura: {
        ultimoId: id,
        ultimoStatus: STATUS.ENVIADO,
        ultimaVersao: lido.modelo.versao,
        ultimosTermos: termos,
        enviadoEm: admin.firestore.FieldValue.serverTimestamp(),
        bloquear: trava,
        bloqueiaEm: bloqueia,
        assinadoId: resumo.assinadoId || null,
        assinadoEm: resumo.assinadoEm || null,
        assinadaVersao: resumo.assinadaVersao ?? null,
        assinadoTermos: resumo.assinadoTermos ?? null,
      },
    });
  });

  const academia = tenant.displayName || tenantId;
  const link = `${origemDoLink(tenant, req.headers?.origin)}/assinar/${enderecoDaAcademia(tenantId)}/${id}`;
  const texto = mensagemDoContrato({ academia, nome: quem.nome, link, papel: quem.papel, nomeDoAluno: lead.name });
  // O canal pedido que o cadastro não permite não some calado: a tela diz que
  // não foi por ele.
  const resultado = {};
  for (const k of ['email', 'zap']) {
    if (quer[k] && !canais[k]) resultado[k] = { situacao: 'falhou', motivo: possiveis[k].motivo };
  }
  if (canais.email) resultado.email = await mandarEmail({ para: possiveis.email.para, academia, texto, link, codigo, req });
  if (canais.zap) resultado.zap = await mandarZap({ tenantId, telefone: possiveis.zap.para, texto, canalId: await canalDosAlunos(tenantId) });
  await ref.update({
    // A mensagem fica para a janela da ficha oferecer de novo (o link já está no documento).
    mensagem: texto,
    ...(canais.email ? { 'canais.email.situacao': resultado.email.situacao, 'canais.email.em': admin.firestore.FieldValue.serverTimestamp() } : {}),
    ...(canais.zap ? { 'canais.zap.situacao': resultado.zap.situacao, 'canais.zap.em': admin.firestore.FieldValue.serverTimestamp() } : {}),
  });
  return res.status(200).json({
    id,
    codigo,
    link,
    canais: resultado,
    // O Stronizap que não mandou sozinho: a tela oferece abrir a conversa com
    // o texto pronto.
    zapManual: canais.zap && resultado.zap.situacao !== 'mandado' ? { telefone: possiveis.zap.para, texto } : null,
  });
}

async function mandarEmail({ para, academia, texto, link, codigo, req }) {
  if (mailStatus() === 'off') return { situacao: 'falhou', motivo: 'O e-mail da academia ainda não está ligado.' };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;line-height:1.5;color:#0D1C1E;max-width:520px">`
    + texto.split('\n').map((l) => `<p>${esc(l).replace(esc(link), `<a href="${esc(link)}">${esc(link)}</a>`)}</p>`).join('')
    + `<p><a href="${esc(link)}" style="display:inline-block;background:#0B6F75;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Abrir o contrato</a></p>`
    + `<p style="color:#5b6b6d;font-size:12px">Documento ${esc(codigo)}. Se você não esperava este e-mail, ignore.</p></div>`;
  try {
    await sendMail({ to: para, subject: `Seu contrato da ${academia} para assinar`, text: texto, html }, { from: remetenteDa(academia) });
    return { situacao: 'mandado' };
  } catch (err) {
    console.error(`assinatura e-mail falhou (${err?.status ?? 'sem status'})`);
    await captureError(new Error(`assinatura e-mail falhou (${err?.status ?? 'sem status'})`), req);
    return { situacao: 'falhou', motivo: 'O e-mail não saiu.' };
  }
}

// O WhatsApp escolhido em Mensagens → Ajustes para falar com os alunos. A
// leitura que falha não segura o contrato: vai pelo número da conversa.
export async function canalDosAlunos(tenantId) {
  try {
    const snap = await dataCollection(tenantId, 'stronix_mensagens_config').doc('ajustes').get();
    return canalDosAjustes(dadosDo(snap)).zapCanalId;
  } catch {
    return null;
  }
}

// Pela ponte do Stronizap (ação enviar-texto, do lado de lá em
// backend/src/routes/stronilead-loja.routes.ts). Com o WhatsApp dos alunos
// escolhido, sai por ele; caído ou removido, o contrato vai pelo número da
// conversa, porque aqui importa mais chegar (diferente das automações, que
// esperam). Sem a ponte, ou sem resposta, fica para a equipe mandar pela
// conversa (zapManual).
export async function mandarZap({ tenantId, telefone, texto, canalId = null }, ponte = chamarStronizap) {
  let r = await ponte('enviar-texto', { tenantId, telefone, texto, ...(canalId ? { canalId } : {}) });
  if (!r.ok && canalId && ['sem_canal', 'canal_sumiu'].includes(r.dados?.code)) {
    r = await ponte('enviar-texto', { tenantId, telefone, texto });
  }
  if (r.ok) return { situacao: 'mandado' };
  return { situacao: 'manual', motivo: r.dados?.error || 'O Stronizap não mandou sozinho.' };
}
