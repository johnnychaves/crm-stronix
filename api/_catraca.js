// As ações da catraca em POST /api/zap (roteadas por api/zap.js): o programa que
// lê o log do Controle de acesso da Next Fit manda as passagens, o vínculo e o
// sinal de vida, e o gestor gera a chave e ajusta a configuração pela tela.
// Spec: docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md.
import { adminDb, admin } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal, invalidData, scrubbedError } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import { casarClientes, lerClientes, lerRotulos } from './_catracaVinculo.js';
import { lerPassagens, mesclarDia, planejarVolta, linhaDaVolta, mesclarResumo } from './_catracaPresenca.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { generateCatracaKey } from './_catracaKey.js';
import { lerConfigDaCatraca } from '../src/lib/catracaIntegration.js';
import { handleFotos, handleRemoverFaciais } from './_catracaFotos.js';
import { PATHS, LIMITES, abrirComoGestor, abrirPelaChave, colecaoDaAcademia, dataIso, responder, somarContagens, tenantRef } from './_catracaBase.js';

const GESTOR = new Set(['catraca-generate', 'catraca-revoke', 'catraca-config', 'catraca-vincular']);

// Confere o limite por hora da ação. Devolve false (já respondendo 429) quando
// estourou.
async function dentroDoLimite(res, nome, tenantId) {
  const r = await checkRateLimit(`catraca-${nome}:${tenantId}`, LIMITES[nome]);
  if (r.ok) return true;
  responder(res, refusal(429, 'limite', MSG.rateLimited));
  return false;
}

export async function handleCatraca(req, res) {
  const acao = req.body?.action;
  if (acao === 'catraca-status') return handleStatus(req, res);
  if (acao === 'catraca-vinculos') return handleVinculos(req, res);
  if (acao === 'catraca-rotulos') return handleRotulos(req, res);
  if (acao === 'catraca-presencas') return handlePresencas(req, res);
  if (acao === 'catraca-fotos') return handleFotos(req, res);
  if (acao === 'catraca-remover-fotos-faciais') return handleRemoverFaciais(req, res);
  if (GESTOR.has(acao)) return handleGestor(req, res, acao);
  return res.status(400).json({ error: 'Ação inválida' });
}

// O programa avisa que está vivo, com a versão, a última passagem lida e quantos
// blocos do log ele não entendeu. A tela e o aviso do sino leem daqui.
async function handleStatus(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, catraca } = acesso;
    if (!(await dentroDoLimite(res, 'status', tenantId))) return undefined;

    const b = req.body || {};
    const ultimaPassagem = dataIso(b.ultimaPassagem);
    const sinal = {
      lastSeenAt: admin.firestore.FieldValue.serverTimestamp(),
      version: typeof b.versao === 'string' ? b.versao.slice(0, 40) : null,
      unparsed: Number.isInteger(b.naoEntendidas) && b.naoEntendidas >= 0 ? b.naoEntendidas : 0,
      formatChanged: b.formatoMudou === true,
    };
    // Sem passagem nova, a última que já estava gravada continua valendo.
    if (ultimaPassagem) sinal.lastPassAt = ultimaPassagem;
    await tenantRef(tenantId).set({ integrations: { catraca: sinal } }, { merge: true });
    return res.status(200).json({ ok: true, usarFotoFacial: catraca.usarFotoFacial !== false });
  } catch (e) {
    throw scrubbedError('catraca-status', e);
  }
}

const SERVER_TS = () => admin.firestore.FieldValue.serverTimestamp();
const APAGAR = () => admin.firestore.FieldValue.delete();
const CAMPOS_DO_VINCULO = ['leadId', 'por', 'ativo', 'semVinculo', 'conflito', 'motivo'];

