// A janela do cartão do aluno (STRONIX Pay, plano com recorrência): o QR Code e
// o link da página em que ele mesmo cadastra ou troca o cartão. Ninguém da
// equipe digita o número. Abre no fim da venda e pela ficha. Quando o cartão
// entra, o contrato muda no banco e a janela mostra o resultado sozinha.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CreditCard, MessageCircle, RotateCw } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { Button } from '../components/gestao/button.jsx';
import { fmtBRL } from '../lib/format.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../lib/guardian.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { matrizDoQr } from '../lib/qrPng.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import { cartaoTexto, parcelaDoCadastro } from '../lib/pay/recorrencia.js';
import { Aviso, Grupo, JanelaDaFicha, Linha } from '../views/ficha/JanelaDaFicha.jsx';

const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

function Qr({ texto }) {
  const desenho = useMemo(() => {
    const matriz = matrizDoQr(texto);
    return { n: matriz.length, d: matriz.map((linha, y) => [...linha].map((c, x) => (c ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('') };
  }, [texto]);
  return (
    <svg viewBox={`0 0 ${desenho.n} ${desenho.n}`} className="size-[208px] max-w-full rounded-[18px] bg-white text-black" shapeRendering="crispEdges" role="img" aria-label="QR Code do link do cartão">
      <path d={desenho.d} fill="currentColor" />
    </svg>
  );
}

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

  const pelaConversa = (link && appUser?.tenantZap) || null;
  const botao = feito ? 'Concluir' : link ? 'Mandar pelo WhatsApp' : erro ? 'Tentar de novo' : null;
  const agir = () => {
    if (feito) onClose();
    else if (link) abrir(whatsappHref(contato.phone, link.mensagem));
    else tentarDeNovo();
  };

  return (
    <JanelaDaFicha
      titulo={feito ? 'Cartão cadastrado' : rec?.cartaoId ? 'Trocar o cartão' : 'Cadastrar o cartão'}
      sub={[lead?.name, plano || contrato?.planName, teste && 'modo de teste'].filter(Boolean).join(', ')}
      assunto={feito ? 'tranquilo' : 'azul'}
      Icone={CreditCard}
      botao={botao}
      segundo={link && !feito ? { texto: copiado ? 'Copiado' : 'Copiar o link', onClick: copiar } : null}
      voltar={feito ? null : 'Fechar'}
      acima
      onConfirmar={agir}
      onFechar={onClose}
    >
      {feito ? (
        <div role="status" className="grid gap-5">
          <div className="flex flex-col items-center text-center" data-assunto="tranquilo">
            <span className="grid size-16 place-items-center rounded-full bg-tinta-forte text-assunto-texto animate-in zoom-in-75 fade-in-0"><Check className="size-8" strokeWidth={2.6} aria-hidden="true" /></span>
            <p className="mt-3 text-[16px] font-semibold">{cobrada ? 'Cobrança aprovada' : 'Pronto para as próximas cobranças'}</p>
            {cobrada && <p className="text-[28px] font-semibold tracking-tight tabular-nums">{fmtBRL(cobrada.valorCentavos / 100)}</p>}
          </div>
          <Grupo>
            <Linha nome="Cartão"><span className="font-semibold tabular-nums">{cartaoTexto(rec.cartao)}</span></Linha>
            {rec.cartao?.titular && <Linha nome="Em nome de"><span className="font-semibold">{rec.cartao.titular}</span></Linha>}
          </Grupo>
        </div>
      ) : link ? (
        <>
          <div className="flex flex-col items-center rounded-[20px] bg-muted px-4 py-5 text-center">
            <Qr texto={link.url} />
            <p className="mt-3.5 text-[16px] font-semibold">Peça para {nome} apontar a câmera</p>
            <p className="mt-0.5 text-[14px] leading-5 text-muted-foreground">O cartão é cadastrado no celular de quem paga, na página segura do banco. Ninguém da academia vê o número.</p>
          </div>
          <Grupo>
            {cobrada && <Linha nome="Cobra ao cadastrar"><span className="font-semibold tabular-nums">{fmtBRL(cobrada.valorCentavos / 100)}</span></Linha>}
            <Linha nome="O link vale até"><span className="font-semibold tabular-nums">{ddmm(link.ate)}</span></Linha>
          </Grupo>
          <p role="status" data-assunto="atencao" className="flex items-start gap-2 px-1 text-[14px] leading-5 text-muted-foreground">
            <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-assunto" />
            Esperando o cartão. Esta janela muda sozinha, e pode fechar: a ficha avisa enquanto ele faltar.
          </p>
          {pelaConversa && (
            <Button variant="ghost" size="lg" className="self-start text-marca-texto" onClick={() => abrir(stronizapHref(contato.phone, link.mensagem))}>
              <MessageCircle aria-hidden="true" /> Mandar pelo Stronizap
            </Button>
          )}
        </>
      ) : erro ? (
        <div role="alert"><Aviso assunto="grave" titulo="O link não foi criado">{erro} A venda já está gravada.</Aviso></div>
      ) : (
        <div className="grid h-[330px] place-items-center rounded-[20px] bg-muted">
          <p role="status" className="flex items-center gap-2 text-[14px] text-muted-foreground"><RotateCw aria-hidden="true" className="size-4 animate-spin" /> Criando o link do cartão…</p>
        </div>
      )}
    </JanelaDaFicha>
  );
}
