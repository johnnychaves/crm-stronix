// A emissão das notas fiscais de serviço (etapa 2; spec
// docs/superpowers/specs/2026-12-16-nota-fiscal-design.md). Sem função nova na
// Vercel: o api/zap.js delega para cá.
//
// - GET acao=notas-hora: a tarefa agendada, de hora em hora das 6h às 21h de
//   Brasília, com Authorization: Bearer <CRON_SECRET>. Cria as notas dos
//   recebimentos novos, desfaz as dos recebimentos desfeitos, solta as do
//   cartão cujo dia do repasse chegou, confere as que estão no emissor e manda
//   as que esperam.
// - POST nota-*: a equipe logada. nota-recebimento (logo depois do Receber ou
//   do Desfazer), nota-emitir, nota-email, nota-dispensar, nota-cancelar,
//   nota-parar-contrato (o contrato cancelado com o dinheiro do cartão
//   devolvido), nota-xmls (os XML do mês, para o ZIP do contador),
//   nota-situacao e nota-ligar.
// - POST acao=nota-aviso (na query): o aviso do emissor. Só diz que uma nota
//   mudou; o que vale é a consulta feita daqui.
//
// O que não pode acontecer: duas notas para o mesmo dinheiro. Três travas: o
// documento tem id fixo por recebimento e parte e nasce com create(); a nota
// passa a "processando" numa transação antes de sair o pedido; e a referência
// no emissor é a mesma em toda tentativa. Pedido sem resposta fica
// "processando" até a consulta dizer se o emissor recebeu.
//
// As contas são de src/lib/notaFiscal/; a rede, de api/_focusNfe.js.
import { timingSafeEqual } from 'node:crypto';
import { admin, adminDb, verifyRequest } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { responder } from './_catracaBase.js';
import { refusal, tenantBlocked } from './_zapLead.js';
import { captureError } from './_sentry.js';
import { diaDeBrasilia, isoDoDia, instanteDeBrasilia } from './_horarioDeBrasilia.js';
import {
  baixarXml, CABECALHO_DO_AVISO, cancelarNoEmissor, consultarCepNoEmissor, consultarCepNoViaCep, consultarNoEmissor, emitirNoEmissor, garantirAviso,
  ligacaoFocus, mandarPorEmail,
} from './_focusNfe.js';
import { ACTIONS, can, donoFiltro } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { enderecoDoProdutoDe } from '../src/lib/produto.js';
import { centavosTexto, dataTexto, montarRegistro } from '../src/lib/registro.js';
import { configNotaFiscal, faltaParaEmitir, listaTexto } from '../src/lib/notaFiscal/config.js';
import { aindaProcessando, codigoIbgeDe, erroDoEmissor, inscricaoPedida, justificativaDe, pedidoDaNota, refDaNota, REF_RE, situacaoNoEmissor } from '../src/lib/notaFiscal/emissor.js';
import {
  notasDoComprovante, notasFuturasDoContrato, notasQueChegaram, oQueFazerAoDesfazer, podeMudar, STATUS_NOTA as S, tomadorDaNota, tomadorParaGravar,
} from '../src/lib/notaFiscal/notas.js';

export const NOTA_PATHS = Object.freeze({
  NOTAS: 'stronix_notas',
  // Até onde a tarefa já leu (`estado`), o código do IBGE de cada CEP já
  // procurado (`ceps`) e se a inscrição municipal vai na nota, por ambiente
  // (`inscricao`). Só o servidor lê e grava (sem regra no
  // firestore.rules, o navegador é recusado).
  ESTADO: 'stronix_notas_estado',
  COMPROVANTES: 'stronix_comprovantes',
  LEADS: 'stronix_leads',
  CONTRATOS: 'stronix_contratos',
  TITULOS: 'stronix_titulos',
  CONFIG: 'stronix_config',
  REGISTRO: 'stronix_registro',
});

const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
// Depois disso não começa pedido novo, para caber nos 30 s da função.
const PRAZO_MS = 18 * 1000;
// A Focus aceita perto de 100 pedidos por minuto por token.
const PEDIDOS_POR_RODADA = 80;
const JUNTOS = 5;
const COMPROVANTES_POR_RODADA = 300;
const NOTAS_POR_LEITURA = 200;
// A folga da leitura por hora: recebimento gravado com o relógio um pouco atrás
// não escapa. Ler de novo não repete nota.
const FOLGA_MS = 5 * MINUTO;
// O pedido que acabou de sair ainda pode não aparecer na consulta.
const ESPERA_DA_CONSULTA_MS = 2 * MINUTO;
const TENTATIVAS_MAX = 5;
// Os XML de cada pedido do ZIP: a resposta da função tem limite de tamanho, e a
// tela pede o resto em seguida.
const XMLS_POR_PEDIDO = 40;

export const NOTA_MSG = Object.freeze({
  login: 'Entre de novo na Gestão.',
  semPermissao: 'O seu acesso não mexe nas notas fiscais.',
  soGestor: 'Só o gestor liga ou desliga a emissão de notas.',
  soGestao: 'A nota fiscal é da STRONIX Gestão.',
  bloqueada: 'A academia está com o acesso pausado.',
  limite: 'Muitos pedidos seguidos. Tente de novo daqui a pouco.',
  invalido: 'Pedido inválido.',
  naoAchada: 'Não achamos essa nota.',
  desligada: 'A emissão de nota fiscal está desligada.',
  semEmissor: 'O emissor das notas ainda não está conectado.',
  contratoValendo: 'O contrato não está cancelado.',
  mudou: 'Essa nota mudou enquanto você mexia. Veja como ela está agora.',
  semMotivo: 'Escreva o motivo.',
  semEmail: 'O cadastro não tem e-mail. Complete e tente de novo.',
  foraDoAr: 'O emissor não respondeu. Tente de novo daqui a pouco.',
  credencial: 'O emissor recusou a chave da academia. Confira a conta na Focus.',
});

const col = (tenantId, nome) => dataCollection(tenantId, nome);
const comId = (d) => (d.exists ? { id: d.id, ...d.data() } : null);
const lista = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const msDe = (v) => (v?.toMillis ? v.toMillis() : v instanceof Date ? v.getTime() : 0);
const carimbo = () => admin.firestore.FieldValue.serverTimestamp();

