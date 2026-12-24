// A fila de cobrança (spec 2026-12-01, "Aba Cobrar"; mockup opção C), no
// desenho do Foco agora da Meta. Cada item é um cliente com um contrato (ou as
// avulsas dele), com todas as parcelas vencidas somadas, em ordem pelo
// atraso mais antigo (itensDaFila, do PR 1).
//
// O Agora fica parado: a tela guarda a chave do item, e só a troca a escolha
// na fila, o Pular ou o item sumir (nada dele vencido). Pular vale só nesta
// aba e só hoje, sem gravar nada. A troca anima com o meta-entra do
// index.css, que para com o movimento reduzido, e leva o foco ao Agora.
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '../../lib/utils.js';
import { ConversarMenu } from '../../components/profile/ConversarMenu.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { fraseDoItem, mensagemDeCobranca } from '../../lib/financeiro/cobranca.js';
import { LIMITE_LISTA, agoraDe, brl, comPulados, descricaoDoItem, diaCurto, donoDoTitulo, plural, primeiroDoItem } from '../../lib/financeiro/telaFinanceiro.js';
import { CaixaResumo } from './CaixaAba.jsx';
import { acoesDoFinanceiro } from '../../lib/financeiro/permissoes.js';
import { payLigado, seloDoLink } from '../../lib/pay/link.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, BOTAO_CONVERSAR, BOTAO_FANTASMA, CARTAO } from './estilos.js';

const GRADE = 'grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start';

