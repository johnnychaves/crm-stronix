// O "Ver recebimento" de uma parcela paga (spec
// 2026-11-29-financeiro-do-cliente, seção 4): o valor, a forma, as vezes, a
// data e quem recebeu. O gestor desfaz o recebimento com o motivo: o título
// volta a aberto, e o restante ainda em aberto é cancelado junto. Com o
// restante já pago, o desfazer espera o recebimento do restante ser desfeito.
// O comprovante do recebimento (Financeiro C, PR 2) é achado pelo título, com
// Enviar e Imprimir; o recebimento feito antes dele ganha "Gerar comprovante".
// As notas fiscais do recebimento aparecem embaixo, com as ações delas (spec
// 2026-12-16-nota-fiscal-design).
import { useEffect, useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { ACTIONS, can, donoFiltro } from '../lib/acesso.js';
import { fmtBRL } from '../lib/format.js';
import { CODIGO_CARTAO_MAX, codigoCartao, cpfFinal, ehCartao, limparCodigoCartao } from '../lib/financeiro/recebimento.js';
import { hojeEmBrasilia, restanteDe, tituloLegivel, totalRecebidoCentavos } from '../lib/financeiro/titulos.js';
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
import { BOTAO_CONTORNO } from '../views/financeiro/estilos.js';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const SITUACAO = { aberto: 'em aberto', pago: 'paga', cancelado: 'cancelada' };

function Linha({ rotulo, children }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-2 last:border-b-0">
      <dt className="text-[13px] text-muted-foreground">{rotulo}</dt>
      <dd className="num text-right text-[13.5px] font-medium">{children}</dd>
    </div>
  );
}