// Roda `fn` nos itens, poucos por vez, enquanto a rodada puder seguir.
async function emGrupos(itens, segue, fn) {
  let feitos = 0;
  for (let i = 0; i < itens.length && segue(); i += JUNTOS) {
    await Promise.all(itens.slice(i, i + JUNTOS).map(fn));
    feitos = Math.min(itens.length, i + JUNTOS);
  }
  return feitos;
}

// --- A rodada ----------------------------------------------------------------

// O que toda ação precisa saber: a academia, a configuração, a ligação com o
// emissor e o dia. `parou` guarda por que a rodada não faz mais pedidos.
async function abrirRodada(tenantId, focus, agora = new Date()) {
  const snap = await col(tenantId, NOTA_PATHS.CONFIG).doc('financeiro').get();
  const ctx = {
    tenantId,
    focus,
    ensaio: focus?.ambiente !== 'producao',
    config: configNotaFiscal(snap.exists ? snap.data() : null),
    agora,
    hoje: isoDoDia(diaDeBrasilia(agora)),
    fim: Date.now() + PRAZO_MS,
    pedidos: 0,
    parou: null,
  };
  ctx.podePedir = () => !ctx.parou && ctx.pedidos < PEDIDOS_POR_RODADA && Date.now() < ctx.fim;
  return ctx;
}

// Todo pedido ao emissor passa por aqui: conta, e para a rodada quando a chave
// não serve ou o emissor pede para esperar.
async function noEmissor(ctx, pedido) {
  ctx.pedidos += 1;
  const r = await pedido(ctx.focus);
  if (r.tipo === 'credencial' || r.tipo === 'espera') ctx.parou = r.tipo;
  return r;
}

const notaRef = (ctx, id) => col(ctx.tenantId, NOTA_PATHS.NOTAS).doc(id);

// Troca a situação de uma nota, relida na transação. `de` é a situação em que
// ela precisa estar; `patch` recebe a nota lida. Devolve a nota como ficou, ou
// null quando ela já não está em `de`.
function mudarNota(ctx, id, de, patch, linha = null) {
  return adminDb.runTransaction(async (tx) => {
    const nota = comId(await tx.get(notaRef(ctx, id)));
    if (!nota || nota.status !== de) return null;
    const p = patch(nota);
    if (!p) return null;
    if (p.status && p.status !== nota.status && !podeMudar(nota.status, p.status)) throw new Error(`nota: ${nota.status} não vai para ${p.status}`);
    tx.update(notaRef(ctx, id), { ...p, atualizadoEm: carimbo() });
    const registro = linha?.(nota);
    if (registro) tx.set(col(ctx.tenantId, NOTA_PATHS.REGISTRO).doc(), registro);
    return { ...nota, ...p };
  });
}

// --- Do recebimento às notas -------------------------------------------------

// As notas de um recebimento, todas juntas, uma vez só. O recebimento é relido
// na transação: desfeito no meio do caminho, não nasce nota.
function criarNotas(ctx, comprovanteId) {
  return adminDb.runTransaction(async (tx) => {
    const comprovante = comId(await tx.get(col(ctx.tenantId, NOTA_PATHS.COMPROVANTES).doc(comprovanteId)));
    if (!comprovante?.leadId) return { criadas: 0, motivo: 'cancelado' };
    // As partes nascem na mesma transação, então a primeira diz por todas.
    if ((await tx.get(notaRef(ctx, `${comprovanteId}_1`))).exists) return { criadas: 0 };
    const lead = comId(await tx.get(col(ctx.tenantId, NOTA_PATHS.LEADS).doc(comprovante.leadId)));
    const contrato = comprovante.contratoId
      ? comId(await tx.get(col(ctx.tenantId, NOTA_PATHS.CONTRATOS).doc(comprovante.contratoId))) : null;
    const titulos = (await Promise.all((comprovante.tituloIds || []).map((id) => tx.get(col(ctx.tenantId, NOTA_PATHS.TITULOS).doc(id))))).map(comId);
    const { notas, motivo } = notasDoComprovante({
      comprovanteId, comprovante, titulos, lead, contrato, config: ctx.config, hoje: ctx.hoje, ensaio: ctx.ensaio,
    });
    for (const n of notas) tx.create(notaRef(ctx, n.id), { ...n.doc, tenantId: ctx.tenantId, criadoEm: carimbo(), atualizadoEm: carimbo() });
    return { criadas: notas.length, ...(motivo ? { motivo } : {}) };
  });
}

const notasDe = async (ctx, comprovanteId) => lista(await col(ctx.tenantId, NOTA_PATHS.NOTAS).where('comprovanteId', '==', comprovanteId).get());

// O recebimento foi desfeito: dispensa o que não saiu e pede o cancelamento do
// que saiu. O que está no emissor espera a conferência (conferirNota relê o
// recebimento).
async function desfazerNotas(ctx, comprovante) {
  const motivo = `Recebimento desfeito${comprovante.cancelamento?.motivo ? `: ${comprovante.cancelamento.motivo}` : ''}`.slice(0, 200);
  const por = { porId: comprovante.cancelamento?.porId ?? null, porNome: comprovante.cancelamento?.porNome ?? null };
  for (const nota of await notasDe(ctx, comprovante.id)) {
    const fazer = oQueFazerAoDesfazer(nota);
    if (fazer === 'dispensar') await dispensarNota(ctx, nota, { motivo, ...por });
    // A que a prefeitura já se recusou a cancelar fica para uma pessoa resolver.
    if (fazer === 'cancelar' && !nota.cancelamento?.erro) await cancelarNota(ctx, nota.id, { motivo, ...por });
  }
}

const cancelamentoDe = (ctx, { motivo, porId = null, porNome = null }) => ({ motivo, porId, porNome, em: ctx.agora.toISOString(), erro: null });

const dispensarNota = (ctx, nota, quem, linha = null) => mudarNota(
  ctx, nota.id, nota.status, () => ({ status: S.DISPENSADA, cancelamento: cancelamentoDe(ctx, quem) }), linha,
);

// --- O emissor ---------------------------------------------------------------

const erroDaNota = (ctx, tipo, mensagem, codigo = null) => ({ tipo, codigo, mensagem, em: ctx.agora.toISOString() });

