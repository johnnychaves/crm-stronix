// Conexões → STRONIX Pay: liga o pagamento pela Stripe (api/_pay.js). A chave
// mora só na Vercel (PAY_STRIPE_SECRET_KEY) e nunca aparece aqui; a tela só diz
// se ela existe e se é de teste. O Ligar cria sozinho o aviso de pagamento na
// Stripe. Ligar e desligar valem no próximo login.
import { useEffect, useState } from 'react';
import { Switch } from '../../../components/gestao/switch.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { chamarPay } from '../../../lib/pay/chamarPay.js';
import { useConfirmar } from '../confirmar.jsx';
import { CHAVE_DA_PAGINA } from '../estilos.js';
import { AoLadoDoTitulo, Aviso, Bloco, Linha } from '../pecas.jsx';
import { Situacao, Valor } from './conexoes.jsx';

export function PayPagina() {
  const toast = useToast();
  const { confirmar, pergunta } = useConfirmar();
  const [sit, setSit] = useState(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [vez, setVez] = useState(0);

  useEffect(() => {
    let vivo = true;
    chamarPay('pay-situacao')
      .then((s) => { if (vivo) { setSit(s); setErro(''); } })
      .catch((err) => { if (vivo) setErro(err.message); });
    return () => { vivo = false; };
  }, [vez]);

  const mudar = async (ligar) => {
    if (!ligar && !await confirmar({ titulo: 'Desligar o STRONIX Pay?', frase: 'Ninguém gera link novo nem cobra no cartão cadastrado até você ligar de novo.', botao: 'Desligar', grave: true })) return;
    setOcupado(true);
    try {
      await chamarPay(ligar ? 'pay-ligar' : 'pay-desligar');
      toast.success(ligar ? 'STRONIX Pay ligado.' : 'STRONIX Pay desligado.');
      setVez((v) => v + 1);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setOcupado(false);
    }
  };

  if (erro) return <p role="alert" className="mt-8 text-[15px] text-muted-foreground">{erro}</p>;
  if (!sit) return <p role="status" className="mt-8 text-[15px] text-muted-foreground">Carregando…</p>;

  const teste = sit.ambiente === 'teste';
  return (
    <>
      <AoLadoDoTitulo>
        <Switch aria-label="STRONIX Pay" className={CHAVE_DA_PAGINA} checked={Boolean(sit.ligado)} disabled={ocupado || (!sit.ligado && !sit.chave)} onCheckedChange={mudar} />
      </AoLadoDoTitulo>
      <Bloco ajuda="O aluno paga no Pix ou no cartão, e a parcela fica paga sozinha. Quem já está com o sistema aberto vê a mudança quando entrar de novo.">
        <Situacao tom={sit.ligado ? 'bom' : 'neutro'}>{sit.ligado ? 'Ligado' : 'Desligado'}</Situacao>
        <Linha
          nome="Chave da Stripe"
          ajuda={sit.chave ? null : 'Na Stripe, em Desenvolvedores, Chaves de API, copie a chave secreta. Ponha na Vercel, no projeto crm-stronix, com o nome PAY_STRIPE_SECRET_KEY. Nunca mande a chave por mensagem.'}
        >
          {sit.chave ? <Valor>Cadastrada</Valor> : <Aviso>Falta pôr</Aviso>}
        </Linha>
        <Linha nome="Dinheiro" ajuda={teste ? 'Nenhum pagamento é de verdade.' : null}>
          {teste ? <Aviso>Modo de teste</Aviso> : <Valor>{sit.ambiente === 'producao' ? 'De verdade' : 'Sem chave'}</Valor>}
        </Linha>
        <Linha nome="Aviso de pagamento" ajuda="É por ele que a parcela fica paga sozinha. O ligar já cadastra na Stripe.">
          <Valor>{sit.aviso ? 'Cadastrado' : 'Ainda não'}</Valor>
        </Linha>
      </Bloco>
      {pergunta}
    </>
  );
}
