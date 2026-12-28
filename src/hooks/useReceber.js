// As regras do Receber, separadas do desenho: o que se marca, quanto se cobra,
// o que falta em cada passo e as duas gravações (a do recebimento e a cobrança no
// cartão cadastrado). As contas são do recebimento.js (distribuição, CPF e máscara
// de reais) e do acrescimo.js; a gravação, uma transação (receberTitulos).
import { useMemo, useRef, useState } from 'react';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { acrescimosDosTitulos, distribuirComAcrescimo, FALTA_MOTIVO } from '../lib/financeiro/acrescimo.js';
import { configFinanceiro } from '../lib/financeiro/config.js';
import { CREDITO, DETALHE, nomeDaForma, OUTRO_MOTIVO, PAY, parcelasVisiveis } from '../lib/financeiro/receberTela.js';
import { cpfFinal, cpfValido, ehCartao, lerReais, maskReais, PASSA_DO_TOTAL } from '../lib/financeiro/recebimento.js';
import { taxaDasLinhas, taxaDoRecebimento } from '../lib/financeiro/taxa.js';
import { diasDeAtraso, hojeEmBrasilia, limiteDoCartao } from '../lib/financeiro/titulos.js';
import { receberTitulos } from '../lib/financeiro/titulosWrites.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { acertarNotasDoRecebimento } from '../lib/notaFiscalApi.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import { payLigado } from '../lib/pay/link.js';
import { cartaoParaCobrar, cartaoTexto, recebeNoPay } from '../lib/pay/recorrencia.js';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MUDOU_MARCADO = 'Uma parcela marcada mudou. Feche e abra de novo.';

// `titulo` é o título clicado e começa marcado; `titulos` são os em aberto do
// mesmo contrato (sem eles, vale só o clicado). `agora` só para teste.
export function useReceber({ db, lead, appUser, titulo, titulos, contrato, marcados: marcadosIniciais = null, agora = null }) {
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

  // O que falta, o campo que resolve e o passo dele, na ordem em que se pergunta.
  // Cada passo só trava pelo que é dele; receber confere a lista inteira.
  const pendencias = [
    mudouMarcado && [MUDOU_MARCADO],
    cfgFalta && [cfgFalta],
    !marcados.length && ['Marque ao menos uma parcela.', 'parcelas', 'valor'],
    !forma && ['Escolha a forma de pagamento.', 'formas', 'forma'],
    noGuardado && !guardado && ['Esse plano ainda não tem cartão cadastrado.', '', 'forma'],
    cartao && !bandeira && ['Escolha a bandeira do cartão.', 'bandeiras', 'bandeira'],
    cartao && terceiro && !tNome.trim() && ['Informe o nome do titular do cartão.', 'nome', 'codigos'],
    cartao && terceiro && !cpfValido(tCpf) && ['Informe um CPF válido do titular do cartão.', 'cpf', 'codigos'],
    dispensando && !motivoAcr && [FALTA_MOTIVO, motivo === OUTRO_MOTIVO ? 'motivo-livre' : 'motivo', 'valor'],
    problemaDoValor && [problemaDoValor, 'valor', 'valor'],
    !ISO.test(data) && ['Informe a data do recebimento.', 'data', 'valor'],
    data > hoje && ['A data do recebimento não pode ser futura.', 'data', 'valor'],
    parte && !ISO.test(vencResto) && ['Informe o vencimento do restante.', 'resto', 'valor'],
    parte && vencResto < hoje && ['O vencimento do restante não pode ser antes de hoje.', 'resto', 'valor'],
  ].filter(Boolean);
  const [falta = ''] = pendencias[0] || [];
  const faltaNoPasso = (passo) => (passo === 'conferir' ? pendencias[0] : pendencias.find(([, , dele]) => !dele || dele === passo)) || [''];
  const passos = ['valor', 'forma', ...(cartao ? ['bandeira', ...(forma === CREDITO ? ['vezes'] : []), 'codigos'] : []), 'conferir'];

  // Qualquer mudança no formulário tira o erro da gravação anterior.
  const mudar = (fn) => (v) => { setErro(''); fn(v); };

  // No cartão cadastrado cada parcela é uma cobrança, então vai uma por vez.
  const marcar = (id) => {
    setErro('');
    setSel((antes) => (antes.includes(id) ? antes.filter((x) => x !== id) : [...(noGuardado ? [] : antes), id]));
  };
  const todas = marcados.length === lista.length;
  const marcarTodas = () => {
    setErro('');
    setSel(todas ? [] : lista.map((t) => t.id));
    setVerTodas(true);
  };
  const visiveis = parcelasVisiveis(lista, fixas, verTodas);
  const escondidas = lista.length - visiveis.length;
  const escolherForma = (nova) => {
    setErro('');
    setForma(nova);
    setDetalhe('');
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
  const voltarAoTotal = () => { setErro(''); setValorDigitado(null); };
  const digitarValor = (texto) => {
    const novo = maskReais(texto);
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

  const mudarCobrar = (ligado) => { setErro(''); setCobrar(ligado); setMotivo(''); setMotivoLivre(''); };
  const mudarTerceiro = (ligado) => { setErro(''); setTerceiro(ligado); if (!ligado) { setTNome(''); setTCpf(''); } };

  return {
    cfg, hoje, lista, limite, sel, marcados, marcar, todas, marcarTodas, visiveis, escondidas, mostrarTodas: () => setVerTodas(true),
    valorTexto, valorDigitado, digitarValor, voltarAoTotal, recebidoCentavos, somaCentavos, devidoCentavos, baseParcela, problemaDoValor,
    acr, cobrar, mudarCobrar, motivo, setMotivo: mudar(setMotivo), motivoLivre, setMotivoLivre: mudar(setMotivoLivre), temVencida,
    data, setData: mudar(setData), dist, parte, vencResto, setVencResto: mudar(setRestoDigitado), taxaCentavos, pctTaxa,
    forma, escolherForma, cartao, temPay, guardado, noGuardado, bandeira, setBandeira: mudar(setBandeira), vezes, setVezes: mudar(setVezes),
    aut, setAut: mudar(setAut), nsu, setNsu: mudar(setNsu), detalhe, setDetalhe: mudar(setDetalhe), obs, setObs: mudar(setObs),
    terceiro, mudarTerceiro, tNome, setTNome: mudar(setTNome), tCpf, setTCpf: mudar(setTCpf), cpfRuim,
    passos, falta, faltaNoPasso, busy, erro, fim, enviar: noGuardado ? cobrarNoGuardado : confirmar, mudouMarcado,
  };
}