export function VerRecebimentoModal({ db, lead, appUser, titulo, titulos, contrato, onClose, onDone }) {
  const toast = useToast();
  const gestor = can(appUser, ACTIONS.FIN_DESFAZER); // quem desfaz o recebimento
  const r = titulo?.recebimento || {};
  // Autorização e NSU do cartão: quem recebe completa o que falta; o gestor
  // também corrige o que já tem (completarCartao).
  const noCartao = ehCartao(r.forma);
  const faltaCodigo = !r.autorizacao || !r.nsu;
  const mexeNoCartao = noCartao && (gestor || (faltaCodigo && can(appUser, ACTIONS.FIN_RECEBER)));
  const [completando, setCompletando] = useState(false);
  const [aut, setAut] = useState(r.autorizacao || '');
  const [nsu, setNsu] = useState(r.nsu || '');
  const autId = useId();
  const nsuId = useId();
  const cartaoRef = useRef(null);
  const voltouDoCartao = useRef(false);
  useEffect(() => {
    if (!completando && voltouDoCartao.current) { voltouDoCartao.current = false; cartaoRef.current?.focus(); }
  }, [completando]);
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
  const { notas: notasDoLead } = useNotasDoLead({ db, leadId: lead?.id ?? null, dono: donoDoFinanceiro, active: temNotaFiscal(cfgNota) });
  const notas = notasDoTitulo(notasDoLead, tituloId);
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
  // O Voltar some junto com o campo do motivo: o foco vai ao "Desfazer
  // recebimento" que abriu o motivo, e não cai no body.
  const abrirRef = useRef(null);
  const voltou = useRef(false);
  useEffect(() => {
    if (!desfazendo && voltou.current) { voltou.current = false; abrirRef.current?.focus(); }
  }, [desfazendo]);

  const contexto = [contrato?.planName, `${tituloLegivel(titulo?.rotulo)}, vence ${ddmmaaaa(titulo?.vencimento)}`].filter(Boolean).join(' · ');
  const hint = erro
    || (gestor && restantePago ? 'Desfaça antes o recebimento do restante.' : '')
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

  return (
    <PopupShell
      title={desfazendo ? 'Desfazer recebimento' : completando ? 'Autorização e NSU' : 'Recebimento'}
      lead={lead}
      context={contexto}
      busy={busy}
      onClose={onClose}
      hint={hint}
      actions={completando ? (
        <>
          <PopupButton kind="ghost" onClick={() => { voltouDoCartao.current = true; setCompletando(false); setErro(''); }} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={salvarCartao} disabled={busy || semMudanca || comp.erro}>{busy ? 'Salvando...' : 'Salvar'}</PopupButton>
        </>
      ) : desfazendo ? (
        <>
          <PopupButton kind="ghost" onClick={() => { voltou.current = true; setDesfazendo(false); setErro(''); }} disabled={busy}>Voltar</PopupButton>
          <PopupButton kind="danger" onClick={confirmar} disabled={busy || restantePago || !motivo.trim()}>
            {busy ? 'Desfazendo...' : 'Desfazer recebimento'}
          </PopupButton>
        </>
      ) : (
        <>
          <PopupButton kind="ghost" onClick={onClose}>Fechar</PopupButton>
          {gestor && (
            <PopupButton ref={abrirRef} kind="danger" onClick={() => setDesfazendo(true)} disabled={restantePago}>Desfazer recebimento</PopupButton>
          )}
        </>
      )}
    >
      <dl>
        <Linha rotulo="Valor recebido">
          {brl(r.valorCentavos)}
          {r.valorCentavos < titulo?.valorCentavos ? <span className="font-normal text-muted-foreground"> de {brl(titulo.valorCentavos)}</span> : null}
        </Linha>
        {r.multaCentavos > 0 && <Linha rotulo="Multa">{brl(r.multaCentavos)}</Linha>}
        {r.jurosCentavos > 0 && <Linha rotulo="Juros">{brl(r.jurosCentavos)}</Linha>}
        {acrescimo > 0 && <Linha rotulo="Total recebido">{brl(totalRecebidoCentavos(r))}</Linha>}
        {dispensa && (
          <Linha rotulo="Multa e juros">Dispensados: {dispensa.motivo} ({brl((Number(dispensa.multaCentavos) || 0) + (Number(dispensa.jurosCentavos) || 0))})</Linha>
        )}
        <Linha rotulo="Forma">{[r.forma, r.vezesCartao > 1 ? `em ${r.vezesCartao}x` : null].filter(Boolean).join(' ') || 'Não informada'}</Linha>
        <Linha rotulo="Data do recebimento">{ddmmaaaa(r.data) || 'Não informada'}</Linha>
        {r.bandeira && <Linha rotulo="Bandeira">{r.bandeira}</Linha>}
        {noCartao ? (
          <>
            <Linha rotulo="Autorização">{r.autorizacao || <span className="font-normal text-amber-700 dark:text-amber-300">Não informada</span>}</Linha>
            <Linha rotulo="NSU">{r.nsu || <span className="font-normal text-amber-700 dark:text-amber-300">Não informado</span>}</Linha>
          </>
        ) : (
          <>
            {r.autorizacao && <Linha rotulo="Autorização">{r.autorizacao}</Linha>}
            {r.nsu && <Linha rotulo="NSU">{r.nsu}</Linha>}
          </>
        )}
        {r.detalhe && <Linha rotulo="Detalhe">{r.detalhe}</Linha>}
        {r.titularNome && (
          <Linha rotulo="Cartão de">{[r.titularNome, cpfFinal(r.titularCpf) && `CPF ${cpfFinal(r.titularCpf)}`].filter(Boolean).join(', ')}</Linha>
        )}
        {r.obs && <Linha rotulo="Observação">{r.obs}</Linha>}
        <Linha rotulo="Recebido por">{r.porNome || 'Não informado'}</Linha>
        {restante && (
          <Linha rotulo="Restante">{brl(restante.valorCentavos)}, vence {ddmmaaaa(restante.vencimento)}, {SITUACAO[restante.status] || restante.status}</Linha>
        )}
      </dl>

      {mexeNoCartao && !desfazendo && !completando && (
        <div className="mt-2 flex justify-end">
          <button
            ref={cartaoRef}
            type="button"
            onClick={() => { if (!comp.carregando) { setErro(''); setCompletando(true); } }}
            aria-disabled={comp.carregando || undefined}
            className={cn(BOTAO_CONTORNO, 'h-11')}
          >
            {faltaCodigo ? 'Completar autorização e NSU' : 'Corrigir autorização e NSU'}
          </button>
        </div>
      )}

      {completando && (
        <div data-slot="completar-cartao" className="mt-3 grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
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
              className={cn(POPUP_FIELD, 'num w-full uppercase read-only:text-muted-foreground')}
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
              className={cn(POPUP_FIELD, 'num w-full uppercase read-only:text-muted-foreground')}
            />
          </div>
          {(comp.doc || !gestor) && (
            <div className="sm:col-span-2">
              <PopupNote>
                {[
                  comp.doc ? ((comp.doc.tituloIds?.length ?? 1) > 1 ? 'Vale para todas as parcelas deste recebimento e para o comprovante.' : 'Vale também para o comprovante.') : null,
                  !gestor ? 'O que já foi preenchido só o gestor corrige.' : null,
                ].filter(Boolean).join(' ')}
              </PopupNote>
            </div>
          )}
        </div>
      )}

      {!desfazendo && !completando && (
        <div data-slot="ver-comprovante" className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {/* A região viva existe desde a montagem, para o leitor de tela ler o código que o Gerar trouxe.
              É aria-live e não role="status": no PopupShell, o primeiro role="status" é o aviso do rodapé. */}
          <p aria-live="polite" aria-atomic="true" className="mr-auto text-[13px] text-muted-foreground empty:hidden">
            {comp.carregando ? 'Procurando o comprovante…'
              : comp.doc ? <>Comprovante <b ref={codigoRef} tabIndex={-1} className="num font-semibold text-foreground">{comp.doc.codigo}</b></>
                : comp.erro ? 'Não deu para achar o comprovante agora.' : null}
          </p>
          {comp.doc ? (
            <ComprovanteAcoes lead={lead} appUser={appUser} comprovante={comp.doc} />
          ) : !comp.carregando && !comp.erro ? (
            <button type="button" onClick={gerar} aria-disabled={gerando || undefined} className={cn(BOTAO_CONTORNO, 'h-11')}>{gerando ? 'Gerando…' : 'Gerar comprovante'}</button>
          ) : null}
        </div>
      )}

      {!desfazendo && !completando && (
        <NotasDoRecebimento
          notas={notas}
          hoje={hojeEmBrasilia()}
          podeEmitir={can(appUser, ACTIONS.FIN_RECEBER)}
          podeCancelar={gestor}
          ocupadas={daNota.ocupadas}
          onAcao={daNota.agir}
          onSair={onClose}
        />
      )}

      {desfazendo && (
        <>
          {avisoAoDesfazer(notas) && <PopupNote>{avisoAoDesfazer(notas, hojeEmBrasilia())}</PopupNote>}
          {restante?.status === 'aberto' && (
            <PopupNote>O restante de {brl(restante.valorCentavos)}, ainda em aberto, é cancelado junto.</PopupNote>
          )}
          <div>
            <PopupLabel htmlFor={motivoId}>Motivo</PopupLabel>
            <textarea
              id={motivoId}
              autoFocus
              rows={2}
              value={motivo}
              onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
              placeholder="Por que o recebimento está sendo desfeito"
              className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
            />
          </div>
        </>
      )}
    </PopupShell>
  );
}
