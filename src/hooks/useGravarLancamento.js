import { useCallback, useEffect, useRef, useState } from 'react';
import { useLatestRef } from './useLatestRef.js';

// A gravação da gaveta de lançamento (LancarContratoGaveta), com o mesmo contrato do
// ContractModal: uma gravação por vez (a trava é um ref, e não só o estado, para o duplo
// clique não passar), a falha que vira aviso no rodapé, e o `onDone({ stale })`.
// Com a internet fora o commit fica pendente, e o X é a saída: a gaveta fechada por ele pode
// ser reaberta antes de o commit resolver, e o onDone do primeiro fecharia a segunda. Quem
// fecha é o chamador, então o hook diz a ele se a gaveta já saiu da tela (`stale`). O
// `mountedRef` funciona no StrictMode: o efeito religa depois do cleanup simulado.
export function useGravarLancamento({ onDone, toast }) {
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const onDoneRef = useLatestRef(onDone);
  const enviandoRef = useRef(false);
  const [enviando, setEnviando] = useState(false);
  // O formulário (texto) de quando a gravação falhou: o aviso vale até a pessoa mexer em algo.
  const [erroEm, setErroEm] = useState(null);
  // A venda gravada pelo "Receber agora": o recebimento toma o lugar da gaveta.
  const [recebimento, setRecebimento] = useState(null);
  // O plano com recorrência: a janela do cartão do aluno toma o lugar da gaveta.
  const [cartao, setCartao] = useState(null);

  const terminar = useCallback(() => onDoneRef.current?.({ stale: !mountedRef.current }), [onDoneRef]);

  // Primeiro `iniciar()`, que devolve false se já há uma gravação (a trava é o ref, então o
  // duplo clique não passa); depois `concluir(promessa, ...)`, com a promessa do
  // commitMatricula, que devolve os títulos com o id. `descongelar` solta o que o chamador
  // segurou enquanto grava, se a gravação falha. `contrato` é o que o recebimento precisa
  // saber do contrato. O commit é chamado pelo chamador, e não por um callback daqui, para os
  // dados dele não irem por dentro de uma função passada ao hook.
  const iniciar = () => {
    if (enviandoRef.current) return false;
    enviandoRef.current = true;
    setEnviando(true);
    setErroEm(null);
    return true;
  };
  const concluir = async (promessa, { receber = false, pedirCartao = false, chaveForm, descongelar, sucesso, contrato }) => {
    try {
      const gravado = await promessa;
      toast.success(sucesso);
      const titulos = gravado?.titulos || [];
      if (pedirCartao && mountedRef.current && gravado?.contractId && titulos.length) {
        setCartao({ contratoId: gravado.contractId, titulos });
        return;
      }
      const primeiro = receber && mountedRef.current ? titulos.find((t) => t.ordem === 0) || titulos[0] : null;
      if (primeiro) {
        setRecebimento({ titulo: primeiro, titulos, contrato });
        return;
      }
      terminar();
    } catch (e) {
      console.error('Erro ao registrar contrato:', e);
      toast.error('Não foi possível salvar. Tente novamente.');
      setErroEm(chaveForm);
      descongelar();
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const limparErro = () => setErroEm(null);

  return { enviando, erroEm, recebimento, cartao, iniciar, concluir, terminar, limparErro };
}
