// A tela de recebimento por assunto (spec 2026-11-30-adicional-de-modalidade,
// "Tela de recebimento"; mockup 2026-11-30-adicional-receber.html). Recebe um ou
// vários títulos em aberto do mesmo contrato numa gravação só: lista, forma,
// bandeira, dados do pagamento e, no cartão, de quem é o cartão. As contas são
// do recebimento.js (distribuição, CPF e máscara de reais); a gravação, uma
// transação (receberTitulos).
import { useId, useMemo, useRef, useState } from 'react';
import { Check, Coins } from 'lucide-react';
import { BandeiraMarca, FormaIcone } from '../components/financeiro/MarcasDePagamento.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/ui/button.jsx';
import { Checkbox } from '../components/ui/checkbox.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog.jsx';
import { RadioGroup, RadioGroupOption } from '../components/ui/radio-group.jsx';
import { Switch } from '../components/ui/switch.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { fmtBRL } from '../lib/format.js';
import { BANDEIRAS, CODIGO_CARTAO_MAX, cpfFinal, cpfValido, lerReais, limparCodigoCartao, maskCpf, maskReais } from '../lib/financeiro/recebimento.js';
import { acrescimosDosTitulos, distribuirComAcrescimo, FALTA_MOTIVO, MOTIVOS_DISPENSA, MOTIVO_DISPENSA_MAX, rotuloDaMulta, rotuloDosJuros } from '../lib/financeiro/acrescimo.js';
import { cobraAcrescimo, configFinanceiro } from '../lib/financeiro/config.js';
import { taxaDasLinhas, taxaDoRecebimento, textoDaTaxa } from '../lib/financeiro/taxa.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { acertarNotasDoRecebimento } from '../lib/notaFiscalApi.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { diasDeAtraso, hojeEmBrasilia, limiteDoCartao, tituloLegivel } from '../lib/financeiro/titulos.js';
import { receberTitulos } from '../lib/financeiro/titulosWrites.js';
import { ComprovanteAcoes } from '../components/financeiro/ComprovanteAcoes.jsx';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const ddmm = (iso) => (iso ? iso.split('-').reverse().slice(0, 2).join('/') : '');
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const CREDITO = 'Cartão de crédito';
const MUDOU_MARCADO = 'Uma parcela marcada mudou. Feche e abra de novo.';
const DEBITO = 'Cartão de débito';
const ontemDe = (hoje) => {
  const [y, m, d] = hoje.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
};

// valor: o que se grava. rotulo: o que o botão diz (o Pix também cobre depósito).
const FORMAS_TELA = [
  { valor: CREDITO, rotulo: CREDITO },
  { valor: DEBITO, rotulo: DEBITO },
  { valor: 'Dinheiro', rotulo: 'Dinheiro' },
  { valor: 'Pix', rotulo: 'Pix ou depósito' },
  { valor: 'Boleto', rotulo: 'Boleto' },
  { valor: 'Transferência', rotulo: 'Transferência' },
];
// O campo opcional de cada forma sem cartão, que vai em `detalhe`.
const DETALHE = { Pix: 'ID da transação (opcional)', Boleto: 'Nº do documento (opcional)', Transferência: 'Banco de origem (opcional)' };

const LABEL = 'mb-1.5 block text-[13px] font-semibold text-foreground';
const HINT = 'mt-1.5 block text-[12.5px] text-muted-foreground';
const CARTAO = 'rounded-2xl border border-border bg-card p-4';
const TITULO_CARTAO = 'mb-3 flex flex-wrap items-baseline gap-x-2 text-[14px] font-semibold text-foreground';
const SUBTITULO = 'text-[12.5px] font-normal text-muted-foreground';
const AVISO = 'rounded-xl bg-amber-50 px-3 py-2.5 text-[13px] leading-snug text-amber-800 dark:bg-amber-500/10 dark:text-amber-200';
const ESCOLHA_ON = 'border-brand-600 bg-brand-50 font-semibold text-brand-700 dark:border-brand-500 dark:bg-brand-600/20 dark:text-[#9FBCFF]';
const ESCOLHA_OFF = 'border-border bg-card font-medium text-foreground hover:border-brand-200 dark:hover:border-brand-500/45';

