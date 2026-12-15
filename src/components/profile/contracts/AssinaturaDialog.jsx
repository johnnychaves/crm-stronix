import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Copy, FileSignature, Lock, Loader2, MessageCircle, Printer, Send } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../ui/dialog.jsx';
import { useAssinaturasDoContrato } from '../../../hooks/useAssinaturasDoContrato.js';
import { chamarAssinatura } from '../../../hooks/useAssinatura.js';
import { doc, getDoc } from 'firebase/firestore';
import { appId, CONTRATO_MODELOS_PATH } from '../../../lib/firebase.js';
import { origemDosLinks } from '../../../lib/produto.js';
import { enderecoDaAcademia } from '../../../lib/tenantSlug.js';
import { stronizapHref } from '../../../lib/guardian.js';
import { shortContractId } from '../../../lib/contractsTab.js';
import {
  contratoMudouDesde, linhasDosEnvios, linkDaAssinatura, quandoAssinou, textoDoEnvio, versaoParaReenviar,
} from '../../../lib/contratoModelos/assinatura.js';
import { DocumentoContrato } from '../../../views/settings/modelosContrato/DocumentoContrato.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';

// A janela "Assinatura" das opções do contrato (etapa 2 dos modelos de
// contrato; desenho aprovado pelo Johnny em 14/12/2026). Mostra o registro do
// assinado (quem, CPF, quando, código, o desenho), com "Ver o contrato" e
// "Salvar em PDF"; o envio que espera (por onde foi, se abriu, até quando vale
// e a trava da catraca), com Reenviar; e, quando o modelo ganhou versão nova,
// "Reenviar com a versão N" (quem assinou fica com a versão dele até assinar a
// nova). Tudo lido de stronix_assinaturas, que só o servidor grava.
const fmtDia = (ms) => (ms ? new Date(ms).toLocaleDateString('pt-BR') : '');
const BOTAO = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold transition focus-visible:anel-foco disabled:opacity-40 aria-disabled:opacity-50 aria-disabled:cursor-wait';
const BOTAO_PRI = `${BOTAO} bg-brand-600 text-white hover:bg-brand-700`;
const BOTAO_SEC = `${BOTAO} border border-border bg-white text-slate-800 hover:border-slate-300 dark:bg-white/[0.04] dark:text-slate-100`;

// A folha impressa (Salvar em PDF): o texto assinado e o registro, num portal
// no body. O CSS de impressão do index.css esconde o resto da página quando a
// folha está lá (o mesmo dos relatórios).
function FolhaImpressa({ linha, onFim }) {
  const fimRef = useRef(onFim);
  useEffect(() => { fimRef.current = onFim; });
  useEffect(() => {
    const fim = () => fimRef.current();
    window.addEventListener('afterprint', fim);
    const t = setTimeout(() => window.print(), 50);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', fim); };
  }, []);
  const a = linha.assinatura;
  return createPortal(
    <div data-relatorio-impresso="" className="hidden print:block">
      <style>{'@page { size: A4; margin: 14mm; }'}</style>
      <DocumentoContrato blocos={linha.blocos} className="max-w-none px-0 py-0 shadow-none ring-0 sm:px-0 sm:py-0" />
      {a && (
        <div className="mt-6 break-inside-avoid rounded-md border border-slate-300 p-4 text-[11pt] text-slate-900">
          <p className="font-bold">Assinado eletronicamente</p>
          {a.desenho && <img src={a.desenho} alt="" className="mt-2 h-20 object-contain" />}
          <p className="mt-2">{a.nome} · CPF {a.cpfFinal} · {quandoAssinou(new Date(a.em).toISOString())} (horário de Brasília)</p>
          <p>Contrato {linha.codigo}{linha.versao ? ` · versão ${linha.versao}` : ''} · código do texto {String(a.hash || '').slice(0, 16)}</p>
          <p className="mt-1 text-[9pt] text-slate-600">Assinatura eletrônica com conferência do CPF e da data de nascimento (MP 2.200-2/2001, art. 10, § 2º, e Lei 14.063/2020).</p>
        </div>
      )}
    </div>,
    document.body,
  );
}

