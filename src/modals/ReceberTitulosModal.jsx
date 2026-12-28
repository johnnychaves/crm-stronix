// A tela Receber numa página só (desenho enxuto aprovado em 24/12/2026): à
// esquerda, as parcelas e como foi pago; à direita, num bloco só, o valor, o dia,
// a multa e o que falta. O raro (cartão de outra pessoa, ID da transação,
// observação) abre pelos links de "+". Recebe um ou vários títulos em aberto do
// mesmo contrato numa gravação só. As contas são do recebimento.js (distribuição,
// CPF e máscara de reais) e do acrescimo.js; a gravação, uma transação
// (receberTitulos).
import { useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertCircle, Check, ChevronDown, Ellipsis, Plus, X } from 'lucide-react';
import { BandeiraMarca, FormaIcone } from '../components/financeiro/MarcasDePagamento.jsx';
import { Campo, DiaCampo, LinhaDoResumo, LinhaDoValor } from '../components/financeiro/receberPartes.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/ui/button.jsx';
import { Checkbox } from '../components/ui/checkbox.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/ui/dropdown-menu.jsx';
import { RadioGroup, RadioGroupOption } from '../components/ui/radio-group.jsx';
import { Switch } from '../components/ui/switch.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { digitarReais } from '../lib/digitarReais.js';
import { fmtBRL } from '../lib/format.js';
import { BANDEIRAS, CODIGO_CARTAO_MAX, cpfFinal, cpfValido, ehCartao, lerReais, limparCodigoCartao, maskCpf, maskReais, PASSA_DO_TOTAL } from '../lib/financeiro/recebimento.js';
import { CREDITO, ddmmaaaa, destinoDaParcela, DETALHE, FORMAS_PRINCIPAIS, nomeDaForma, OUTRAS_FORMAS, OUTRO_MOTIVO, PAY, parcelasVisiveis, PARCELAS_MOSTRA } from '../lib/financeiro/receberTela.js';
import { acrescimosDosTitulos, distribuirComAcrescimo, FALTA_MOTIVO, MOTIVOS_DISPENSA, MOTIVO_DISPENSA_MAX, rotuloDaMulta, rotuloDosJuros } from '../lib/financeiro/acrescimo.js';
import { cobraAcrescimo, configFinanceiro } from '../lib/financeiro/config.js';
import { taxaDasLinhas, taxaDoRecebimento, textoDaTaxa } from '../lib/financeiro/taxa.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { acertarNotasDoRecebimento } from '../lib/notaFiscalApi.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { diasDeAtraso, hojeEmBrasilia, limiteDoCartao, tituloLegivel } from '../lib/financeiro/titulos.js';
import { receberTitulos } from '../lib/financeiro/titulosWrites.js';
import { payLigado } from '../lib/pay/link.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import { cartaoParaCobrar, cartaoTexto, cartaoVencido, recebeNoPay } from '../lib/pay/recorrencia.js';
import { ComprovanteAcoes } from '../components/financeiro/ComprovanteAcoes.jsx';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MUDOU_MARCADO = 'Uma parcela marcada mudou. Feche e abra de novo.';

const CAMPO = cn(POPUP_FIELD, 'h-11 w-full text-[16px] sm:text-[15px]');
const DICA = 'mt-1.5 block text-[12.5px] text-muted-foreground';
const LINK = 'rounded font-semibold text-brand-700 outline-none hover:underline focus-visible:anel-foco dark:text-[#9FBCFF]';
const FORMA = 'flex h-[92px] sm:h-[84px] flex-col items-center justify-center gap-2 rounded-2xl border px-1 text-[14px] font-medium leading-tight outline-none transition focus-visible:anel-foco';
const ESCOLHA_ON = 'border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600 dark:border-brand-500 dark:bg-brand-600/20 dark:text-[#9FBCFF] dark:ring-brand-500';
const ESCOLHA_OFF = 'border-border bg-card text-foreground hover:border-brand-300 dark:hover:border-brand-500/45';
const FUNDO_DO_VALOR = 'border-border bg-background lg:border-l dark:bg-black/20';

