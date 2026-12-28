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
// cartão. Desfazer e completar são uma janela por vez, e o Voltar traz o recibo.
import { useEffect, useRef, useState } from 'react';
import { CreditCard, Ellipsis, Receipt, Undo2 } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/gestao/button.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/gestao/dropdown-menu.jsx';
import { CampoDaJanela } from '../views/ficha/CamposDaJanela.jsx';
import { Aviso, JanelaDaFicha } from '../views/ficha/JanelaDaFicha.jsx';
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

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const SITUACAO = { aberto: 'em aberto', pago: 'paga', cancelado: 'cancelada' };

const Fraco = ({ children }) => <span className="font-normal text-muted-foreground">{children}</span>;

function Linha({ rotulo, children, ...props }) {
  return (
    <div {...props} className="flex min-h-12 items-center justify-between gap-4 px-4 py-2 text-[15px] leading-5">
      <dt className="shrink-0 text-muted-foreground">{rotulo}</dt>
      <dd className="min-w-0 text-right font-medium tabular-nums [overflow-wrap:anywhere]">{children}</dd>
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

  const falta = desfazendo
    ? (restantePago ? 'Desfaça antes o recebimento do restante.' : !motivo.trim() ? 'Escreva o motivo.' : '')
    : completando
      ? (comp.erro ? 'Não deu para ler o comprovante. Feche e abra de novo para salvar.' : semMudanca ? 'Preencha a autorização ou o NSU.' : '')
      : '';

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

  const total = totalRecebidoCentavos(r);
  const parcial = r.valorCentavos < titulo?.valorCentavos;
  const vezes = Number(r.vezesCartao) || 1;
  const credito = r.forma === 'Cartão de crédito';
  const forma = !r.forma ? 'Forma não informada'
    : credito ? `Crédito ${vezes > 1 ? `em ${vezes}x${total % vezes === 0 ? ` de ${brl(total / vezes)}` : ''}` : 'à vista'}`
      : r.forma === 'Cartão de débito' ? 'Débito' : r.forma;
  const semCodigos = noCartao && !r.autorizacao && !r.nsu;
  const semCodigo = (oque, texto) => (mexeNoCartao ? (
    <Button ref={cartaoRef} type="button" variant="outline" className="pointer-coarse:h-11" onClick={() => abrirCartao('cartao')} aria-disabled={comp.carregando || undefined}>
      Preencher<span className="sr-only"> {oque}</span>
    </Button>
  ) : <span className="text-atencao-texto">{texto}</span>);
  const corrige = noCartao && gestor && !faltaCodigo;

  const sub = [lead?.name || 'Lead sem nome', contrato?.planName].filter(Boolean).join(' · ');
  const casca = { sub, erro, falta, onFechar: () => { if (!busy) onClose?.(); }, acima: true };

  if (completando) {
    const campo = (nome, valor, mudar, gravado, foco) => (
      <CampoDaJanela
        nome={nome}
        autoFocus={foco}
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={CODIGO_CARTAO_MAX}
        readOnly={!gestor && Boolean(gravado)}
        value={valor}
        onChange={(e) => { setErro(''); mudar(limparCodigoCartao(e.target.value)); }}
        className="[&_input]:tabular-nums [&_input]:uppercase [&_input:read-only]:text-muted-foreground"
      />
    );
    const notaDoCartao = [
      comp.doc ? ((comp.doc.tituloIds?.length ?? 1) > 1 ? 'Vale para todas as parcelas deste recebimento e para o comprovante.' : 'Vale também para o comprovante.') : null,
      !gestor ? 'O que já foi preenchido só o gestor corrige.' : null,
    ].filter(Boolean).join(' ');
    return (
      <JanelaDaFicha {...casca} titulo="Autorização e NSU" assunto="azul" Icone={CreditCard} botao="Salvar" onConfirmar={salvarCartao} onVoltar={voltar} salvando={busy}>
        <div data-slot="completar-cartao" className="grid gap-4">
          {campo('Código de autorização', aut, setAut, r.autorizacao, !r.autorizacao || gestor)}
          {campo('NSU', nsu, setNsu, r.nsu, !gestor && Boolean(r.autorizacao))}
          <p className="px-1 text-[14px] leading-5 text-muted-foreground">Os dois estão no papel da maquininha. {notaDoCartao}</p>
        </div>
      </JanelaDaFicha>
    );
  }

  if (desfazendo) {
    const avisoDasNotas = avisoAoDesfazer(notas, hoje);
    return (
      <JanelaDaFicha {...casca} titulo="Desfazer recebimento" assunto="grave" Icone={Undo2} botao="Desfazer recebimento" onConfirmar={confirmar} onVoltar={voltar} salvando={busy} salvandoTexto="Desfazendo…">
        <Aviso titulo={`${brl(total)}, ${tituloLegivel(titulo?.rotulo)}`} assunto="grave">
          A parcela volta a ficar em aberto.
          {restante?.status === 'aberto' && ` O restante de ${brl(restante.valorCentavos)}, ainda em aberto, é cancelado junto.`}
        </Aviso>
        {!restantePago && avisoDasNotas && <Aviso titulo={notas.length > 1 ? 'Notas fiscais' : 'Nota fiscal'} assunto="atencao">{avisoDasNotas}</Aviso>}
        {titulo?.recebimento?.porId === 'stripe' && (
          <Aviso titulo="O dinheiro não volta sozinho" assunto="atencao">Desfazer aqui não devolve o dinheiro ao aluno. Para devolver, use o Devolver em Financeiro, STRONIX Pay, Pagamentos.</Aviso>
        )}
        {/* Com o restante pago não há o que escrever: o rodapé diz o que fazer antes. */}
        {!restantePago && (
          <div data-falta={!motivo.trim() || undefined}>
            <CampoDaJanela Como="textarea" rows={2} nome="Motivo" autoFocus value={motivo} onChange={(e) => { setErro(''); setMotivo(e.target.value); }} placeholder="Por que está sendo desfeito" />
          </div>
        )}
      </JanelaDaFicha>
    );
  }

  const recibo = (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="text-center">
        <p className="text-[36px] leading-[44px] font-bold tracking-tight tabular-nums">
          <span className="sr-only">{acrescimo > 0 ? 'Total recebido: ' : 'Valor recebido: '}</span>{brl(total)}
          {parcial && !acrescimo ? <span className="text-[17px] font-medium tracking-normal text-muted-foreground"> de {brl(titulo.valorCentavos)}</span> : null}
        </p>
        <div className="mt-2 flex items-center justify-center gap-2.5">
          {noCartao && r.bandeira ? <BandeiraMarca bandeira={r.bandeira} className="h-6 w-9 shrink-0" /> : <FormaIcone forma={r.forma} className="size-7 shrink-0" />}
          <p className="text-[15px] leading-5 font-medium tabular-nums">{forma}{r.bandeira ? <span className="sr-only">, bandeira {r.bandeira}</span> : null}</p>
        </div>
        <p className="mt-1 text-[14px] leading-5 font-medium text-tranquilo-texto tabular-nums">{r.data ? `Recebido ${r.data === hoje ? 'hoje' : 'em'}${r.data === hoje ? ', ' : ' '}${ddmmaaaa(r.data)}` : 'Data não informada'}</p>
      </div>
      <dl className="divide-y overflow-hidden rounded-[18px] bg-tinta">
        <Linha rotulo="Parcela">{tituloLegivel(titulo?.rotulo).replace(/^Parcela (?=\d)/, '').replace(/^Parcela única$/, 'Única')}<Fraco>, vence {ddmmaaaa(titulo?.vencimento)}</Fraco></Linha>
        {acrescimo > 0 && <Linha rotulo="Valor da parcela">{brl(r.valorCentavos)}{parcial ? <Fraco> de {brl(titulo.valorCentavos)}</Fraco> : null}</Linha>}
        {r.multaCentavos > 0 && <Linha rotulo="Multa">{brl(r.multaCentavos)}</Linha>}
        {r.jurosCentavos > 0 && <Linha rotulo="Juros">{brl(r.jurosCentavos)}</Linha>}
        {dispensa && (
          <Linha rotulo="Multa e juros">Dispensados: {dispensa.motivo} ({brl((Number(dispensa.multaCentavos) || 0) + (Number(dispensa.jurosCentavos) || 0))})</Linha>
        )}
        {restante && (
          <Linha rotulo="Restante">{brl(restante.valorCentavos)}<Fraco>, vence {ddmmaaaa(restante.vencimento)}, {SITUACAO[restante.status] || restante.status}</Fraco></Linha>
        )}
        {semCodigos ? <Linha rotulo="Autorização e NSU">{semCodigo('autorização e NSU', 'Não informados')}</Linha> : r.autorizacao && r.nsu ? (
          <Linha rotulo="Autorização e NSU">{r.autorizacao} e {r.nsu}</Linha>
        ) : (
          <>
            {(noCartao || r.autorizacao) && <Linha rotulo="Autorização">{r.autorizacao || semCodigo('a autorização', 'Não informada')}</Linha>}
            {(noCartao || r.nsu) && <Linha rotulo="NSU">{r.nsu || semCodigo('o NSU', 'Não informado')}</Linha>}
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
            {comp.carregando ? <Fraco>Procurando…</Fraco>
              : comp.doc ? <span ref={codigoRef} tabIndex={-1} className="rounded outline-none focus-visible:anel-foco">{comp.doc.codigo}</span>
                : <Fraco>{comp.erro ? 'Não deu para achar o comprovante agora.' : 'Ainda não gerado'}</Fraco>}
          </span>
        </Linha>
      </dl>
      {erroDasNotas && <p className="px-1 text-[14px] text-muted-foreground">Não deu para ler as notas fiscais agora.</p>}
    </div>
  );

  const acoes = !doFit && (
    <div className="flex w-full items-center gap-2 sm:w-auto sm:min-w-[320px] sm:flex-auto">
      {comp.doc ? (
        <ComprovanteAcoes gestao lead={lead} appUser={appUser} comprovante={comp.doc} />
      ) : !comp.carregando && !comp.erro ? (
        <Button type="button" size="lg" onClick={gerar} aria-disabled={gerando || undefined} className="h-11 flex-1">{gerando ? 'Gerando…' : 'Gerar comprovante'}</Button>
      ) : <span className="flex-1" />}
      {gestor && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button ref={menuRef} type="button" size="icon-lg" variant="outline" aria-label="Mais ações do recebimento" className="size-11 shrink-0"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            side="top"
            sideOffset={8}
            className="z-[220] w-64"
            // O passo só abre depois de o menu fechar, senão o menu tiraria o foco do campo.
            onCloseAutoFocus={() => {
              const run = depoisDoMenu.current;
              depoisDoMenu.current = null;
              if (run) setTimeout(run, 0);
            }}
          >
            {corrige && <DropdownMenuItem disabled={comp.carregando} onSelect={() => { depoisDoMenu.current = () => abrirCartao('menu'); }}>Corrigir autorização e NSU</DropdownMenuItem>}
            <DropdownMenuItem variant="destructive" onSelect={() => { depoisDoMenu.current = abrirDesfazer; }}>Desfazer recebimento</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );

  return (
    <JanelaDaFicha {...casca} titulo="Recebimento" assunto="tranquilo" Icone={Receipt} tamanho={comNotas ? 'inteira' : 'normal'} voltar={null} acoes={acoes} nota={doFit ? FIT_NAO_MEXE : null}>
      {comNotas ? (
        <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-7">
          {recibo}
          <section aria-label={notas.length > 1 ? 'Notas fiscais' : 'Nota fiscal'} data-slot="ver-nota" className="flex min-w-0 flex-col max-lg:border-t max-lg:pt-6 lg:border-l lg:pl-7">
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
        </div>
      ) : recibo}
    </JanelaDaFicha>
  );
}