// O código do IBGE do município pelo CEP, que o endereço da nota pede. Cada CEP
// se procura uma vez só. Devolve { codigo }, { naoExiste } ou {} quando ninguém
// respondeu.
async function municipioDoCep(ctx, cep) {
  const doc = col(ctx.tenantId, NOTA_PATHS.ESTADO).doc('ceps');
  ctx.ceps ??= doc.get().then((s) => (s.exists ? s.data().ceps : null) || {});
  const guardado = (await ctx.ceps)[cep];
  if (guardado) return { codigo: guardado };
  // Fora do noEmissor: a recusa aqui não diz nada da chave de emitir, porque o
  // plano ou o ambiente de teste pode não ter a consulta de CEP.
  ctx.pedidos += 1;
  let codigo = codigoIbgeDe((await consultarCepNoEmissor(ctx.focus, cep)).corpo);
  if (!codigo) {
    const { corpo } = await consultarCepNoViaCep(cep);
    if (!corpo) return {};
    codigo = codigoIbgeDe(corpo);
    if (!codigo) return { naoExiste: true };
  }
  (await ctx.ceps)[cep] = codigo;
  await doc.set({ tenantId: ctx.tenantId, ceps: { [cep]: codigo } }, { merge: true });
  return { codigo };
}

const codigoDoCepErrado = (cep) => `cep-${cep}`;

// Se a inscrição municipal vai na nota: vai, até o emissor dizer que não.
const docDaInscricao = (ctx) => col(ctx.tenantId, NOTA_PATHS.ESTADO).doc('inscricao');
async function inscricaoVai(ctx) {
  const s = await docDaInscricao(ctx).get();
  return !(s.exists && s.data()[ctx.focus.ambiente] === false);
}

// A nota recusada vira erro. Menos quando a recusa é só da inscrição municipal:
// aí a escolha fica guardada para as próximas, e a nota sai de novo, do jeito
// que foi pedido.
async function notaRecusada(ctx, nota, tipo, erro) {
  const pedida = inscricaoPedida(erro);
  const mandou = nota.emissor?.comInscricao !== false;
  if (pedida !== null && pedida !== mandou && nota.tentativas < TENTATIVAS_MAX) {
    await docDaInscricao(ctx).set({ tenantId: ctx.tenantId, [ctx.focus.ambiente]: pedida }, { merge: true });
    const pendente = await mudarNota(ctx, nota.id, S.PROCESSANDO, () => ({ status: S.PENDENTE }));
    // Sem poder pedir agora, a próxima rodada manda.
    return (pendente && ctx.podePedir() && await enviarNota(ctx, nota.id)) || pendente;
  }
  return mudarNota(ctx, nota.id, S.PROCESSANDO, () => ({ status: S.ERRO, erro: erroDaNota(ctx, tipo, erro.mensagem, erro.codigo) }));
}

// Manda uma nota pendente. Devolve a nota como ficou, ou null quando não havia o
// que mandar.
async function enviarNota(ctx, id) {
  const { config } = ctx;
  if (!ctx.focus || !config.ligada || faltaParaEmitir(config).length) return null;
  const nota = comId(await notaRef(ctx, id).get());
  if (nota?.status !== S.PENDENTE) return null;
  const [cSnap, lSnap] = await Promise.all([
    col(ctx.tenantId, NOTA_PATHS.COMPROVANTES).doc(nota.comprovanteId).get(),
    col(ctx.tenantId, NOTA_PATHS.LEADS).doc(nota.leadId).get(),
  ]);
  const comprovante = comId(cSnap);
  const lead = comId(lSnap);
  if (comprovante?.status !== 'valido') return dispensarNota(ctx, nota, { motivo: 'Recebimento desfeito' });
  // A nota nascida no ensaio não sai de verdade, nem a de um aluno no ensaio.
  if (!ctx.ensaio && lead?.teste === true) return dispensarNota(ctx, nota, { motivo: 'Cliente de teste' });
  if (ctx.ensaio && lead?.teste !== true) return null;
  const tomador = lead ? tomadorDaNota(lead, ctx.agora) : { problema: 'O cadastro do aluno foi excluído.' };
  if (tomador.problema) {
    return mudarNota(ctx, id, S.PENDENTE, () => ({ status: S.ERRO, erro: erroDaNota(ctx, 'cadastro', tomador.problema) }));
  }
  const { cep } = tomador.endereco;
  const municipio = await municipioDoCep(ctx, cep);
  if (municipio.naoExiste) {
    const texto = `O CEP ${cep.slice(0, 5)}-${cep.slice(5)} do aluno não existe. Corrija no cadastro.`;
    return mudarNota(ctx, id, S.PENDENTE, () => ({ status: S.ERRO, erro: erroDaNota(ctx, 'cadastro', texto, codigoDoCepErrado(cep)) }));
  }
  // Ninguém respondeu o CEP: a nota continua na fila para a próxima rodada.
  if (!municipio.codigo) return null;
  tomador.codigoMunicipio = municipio.codigo;

  const ref = refDaNota(nota.comprovanteId, nota.parte);
  const comInscricao = await inscricaoVai(ctx);
  const presa = await mudarNota(ctx, id, S.PENDENTE, (n) => ({
    status: S.PROCESSANDO,
    tomador: tomadorParaGravar(tomador),
    emissor: { ref, ambiente: ctx.focus.ambiente, comInscricao, numero: null, codigoVerificacao: null, url: null, pdfUrl: null, xmlUrl: null, autorizadaEm: null },
    erro: null,
    tentativas: (Number(n.tentativas) || 0) + 1,
    donoAuthUid: comprovante.donoAuthUid ?? null,
  }));
  if (!presa) return null;

  const r = await noEmissor(ctx, (f) => emitirNoEmissor(f, ref, pedidoDaNota({ nota, tomador, config, hoje: ctx.hoje, agora: ctx.agora, comInscricao })));
  // O emissor não leu o pedido: volta para a fila, sem contar a tentativa.
  if (r.tipo === 'credencial' || r.tipo === 'espera') {
    return mudarNota(ctx, id, S.PROCESSANDO, (n) => ({ status: S.PENDENTE, tentativas: Math.max(0, n.tentativas - 1) }));
  }
  if (r.tipo === 'ok') return aplicarSituacao(ctx, presa, r.corpo);
  if (r.tipo === 'recusada' || r.tipo === 'nao_achada') {
    // A recusa pode ser "essa referência já existe", de um envio anterior que
    // ficou sem resposta. Só é erro se o emissor não tiver a nota.
    const c = await noEmissor(ctx, (f) => consultarNoEmissor(f, ref));
    const { situacao } = situacaoNoEmissor(c.corpo);
    if (c.tipo === 'ok' && situacao !== 'erro' && situacao !== 'desconhecida') return aplicarSituacao(ctx, presa, c.corpo);
    const erro = erroDoEmissor(r.corpo);
    // Volta para a fila e tenta na próxima rodada, até o limite de tentativas.
    if (aindaProcessando(erro) && presa.tentativas < TENTATIVAS_MAX) {
      return mudarNota(ctx, id, S.PROCESSANDO, () => ({ status: S.PENDENTE }));
    }
    if (c.tipo !== 'ok' && c.tipo !== 'nao_achada') return presa;
    return notaRecusada(ctx, presa, 'dados', erro);
  }
  // Sem resposta: o emissor pode ter recebido. A conferência descobre.
  return presa;
}

