import { useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { formDoBloco, patchDoBloco } from '../lib/equipe/ficha.js';
import { gravarBloco, gravarProfessor, renomearPessoa } from '../lib/equipe/equipeWrites.js';

const SUCESSO = { identidade: 'Identidade salva.', contato: 'Contato salvo.', trabalho: 'Trabalho salvo.', cadastro: 'Cadastro salvo.' };

// O bloco da ficha da equipe que está em edição, um por vez, e a gravação dele:
// só as chaves do bloco (patchDoBloco). `focar({ bloco, campo, editar })` diz à
// tela para onde o cursor vai. As duas telas usam (FichaDados, do Stronilead, e
// DadosDaPessoa, da STRONIX Gestão).
export function useFichaDados({ db, appUser, pessoa, professores, agora, onLeadsChanged, focar }) {
  const toast = useToast();
  const [aberto, setAberto] = useState(null); // { bloco, form, erro, campo }
  const [salvando, setSalvando] = useState(false);
  const autor = { id: appUser?.id ?? null, nome: appUser?.name ?? null };

  const abrir = (bloco, campo = null) => {
    setAberto({ bloco, form: formDoBloco(bloco, pessoa), erro: null, campo });
    focar?.({ bloco, campo });
  };
  const fechar = () => {
    const bloco = aberto?.bloco;
    setAberto(null);
    if (bloco) focar?.({ bloco, editar: true });
  };
  const set = (k, v) => setAberto((a) => ({ ...a, form: { ...a.form, [k]: v }, erro: null }));
  // Para o CEP, que responde depois: só mexe se o bloco ainda é o que perguntou.
  const setForm = (bloco) => (fn) => setAberto((a) => (a?.bloco === bloco ? { ...a, form: typeof fn === 'function' ? fn(a.form) : fn } : a));

  const salvar = async () => {
    const r = patchDoBloco(aberto.bloco, aberto.form, { pessoa, autor, agora, professores });
    if (r.erro) { setAberto((a) => ({ ...a, erro: r.erro, campo: r.campo })); focar?.({ bloco: aberto.bloco, campo: r.campo }); return; }
    setSalvando(true);
    let renomeando = false;
    try {
      if (aberto.bloco === 'identidade' || aberto.bloco === 'cadastro') {
        // Sempre: o renomearPessoa compara cada cópia e acerta o login ou o
        // professor que ficou com outro nome, inclusive depois de uma falha.
        const nome = r.ficha.nome;
        renomeando = Boolean((pessoa.user && pessoa.user.name !== nome) || (pessoa.professor && pessoa.professor.nome !== nome));
        if (await renomearPessoa(db, pessoa, nome)) onLeadsChanged?.();
      }
      await gravarBloco(db, pessoa, r.ficha, autor);
      if (r.professor && pessoa.professor) await gravarProfessor(db, pessoa.professor.id, r.professor);
      toast.success(SUCESSO[aberto.bloco]);
      fechar();
    } catch (e) {
      console.error('Erro ao salvar a ficha:', e?.code || e);
      // A troca de nome copia nos leads antes de gravar: se caiu no meio, eles podem ter mudado.
      if (renomeando) onLeadsChanged?.();
      setAberto((a) => ({ ...a, erro: 'Não deu para salvar. Tente de novo.', campo: null }));
      focar?.({ bloco: aberto.bloco, campo: null });
    } finally {
      setSalvando(false);
    }
  };

  return { aberto, salvando, abrir, fechar, set, setForm, salvar };
}