// `titulo` é o título clicado e começa marcado; `titulos` são os em aberto do
// mesmo contrato, na ordem de pagamento (sem eles, vale só o clicado).
// `agora` só para teste.
export function ReceberTitulosModal({ db, lead, appUser, titulo, titulos, contrato, marcados: marcadosIniciais = null, onClose, onDone, agora = null }) {
  const toast = useToast();
  // Multa e juros (Financeiro C): a configuração chega pelo contexto. Fora do
  // Provider é null, e o Receber fica como antes.
  const financeiro = useGeneralConfig()?.financeiro;
  const cfg = configFinanceiro(financeiro);
  // Com o Stronix 2.0, o App entrega `pronta` e `erro`: sem a configuração lida,
  // a conta do acréscimo sairia zerada, então o Receber espera.
  const cfgFalta = !financeiro || !hasModule(appUser?.tenantModules, MODULES.FALTOSOS) ? ''
    : financeiro.erro ? 'Não deu para ler multa e juros. Recarregue a página.'
      : financeiro.pronta === false ? 'Carregando multa e juros…' : '';
  const hoje = hojeEmBrasilia(agora || new Date());
  // A ordem de pagamento é daqui, e não do chamador: ordem do título e, no empate, vencimento.
  const lista = useMemo(() => {
    const base = titulos?.length ? titulos : [titulo];
    return [...base].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.vencimento).localeCompare(String(b.vencimento)));
  }, [titulos, titulo]);
  const limite = limiteDoCartao(contrato);
  // `marcados` abre com mais de um título marcado (as vencidas do item da fila
  // de cobrança); o id que não está na lista fica de fora.
  const [sel, setSel] = useState(() => {
    const ids = (marcadosIniciais || []).filter((id) => lista.some((t) => t.id === id));
    return ids.length ? ids : [titulo.id];
  });
  // As que abriram marcadas ficam na lista mesmo depois de desmarcadas.
  const [fixas] = useState(sel);
  const [verTodas, setVerTodas] = useState(false);
  // null acompanha o total; o que a pessoa digita vale até ela voltar para o total.
  const [valorDigitado, setValorDigitado] = useState(null);
  const [forma, setForma] = useState(null);
  const [bandeira, setBandeira] = useState(null);
  const [vezes, setVezes] = useState(1);
  const [aut, setAut] = useState('');
  const [nsu, setNsu] = useState('');
  const [detalhe, setDetalhe] = useState('');
  const [terceiro, setTerceiro] = useState(false);
  const [tNome, setTNome] = useState('');
  const [tCpf, setTCpf] = useState('');
  const [verDetalhe, setVerDetalhe] = useState(false);
  const [verObs, setVerObs] = useState(false);
  const [data, setData] = useState(hoje);
  const [restoDigitado, setRestoDigitado] = useState(null);
  const [obs, setObs] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [fim, setFim] = useState(null);
  const [cobrar, setCobrar] = useState(true);
  const [motivo, setMotivo] = useState('');
  const [motivoLivre, setMotivoLivre] = useState('');
  const enviando = useRef(false);
  const base = useId();
  const id = (nome) => `${base}-${nome}`;

  // STRONIX Pay: no plano com recorrência, quem recebe cobra agora no cartão que
  // o aluno cadastrou, também a parcela que ainda não venceu.
  const temPay = payLigado(appUser) && recebeNoPay(contrato);
  const guardado = temPay ? cartaoParaCobrar(contrato) : null;
  const noGuardado = forma === PAY;
  const cartao = ehCartao(forma);
  const motivoAcr = (motivo === OUTRO_MOTIVO ? motivoLivre : motivo).trim();
  const marcados = lista.filter((t) => sel.includes(t.id));
  // Um título marcado que saiu da lista (pago ou cancelado em outra aba) não
  // some da seleção em silêncio: o total dá lugar ao aviso e o Receber trava.
  // Enquanto grava (e depois), a própria gravação tira os títulos da lista.
  const mudouMarcado = !busy && !fim && sel.some((id) => !lista.some((t) => t.id === id));
  const somaCentavos = marcados.reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);
  // O acréscimo é pago primeiro e por inteiro (distribuirComAcrescimo). O atraso
  // conta até a data do recebimento, como na gravação, e não até hoje.
  const diaDoPagamento = ISO.test(data) && data <= hoje ? data : hoje;
  const acr = acrescimosDosTitulos(noGuardado ? [] : marcados, { hoje: diaDoPagamento, config: cfg });
  const acrCobrado = cobrar ? acr.totalCentavos : 0;
  const devidoCentavos = somaCentavos + acrCobrado;
  const valorTexto = valorDigitado ?? (devidoCentavos > 0 ? maskReais(String(devidoCentavos)) : '');
  const recebidoCentavos = lerReais(valorTexto);
  const dist = distribuirComAcrescimo(marcados, recebidoCentavos, cobrar ? acr.porId : {});
  const dispensando = !cobrar && acr.totalCentavos > 0;
  // A taxa da maquininha (Financeiro C, PR 3): só mostra, não muda o valor
  // cobrado. É a soma das taxas de cada título, como a gravação guarda.
  const pctTaxa = forma && !noGuardado ? taxaDoRecebimento({ forma, vezesCartao: forma === CREDITO ? vezes : 1, config: cfg }) : 0;
  const taxaCentavos = dist.problema ? 0 : taxaDasLinhas(dist.linhas, pctTaxa);
  const parte = dist.linhas.find((l) => l.pagoCentavos > 0 && l.ficaCentavos > 0) || null;
  const venceParte = parte ? marcados.find((t) => t.id === parte.id)?.vencimento : null;
  const vencResto = restoDigitado ?? (venceParte && venceParte > hoje ? venceParte : hoje);
  const temVencida = marcados.some((t) => diasDeAtraso(t, hoje) > 0);
  const cpfRuim = tCpf.replace(/\D/g, '').length === 11 && !cpfValido(tCpf);
  const baseParcela = recebidoCentavos > 0 ? recebidoCentavos : somaCentavos;
  // O problema do valor aparece no próprio campo, mesmo com outra coisa faltando antes.
  const problemaDoValor = !marcados.length ? '' : dist.problema === PASSA_DO_TOTAL ? 'O valor passa do total das parcelas marcadas.' : dist.problema || '';

  // O que falta e o campo que resolve: o aviso do rodapé leva até ele.
  const [falta, onde] = mudouMarcado ? [MUDOU_MARCADO]
    : cfgFalta ? [cfgFalta]
      : !marcados.length ? ['Marque ao menos uma parcela.', 'parcelas']
        : !forma ? ['Escolha a forma de pagamento.', 'formas']
          : noGuardado && !guardado ? ['Esse plano ainda não tem cartão cadastrado.']
          : cartao && !bandeira ? ['Escolha a bandeira do cartão.', 'bandeiras']
            : cartao && terceiro && !tNome.trim() ? ['Informe o nome do titular do cartão.', 'nome']
              : cartao && terceiro && !cpfValido(tCpf) ? ['Informe um CPF válido do titular do cartão.', 'cpf']
                : dispensando && !motivoAcr ? [FALTA_MOTIVO, motivo === OUTRO_MOTIVO ? 'motivo-livre' : 'motivo']
                  : problemaDoValor ? [problemaDoValor, 'valor']
                    : !ISO.test(data) ? ['Informe a data do recebimento.', 'data']
                      : data > hoje ? ['A data do recebimento não pode ser futura.', 'data']
                        : parte && !ISO.test(vencResto) ? ['Informe o vencimento do restante.', 'resto']
                          : parte && vencResto < hoje ? ['O vencimento do restante não pode ser antes de hoje.', 'resto']
                            : [''];
  const focar = (nome) => {
    const el = document.getElementById(id(nome));
    (el?.matches('input, select, button') ? el : el?.querySelector('[role="radio"], [role="checkbox"]'))?.focus();
  };

  // Qualquer mudança no formulário tira o erro da gravação anterior.
  const mudar = (fn) => (v) => { setErro(''); fn(v); };

  // No cartão cadastrado cada parcela é uma cobrança, então vai uma por vez.
  const marcar = (novos) => { setErro(''); setSel(noGuardado ? novos.slice(-1) : novos); };
  const todas = marcados.length === lista.length;
  const visiveis = parcelasVisiveis(lista, fixas, verTodas);
  const escondidas = lista.length - visiveis.length;
  // O botão some ao mostrar o resto: o foco vai para a primeira que apareceu.
  const mostrarTodas = () => {
    const primeira = lista.find((t) => !visiveis.includes(t));
    flushSync(() => setVerTodas(true));
    document.getElementById(`tit-${primeira.id}`)?.focus();
  };

  const escolherForma = (nova) => {
    setErro('');
    setForma(nova);
    setDetalhe('');
    setVerDetalhe(false);
    if (!ehCartao(nova)) {
      setBandeira(null);
      setTerceiro(false);
      setTNome('');
      setTCpf('');
      setAut('');
      setNsu('');
    }
    if (nova !== CREDITO) setVezes(1);
    if (nova === PAY) {
      setValorDigitado(null);
      setData(hoje);
      setSel((antes) => lista.filter((t) => antes.includes(t.id)).slice(0, 1).map((t) => t.id));
    }
  };
  // Tirar um campo do "+" apaga o que estava nele, e o foco volta ao link.
  const tirar = (nome, limpar) => {
    flushSync(() => { setErro(''); limpar(); });
    focar(`mais-${nome}`);
  };
  const voltarAoTotal = () => {
    flushSync(() => { setErro(''); setValorDigitado(null); });
    focar('valor');
  };
  const digitarValor = (novo) => {
    setErro('');
    setValorDigitado(devidoCentavos > 0 && lerReais(novo) === devidoCentavos ? null : novo);
  };

  const confirmar = async () => {
    if (enviando.current || busy || falta) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    const credito = forma === CREDITO;
    const recebimento = {
      valorCentavos: recebidoCentavos,
      forma,
      vezesCartao: credito ? vezes : null,
      bandeira: cartao ? bandeira : null,
      autorizacao: cartao ? aut : null,
      nsu: cartao ? nsu : null,
      detalhe: !cartao && DETALHE[forma] ? detalhe : null,
      obs,
      titularNome: cartao && terceiro ? tNome : null,
      titularCpf: cartao && terceiro ? tCpf : null,
      data,
      vencimentoRestante: parte ? vencResto : null,
    };
    try {
      const feito = await receberTitulos({
        db, lead, appUser, titulos: marcados, recebimento,
        config: cfg, cobrarAcrescimo: cobrar, motivoDispensa: dispensando ? motivoAcr : '', agora: agora || new Date(),
        plano: contrato?.planName ?? null,
      });
      acertarNotasDoRecebimento(financeiro?.notaFiscal, marcados.map((t) => t.id));
      toast.success('Recebimento registrado.');
      setFim({
        linhas: dist.linhas.map((l) => ({ ...l, rotulo: marcados.find((t) => t.id === l.id)?.rotulo })),
        restanteCentavos: dist.restanteCentavos,
        vencResto: parte ? vencResto : null,
        valorCentavos: recebidoCentavos,
        forma: nomeDaForma(forma),
        bandeira: cartao ? bandeira : null,
        vezes: credito ? vezes : null,
        titular: cartao && terceiro ? { nome: tNome.trim(), cpf: cpfFinal(tCpf) } : null,
        aut: cartao ? aut.trim() : '',
        nsu: cartao ? nsu.trim() : '',
        data,
        acrescimoCentavos: acrCobrado,
        dispensa: dispensando ? motivoAcr : null,
        // O comprovante criado na mesma transação (Financeiro C, PR 2).
        comprovante: feito?.comprovante ?? null,
      });
    } catch (e) {
      if (!e?.code) console.error('Erro ao receber os títulos:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
    }
    enviando.current = false;
    setBusy(false);
  };

  // A cobrança é do servidor, que também dá a baixa. A recusa fica na janela,
  // para a pessoa escolher outra forma ali mesmo.
  const cobrarNoGuardado = async () => {
    if (enviando.current || busy || falta) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    const t = marcados[0];
    try {
      const r = await chamarPay('pay-rec-cobrar', { contratoId: contrato.id, tituloId: t.id });
      if (r.resultado === 'recusado') setErro(`Cartão recusado. ${r.motivo || 'O banco não aprovou'}. Nada foi cobrado. Escolha outra forma ou troque o cartão em Mais ações.`);
      else if (r.resultado === 'conferir') setErro('O cartão foi cobrado, mas a parcela mudou no meio. Veja em Financeiro, STRONIX Pay, aba Links.');
      else if (r.resultado !== 'pago') setErro('A Stripe ainda não respondeu. Tente de novo em instantes: a parcela não é cobrada duas vezes.');
      else {
        acertarNotasDoRecebimento(financeiro?.notaFiscal, [t.id]);
        setFim({
          linhas: [{ id: t.id, rotulo: t.rotulo, pagoCentavos: t.valorCentavos, ficaCentavos: 0 }],
          restanteCentavos: 0, valorCentavos: t.valorCentavos, forma: cartaoTexto(guardado), data: hoje, acrescimoCentavos: 0,
          comprovante: r.comprovante ?? null,
        });
      }
    } catch (e) {
      setErro(e.message);
    }
    enviando.current = false;
    setBusy(false);
  };

  const fechar = () => (fim ? onDone?.() : onClose?.());

  const outra = OUTRAS_FORMAS.includes(forma) ? forma : null;

  const mais = (nome, texto, abrir) => (
    <button key={nome} id={id(`mais-${nome}`)} type="button" onClick={abrir} className={cn(LINK, 'flex h-9 items-center gap-1 text-[14px]')}>
      <Plus className="size-4" aria-hidden="true" />{texto}
    </button>
  );
  const botaoTirar = (nome, texto, limpar) => (
    <button type="button" aria-label={`Tirar ${texto}`} onClick={() => tirar(nome, limpar)} className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">
      <X className="size-4" aria-hidden="true" />
    </button>
  );

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !busy) fechar(); }}>
      <DialogContent
        overlayClassName="z-[210] bg-slate-900/40 backdrop-blur-[5px] dark:bg-black/60"
        className={cn(
          'z-[210] flex flex-col gap-0 overflow-hidden rounded-[24px] border-border bg-popover p-0 text-popover-foreground shadow-2xl [&>[data-slot=dialog-close]]:right-5 [&>[data-slot=dialog-close]]:top-5',
          fim ? 'max-h-[calc(100dvh-2rem)] sm:max-w-[480px]'
            : 'h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] sm:max-w-[calc(100%-2rem)] lg:grid lg:h-[min(700px,calc(100dvh-2rem))] lg:max-w-[1160px] lg:grid-cols-[minmax(0,1fr)_392px] lg:grid-rows-[auto_minmax(0,1fr)_auto]',
        )}
        // O foco fica na janela: numa opção, o anel pareceria uma escolha já feita.
        onOpenAutoFocus={(e) => { e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); }}
      >
        {fim ? <Resumo fim={fim} lead={lead} appUser={appUser} onConcluir={fechar} /> : (
          <>
            <div className="px-5 pb-4 pt-5 sm:px-8 sm:pt-7">
              <DialogTitle className="font-display text-[28px] font-semibold leading-tight tracking-[-0.025em]">Receber</DialogTitle>
              <DialogDescription className="mt-0.5 truncate pr-10 text-[15px]">
                <b className="font-semibold text-foreground">{lead?.name}</b>{contrato?.planName ? ` · ${contrato.planName}` : ''}
              </DialogDescription>
            </div>

            {/* No celular e no tablet é uma coluna só, com um rolador; a partir do
                lg o contêiner some e cada lado rola sozinho. */}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:thin] lg:contents dark:[color-scheme:dark]">
              <div className="flex min-h-0 shrink-0 flex-col gap-5 px-5 pb-7 pt-1 [scrollbar-width:thin] sm:px-8 lg:row-span-2 lg:shrink lg:overflow-y-auto">
                <div id={id('parcelas')} role="group" aria-label="Parcelas a receber" className="shrink-0 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                  {visiveis.map((t) => {
                    const on = sel.includes(t.id);
                    const atraso = diasDeAtraso(t, hoje);
                    // Uma parcela só, já marcada, não tem o que escolher.
                    const sozinha = lista.length === 1 && on;
                    const Linha = sozinha ? 'div' : 'label';
                    const destino = on && marcados.length > 1 ? destinoDaParcela(dist.linhas.find((l) => l.id === t.id), brl) : '';
                    return (
                      <Linha
                        key={t.id}
                        {...(sozinha ? {} : { htmlFor: `tit-${t.id}` })}
                        className={cn('flex min-h-[54px] items-center gap-3 px-4 py-2 transition', !sozinha && 'cursor-pointer', !sozinha && (on ? 'bg-brand-50/70 dark:bg-brand-600/12' : 'hover:bg-muted/60 dark:hover:bg-white/[0.03]'))}
                      >
                        {!sozinha && <Checkbox id={`tit-${t.id}`} checked={on} onCheckedChange={() => marcar(on ? sel.filter((x) => x !== t.id) : [...sel, t.id])} className="size-5 rounded-md border-slate-400 dark:border-white/40" />}
                        <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
                          <span className="block text-[15px] font-medium">{tituloLegivel(t.rotulo)}</span>
                          <span className={cn('block text-[13px]', atraso > 0 ? 'font-medium text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>
                            {atraso > 0 ? `venceu há ${atraso} ${atraso === 1 ? 'dia' : 'dias'}` : `vence em ${ddmmaaaa(t.vencimento)}`}
                          </span>
                        </span>
                        <span className="text-right">
                          <b className="num block text-[15px] font-semibold">{brl(t.valorCentavos)}</b>
                          {destino && <span data-slot="destino" className="num block text-[13px] font-medium text-amber-800 dark:text-amber-200">{destino}</span>}
                        </span>
                      </Linha>
                    );
                  })}
                  {lista.length > PARCELAS_MOSTRA && (
                    <div className="flex h-11 items-center justify-between gap-4 px-4 text-[14px]">
                      {escondidas > 0
                        ? <button type="button" onClick={mostrarTodas} className={cn(LINK, 'flex items-center gap-1.5')}>Mostrar mais {escondidas}<ChevronDown className="size-4" aria-hidden="true" /></button>
                        : <span />}
                      {!noGuardado && <button type="button" onClick={() => { setVerTodas(true); marcar(todas ? [] : lista.map((t) => t.id)); }} className={LINK}>{todas ? 'Desmarcar todas' : 'Marcar todas'}</button>}
                    </div>
                  )}
                </div>

                <section aria-labelledby={id('como')}>
                  <h3 id={id('como')} className="mb-2.5 text-[17px] font-semibold tracking-[-0.01em]">{temPay ? 'Forma de pagamento' : 'Como foi pago?'}</h3>
                  <div id={id('formas')} className={cn('grid grid-cols-3 gap-2 sm:gap-2.5', temPay ? 'sm:grid-cols-6' : 'sm:grid-cols-5')}>
                    <RadioGroup value={forma ?? ''} onValueChange={escolherForma} aria-label="Forma de pagamento" className="contents">
                      {temPay && (
                        <RadioGroupOption value={PAY} className={cn(FORMA, temPay && 'sm:h-[92px]', noGuardado ? ESCOLHA_ON : ESCOLHA_OFF)}>
                          <FormaIcone forma={PAY} />{PAY}
                        </RadioGroupOption>
                      )}
                      {FORMAS_PRINCIPAIS.map(({ valor, nome }) => (
                        <RadioGroupOption key={valor} value={valor} className={cn(FORMA, temPay && 'sm:h-[92px]', forma === valor ? ESCOLHA_ON : ESCOLHA_OFF)}>
                          <FormaIcone forma={valor} />{nome}
                        </RadioGroupOption>
                      ))}
                    </RadioGroup>
                    <DropdownMenu>
                      <DropdownMenuTrigger aria-label={outra ? `${outra}, trocar a forma` : 'Outra forma'} className={cn(FORMA, temPay && 'sm:h-[92px]', outra ? ESCOLHA_ON : ESCOLHA_OFF)}>
                        {outra ? <FormaIcone forma={outra} /> : <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-muted text-muted-foreground dark:bg-white/10"><Ellipsis className="size-5" /></span>}
                        {outra || 'Outra'}
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="z-[230] min-w-[220px] rounded-xl border-border p-1.5">
                        {OUTRAS_FORMAS.map((valor) => (
                          <DropdownMenuItem key={valor} onSelect={() => escolherForma(valor)} className="h-12 gap-3 rounded-lg px-2 text-[15px]">
                            <FormaIcone forma={valor} />{valor}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {noGuardado && (
                    <div data-slot="cartoes-cadastrados" className="recebe-entra mt-5">
                      <h4 id={id('cartoes')} className="mb-2 text-[13px] font-medium text-muted-foreground">Cartões cadastrados</h4>
                      {guardado ? (
                        <RadioGroup value="cartao" aria-labelledby={id('cartoes')} className="block">
                          <RadioGroupOption value="cartao" className={cn('flex min-h-[72px] w-full items-center gap-3.5 rounded-2xl border px-4 py-3 text-left outline-none transition focus-visible:anel-foco', ESCOLHA_ON)}>
                            <BandeiraMarca bandeira={guardado.bandeira} />
                            <span className="min-w-0 flex-1">
                              <span className="num block text-[15px] font-semibold">{cartaoTexto(guardado)}</span>
                              <span className="num block text-[13px] text-muted-foreground">{!guardado.venceEm ? 'Cobra agora' : `${cartaoVencido(guardado, hoje) ? 'Venceu em' : 'Vale até'} ${guardado.venceEm.split('-').reverse().join('/')}`}</span>
                            </span>
                            <Check className="size-5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
                          </RadioGroupOption>
                        </RadioGroup>
                      ) : (
                        <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-[14px] text-muted-foreground">Nenhum cartão cadastrado. Mande o link para o aluno em Mais ações, Cartão.</p>
                      )}
                    </div>
                  )}

                  {cartao && (
                    <div className="recebe-entra mt-4 flex flex-col gap-4">
                      <RadioGroup id={id('bandeiras')} value={bandeira ?? ''} onValueChange={mudar(setBandeira)} aria-label="Bandeira do cartão" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                        {BANDEIRAS.map((b) => (
                          <RadioGroupOption key={b} value={b} className={cn('flex h-[62px] flex-col items-center justify-center gap-1 rounded-xl border px-1 text-[12.5px] font-medium transition', bandeira === b ? ESCOLHA_ON : ESCOLHA_OFF)}>
                            <BandeiraMarca bandeira={b} />{b === 'American Express' ? 'Amex' : b}
                          </RadioGroupOption>
                        ))}
                      </RadioGroup>
                      {/* Autorização e NSU são opcionais: só letras e números, em
                          maiúscula, e dá para completar depois na ficha. */}
                      <div data-slot="codigos-cartao" className={cn('grid grid-cols-2 gap-3', forma === CREDITO && 'sm:grid-cols-3')}>
                        {forma === CREDITO && (
                          <Campo id={id('vezes')} rotulo="Vezes" className="col-span-2 sm:col-span-1">
                            <select id={id('vezes')} value={vezes} onChange={(e) => mudar(setVezes)(Number(e.target.value))} className={cn(CAMPO, 'num')}>
                              {Array.from({ length: limite }, (_, i) => i + 1).map((n) => (
                                <option key={n} value={n}>{n}x de {brl(Math.round(baseParcela / n))}</option>
                              ))}
                            </select>
                          </Campo>
                        )}
                        <Campo id={id('aut')} rotulo="Autorização" opcional>
                          <input id={id('aut')} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={CODIGO_CARTAO_MAX} value={aut} onChange={(e) => mudar(setAut)(limparCodigoCartao(e.target.value))} className={cn(CAMPO, 'num uppercase')} />
                        </Campo>
                        <Campo id={id('nsu')} rotulo="NSU" opcional>
                          <input id={id('nsu')} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={CODIGO_CARTAO_MAX} value={nsu} onChange={(e) => mudar(setNsu)(limparCodigoCartao(e.target.value))} className={cn(CAMPO, 'num uppercase')} />
                        </Campo>
                      </div>
                      {terceiro && (
                        <div className="recebe-entra">
                          <div className="flex items-start gap-1">
                            <div className="grid flex-1 gap-3 sm:grid-cols-2">
                              <Campo id={id('nome')} rotulo="Nome do titular do cartão">
                                <input id={id('nome')} autoFocus autoComplete="off" maxLength={80} value={tNome} onChange={(e) => mudar(setTNome)(e.target.value)} className={CAMPO} />
                              </Campo>
                              <Campo id={id('cpf')} rotulo="CPF do titular">
                                <input
                                  id={id('cpf')}
                                  inputMode="numeric"
                                  autoComplete="off"
                                  placeholder="000.000.000-00"
                                  aria-describedby={id('cpf-aviso')}
                                  aria-invalid={cpfRuim || undefined}
                                  value={tCpf}
                                  onChange={(e) => mudar(setTCpf)(maskCpf(e.target.value))}
                                  className={cn(CAMPO, 'num', cpfRuim && 'border-rose-500')}
                                />
                              </Campo>
                            </div>
                            <span className="pt-6">{botaoTirar('terceiro', 'o cartão de outra pessoa', () => { setTerceiro(false); setTNome(''); setTCpf(''); })}</span>
                          </div>
                          <p id={id('cpf-aviso')} className={cn(DICA, cpfRuim && 'font-medium text-rose-700 dark:text-rose-300')}>
                            {cpfRuim ? 'CPF inválido.' : 'O contrato trata de cartão de terceiro. Confira a cláusula antes de aceitar.'}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {verDetalhe && DETALHE[forma] && (
                    <div className="recebe-entra mt-4 flex items-end gap-1">
                      <Campo id={id('detalhe')} rotulo={DETALHE[forma]} className="flex-1">
                        <input id={id('detalhe')} autoFocus autoComplete="off" maxLength={40} value={detalhe} onChange={(e) => mudar(setDetalhe)(e.target.value)} className={CAMPO} />
                      </Campo>
                      {botaoTirar('detalhe', DETALHE[forma], () => { setVerDetalhe(false); setDetalhe(''); })}
                    </div>
                  )}
                  {verObs && (
                    <div className="recebe-entra mt-4 flex items-end gap-1">
                      <Campo id={id('obs')} rotulo="Observação" className="flex-1">
                        <input id={id('obs')} autoFocus autoComplete="off" maxLength={300} value={obs} onChange={(e) => mudar(setObs)(e.target.value)} className={CAMPO} />
                      </Campo>
                      {botaoTirar('obs', 'a observação', () => { setVerObs(false); setObs(''); })}
                    </div>
                  )}
                  {forma && !noGuardado && (
                    <div className="mt-3 flex flex-wrap gap-x-6">
                      {cartao && !terceiro && mais('terceiro', 'Cartão de outra pessoa', () => mudar(setTerceiro)(true))}
                      {DETALHE[forma] && !verDetalhe && mais('detalhe', DETALHE[forma], () => setVerDetalhe(true))}
                      {!verObs && mais('obs', 'Observação', () => setVerObs(true))}
                    </div>
                  )}
                </section>
              </div>

              <section aria-label="Valor e data" className={cn(FUNDO_DO_VALOR, 'min-h-0 shrink-0 border-t px-5 pb-5 pt-5 [scrollbar-width:thin] sm:px-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:shrink lg:overflow-y-auto lg:border-t-0 lg:px-7 lg:pb-3 lg:pt-[68px]')}>
                {noGuardado ? (
                  <div className="recebe-entra">
                    <p className="text-[14px] font-medium text-muted-foreground">Vai ser cobrado</p>
                    <p className="num mt-2 font-display text-[44px] font-semibold leading-none tracking-[-0.035em]">{brl(somaCentavos)}</p>
                    <dl className="mt-6 divide-y divide-border rounded-2xl border border-border bg-card text-[14px]">
                      {[
                        ['Cartão', guardado ? cartaoTexto(guardado) : 'Nenhum'],
                        ...(marcados[0] ? [['Parcela', tituloLegivel(marcados[0].rotulo)], [temVencida ? 'Venceu em' : 'Vencimento', ddmmaaaa(marcados[0].vencimento)]] : []),
                        ['Cobrança', 'Hoje, em 1x'],
                      ].map(([nome, valor]) => (
                        <div key={nome} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5"><dt className="text-muted-foreground">{nome}</dt><dd className="num text-right font-semibold">{valor}</dd></div>
                      ))}
                    </dl>
                    <p className="mt-3 px-1 text-[13px] text-muted-foreground">
                      {temVencida && cobraAcrescimo(cfg) ? 'No cartão cadastrado a parcela vai sem multa nem juros.' : 'Uma parcela por vez. O valor cai na conta da Stripe.'}
                    </p>
                  </div>
                ) : (
                  <>
                <label htmlFor={id('valor')} className="block text-[14px] font-medium text-muted-foreground">Valor recebido</label>
                <div className="mt-1.5 flex h-[68px] items-center gap-2 rounded-2xl border border-border bg-card px-4 transition focus-within:border-brand-600 focus-within:ring-1 focus-within:ring-brand-600 dark:focus-within:border-brand-500 dark:focus-within:ring-brand-500">
                  <span aria-hidden="true" className="font-display text-[20px] font-medium text-muted-foreground">R$</span>
                  <input
                    id={id('valor')}
                    inputMode="numeric"
                    autoComplete="off"
                    aria-describedby={id('valor-dica')}
                    aria-invalid={Boolean(problemaDoValor) || undefined}
                    value={valorTexto}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => digitarValor(digitarReais(e))}
                    className="num w-full min-w-0 bg-transparent font-display text-[34px] font-semibold leading-none tracking-[-0.035em] text-foreground outline-none"
                  />
                </div>
                <p id={id('valor-dica')} className={cn('mt-2 text-[13px]', problemaDoValor ? 'font-medium text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>
                  {problemaDoValor || (marcados.length > 0 && valorDigitado === null ? 'É o total. Entrou menos? Troque aqui.' : '')}
                </p>
                {marcados.length > 0 && valorDigitado !== null && (
                  <button type="button" onClick={voltarAoTotal} className={cn(LINK, 'num text-[13px]')}>Voltar para o total, {brl(devidoCentavos)}</button>
                )}

                <div className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
                  <LinhaDoValor id={id('data')} rotulo="Dia do pagamento">
                    <DiaCampo id={id('data')} valor={data} onChange={mudar(setData)} hoje={hoje} max={hoje} />
                  </LinhaDoValor>
                  {acr.totalCentavos > 0 && (
                    <div data-slot="acrescimo">
                      <LinhaDoValor id={id('cobrar')} rotulo="Cobrar multa e juros">
                        <b className={cn('num text-[15px] font-semibold', !cobrar && 'text-muted-foreground line-through')}>{brl(acr.totalCentavos)}</b>
                        <Switch id={id('cobrar')} checked={cobrar} onCheckedChange={(ligado) => { setErro(''); setCobrar(ligado); setMotivo(''); setMotivoLivre(''); }} />
                      </LinhaDoValor>
                      {cobrar && (
                        <p className="num -mt-1.5 px-4 pb-3 text-[13px] text-muted-foreground">
                          {acr.multaCentavos > 0 && <span className="block">{rotuloDaMulta(cfg)}: {brl(acr.multaCentavos)}</span>}
                          {acr.jurosCentavos > 0 && <span className="block">{rotuloDosJuros(cfg, acr)}: {brl(acr.jurosCentavos)}</span>}
                        </p>
                      )}
                      {!cobrar && (
                        <div className="recebe-entra px-4 pb-3">
                          <select id={id('motivo')} aria-label="Por que não cobrar?" value={motivo} onChange={(e) => mudar(setMotivo)(e.target.value)} className={cn(CAMPO, 'dark:bg-ink-900')}>
                            <option value="">Por que não cobrar?</option>
                            {[...MOTIVOS_DISPENSA, OUTRO_MOTIVO].map((m) => <option key={m} value={m}>{m}</option>)}
                          </select>
                          {motivo === OUTRO_MOTIVO && (
                            <input id={id('motivo-livre')} autoFocus aria-label="Escreva o motivo" placeholder="Escreva o motivo" autoComplete="off" maxLength={MOTIVO_DISPENSA_MAX} value={motivoLivre} onChange={(e) => mudar(setMotivoLivre)(e.target.value)} className={cn(CAMPO, 'mt-2')} />
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {parte && (
                    <div className="recebe-entra">
                      <LinhaDoValor
                        id={id('resto')}
                        rotulo={`Faltam ${brl(parte.ficaCentavos)}`}
                        apoio={marcados.length > 1 ? `da ${tituloLegivel(marcados.find((t) => t.id === parte.id)?.rotulo)}, vencem em` : 'Vencem em'}
                      >
                        <DiaCampo id={id('resto')} valor={vencResto} onChange={mudar(setRestoDigitado)} hoje={hoje} min={hoje} />
                      </LinhaDoValor>
                    </div>
                  )}
                </div>
                {temVencida && !cobraAcrescimo(cfg) && (
                  <p className="recebe-entra mt-3 px-1 text-[13px] text-muted-foreground">Há parcela vencida. Ela entra sem juros nem multa por atraso.</p>
                )}
                {taxaCentavos > 0 && <p data-slot="taxa" className="num mt-3 px-1 text-[13px] text-muted-foreground">{textoDaTaxa(taxaCentavos, pctTaxa)}</p>}
                  </>
                )}
              </section>
            </div>

            <div className={cn(FUNDO_DO_VALOR, 'flex flex-col gap-3 border-t px-5 pb-5 pt-3 sm:px-8 lg:col-start-2 lg:row-start-3 lg:border-t-0 lg:px-7 lg:pb-7')}>
              {erro && <p role="alert" className="text-[14px] font-medium text-rose-700 dark:text-rose-300">{erro}</p>}
              <div role="status" className="text-[14px] font-medium text-amber-800 empty:hidden dark:text-amber-200">
                {falta && (onde
                  ? <button type="button" onClick={() => focar(onde)} className="flex items-start gap-2 rounded text-left outline-none hover:underline focus-visible:anel-foco"><AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{falta}</button>
                  : <span className="flex items-start gap-2"><AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{falta}</span>)}
              </div>
              {/* aria-disabled, e não disabled: o foco não cai no body ao gravar nem
                  quando falta algo, e o clique leva ao campo que falta. */}
              <Button
                type="button"
                data-slot="receber"
                onClick={() => (falta ? onde && focar(onde) : noGuardado ? cobrarNoGuardado() : confirmar())}
                aria-disabled={busy || Boolean(falta) || undefined}
                className="num h-[54px] w-full rounded-2xl text-[17px] font-semibold focus-visible:anel-foco aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
              >
                {noGuardado ? (busy ? 'Cobrando no cartão…' : `Cobrar ${brl(somaCentavos)} no cartão`) : busy ? 'Recebendo…' : recebidoCentavos > 0 && !mudouMarcado ? `Receber ${brl(recebidoCentavos)}` : 'Receber'}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// O que foi registrado, com o código do comprovante, Enviar, Imprimir e Fechar.
// O modal não fecha sozinho: o Fechar, o Esc e o X (pelo `fechar`) chamam o onDone.
function Resumo({ fim, lead, appUser, onConcluir }) {
  const parte = fim.restanteCentavos > 0;
  const pagas = fim.linhas.filter((l) => l.pagoCentavos > 0).length;
  const linhas = [
    ...fim.linhas.map((l) => [tituloLegivel(l.rotulo), l.pagoCentavos <= 0 ? 'Segue em aberto' : l.ficaCentavos > 0 ? `${brl(l.pagoCentavos)}, em parte` : brl(l.pagoCentavos)]),
    ...(fim.acrescimoCentavos > 0 ? [['Multa e juros', brl(fim.acrescimoCentavos)]] : []),
    ...(fim.dispensa ? [['Multa e juros', `Dispensados: ${fim.dispensa}`]] : []),
    ...(parte ? [[`Restante, vence em ${ddmmaaaa(fim.vencResto)}`, brl(fim.restanteCentavos)]] : []),
    ...(fim.titular ? [['Titular do cartão', `${fim.titular.nome}, CPF ${fim.titular.cpf}`]] : []),
    ...(fim.aut ? [['Autorização', fim.aut]] : []),
    ...(fim.nsu ? [['NSU', fim.nsu]] : []),
    ...(fim.comprovante ? [['Comprovante', fim.comprovante.codigo]] : []),
  ];
  return (
    <div className="recebe-resumo flex flex-col overflow-y-auto p-7">
      <span className="mx-auto grid size-16 shrink-0 place-items-center rounded-full bg-emerald-600 text-white dark:bg-emerald-500 dark:text-ink-950"><Check className="size-9" strokeWidth={2.6} aria-hidden="true" /></span>
      <DialogTitle className="mt-4 text-center font-display text-[17px] font-semibold">{parte ? 'Recebido em parte' : pagas > 1 ? 'Parcelas recebidas' : 'Recebido'}</DialogTitle>
      <p className="num mt-1 text-center font-display text-[38px] font-semibold leading-none tracking-[-0.03em]">{brl(fim.valorCentavos)}</p>
      <DialogDescription className="mt-2 text-center text-[14px]">
        {[lead?.name, `${fim.forma}${fim.bandeira ? ` ${fim.bandeira}` : ''}${fim.vezes ? `, ${fim.vezes}x` : ''}`, ddmmaaaa(fim.data)].filter(Boolean).join(' · ')}
      </DialogDescription>
      <dl className="mt-6 flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4 text-[14px]">
        {linhas.map(([nome, valor], i) => <LinhaDoResumo key={`${i}-${nome}`} nome={nome} valor={valor} />)}
      </dl>
      {fim.comprovante && (
        <div data-slot="recibo-comprovante" className="mt-4 flex justify-center">
          <ComprovanteAcoes lead={lead} appUser={appUser} comprovante={fim.comprovante} />
        </div>
      )}
      <Button type="button" data-slot="recibo-fechar" onClick={onConcluir} autoFocus className="mt-4 h-12 shrink-0 rounded-xl text-[16px] focus-visible:anel-foco">Fechar</Button>
    </div>
  );
}