function Canais({ canais, onMudar, disabled }) {
  const id = useId();
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13.5px]">
      {[['email', 'E-mail'], ['zap', 'WhatsApp, pelo Stronizap']].map(([k, nome]) => (
        <label key={k} htmlFor={`${id}-${k}`} className="inline-flex items-center gap-2">
          <input id={`${id}-${k}`} type="checkbox" className="size-4 accent-brand-600" checked={canais[k]} disabled={disabled} onChange={(e) => onMudar({ ...canais, [k]: e.target.checked })} />
          {nome}
        </label>
      ))}
    </div>
  );
}

function Assinado({ linha, onVer, verAberto, onImprimir }) {
  const a = linha.assinatura;
  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
      <p className="flex items-center gap-2 text-[15px] font-bold text-emerald-800 dark:text-emerald-300">
        <CheckCircle2 size={17} aria-hidden="true" />Assinado em {quandoAssinou(new Date(a.em).toISOString())}
      </p>
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Quem assinou</dt><dd className="font-semibold">{a.nome}{a.papel === 'responsavel' ? ', responsável' : ''}</dd></div>
        <div><dt className="text-muted-foreground">CPF</dt><dd className="num">{a.cpfFinal}</dd></div>
        <div><dt className="text-muted-foreground">Contrato</dt><dd className="num">{linha.codigo}{linha.versao ? ` · versão ${linha.versao}` : ''}</dd></div>
        <div><dt className="text-muted-foreground">Aparelho</dt><dd className="truncate" title={a.aparelho || ''}>{a.aparelho ? a.aparelho.slice(0, 60) : '—'}</dd></div>
      </dl>
      {a.desenho && <img src={a.desenho} alt={`Assinatura de ${a.nome}`} className="mt-3 h-16 max-w-full rounded-lg bg-white object-contain p-1" />}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={BOTAO_SEC} onClick={onVer} aria-expanded={verAberto}><FileSignature size={15} aria-hidden="true" />{verAberto ? 'Esconder o contrato' : 'Ver o contrato'}</button>
        <button type="button" className={BOTAO_SEC} onClick={onImprimir}><Printer size={15} aria-hidden="true" />Salvar em PDF</button>
      </div>
    </section>
  );
}

function Esperando({ linha, link }) {
  const toast = useToast();
  const copiar = async () => {
    try { await navigator.clipboard.writeText(link); toast.success('Link copiado.'); } catch { toast.error('Não deu para copiar o link.'); }
  };
  const zap = linha.canais.find((c) => c.canal === 'zap');
  const href = zap?.para ? stronizapHref(zap.para, linha.mensagem || link) : null;
  return (
    <section className="rounded-2xl border border-border p-4">
      <p className="flex items-center gap-2 text-[15px] font-bold">
        {linha.situacao === 'vencido' ? <AlertTriangle size={16} className="text-amber-600" aria-hidden="true" /> : <Send size={15} className="text-brand-600" aria-hidden="true" />}
        {linha.rotulo}
        {linha.versao ? <span className="text-[13px] font-normal text-muted-foreground">· versão {linha.versao}</span> : null}
      </p>
      <ul className="mt-2 flex flex-col gap-1 text-[13px] text-slate-700 dark:text-slate-300">
        <li>Mandado em {quandoAssinou(linha.enviadoEm ? new Date(linha.enviadoEm).toISOString() : null) || '…'}{linha.enviadoPorNome ? `, por ${linha.enviadoPorNome}` : ''}.</li>
        {linha.canais.map((c) => <li key={c.canal}>{c.nome}: {c.situacao}{c.para ? ` (${c.para})` : ''}.</li>)}
        <li>{linha.abertoEm ? `Abriu em ${quandoAssinou(new Date(linha.abertoEm).toISOString())}.` : 'Ainda não abriu o link.'}</li>
        <li>{linha.situacao === 'vencido' ? `O link venceu em ${fmtDia(linha.expiraEm)}. Reenvie para mandar um novo.` : `O link vale até ${fmtDia(linha.expiraEm)}.`}</li>
        {linha.bloqueiaEm && (
          <li className={cn('flex items-center gap-1.5', linha.bloqueado ? 'font-semibold text-rose-700 dark:text-rose-300' : 'text-amber-700 dark:text-amber-300')}>
            <Lock size={13} aria-hidden="true" />
            {linha.bloqueado ? `Em Clientes bloqueados desde ${fmtDia(linha.bloqueiaEm)}.` : `Sem assinar, entra em Clientes bloqueados em ${fmtDia(linha.bloqueiaEm)}.`}
          </li>
        )}
      </ul>
      {linha.situacao === 'aguardando' && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={BOTAO_SEC} onClick={copiar}><Copy size={15} aria-hidden="true" />Copiar o link</button>
          {href && <a href={href} target="_blank" rel="noopener noreferrer" className={BOTAO_SEC}><MessageCircle size={15} aria-hidden="true" />Abrir no Stronizap</a>}
        </div>
      )}
    </section>
  );
}

