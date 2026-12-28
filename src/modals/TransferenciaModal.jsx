// Transferir contrato e Dar dias (Registro geral, fase 2). Mesma casca, chips e
// textos da janela do Trancamento. A conta mora em lib/transferencia.js; a
// gravação da transferência, em lib/transferenciaWrites.js (um lote só, com as
// duas fichas); o Dar dias grava pelo commitContractPatch.
// Mockup aprovado pelo Johnny em 04/12/2026: https://claude.ai/artifact/XmEasVoaZLuN2JVtdvo7sQ
import { useRef, useState } from 'react';
import { ArrowRightLeft, Gift, X } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { commitContractPatch } from '../lib/contractsWrites.js';
import {
  DIAS_SUGERIDOS, MAX_DIAS_DADOS, MOTIVOS_DOS_DIAS, SEM_DESTINO, SEM_MOTIVO, diasRestantes, fimComDias, fraseDaTransferencia,
  montarDarDias, planoDaTransferencia, problemaDosDias,
} from '../lib/transferencia.js';
import { gravarTransferencia } from '../lib/transferenciaWrites.js';
import { ACTIONS, can } from '../lib/acesso.js';
import { getSafeDateOrNull, toDateInputValue } from '../lib/dates.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { aulasDoAluno } from '../lib/agenda/aulasGravadas.js';
import { cancelarAulasDoContrato } from '../lib/agenda/agendaWrites.js';
import { ddmmaaaa, somarDias } from '../lib/faltosos/dias.js';
import { comNomeNaTela } from '../lib/financeiro/cobranca.js';
import { lerReais } from '../lib/financeiro/recebimento.js';
import { digitarReais } from '../lib/digitarReais.js';
import { isClientLead, normalizeLeadDoc } from '../lib/leads.js';
import { deriveLeadState } from '../lib/leadState.js';
import { fmtBRL } from '../lib/format.js';
import { cn } from '../lib/utils.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog.jsx';
import { Checkbox } from '../components/ui/checkbox.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { ReferrerPicker } from '../components/profile/ReferrerPicker.jsx';
import { ReceberTitulosModal } from './ReceberTitulosModal.jsx';

const LABEL = 'text-[9.5px] font-bold uppercase tracking-[.08em] text-slate-500 dark:text-slate-400 block mb-2';
const INPUT = 'num h-10 w-[160px] rounded-[10px] border border-border bg-card text-[13px] px-3 outline-none focus:border-brand-400 transition';
const CHIP = 'h-[30px] px-3 rounded-lg border-[1.5px] text-[12px] font-semibold whitespace-nowrap transition focus-visible:anel-foco';
const CHIP_ON = 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300';
const CHIP_OFF = 'border-border bg-card text-slate-600 dark:text-slate-300 hover:border-brand-200 dark:hover:border-brand-500/45';
const TEXTO_CAMPO = 'h-10 w-full rounded-[10px] border border-border bg-card text-[13px] px-3 outline-none focus:border-brand-400 transition';
const PREVIEW = 'num text-[12px] leading-[1.5] text-slate-600 dark:text-slate-300 text-pretty rounded-[10px] bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const brl = (c) => fmtBRL((Number(c) || 0) / 100);
const fmtDia = (d) => (getSafeDateOrNull(d) ? getSafeDateOrNull(d).toLocaleDateString('pt-BR') : '');
const primeiroNome = (nome) => (String(nome || '').trim().split(/\s+/)[0]) || 'O cliente';
const soDigitos = (v) => String(v || '').replace(/\D/g, '');
// Os problemas que só pedem o campo preenchido: o botão fica apagado e a
// janela não mostra aviso.
const FALTA_PREENCHER = new Set([SEM_DESTINO, SEM_MOTIVO]);

function Segmento({ valor, opcoes, onChange, rotulo }) {
  return (
    <div className="inline-flex flex-wrap rounded-[10px] bg-slate-100 p-1 dark:bg-white/[0.06]" role="radiogroup" aria-label={rotulo}>
      {opcoes.map(([v, r]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          onClick={() => onChange(v)}
          className={cn('h-8 rounded-[8px] px-3 text-[12.5px] font-semibold transition focus-visible:anel-foco', valor === v ? 'bg-card text-slate-900 shadow-sm dark:text-white' : 'text-slate-500 dark:text-slate-400')}
        >{r}</button>
      ))}
    </div>
  );
}

