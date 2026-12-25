// A conta da Stripe na tela do STRONIX Pay (api/_payConta.js): lida quando uma
// das abas do gestor abre, uma vez por mês escolhido, e de novo no Atualizar.
// Não é ao vivo: a Stripe não avisa o navegador. `ativo` junta a aba aberta e o
// portão de ociosidade; com ele fechado, fica o que já veio.
import { useCallback, useEffect, useRef, useState } from 'react';
import { chamarPay } from '../lib/pay/chamarPay.js';

const VAZIA = Object.freeze({ conta: null, erro: null });

export function useContaDoPay({ mes, ativo }) {
  const [meses, setMeses] = useState({});
  const [pedido, setPedido] = useState({ mes: null, n: 0 });
  const n = pedido.mes === mes ? pedido.n : 0;
  const lido = meses[mes];
  const falta = ativo && (!lido || lido.n !== n);
  useEffect(() => {
    if (!falta) return undefined;
    let vivo = true;
    // O Atualizar que falha mantém na tela o que já tinha vindo.
    chamarPay('pay-conta', { mes })
      .then((conta) => { if (vivo) setMeses((m) => ({ ...m, [mes]: { n, conta, erro: null } })); })
      .catch((e) => { if (vivo) setMeses((m) => ({ ...m, [mes]: { n, conta: m[mes]?.conta ?? null, erro: e.message } })); });
    return () => { vivo = false; };
  }, [falta, mes, n]);
  const atualizar = useCallback(() => setPedido((p) => ({ mes, n: (p.mes === mes ? p.n : 0) + 1 })), [mes]);
  const { conta, erro } = lido || VAZIA;
  return { conta, erro, carregando: falta, atualizar };
}

// O que tem dentro de um repasse, lido no clique e guardado: o repasse que saiu
// não muda mais.
export function useDentroDoRepasse() {
  const [repasses, setRepasses] = useState({});
  const pedindo = useRef(new Set());
  const abrir = useCallback((id) => {
    if (pedindo.current.has(id)) return;
    pedindo.current.add(id);
    chamarPay('pay-conta-repasse', { repasseId: id })
      .then((r) => setRepasses((m) => ({ ...m, [id]: { itens: r.itens, cortado: r.cortado, erro: null } })))
      .catch((e) => { pedindo.current.delete(id); setRepasses((m) => ({ ...m, [id]: { itens: null, cortado: false, erro: e.message } })); });
  }, []);
  return { repasses, abrir };
}
