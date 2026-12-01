// As ações da catraca em POST /api/zap (roteadas por api/zap.js): o programa que
// lê o log do Controle de acesso da Next Fit manda as passagens, o vínculo e o
// sinal de vida, e o gestor gera a chave e ajusta a configuração pela tela.
// Spec: docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md.
import { adminDb, admin } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal, invalidData, scrubbedError } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import { casarClientes, lerClientes, lerRotulos } from './_catracaVinculo.js';
import { PATHS, LIMITES, abrirPelaChave, colecaoDaAcademia, dataIso, responder, tenantRef } from './_catracaBase.js';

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
  if (GESTOR.has(acao)) return res.status(400).json({ error: 'Ação inválida' });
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
const CAMPOS_DO_VINCULO = ['leadId', 'por', 'ativo', 'semVinculo', 'conflito'];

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
    const { vinculos, conflitos, semVinculo } = casarClientes({ clientes, leads, chave });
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
        novo = { leadId: v.leadId, por: v.por, ativo: c.ativo, semVinculo: false, conflito: false };
        vinculados.push(c.idCliente);
      } else if (emConflito.has(c.idCliente) || sem.has(c.idCliente)) {
        novo = { leadId: null, por: null, ativo: c.ativo, semVinculo: c.ativo, conflito: emConflito.has(c.idCliente) };
        if (c.ativo) listaSem.push(c.idCliente);
      } else if (antes) {
        novo = { leadId: null, por: null, ativo: c.ativo, semVinculo: false, conflito: false };
      } else {
        continue;
      }
      if (antes && CAMPOS_DO_VINCULO.every((k) => (antes[k] ?? null) === novo[k])) continue;
      escritas.push({ id: c.idCliente, dados: { idCliente: c.idCliente, ...novo, atualizadoEm: SERVER_TS() } });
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
