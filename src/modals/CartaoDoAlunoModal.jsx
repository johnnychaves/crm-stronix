// A janela do cartão do aluno (STRONIX Pay, plano com recorrência): o QR Code e
// o link da página em que ele mesmo cadastra ou troca o cartão. Ninguém da
// equipe digita o número. Abre no fim da venda e pela ficha. Quando o cartão
// entra, o contrato muda no banco e a janela mostra o resultado sozinha.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ShieldCheck } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { PopupButton, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_ALERT } from '../components/dailygoal/popup/popupKit.js';
import { ConversarMenu } from '../components/profile/ConversarMenu.jsx';
import { BOTAO_CONTORNO, BOTAO_CONVERSAR } from '../views/financeiro/estilos.js';
import { cn } from '../lib/utils.js';
import { fmtBRL } from '../lib/format.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../lib/guardian.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { matrizDoQr } from '../lib/qrPng.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import { cartaoTexto, parcelaDoCadastro } from '../lib/pay/recorrencia.js';

const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

function Qr({ texto }) {
  const desenho = useMemo(() => {
    const matriz = matrizDoQr(texto);
    return { n: matriz.length, d: matriz.map((linha, y) => [...linha].map((c, x) => (c ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('') };
  }, [texto]);
  return (
    <svg viewBox={`0 0 ${desenho.n} ${desenho.n}`} className="size-[208px] max-w-full rounded-2xl bg-white" shapeRendering="crispEdges" role="img" aria-label="QR Code do link do cartão">
      <path d={desenho.d} fill="#0b1020" />
    </svg>
  );
}

const Linha = ({ rotulo, valor }) => (
  <div className="flex items-baseline justify-between gap-3 px-3.5 py-2.5 text-[13.5px]">
    <dt className="text-muted-foreground">{rotulo}</dt><dd className="num text-right font-semibold">{valor}</dd>
  </div>
);

// `titulos` são as parcelas do contrato como a tela as conhece (as da venda ou
// as da ficha, ao vivo).
export function CartaoDoAlunoModal({ lead, appUser, contratoId, titulos = [], plano = '', onClose }) {
  const toast = useToast();
  const { contratos } = useGeneralConfig();
  const contrato = (contratos || []).find((c) => c.id === contratoId) || null;
  const rec = contrato?.recorrencia || null;
  const [link, setLink] = useState(null);
  const [erro, setErro] = useState('');
  const [vez, setVez] = useState(0);
  const [copiado, setCopiado] = useState(false);
  // A cobrança do cadastro, contada antes de a parcela virar paga na tela.
  const [cobrada] = useState(() => parcelaDoCadastro({ contratoId, titulos: titulos.map((t) => ({ status: 'aberto', ...t, contratoId })), hoje: hojeEmBrasilia(new Date()), temCartao: Boolean(rec?.cartaoId) }));
  const pedido = useRef(-1);

  // Uma chamada por tentativa: o StrictMode monta duas vezes em desenvolvimento.
  useEffect(() => {
    if (pedido.current === vez) return;
    pedido.current = vez;
    chamarPay('pay-cartao-link', { contratoId })
      .then((r) => setLink(r.link))
      .catch((e) => setErro(e?.message || 'Não deu para criar o link do cartão. Tente de novo.'));
  }, [contratoId, vez]);
  const tentarDeNovo = () => { setErro(''); setVez((n) => n + 1); };

  const feito = Boolean(link && rec?.cartaoId === link.id);
  const contato = contactOf(lead);
  const nome = firstName(contato.name) || 'o aluno';
  const teste = (rec?.ambiente || appUser?.tenantPay?.ambiente) === 'teste';

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast.warning('Não deu para copiar. Mande pelo WhatsApp.');
    }
  };
  const abrir = (href) => {
    if (!href) { toast.warning(lead?.name ? `${lead.name} está sem WhatsApp cadastrado.` : 'Cliente sem WhatsApp cadastrado.'); return; }
    window.open(href, '_blank', 'noopener,noreferrer');
  };

  return (
    <PopupShell
      title={feito ? 'Cartão cadastrado' : rec?.cartaoId ? 'Trocar o cartão' : 'Cadastrar o cartão'}
      lead={lead}
      context={plano || contrato?.planName || null}
      chip={teste ? { text: 'Teste', muted: true } : null}
      onClose={onClose}
      actions={feito
        ? <PopupButton onClick={onClose}>Concluir</PopupButton>
        : <PopupButton kind="ghost" onClick={onClose}>Fechar</PopupButton>}
    >
      {feito ? (
        <div role="status" className="grid gap-4">
          <div className="flex flex-col items-center text-center">
            <span className="grid size-[64px] place-items-center rounded-full bg-emerald-600 text-white animate-in zoom-in-75 fade-in-0"><Check size={32} strokeWidth={3} aria-hidden="true" /></span>
            <p className="mt-3 text-[16px] font-semibold">{cobrada ? 'Cobrança aprovada' : 'Pronto para as próximas cobranças'}</p>
            {cobrada && <p className="num font-display text-[28px] font-bold tracking-tight">{fmtBRL(cobrada.valorCentavos / 100)}</p>}
          </div>
          <dl className="divide-y divide-border rounded-xl border border-border">
            <Linha rotulo="Cartão" valor={cartaoTexto(rec.cartao)} />
            {rec.cartao?.titular && <Linha rotulo="Em nome de" valor={rec.cartao.titular} />}
          </dl>
        </div>
      ) : link ? (
        <>
          <div className="flex flex-col items-center rounded-2xl bg-muted/60 px-4 py-5 text-center">
            <Qr texto={link.url} />
            <p className="mt-3.5 text-[15px] font-semibold">Peça para {nome} apontar a câmera</p>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">O cartão é cadastrado no celular de quem paga.</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <ConversarMenu
              rotulo="Enviar o link"
              triggerClassName={cn(BOTAO_CONVERSAR, 'h-11 w-full justify-center')}
              contentClassName="z-[220]"
              triggerProps={{ 'data-autofocus': '' }}
              onWhatsapp={() => abrir(whatsappHref(contato.phone, link.mensagem))}
              onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, link.mensagem)) : null}
            />
            <button type="button" onClick={copiar} className={cn(BOTAO_CONTORNO, 'h-11 justify-center')}>
              {copiado ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copiado ? 'Copiado' : 'Copiar link'}
            </button>
          </div>
          <div className="grid gap-2">
            <p role="status" className="flex items-center gap-2 text-[13px] font-medium"><span aria-hidden="true" className="size-2 rounded-full bg-amber-500" />Esperando o cartão. Esta janela muda sozinha.</p>
            <p className="flex items-start gap-2 text-[12.5px] leading-snug text-muted-foreground">
              <ShieldCheck size={15} aria-hidden="true" className="mt-px shrink-0" />
              <span>O link vale até <span className="num">{ddmm(link.ate)}</span>. Pode fechar: a ficha avisa enquanto faltar o cartão.</span>
            </p>
          </div>
        </>
      ) : erro ? (
        <div className="grid gap-3">
          <p role="alert" className={POPUP_ALERT}>{erro} A venda já está gravada.</p>
          <button type="button" onClick={tentarDeNovo} className={cn(BOTAO_CONTORNO, 'h-11 justify-center')}>Tentar de novo</button>
        </div>
      ) : (
        <div className="grid h-[330px] place-items-center rounded-2xl bg-muted/60">
          <p role="status" className="text-[13.5px] text-muted-foreground">Criando o link do cartão…</p>
        </div>
      )}
    </PopupShell>
  );
}
