// A aba Financeiro da ficha na STRONIX Gestão: recebido em verde, em aberto em
// amarelo e vencido em vermelho (Johnny, 27/12/2026), nos totais e em cada
// parcela, sempre com o texto junto. Depois, o que falta receber e o que já
// entrou. As regras são as do Stronilead (useFinanceiroDaFicha).
import { useState } from 'react';
import { CalendarClock, Check, ChevronDown, Clock, Ellipsis, FileText, Link2, Loader2, Repeat, TriangleAlert, Wallet, X, XCircle } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { JanelasDoFinanceiro } from '../../components/profile/financeiro/JanelasDoFinanceiro.jsx';
import { MarcaDoFit } from '../../components/financeiro/MarcaDoFit.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';
import { useFinanceiroDaFicha } from '../../hooks/useFinanceiroDaFicha.js';
import { brl, ddmmaaaa, linhaDaParcela, listasDaAba, nomeDaLinha, plural, totaisPorCor } from '../../lib/financeiro/abaDaFicha.js';
import { acrescimoDe } from '../../lib/financeiro/acrescimo.js';
import { SITUACOES_FIT, cobrancaDoFit, ehFit, proximaDoFit } from '../../lib/financeiro/fit.js';
import { situacaoDoTitulo, totalRecebidoCentavos } from '../../lib/financeiro/titulos.js';
import { notasDoTitulo, pedeCadastro, seloDaNota } from '../../lib/notaFiscalMes.js';
import { seloDoLink } from '../../lib/pay/link.js';
import { cn } from '../../lib/utils.js';
import { MenuDaFicha, Titulo, Total, Vazio } from './PartesDaFicha.jsx';

const SITUACAO = {
  pago: { nome: 'Recebida', assunto: 'tranquilo', Icone: Check },
  aberto: { nome: 'Em aberto', assunto: 'atencao', Icone: Clock },
  vencido: { nome: 'Vencida', assunto: 'grave', Icone: TriangleAlert },
  cancelado: { nome: 'Cancelada', assunto: 'neutro', Icone: X },
};
const TOM_DO_LINK = { azul: 'azul', cinza: 'neutro', vermelho: 'grave' };
const TOM_DA_NOTA = { ok: 'azul', indo: 'azul', depois: 'neutro', voce: 'atencao', fora: 'neutro' };
const MOSTRA = 3;

const toque = 'pointer-coarse:min-h-11';

// A nota fiscal da parcela paga. Emitida, o toque abre o PDF; no cartão
// parcelado, quantas já saíram, que abre o recebimento.
function NotaDaParcela({ notas, hoje, nome, onPdf, onVer }) {
  if (!notas.length) return null;
  const varias = notas.length > 1;
  const { texto, tom } = varias
    ? { texto: `${notas.filter((n) => n.status === 'autorizada').length} de ${notas[0].partes} notas`, tom: 'ok' }
    : seloDaNota(notas[0], hoje);
  const Icone = tom === 'indo' ? Loader2 : FileText;
  const dentro = <><Icone className={cn('size-3.5 shrink-0', tom === 'indo' && 'animate-spin')} aria-hidden="true" />{texto}</>;
  const classe = 'inline-flex items-center gap-1 text-[13px] font-medium text-assunto-texto tabular-nums';
  if (tom !== 'ok') return <span data-assunto={TOM_DA_NOTA[tom]} className={classe}>{dentro}</span>;
  return (
    <button type="button" data-assunto="azul" onClick={varias ? onVer : () => onPdf(notas[0])} className={cn(classe, toque, 'rounded-md outline-none hover:underline focus-visible:anel-foco')}>
      {dentro}<span className="sr-only">{varias ? ` emitidas da parcela ${nome}, ver o recebimento` : ', abrir o PDF da nota'}</span>
    </button>
  );
}

