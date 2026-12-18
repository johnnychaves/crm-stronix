// O editor de uma automação, numa gaveta: o nome, o que dispara e quando, para
// quem, por onde e o texto de cada canal, com a prévia "Como chega" ao lado,
// preenchida com um aluno de verdade quando alguém receberia hoje. Grava pelo
// mensagensWrites.js; salvar não liga nem desliga (isso é na lista). O "Mandar
// um teste para mim" manda o texto com os valores de exemplo para quem edita.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCheck, Info, Plus, Send, Trash2, X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { Checkbox } from '../../components/ui/checkbox.jsx';
import { cn } from '../../lib/utils.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useDadosDaPrevia } from '../../hooks/useMensagens.js';
import { CANAIS, GATILHOS, GRUPOS, NOME_DO_CANAL, NOME_DO_TIPO, gatilhoDe, variaveisDoGatilho } from '../../lib/mensagens/catalogo.js';
import {
  DIAS_POR_AUTOMACAO, NOME_MAX, TEXTO_MAX, VENDAS, faltaTexto, problemaDaAutomacao, rascunhoDaAutomacao,
  rascunhoEmBranco, rascunhoDoModelo, trocarGatilho, trocarReferencia,
} from '../../lib/mensagens/automacoes.js';
import { preencher, VALORES_DE_EXEMPLO } from '../../lib/mensagens/texto.js';
import { contagemPorCanal, quemRecebe } from '../../lib/mensagens/publico.js';
import { apagarAutomacao, criarAutomacao, salvarAutomacao } from '../../lib/mensagens/mensagensWrites.js';
import { CANAIS_DO_TESTE, linhasDoTeste, mandarTeste } from '../../lib/mensagens/mandarTeste.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, CAMPO, CanalPill, ICONE_DO_CANAL } from './partes.jsx';

const ROTULO_DA_REFERENCIA = Object.freeze({ antes: 'Antes', no_dia: 'No dia', depois: 'Depois', fato: 'Na hora' });
const NOME_DA_VENDA = Object.freeze({ nova: 'Só matrícula nova', renovacao: 'Só renovação', todas: 'Matrícula e renovação' });