// Casa os clientes da Next Fit com os alunos do Stronilead, pelo CPF e pelo nome
// embaralhados, e grava só o que mudou. O pedido leva todos os clientes de uma
// vez, porque a regra "único nos dois lados" precisa ver todos.
async function handleVinculos(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, chave } = acesso;
    if (!(await dentroDoLimite(res, 'vinculos', tenantId))) return undefined;
    const clientes = lerClientes(req.body?.clientes);
    if (!clientes) return responder(res, invalidData('clientes', MSG.clientes));

    const [leadsSnap, atuaisSnap] = await Promise.all([
      colecaoDaAcademia(tenantId, PATHS.LEADS).select('name', 'cpfDigits').get(),
      colecaoDaAcademia(tenantId, PATHS.VINCULOS).get(),
    ]);
    const leads = leadsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const atuais = new Map(atuaisSnap.docs.map((d) => [Number(d.id), d.data()]));
    const { vinculos, conflitos, motivos, semVinculo } = casarClientes({ clientes, leads, chave });
    const doVinculo = new Map(vinculos.map((v) => [v.idCliente, v]));
    const emConflito = new Set(conflitos);
    const sem = new Set(semVinculo);

    const escritas = [];
    const vinculados = [];
    const listaSem = [];
    for (const c of clientes) {
      const antes = atuais.get(c.idCliente) || null;
      // O que o gestor ligou ou desligou à mão fica como ele deixou.
      if (antes?.por === 'manual') {
        if (antes.leadId) vinculados.push(c.idCliente);
        continue;
      }
      const v = doVinculo.get(c.idCliente);
      let novo;
      if (v) {
        novo = { leadId: v.leadId, por: v.por, ativo: c.ativo, semVinculo: false, conflito: false, motivo: null };
        vinculados.push(c.idCliente);
      } else if (emConflito.has(c.idCliente) || sem.has(c.idCliente)) {
        novo = {
          leadId: null, por: null, ativo: c.ativo, semVinculo: c.ativo, conflito: emConflito.has(c.idCliente), motivo: motivos[c.idCliente] ?? null,
        };
        if (c.ativo) listaSem.push(c.idCliente);
      } else if (antes) {
        novo = { leadId: null, por: null, ativo: c.ativo, semVinculo: false, conflito: false, motivo: null };
      } else {
        continue;
      }
      // O nome em claro só fica enquanto o cliente está sem vínculo e ativo.
      const apagarNome = !novo.semVinculo && antes?.nome !== undefined;
      if (antes && !apagarNome && CAMPOS_DO_VINCULO.every((k) => (antes[k] ?? null) === novo[k])) continue;
      const dados = { idCliente: c.idCliente, ...novo, atualizadoEm: SERVER_TS() };
      if (apagarNome) dados.nome = APAGAR();
      escritas.push({ id: c.idCliente, dados });
    }

    for (let i = 0; i < escritas.length; i += 400) {
      const lote = adminDb.batch();
      for (const e of escritas.slice(i, i + 400)) {
        lote.set(colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(e.id)), e.dados, { merge: true });
      }
      await lote.commit();
    }
    return res.status(200).json({
      ok: true, vinculados, semVinculo: listaSem, conflitos: clientes.filter((c) => emConflito.has(c.idCliente)).map((c) => c.idCliente), gravados: escritas.length,
    });
  } catch (e) {
    throw scrubbedError('catraca-vinculos', e);
  }
}

// O nome em claro, só de quem ficou sem vínculo. A tela mostra esse nome para o
// gestor ligar à mão. Cliente que já tem aluno ou que a lista não conhece é
// ignorado.
async function handleRotulos(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    if (!(await dentroDoLimite(res, 'rotulos', tenantId))) return undefined;
    const rotulos = lerRotulos(req.body?.rotulos);
    if (!rotulos) return responder(res, invalidData('rotulos', MSG.rotulos));

    const refs = rotulos.map((r) => colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(r.idCliente)));
    const snaps = await adminDb.getAll(...refs);
    const lote = adminDb.batch();
    let guardados = 0;
    snaps.forEach((s, i) => {
      if (s.exists && s.data().semVinculo === true) {
        lote.set(refs[i], { nome: rotulos[i].nome }, { merge: true });
        guardados += 1;
      }
    });
    if (guardados > 0) await lote.commit();
    return res.status(200).json({ ok: true, guardados });
  } catch (e) {
    throw scrubbedError('catraca-rotulos', e);
  }
}