function Parcela({ t, contrato, financeiro }) {
  const { hoje, comAcoes, pode, podeLink, registrar, abrir, notas, abrirPdf, configFinanceiro } = financeiro;
  const situacao = situacaoDoTitulo(t, hoje);
  const { nome: selo, assunto, Icone } = SITUACAO[situacao];
  const { titulo, nota } = linhaDaParcela(t, hoje, { contrato });
  const nome = nomeDaLinha(t);
  const devendo = situacao === 'aberto' || situacao === 'vencido';
  const link = seloDoLink(t.pagamentoLink, hoje);
  const { multaCentavos = 0, jurosCentavos = 0 } = situacao === 'vencido' ? acrescimoDe({ valorCentavos: t.valorCentavos, vencimento: t.vencimento, hoje, config: configFinanceiro }) : {};
  const acrescimo = multaCentavos + jurosCentavos;
  const valor = situacao === 'pago' && t.recebimento ? totalRecebidoCentavos(t.recebimento) : t.valorCentavos;
  const receber = devendo && comAcoes && pode.receber;
  const fiscais = situacao === 'pago' && notas ? notasDoTitulo(notas, t.id) : [];
  const menu = devendo ? [
    { itens: [
      // No celular, o Receber da parcela em dia mora no menu, para a linha caber.
      receber && situacao === 'aberto' && { id: 'receber', nome: 'Receber', Icone: Wallet, janela: true, className: 'md:hidden', acao: () => abrir('receber', t.id) },
      podeLink && { id: 'link', nome: 'Link para pagar', Icone: Link2, janela: true, acao: () => abrir('link', t.id) },
      pode.vencimento && { id: 'vencimento', nome: 'Trocar vencimento', Icone: CalendarClock, janela: true, acao: () => abrir('trocar', t.id) },
      t.contratoId && pode.renegociar && { id: 'renegociar', nome: 'Renegociar', Icone: Repeat, janela: true, acao: () => abrir('renegociar', t.id) },
    ] },
    { itens: [pode.cancelar && { id: 'cancelar', nome: 'Cancelar parcela', Icone: XCircle, perigo: true, janela: true, acao: () => abrir('cancelar', t.id) }] },
  ] : [];
  return (
    <li data-situacao={situacao} data-assunto={assunto} className="flex flex-wrap items-center gap-x-2.5 gap-y-2.5 py-3 @2xl:flex-nowrap @2xl:gap-x-3">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-tinta-forte text-assunto-texto"><Icone className="size-[18px]" strokeWidth={2.2} /></span>
      <div className="min-w-0 flex-1">
        <p className={cn('text-[15px] font-medium', situacao === 'cancelado' && 'text-muted-foreground')}>{titulo}</p>
        <p className="text-[14px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{nota}</p>
        <p className="flex flex-wrap items-center gap-x-3">
          <span className="text-[14px] font-medium text-assunto-texto @2xl:hidden">{selo}</span>
          {link && <span data-assunto={TOM_DO_LINK[link.tom]} className="inline-flex items-center gap-1 text-[13px] font-medium text-assunto-texto"><Link2 className="size-3.5 shrink-0" aria-hidden="true" />{link.texto}</span>}
          <NotaDaParcela notas={fiscais} hoje={hoje} nome={nome} onPdf={abrirPdf} onVer={() => abrir('ver', t.id)} />
        </p>
      </div>
      <span aria-hidden="true" className="hidden w-24 shrink-0 rounded-full bg-tinta-forte py-1 text-center text-[13px] font-semibold text-assunto-texto @2xl:block">{selo}</span>
      <div className="shrink-0 text-right @2xl:min-w-32">
        <p className={cn('text-[15px] font-semibold tabular-nums', situacao === 'cancelado' ? 'text-muted-foreground line-through' : 'text-assunto-texto')}>{brl(valor)}</p>
        {acrescimo > 0 && <p className="text-[13px] text-muted-foreground tabular-nums">hoje {brl(t.valorCentavos + acrescimo)}<span className="sr-only"> com a multa e os juros</span></p>}
      </div>
      {comAcoes && (
        <div ref={registrar(t.id)} tabIndex={-1} data-acao-titulo={t.id} className={cn('flex items-center -mr-2 justify-end gap-1 rounded-xl outline-none @2xl:mr-0 @2xl:w-34', receber && situacao === 'vencido' && '@max-2xl:w-full')}>
          {receber && (
            <Button variant={situacao === 'vencido' ? 'default' : 'secondary'} className={cn(toque, situacao === 'vencido' ? '@max-2xl:flex-1' : 'max-md:hidden')} onClick={() => abrir('receber', t.id)}>
              Receber<span className="sr-only"> a parcela {nome}</span>
            </Button>
          )}
          {situacao === 'pago' && (
            <Button variant="ghost" className={toque} onClick={() => abrir('ver', t.id)}>Ver<span className="sr-only"> recebimento da parcela {nome}</span></Button>
          )}
          <MenuDaFicha gatilho={<Button size="icon" variant="ghost" className="pointer-coarse:size-11" aria-label={`Mais ações da parcela ${nome}`}><Ellipsis /></Button>} grupos={menu} />
        </div>
      )}
    </li>
  );
}

