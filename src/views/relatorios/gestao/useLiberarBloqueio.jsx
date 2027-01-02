// O Liberar dos Clientes bloqueados: por alguns dias, com motivo, ou o que veio
// da Next Fit; e o Bloquear de novo de quem está liberado. É de quem recebe e
// atende leads, a mesma trava da ficha.
import { useState } from 'react';
import { Button } from '../../../components/gestao/button.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { ACTIONS, can, isSeller } from '../../../lib/acesso.js';
import { bloquearDeNovo } from '../../../lib/bloqueioInadimplenciaWrites.js';
import { hojeEmBrasilia } from '../../../lib/faltosos/dias.js';
import { LiberarBloqueioModal } from '../../../modals/LiberarBloqueioModal.jsx';
import { LiberarNextFitModal } from '../../../modals/LiberarNextFitModal.jsx';

export function useLiberarBloqueio({ db, appUser, agora, regiaoRef }) {
  const toast = useToast();
  const [aberto, setAberto] = useState(null);
  // A linha de quem foi liberado sai da lista com o botão: o foco vai à lista.
  const focarLista = () => setTimeout(() => regiaoRef.current?.focus(), 0);
  const fechar = (gravou) => { setAberto(null); if (gravou) focarLista(); };
  const voltarABloquear = async (lead) => {
    try {
      await bloquearDeNovo({ db, lead, appUser });
      toast.success('O bloqueio voltou a valer.');
      focarLista();
    } catch (e) {
      if (e?.code !== 'ja-bloqueado') console.error('Erro ao bloquear de novo:', e?.code);
      toast.error(e?.code === 'ja-bloqueado' ? e.message : 'Não foi possível bloquear. Tente de novo.');
    }
  };
  const botao = (l, texto, nome, fazer) => <Button key={nome} variant="secondary" aria-label={`${nome} ${l.name || 'cliente'}`} onClick={fazer}>{texto}</Button>;
  const pode = can(appUser, ACTIONS.FIN_RECEBER) && isSeller(appUser);
  const acoesDe = pode ? (l) => {
    if (l.solto) return botao(l, 'Bloquear', 'Bloquear de novo', () => voltarABloquear(l.devendo.lead));
    const deve = l.motivos.includes('inadimplencia');
    const botoes = [
      deve && botao(l, 'Liberar', 'Liberar por alguns dias', () => setAberto({ tipo: 'dias', l })),
      l.naNextFit && botao(l, deve ? 'Da Next Fit' : 'Liberar', 'Liberar da Next Fit', () => setAberto({ tipo: 'nextfit', l })),
    ].filter(Boolean);
    return botoes.length ? botoes : null;
  } : null;
  const janela = aberto?.tipo === 'dias'
    ? <LiberarBloqueioModal db={db} lead={aberto.l.devendo.lead} appUser={appUser} bloqueio={aberto.l.devendo.bloqueio} hoje={hojeEmBrasilia(agora)} onClose={fechar} />
    : aberto?.tipo === 'nextfit'
      ? <LiberarNextFitModal db={db} lead={aberto.l.naNextFit} appUser={appUser} context="Veio bloqueado da Next Fit" onClose={fechar} />
      : null;
  return { acoesDe, janela };
}
