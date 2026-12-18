// O "Link para pagar" de uma parcela em aberto (STRONIX Pay, etapa 1): o valor
// do link (a parcela mais a multa e os juros do dia), as formas (Pix e cartão à
// vista) e até quando vale. "Gerar link" pede o link ao servidor (ação
// pay-link-criar), que fala com o Pagar.me e grava o link na parcela. Com o
// link pronto, a janela mostra o endereço, o Copiar e o Enviar pelo WhatsApp ou
// pelo Stronizap (mensagem pronta, nunca enviada sozinha), e o Cancelar link.
// Quando o aluno paga, o aviso do Pagar.me dá a baixa sozinho (api/_pay.js).
import { useId, useRef, useState } from 'react';
import { Check, Copy, CreditCard, QrCode } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_ALERT } from '../components/dailygoal/popup/popupKit.js';
import { ConversarMenu } from '../components/profile/ConversarMenu.jsx';
import { BOTAO_CONTORNO, BOTAO_CONVERSAR } from '../views/financeiro/estilos.js';
import { fmtBRL } from '../lib/format.js';
import { cn } from '../lib/utils.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../lib/guardian.js';
import { hojeEmBrasilia, tituloLegivel } from '../lib/financeiro/titulos.js';
import { rotuloDaMulta, rotuloDosJuros } from '../lib/financeiro/acrescimo.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import {
  FORMAS_DO_LINK, FORMAS_PADRAO, diaDoExpiraEm, linkAtivo, mensagemDoLink, nomeNoLink, problemaDoLink, ultimoDiaDoLink, valorDoLink,
} from '../lib/pay/link.js';

const brl = (c) => fmtBRL((Number(c) || 0) / 100);
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

const FORMAS = [
  { id: FORMAS_DO_LINK.PIX, nome: 'Pix', nota: 'Cai na hora', Icone: QrCode },
  { id: FORMAS_DO_LINK.CARTAO, nome: 'Cartão à vista', nota: 'Crédito, 1 vez', Icone: CreditCard },
];

function Linha({ rotulo, valor, forte = false }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 text-[13px]', forte ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
      <span>{rotulo}</span>
      <span className={cn('num', forte && 'font-display text-[20px] font-bold')}>{valor}</span>
    </div>
  );
}

function FormaCartao({ forma, marcada, onToggle, ...rest }) {
  const { nome, nota, Icone } = forma;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={marcada}
      onClick={onToggle}
      {...rest}
      className={cn(
        'flex min-h-[60px] flex-1 items-center gap-2.5 rounded-xl border px-3 text-left transition outline-none focus-visible:anel-foco',
        marcada ? 'border-brand-600 bg-brand-50 dark:border-brand-500 dark:bg-brand-600/15' : 'border-border bg-card hover:border-brand-200 dark:hover:border-brand-500/45'
      )}
    >
      <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', marcada ? 'bg-brand-600 text-white' : 'bg-muted text-muted-foreground')}>
        <Icone size={16} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold leading-tight text-foreground">{nome}</span>
        <span className="block text-[12px] leading-tight text-muted-foreground">{nota}</span>
      </span>
      <span aria-hidden="true" className={cn('grid size-5 shrink-0 place-items-center rounded-md border', marcada ? 'border-brand-600 bg-brand-600 text-white' : 'border-border')}>
        {marcada && <Check size={13} strokeWidth={3} />}
      </span>
    </button>
  );
}