// A versão publicada do modelo de agora, lida uma vez com a janela aberta.
function useVersaoDoModelo(db, modeloId) {
  const [lido, setLido] = useState({ id: null, versao: null });
  useEffect(() => {
    if (!db || !modeloId) return undefined;
    let cancelado = false;
    getDoc(doc(db, 'artifacts', appId, 'public', 'data', CONTRATO_MODELOS_PATH, modeloId))
      .then((snap) => { if (!cancelado) setLido({ id: modeloId, versao: snap.exists() && snap.data()?.arquivado !== true ? Number(snap.data()?.versao) || null : null }); })
      .catch(() => { if (!cancelado) setLido({ id: modeloId, versao: null }); });
    return () => { cancelado = true; };
  }, [db, modeloId]);
  return lido.id === modeloId ? lido.versao : null;
}

export function AssinaturaDialog({ db, appUser, contrato, modeloId = null, temModelo = false, podeMandar = false, onClose }) {
  const versaoDoModelo = useVersaoDoModelo(db, modeloId);
  const toast = useToast();
  const { docs, erro } = useAssinaturasDoContrato({ db, contratoId: contrato?.id });
  const [verAberto, setVerAberto] = useState(false);
  const [imprimindo, setImprimindo] = useState(null);
  const [enviando, setEnviando] = useState(false);
  // Dois cliques antes de a tela redesenhar mandariam dois links, e o
  // primeiro morreria na hora: a trava é uma ref, que muda no mesmo clique.
  const enviandoRef = useRef(false);
  const [falha, setFalha] = useState('');
  const [manual, setManual] = useState(null);
  const linhas = docs ? linhasDosEnvios(docs, Date.now()) : null;
  const resumo = contrato?.assinatura || {};
  const assinada = linhas?.find((l) => l.id === resumo.assinadoId && l.assinatura) || linhas?.find((l) => l.assinatura) || null;
  const ultima = linhas?.find((l) => l.id === resumo.ultimoId) || linhas?.[0] || null;
  const esperando = ultima && ultima.id !== assinada?.id && (ultima.situacao === 'aguardando' || ultima.situacao === 'vencido') ? ultima : null;
  const anteriores = (linhas || []).filter((l) => l.id !== assinada?.id && l.id !== esperando?.id);
  // O Corrigir mudou plano, valor, início ou adicionais depois do envio: o
  // link que espera não abre mais, e a assinatura que vale é do texto antigo.
  const mudou = contratoMudouDesde(resumo, contrato);
  const novaVersao = versaoParaReenviar({ versaoDoModelo, assinadaVersao: resumo.assinadaVersao, ultimaVersao: resumo.ultimaVersao });
  const padrao = { email: true, zap: true };
  if (ultima?.canais?.length) { padrao.email = ultima.canais.some((c) => c.canal === 'email'); padrao.zap = ultima.canais.some((c) => c.canal === 'zap'); }
  const [canais, setCanais] = useState(null);
  const canaisAgora = canais ?? padrao;
  const link = (l) => linkDaAssinatura(origemDosLinks(appUser?.tenantModules, window.location.origin), enderecoDaAcademia(appId), l.id);

  const mandar = async () => {
    if (enviandoRef.current) return;
    if (!canaisAgora.email && !canaisAgora.zap) { setFalha('Escolha por onde mandar.'); return; }
    enviandoRef.current = true;
    setEnviando(true);
    setFalha('');
    setManual(null);
    try {
      const r = await chamarAssinatura('assinatura-enviar', { contratoId: contrato.id, canais: canaisAgora });
      const aviso = textoDoEnvio(r);
      if (aviso.tom === 'ok') toast.success(aviso.texto); else toast.warning(aviso.texto);
      if (r.zapManual) setManual(r.zapManual);
    } catch (e) {
      setFalha(e.code === 'faltam_dados' ? `${e.message} Complete na aba Cadastro e mande de novo.` : e.message);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const reenviarTexto = novaVersao ? `Reenviar com a versão ${novaVersao}` : (esperando || assinada) ? (mudou ? 'Reenviar o texto novo' : 'Reenviar') : 'Mandar para assinar';
  const podeReenviar = podeMandar && temModelo && contrato?.status !== 'cancelado';

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        overlayClassName="z-[200] bg-slate-900/40 backdrop-blur-[3px] dark:bg-black/60"
        className="z-[200] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 rounded-[20px] border-border bg-popover p-0 sm:max-w-[640px]"
      >
        <div className="border-b border-border px-6 pb-4 pt-5">
          <DialogTitle className="font-display text-[20px] font-bold tracking-tight">Assinatura do contrato</DialogTitle>
          <DialogDescription className="num mt-0.5 text-[13px] text-muted-foreground">
            {contrato?.planName || 'Contrato'} · #{shortContractId(contrato?.id || '')}
          </DialogDescription>
        </div>
        <div className="thin-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 py-5">
          {erro && <p role="alert" className="text-[13.5px] text-rose-700">Não deu para ler as assinaturas. Recarregue a página.</p>}
          {!erro && !linhas && <p role="status" className="flex items-center gap-2 text-[13.5px] text-muted-foreground"><Loader2 size={15} className="animate-spin" aria-hidden="true" />Lendo…</p>}
          {linhas && !linhas.length && (
            <p className="text-[13.5px] text-muted-foreground">
              {temModelo ? 'Este contrato ainda não foi mandado para assinar.' : 'O contrato vendido não tem modelo para assinar. Escolha um em Configurações, Contratos.'}
            </p>
          )}
          {mudou && (
            <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-[13px] leading-snug text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle size={15} className="mt-px flex-none" aria-hidden="true" />
              <span>
                O contrato mudou depois do envio (plano, valor, início ou adicionais).{' '}
                {esperando ? 'O link mandado tem o texto antigo e não abre mais.' : 'A assinatura que existe é do texto antigo.'}{' '}
                Reenvie para assinar o texto novo.
              </span>
            </div>
          )}
          {novaVersao && (assinada || esperando) && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-[13px] leading-snug text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle size={15} className="mt-px flex-none" aria-hidden="true" />
              <span>O modelo tem a versão {novaVersao}. {assinada ? `Vale a versão ${assinada.versao} assinada até o aluno assinar a nova.` : 'O envio que espera é de uma versão anterior.'}</span>
            </div>
          )}
          {esperando && <Esperando linha={esperando} link={link(esperando)} />}
          {assinada && <Assinado linha={assinada} verAberto={verAberto} onVer={() => setVerAberto((v) => !v)} onImprimir={() => setImprimindo(assinada)} />}
          {assinada && verAberto && <DocumentoContrato blocos={assinada.blocos} className="px-5 py-6 sm:px-8 sm:py-8" />}
          {anteriores.length > 0 && (
            <details className="rounded-xl border border-border px-4 py-2.5 text-[13px]">
              <summary className="cursor-pointer font-semibold">Envios anteriores ({anteriores.length})</summary>
              <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">
                {anteriores.map((l) => <li key={l.id} className="num">{fmtDia(l.enviadoEm)} · {l.codigo}{l.versao ? ` · versão ${l.versao}` : ''} · {l.rotulo}</li>)}
              </ul>
            </details>
          )}
          {manual && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] dark:bg-white/[0.04]">
              <span>Pelo Stronizap não foi sozinho. Mande pela conversa:</span>
              <a href={stronizapHref(manual.telefone, manual.texto)} target="_blank" rel="noopener noreferrer" className={BOTAO_SEC}><MessageCircle size={15} aria-hidden="true" />Abrir no Stronizap</a>
            </div>
          )}
        </div>
        {podeReenviar && linhas && (
          <div className="flex flex-col gap-3 border-t border-border px-6 py-4">
            <Canais canais={canaisAgora} onMudar={setCanais} disabled={enviando} />
            <p role="alert" className="min-h-0 text-[13px] font-medium text-rose-700 empty:hidden">{falha}</p>
            <div className="flex justify-end">
              <button type="button" className={BOTAO_PRI} onClick={mandar} aria-disabled={enviando || undefined}>
                <Send size={15} aria-hidden="true" />{enviando ? 'Mandando…' : reenviarTexto}
              </button>
            </div>
          </div>
        )}
        {imprimindo && <FolhaImpressa linha={imprimindo} onFim={() => setImprimindo(null)} />}
      </DialogContent>
    </Dialog>
  );
}