// Grava o que o emissor disse de uma nota que estava com ele.
async function aplicarSituacao(ctx, nota, corpo) {
  const lida = situacaoNoEmissor(corpo, ctx.focus.servidor);
  if (nota.status === S.PROCESSANDO && lida.situacao === 'autorizada') {
    const autorizada = await mudarNota(ctx, nota.id, S.PROCESSANDO, (n) => ({
      status: S.AUTORIZADA, erro: null, emissor: { ...n.emissor, ...lida.dados, autorizadaEm: ctx.agora.toISOString() },
    }));
    if (!autorizada) return null;
    // O recebimento foi desfeito enquanto a nota estava no emissor.
    const comprovante = comId(await col(ctx.tenantId, NOTA_PATHS.COMPROVANTES).doc(nota.comprovanteId).get());
    if (comprovante?.status !== 'valido') return cancelarNota(ctx, nota.id, { motivo: 'Recebimento desfeito' });
    return autorizada;
  }
  if (nota.status === S.PROCESSANDO && lida.situacao === 'erro') {
    return notaRecusada(ctx, nota, 'prefeitura', lida.erro);
  }
  if (nota.status === S.CANCELANDO && lida.situacao === 'cancelada') {
    return mudarNota(ctx, nota.id, S.CANCELANDO, () => ({ status: S.CANCELADA }));
  }
  return nota;
}

// Pergunta ao emissor por uma nota "processando" ou "cancelando".
async function conferirNota(ctx, nota) {
  const ref = nota.emissor?.ref;
  // A nota do ensaio não existe no emissor de verdade, e vice-versa.
  if (!ref || !ctx.focus || nota.emissor.ambiente !== ctx.focus.ambiente) return nota;
  const r = await noEmissor(ctx, (f) => consultarNoEmissor(f, ref));
  if (r.tipo === 'nao_achada' && nota.status === S.PROCESSANDO) {
    return mudarNota(ctx, nota.id, S.PROCESSANDO, (n) => (n.tentativas >= TENTATIVAS_MAX
      ? { status: S.ERRO, erro: erroDaNota(ctx, 'conexao', 'O emissor não recebeu a nota depois de várias tentativas.') }
      : { status: S.PENDENTE }));
  }
  if (r.tipo !== 'ok') return nota;
  // Ainda autorizada lá: o pedido de cancelamento não chegou. Pede de novo.
  if (nota.status === S.CANCELANDO && situacaoNoEmissor(r.corpo).situacao === 'autorizada') return pedirCancelamento(ctx, nota);
  return aplicarSituacao(ctx, nota, r.corpo);
}

async function cancelarNota(ctx, id, quem, linha = null) {
  const nota = await mudarNota(ctx, id, S.AUTORIZADA, () => ({ status: S.CANCELANDO, cancelamento: cancelamentoDe(ctx, quem) }), linha);
  if (!nota) return null;
  // Do outro ambiente, ou sem poder pedir agora: a próxima rodada pede.
  if (!ctx.focus || nota.emissor?.ambiente !== ctx.focus.ambiente || !ctx.podePedir()) return nota;
  return pedirCancelamento(ctx, nota);
}

async function pedirCancelamento(ctx, nota) {
  const r = await noEmissor(ctx, (f) => cancelarNoEmissor(f, nota.emissor.ref, justificativaDe(nota.cancelamento?.motivo)));
  if (r.tipo === 'ok' && r.corpo?.status === 'cancelado') return mudarNota(ctx, nota.id, S.CANCELANDO, () => ({ status: S.CANCELADA }));
  if ((r.tipo === 'ok' && r.corpo?.status === 'erro_cancelamento') || r.tipo === 'recusada' || r.tipo === 'nao_achada') {
    // A prefeitura não cancelou: a nota continua valendo, com o motivo dela.
    const e = erroDoEmissor(r.corpo, 'A prefeitura não aceitou o cancelamento.');
    return mudarNota(ctx, nota.id, S.CANCELANDO, (n) => ({ status: S.AUTORIZADA, cancelamento: { ...n.cancelamento, erro: e.mensagem } }));
  }
  return nota;
}

// --- A tarefa de hora em hora ------------------------------------------------

const porStatus = async (ctx, status) => lista(await col(ctx.tenantId, NOTA_PATHS.NOTAS).where('status', '==', status).limit(NOTAS_POR_LEITURA).get());

// Lê os comprovantes com `campo` a partir de onde a tarefa parou, roda `fn` em
// cada um e guarda até onde foi. Erro no meio não anda a marca: a próxima
// rodada lê de novo, e ler de novo não repete nota.
async function varrer(ctx, estado, campo, marca, fn) {
  const desde = msDe(estado?.[marca]) || instanteDeBrasilia(ctx.config.desde, '00:00').getTime();
  const achados = lista(await col(ctx.tenantId, NOTA_PATHS.COMPROVANTES)
    .where(campo, '>=', new Date(desde)).limit(COMPROVANTES_POR_RODADA).get());
  const feitos = await emGrupos(achados, () => Date.now() < ctx.fim, fn);
  const hora = (c) => msDe(campo.split('.').reduce((v, k) => v?.[k], c));
  const tudo = feitos === achados.length && achados.length < COMPROVANTES_POR_RODADA;
  const ate = tudo ? ctx.agora.getTime() - FOLGA_MS : hora(achados[feitos - 1]);
  if (ate > desde) {
    await col(ctx.tenantId, NOTA_PATHS.ESTADO).doc('estado').set({ tenantId: ctx.tenantId, [marca]: new Date(ate) }, { merge: true });
  }
  return feitos;
}

