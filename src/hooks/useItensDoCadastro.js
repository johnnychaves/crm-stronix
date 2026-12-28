// Criar, renomear e excluir nas listas do cadastro (lib/itensDoCadastro.js).
// A mesma gravação nas Configurações do Stronilead e da Gestão: cada tela só
// diz como pergunta antes de excluir (`confirmar`, que devolve sim ou não).
import { useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { commitOpsInChunks } from '../lib/funnels.js';
import { oItem, problemaDoNome, quantosUsam, textoDoFeito } from '../lib/itensDoCadastro.js';
import { leadsWhere } from '../lib/settingsLeads.js';
import { useToast } from '../contexts/ToastContext.jsx';

export function useItensDoCadastro({ db, confirmar, onLeadsChanged }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const gravando = useRef(false);
  const lista = (cfg) => collection(db, 'artifacts', appId, 'public', 'data', cfg.path);

  // `campos` são os outros campos do item (cor, observação, endereço).
  const salvar = async (cfg, itens, { id = null, nome, campos = {} }) => {
    if (gravando.current) return false;
    const problema = problemaDoNome(cfg, itens, nome, id);
    if (problema) { toast.warning(problema); return false; }
    const name = nome.trim();
    gravando.current = true;
    setSaving(true);
    try {
      if (id) {
        const antes = (itens || []).find((r) => r.id === id);
        await setDoc(doc(lista(cfg), id), { name, ...campos, updatedAt: serverTimestamp() }, { merge: true });
        if (antes && antes.name !== name) {
          // Lidos na hora: a lista da tela é uma foto da abertura.
          const usam = await leadsWhere(db, cfg.leadField, cfg.leadOp, antes.name);
          if (usam.length > 0) {
            await commitOpsInChunks(db, usam.map((l) => ({
              ref: doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, l.id),
              data: cfg.troca(l, antes.name, name),
            })), 400);
            onLeadsChanged?.(); // a contagem de quem usa sai da lista da tela
          }
        }
        toast.success(textoDoFeito.mudado(cfg));
      } else {
        await addDoc(lista(cfg), {
          name, ...campos, ...(cfg.ordenada ? { order: (itens || []).length } : {}),
          createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
        toast.success(textoDoFeito.criado(cfg));
      }
      return true;
    } catch (err) {
      console.error(err);
      toast.error(`Não foi possível salvar ${oItem(cfg)}.`);
      return false;
    } finally {
      gravando.current = false;
      setSaving(false);
    }
  };

  const excluir = async (cfg, item) => {
    let usam;
    try {
      usam = quantosUsam(cfg, item.name, await leadsWhere(db, cfg.leadField, cfg.leadOp, item.name));
    } catch (err) {
      console.error(err);
      toast.error(`Não foi possível conferir se ${oItem(cfg)} está em uso. Tente de novo.`);
      return false;
    }
    if (usam > 0) {
      toast.warning(`"${item.name}" está em uso por ${usam} ${usam === 1 ? 'pessoa' : 'pessoas'}. Não é possível excluir.`);
      return false;
    }
    if (!await confirmar({ titulo: `Excluir ${item.name}?`, frase: cfg.aoExcluir || 'Ninguém usa. Não dá para desfazer.', botao: 'Excluir', grave: true })) return false;
    try {
      await deleteDoc(doc(lista(cfg), item.id));
    } catch (err) {
      console.error(err);
      toast.error(`Não foi possível excluir ${oItem(cfg)}.`);
      return false;
    }
    toast.success(textoDoFeito.excluido(cfg));
    return true;
  };

  return { salvar, excluir, saving };
}