function Bloco({ n, titulo, dica, children, ultimo = false }) {
  return (
    <section className="flex gap-3" aria-labelledby={`msg-bloco-${n}`}>
      <div className="flex flex-col items-center">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-600 text-[12px] font-bold text-white" aria-hidden="true">{n}</span>
        {!ultimo && <div className="my-1 w-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />}
      </div>
      <div className="min-w-0 flex-1 pb-7">
        <h3 id={`msg-bloco-${n}`} className="text-[15px] font-semibold text-foreground">{titulo}</h3>
        {dica && <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{dica}</p>}
        <div className="mt-3">{children}</div>
      </div>
    </section>
  );
}

const pessoas = (n) => `${n} ${n === 1 ? 'aluno' : 'alunos'}`;

// O que o canal alcança hoje, numa frase.
function alcanceTexto(canal, conta, pronto, semPrevia) {
  if (canal === 'app') return 'Chega a quem tem o app com a notificação ligada. O app ainda não foi liberado aos alunos: até lá, só os testadores.';
  if (semPrevia || conta[canal] == null) return canal === 'zap' ? 'Pelo WhatsApp da automação, um de cada vez.' : 'Pelo e-mail da academia.';
  if (!pronto) return 'Contando…';
  const n = conta[canal];
  return canal === 'zap'
    ? `Pelo WhatsApp da automação, um de cada vez. Hoje alcançaria ${pessoas(n)}.`
    : `Pelo e-mail da academia. Hoje alcançaria ${pessoas(n)} com e-mail no cadastro.`;
}

function Bolha({ canal, texto, assunto, academia }) {
  if (canal === 'zap') {
    return (
      <div className="rounded-[26px] border border-border bg-[#EFE7DD] p-3 dark:bg-[#0B141A]">
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-white/70 px-2.5 py-1.5 text-[12px] font-semibold text-slate-800 dark:bg-white/[0.06] dark:text-slate-100">
          <span className="grid size-6 place-items-center rounded-full bg-brand-600 text-[10px] font-bold text-white" aria-hidden="true">{(academia || 'A').slice(0, 1)}</span>{academia || 'Academia'}
        </div>
        <div className="ml-auto max-w-[94%] whitespace-pre-line break-words rounded-xl rounded-tr-sm bg-[#D9FDD3] px-3 py-2 text-[13px] leading-snug text-[#111B21] shadow-sm dark:bg-[#005C4B] dark:text-[#E9EDEF]">
          {texto || <span className="italic opacity-60">Sem texto</span>}
          <span className="mt-1 flex items-center justify-end gap-1 text-[10.5px] text-[#667781] dark:text-[#8696A0]">09:00 <CheckCheck className="size-3.5 text-[#53BDEB]" aria-hidden="true" /></span>
        </div>
      </div>
    );
  }
  if (canal === 'app') {
    return (
      <div className="rounded-[26px] border border-border bg-slate-100 p-3 dark:bg-white/[0.04]">
        <div className="rounded-2xl bg-white/90 p-3 shadow-sm dark:bg-ink-900">
          <p className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground"><span>STRONIX COACH</span><span>agora</span></p>
          <p className="mt-1 text-[13px] font-semibold text-foreground">{academia || 'Academia'}</p>
          <p className="mt-0.5 whitespace-pre-line break-words text-[13px] text-foreground">{texto || <span className="italic opacity-60">Sem texto</span>}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="border-b border-border px-3.5 py-2.5 text-[12px] text-muted-foreground">
        <p><span className="font-semibold text-foreground">{academia || 'Academia'}</span></p>
        <p className="mt-0.5 font-semibold text-foreground">{assunto || <span className="italic opacity-60">Sem assunto</span>}</p>
      </div>
      <p className="whitespace-pre-line break-words px-3.5 py-3 text-[13px] leading-relaxed text-foreground">{texto || <span className="italic opacity-60">Sem texto</span>}</p>
    </div>
  );
}

function rascunhoInicial(automacao, modelo) {
  if (automacao) return rascunhoDaAutomacao(automacao);
  if (modelo) return rascunhoDoModelo(modelo);
  return rascunhoEmBranco();
}

export function AutomacaoEditor({ open, onClose, db, appUser, automacao = null, modelo = null, ajustes, contratos, academia, hoje }) {
  const toast = useToast();
  const [r, setR] = useState(() => rascunhoInicial(automacao, modelo));
  const [abaTexto, setAbaTexto] = useState(() => rascunhoInicial(automacao, modelo).canais[0] || 'zap');
  const [quem, setQuem] = useState(0);
  const [gravando, setGravando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [confirmaApagar, setConfirmaApagar] = useState(false);
  const textoRef = useRef(null);
  const nomeRef = useRef(null);

  const gt = gatilhoDe(r.gatilho);
  const dados = useDadosDaPrevia({ db, hoje, ativo: open && Boolean(gt?.previa) });
  const previa = useMemo(
    () => (gt ? quemRecebe(r, { leads: dados.leads, titulos: dados.titulos, contratos, academia }, hoje) : { linhas: [], semPrevia: false }),
    [gt, r, dados.leads, dados.titulos, contratos, academia, hoje],
  );
  const conta = useMemo(() => contagemPorCanal(previa.linhas, r.canais), [previa.linhas, r.canais]);
  const linha = previa.linhas.length ? previa.linhas[quem % previa.linhas.length] : null;
  const valores = linha ? { ...linha.valores } : { ...VALORES_DE_EXEMPLO, academia: academia || VALORES_DE_EXEMPLO.academia };

  const problema = problemaDaAutomacao(r, ajustes);
  const falta = faltaTexto(r);
  const canalDoTexto = r.canais.includes(abaTexto) ? abaTexto : r.canais[0] || null;

  // A aba do texto acompanha os canais marcados.
  useEffect(() => { if (open) nomeRef.current?.focus(); }, [open]);

  const muda = (patch) => setR((x) => ({ ...x, ...patch }));
  const mudaQuando = (patch) => setR((x) => ({ ...x, quando: { ...x.quando, ...patch } }));
  const mudaTexto = (canal, valor) => setR((x) => ({ ...x, textos: { ...x.textos, [canal]: valor } }));
  const alternaCanal = (c, ligado) => {
    setR((x) => ({ ...x, canais: CANAIS.filter((k) => (k === c ? ligado : x.canais.includes(k))) }));
    if (ligado) setAbaTexto(c);
  };

  const porVariavel = (id) => {
    if (!canalDoTexto) return;
    const el = textoRef.current;
    const atual = r.textos[canalDoTexto] || '';
    const ini = el ? el.selectionStart : atual.length;
    const fim = el ? el.selectionEnd : atual.length;
    const novo = `${atual.slice(0, ini)}[${id}]${atual.slice(fim)}`;
    mudaTexto(canalDoTexto, novo);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = ini + id.length + 2;
      el.setSelectionRange(pos, pos);
    });
  };

  const salvar = async () => {
    setTentou(true);
    if (problema || gravando) return;
    setGravando(true);
    try {
      if (automacao) await salvarAutomacao({ db, appUser, id: automacao.id, rascunho: r, ajustes });
      else await criarAutomacao({ db, appUser, rascunho: r, ajustes });
      toast.success(automacao ? `Automação salva. Ela continua ${automacao.ligada === true ? 'ligada' : 'desligada'}.` : 'Automação criada, desligada.');
      onClose();
    } catch (e) {
      console.error('mensagens: gravar automação', e);
      toast.error(e?.code === 'sumiu' || e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  };

  const [teste, setTeste] = useState(null);
  const canaisDoTeste = CANAIS_DO_TESTE.filter((c) => r.canais.includes(c));
  const testar = async () => {
    if (teste?.estado === 'mandando' || !canaisDoTeste.length) return;
    const semTexto = canaisDoTeste.find((c) => !String(r.textos[c] || '').trim());
    if (semTexto) { setTeste({ estado: 'erro', texto: `Escreva o texto do ${NOME_DO_CANAL[semTexto]} antes do teste.` }); return; }
    setTeste({ estado: 'mandando' });
    try {
      const { resultado } = await mandarTeste({ rascunho: r, tipo: gt?.tipo ?? null });
      setTeste({ estado: 'feito', linhas: linhasDoTeste(resultado) });
    } catch (e) {
      setTeste({ estado: 'erro', texto: e?.message || 'Não deu para mandar o teste agora.' });
    }
  };

  const apagar = async () => {
    if (!automacao || gravando) return;
    setGravando(true);
    try {
      await apagarAutomacao({ db, id: automacao.id });
      toast.success('Automação apagada.');
      onClose();
    } catch (e) {
      console.error('mensagens: apagar automação', e);
      toast.error('Não deu para apagar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  };

  const texto = canalDoTexto ? preencher(r.textos[canalDoTexto], valores) : { texto: '', faltam: [] };
  const assunto = preencher(r.textos.assunto, valores).texto;
  const erroDoCampo = (campo) => (tentou && problema?.campo === campo ? problema.texto : null);
  const dias = r.quando.dias.filter((d) => d > 0);
  const ref = r.quando.referencia;

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v && !gravando) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onOpenAutoFocus={(e) => e.preventDefault()}
        overlayClassName="z-[130] bg-ink-950/35"
        className="z-[130] w-full gap-0 border-border bg-white p-0 shadow-[0_0_60px_-20px_rgba(8,13,34,.55)] dark:bg-ink-900 sm:max-w-[980px]"
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3 px-7 pt-6">
            <div className="min-w-0">
              <SheetTitle className="font-display text-[24px] font-bold leading-tight tracking-tight">{automacao ? automacao.nome : 'Nova automação'}</SheetTitle>
              <SheetDescription className="mt-1 text-[13.5px] text-muted-foreground">
                {gt ? `${GRUPOS.find((g) => g.id === gt.grupo)?.nome} · ${NOME_DO_TIPO[gt.tipo]} · ` : ''}{automacao?.ligada === true ? 'Ligada' : 'Desligada'}
              </SheetDescription>
            </div>
            <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-2 grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco"><X size={18} /></button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-4 pt-6" inert={gravando || undefined}>
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div>
                <label className="mb-6 flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-foreground">Nome</span>
                  <input ref={nomeRef} value={r.nome} maxLength={NOME_MAX} onChange={(e) => muda({ nome: e.target.value })} placeholder="Ex.: Parcela vence em 3 dias" className={cn(CAMPO, 'w-full')} aria-invalid={Boolean(erroDoCampo('nome')) || undefined} />
                  {erroDoCampo('nome') && <span className="text-[12.5px] text-red-700 dark:text-red-400">{erroDoCampo('nome')}</span>}
                </label>

                <Bloco n={1} titulo="O que dispara e quando" dica={gt?.descricao}>
                  <select
                    aria-label="O que dispara a mensagem"
                    value={r.gatilho || ''}
                    onChange={(e) => setR((x) => trocarGatilho(x, e.target.value))}
                    className={cn(CAMPO, 'w-full max-w-md font-semibold')}
                  >
                    <option value="" disabled>Escolha o que dispara</option>
                    {GRUPOS.map((g) => (
                      <optgroup key={g.id} label={g.nome}>
                        {Object.values(GATILHOS).filter((x) => x.grupo === g.id).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                      </optgroup>
                    ))}
                  </select>

                  {gt && gt.referencias.length > 1 && (
                    <div role="radiogroup" aria-label="Quando" className="mt-3 inline-flex rounded-xl bg-muted p-1">
                      {gt.referencias.map((x) => (
                        <button key={x} type="button" role="radio" aria-checked={ref === x} onClick={() => setR((y) => trocarReferencia(y, x))}
                          className={cn('h-8 rounded-lg px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco', ref === x ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                          {ROTULO_DA_REFERENCIA[x]}
                        </button>
                      ))}
                    </div>
                  )}

                  {gt && (ref === 'antes' || ref === 'depois') && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[14px]">
                      {dias.map((d, i) => (
                        <span key={i} className="inline-flex items-center gap-1">
                          <input
                            type="number" min={1} max={gt.diasMax} value={d} aria-label={`Dias ${ref === 'antes' ? 'antes' : 'depois'}, ${i + 1}º`}
                            onChange={(e) => { const n = Number(e.target.value); mudaQuando({ dias: dias.map((x, j) => (j === i ? n : x)) }); }}
                            className={cn(CAMPO, 'num w-16 text-center')}
                          />
                          {dias.length > 1 && (
                            <button type="button" aria-label="Tirar este dia" onClick={() => mudaQuando({ dias: dias.filter((_, j) => j !== i) })} className="grid size-7 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco"><X className="size-3.5" /></button>
                          )}
                        </span>
                      ))}
                      <span>{dias.length === 1 && dias[0] === 1 ? 'dia' : 'dias'} {ref === 'antes' ? 'antes' : 'depois'} {gt.base}</span>
                      {dias.length < DIAS_POR_AUTOMACAO && (
                        <button type="button" onClick={() => mudaQuando({ dias: [...dias, Math.min(gt.diasMax, (dias[dias.length - 1] || 0) + 1)] })} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12.5px] font-semibold text-brand-700 outline-none hover:bg-brand-50 focus-visible:anel-foco dark:text-brand-300 dark:hover:bg-brand-500/10">
                          <Plus className="size-3.5" />outro dia
                        </button>
                      )}
                    </div>
                  )}

                  {gt && ref && ref !== 'fato' && (
                    <label className="mt-3 flex items-center gap-2 text-[14px]">
                      <span>Às</span>
                      <input type="time" step={300} value={r.quando.hora || ''} onChange={(e) => mudaQuando({ hora: e.target.value })} className={cn(CAMPO, 'num')} />
                      <span className="text-[12.5px] text-muted-foreground">Entre {ajustes.horaInicio} e {ajustes.horaFim}. Caiu num dia sem envio, sai no próximo dia permitido.</span>
                    </label>
                  )}
                  {gt && ref === 'fato' && <p className="mt-3 text-[13px] text-muted-foreground">Sai na hora. Fora do horário permitido, sai no começo do próximo horário.</p>}
                  {erroDoCampo('quando') && <p className="mt-2 text-[12.5px] text-red-700 dark:text-red-400">{erroDoCampo('quando')}</p>}
                  {erroDoCampo('gatilho') && <p className="mt-2 text-[12.5px] text-red-700 dark:text-red-400">{erroDoCampo('gatilho')}</p>}
                </Bloco>

                <Bloco n={2} titulo="Para quem" dica={gt?.paraQuem || 'Escolha o que dispara primeiro.'}>
                  {r.gatilho === 'parcela_vencimento' && (
                    <label className="flex items-center gap-2 text-[13.5px]">
                      <Checkbox checked={r.publico?.soDeContrato === true} onCheckedChange={(v) => muda({ publico: { ...r.publico, soDeContrato: v === true } })} />
                      Só parcelas de contrato (as cobranças avulsas ficam de fora)
                    </label>
                  )}
                  {r.gatilho === 'contrato_venda' && (
                    <div role="radiogroup" aria-label="Quais vendas" className="flex flex-wrap gap-2">
                      {VENDAS.map((x) => (
                        <button key={x} type="button" role="radio" aria-checked={r.publico?.venda === x} onClick={() => muda({ publico: { venda: x } })}
                          className={cn('h-8 rounded-lg border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco', r.publico?.venda === x ? 'border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-200' : 'border-border text-muted-foreground hover:text-foreground')}>
                          {NOME_DA_VENDA[x]}
                        </button>
                      ))}
                    </div>
                  )}
                  {gt && (
                    <p className="mt-2 flex items-start gap-1.5 text-[12.5px] text-muted-foreground">
                      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {previa.semPrevia && 'Essa ainda não tem como contar antes de ligar.'}
                        {!previa.semPrevia && dados.erro && 'Não deu para contar quem receberia hoje.'}
                        {!previa.semPrevia && !dados.erro && !dados.pronto && 'Contando quem receberia hoje…'}
                        {!previa.semPrevia && !dados.erro && dados.pronto && (previa.linhas.length
                          ? `Se estivesse ligada, hoje sairia para ${pessoas(conta.pessoas)}.`
                          : 'Se estivesse ligada, hoje ninguém receberia.')}
                        {' '}Menor de idade recebe pelo responsável. Cliente de teste fica de fora.
                      </span>
                    </p>
                  )}
                </Bloco>

                <Bloco n={3} titulo="Por onde" dica="A mensagem sai por todos os canais marcados, e cada um é independente: o canal que não alcança o aluno não passa a mensagem para outro.">
                  <ul className="flex flex-col gap-2">
                    {CANAIS.map((c) => {
                      const on = r.canais.includes(c);
                      return (
                        <li key={c}>
                          <label className={cn('flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5', on ? 'border-brand-200 bg-brand-50/40 dark:border-brand-500/30 dark:bg-brand-500/[0.05]' : 'border-border bg-card')}>
                            <Checkbox checked={on} onCheckedChange={(v) => alternaCanal(c, v === true)} aria-label={NOME_DO_CANAL[c]} />
                            <CanalPill canal={c} apagado={!on} />
                            <span className="flex-1 text-[12.5px] text-muted-foreground">{alcanceTexto(c, conta, dados.pronto, previa.semPrevia || !gt)}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  {erroDoCampo('canais') && <p className="mt-2 text-[12.5px] text-red-700 dark:text-red-400">{erroDoCampo('canais')}</p>}
                </Bloco>

                <Bloco n={4} titulo="Mensagem" dica="Um texto por canal. Clique numa variável para pôr no texto, onde está o cursor." ultimo>
                  {!r.canais.length && <p className="text-[13px] text-muted-foreground">Marque um canal para escrever o texto dele.</p>}
                  {canalDoTexto && (
                    <>
                      <div role="tablist" aria-label="Texto do canal" className="mb-2 inline-flex gap-1 border-b border-border text-[13px] font-semibold">
                        {r.canais.map((c) => {
                          const Icone = ICONE_DO_CANAL[c];
                          return (
                            <button key={c} type="button" role="tab" aria-selected={canalDoTexto === c} onClick={() => setAbaTexto(c)}
                              className={cn('-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 outline-none focus-visible:anel-foco', canalDoTexto === c ? 'border-brand-600 text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
                              <Icone className="size-4" aria-hidden="true" />{NOME_DO_CANAL[c]}
                            </button>
                          );
                        })}
                      </div>
                      {canalDoTexto === 'email' && (
                        <input value={r.textos.assunto} maxLength={TEXTO_MAX.assunto} onChange={(e) => mudaTexto('assunto', e.target.value)} placeholder="Assunto do e-mail" aria-label="Assunto do e-mail" className={cn(CAMPO, 'mb-2 w-full')} />
                      )}
                      <textarea
                        ref={textoRef}
                        value={r.textos[canalDoTexto]}
                        maxLength={TEXTO_MAX[canalDoTexto]}
                        onChange={(e) => mudaTexto(canalDoTexto, e.target.value)}
                        rows={canalDoTexto === 'app' ? 3 : 8}
                        aria-label={`Texto do ${NOME_DO_CANAL[canalDoTexto]}`}
                        aria-invalid={Boolean(erroDoCampo(`texto-${canalDoTexto}`)) || undefined}
                        className="w-full rounded-xl border border-border bg-card p-3.5 text-[14px] leading-relaxed text-foreground outline-none focus-visible:anel-foco dark:bg-white/[0.02]"
                      />
                      <p className="num mt-1 text-right text-[11.5px] text-muted-foreground">{(r.textos[canalDoTexto] || '').length} de {TEXTO_MAX[canalDoTexto]}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {variaveisDoGatilho(r.gatilho).map((x) => (
                          <button key={x.id} type="button" title={x.rotulo} onClick={() => porVariavel(x.id)}
                            className="rounded-md border border-dashed border-brand-300 px-1.5 py-0.5 text-[12px] font-semibold text-brand-700 outline-none hover:bg-brand-50 focus-visible:anel-foco dark:border-brand-500/40 dark:text-brand-300 dark:hover:bg-brand-500/10">
                            [{x.id}]
                          </button>
                        ))}
                      </div>
                      {(r.textos[canalDoTexto] || '').includes('[link_pagamento]') && (
                        <p className="mt-2 text-[12.5px] text-muted-foreground">O [link_pagamento] vem do STRONIX Pay. Enquanto a parcela não tiver link, a linha dele sai da mensagem.</p>
                      )}
                      {[...CANAIS].filter((c) => erroDoCampo(`texto-${c}`)).map((c) => <p key={c} className="mt-2 text-[12.5px] text-red-700 dark:text-red-400">{erroDoCampo(`texto-${c}`)}</p>)}
                    </>
                  )}
                  {erroDoCampo('publico') && <p className="mt-2 text-[12.5px] text-red-700 dark:text-red-400">{erroDoCampo('publico')}</p>}
                </Bloco>
              </div>

              <aside className="self-start lg:sticky lg:top-0">
                <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">Como chega</p>
                {canalDoTexto
                  ? <Bolha canal={canalDoTexto} texto={texto.texto} assunto={assunto} academia={academia} />
                  : <p className="rounded-2xl border border-dashed border-border p-4 text-[13px] text-muted-foreground">Marque um canal e escreva o texto para ver como chega.</p>}
                {canalDoTexto && (
                  <p className="mt-2 text-[12px] text-muted-foreground">
                    {linha ? <>Com os dados de {linha.nome}{linha.viaResponsavel ? ', pelo responsável' : ''}.</> : 'Com dados de exemplo.'}
                    {previa.linhas.length > 1 && (
                      <> <button type="button" onClick={() => setQuem((n) => n + 1)} className="font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">Trocar</button></>
                    )}
                  </p>
                )}
                {texto.faltam.length > 0 && (
                  <p className="mt-2 text-[12px] text-amber-800 dark:text-amber-200">Para esse aluno falta {texto.faltam.map((x) => `[${x}]`).join(', ')}: a mensagem dele não sairia.</p>
                )}
                {canaisDoTeste.length > 0 && (
                  <div className="mt-4">
                    <button type="button" onClick={testar} aria-disabled={teste?.estado === 'mandando' || undefined} className={cn(BOTAO_CONTORNO, 'w-full')}>
                      <Send className="size-4" aria-hidden="true" />{teste?.estado === 'mandando' ? 'Mandando…' : 'Mandar um teste para mim'}
                    </button>
                    <div role="status" className="mt-2 flex flex-col gap-1 text-[12.5px]">
                      {!teste && <p className="text-muted-foreground">Vai com os dados de exemplo para o seu e-mail de login e o celular da sua ficha.</p>}
                      {teste?.estado === 'erro' && <p className="text-red-700 dark:text-red-400">{teste.texto}</p>}
                      {teste?.estado === 'feito' && teste.linhas.map((l) => (
                        <p key={l.canal} className={l.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-200'}>{l.texto}</p>
                      ))}
                    </div>
                  </div>
                )}
                {r.canais.includes('zap') && (
                  <div className="mt-4 rounded-xl bg-amber-50 p-3 text-[12.5px] text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
                    <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="size-3.5" aria-hidden="true" />Cuidado com o WhatsApp</p>
                    <p className="mt-1">O mesmo texto para muita gente de uma vez é o que mais faz o WhatsApp bloquear o número. Por isso o envio vai um a um, com intervalo, e o nome no começo muda a cada mensagem.</p>
                  </div>
                )}
              </aside>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-7 py-4">
            <div className="flex min-w-0 items-center gap-3">
              {automacao && !confirmaApagar && (
                <button type="button" onClick={() => setConfirmaApagar(true)} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold text-red-700 outline-none hover:bg-red-50 focus-visible:anel-foco dark:text-red-400 dark:hover:bg-red-500/10"><Trash2 className="size-4" aria-hidden="true" />Apagar</button>
              )}
              {automacao && confirmaApagar && (
                <span className="flex items-center gap-2 text-[13px]">
                  Apagar esta automação?
                  <button type="button" onClick={apagar} aria-disabled={gravando || undefined} className="h-9 rounded-lg bg-red-600 px-3 text-[13px] font-semibold text-white outline-none hover:bg-red-700 focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background">Apagar</button>
                  <button type="button" onClick={() => setConfirmaApagar(false)} className="h-9 rounded-lg px-3 text-[13px] font-semibold text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">Não</button>
                </span>
              )}
              <p role="status" className="text-[12.5px] text-muted-foreground">{tentou && problema ? problema.texto : falta || ''}</p>
            </div>
            <div className="flex gap-2.5">
              <button type="button" onClick={onClose} className={BOTAO_CONTORNO}>Cancelar</button>
              <button type="button" onClick={salvar} aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>{gravando ? 'Salvando…' : 'Salvar'}</button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
