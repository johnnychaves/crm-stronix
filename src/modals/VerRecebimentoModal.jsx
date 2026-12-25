// O "Ver recebimento" de uma parcela paga (spec
// 2026-11-29-financeiro-do-cliente, seção 4): o valor, a forma, as vezes, a
// data e quem recebeu. O gestor desfaz o recebimento com o motivo: o título
// volta a aberto, e o restante ainda em aberto é cancelado junto. Com o
// restante já pago, o desfazer espera o recebimento do restante ser desfeito.
// O comprovante do recebimento (Financeiro C, PR 2) é achado pelo título, com
// Enviar e Imprimir; o recebimento feito antes dele ganha "Gerar comprovante".
//
// A janela (desenho A, escolhido pelo Johnny em 24/12/2026) é o recibo de um
// lado e as notas fiscais do outro, um quadrinho por nota. Sem nota, só o
// recibo, numa coluna. O raro mora no ⋯: desfazer e corrigir os códigos do
// cartão. Desfazer e completar tomam o lugar do recibo, e as notas esperam.
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, Ellipsis } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupLabel, PopupNote } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/ui/dropdown-menu.jsx';
import { BandeiraMarca, FormaIcone } from '../components/financeiro/MarcasDePagamento.jsx';
import { ACTIONS, can, donoFiltro } from '../lib/acesso.js';
import { fmtBRL } from '../lib/format.js';
import { CODIGO_CARTAO_MAX, codigoCartao, cpfFinal, ehCartao, limparCodigoCartao } from '../lib/financeiro/recebimento.js';
import { hojeEmBrasilia, restanteDe, tituloLegivel, totalRecebidoCentavos } from '../lib/financeiro/titulos.js';
import { ehFit, FIT_NAO_MEXE } from '../lib/financeiro/fit.js';
import { completarCartao, desfazerRecebimento } from '../lib/financeiro/titulosWrites.js';
import { buscarComprovanteDoTitulo, gerarComprovante } from '../lib/financeiro/comprovantesWrites.js';
import { ComprovanteAcoes } from '../components/financeiro/ComprovanteAcoes.jsx';
import { NotasDoRecebimento } from '../components/financeiro/NotasDoRecebimento.jsx';
import { CancelarNotaModal } from './CancelarNotaModal.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useNotasDoLead } from '../hooks/useNotas.js';
import { useAcoesDaNota } from '../hooks/useAcoesDaNota.js';
import { avisoAoDesfazer, notasDoTitulo, temNotaFiscal } from '../lib/notaFiscalMes.js';
import { acertarNotasDoRecebimento } from '../lib/notaFiscalApi.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, BOTAO_GRANDE } from '../views/financeiro/estilos.js';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const SITUACAO = { aberto: 'em aberto', pago: 'paga', cancelado: 'cancelada' };

const LINK = 'inline-flex items-center gap-0.5 rounded font-semibold text-brand-700 outline-none hover:underline focus-visible:anel-foco aria-disabled:opacity-50 dark:text-[#9FBCFF]';
const FALTA = 'font-normal text-amber-700 dark:text-amber-300';