// Uma rodada inteira. Cada passo falha sozinho: o erro de um não segura os
// outros. Desligada, a academia não cria nem manda nota, mas o que já está no
// emissor continua sendo conferido e cancelado.
export async function rodarNotas(tenantId, focus, { agora = new Date(), req = null } = {}) {
  const ctx = await abrirRodada(tenantId, focus, agora);
  const { config } = ctx;
  const falhas = [];
  const passo = async (nome, fn) => {
    try {
      await fn();
    } catch (err) {
      falhas.push(nome);
      const limpo = new Error(`nota ${nome} falhou (${err?.code || err?.name || 'erro'})`);
      console.error(limpo.message);
      await captureError(limpo, req);
    }
  };
  const estado = comId(await col(tenantId, NOTA_PATHS.ESTADO).doc('estado').get());
  if (config.ligada && config.desde) await passo('criar', () => varrer(ctx, estado, 'criadoEm', 'criadosAte', (c) => criarNotas(ctx, c.id)));
  if (config.desde) await passo('desfazer', () => varrer(ctx, estado, 'cancelamento.em', 'desfeitosAte', (c) => desfazerNotas(ctx, c)));
  await passo('conferir', async () => {
    const abertas = [...await porStatus(ctx, S.PROCESSANDO), ...await porStatus(ctx, S.CANCELANDO)]
      .filter((n) => msDe(n.atualizadoEm) <= agora.getTime() - ESPERA_DA_CONSULTA_MS);
    await emGrupos(abertas, ctx.podePedir, (n) => conferirNota(ctx, n));
  });
  if (config.ligada) {
    await passo('soltar', async () => {
      const agendadas = lista(await col(tenantId, NOTA_PATHS.NOTAS)
        .where('status', '==', S.AGENDADA).where('emitirEm', '<=', ctx.hoje).limit(NOTAS_POR_LEITURA).get());
      await emGrupos(notasQueChegaram(agendadas, ctx.hoje), () => Date.now() < ctx.fim, (n) => mudarNota(ctx, n.id, S.AGENDADA, () => ({ status: S.PENDENTE })));
    });
    // A que parou por falta de CPF ou de endereço volta sozinha quando o cadastro
    // é completado. A do CEP que não existe, só quando o CEP muda.
    await passo('cadastro', async () => {
      const paradas = (await porStatus(ctx, S.ERRO)).filter((n) => n.erro?.tipo === 'cadastro');
      await emGrupos(paradas, () => Date.now() < ctx.fim, async (n) => {
        const lead = comId(await col(tenantId, NOTA_PATHS.LEADS).doc(n.leadId).get());
        const tomador = lead ? tomadorDaNota(lead, agora) : null;
        if (tomador && !tomador.problema && n.erro.codigo !== codigoDoCepErrado(tomador.endereco.cep)) await mudarNota(ctx, n.id, S.ERRO, () => ({ status: S.PENDENTE, erro: null }));
      });
    });
    await passo('enviar', async () => {
      const pendentes = (await porStatus(ctx, S.PENDENTE)).sort((a, b) => String(a.emitirEm).localeCompare(String(b.emitirEm)));
      await emGrupos(pendentes, ctx.podePedir, (n) => enviarNota(ctx, n.id));
    });
  }
  if (ctx.parou === 'credencial') {
    falhas.push('credencial');
    await captureError(new Error('nota: o emissor recusou o token'), req);
  }
  return { pedidos: ctx.pedidos, falhas };
}

const igual = (a, b) => {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return y.length > 0 && x.length === y.length && timingSafeEqual(x, y);
};

export async function handleNotasHora(req, res) {
  if (!process.env.CRON_SECRET) return res.status(503).json({ error: 'cron_desligado' });
  if (!igual(req.headers?.authorization, `Bearer ${process.env.CRON_SECRET}`)) return res.status(401).json({ error: 'nao_autorizado' });
  const tenantId = String(process.env.FOCUS_NFE_ACADEMIA || '').trim();
  const focus = ligacaoFocus(tenantId);
  if (!focus) return res.status(200).json({ ok: true, desligada: true });
  const tenant = await lerAcademia(tenantId);
  if (!tenant || !hasModule(tenant, MODULES.FALTOSOS) || tenant.status === 'archived' || tenantBlocked(tenant)) {
    return res.status(200).json({ ok: true, pulada: true });
  }
  const r = await rodarNotas(tenantId, focus, { req });
  return res.status(200).json({ ok: r.falhas.length === 0, ...r });
}

// O aviso do emissor. O corpo só serve para achar a nota; a situação vem da
// consulta. Responde 200 também para a nota que não é daqui, para o emissor não
// insistir.
export async function handleNotaAviso(req, res) {
  const segredo = process.env.FOCUS_NFE_AVISO_SEGREDO;
  if (!segredo) return res.status(503).json({ error: 'aviso_desligado' });
  if (!igual(req.headers?.[CABECALHO_DO_AVISO], segredo)) return res.status(401).json({ error: 'nao_autorizado' });
  const tenantId = String(process.env.FOCUS_NFE_ACADEMIA || '').trim();
  const focus = ligacaoFocus(tenantId);
  const ref = req.body?.ref;
  if (!focus || typeof ref !== 'string' || !REF_RE.test(ref)) return res.status(200).json({ ok: true });
  const [nota] = lista(await col(tenantId, NOTA_PATHS.NOTAS).where('emissor.ref', '==', ref).limit(1).get());
  if (nota && (nota.status === S.PROCESSANDO || nota.status === S.CANCELANDO)) {
    const ctx = await abrirRodada(tenantId, focus);
    // A consulta logo depois do aviso acha a nota; o "não achei" aqui não devolve
    // a nota para a fila.
    const r = await noEmissor(ctx, (f) => consultarNoEmissor(f, ref));
    if (r.tipo !== 'ok') return res.status(503).json({ error: 'tente_de_novo' });
    await aplicarSituacao(ctx, nota, r.corpo);
  }
  return res.status(200).json({ ok: true });
}

// --- A equipe ----------------------------------------------------------------

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const LIMITE = Object.freeze({ limit: 600, windowMs: HORA });