// Grava as passagens de um aluno numa transação: o dia (ou os dias) de presença
// e, se ele estava faltando e voltou, o estado, a tarefa e a linha da ficha.
// Todas as leituras vêm antes de qualquer gravação.
function gravarPassagensDoAluno({ tenantId, leadId, passagens, hoje }) {
  const meses = [...new Set(passagens.map((p) => p.dia.slice(0, 7)))].sort();
  const idsCliente = [...new Set(passagens.map((p) => p.idCliente))];
  return adminDb.runTransaction(async (tx) => {
    const leadRef = colecaoDaAcademia(tenantId, PATHS.LEADS).doc(leadId);
    const presencaRefs = meses.map((m) => colecaoDaAcademia(tenantId, PATHS.PRESENCAS).doc(`${leadId}_${m}`));
    const estadoRef = colecaoDaAcademia(tenantId, PATHS.FALTOSOS).doc(leadId);
    const leadSnap = await tx.get(leadRef);
    const presencaSnaps = [];
    for (const ref of presencaRefs) presencaSnaps.push(await tx.get(ref));
    const estadoSnap = await tx.get(estadoRef);
    const vinculoRefs = idsCliente.map((id) => colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(id)));
    const vinculoSnaps = [];
    for (const ref of vinculoRefs) vinculoSnaps.push(await tx.get(ref));
    // O aluno pode ter sido apagado depois do vínculo. Aí o cliente volta a não
    // ter aluno, mesmo no vínculo manual, e entra na lista dos sem vínculo se o
    // contrato vale. O `por` vira nulo, para o catraca-vinculos seguinte tratá-lo
    // como automático (religar pelo CPF ou pelo nome, ou pedir o rótulo). Só se
    // solta o vínculo que ainda aponta para este aluno: o que outra gravação
    // ligou a outro aluno no meio fica como está.
    if (!leadSnap.exists) {
      vinculoSnaps.forEach((v, i) => {
        if (!v.exists || v.data().leadId !== leadId) return;
        tx.set(vinculoRefs[i], {
          leadId: null, por: null, conflito: false, motivo: null, semVinculo: v.data().ativo === true, atualizadoEm: SERVER_TS(),
        }, { merge: true });
      });
      return { semAluno: true };
    }

    const docs = new Map(meses.map((m, i) => [m, presencaSnaps[i].exists ? presencaSnaps[i].data() : null]));
    const mudados = new Set();
    const diasGravados = [];
    // Os dias em que a catraca aparece pela primeira vez: só eles contam a pessoa.
    const diasNovos = [];
    for (const p of [...passagens].sort((a, b) => a.dia.localeCompare(b.dia))) {
      const mes = p.dia.slice(0, 7);
      const origens = docs.get(mes)?.dias?.[p.dia]?.origens;
      if (!(Array.isArray(origens) && origens.includes('catraca'))) diasNovos.push(p.dia);
      const { doc, mudou } = mesclarDia(docs.get(mes), { leadId, dia: p.dia, hora: p.hora });
      docs.set(mes, doc);
      if (mudou) {
        mudados.add(mes);
        diasGravados.push(p.dia);
      }
    }
    meses.forEach((m, i) => { if (mudados.has(m)) tx.set(presencaRefs[i], docs.get(m), { merge: true }); });

    // O resumo que a Meta diária lê no lead (última presença e os dias das
    // últimas semanas). Só grava quando muda: dia novo ou hora mais cedo.
    const resumo = mesclarResumo(leadSnap.data().presenca, passagens);
    if (resumo.mudou) tx.update(leadRef, { presenca: resumo.resumo });

    const volta = estadoSnap.exists ? planejarVolta({ estado: estadoSnap.data(), dias: passagens.map((p) => p.dia), hoje }) : null;
    if (volta) {
      const lead = { id: leadSnap.id, ...leadSnap.data() };
      const linha = linhaDaVolta({ lead, inicioFalta: volta.inicioFalta, voltouEm: volta.voltouEm, carimbo: SERVER_TS() });
      tx.set(estadoRef, volta.estado);
      tx.set(colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(linha.id), linha.dados);
    }
    return { diasGravados, diasNovos, voltou: Boolean(volta) };
  });
}

