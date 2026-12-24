// A gravação das passagens de um aluno, dividida entre as passagens da catraca
// (catraca-presencas, api/_catraca.js) e a liberação à mão do STRONIX Catraca
// (catraca-liberacoes, api/_catracaRecepcao.js).
import { adminDb, admin } from './_firebaseAdmin.js';
import { mesclarDia, planejarVolta, linhaDaVolta, mesclarResumo } from './_catracaPresenca.js';
import { PATHS, colecaoDaAcademia } from './_catracaBase.js';

const SERVER_TS = () => admin.firestore.FieldValue.serverTimestamp();

// Grava as passagens de um aluno numa transação: o dia (ou os dias) de presença
// e, se ele estava faltando e voltou, o estado, a tarefa e a linha da ficha.
// Todas as leituras vêm antes de qualquer gravação.
export function gravarPassagensDoAluno({ tenantId, leadId, passagens, hoje }) {
  const meses = [...new Set(passagens.map((p) => p.dia.slice(0, 7)))].sort();
  // A liberação à mão (catraca-liberacoes) não tem código de cliente.
  const idsCliente = [...new Set(passagens.map((p) => p.idCliente).filter(Number.isInteger))];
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
          leadId: null, por: null, conflito: false, semVinculo: v.data().ativo === true, atualizadoEm: SERVER_TS(),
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
    // últimas semanas). Só grava quando muda: dia novo ou hora mais cedo. O `em` é
    // a hora desta gravação, por onde o STRONIX Catraca pergunta só quem entrou
    // depois da última vez (_catracaMudancas.js); mais ninguém o lê.
    const resumo = mesclarResumo(leadSnap.data().presenca, passagens);
    if (resumo.mudou) tx.update(leadRef, { presenca: { ...resumo.resumo, em: new Date().toISOString() } });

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