// Uma lista de parcelas. A longa começa pelas primeiras (`mostra`).
function Lista({ id, nome, acao, itens, financeiro, contratoNome, mostra = Infinity, rodape = null, children = null }) {
  const [todas, setTodas] = useState(false);
  const vistas = todas ? itens : itens.slice(0, mostra);
  return (
    <section aria-labelledby={id} data-lista={id} className="@container">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3"><Titulo id={id}>{nome}</Titulo>{acao}</div>
      {children}
      {vistas.length > 0 && (
        <ul className="mt-2 divide-y divide-border border-y">
          {vistas.map((t) => <Parcela key={t.id} t={t} contrato={contratoNome?.(t)} financeiro={financeiro} />)}
        </ul>
      )}
      {itens.length > mostra && (
        <Button variant="ghost" className={cn('mt-2 -ml-2.5', toque)} aria-expanded={todas} onClick={() => setTodas(!todas)}>
          {todas ? 'Mostrar menos' : `Mostrar as ${itens.length}`}<ChevronDown className={cn('transition-transform motion-reduce:transition-none', todas && 'rotate-180')} />
        </Button>
      )}
      {rodape && <p className="mt-3 text-[14px] text-muted-foreground">{rodape}</p>}
    </section>
  );
}

function NotaQueNaoSaiu({ nome, nota, ocupada, podeEmitir, onTentar }) {
  const { leadHref, from } = useLeadProfile();
  const ficha = leadHref?.(nota.leadId);
  return (
    <div role="status" data-assunto="atencao" className="flex flex-wrap items-center gap-3 rounded-[22px] bg-tinta p-4">
      <TriangleAlert className="size-5 shrink-0 text-assunto-texto" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-[15px] font-semibold">A nota da parcela {nome}{nota.partes > 1 ? `, repasse ${nota.parte} de ${nota.partes},` : ''} não saiu</p>
        <p className="text-[14px] text-muted-foreground">{nota.erro?.mensagem || 'Tente de novo.'}</p>
      </div>
      {pedeCadastro(nota) && ficha && <Button asChild variant="secondary" className={toque}><AppLink to={`${ficha}/cadastro`} replace state={{ from: from ?? null }}>Completar cadastro</AppLink></Button>}
      {podeEmitir && <Button variant="ghost" className={toque} aria-disabled={ocupada || undefined} onClick={() => { if (!ocupada) onTentar(); }}>{ocupada ? 'Emitindo…' : 'Tentar de novo'}</Button>}
    </div>
  );
}

// O STRONIX Fit do aluno. Quem assina só o gestor vê; as mensalidades, quem já
// vê o Financeiro da ficha.
function FitDaFicha({ pagas, financeiro }) {
  const { fit: { assinatura, casa }, hoje } = financeiro;
  if (!assinatura && !pagas.length) return null;
  const proxima = proximaDoFit(assinatura);
  const { rotulo, fora } = SITUACOES_FIT[assinatura?.situacao] || {};
  const situacaoDoFit = casa ? rotulo : fora || rotulo;
  const cobranca = !assinatura || !casa ? '' : proxima ? `Próxima cobrança em ${proxima}` : cobrancaDoFit(assinatura, { hoje }).replace('—', '');
  return (
    <Lista
      id="ficha-fit"
      nome={<span className="flex items-center gap-2"><MarcaDoFit className="h-[18px]" />STRONIX Fit</span>}
      acao={<span className="text-[14px] text-muted-foreground">R$ 39,90 por mês</span>}
      itens={pagas}
      mostra={MOSTRA}
      financeiro={financeiro}
      rodape={pagas.length || casa ? 'Quem cobra é o aplicativo. O aluno cancela por lá.' : 'O aluno paga direto ao STRONIX Fit, pelo aplicativo. Esse valor não entra nas contas da academia.'}
    >
      {assinatura && <p className="mt-1 text-[14px]">{[situacaoDoFit, cobranca].filter(Boolean).join(' · ')}</p>}
    </Lista>
  );
}