// As passagens que o programa leu do log. Cada pessoa vinculada ganha o dia de
// presença; sem vínculo (ou com o aluno apagado), a passagem é descartada e
// contada. O pedido é idempotente: reenviar não muda nada.
async function handlePresencas(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    if (!(await dentroDoLimite(res, 'presencas', tenantId))) return undefined;
    const hoje = hojeEmBrasilia();
    const lido = lerPassagens(req.body, hoje);
    if (lido.refusal) return responder(res, lido.refusal);

    const ids = [...new Set(lido.value.map((p) => p.idCliente))];
    const refs = ids.map((id) => colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(id)));
    // O getAll do firebase-admin recusa ser chamado sem nenhum documento.
    const snaps = refs.length ? await adminDb.getAll(...refs) : [];
    const leadDoCliente = new Map();
    snaps.forEach((s, i) => {
      const leadId = s.exists ? s.data().leadId : null;
      if (leadId) leadDoCliente.set(ids[i], leadId);
    });

    const porDia = {};
    const somar = (dia, campo, n = 1) => {
      porDia[dia] = porDia[dia] || {};
      porDia[dia][campo] = (porDia[dia][campo] || 0) + n;
    };
    // Sem vínculo conta uma vez por cliente e dia no pedido (o reenvio do lote
    // soma de novo, porque não há onde guardar quem já foi contado).
    const semVinculoContado = new Set();
    const somarSemVinculo = (p) => {
      const k = `${p.idCliente}|${p.dia}`;
      if (semVinculoContado.has(k)) return;
      semVinculoContado.add(k);
      somar(p.dia, 'semVinculo');
    };
    const total = { gravadas: 0, jaExistiam: 0, voltaram: 0, semVinculo: 0 };
    const porLead = new Map();
    for (const p of lido.value) {
      const leadId = leadDoCliente.get(p.idCliente);
      if (!leadId) {
        total.semVinculo += 1;
        somarSemVinculo(p);
        continue;
      }
      if (!porLead.has(leadId)) porLead.set(leadId, []);
      porLead.get(leadId).push(p);
    }
    // Uma transação por aluno, em grupos de 20 que andam juntos: em fila, um
    // pedido de 500 passagens de alunos diferentes passaria do tempo da função.
    // Uma transação que falha não para as outras: as contagens do que foi
    // gravado entram, e o primeiro erro sobe no fim (o programa reenvia o lote,
    // e o reenvio não grava de novo o que já entrou).
    const alunos = [...porLead];
    const resultados = [];
    let primeiroErro = null;
    for (let i = 0; i < alunos.length; i += 20) {
      const grupo = await Promise.allSettled(alunos.slice(i, i + 20).map(([leadId, passagens]) => (
        gravarPassagensDoAluno({ tenantId, leadId, passagens, hoje }).then((r) => [passagens, r])
      )));
      for (const g of grupo) {
        if (g.status === 'fulfilled') resultados.push(g.value);
        else primeiroErro = primeiroErro || g.reason;
      }
    }
    for (const [passagens, r] of resultados) {
      if (r.semAluno) {
        total.semVinculo += passagens.length;
        passagens.forEach(somarSemVinculo);
        continue;
      }
      total.gravadas += r.diasGravados.length;
      total.jaExistiam += passagens.length - r.diasGravados.length;
      if (r.voltou) total.voltaram += 1;
      r.diasNovos.forEach((dia) => somar(dia, 'pessoas'));
    }
    await somarContagens(tenantId, porDia);
    if (primeiroErro) throw primeiroErro;
    return res.status(200).json({ ok: true, ...total, ignoradas: lido.ignoradas });
  } catch (e) {
    throw scrubbedError('catraca-presencas', e);
  }
}