// `titulo` é a parcela lida da tela (com o `pagamentoLink`, se tiver). `config`
// é a configuração de Configurações → Financeiro (multa, juros, tolerância).
export function LinkPagamentoModal({ lead, appUser, titulo, contrato, config = null, onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const [formas, setFormas] = useState([...FORMAS_PADRAO]);
  // O link pronto: o que a parcela já tem (ativo) ou o que o servidor acabou de devolver.
  const [link, setLink] = useState(() => (linkAtivo(titulo?.pagamentoLink, hoje) ? titulo.pagamentoLink : null));
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState(false);
  const enviando = useRef(false);
  const formasId = useId();
  const plano = contrato?.planName || null;
  const nome = titulo?.contratoId ? tituloLegivel(titulo.rotulo) : titulo?.descricao || 'Avulsa';
  const valor = valorDoLink({ titulo, hoje, config });
  const ultimoDia = ultimoDiaDoLink({ vencimento: titulo?.vencimento, hoje });
  const problema = link ? '' : problemaDoLink({ titulo, formas });
  const contato = contactOf(lead);
  const teste = (link?.ambiente || appUser?.tenantPay?.ambiente) === 'teste';

  const pedir = async (acao, extra) => {
    if (enviando.current) return null;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      return await chamarPay(acao, extra);
    } catch (e) {
      setErro(e?.message || 'Não deu para falar com o Pagar.me. Tente de novo.');
      return null;
    } finally {
      enviando.current = false;
      setBusy(false);
    }
  };

  const gerar = async () => {
    if (problema) return;
    const r = await pedir('pay-link-criar', { tituloId: titulo.id, formas });
    if (r?.link) {
      setLink(r.link);
      toast.success('Link criado. Mande para o aluno.');
    }
  };

  const cancelarLink = async () => {
    const r = await pedir('pay-link-cancelar', { tituloIds: [titulo.id], motivo: 'equipe' });
    if (r) {
      toast.success('Link cancelado.');
      onDone?.();
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast.warning('Não deu para copiar. Selecione o link e copie.');
    }
  };

  const mensagem = link ? mensagemDoLink({
    primeiroNome: firstName(contato.name),
    nome: nomeNoLink(titulo, null),
    valorCentavos: link.valorCentavos,
    url: link.url,
    ultimoDia: diaDoExpiraEm(link.expiraEm),
  }) : '';
  const abrir = (href) => {
    if (!href) { toast.warning(lead?.name ? `${lead.name} está sem WhatsApp cadastrado.` : 'Cliente sem WhatsApp cadastrado.'); return; }
    window.open(href, '_blank', 'noopener,noreferrer');
  };

  return (
    <PopupShell
      title="Link para pagar"
      lead={lead}
      context={[plano, `${nome}, ${brl(titulo?.valorCentavos)}`].filter(Boolean).join(' · ')}
      chip={teste ? { text: 'Teste', muted: true } : null}
      busy={busy}
      onClose={onClose}
      hint={problema}
      actions={link ? (
        <>
          <PopupButton kind="ghost" onClick={cancelarLink} disabled={busy} className="text-rose-700 hover:text-rose-800 dark:text-rose-300">
            {busy ? 'Cancelando...' : 'Cancelar link'}
          </PopupButton>
          <PopupButton onClick={() => onDone?.()} disabled={busy}>Pronto</PopupButton>
        </>
      ) : (
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Cancelar</PopupButton>
          <PopupButton onClick={gerar} disabled={busy || Boolean(problema)}>{busy ? 'Gerando...' : 'Gerar link'}</PopupButton>
        </>
      )}
    >
      {!link && (
        <>
          <div className="grid gap-1.5 rounded-[14px] border border-border px-3.5 py-3">
            {valor.multaCentavos + valor.jurosCentavos > 0 && (
              <>
                <Linha rotulo="Parcela" valor={brl(valor.principalCentavos)} />
                {valor.multaCentavos > 0 && <Linha rotulo={rotuloDaMulta(config)} valor={brl(valor.multaCentavos)} />}
                {valor.jurosCentavos > 0 && <Linha rotulo={rotuloDosJuros(config)} valor={brl(valor.jurosCentavos)} />}
                <div className="my-0.5 border-t border-border" />
              </>
            )}
            <Linha rotulo="Valor do link" valor={brl(valor.valorCentavos)} forte />
          </div>
          <div>
            <PopupLabel id={formasId}>O aluno paga com</PopupLabel>
            <div role="group" aria-labelledby={formasId} className="flex gap-2">
              {FORMAS.map((f, i) => (
                <FormaCartao
                  key={f.id}
                  forma={f}
                  marcada={formas.includes(f.id)}
                  {...(i === 0 ? { 'data-autofocus': '' } : {})}
                  onToggle={() => { setErro(''); setFormas((a) => (a.includes(f.id) ? a.filter((x) => x !== f.id) : [...a, f.id])); }}
                />
              ))}
            </div>
          </div>
          <PopupNote>
            O link vale até <b className="num">{ddmm(ultimoDia)}</b>{ultimoDia === titulo?.vencimento ? ', o vencimento da parcela' : ''}. Quando o aluno pagar, a parcela fica paga sozinha, com comprovante.
          </PopupNote>
        </>
      )}
      {link && (
        <>
          <div className="rounded-[14px] border border-brand-200 bg-brand-50/60 px-3.5 py-3 dark:border-brand-500/35 dark:bg-brand-600/10">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[12.5px] font-semibold text-brand-700 dark:text-[#9FBCFF]">Link pronto</span>
              <span className="num font-display text-[20px] font-bold">{brl(link.valorCentavos)}</span>
            </div>
            <p className="mt-1.5 truncate font-mono text-[12.5px] text-foreground" title={link.url}>{link.url}</p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {(link.formas || FORMAS_PADRAO).map((f) => (f === 'pix' ? 'Pix' : 'cartão à vista')).join(' ou ')} · vale até <span className="num">{ddmm(diaDoExpiraEm(link.expiraEm))}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ConversarMenu
              rotulo="Enviar"
              triggerClassName={cn(BOTAO_CONVERSAR, 'h-11')}
              contentClassName="z-[220]"
              triggerProps={{ 'data-autofocus': '' }}
              onWhatsapp={() => abrir(whatsappHref(contato.phone, mensagem))}
              onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, mensagem)) : null}
            />
            <button type="button" onClick={copiar} className={cn(BOTAO_CONTORNO, 'h-11')}>
              {copiado ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copiado ? 'Copiado' : 'Copiar link'}
            </button>
          </div>
          <p className="text-[12.5px] leading-snug text-muted-foreground">Quando o aluno pagar, a parcela fica paga sozinha, com comprovante, no nome do Pagar.me.</p>
        </>
      )}
      {erro && <p role="alert" className={POPUP_ALERT}>{erro}</p>}
    </PopupShell>
  );
}