async function abrirPelaEquipe(req, permissao) {
  const auth = await verifyRequest(req);
  if (!auth?.tenantId) return { refusal: refusal(401, 'nao_autenticado', NOTA_MSG.login) };
  const quem = await podeNoServidor(auth.tenantId, auth.uid, permissao);
  if (!quem.membro || !can(quem.membro, permissao)) return { refusal: refusal(403, 'sem_permissao', NOTA_MSG.semPermissao) };
  const tenant = await lerAcademia(auth.tenantId);
  if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) return { refusal: refusal(403, 'so_gestao', NOTA_MSG.soGestao) };
  if (tenantBlocked(tenant)) return { refusal: refusal(403, 'academia_bloqueada', NOTA_MSG.bloqueada) };
  if (!(await checkRateLimit(`nota:${auth.tenantId}`, LIMITE)).ok) return { refusal: refusal(429, 'limite', NOTA_MSG.limite) };
  const membro = { ...quem.membro, authUid: auth.uid };
  const ctx = await abrirRodada(auth.tenantId, ligacaoFocus(auth.tenantId));
  return { ctx, tenant, membro, gestor: quem.gestor, dono: donoFiltro(membro, 'financeiro') };
}

// O que a tela recebe de uma nota: a situação e o que ela mostra, sem o resto.
const paraATela = (n) => (n ? { id: n.id, status: n.status, erro: n.erro?.mensagem ?? null, numero: n.emissor?.numero ?? null, cancelamentoErro: n.cancelamento?.erro ?? null } : null);

async function lerNotaDoPedido({ ctx, dono }, body) {
  const id = body?.notaId;
  if (typeof id !== 'string' || !ID_RE.test(id)) return { refusal: refusal(400, 'dados_invalidos', NOTA_MSG.invalido) };
  const nota = comId(await notaRef(ctx, id).get());
  // "Só os dele": a nota de outra carteira não existe para esta pessoa.
  if (!nota || (dono && nota.donoAuthUid !== dono)) return { refusal: refusal(404, 'nao_achada', NOTA_MSG.naoAchada) };
  return { nota };
}

const mudou = () => refusal(409, 'mudou', NOTA_MSG.mudou);
const ddmmaaaa = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function recusaParaEmitir(ctx) {
  if (!ctx.focus) return refusal(409, 'sem_emissor', NOTA_MSG.semEmissor);
  if (!ctx.config.ligada) return refusal(409, 'desligada', NOTA_MSG.desligada);
  const falta = faltaParaEmitir(ctx.config);
  return falta.length ? refusal(409, 'falta_configurar', `Falta preencher na Loja, em Nota fiscal: ${listaTexto(falta)}.`) : null;
}

const recusaDaRodada = (ctx) => (ctx.parou === 'credencial'
  ? refusal(502, 'credencial', NOTA_MSG.credencial)
  : ctx.parou ? refusal(503, 'emissor_fora', NOTA_MSG.foraDoAr) : null);

// { tituloId }: o recebimento que acabou de ser gravado ou desfeito. O Desfazer
// de uma parcela pode ter refeito o comprovante das outras, por isso a busca é
// pela parcela. Falhou aqui, a tarefa da hora faz.
async function recebimento(aberto, body) {
  const { ctx, dono } = aberto;
  const id = body?.tituloId;
  if (typeof id !== 'string' || !ID_RE.test(id)) return refusal(400, 'dados_invalidos', NOTA_MSG.invalido);
  if (!ctx.focus || !ctx.config.ligada) return { status: 200, body: { notas: [], motivo: 'desligada' } };
  const direto = lista(await col(ctx.tenantId, NOTA_PATHS.COMPROVANTES).where('tituloIds', 'array-contains', id).get());
  const irmas = [...new Set(direto.filter((c) => c.status !== 'valido').flatMap((c) => c.tituloIds || []))].filter((t) => t !== id).slice(0, 30);
  const refeitos = [];
  for (const t of irmas) refeitos.push(...lista(await col(ctx.tenantId, NOTA_PATHS.COMPROVANTES).where('tituloIds', 'array-contains', t).get()));
  const todos = [...new Map([...direto, ...refeitos].map((c) => [c.id, c])).values()].filter((c) => !dono || c.donoAuthUid === dono);
  let motivo = null;
  const notas = [];
  for (const c of todos) {
    if (c.status === 'valido') {
      const r = await criarNotas(ctx, c.id);
      if (r.motivo) motivo = r.motivo;
    } else await desfazerNotas(ctx, c);
    for (const n of await notasDe(ctx, c.id)) {
      const enviada = n.status === S.PENDENTE && ctx.podePedir() ? await enviarNota(ctx, n.id) : null;
      notas.push(paraATela(enviada || n));
    }
  }
  return { status: 200, body: { notas, motivo: notas.length ? null : motivo } };
}

async function emitir(aberto, body) {
  const { ctx } = aberto;
  const { nota, refusal: recusa } = await lerNotaDoPedido(aberto, body);
  if (recusa) return recusa;
  const naoDa = recusaParaEmitir(ctx);
  if (naoDa) return naoDa;
  // A nota acompanha o que entra: a do repasse que ainda não caiu espera o dia.
  if (nota.emitirEm > ctx.hoje) return refusal(409, 'antes_do_dia', `O dinheiro dessa nota entra em ${ddmmaaaa(nota.emitirEm)}. Emita a partir desse dia.`);
  if (nota.status === S.AGUARDANDO || nota.status === S.ERRO) {
    const pendente = await mudarNota(ctx, nota.id, nota.status, () => ({ status: S.PENDENTE, erro: null, tentativas: 0 }));
    if (!pendente) return mudou();
  } else if (nota.status !== S.PENDENTE) return mudou();
  const enviada = await enviarNota(ctx, nota.id);
  const parou = recusaDaRodada(ctx);
  if (parou) return parou;
  return { status: 200, body: { nota: paraATela(enviada || comId(await notaRef(ctx, nota.id).get())) } };
}

async function porEmail(aberto, body) {
  const { ctx } = aberto;
  const { nota, refusal: recusa } = await lerNotaDoPedido(aberto, body);
  if (recusa) return recusa;
  if (!ctx.focus || nota.emissor?.ambiente !== ctx.focus.ambiente) return refusal(409, 'sem_emissor', NOTA_MSG.semEmissor);
  if (nota.status !== S.AUTORIZADA) return mudou();
  const lead = comId(await col(ctx.tenantId, NOTA_PATHS.LEADS).doc(nota.leadId).get());
  const email = typeof lead?.email === 'string' && /^\S+@\S+\.\S+$/.test(lead.email.trim()) ? lead.email.trim() : null;
  if (!email) return refusal(409, 'sem_email', NOTA_MSG.semEmail);
  const r = await noEmissor(ctx, (f) => mandarPorEmail(f, nota.emissor.ref, [email]));
  if (r.tipo === 'ok') return { status: 200, body: { para: email } };
  if (r.tipo === 'recusada' || r.tipo === 'nao_achada') return refusal(409, 'emissor_recusou', erroDoEmissor(r.corpo, 'O emissor não mandou o e-mail.').mensagem);
  return recusaDaRodada(ctx) || refusal(503, 'emissor_fora', NOTA_MSG.foraDoAr);
}