// As ações do gestor logado no CRM (ID token, admin da academia, Stronix 2.0
// ligado): gerar e revogar a chave, ajustar a configuração e ligar um cliente
// da Next Fit a um aluno à mão. A chave em claro sai uma vez, na geração.
async function handleGestor(req, res, acao) {
  try {
    const acesso = await abrirComoGestor(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { auth, tenantId } = acesso;
    const ref = tenantRef(tenantId);

    if (acao === 'catraca-generate') {
      const { key, keyPrefix, keyHash } = generateCatracaKey();
      await ref.set({
        // O sinal da chave anterior sai, para a tela mostrar "Aguardando o
        // programa" até ele usar a chave nova. A configuração e as contagens ficam.
        integrations: { catraca: {
          keyHash, keyPrefix, revokedAt: null, createdAt: SERVER_TS(), createdBy: auth.uid,
          lastSeenAt: null, lastPassAt: null, version: null, unparsed: 0, formatChanged: false,
        } },
      }, { merge: true });
      return res.status(200).json({ key, keyPrefix });
    }

    if (acao === 'catraca-revoke') {
      await ref.set({ integrations: { catraca: { revokedAt: SERVER_TS() } } }, { merge: true });
      return res.status(200).json({ ok: true });
    }

    if (acao === 'catraca-config') {
      const config = lerConfigDaCatraca(req.body);
      if (!config) return responder(res, invalidData('config', MSG.config));
      await ref.set({ integrations: { catraca: config } }, { merge: true });
      return res.status(200).json({ ok: true });
    }

    return await vincularAMao(req, res, tenantId);
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

// Um texto que o Firestore aceita como id de documento: até 1.500 bytes, sem
// barra, diferente de "." e "..", e sem o formato reservado __id__.
const idDeDocumento = (id) => typeof id === 'string' && id.length > 0 && Buffer.byteLength(id, 'utf8') <= 1500
  && !id.includes('/') && id !== '.' && id !== '..' && !/^__.*__$/s.test(id);

// Liga (ou desliga, com leadId nulo) um cliente da Next Fit a um aluno. O que o
// gestor decide aqui o vínculo automático nunca desfaz.
async function vincularAMao(req, res, tenantId) {
  const idCliente = req.body?.idCliente;
  const leadId = req.body?.leadId ?? null;
  const leadIdOk = leadId === null || idDeDocumento(leadId);
  if (!Number.isInteger(idCliente) || idCliente < 1 || idCliente > 2147483647) return responder(res, invalidData('idCliente', MSG.idCliente));
  if (!leadIdOk) return responder(res, invalidData('leadId', MSG.leadId));

  const vinculoRef = colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(idCliente));
  if (!(await vinculoRef.get()).exists) return responder(res, refusal(404, 'cliente_desconhecido', MSG.semCliente));
  if (leadId && !(await colecaoDaAcademia(tenantId, PATHS.LEADS).doc(leadId).get()).exists) {
    return responder(res, refusal(404, 'aluno_inexistente', MSG.semAluno));
  }
  const dados = { leadId, por: 'manual', semVinculo: false, conflito: false, motivo: null, atualizadoEm: SERVER_TS() };
  // Ligado ou desligado à mão, o cliente sai da lista dos sem vínculo, e o nome
  // em claro deixa de ser preciso.
  await vinculoRef.set({ ...dados, nome: APAGAR() }, { merge: true });
  return res.status(200).json({ ok: true });
}