export function FinanceiroDaFicha({ erro = false, firstName, ...props }) {
  const financeiro = useFinanceiroDaFicha(props);
  const { titulos, hoje, pode, comAcoes, contratoDe, abrir, novaRef, daNota, naoSairam } = financeiro;

  if (erro) return <p role="alert" className="py-6 text-[15px] text-grave-texto">Não deu para ler as parcelas. Recarregue a página.</p>;
  if (titulos == null) return <p className="py-6 text-[15px] text-muted-foreground">Carregando as parcelas…</p>;

  const nova = comAcoes && pode.cobranca && <Button ref={novaRef} variant="secondary" className={toque} onClick={() => abrir('nova')}>Nova cobrança</Button>;
  const doFit = titulos.filter(ehFit);
  const daAcademia = titulos.filter((t) => !ehFit(t));
  const { falta, recebidas, canceladas } = listasDaAba(daAcademia, hoje);
  const { recebidas: fitPagas, canceladas: fitCanceladas } = listasDaAba(doFit, hoje);
  const totais = totaisPorCor(titulos, hoje);
  // O nome do plano só aparece quando há mais de uma origem de cobrança.
  const origens = new Set(daAcademia.map((t) => t.contratoId || 'avulsa'));
  const contratoNome = (t) => (origens.size < 2 ? null : t.contratoId ? contratoDe(t.contratoId)?.planName || 'Contrato' : 'Sem contrato');
  const lista = { financeiro, contratoNome };
  const parcelas = ({ qtd }) => plural(qtd, 'parcela', 'parcelas');

  return (
    <div className="flex flex-col gap-9">
      {titulos.length === 0 ? (
        <Vazio titulo="Nenhuma parcela lançada" texto={`As parcelas ${firstName ? `de ${firstName} ` : ''}aparecem aqui depois da venda. As vendas feitas antes do Financeiro não aparecem.`}>{nova}</Vazio>
      ) : (
        <section aria-label="Resumo das parcelas">
          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <Total tipo="recebido" valor={brl(totais.recebido.centavos)} nota={parcelas(totais.recebido)} zerado={!totais.recebido.qtd} className="max-sm:col-span-2" />
            <Total tipo="aberto" valor={brl(totais.aberto.centavos)} nota={parcelas(totais.aberto)} zerado={!totais.aberto.qtd} />
            <Total tipo="vencido" valor={brl(totais.vencido.centavos)} nota={totais.vencido.qtd ? `${parcelas(totais.vencido)}, desde ${ddmmaaaa(totais.vencido.desde)}` : 'Nada vencido'} zerado={!totais.vencido.qtd} />
          </dl>
          <div aria-hidden="true" className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full">
            {[['recebido', 'tranquilo'], ['vencido', 'grave'], ['aberto', 'atencao']].map(([k, assunto]) => totais[k].centavos > 0 && <i key={k} data-assunto={assunto} className="bg-assunto" style={{ flex: totais[k].centavos }} />)}
          </div>
        </section>
      )}

      {naoSairam.map(({ nome, nota }) => (
        <NotaQueNaoSaiu key={nota.id} nome={nome} nota={nota} ocupada={daNota.ocupadas.has(nota.id)} podeEmitir={pode.receber} onTentar={() => daNota.agir('tentar', nota)} />
      ))}

      {titulos.length > 0 && (
        <Lista id="ficha-falta" nome="Falta receber" acao={nova} itens={falta} mostra={totais.vencido.qtd + MOSTRA} {...lista}>
          {falta.length === 0 && <p className="mt-1 flex items-center gap-2 text-[15px] text-muted-foreground"><Wallet className="size-4" aria-hidden="true" />Nada em aberto.</p>}
        </Lista>
      )}
      {recebidas.length > 0 && <Lista id="ficha-recebidas" nome="Já recebido" itens={recebidas} mostra={MOSTRA} {...lista} />}
      <FitDaFicha pagas={[...fitPagas, ...fitCanceladas]} financeiro={financeiro} />
      {canceladas.length > 0 && <Lista id="ficha-canceladas" nome="Canceladas" itens={canceladas} mostra={MOSTRA} {...lista} />}

      <JanelasDoFinanceiro financeiro={financeiro} />
    </div>
  );
}