export function CobrarAba({ fila, erro = false, erroCaixa = false, leadsById, contratosById, hoje, appUser, caixaHoje, semana, onAcao }) {
  const toast = useToast();
  const { leadHref, from } = useLeadProfile();
  const depoisId = useId();
  const [sel, setSel] = useState({ chave: null, dia: hoje, pulados: [] });
  const [troca, setTroca] = useState(0);
  const agoraRef = useRef(null);
  // O Depois mostra 50 por vez; o "Mostrar mais" leva o foco ao primeiro novo.
  const [limite, setLimite] = useState(LIMITE_LISTA);
  const depoisRef = useRef(null);
  const focarDepois = useRef(null);
  useEffect(() => {
    const n = focarDepois.current;
    if (n == null) return;
    const alvo = depoisRef.current?.querySelector(`[data-linha="${n}"]`);
    if (!alvo) return;
    focarDepois.current = null;
    alvo.focus();
  }, [limite]);
  // A troca do Agora (escolha, Pular ou o item que saiu) leva o foco a ele só
  // quando o foco se perdeu: a fila que muda por um filtro não rouba o lugar
  // de quem está noutro controle.
  useEffect(() => {
    const ativo = document.activeElement;
    if (troca && (!ativo || ativo === document.body)) agoraRef.current?.focus();
  }, [troca]);

  const lateral = <CaixaResumo caixa={caixaHoje} erro={erroCaixa} titulo="Caixa de hoje" compacto />;
  if (fila == null) {
    return (
      <div className={GRADE}>
        {erro
          ? <p className="px-1 py-6 text-[13px] text-rose-700 dark:text-rose-300">Não deu para ler a fila. Recarregue a página.</p>
          : <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando a fila…</p>}
        {lateral}
      </div>
    );
  }

  const pulados = sel.dia === hoje ? sel.pulados : [];
  const ordem = comPulados(fila, pulados);
  const agora = agoraDe(ordem, sel.dia === hoje ? sel.chave : null);
  const chaveAgora = agora?.chave ?? null;
  // Ajuste de estado no render (e não em effect): o Agora que sumiu vira o
  // primeiro da fila, e o dia novo esquece o Pular. O que saiu sem ação na
  // fila (recebido pelo Receber, por exemplo) conta como troca.
  if (sel.chave !== chaveAgora || sel.dia !== hoje) {
    if (sel.dia === hoje && sel.chave != null && sel.chave !== chaveAgora) setTroca((n) => n + 1);
    setSel({ chave: chaveAgora, dia: hoje, pulados });
  }

  if (!agora) {
    return (
      <div className={GRADE}>
        <section ref={agoraRef} tabIndex={-1} className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center outline-none focus-visible:anel-foco">
          <p className="font-display text-[18px] font-bold">Ninguém em atraso.</p>
          {semana && (
            <p className="mt-1 text-[13.5px] text-muted-foreground">
              {semana.qtd ? `Vence esta semana: ${brl(semana.centavos)} em ${plural(semana.qtd, 'parcela', 'parcelas')}.` : 'Nada vence esta semana.'}
            </p>
          )}
        </section>
        {lateral}
      </div>
    );
  }

  const trocar = (proximo) => {
    setSel(proximo);
    setTroca((n) => n + 1);
  };
  const escolher = (chave) => trocar({ chave, dia: hoje, pulados });
  // Grava já o próximo da ordem, para a fila que muda ao vivo não trocar o Agora.
  const pular = () => {
    const novos = [...pulados.filter((c) => c !== agora.chave), agora.chave];
    trocar({ chave: agoraDe(comPulados(fila, novos), null)?.chave ?? null, dia: hoje, pulados: novos });
  };

  const lead = leadsById.get(agora.leadId) || null;
  const nome = lead?.name || 'Cliente';
  const primeiro = primeiroDoItem(agora);
  const contrato = agora.contratoId ? contratosById.get(agora.contratoId) || null : null;
  const dono = donoDoTitulo(primeiro, contratosById);
  const contato = contactOf(lead);
  const mensagem = mensagemDeCobranca(agora, { primeiroNome: firstName(contato.name), planoNome: contrato?.planName ?? null });
  const abrir = (href) => {
    if (!href) { toast.warning(lead?.name ? `${lead.name} está sem WhatsApp cadastrado.` : 'Cliente sem WhatsApp cadastrado.'); return; }
    window.open(href, '_blank', 'noopener,noreferrer');
  };
  const pode = acoesDoFinanceiro(appUser);
  // STRONIX Pay: o link é da parcela mais antiga do item (a que o Receber
  // marca primeiro); o selo diz se ela já tem um link valendo.
  const podeLink = pode.receber && payLigado(appUser);
  const selo = podeLink ? seloDoLink(primeiro.pagamentoLink, hoje) : null;
  const acao = (tipo) => onAcao({ tipo, leadId: agora.leadId, contratoId: agora.contratoId ?? null, tituloId: primeiro.id, marcados: agora.titulos.map((t) => t.id) });
  const ficha = leadHref?.(agora.leadId);
  const depois = ordem.filter((i) => i.chave !== agora.chave);
  const depoisVisiveis = depois.slice(0, limite);
  const depoisOcultos = depois.length - depoisVisiveis.length;

  return (
    <div className={GRADE}>
      <div className="flex min-w-0 flex-col gap-4">
        <section
          ref={agoraRef}
          key={troca}
          tabIndex={-1}
          aria-label={`Agora: ${nome}`}
          className={cn(CARTAO, 'border-l-4 border-l-rose-500 p-5 outline-none focus-visible:anel-foco', troca > 0 && 'meta-entra')}
        >
          <p className="text-[12px] font-semibold text-muted-foreground">Agora · {ordem.indexOf(agora) + 1} de {ordem.length}</p>
          <h3 className="mt-1 font-display text-[22px] font-bold leading-tight">
            {ficha
              ? <AppLink to={`${ficha}/financeiro`} state={{ from: from ?? null }} className="rounded-md outline-none hover:underline focus-visible:anel-foco">{nome}</AppLink>
              : nome}
          </h3>
          <p className="mt-2 text-[15px]">{fraseDoItem(agora)}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {descricaoDoItem(agora, contratosById)} · venceu {diaCurto(primeiro.vencimento, hoje)}{dono.nome ? ` · vendida por ${dono.nome}` : ''}
          </p>
          {selo && (
            <p className={cn('mt-2 inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold', selo.tom === 'azul' ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200' : selo.tom === 'vermelho' ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200' : 'bg-muted text-muted-foreground')}>
              {selo.texto}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <ConversarMenu
              triggerClassName={BOTAO_CONVERSAR}
              chave={agora.chave}
              onWhatsapp={() => abrir(whatsappHref(contato.phone, mensagem))}
              onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, mensagem)) : null}
            />
            {pode.receber && <button type="button" onClick={() => acao('receber')} className={BOTAO_CHEIO}>Receber</button>}
            {podeLink && <button type="button" onClick={() => acao('link')} className={BOTAO_CONTORNO}>Link para pagar</button>}
            {pode.vencimento && <button type="button" onClick={() => acao('trocar')} className={BOTAO_CONTORNO}>Trocar vencimento</button>}
            {agora.contratoId && pode.renegociar && <button type="button" onClick={() => acao('renegociar')} className={BOTAO_CONTORNO}>Renegociar</button>}
            {ordem.length > 1 && <button type="button" onClick={pular} className={BOTAO_FANTASMA}>Pular</button>}
          </div>
        </section>

        {depois.length > 0 && (
          <section aria-labelledby={depoisId} className={cn(CARTAO, 'overflow-hidden')}>
            <div className="flex items-baseline justify-between px-5 pb-2 pt-4">
              <h3 id={depoisId} className="text-[13px] font-semibold text-muted-foreground">Depois</h3>
              <span className="num text-[13px] font-semibold">{brl(depois.reduce((s, i) => s + i.totalCentavos, 0))}</span>
            </div>
            <ul ref={depoisRef}>
              {depoisVisiveis.map((i, n) => (
                <li key={i.chave}>
                  <button
                    type="button"
                    data-linha={n}
                    onClick={() => escolher(i.chave)}
                    className="flex w-full items-center justify-between gap-3 border-t border-border px-5 py-2.5 text-left text-[13.5px] outline-none hover:bg-muted focus-visible:anel-foco focus-visible:ring-inset"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-semibold">{leadsById.get(i.leadId)?.name || 'Cliente'}</span>
                      <span className="text-muted-foreground"> · há {plural(i.diasAtraso, 'dia', 'dias')}</span>
                    </span>
                    <span className="num font-semibold">{brl(i.totalCentavos)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {depoisOcultos > 0 && (
              <div className="border-t border-border px-5 py-3">
                <button type="button" onClick={() => { focarDepois.current = limite; setLimite((n) => n + LIMITE_LISTA); }} className={BOTAO_CONTORNO}>
                  Mostrar mais {Math.min(depoisOcultos, LIMITE_LISTA)}<span className="sr-only"> de {plural(depoisOcultos, 'cliente', 'clientes')} que faltam</span>
                </button>
              </div>
            )}
          </section>
        )}
      </div>
      {lateral}
    </div>
  );
}
