// Criar, renomear, ordenar e excluir funis e etapas. A mesma gravação nas
// Configurações do Stronilead e da Gestão: cada tela só diz como pergunta antes
// de excluir (`confirmar`, que devolve sim ou não). Toda ação devolve true
// quando gravou.
//
// Negociação, Venda e Perda são fases fixas, e os funis do sistema (Indicações,
// Renovações, Vencidos, Upgrade) não mudam de nome, não saem e não viram o
// padrão. A etapa de entrada de Indicações fica presa no começo.
import { useMemo, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { appId, FUNNELS_PATH, LEADS_PATH, STATUSES_PATH } from '../lib/firebase.js';
import { commitOpsInChunks, getDefaultFunnel, isItemInFunnel, isSystemFunnel, isSystemStage, stageNameProblem } from '../lib/funnels.js';
import { pinEntryFirst } from '../lib/referrals.js';
import { leadsWhere } from '../lib/settingsLeads.js';
import { useToast } from '../contexts/ToastContext.jsx';

const daBase = (n) => `${n} ${n === 1 ? 'lead' : 'leads'}`;
const mudarDeLugar = (lista, de, para) => {
  const nova = [...lista];
  const [item] = nova.splice(de, 1);
  nova.splice(para, 0, item);
  return nova;
};

export function useFunis({ db, funnels, statuses, leads, confirmar, onLeadsChanged }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const gravando = useRef(false);
  const funis = useMemo(() => (Array.isArray(funnels) ? funnels : []), [funnels]);
  const refDe = (path, id) => doc(db, 'artifacts', appId, 'public', 'data', path, id);

  // Etapa e lead sem funnelId são do funil padrão, como no Kanban
  // (isItemInFunnel). Sem isso, a etapa antiga some da lista do funil padrão e
  // o renomear deixa os leads antigos com um nome que não existe mais.
  const padrao = getDefaultFunnel(funis)?.id || null;
  const noFunil = (item, funnelId) => isItemInFunnel(item, funnelId, padrao);
  const etapasDe = (funnelId) => (statuses || []).filter((s) => noFunil(s, funnelId));
  const leadsDe = (funnelId) => (leads || []).filter((l) => noFunil(l, funnelId)).length;
  const leadsNaEtapa = (funnelId, nome) => (leads || []).filter((l) => l.status === nome && noFunil(l, funnelId)).length;
  // Os leads de uma etapa deste funil, lidos na hora (a lista da tela é uma foto da abertura).
  const lerNaEtapa = async (funnelId, nome) => (await leadsWhere(db, 'status', '==', nome)).filter((l) => noFunil(l, funnelId));

  // Uma gravação por vez, com o aviso da falha.
  const gravar = async (falha, fazer) => {
    if (gravando.current) return false;
    gravando.current = true;
    setSaving(true);
    try {
      await fazer();
      return true;
    } catch (err) {
      console.error(err);
      toast.error(falha);
      return false;
    } finally {
      gravando.current = false;
      setSaving(false);
    }
  };

  // --- Funis ---------------------------------------------------------------

  // Devolve o id do funil gravado, ou null.
  const salvarFunil = async (funil, nome) => {
    const name = nome.trim();
    if (!name) { toast.warning('Informe o nome do funil.'); return null; }
    if (funil && isSystemFunnel(funil)) {
      toast.warning(`O funil "${funil.name}" é do sistema e não pode ser renomeado.`);
      return null;
    }
    let id = funil?.id || null;
    const ok = await gravar('Não foi possível salvar o funil.', async () => {
      if (funil) {
        await setDoc(refDe(FUNNELS_PATH, funil.id), { name, updatedAt: serverTimestamp() }, { merge: true });
        toast.success('Funil renomeado.');
        return;
      }
      // Funil novo nunca nasce como padrão: só o botão dedicado define isso.
      const novo = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', FUNNELS_PATH), {
        name, order: funis.length, isDefault: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      id = novo.id;
      // Junto com Venda e Perda (colunas fixas), Negociação é uma das três fases
      // do sistema: todo funil já nasce com ela.
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', STATUSES_PATH), {
        name: 'Negociação', color: 'violet', order: 0, funnelId: novo.id, isSystem: true,
      });
      toast.success('Funil criado com a etapa Negociação.');
    });
    return ok ? id : null;
  };

  const tornarPadrao = async (f) => {
    if (f.isDefault) return false;
    // O lead sem funnelId cai no funil padrão, então nenhum funil do sistema
    // pode assumir esse papel.
    if (isSystemFunnel(f)) {
      toast.warning(`O funil "${f.name}" é do sistema e não pode ser o padrão.`);
      return false;
    }
    const ok = await gravar('Não foi possível trocar o funil padrão.', () => {
      const batch = writeBatch(db);
      funis.forEach((item) => { if (item.isDefault) batch.update(refDe(FUNNELS_PATH, item.id), { isDefault: false }); });
      batch.update(refDe(FUNNELS_PATH, f.id), { isDefault: true });
      return batch.commit();
    });
    if (ok) toast.success(`"${f.name}" agora é o funil padrão.`);
    return ok;
  };

  const excluirFunil = async (f) => {
    if (isSystemFunnel(f)) { toast.warning('Este funil é do sistema e não pode ser excluído.'); return false; }
    if (f.isDefault) { toast.warning('Não é possível excluir o funil padrão. Marque outro como padrão antes.'); return false; }
    // O funil padrão não chega aqui, então só conta quem tem o funnelId dele.
    let quantos;
    try {
      quantos = (await leadsWhere(db, 'funnelId', '==', f.id)).length;
    } catch (err) {
      console.error(err);
      toast.error('Não foi possível conferir os leads do funil. Tente de novo.');
      return false;
    }
    if (quantos > 0) {
      toast.warning(`O funil "${f.name}" tem ${daBase(quantos)}. Mova-os para outro funil antes de excluir.`);
      return false;
    }
    const etapas = etapasDe(f.id);
    const frase = etapas.length === 0 ? 'Não dá para desfazer.' : `${etapas.length === 1 ? 'A etapa dele sai' : `As ${etapas.length} etapas dele saem`} junto. Não dá para desfazer.`;
    if (!await confirmar({ titulo: `Excluir o funil ${f.name}?`, frase, botao: 'Excluir', grave: true })) return false;
    const ok = await gravar('Não foi possível excluir o funil.', () => {
      const batch = writeBatch(db);
      etapas.forEach((s) => batch.delete(refDe(STATUSES_PATH, s.id)));
      batch.delete(refDe(FUNNELS_PATH, f.id));
      return batch.commit();
    });
    if (ok) toast.success('Funil excluído.');
    return ok;
  };

  const ordenarFunis = async (de, para) => {
    if (de === para || !funis[de] || !funis[para]) return false;
    return gravar('Não foi possível salvar a nova ordem dos funis.', () => Promise.all(
      mudarDeLugar(funis, de, para).map((f, i) => setDoc(refDe(FUNNELS_PATH, f.id), { order: i }, { merge: true }))
    ));
  };

  // --- Etapas --------------------------------------------------------------

  const salvarEtapa = async (funil, etapa, { nome, cor }) => {
    const name = nome.trim();
    if (!name) { toast.warning('Informe o nome da etapa.'); return false; }
    const etapas = etapasDe(funil.id);
    const problema = stageNameProblem(etapas, name, etapa?.id);
    if (problema) { toast.warning(problema); return false; }
    if (etapa && isSystemStage(etapa)) {
      toast.warning(`A etapa "${etapa.name}" é uma fase fixa do sistema e não pode ser renomeada.`);
      return false;
    }
    return gravar('Não foi possível salvar a etapa.', async () => {
      if (!etapa) {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', STATUSES_PATH), { name, color: cor, order: etapas.length, funnelId: funil.id });
        toast.success('Etapa criada.');
        return;
      }
      await setDoc(refDe(STATUSES_PATH, etapa.id), { name, color: cor }, { merge: true });
      // O status do lead guarda o NOME da etapa. A renomeação só vale para os
      // leads deste funil (outro funil pode ter etapa com o mesmo nome).
      if (etapa.name !== name) {
        const usam = await lerNaEtapa(funil.id, etapa.name);
        if (usam.length > 0) {
          await commitOpsInChunks(db, usam.map((l) => ({ ref: refDe(LEADS_PATH, l.id), data: { status: name } })), 400);
          onLeadsChanged?.(); // a contagem de leads da etapa sai da lista da tela
        }
      }
      toast.success('Etapa atualizada.');
    });
  };

  const excluirEtapa = async (funil, s) => {
    if (isSystemStage(s)) { toast.warning(`A etapa "${s.name}" é uma fase fixa do sistema e não pode ser excluída.`); return false; }
    let quantos;
    try {
      quantos = (await lerNaEtapa(funil.id, s.name)).length;
    } catch (err) {
      console.error(err);
      toast.error('Não foi possível conferir os leads da etapa. Tente de novo.');
      return false;
    }
    if (quantos > 0) {
      toast.warning(`A etapa "${s.name}" tem ${daBase(quantos)}. Transfira-os para outra etapa antes de excluir.`);
      return false;
    }
    if (!await confirmar({ titulo: `Excluir a etapa ${s.name}?`, frase: 'Não dá para desfazer.', botao: 'Excluir', grave: true })) return false;
    const ok = await gravar('Não foi possível excluir a etapa.', () => deleteDoc(refDe(STATUSES_PATH, s.id)));
    if (ok) toast.success('Etapa excluída.');
    return ok;
  };

  const ordenarEtapas = async (funil, de, para) => {
    const etapas = etapasDe(funil.id);
    if (de === para || !etapas[de] || !etapas[para]) return false;
    // A etapa de entrada de Indicações fica na posição 0: soltar outra acima
    // dela reordena só o meio.
    const nova = pinEntryFirst(mudarDeLugar(etapas, de, para));
    return gravar('Não foi possível salvar a nova ordem das etapas.', () => Promise.all(
      nova.map((s, i) => setDoc(refDe(STATUSES_PATH, s.id), { order: i }, { merge: true }))
    ));
  };

  return { funis, etapasDe, leadsDe, leadsNaEtapa, saving, salvarFunil, tornarPadrao, excluirFunil, ordenarFunis, salvarEtapa, excluirEtapa, ordenarEtapas };
}