function Casca({
  icon: Icon, chip, title, sub, children, confirmar, saving, submitting, barrado, onClose, onConfirm, onOpenChange,
}) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent overlayClassName="z-[210]" className="z-[210] max-w-[560px] gap-0 p-0 block overflow-hidden rounded-2xl border-border">
        <div className="flex items-start gap-3.5 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-white/[0.06]">
          <span className={cn('size-10 flex-none rounded-xl grid place-items-center', chip)}><Icon size={19} /></span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="font-display text-[18px] font-bold tracking-tight">{title}</DialogTitle>
            <div className="num text-[12.5px] text-slate-500 dark:text-slate-400 mt-1 truncate">{sub}</div>
          </div>
        </div>
        <div className="px-6 py-5 flex flex-col gap-4 max-h-[calc(100dvh-12rem)] overflow-y-auto" inert={submitting ? true : undefined}>{children}</div>
        <div className="flex items-center justify-end gap-2 px-6 py-3.5 border-t border-slate-100 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="h-[38px] px-4 rounded-[10px] text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white transition disabled:opacity-50"
          >Voltar</button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting || barrado}
            className="inline-flex items-center gap-2 h-[38px] px-4 rounded-[10px] text-white text-[13px] font-semibold whitespace-nowrap transition bg-brand-600 hover:bg-brand-700 disabled:opacity-50"
          >
            <Icon size={14} />{submitting ? saving : confirmar}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// O cartão de quem recebe, no lugar da busca. O X volta para a busca.
function PessoaEscolhida({ pessoa, contrato, lendo, onTrocar }) {
  const { contractThresholdDays } = useGeneralConfig();
  const cliente = isClientLead(pessoa);
  const detalhe = cliente
    ? ['Cliente', contrato?.planName && getSafeDateOrNull(contrato.endsAt)
      ? `${contrato.planName} até ${fmtDia(contrato.endsAt)}`
      : deriveLeadState(pessoa, new Date(), contractThresholdDays).label].filter(Boolean).join(' · ')
    : ['Lead', pessoa.status].filter(Boolean).join(' · ');
  return (
    <div className="flex items-center gap-3 rounded-[10px] border border-border bg-card px-3 py-2.5">
      <Avatar name={pessoa.name} size={30} photoUrl={pessoa.photoUrl || null} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-semibold">{pessoa.name || 'Sem nome'}</div>
        <div className="num truncate text-[12px] text-muted-foreground">{lendo ? 'Conferindo o cadastro…' : detalhe}</div>
      </div>
      <button
        type="button"
        onClick={onTrocar}
        aria-label="Trocar a pessoa"
        className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent focus-visible:anel-foco"
      ><X size={14} /></button>
    </div>
  );
}