function Campo({ id, rotulo, children, hint, className }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={LABEL}>{rotulo}</label>
      {children}
      {hint}
    </div>
  );
}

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
  const [data, setData] = useState(hoje);
  const [restoDigitado, setRestoDigitado] = useState(null);
  const [obs, setObs] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [fim, setFim] = useState(null);
  const [cobrar, setCobrar] = useState(true);
  const [motivoAcr, setMotivoAcr] = useState('');
  const valorRef = useRef(null);
  const enviando = useRef(false);
  const ids = { valor: useId(), data: useId(), vezes: useId(), aut: useId(), nsu: useId(), codigosAviso: useId(), detalhe: useId(), nome: useId(), cpf: useId(), cpfAviso: useId(), obs: useId(), resto: useId(), terceiro: useId(), valorAviso: useId(), cobrar: useId(), motivoAcr: useId() };

  const cartao = forma === CREDITO || forma === DEBITO;
  const marcados = lista.filter((t) => sel.includes(t.id));
  // Um título marcado que saiu da lista (pago ou cancelado em outra aba) não
  // some da seleção em silêncio: o total dá lugar ao aviso e o Receber trava.
  // Enquanto grava (e depois), a própria gravação tira os títulos da lista.
  const mudouMarcado = !busy && !fim && sel.some((id) => !lista.some((t) => t.id === id));
  const somaCentavos = marcados.reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);
  // O acréscimo é pago primeiro e por inteiro (distribuirComAcrescimo). O atraso
  // conta até a data do recebimento, como na gravação, e não até hoje.
  const diaDoPagamento = ISO.test(data) && data <= hoje ? data : hoje;
  const acr = acrescimosDosTitulos(marcados, { hoje: diaDoPagamento, config: cfg });
  const acrCobrado = cobrar ? acr.totalCentavos : 0;
  const devidoCentavos = somaCentavos + acrCobrado;
  const valorTexto = valorDigitado ?? (devidoCentavos > 0 ? maskReais(String(devidoCentavos)) : '');
  const recebidoCentavos = lerReais(valorTexto);
  const dist = distribuirComAcrescimo(marcados, recebidoCentavos, cobrar ? acr.porId : {});
  const dispensando = !cobrar && acr.totalCentavos > 0;
  // A taxa da maquininha (Financeiro C, PR 3): só mostra, não muda o valor
  // cobrado. É a soma das taxas de cada título, como a gravação guarda.
  const pctTaxa = forma ? taxaDoRecebimento({ forma, vezesCartao: forma === CREDITO ? vezes : 1, config: cfg }) : 0;
  const taxaCentavos = dist.problema ? 0 : taxaDasLinhas(dist.linhas, pctTaxa);
  const parte = dist.linhas.find((l) => l.pagoCentavos > 0 && l.ficaCentavos > 0) || null;
  const venceParte = parte ? marcados.find((t) => t.id === parte.id)?.vencimento : null;
  const vencResto = restoDigitado ?? (venceParte && venceParte > hoje ? venceParte : hoje);
  const vencidos = marcados.filter((t) => diasDeAtraso(t, hoje) > 0);
  const cpfCheio = tCpf.replace(/\D/g, '').length === 11;
  const cpfRuim = cpfCheio && !cpfValido(tCpf);
  const baseParcela = recebidoCentavos > 0 ? recebidoCentavos : somaCentavos;

  let falta = '';
  if (mudouMarcado) falta = MUDOU_MARCADO;
  else if (cfgFalta) falta = cfgFalta;
  else if (!marcados.length) falta = 'Marque ao menos um título.';
  else if (!forma) falta = 'Escolha a forma de pagamento.';
  else if (cartao && !bandeira) falta = 'Escolha a bandeira do cartão.';
  else if (cartao && terceiro && !tNome.trim()) falta = 'Informe o nome do titular do cartão.';
  else if (cartao && terceiro && !cpfValido(tCpf)) falta = 'Informe um CPF válido do titular do cartão.';
  else if (dispensando && !motivoAcr.trim()) falta = FALTA_MOTIVO;
  else if (dist.problema) falta = dist.problema;
  else if (!ISO.test(data)) falta = 'Informe a data do recebimento.';
  else if (data > hoje) falta = 'A data do recebimento não pode ser futura.';
  else if (parte && !ISO.test(vencResto)) falta = 'Informe o vencimento do restante.';
  else if (parte && vencResto < hoje) falta = 'O vencimento do restante não pode ser antes de hoje.';

  // Qualquer mudança no formulário tira o erro da gravação anterior.
  const mudar = (fn) => (v) => { setErro(''); fn(v); };

  const alternar = (id) => {
    setErro('');
    setSel((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id]));
  };
  const todos = marcados.length === lista.length;

  const escolherForma = (nova) => {
    setErro('');
    setForma(nova);
    setDetalhe('');
    if (nova !== CREDITO && nova !== DEBITO) {
      setBandeira(null);
      setTerceiro(false);
      setTNome('');
      setTCpf('');
      setAut('');
      setNsu('');
    }
    if (nova === DEBITO) setVezes(1);
  };
  const ligarTerceiro = (ligado) => {
    setErro('');
    setTerceiro(ligado);
    if (!ligado) { setTNome(''); setTCpf(''); }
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
        config: cfg, cobrarAcrescimo: cobrar, motivoDispensa: dispensando ? motivoAcr.trim() : '', agora: agora || new Date(),
        plano: contrato?.planName ?? null,
      });
      acertarNotasDoRecebimento(financeiro?.notaFiscal, marcados.map((t) => t.id));
      toast.success('Recebimento registrado.');
      setFim({
        linhas: dist.linhas.map((l) => ({ ...l, rotulo: marcados.find((t) => t.id === l.id)?.rotulo })),
        restanteCentavos: dist.restanteCentavos,
        vencResto: parte ? vencResto : null,
        valorCentavos: recebidoCentavos,
        forma: FORMAS_TELA.find((f) => f.valor === forma)?.rotulo || forma,
        bandeira: cartao ? bandeira : null,
        vezes: credito ? vezes : null,
        titular: cartao && terceiro ? { nome: tNome.trim(), cpf: cpfFinal(tCpf) } : null,
        aut: cartao ? aut.trim() : '',
        nsu: cartao ? nsu.trim() : '',
        data,
        acrescimoCentavos: acrCobrado,
        dispensa: dispensando ? motivoAcr.trim() : null,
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

  const fechar = () => (fim ? onDone?.() : onClose?.());

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !busy) fechar(); }}>
      <DialogContent
        overlayClassName="z-[210] bg-slate-900/40 backdrop-blur-[5px] dark:bg-black/60"
        className="z-[210] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 rounded-[20px] border-border bg-popover p-0 text-popover-foreground shadow-2xl sm:max-w-[920px]"
        onOpenAutoFocus={(e) => {
          if (valorRef.current) { e.preventDefault(); valorRef.current.focus(); }
        }}
      >
        <div className="flex items-center gap-3 border-b border-border px-6 py-4 pr-14">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-[#9FBCFF]"><Coins className="size-5" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="font-display text-[19px] font-semibold leading-tight tracking-[-0.015em]">Receber</DialogTitle>
            <DialogDescription className="mt-0.5 truncate text-[13px]">
              <b className="font-semibold text-foreground">{lead?.name}</b>{contrato?.planName ? ` · ${contrato.planName}` : ''}
            </DialogDescription>
          </div>
          {!fim && mudouMarcado && (
            <p className="max-w-[220px] text-right text-[13px] font-medium text-amber-700 dark:text-amber-300">{MUDOU_MARCADO}</p>
          )}
          {!fim && !mudouMarcado && (
            <div className="text-right">
              <small className="block text-[12px] text-muted-foreground">{marcados.length === 1 ? '1 título marcado' : `${marcados.length} títulos marcados`}</small>
              <b className="num text-[18px] font-semibold">{brl(somaCentavos)}</b>
            </div>
          )}
        </div>

        {fim ? (
          <Resumo fim={fim} lead={lead} appUser={appUser} onConcluir={fechar} />
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 py-4">
              <section className={CARTAO}>
                <h3 className={TITULO_CARTAO}>
                  Títulos a receber
                  <span className={SUBTITULO}>Marque o que o cliente está pagando agora.</span>
                  <button
                    type="button"
                    onClick={() => { setErro(''); setSel(todos ? [] : lista.map((t) => t.id)); }}
                    className="ml-auto rounded text-[13px] font-semibold text-brand-700 outline-none hover:underline focus-visible:anel-foco dark:text-[#9FBCFF]"
                  >
                    {todos ? 'Limpar' : 'Selecionar todos'}
                  </button>
                </h3>
                <div role="group" aria-label="Títulos em aberto" className="flex flex-col gap-1.5">
                  {lista.map((t) => {
                    const on = sel.includes(t.id);
                    const atraso = diasDeAtraso(t, hoje);
                    const nome = tituloLegivel(t.rotulo);
                    return (
                      <div key={t.id} className={cn('flex items-center gap-3 rounded-xl border px-3 py-2', on ? 'border-brand-600/40 bg-brand-50/60 dark:bg-brand-600/10' : 'border-border')}>
                        <Checkbox id={`tit-${t.id}`} checked={on} onCheckedChange={() => alternar(t.id)} />
                        <label htmlFor={`tit-${t.id}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 text-[14px]">
                          <span className="font-medium">{nome}</span>
                          <span className="ml-auto flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground">
                            {atraso > 0 && <span className="font-semibold text-rose-700 dark:text-rose-300">vencido há {atraso} {atraso === 1 ? 'dia' : 'dias'}</span>}
                            <span>vence {ddmmaaaa(t.vencimento)}</span>
                            <b className="num font-semibold text-foreground">{brl(t.valorCentavos)}</b>
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>
                {vencidos.length > 0 && !cobraAcrescimo(cfg) && (
                  <div className={cn(AVISO, 'recebe-entra mt-3')}>Há título vencido na seleção. O sistema recebe o valor do título, sem juros nem multa por atraso.</div>
                )}
                {acr.totalCentavos > 0 && (
                  <div data-slot="acrescimo" className="recebe-entra mt-3 rounded-xl border border-border p-3">
                    {cobrar && (
                      <div className="flex flex-col gap-1 text-[13.5px]">
                        {acr.multaCentavos > 0 && (
                          <div className="flex justify-between gap-3"><span className="text-orange-800 dark:text-orange-300">{rotuloDaMulta(cfg)}</span><b className="num font-semibold">{brl(acr.multaCentavos)}</b></div>
                        )}
                        {acr.jurosCentavos > 0 && (
                          <div className="flex justify-between gap-3"><span className="text-orange-800 dark:text-orange-300">{rotuloDosJuros(cfg, acr)}</span><b className="num font-semibold">{brl(acr.jurosCentavos)}</b></div>
                        )}
                      </div>
                    )}
                    <div className={cn('flex items-center justify-between gap-3', cobrar && 'mt-2.5 border-t border-border pt-2.5')}>
                      <label htmlFor={ids.cobrar} className="text-[14px] font-semibold">Cobrar multa e juros</label>
                      <Switch id={ids.cobrar} checked={cobrar} onCheckedChange={(ligado) => { setErro(''); setCobrar(ligado); if (ligado) setMotivoAcr(''); }} />
                    </div>
                    {!cobrar && (
                      <div className="recebe-entra mt-2.5">
                        <label htmlFor={ids.motivoAcr} className={LABEL}>Por que não cobrar?</label>
                        <input id={ids.motivoAcr} autoComplete="off" maxLength={MOTIVO_DISPENSA_MAX} value={motivoAcr} onChange={(e) => mudar(setMotivoAcr)(e.target.value)} className={cn(POPUP_FIELD, 'w-full')} />
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {MOTIVOS_DISPENSA.map((m) => (
                            <button
                              key={m}
                              type="button"
                              aria-pressed={motivoAcr === m}
                              onClick={() => mudar(setMotivoAcr)(m)}
                              className={cn('h-7 rounded-full border px-3 text-[12.5px] outline-none transition focus-visible:anel-foco', motivoAcr === m ? ESCOLHA_ON : ESCOLHA_OFF)}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              <section className={CARTAO}>
                <h3 className={TITULO_CARTAO}>
                  Como o cliente pagou?
                  <span className={SUBTITULO}>Escolha uma forma. O que aparece embaixo muda com ela.</span>
                </h3>
                <RadioGroup value={forma ?? ''} onValueChange={escolherForma} aria-label="Forma de pagamento" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FORMAS_TELA.map(({ valor, rotulo }) => (
                    <RadioGroupOption
                      key={valor}
                      value={valor}
                      className={cn('flex h-14 items-center gap-3 rounded-xl border px-3 text-left text-[14px] transition', forma === valor ? ESCOLHA_ON : ESCOLHA_OFF)}
                    >
                      <FormaIcone forma={valor} />
                      {rotulo}
                    </RadioGroupOption>
                  ))}
                </RadioGroup>
              </section>

              {cartao && (
                <section className={cn(CARTAO, 'recebe-entra')}>
                  <h3 className={TITULO_CARTAO}>Bandeira do cartão<span className={SUBTITULO}>Obrigatória.</span></h3>
                  <RadioGroup value={bandeira ?? ''} onValueChange={mudar(setBandeira)} aria-label="Bandeira do cartão" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {BANDEIRAS.map((b) => (
                      <RadioGroupOption key={b} value={b} className={cn('flex h-14 items-center gap-3 rounded-xl border px-3 text-left text-[14px] transition', bandeira === b ? ESCOLHA_ON : ESCOLHA_OFF)}>
                        <BandeiraMarca bandeira={b} />
                        {b}
                      </RadioGroupOption>
                    ))}
                  </RadioGroup>
                  {/* Autorização e NSU (conciliação com a maquininha): só letras e
                      números, em maiúscula. Opcionais, com o aviso quando vazios. */}
                  <div data-slot="codigos-cartao" className="mt-4 border-t border-border pt-4">
                    <h4 className={TITULO_CARTAO}>Comprovante da maquininha<span className={SUBTITULO}>Para conferir com o extrato.</span></h4>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Campo id={ids.aut} rotulo="Código de autorização">
                        <input id={ids.aut} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={CODIGO_CARTAO_MAX} aria-describedby={ids.codigosAviso} value={aut} onChange={(e) => mudar(setAut)(limparCodigoCartao(e.target.value))} className={cn(POPUP_FIELD, 'num w-full uppercase')} />
                      </Campo>
                      <Campo id={ids.nsu} rotulo="NSU">
                        <input id={ids.nsu} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={CODIGO_CARTAO_MAX} aria-describedby={ids.codigosAviso} value={nsu} onChange={(e) => mudar(setNsu)(limparCodigoCartao(e.target.value))} className={cn(POPUP_FIELD, 'num w-full uppercase')} />
                      </Campo>
                    </div>
                    <p id={ids.codigosAviso} className={HINT}>
                      {!aut || !nsu
                        ? 'Estão no papel da maquininha. Se não tiver agora, dá para completar depois na ficha.'
                        : 'Só letras e números.'}
                    </p>
                  </div>
                </section>
              )}

              <section className={CARTAO}>
                <h3 className={TITULO_CARTAO}>Dados do pagamento</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {cartao && (
                    <>
                      <Campo
                        id={ids.vezes}
                        rotulo="Nº de cobranças"
                        className="recebe-entra"
                        hint={<span className={HINT}>{forma === CREDITO ? (limite === 1 ? 'Este contrato é só à vista no cartão.' : `Até ${limite}x, o limite do contrato.`) : 'O débito é sempre à vista.'}</span>}
                      >
                        {forma === CREDITO ? (
                          <select id={ids.vezes} value={vezes} onChange={(e) => mudar(setVezes)(Number(e.target.value))} className={cn(POPUP_FIELD, 'num w-full')}>
                            {Array.from({ length: limite }, (_, i) => i + 1).map((n) => (
                              <option key={n} value={n}>{n}x de {brl(Math.round(baseParcela / n))}</option>
                            ))}
                          </select>
                        ) : (
                          <input id={ids.vezes} disabled value="À vista" readOnly className={cn(POPUP_FIELD, 'w-full text-muted-foreground')} />
                        )}
                      </Campo>
                    </>
                  )}
                  {!cartao && DETALHE[forma] && (
                    <Campo id={ids.detalhe} rotulo={DETALHE[forma]} className="recebe-entra">
                      <input id={ids.detalhe} autoComplete="off" maxLength={40} value={detalhe} onChange={(e) => mudar(setDetalhe)(e.target.value)} className={cn(POPUP_FIELD, 'w-full')} />
                    </Campo>
                  )}
                  <Campo
                    id={ids.data}
                    rotulo="Data do recebimento"
                    hint={(
                      <div className="mt-2 flex gap-1.5">
                        {[['Hoje', hoje], ['Ontem', ontemDe(hoje)]].map(([nome, dia]) => (
                          <button
                            key={nome}
                            type="button"
                            aria-pressed={data === dia}
                            onClick={() => mudar(setData)(dia)}
                            className={cn('h-7 rounded-full border px-3 text-[12.5px] outline-none transition focus-visible:anel-foco', data === dia ? ESCOLHA_ON : ESCOLHA_OFF)}
                          >
                            {nome}
                          </button>
                        ))}
                      </div>
                    )}
                  >
                    <input id={ids.data} type="date" max={hoje} value={data} onChange={(e) => mudar(setData)(e.target.value)} className={cn(POPUP_FIELD, 'num w-full')} />
                  </Campo>
                  <Campo
                    id={ids.valor}
                    rotulo="Valor a receber"
                    hint={(
                      <span id={ids.valorAviso} className={cn(HINT, dist.problema && recebidoCentavos > 0 && 'font-medium text-rose-700 dark:text-rose-300')}>
                        {!(recebidoCentavos > 0) ? 'Digite o valor.'
                          : dist.problema ? dist.problema
                            : recebidoCentavos < devidoCentavos ? `Faltam ${brl(devidoCentavos - recebidoCentavos)} dos marcados.`
                              : 'Paga tudo que está marcado.'}
                      </span>
                    )}
                  >
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-muted-foreground">R$</span>
                      <input
                        ref={valorRef}
                        id={ids.valor}
                        inputMode="numeric"
                        autoComplete="off"
                        aria-describedby={ids.valorAviso}
                        aria-invalid={dist.problema ? true : undefined}
                        value={valorTexto}
                        onChange={(e) => mudar(setValorDigitado)(maskReais(e.target.value))}
                        className={cn(POPUP_FIELD, 'num w-full pl-10')}
                      />
                    </div>
                  </Campo>

                  {cartao && (
                    <div className="recebe-entra rounded-xl border border-border p-3 sm:col-span-3">
                      <div className="flex items-start gap-3">
                        <Switch id={ids.terceiro} checked={terceiro} onCheckedChange={ligarTerceiro} className="mt-0.5" />
                        <label htmlFor={ids.terceiro} className="text-[14px] font-semibold">
                          O cartão é de outra pessoa
                          <small className="mt-0.5 block text-[12.5px] font-normal text-muted-foreground">O contrato trata de cartão de terceiro. Confira a cláusula antes de aceitar.</small>
                        </label>
                      </div>
                      {terceiro && (
                        <div className="recebe-entra mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <Campo id={ids.nome} rotulo="Nome do titular do cartão">
                            <input id={ids.nome} autoComplete="off" maxLength={80} value={tNome} onChange={(e) => mudar(setTNome)(e.target.value)} className={cn(POPUP_FIELD, 'w-full')} />
                          </Campo>
                          <Campo
                            id={ids.cpf}
                            rotulo="CPF do titular"
                            hint={<span id={ids.cpfAviso} className={cn(HINT, cpfRuim && 'font-medium text-rose-700 dark:text-rose-300')}>{cpfRuim ? 'CPF inválido.' : 'Fica só neste recebimento.'}</span>}
                          >
                            <input
                              id={ids.cpf}
                              inputMode="numeric"
                              autoComplete="off"
                              placeholder="000.000.000-00"
                              aria-describedby={ids.cpfAviso}
                              aria-invalid={cpfRuim || undefined}
                              value={tCpf}
                              onChange={(e) => mudar(setTCpf)(maskCpf(e.target.value))}
                              className={cn(POPUP_FIELD, 'num w-full')}
                            />
                          </Campo>
                        </div>
                      )}
                    </div>
                  )}

                  <Campo id={ids.obs} rotulo="Observação (opcional)" className="sm:col-span-3">
                    <textarea
                      id={ids.obs}
                      maxLength={300}
                      rows={2}
                      value={obs}
                      onChange={(e) => mudar(setObs)(e.target.value)}
                      className="w-full resize-none rounded-xl border border-border bg-card px-3 py-2 text-[14px] text-foreground outline-none transition focus-visible:anel-foco"
                    />
                  </Campo>
                </div>

                {(marcados.length > 1 || parte) && dist.linhas.length > 0 && (
                  <div aria-label="Como o valor será usado" className="recebe-entra mt-3 flex flex-col gap-1 rounded-xl bg-muted px-3 py-2.5 text-[13px]">
                    {dist.linhas.map((l) => {
                      const t = marcados.find((m) => m.id === l.id);
                      return (
                        <div key={l.id} className="flex justify-between gap-3">
                          <span>{tituloLegivel(t?.rotulo)}</span>
                          <span className="num font-medium">
                            {l.pagoCentavos <= 0 ? 'Fica em aberto' : l.ficaCentavos > 0 ? `Paga ${brl(l.pagoCentavos)}, fica ${brl(l.ficaCentavos)}` : `Paga ${brl(l.pagoCentavos)}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
                {parte && (
                  <div className={cn(AVISO, 'recebe-entra mt-3 grid gap-2.5 sm:grid-cols-[1fr_auto] sm:items-end')}>
                    <p>Um título fica pago em parte. O restante de <b className="num">{brl(parte.ficaCentavos)}</b> segue em aberto. Escolha quando ele vence.</p>
                    <div>
                      <label htmlFor={ids.resto} className={LABEL}>Vencimento do restante</label>
                      <input id={ids.resto} type="date" min={hoje} value={vencResto} onChange={(e) => mudar(setRestoDigitado)(e.target.value)} className={cn(POPUP_FIELD, 'num w-[170px] text-foreground')} />
                    </div>
                  </div>
                )}
              </section>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-6 py-3.5">
              <div className="min-w-0 flex-1 text-[13px]">
                {falta ? (
                  <><small className="block text-muted-foreground">O que entra no Financeiro</small><b className="num text-[16px] font-semibold">—</b></>
                ) : (
                  <>
                    <small className="block text-muted-foreground">{FORMAS_TELA.find((f) => f.valor === forma)?.rotulo}{bandeira ? ` ${bandeira}` : ''} · {ddmmaaaa(data)}</small>
                    <b className="num text-[16px] font-semibold">{brl(recebidoCentavos)}</b>
                  </>
                )}
                {taxaCentavos > 0 && (
                  <small data-slot="taxa" className="num mt-0.5 block text-[12px] text-muted-foreground">{textoDaTaxa(taxaCentavos, pctTaxa)}</small>
                )}
              </div>
              <div role="status" className={cn('text-[13px]', falta ? 'font-medium text-amber-700 dark:text-amber-300' : 'text-muted-foreground')}>
                {falta || 'Pronto para receber.'}
              </div>
              <div className="flex items-center gap-2">
                {/* aria-disabled, e não disabled: o foco não cai no body ao gravar nem quando falta algo. */}
                <Button type="button" variant="ghost" onClick={() => { if (!busy) onClose?.(); }} aria-disabled={busy || undefined} className="focus-visible:anel-foco aria-disabled:cursor-not-allowed aria-disabled:opacity-50">Receber depois</Button>
                <Button type="button" onClick={confirmar} aria-disabled={busy || Boolean(falta) || undefined} className="focus-visible:anel-foco aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
                  {busy ? 'Recebendo...' : 'Receber agora'}
                </Button>
              </div>
            </div>
            {erro && <p role="alert" className="border-t border-border px-6 pb-3 pt-2 text-[13px] font-medium text-rose-700 dark:text-rose-300">{erro}</p>}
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
  const varios = fim.linhas.filter((l) => l.pagoCentavos > 0).length > 1;
  const titulo = parte ? `Pago em parte, restante de ${brl(fim.restanteCentavos)} em ${ddmm(fim.vencResto)}` : varios ? 'Títulos pagos' : 'Título pago';
  const detalhes = [
    ...fim.linhas.map((l) => [tituloLegivel(l.rotulo), l.pagoCentavos <= 0 ? 'Segue em aberto' : l.ficaCentavos > 0 ? `Paga em parte, ${brl(l.pagoCentavos)}` : `Paga, ${brl(l.pagoCentavos)}`]),
    ['Valor recebido', brl(fim.valorCentavos)],
    ...(fim.acrescimoCentavos > 0 ? [['Multa e juros', `${brl(fim.acrescimoCentavos)}, já no valor recebido`]] : []),
    ...(fim.dispensa ? [['Multa e juros', `Dispensados: ${fim.dispensa}`]] : []),
    ['Forma', `${fim.forma}${fim.bandeira ? `, ${fim.bandeira}` : ''}${fim.vezes ? `, ${fim.vezes}x` : ''}`],
    ...(fim.titular ? [['Titular do cartão', `${fim.titular.nome}, CPF ${fim.titular.cpf}`]] : []),
    ...(fim.aut ? [['Autorização', fim.aut]] : []),
    ...(fim.nsu ? [['NSU', fim.nsu]] : []),
    ['Data', ddmmaaaa(fim.data)],
  ];
  return (
    <div className="recebe-resumo flex flex-col items-center gap-3 overflow-y-auto px-6 py-8">
      <span className="grid size-14 place-items-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"><Check className="size-7" aria-hidden="true" /></span>
      <h3 className="font-display text-[20px] font-semibold">{titulo}</h3>
      <dl className="w-full max-w-[460px] divide-y divide-border rounded-xl border border-border text-[13.5px]">
        {detalhes.map(([a, b]) => (
          <div key={a} className="flex justify-between gap-4 px-3 py-2">
            <dt className="text-muted-foreground">{a}</dt>
            <dd className="num font-medium">{b}</dd>
          </div>
        ))}
      </dl>
      {fim.comprovante && (
        <div data-slot="recibo-comprovante" className="flex w-full max-w-[460px] flex-col items-center gap-2.5 rounded-xl border border-border px-3 py-3">
          <p className="text-[13px] text-muted-foreground">Comprovante <b className="num font-semibold text-foreground">{fim.comprovante.codigo}</b></p>
          <ComprovanteAcoes lead={lead} appUser={appUser} comprovante={fim.comprovante} />
        </div>
      )}
      <Button type="button" data-slot="recibo-fechar" onClick={onConcluir} autoFocus className="h-11 w-full max-w-[460px] focus-visible:anel-foco">Fechar</Button>
    </div>
  );
}