function Linha({ rotulo, children, ...props }) {
  return (
    <div {...props} className="flex min-h-[46px] items-center justify-between gap-4 px-4 py-2 text-[15px]">
      <dt className="shrink-0 text-muted-foreground">{rotulo}</dt>
      <dd className="num min-w-0 text-right font-medium [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function VerRecebimentoModal({ db, lead, appUser, titulo, titulos, contrato, onClose, onDone }) {
  const toast = useToast();
  // A mensalidade do STRONIX Fit é cobrada pelo aplicativo: aqui só se vê.
  const doFit = ehFit(titulo);
  const gestor = !doFit && can(appUser, ACTIONS.FIN_DESFAZER); // quem desfaz o recebimento
  const r = titulo?.recebimento || {};
  // Autorização e NSU do cartão: quem recebe completa o que falta; o gestor
  // também corrige o que já tem (completarCartao).
  const noCartao = !doFit && ehCartao(r.forma);
  const faltaCodigo = !r.autorizacao || !r.nsu;
  const mexeNoCartao = noCartao && (gestor || (faltaCodigo && can(appUser, ACTIONS.FIN_RECEBER)));
  const [completando, setCompletando] = useState(false);
  const [aut, setAut] = useState(r.autorizacao || '');
  const [nsu, setNsu] = useState(r.nsu || '');
  // O quadrinho escolhido mora aqui para sobreviver à janela do cancelamento.
  const [notaEscolhida, setNotaEscolhida] = useState(null);
  const autId = useId();
  const nsuId = useId();
  // O Voltar some junto com o passo: o foco vai ao botão que o abriu (o
  // "Preencher" ou o ⋯), e não cai no body.
  const cartaoRef = useRef(null);
  const menuRef = useRef(null);
  const depoisDoMenu = useRef(null);
  const focoDaVolta = useRef(null);
  const semMudanca = codigoCartao(aut) === (r.autorizacao || null) && codigoCartao(nsu) === (r.nsu || null);
  const acrescimo = (Number(r.multaCentavos) || 0) + (Number(r.jurosCentavos) || 0);
  const dispensa = r.acrescimoDispensado || null;
  const restante = restanteDe(titulo, titulos);
  const restantePago = restante?.status === 'pago';
  const [desfazendo, setDesfazendo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const motivoId = useId();
  const [comp, setComp] = useState({ carregando: true, doc: null, erro: false });
  const [gerando, setGerando] = useState(false);
  // Depois do Gerar, o botão some: o foco vai para o código do comprovante.
  const codigoRef = useRef(null);
  const focarCodigo = useRef(false);
  useEffect(() => {
    if (focarCodigo.current && comp.doc) {
      focarCodigo.current = false;
      codigoRef.current?.focus();
    }
  }, [comp.doc]);
  const tituloId = titulo?.id;
  const donoDoFinanceiro = donoFiltro(appUser, 'financeiro');
  // Uma leitura por abertura (array-contains no campo tituloIds).
  useEffect(() => {
    let vivo = true;
    buscarComprovanteDoTitulo({ db, tituloId, dono: donoDoFinanceiro })
      .then((doc) => { if (vivo) setComp({ carregando: false, doc, erro: false }); })
      .catch((e) => {
        console.error('Erro ao buscar o comprovante:', e);
        if (vivo) setComp({ carregando: false, doc: null, erro: true });
      });
    return () => { vivo = false; };
  }, [db, tituloId, donoDoFinanceiro]);

  const cfgNota = useGeneralConfig()?.financeiro?.notaFiscal ?? null;
  const { notas: notasDoLead, erro: erroDasNotas } = useNotasDoLead({ db, leadId: lead?.id ?? null, dono: donoDoFinanceiro, active: temNotaFiscal(cfgNota) });
  const notas = notasDoTitulo(notasDoLead, tituloId);
  const comNotas = notas.length > 0;
  const hoje = hojeEmBrasilia();
  const daNota = useAcoesDaNota();

  const gerar = async () => {
    if (gerando) return;
    setGerando(true);
    setErro('');
    try {
      const doc = await gerarComprovante({ db, lead, titulo, plano: contrato?.planName ?? null });
      focarCodigo.current = true;
      setComp({ carregando: false, doc, erro: false });
      toast.success('Comprovante gerado.');
    } catch (e) {
      if (!e?.code) console.error('Erro ao gerar o comprovante:', e);
      setErro(e?.code ? e.message : 'Não foi possível gerar o comprovante. Tente de novo.');
    }
    setGerando(false);
  };
  const enviando = useRef(false);
  useEffect(() => {
    if (desfazendo || completando || !focoDaVolta.current) return;
    (focoDaVolta.current === 'cartao' && cartaoRef.current ? cartaoRef : menuRef).current?.focus();
    focoDaVolta.current = null;
  }, [desfazendo, completando]);
  const voltar = () => { setDesfazendo(false); setCompletando(false); setErro(''); };
  const abrirCartao = (de) => { if (comp.carregando) return; focoDaVolta.current = de; setErro(''); setCompletando(true); };
  const abrirDesfazer = () => { focoDaVolta.current = 'menu'; setErro(''); setDesfazendo(true); };

  const hint = erro
    || (desfazendo && restantePago ? 'Desfaça antes o recebimento do restante.' : '')
    || (desfazendo && !motivo.trim() ? 'Escreva o motivo.' : '')
    || (completando && comp.erro ? 'Não deu para ler o comprovante. Feche e abra de novo para salvar.' : '')
    || (completando && semMudanca ? 'Preencha a autorização ou o NSU.' : '');

  const salvarCartao = async () => {
    // Sem o comprovante lido, salvar deixaria o comprovante sem os códigos.
    if (enviando.current || busy || semMudanca || comp.erro) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await completarCartao({
        db, lead, appUser, titulo,
        tituloIds: comp.doc?.tituloIds ?? null,
        comprovanteId: comp.doc?.id ?? null,
        autorizacao: aut,
        nsu,
      });
      toast.success('Autorização e NSU salvos.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao salvar a autorização e o NSU:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };

  const confirmar = async () => {
    if (enviando.current || busy || restantePago || !motivo.trim()) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await desfazerRecebimento({ db, lead, appUser, titulo, motivo: motivo.trim() });
      acertarNotasDoRecebimento(cfgNota, tituloId);
      toast.success('Recebimento desfeito.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao desfazer o recebimento:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };

  // Uma janela por vez: a do cancelamento toma o lugar desta e volta para ela.
  if (daNota.cancelando) {
    return <CancelarNotaModal lead={lead} nota={daNota.cancelando} onConfirmar={daNota.confirmarCancelar} onClose={daNota.fecharCancelar} />;
  }

  const passo = desfazendo || completando;
  const total = totalRecebidoCentavos(r);
  const parcial = r.valorCentavos < titulo?.valorCentavos;
  const vezes = Number(r.vezesCartao) || 1;
  const credito = r.forma === 'Cartão de crédito';
  const forma = !r.forma ? 'Forma não informada'
    : credito ? `Crédito ${vezes > 1 ? `em ${vezes}x${total % vezes === 0 ? ` de ${brl(total / vezes)}` : ''}` : 'à vista'}`
      : r.forma === 'Cartão de débito' ? 'Débito' : r.forma;
  const dia = r.data ? `${r.data === hoje ? 'Hoje, ' : ''}${ddmmaaaa(r.data)}` : 'Data não informada';
  const semCodigos = noCartao && !r.autorizacao && !r.nsu;
  const preencher = (oque) => (
    <button ref={cartaoRef} type="button" onClick={() => abrirCartao('cartao')} aria-disabled={comp.carregando || undefined} className={LINK}>
      Preencher<span className="sr-only"> {oque}</span><ChevronRight size={16} aria-hidden="true" />
    </button>
  );
  const falta = (oque, texto) => (mexeNoCartao ? preencher(oque) : <span className={FALTA}>{texto}</span>);
  const corrige = noCartao && gestor && !faltaCodigo;

  const recibo = (
    <>
      <p className="num mt-5 font-display text-[40px] font-semibold leading-none tracking-[-0.04em] sm:text-[46px]">
        <span className="sr-only">{acrescimo > 0 ? 'Total recebido: ' : 'Valor recebido: '}</span>{brl(total)}
        {parcial && !acrescimo ? <span className="text-[17px] font-medium tracking-normal text-muted-foreground"> de {brl(titulo.valorCentavos)}</span> : null}
      </p>
      <div className="mt-5 flex items-center gap-3">
        {noCartao && r.bandeira ? <BandeiraMarca bandeira={r.bandeira} className="h-[34px] w-[52px] shrink-0" /> : <FormaIcone forma={r.forma} className="size-10 shrink-0" />}
        <div className="min-w-0">
          <p className="num text-[16px] font-semibold leading-tight">{forma}{r.bandeira ? <span className="sr-only">, bandeira {r.bandeira}</span> : null}</p>
          <p className="num mt-0.5 text-[14px] text-muted-foreground">{dia}</p>
        </div>
      </div>
      <dl className="mt-6 divide-y divide-border rounded-2xl border border-border bg-card">
        <Linha rotulo="Parcela">{tituloLegivel(titulo?.rotulo).replace(/^Parcela (?=\d)/, '').replace(/^Parcela única$/, 'Única')}<span className="font-normal text-muted-foreground">, vence {ddmmaaaa(titulo?.vencimento)}</span></Linha>
        {acrescimo > 0 && <Linha rotulo="Valor da parcela">{brl(r.valorCentavos)}{parcial ? <span className="font-normal text-muted-foreground"> de {brl(titulo.valorCentavos)}</span> : null}</Linha>}
        {r.multaCentavos > 0 && <Linha rotulo="Multa">{brl(r.multaCentavos)}</Linha>}
        {r.jurosCentavos > 0 && <Linha rotulo="Juros">{brl(r.jurosCentavos)}</Linha>}
        {dispensa && (
          <Linha rotulo="Multa e juros">Dispensados: {dispensa.motivo} ({brl((Number(dispensa.multaCentavos) || 0) + (Number(dispensa.jurosCentavos) || 0))})</Linha>
        )}
        {restante && (
          <Linha rotulo="Restante">{brl(restante.valorCentavos)}<span className="font-normal text-muted-foreground">, vence {ddmmaaaa(restante.vencimento)}, {SITUACAO[restante.status] || restante.status}</span></Linha>
        )}
        {semCodigos ? <Linha rotulo="Autorização e NSU">{falta('autorização e NSU', 'Não informados')}</Linha> : r.autorizacao && r.nsu ? (
          <Linha rotulo="Autorização e NSU">{r.autorizacao} e {r.nsu}</Linha>
        ) : (
          <>
            {(noCartao || r.autorizacao) && <Linha rotulo="Autorização">{r.autorizacao || falta('a autorização', 'Não informada')}</Linha>}
            {(noCartao || r.nsu) && <Linha rotulo="NSU">{r.nsu || falta('o NSU', 'Não informado')}</Linha>}
          </>
        )}
        {r.titularNome && (
          <Linha rotulo="Cartão de">{[r.titularNome, cpfFinal(r.titularCpf) && `CPF ${cpfFinal(r.titularCpf)}`].filter(Boolean).join(', ')}</Linha>
        )}
        {r.detalhe && <Linha rotulo="Detalhe">{r.detalhe}</Linha>}
        {r.obs && <Linha rotulo="Observação">{r.obs}</Linha>}
        <Linha rotulo="Recebido por">{r.porNome || 'Não informado'}</Linha>
        {/* A região viva existe desde a montagem, para o leitor de tela ler o código que o Gerar trouxe.
            É aria-live e não role="status": o primeiro role="status" da janela é o aviso do rodapé. */}
        <Linha rotulo="Comprovante" data-slot="ver-comprovante">
          <span aria-live="polite" aria-atomic="true">
            {comp.carregando ? <span className="font-normal text-muted-foreground">Procurando…</span>
              : comp.doc ? <span ref={codigoRef} tabIndex={-1} className="rounded outline-none focus-visible:anel-foco">{comp.doc.codigo}</span>
                : <span className="font-normal text-muted-foreground">{comp.erro ? 'Não deu para achar o comprovante agora.' : 'Ainda não gerado'}</span>}
          </span>
        </Linha>
      </dl>
      {erroDasNotas && <p className="mt-3 text-[14px] text-muted-foreground">Não deu para ler as notas fiscais agora.</p>}
    </>
  );

  const passoDoCartao = (
    <div data-slot="completar-cartao" className="mt-6 grid gap-4">
      <div>
        <PopupLabel htmlFor={autId}>Código de autorização</PopupLabel>
        <input
          id={autId}
          autoFocus={!r.autorizacao || gestor}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={CODIGO_CARTAO_MAX}
          readOnly={!gestor && Boolean(r.autorizacao)}
          value={aut}
          onChange={(e) => { setErro(''); setAut(limparCodigoCartao(e.target.value)); }}
          className={cn(POPUP_FIELD, 'num h-12 w-full uppercase read-only:text-muted-foreground')}
        />
      </div>
      <div>
        <PopupLabel htmlFor={nsuId}>NSU</PopupLabel>
        <input
          id={nsuId}
          autoFocus={!gestor && Boolean(r.autorizacao)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={CODIGO_CARTAO_MAX}
          readOnly={!gestor && Boolean(r.nsu)}
          value={nsu}
          onChange={(e) => { setErro(''); setNsu(limparCodigoCartao(e.target.value)); }}
          className={cn(POPUP_FIELD, 'num h-12 w-full uppercase read-only:text-muted-foreground')}
        />
      </div>
      {(comp.doc || !gestor) && (
        <PopupNote>
          {[
            comp.doc ? ((comp.doc.tituloIds?.length ?? 1) > 1 ? 'Vale para todas as parcelas deste recebimento e para o comprovante.' : 'Vale também para o comprovante.') : null,
            !gestor ? 'O que já foi preenchido só o gestor corrige.' : null,
          ].filter(Boolean).join(' ')}
        </PopupNote>
      )}
    </div>
  );

  const avisoDasNotas = avisoAoDesfazer(notas, hoje);
  const passoDeDesfazer = (
    <div className="mt-6 grid gap-4">
      <p className="num text-[15px] leading-snug">{brl(total)}, {tituloLegivel(titulo?.rotulo)}. A parcela volta a ficar em aberto.</p>
      {!restantePago && avisoDasNotas && <PopupNote>{avisoDasNotas}</PopupNote>}
      {titulo?.recebimento?.porId === 'stripe' && (
        <PopupNote>Desfazer aqui não devolve o dinheiro ao aluno. Para devolver, use o Devolver em Financeiro, STRONIX Pay, Pagamentos.</PopupNote>
      )}
      {restante?.status === 'aberto' && (
        <PopupNote>O restante de {brl(restante.valorCentavos)}, ainda em aberto, é cancelado junto.</PopupNote>
      )}
      {/* Com o restante pago não há o que escrever: o rodapé diz o que fazer antes. */}
      {!restantePago && (
        <div>
          <PopupLabel htmlFor={motivoId}>Motivo</PopupLabel>
          <textarea
            id={motivoId}
            autoFocus
            rows={3}
            value={motivo}
            onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
            placeholder="Por que o recebimento está sendo desfeito"
            className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
          />
        </div>
      )}
    </div>
  );

  const acoesDoRecibo = doFit ? (
    <p className="text-[13px] leading-snug text-muted-foreground">{FIT_NAO_MEXE}</p>
  ) : (
    <>
      {comp.doc ? (
        <ComprovanteAcoes grande lead={lead} appUser={appUser} comprovante={comp.doc} />
      ) : !comp.carregando && !comp.erro ? (
        <button type="button" onClick={gerar} aria-disabled={gerando || undefined} className={cn(BOTAO_CHEIO, BOTAO_GRANDE, 'flex-1')}>{gerando ? 'Gerando…' : 'Gerar comprovante'}</button>
      ) : <span className="flex-1" />}
      {gestor && (
        <DropdownMenu>
          <DropdownMenuTrigger ref={menuRef} aria-label="Mais ações do recebimento" className={cn(BOTAO_CONTORNO, BOTAO_GRANDE, 'w-11 shrink-0 px-0 data-[state=open]:bg-muted')}>
            <Ellipsis size={20} aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            side="top"
            sideOffset={8}
            className="z-[220] w-64 rounded-xl p-1.5"
            // O passo só abre depois de o menu fechar, senão o menu tiraria o foco do campo.
            onCloseAutoFocus={() => {
              const run = depoisDoMenu.current;
              depoisDoMenu.current = null;
              if (run) setTimeout(run, 0);
            }}
          >
            {corrige && (
              <DropdownMenuItem disabled={comp.carregando} onSelect={() => { depoisDoMenu.current = () => abrirCartao('menu'); }} className="h-11 cursor-pointer rounded-lg px-3 text-[14.5px]">Corrigir autorização e NSU</DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => { depoisDoMenu.current = abrirDesfazer; }} className="h-11 cursor-pointer rounded-lg px-3 text-[14.5px] text-rose-700 focus:text-rose-700 dark:text-rose-300 dark:focus:text-rose-300">Desfazer recebimento</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );

  const acoesDoPasso = (
    <>
      <PopupButton kind="ghost" className="h-11" onClick={voltar} disabled={busy}>Voltar</PopupButton>
      {completando
        ? <PopupButton className="h-11 flex-1" onClick={salvarCartao} disabled={busy || semMudanca || comp.erro}>{busy ? 'Salvando...' : 'Salvar'}</PopupButton>
        : <PopupButton kind="danger" className="h-11 flex-1" onClick={confirmar} disabled={busy || restantePago || !motivo.trim()}>{busy ? 'Desfazendo...' : 'Desfazer recebimento'}</PopupButton>}
    </>
  );

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose?.(); }}>
      <DialogContent
        overlayClassName="z-[210] bg-slate-900/40 backdrop-blur-[5px] dark:bg-black/60"
        className={cn(
          'z-[210] flex max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden rounded-[24px] border-border bg-popover p-0 text-popover-foreground shadow-2xl sm:max-h-[calc(100dvh-2rem)] [&>[data-slot=dialog-close]]:right-5 [&>[data-slot=dialog-close]]:top-5 max-lg:[&>[data-slot=dialog-close]]:bg-popover max-lg:[&>[data-slot=dialog-close]]:shadow-sm',
          comNotas
            ? cn('sm:max-w-[600px] lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)_auto]', notas.length > 1 ? 'lg:max-w-[1120px]' : 'lg:max-w-[920px]')
            : 'sm:max-w-[464px]',
        )}
        // O foco abre na janela: num botão, pareceria uma ação já escolhida.
        onOpenAutoFocus={(e) => { e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); }}
      >
        {/* No celular e no tablet é uma coluna só, com um rolador e os botões
            presos no pé; a partir do lg cada lado rola sozinho. */}
        <div className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto motion-safe:scroll-smooth [scrollbar-width:thin] dark:[color-scheme:dark]', comNotas && 'lg:contents')}>
          <div className="min-h-0 shrink-0 px-5 pb-5 pt-6 [scrollbar-width:thin] sm:px-8 sm:pt-8 lg:shrink lg:overflow-y-auto">
            <DialogTitle className="pr-8 font-display text-[28px] font-semibold leading-tight tracking-[-0.025em]">{desfazendo ? 'Desfazer recebimento' : completando ? 'Autorização e NSU' : 'Recebimento'}</DialogTitle>
            <DialogDescription className="mt-0.5 pr-8 text-[15px] [overflow-wrap:anywhere]">
              <b className="font-semibold text-foreground">{lead?.name || 'Lead sem nome'}</b>{contrato?.planName ? ` · ${contrato.planName}` : ''}
            </DialogDescription>
            {completando ? passoDoCartao : desfazendo ? passoDeDesfazer : recibo}
          </div>
          {comNotas && (
            <section
              aria-label={notas.length > 1 ? 'Notas fiscais' : 'Nota fiscal'}
              data-slot="ver-nota"
              inert={passo || undefined}
              className={cn('flex min-h-0 shrink-0 flex-col border-t border-border bg-background px-5 pb-5 pt-6 transition-opacity dark:bg-black/20 sm:px-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:shrink lg:border-l lg:border-t-0 lg:pb-8 lg:pt-9', passo && 'opacity-40 max-lg:hidden')}
            >
              <NotasDoRecebimento
                notas={notas}
                hoje={hoje}
                podeEmitir={can(appUser, ACTIONS.FIN_RECEBER)}
                podeCancelar={gestor}
                ocupadas={daNota.ocupadas}
                escolhida={notaEscolhida}
                onEscolher={setNotaEscolhida}
                onAcao={daNota.agir}
                onSair={onClose}
              />
            </section>
          )}
        </div>
        <div className="relative shrink-0 bg-popover px-5 pb-5 pt-3 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-5 before:bg-gradient-to-t before:from-popover before:to-transparent sm:px-8 sm:pb-7 lg:col-start-1 lg:row-start-2">
          {/* Existe desde o começo, para o leitor de tela ler o que falta quando muda. */}
          <p role="status" className="mb-2.5 text-[13.5px] leading-snug text-rose-700 empty:hidden dark:text-rose-300">{hint}</p>
          <div className="flex items-center gap-2">{passo ? acoesDoPasso : acoesDoRecibo}</div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