// `titulos`: as parcelas de quem passa (Stronix 2.0), ou null sem o módulo.
function TransferirContratoModal({
  lead, appUser, db, contract, titulos = null, titulosErro = false, titulosCarregando = false, onClose, onDone, agora = null,
}) {
  const toast = useToast();
  const { contratos, planos } = useGeneralConfig();
  const now = agora || new Date();
  const de = primeiroNome(lead?.name);
  const planName = contract?.planName || lead?.currentPlanName || 'Plano';
  const restantes = diasRestantes(contract, now);
  const podePassarParcelas = can(appUser, ACTIONS.FIN_CANCELAR);
  const podeReceber = can(appUser, ACTIONS.FIN_RECEBER);

  const [destino, setDestino] = useState(null);
  const [lendoDestino, setLendoDestino] = useState(false);
  const leitura = useRef(0);
  const [modo, setModo] = useState('todos');
  const [diasParte, setDiasParte] = useState('');
  const [parcelas, setParcelas] = useState('ficam');
  const [taxaLigada, setTaxaLigada] = useState(false);
  const [taxaTexto, setTaxaTexto] = useState('');
  const [quemPaga, setQuemPaga] = useState('origem');
  const [motivo, setMotivo] = useState('');
  const [receber, setReceber] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const destinoContrato = destino?.currentContractId
    ? (contratos || []).find((c) => c.id === destino.currentContractId) || null
    : null;
  const para = destino ? primeiroNome(destino.name) : 'quem recebe';
  const taxa = { ligada: taxaLigada, centavos: lerReais(taxaTexto), quem: quemPaga };
  const entrada = {
    contrato: contract, lead, destinoLead: destino, destinoContrato, modo,
    diasParte: modo === 'parte' ? (soDigitos(diasParte) ? Number(soDigitos(diasParte)) : null) : null,
    parcelas, taxa, motivo, titulos, titulosErro, podePassarParcelas, agora: now,
  };
  const plano = planoDaTransferencia(entrada);
  const lendo = Boolean(titulos) && titulosCarregando && !titulosErro;
  const vencida = plano.vencidas?.[0] || null;
  const barrado = lendo || lendoDestino || Boolean(plano.problema);
  const falta = FALTA_PREENCHER.has(plano.problema);
  const frase = lendo ? 'Lendo as parcelas do cliente…'
    : vencida ? 'Recebida a parcela, a transferência libera.'
      : plano.problema && plano.problema !== SEM_MOTIVO ? null
        : fraseDaTransferencia({ plano, contrato: contract, lead, destinoLead: destino, modo, parcelas, taxa, agora: now });

  // A pessoa escolhida na busca é relida na hora, para o contrato dela e o
  // dono estarem certos na gravação.
  const escolher = async (pessoa) => {
    const n = ++leitura.current;
    setDestino(pessoa);
    if (!pessoa) { setLendoDestino(false); return; }
    setLendoDestino(true);
    try {
      const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, pessoa.id));
      if (n !== leitura.current) return;
      if (!snap.exists()) { setDestino(null); toast.warning('Esse cadastro não existe mais.'); return; }
      setDestino(normalizeLeadDoc(snap));
    } catch (e) {
      if (n !== leitura.current) return;
      console.error('Leitura de quem recebe:', e?.code || e?.message || 'erro');
      setDestino(null);
      toast.error('Não deu para ler esse cadastro. Tente de novo.');
    } finally {
      if (n === leitura.current) setLendoDestino(false);
    }
  };

  const handleClose = (open) => { if (!open && !submitting && !receber) onClose && onClose(); };

  const gravar = async () => {
    if (barrado || submitting) return;
    setSubmitting(true);
    const quando = new Date();
    try {
      // Refeito com o relógio do clique: o dia pode ter virado com a janela aberta.
      const final = planoDaTransferencia({ ...entrada, agora: quando });
      if (final.problema) { toast.warning(final.problema); return; }
      const feito = await gravarTransferencia({
        db, appUser, plano: final, contrato: contract, lead, destinoLead: destino, destinoContrato,
        modo, parcelas, taxa, motivo, agora: quando,
      });
      toast.success(modo === 'parte' ? `${plural(final.dias, 'dia transferido', 'dias transferidos')} para ${para}.` : `Contrato transferido para ${para}.`);
      // Passando todos os dias, o contrato de quem passou termina hoje: as aulas
      // marcadas depois liberam a vaga, como no Cancelar (decisão 24 das
      // Agendas). A falha só avisa: a transferência já está gravada.
      if (modo === 'todos' && hasModule(appUser?.tenantModules, MODULES.FALTOSOS)) {
        try {
          const aPartirDe = somarDias(toDateInputValue(quando), 1);
          const aulas = await aulasDoAluno({ db, leadId: lead.id });
          const chaves = aulas.filter((a) => a.dia >= aPartirDe && (a.status ?? 'aberta') === 'aberta').map((a) => a.id);
          if (chaves.length) {
            const doAluno = (contratos || []).filter((c) => c?.leadId === lead?.id);
            await cancelarAulasDoContrato({
              db, appUser, leadId: lead.id, chaves, aPartirDe, agora: new Date(), planos,
              contratoCancelado: { ...contract, ...feito.origemPatch },
              contratosQueFicam: doAluno.filter((c) => c.id !== contract.id),
            });
          }
        } catch (e) {
          console.error('Agenda depois da transferência:', e?.code || e?.message || 'erro');
          toast.warning('O contrato foi transferido, mas as aulas marcadas depois de hoje continuam na Agenda. Cancele pela aba Frequência da ficha.');
        }
      }
      onDone && onDone();
    } catch (e) {
      console.error('Erro na transferência:', e?.code || e?.message || 'erro');
      toast.error('Não foi possível transferir. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const n = plano.dias;
  const confirmar = !vencida && n ? `Transferir ${plural(n, 'dia', 'dias')}` : 'Transferir';
  const abertas = plano.abertas || [];
  const somaAbertas = abertas.reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);
  const parteN = Number(soDigitos(diasParte)) || 0;
  const ficaComDe = modo === 'parte' && parteN > 0 && parteN < restantes ? restantes - parteN : null;

  return (
    <>
      <Casca
        icon={ArrowRightLeft}
        chip="bg-brand-500/12 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300"
        title="Transferir contrato"
        sub={`${lead?.name || 'Cliente'} · ${planName} · restam ${plural(restantes, 'dia', 'dias')}, até ${fmtDia(contract?.endsAt)}`}
        confirmar={confirmar}
        saving="Transferindo..."
        submitting={submitting}
        barrado={barrado}
        onClose={() => onClose && onClose()}
        onConfirm={gravar}
        onOpenChange={handleClose}
      >
        {vencida && (
          <div role="alert" className="flex items-start gap-3 rounded-[10px] bg-rose-50 px-3.5 py-3 dark:bg-rose-500/10">
            <div className="min-w-0 flex-1 text-[12.5px] leading-[1.5] text-rose-800 dark:text-rose-200">
              <p className="font-semibold">{plano.problema}</p>
              <p className="num mt-0.5">{`${comNomeNaTela(vencida).rotulo || 'Parcela'}, ${brl(vencida.valorCentavos)}, venceu em ${ddmmaaaa(vencida.vencimento)}.`}</p>
            </div>
            {podeReceber && (
              <button
                type="button"
                onClick={() => setReceber(vencida)}
                className="h-8 flex-none rounded-[9px] bg-card px-3 text-[12.5px] font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100 focus-visible:anel-foco dark:text-rose-200 dark:ring-rose-500/40 dark:hover:bg-rose-500/15"
              >Receber parcela</button>
            )}
          </div>
        )}

        <div className={cn('flex flex-col gap-4', vencida && 'opacity-50')} inert={vencida ? true : undefined}>
          <div>
            <div className={LABEL}>Para quem</div>
            {destino ? (
              <PessoaEscolhida pessoa={destino} contrato={destinoContrato} lendo={lendoDestino} onTrocar={() => escolher(null)} />
            ) : (
              <ReferrerPicker
                db={db}
                value={null}
                onSelect={escolher}
                excludeId={lead?.id}
                clientsOnly={false}
                papel="pessoa"
                autoFocus
                placeholder="Buscar por nome, CPF ou WhatsApp"
                emptyText="Ninguém encontrado"
                emptyHint="Quem não está cadastrado entra antes pelo Cadastrar lead."
              />
            )}
            <p className="mt-1.5 text-[12px] text-muted-foreground">Busca por nome ou WhatsApp, em leads e clientes. Quem não está cadastrado entra antes pelo Cadastrar lead.</p>
          </div>

          <div>
            <div className={LABEL}>Quantos dias</div>
            <Segmento
              rotulo="Quantos dias"
              valor={modo}
              onChange={setModo}
              opcoes={[['todos', `Todos os ${plural(restantes, 'dia', 'dias')}`], ['parte', 'Só uma parte']]}
            />
            {modo === 'parte' && (
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <div>
                  <label htmlFor="tr-dias" className={LABEL}>{`Dias para ${para}`}</label>
                  <input
                    id="tr-dias"
                    inputMode="numeric"
                    value={diasParte}
                    onChange={(e) => setDiasParte(soDigitos(e.target.value).slice(0, 4))}
                    autoComplete="off"
                    className={cn(INPUT, 'w-[110px]')}
                  />
                </div>
                {ficaComDe != null && plano.origemFimNovo && (
                  <p className="num pb-2.5 text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
                    {`${de} fica com ${plural(ficaComDe, 'dia', 'dias')}, até ${fmtDia(plano.origemFimNovo)}`}
                  </p>
                )}
              </div>
            )}
          </div>

          {destino && plano.inicio && plano.fim && (
            <div className="rounded-[10px] border border-border px-3.5 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">{`Contrato de ${para}`}</span>
                <span className="num text-[12px] text-muted-foreground whitespace-nowrap">{`${planName} · sem valor`}</span>
              </div>
              <div className="num mt-1.5 text-[13px] text-slate-700 dark:text-slate-200">
                <span className="font-semibold">{fmtDia(plano.inicio)}</span> a <span className="font-semibold">{fmtDia(plano.fim)}</span>{`, ${plural(plano.dias, 'dia', 'dias')}`}
              </div>
              {plano.emendado && <p className="mt-1 text-[12px] text-muted-foreground">{`Começa no dia seguinte ao fim do contrato que ${para} já tem.`}</p>}
            </div>
          )}

          {modo === 'todos' && abertas.length > 0 && (
            <div>
              <div className={LABEL}>Parcelas em aberto</div>
              <Segmento
                rotulo="Parcelas em aberto"
                valor={parcelas}
                onChange={setParcelas}
                opcoes={[['ficam', `Ficam com ${de}`], ['passam', `Passam para ${destino ? para : 'quem recebe'}`]]}
              />
              <p className="num mt-1.5 text-[12px] text-muted-foreground">
                {`${plural(abertas.length, 'parcela em aberto', 'parcelas em aberto')}, ${brl(somaAbertas)}, a próxima em ${ddmmaaaa(abertas[0].vencimento)}. Nenhuma vencida.`}
                {parcelas === 'passam' && !podePassarParcelas ? ' Só quem cancela parcela passa as parcelas.' : ''}
              </p>
            </div>
          )}

          {titulos && (
            <div className="flex items-start gap-2.5 rounded-[10px] border border-border px-3 py-2.5">
              <Checkbox id="tr-taxa" checked={taxaLigada} onCheckedChange={(v) => setTaxaLigada(v === true)} className="mt-0.5" />
              <div className="min-w-0 flex-1 text-[12.5px] leading-[1.5]">
                <label htmlFor="tr-taxa" className="block cursor-pointer font-semibold text-slate-800 dark:text-slate-100">Cobrar taxa de transferência</label>
                <span className="text-slate-600 dark:text-slate-300">Lança uma cobrança avulsa, que aparece no Financeiro de quem paga.</span>
                {taxaLigada && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <input
                      aria-label="Valor da taxa"
                      inputMode="numeric"
                      value={taxaTexto ? `R$ ${taxaTexto}` : ''}
                      onChange={(e) => setTaxaTexto(digitarReais(e))}
                      placeholder="R$ 0,00"
                      autoComplete="off"
                      className={cn(INPUT, 'h-[30px] w-[120px] text-[12.5px]')}
                    />
                    <span className="text-slate-600 dark:text-slate-300">paga por</span>
                    {[['origem', de], ['destino', destino ? para : 'quem recebe']].map(([v, r]) => (
                      <button key={v} type="button" aria-pressed={quemPaga === v} onClick={() => setQuemPaga(v)} className={cn(CHIP, quemPaga === v ? CHIP_ON : CHIP_OFF)}>{r}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="tr-motivo" className={LABEL}>Motivo</label>
            <input
              id="tr-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Mudou de cidade e passou o plano para o irmão, por exemplo."
              autoComplete="off"
              maxLength={200}
              className={TEXTO_CAMPO}
            />
          </div>

          {plano.problema && !vencida && !falta && !lendoDestino && !lendo && (
            <p role="alert" className="rounded-[10px] bg-amber-50 px-3 py-2.5 text-[12.5px] font-semibold leading-[1.5] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">{plano.problema}</p>
          )}
        </div>
        {frase && <p className={PREVIEW}>{frase}</p>}
      </Casca>
      {receber && (
        <ReceberTitulosModal
          db={db}
          lead={lead}
          appUser={appUser}
          titulo={comNomeNaTela(receber)}
          titulos={(titulos || []).filter((t) => t.status === 'aberto' && t.contratoId === receber.contratoId).map(comNomeNaTela)}
          contrato={(contratos || []).find((c) => c.id === receber.contratoId) || null}
          marcados={plano.vencidas.filter((t) => t.contratoId === receber.contratoId).map((t) => t.id)}
          onClose={() => setReceber(null)}
          onDone={() => setReceber(null)}
        />
      )}
    </>
  );
}

// Dar dias: soma dias ao fim do contrato, com motivo. As parcelas não mudam.
function DarDiasModal({ lead, appUser, db, contract, onClose, onDone, agora = null }) {
  const toast = useToast();
  const now = agora || new Date();
  const planName = contract?.planName || lead?.currentPlanName || 'Plano';
  const [dias, setDias] = useState(DIAS_SUGERIDOS[1]);
  const [outro, setOutro] = useState('');
  const [motivo, setMotivo] = useState(null);
  const [obs, setObs] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const n = outro ? Number(outro) : dias;
  const problema = problemaDosDias({ contrato: contract, lead, dias: n, motivo, agora: now });
  const fim = Number.isInteger(n) && n > 0 ? fimComDias(contract, n) : null;
  const frase = problema && problema !== 'Escolha o motivo.' ? problema
    : fim ? `O término vai de ${fmtDia(contract?.endsAt)} para ${fmtDia(fim)}. As parcelas não mudam. Fica no Registro geral da ficha como Dias de bônus, +${plural(n, 'dia', 'dias')}, com o seu nome.`
      : null;

  const handleClose = (open) => { if (!open && !submitting) onClose && onClose(); };

  const gravar = async () => {
    if (problema || submitting) return;
    setSubmitting(true);
    try {
      const built = montarDarDias({ contrato: contract, lead, dias: n, motivo, obs, appUser, agora: new Date() });
      await commitContractPatch({
        db, lead, appUser,
        contractId: contract.id,
        contractPatch: built.contractPatch,
        leadPatch: built.leadPatch,
        interactionText: built.interactionText,
        linkedContractId: null,
        linkedContractPatch: null,
        registro: { acao: 'darDias', contract, motivo: built.motivoDoRegistro, parcelas: [] },
      });
      toast.success(`${plural(n, 'dia somado', 'dias somados')} ao contrato.`);
      onDone && onDone();
    } catch (e) {
      console.error('Erro no Dar dias:', e?.code || e?.message || 'erro');
      toast.error('Não foi possível salvar. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Casca
      icon={Gift}
      chip="bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
      title="Dar dias"
      sub={`${lead?.name || 'Cliente'} · ${planName} · até ${fmtDia(contract?.endsAt)}`}
      confirmar={Number.isInteger(n) && n > 0 ? `Dar ${plural(n, 'dia', 'dias')}` : 'Dar dias'}
      saving="Salvando..."
      submitting={submitting}
      barrado={Boolean(problema)}
      onClose={() => onClose && onClose()}
      onConfirm={gravar}
      onOpenChange={handleClose}
    >
      <div>
        <div className={LABEL}>Quantos dias</div>
        <div className="flex flex-wrap items-center gap-1.5">
          {DIAS_SUGERIDOS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={!outro && dias === d}
              onClick={() => { setDias(d); setOutro(''); }}
              className={cn(CHIP, !outro && dias === d ? CHIP_ON : CHIP_OFF)}
            >{plural(d, 'dia', 'dias')}</button>
          ))}
          <input
            aria-label="Outro número de dias"
            inputMode="numeric"
            placeholder="Outro"
            value={outro}
            onChange={(e) => setOutro(soDigitos(e.target.value).slice(0, String(MAX_DIAS_DADOS).length))}
            autoComplete="off"
            className={cn(INPUT, 'h-[30px] w-[80px] text-[12px]', outro && 'border-brand-600 dark:border-brand-500')}
          />
        </div>
      </div>
      <div>
        <div className={LABEL}>Motivo</div>
        <div className="flex flex-wrap gap-1.5">
          {MOTIVOS_DOS_DIAS.map((r) => (
            <button key={r} type="button" aria-pressed={motivo === r} onClick={() => setMotivo(r)} className={cn(CHIP, motivo === r ? CHIP_ON : CHIP_OFF)}>{r}</button>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor="dd-obs" className={LABEL}>Observação <span className="font-medium normal-case tracking-normal text-slate-400">(opcional)</span></label>
        <input
          id="dd-obs"
          value={obs}
          onChange={(e) => setObs(e.target.value)}
          placeholder="O que aconteceu, em uma linha."
          autoComplete="off"
          maxLength={200}
          className={TEXTO_CAMPO}
        />
      </div>
      {frase && <p className={PREVIEW}>{frase}</p>}
    </Casca>
  );
}

export { DarDiasModal, TransferirContratoModal };
