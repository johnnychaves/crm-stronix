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
import { Link2 } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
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
import { MenuDaLinha } from './MenuDaParcela.jsx';
import { CAIXA, CONVERSAR, FOCO, LINK_PARA_PAGAR, NOME, NOTA, RENEGOCIAR, TITULO, TROCAR_VENCIMENTO } from './aparencia.js';
import { Aviso, Foto, Selo } from './pecas.jsx';

const GRADE = 'grid gap-6 @4xl:grid-cols-[minmax(0,1fr)_320px] @4xl:items-start @4xl:gap-8';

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
        {erro ? <Aviso erro>Não deu para ler a fila. Recarregue a página.</Aviso> : <Aviso>Carregando a fila…</Aviso>}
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
        <section ref={agoraRef} tabIndex={-1} data-assunto="tranquilo" className={cn(CAIXA, 'px-6 py-12 text-center', FOCO)}>
          <p className="text-[18px] font-semibold tracking-tight text-assunto-texto">Ninguém em atraso.</p>
          {semana && (
            <p className="mt-1 text-[15px] text-muted-foreground">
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
      <div className="flex min-w-0 flex-col gap-8">
        <section
          ref={agoraRef}
          key={troca}
          tabIndex={-1}
          data-assunto="grave"
          aria-label={`Agora: ${nome}`}
          className={cn(CAIXA, 'p-5', FOCO, troca > 0 && 'meta-entra')}
        >
          <div className="flex min-h-8 items-center justify-between gap-3">
            <p className="text-[14px] leading-5 font-semibold text-assunto-texto">Agora · {ordem.indexOf(agora) + 1} de {ordem.length}</p>
            {ordem.length > 1 && <Button variant="ghost" className="-mr-1.5 hover:bg-foreground/5" onClick={pular}>Pular</Button>}
          </div>
          <div className="mt-1.5 flex items-center gap-3.5">
            <Foto lead={lead} nome={nome} className="size-12" />
            <div className="min-w-0">
              <h3 className="text-[20px] leading-7 font-semibold tracking-tight">
                {ficha ? <AppLink to={`${ficha}/financeiro`} state={{ from: from ?? null }} className={NOME}>{nome}</AppLink> : nome}
              </h3>
              <p className="text-[15px] leading-5 font-medium text-assunto-texto">{fraseDoItem(agora)}</p>
            </div>
          </div>
          <p className={cn(NOTA, 'mt-3')}>
            {descricaoDoItem(agora, contratosById)} · venceu {diaCurto(primeiro.vencimento, hoje)}{dono.nome ? ` · vendida por ${dono.nome}` : ''}
          </p>
          {selo && <Selo tom={selo.tom} className="mt-2.5"><Link2 className="size-3.5" aria-hidden="true" />{selo.texto}</Selo>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {pode.receber && <Button size="lg" className="px-5" onClick={() => acao('receber')}>Receber</Button>}
            <ConversarMenu
              triggerClassName={CONVERSAR}
              chave={agora.chave}
              onWhatsapp={() => abrir(whatsappHref(contato.phone, mensagem))}
              onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, mensagem)) : null}
            />
            <MenuDaLinha
              rotulo={`Mais ações de ${nome}`}
              itens={[
                podeLink && { ...LINK_PARA_PAGAR, acao: () => acao('link') },
                pode.vencimento && { ...TROCAR_VENCIMENTO, acao: () => acao('trocar') },
                agora.contratoId && pode.renegociar && { ...RENEGOCIAR, acao: () => acao('renegociar') },
              ]}
            />
          </div>
        </section>

        {depois.length > 0 && (
          <section aria-labelledby={depoisId}>
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
              <h3 id={depoisId} className={TITULO}>Depois</h3>
              <span className="text-[14px] text-muted-foreground tabular-nums">{plural(depois.length, 'cliente', 'clientes')}, {brl(depois.reduce((s, i) => s + i.totalCentavos, 0))}</span>
            </div>
            <ul ref={depoisRef}>
              {depoisVisiveis.map((i, n) => {
                const dele = leadsById.get(i.leadId);
                return (
                  <li key={i.chave} data-assunto="grave" className="border-b border-border last:border-b-0">
                    <button
                      type="button"
                      data-linha={n}
                      onClick={() => escolher(i.chave)}
                      className={cn('-mx-3 flex w-[calc(100%+24px)] items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-tinta motion-reduce:transition-none', FOCO)}
                    >
                      <Foto lead={dele} nome={dele?.name || 'Cliente'} />
                      <span className="min-w-0 flex-1 leading-snug">
                        <span className="block truncate text-[15px] font-semibold">{dele?.name || 'Cliente'}</span>
                        <span className={cn(NOTA, 'block truncate')}>venceu há {plural(i.diasAtraso, 'dia', 'dias')}</span>
                      </span>
                      <span className="text-[15px] font-semibold whitespace-nowrap text-assunto-texto tabular-nums">{brl(i.totalCentavos)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {depoisOcultos > 0 && (
              <Button size="lg" variant="secondary" className="mt-3" onClick={() => { focarDepois.current = limite; setLimite((n) => n + LIMITE_LISTA); }}>
                Mostrar mais {Math.min(depoisOcultos, LIMITE_LISTA)}<span className="sr-only"> de {plural(depoisOcultos, 'cliente', 'clientes')} que faltam</span>
              </Button>
            )}
          </section>
        )}
      </div>
      {lateral}
    </div>
  );
}
