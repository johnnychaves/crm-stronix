// O "Link para pagar" de uma parcela em aberto (STRONIX Pay, etapa 1): o valor
// do link (a parcela mais a multa e os juros do dia), as formas (Pix e cartão à
// vista) e até quando vale. "Criar o link" pede o link ao servidor (ação
// pay-link-criar), que fala com a Stripe e grava o link na parcela. Com o
// link pronto, a janela mostra o endereço, o Copiar e o Enviar pelo WhatsApp ou
// pelo Stronizap (mensagem pronta, nunca enviada sozinha), e o Cancelar o link.
// Quando o aluno paga, o aviso da Stripe dá a baixa sozinho (api/_pay.js).
import { useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, Link2, MessageCircle } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { StronizapMark } from '../components/brand/StronizapMark.jsx';
import { Button } from '../components/gestao/button.jsx';
import { fmtBRL } from '../lib/format.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../lib/guardian.js';
import { hojeEmBrasilia, tituloLegivel } from '../lib/financeiro/titulos.js';
import { rotuloDaMulta, rotuloDosJuros } from '../lib/financeiro/acrescimo.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import {
  FORMAS_DO_LINK, FORMAS_PADRAO, diaDoExpiraEm, linkAtivo, mensagemDoLink, nomeNoLink, problemaDoLink, ultimoDiaDoLink, valorDoLink,
} from '../lib/pay/link.js';
import { Grupo, JanelaDaFicha, Marcar } from '../views/ficha/JanelaDaFicha.jsx';

const brl = (c) => fmtBRL((Number(c) || 0) / 100);
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

const FORMAS = [
  { id: FORMAS_DO_LINK.PIX, nome: 'Pix', nota: 'Cai na hora' },
  { id: FORMAS_DO_LINK.CARTAO, nome: 'Cartão à vista', nota: 'Crédito, uma vez' },
];
const nomeDasFormas = (formas) => (formas || FORMAS_PADRAO).map((f) => (f === 'pix' ? 'Pix' : 'cartão à vista')).join(' ou ');

// Mandar abre a conversa com a mensagem pronta; quem envia é a pessoa.
const Mandar = ({ nome, nota, Icone, onClick }) => (
  <button
    type="button"
    disabled={!onClick}
    onClick={onClick || undefined}
    className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-foreground/[.05] focus-visible:anel-foco focus-visible:ring-inset disabled:opacity-55"
  >
    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-tinta-forte text-assunto-texto"><Icone className="size-[18px]" /></span>
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] leading-5 font-medium">{nome}</span>
      <span className="block text-[13px] leading-[18px] text-muted-foreground">{nota}</span>
    </span>
    {onClick && <ArrowUpRight aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />}
  </button>
);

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
      setErro(e?.message || 'Não deu para falar com a Stripe. Tente de novo.');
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

  const acrescimo = [
    valor.multaCentavos > 0 && `${rotuloDaMulta(config)}: ${brl(valor.multaCentavos)}`,
    valor.jurosCentavos > 0 && `${rotuloDosJuros(config)}: ${brl(valor.jurosCentavos)}`,
  ].filter(Boolean);
  const alternarForma = (id) => { setErro(''); setFormas((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id])); };

  return (
    <JanelaDaFicha
      titulo="Link para pagar"
      sub={[lead?.name, plano, nome, teste && 'Teste'].filter(Boolean).join(' · ')}
      assunto="azul"
      Icone={Link2}
      botao={link ? 'Pronto' : 'Criar o link'}
      falta={problema}
      salvando={busy}
      salvandoTexto={link ? 'Cancelando…' : 'Criando…'}
      erro={erro}
      onConfirmar={link ? () => onDone?.() : gerar}
      voltar={link ? 'Cancelar o link' : 'Voltar'}
      onVoltar={link ? cancelarLink : onClose}
      onFechar={onClose}
    >
      <div className="text-center">
        <p className="text-[14px] text-muted-foreground">{link ? 'O link está pronto' : 'O aluno paga'}</p>
        <p className="mt-0.5 text-[36px] leading-[44px] font-bold tracking-tight tabular-nums">{brl(link ? link.valorCentavos : valor.valorCentavos)}</p>
        {link ? (
          <p className="text-[14px] leading-5 text-muted-foreground">No {nomeDasFormas(link.formas)}, até {ddmm(diaDoExpiraEm(link.expiraEm))}</p>
        ) : (
          <>
            {acrescimo.length > 0 && <p className="text-[14px] leading-5 text-muted-foreground">Parcela: {brl(valor.principalCentavos)}. {acrescimo.join('. ')}.</p>}
            <p className="text-[14px] leading-5 text-muted-foreground">O link vale até {ddmm(ultimoDia)}{ultimoDia === titulo?.vencimento ? ', o vencimento da parcela' : ''}.</p>
          </>
        )}
      </div>
      {link ? (
        <>
          <div className="flex min-h-12 items-center gap-3 rounded-[14px] bg-muted py-1.5 pr-1.5 pl-4">
            <span className="min-w-0 flex-1 truncate text-[15px]" title={link.url}>{link.url}</span>
            <Button type="button" variant="outline" onClick={copiar} className="shrink-0 pointer-coarse:h-11">{copiado ? <Check /> : <Copy />}{copiado ? 'Copiado' : 'Copiar'}</Button>
          </div>
          <Grupo titulo={`Mandar para ${firstName(contato.name) || 'o aluno'}`}>
            <Mandar nome="WhatsApp" nota="Abre a conversa com a mensagem pronta" Icone={MessageCircle} onClick={() => abrir(whatsappHref(contato.phone, mensagem))} />
            <Mandar
              nome="Stronizap"
              nota={appUser?.tenantZap ? 'Abre a conversa no Stronizap, com o histórico' : 'A academia ainda não conectou o Stronizap'}
              Icone={StronizapMark}
              onClick={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, mensagem)) : null}
            />
          </Grupo>
        </>
      ) : (
        <section data-falta={!formas.length || undefined}>
          <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Paga com</h4>
          <div role="group" aria-label="Paga com" className="grid gap-2 sm:grid-cols-2">
            {FORMAS.map((f) => <Marcar key={f.id} nome={f.nome} nota={f.nota} ligada={formas.includes(f.id)} onClick={() => alternarForma(f.id)} />)}
          </div>
        </section>
      )}
      <p className="px-1 text-[14px] leading-5 text-muted-foreground">Quando o aluno pagar, a parcela fica paga sozinha, com comprovante.</p>
    </JanelaDaFicha>
  );
}