// A linha do Registro geral, no nome de quem pediu.
const linhaDoRegistro = (ctx, membro, tipo, motivo) => (nota) => {
  const linha = montarRegistro({
    tipo,
    leadId: nota.leadId,
    leadNome: nota.nome,
    appUser: membro,
    alvo: [nota.plano, nota.parcela].filter(Boolean).join(', ') || null,
    linhas: [
      { rotulo: 'Nota', valor: nota.emissor?.numero ?? null },
      { rotulo: 'Valor', valor: centavosTexto(nota.valorCentavos) },
      { rotulo: 'Dia', valor: dataTexto(nota.emitirEm) },
      { rotulo: 'Repasse', valor: nota.partes > 1 ? `${nota.parte} de ${nota.partes}` : null },
    ],
    motivo,
    contratoId: nota.contratoId,
    tituloIds: nota.tituloIds,
  });
  return linha ? { ...linha, tenantId: ctx.tenantId, em: carimbo() } : null;
};

// Cancelar a emitida ou deixar de emitir a que não saiu, com motivo. Não mexe
// no recebimento.
async function tirar(aberto, body, { emitida }) {
  const { ctx, membro } = aberto;
  const { nota, refusal: recusa } = await lerNotaDoPedido(aberto, body);
  if (recusa) return recusa;
  const motivo = typeof body?.motivo === 'string' ? body.motivo.trim().slice(0, 200) : '';
  if (!motivo) return refusal(400, 'sem_motivo', NOTA_MSG.semMotivo);
  const quem = { motivo, porId: membro.id ?? null, porNome: membro.name ?? null };
  if (!emitida) {
    if (oQueFazerAoDesfazer(nota) !== 'dispensar') return mudou();
    const fora = await dispensarNota(ctx, nota, quem, linhaDoRegistro(ctx, membro, 'nota_dispensada', motivo));
    return fora ? { status: 200, body: { nota: paraATela(fora) } } : mudou();
  }
  if (nota.status !== S.AUTORIZADA) return mudou();
  if (!ctx.focus || nota.emissor?.ambiente !== ctx.focus.ambiente) return refusal(409, 'sem_emissor', NOTA_MSG.semEmissor);
  const cancelada = await cancelarNota(ctx, nota.id, quem, linhaDoRegistro(ctx, membro, 'nota_cancelada', motivo));
  if (!cancelada) return mudou();
  if (cancelada.status === S.AUTORIZADA) return refusal(409, 'cancelamento_recusado', cancelada.cancelamento?.erro || 'A prefeitura não aceitou o cancelamento.');
  return { status: 200, body: { nota: paraATela(cancelada) } };
}

// { contratoId }: o contrato foi cancelado e a academia vai devolver o que falta
// no cartão. As notas dos repasses seguintes não saem mais, todas juntas; as que
// já saíram e as dos repasses que já chegaram ficam. O dia vem do contrato
// gravado, nunca do pedido. Rodar de novo não acha mais nada para parar.
async function pararDoContrato(aberto, body) {
  const { ctx, membro, dono } = aberto;
  const id = body?.contratoId;
  if (typeof id !== 'string' || !ID_RE.test(id)) return refusal(400, 'dados_invalidos', NOTA_MSG.invalido);
  const ids = lista(await col(ctx.tenantId, NOTA_PATHS.NOTAS).where('contratoId', '==', id).get()).map((n) => n.id);
  return adminDb.runTransaction(async (tx) => {
    const contrato = comId(await tx.get(col(ctx.tenantId, NOTA_PATHS.CONTRATOS).doc(id)));
    const lidas = (await Promise.all(ids.map((n) => tx.get(notaRef(ctx, n))))).map(comId).filter((n) => n && (!dono || n.donoAuthUid === dono));
    if (contrato?.status !== 'cancelado') return refusal(409, 'contrato_valendo', NOTA_MSG.contratoValendo);
    const fim = msDe(contrato.cancelledAt);
    const futuras = notasFuturasDoContrato(lidas, {
      contratoId: id, hoje: ctx.hoje, ultimoDia: fim ? isoDoDia(diaDeBrasilia(new Date(fim))) : null,
    });
    if (!futuras.length) return { status: 200, body: { paradas: 0 } };
    const motivo = 'Contrato cancelado, com devolução do que falta no cartão';
    const quem = { motivo, porId: membro.id ?? null, porNome: membro.name ?? null };
    for (const n of futuras) tx.update(notaRef(ctx, n.id), { status: S.DISPENSADA, cancelamento: cancelamentoDe(ctx, quem), atualizadoEm: carimbo() });
    const total = futuras.reduce((s, n) => s + n.valorCentavos, 0);
    const linha = montarRegistro({
      tipo: 'nota_dispensada',
      leadId: futuras[0].leadId,
      leadNome: futuras[0].nome,
      appUser: membro,
      alvo: futuras[0].plano || null,
      linhas: [
        { rotulo: 'Notas', valor: String(futuras.length) },
        { rotulo: 'Valor', valor: centavosTexto(total) },
        { rotulo: 'Dias', valor: futuras.length > 1 ? `${dataTexto(futuras[0].emitirEm)} a ${dataTexto(futuras.at(-1).emitirEm)}` : dataTexto(futuras[0].emitirEm) },
      ],
      motivo,
      contratoId: id,
      tituloIds: [...new Set(futuras.flatMap((n) => n.tituloIds || []))],
    });
    if (linha) tx.set(col(ctx.tenantId, NOTA_PATHS.REGISTRO).doc(), { ...linha, tenantId: ctx.tenantId, em: carimbo() });
    return { status: 200, body: { paradas: futuras.length } };
  });
}

// { mes, depois }: os XML das notas que saíram no mês, em lotes, para a tela
// montar o ZIP do contador. São as notas da planilha: emitidas e canceladas, pelo
// dia em que cada uma saiu. `proximo` é de onde continuar, e `espera` diz que o
// emissor pediu um tempo.
async function xmlsDoMes(aberto, body) {
  const { ctx, dono } = aberto;
  const { mes, depois = null } = body || {};
  if (typeof mes !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || (depois !== null && (typeof depois !== 'string' || !ID_RE.test(depois)))) {
    return refusal(400, 'dados_invalidos', NOTA_MSG.invalido);
  }
  if (!ctx.focus) return refusal(409, 'sem_emissor', NOTA_MSG.semEmissor);
  const doMes = lista(await col(ctx.tenantId, NOTA_PATHS.NOTAS).where('emitirEm', '>=', `${mes}-01`).where('emitirEm', '<=', `${mes}-31`).get())
    .filter((n) => [S.AUTORIZADA, S.CANCELANDO, S.CANCELADA].includes(n.status) && (!dono || n.donoAuthUid === dono))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const lote = doMes.filter((n) => !depois || n.id > depois).slice(0, XMLS_POR_PEDIDO);
  const lidos = new Map();
  await emGrupos(lote, ctx.podePedir, async (n) => {
    const url = n.emissor?.ambiente === ctx.focus.ambiente ? n.emissor.xmlUrl : null;
    lidos.set(n.id, url ? await noEmissor(ctx, (f) => baixarXml(f, url)) : { tipo: 'fora', xml: null });
  });
  if (ctx.parou === 'credencial') return recusaDaRodada(ctx);
  const arquivos = [];
  let faltaram = 0;
  let ultimo = depois;
  for (const n of lote) {
    const r = lidos.get(n.id);
    // Daqui em diante fica para o próximo pedido.
    if (!r || r.tipo === 'espera') break;
    ultimo = n.id;
    if (r.tipo !== 'ok') { faltaram += 1; continue; }
    const numero = String(n.emissor.numero ?? '').replace(/\D/g, '') || n.id;
    arquivos.push({ nome: `nfse-${numero}${n.status === S.CANCELADA ? '-cancelada' : ''}.xml`, xml: r.xml });
  }
  const acabou = !doMes.length || ultimo === doMes.at(-1).id;
  return { status: 200, body: { arquivos, faltaram, total: doMes.length, proximo: acabou ? null : ultimo, acabou, espera: ctx.parou === 'espera' } };
}

const situacao = ({ ctx }) => ({
  status: 200,
  body: { conectado: Boolean(ctx.focus), ambiente: ctx.focus?.ambiente ?? null, ligada: ctx.config.ligada, desde: ctx.config.desde, falta: faltaParaEmitir(ctx.config) },
});

// Liga ou desliga a emissão. Ligar vale de hoje em diante, e antes confere a
// chave com o emissor e deixa o aviso dele apontado para cá.
async function ligar({ ctx, tenant, membro, gestor }, body, req) {
  if (!gestor) return refusal(403, 'so_gestor', NOTA_MSG.soGestor);
  if (typeof body?.ligar !== 'boolean') return refusal(400, 'dados_invalidos', NOTA_MSG.invalido);
  const gravar = (notaFiscal) => col(ctx.tenantId, NOTA_PATHS.CONFIG).doc('financeiro')
    .set({ notaFiscal, atualizadoPorId: membro.id ?? null, atualizadoEm: carimbo() }, { merge: true });
  if (!body.ligar) {
    await gravar({ ligada: false });
    return { status: 200, body: { ligada: false } };
  }
  const recusa = recusaParaEmitir({ ...ctx, config: { ...ctx.config, ligada: true } });
  if (recusa) return recusa;
  if (ctx.config.ligada && ctx.config.desde) return { status: 200, body: { ligada: true, desde: ctx.config.desde } };
  const segredo = process.env.FOCUS_NFE_AVISO_SEGREDO;
  // Sem o segredo do aviso, uma consulta qualquer confere a chave.
  const r = await noEmissor(ctx, (f) => (segredo
    ? garantirAviso(f, { url: `${enderecoDoProdutoDe(tenant)}/api/zap?acao=nota-aviso`, cnpj: ctx.config.cnpj, segredo })
    : consultarNoEmissor(f, 'conferencia')));
  if (r.tipo === 'credencial' || r.tipo === 'espera' || r.tipo === 'fora') return recusaDaRodada(ctx) || refusal(503, 'emissor_fora', NOTA_MSG.foraDoAr);
  // O aviso só adianta a resposta: sem ele, a tarefa da hora confere as notas.
  if (r.tipo !== 'ok' && segredo) await captureError(new Error('nota: o emissor não criou o aviso'), req);
  // A leitura recomeça no início do dia: o recebimento de hoje, feito antes de
  // ligar, também leva nota.
  await col(ctx.tenantId, NOTA_PATHS.ESTADO).doc('estado')
    .set({ tenantId: ctx.tenantId, criadosAte: instanteDeBrasilia(ctx.hoje, '00:00') }, { merge: true });
  await gravar({ ligada: true, desde: ctx.hoje });
  return { status: 200, body: { ligada: true, desde: ctx.hoje } };
}

const ACOES = Object.freeze({
  'nota-recebimento': [ACTIONS.FIN_RECEBER, recebimento],
  'nota-emitir': [ACTIONS.FIN_RECEBER, emitir],
  'nota-email': [ACTIONS.FIN_RECEBER, porEmail],
  'nota-dispensar': [ACTIONS.FIN_DESFAZER, (a, b) => tirar(a, b, { emitida: false })],
  'nota-cancelar': [ACTIONS.FIN_DESFAZER, (a, b) => tirar(a, b, { emitida: true })],
  'nota-parar-contrato': [ACTIONS.FIN_DESFAZER, pararDoContrato],
  'nota-xmls': [ACTIONS.TELA_FINANCEIRO, xmlsDoMes],
  'nota-situacao': [ACTIONS.CFG_CONTRATOS, situacao],
  'nota-ligar': [ACTIONS.CFG_CONTRATOS, ligar],
});

export async function handleNotaFiscal(req, res) {
  const action = req.body?.action;
  if (!Object.hasOwn(ACOES, action)) return responder(res, refusal(400, 'acao_invalida', NOTA_MSG.invalido));
  const [permissao, fn] = ACOES[action];
  try {
    const aberto = await abrirPelaEquipe(req, permissao);
    if (aberto.refusal) return responder(res, aberto.refusal);
    return responder(res, await fn(aberto, req.body, req));
  } catch (err) {
    // O erro sobe sem a mensagem de origem, que pode citar dado do cadastro.
    const limpo = new Error(`${action} falhou (${err?.code || err?.name || 'erro'})`);
    console.error(limpo.message);
    await captureError(limpo, req);
    return responder(res, refusal(500, 'erro', 'Não deu para concluir. Tente de novo.'));
  }
}
