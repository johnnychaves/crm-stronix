// O "Configurar metas" das Metas da academia (spec 2026-11-29-comissao-no-
// contrato-e-metas, "Configurar as metas"; mockup 2026-11-29-metas-da-academia-
// v2.html, editor em passos). Um diálogo só, com dois modos: a lista das metas
// do mês (Editar, "+ Nova meta" e "Copiar de outubro") e o editor em três
// passos, uma pergunta por tela. A conta é a de src/lib/metas/metas.js, e a
// gravação, uma transação por meta (metasWrites.js).
// Com mais de um nível na academia (spec 2026-11-29-niveis-de-meta, seção 2), o
// passo 2 tem um campo por nível e o passo 3 vira uma grade, com uma coluna por
// nível usado, o "Proporcional à Meta" e a célula trocada à mão marcada.
import { useEffect, useId, useRef, useState } from 'react';
import { Info, Plus, WandSparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../components/ui/dialog.jsx';
import { RadioGroup, RadioGroupOption } from '../../../components/ui/radio-group.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';
import { addMonthsToKey, monthLabel, monthText } from '../../../lib/operacional/month.js';
import {
  TIPOS_META, alvoTexto, copiarMetas, dividirIgual, ehDinheiro, lerValor, metaParaGravar, nomeDaMeta,
  problemaDoPasso, proporcionalAMeta, somaDaDivisao, valorParaCampo, valorTexto,
} from '../../../lib/metas/metas.js';
import { NIVEL_META, niveisDaAcademia, niveisDaMeta } from '../../../lib/metas/niveis.js';
import { copiarMesAnterior, salvarMeta } from '../../../lib/metas/metasWrites.js';
import { SettingsBtn } from '../settingsBits.jsx';
import { ICONE_DA_META, TOM_DA_META, corDoNivel } from './metasVisual.js';

const CAMPO = 'h-10 rounded-xl border border-border bg-card px-3 text-[14px] text-foreground outline-none transition focus-visible:anel-foco dark:[color-scheme:dark]';
const iniciais = (nome) => String(nome || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const SO_A_META = niveisDaAcademia(null);

function NumeroDoNivel({ i }) {
  return (
    <span aria-hidden="true" className="grid size-[34px] flex-none place-items-center rounded-[10px] font-display text-[13px] font-bold text-white" style={{ background: corDoNivel(i) }}>
      {i + 1}
    </span>
  );
}

// A soma de um nível contra o alvo dele.
function somaDoNivel(tipo, soma, alvo) {
  if (soma === alvo) return { texto: 'igual à meta', tom: 'text-emerald-700 dark:text-emerald-300' };
  if (soma < alvo) return { texto: `faltam ${valorTexto(tipo, alvo - soma)}`, tom: 'text-amber-800 dark:text-amber-300' };
  return { texto: `passa ${valorTexto(tipo, soma - alvo)}`, tom: 'text-rose-700 dark:text-rose-300' };
}

function tituloDoPasso(passo, tipo, mes, planos, planoId) {
  if (passo === 0) return 'O que você quer medir?';
  if (passo === 2) return 'Quer dividir entre os consultores?';
  const nomeMes = monthLabel(mes, { capitalized: false, withYear: false });
  if (tipo === 'faturamento') return `Qual a meta de faturamento em ${nomeMes}?`;
  if (tipo === 'receita') return `Qual a meta de receita em ${nomeMes}?`;
  if (tipo === 'alunos') return `Quantos alunos ativos no fim de ${nomeMes}?`;
  const plano = (planos || []).find((p) => p.id === planoId);
  return `Quantas vendas do ${plano?.name || 'contrato'} em ${nomeMes}?`;
}

export function ChipDoTipo({ tipo, size = 36 }) {
  const Icone = ICONE_DA_META[tipo];
  return (
    <span className={cn('grid flex-none place-items-center rounded-[11px]', TOM_DA_META[tipo])} style={{ width: size, height: size }}>
      {Icone && <Icone size={Math.round(size * 0.47)} aria-hidden="true" />}
    </span>
  );
}

// `metas` são as do mês aberto (null enquanto carrega), e `metasAnteriores`,
// as do mês anterior. `vendedores` são quem entra na divisão
// (vendedoresDaDivisao), e `niveis`, a lista de níveis da academia.
export function ConfigurarMetas({ db, appUser, mes, metas, metasAnteriores, planos, vendedores, niveis = SO_A_META, onClose }) {
  const toast = useToast();
  const [modo, setModo] = useState('lista');
  const [passo, setPasso] = useState(0);
  const [editandoId, setEditandoId] = useState(null);
  const [tipo, setTipo] = useState(null);
  const [planoId, setPlanoId] = useState('');
  const [alvoTxt, setAlvoTxt] = useState('');
  // O valor de cada nível acima da Meta, e a divisão de cada nível (a Meta
  // em grade.meta). `auto` guarda o que os botões preencheram, para marcar a
  // célula trocada à mão depois.
  const [nivelTxt, setNivelTxt] = useState({});
  const [grade, setGrade] = useState({});
  const [auto, setAuto] = useState({});
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const tituloRef = useRef(null);
  const ids = { contrato: useId(), alvo: useId() };

  const lista = metas || [];
  const nomeMes = monthLabel(mes, { capitalized: false, withYear: false });
  const nomeAnterior = monthLabel(addMonthsToKey(mes, -1), { capitalized: false, withYear: false });
  const podeCopiar = metas != null && lista.length === 0 && (metasAnteriores || []).length > 0;
  const dinheiro = ehDinheiro(tipo);
  const planosAVenda = (planos || [])
    .filter((p) => p.active !== false || p.id === planoId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const acima = niveis.slice(1);
  const nomeDaMetaBase = niveis[0]?.nome || 'Meta';
  const alvo = lerValor(tipo, alvoTxt);
  const partesDe = (nivelId) => (vendedores || []).map((u) => ({ userId: u.id, alvo: lerValor(tipo, grade[nivelId]?.[u.id]) })).filter((d) => d.alvo != null);
  const divisao = partesDe(NIVEL_META);
  const niveisR = Object.fromEntries(acima
    .map((n) => [n.id, { alvo: lerValor(tipo, nivelTxt[n.id]), divisao: partesDe(n.id) }])
    .filter(([, v]) => v.alvo != null));
  const rascunho = { id: editandoId, tipo, planoId: planoId || null, alvo, divisao, niveis: niveisR };
  const nomes = Object.fromEntries((vendedores || []).map((u) => [u.id, u.name]));
  const problema = modo === 'editor' ? problemaDoPasso(rascunho, { metas: lista, planos, mes, niveis, nomes }, passo) : null;
  const soma = somaDaDivisao(divisao.filter((d) => Number.isInteger(d.alvo)));
  // Os níveis que a meta usa, com o índice na lista da academia (a cor).
  const usados = niveisDaMeta(rascunho, niveis).map((n) => ({ ...n, i: niveis.findIndex((x) => x.id === n.id) }));
  const emGrade = usados.length > 1;

  // A cada troca de passo ou de modo, o foco vai para a pergunta nova, que o
  // leitor de tela lê. Na abertura, o Radix leva o foco ao primeiro campo.
  const marca = `${modo}-${passo}`;
  const aberto = useRef(false);
  useEffect(() => {
    if (!aberto.current) { aberto.current = true; return; }
    tituloRef.current?.focus();
  }, [marca]);

  const fechar = (open) => { if (!open && !busy) onClose?.(); };
  const abrirEditor = (meta) => {
    setEditandoId(meta?.id || null);
    setTipo(meta?.tipo || null);
    setPlanoId(meta?.planoId || '');
    setAlvoTxt(meta ? valorParaCampo(meta.tipo, meta.alvo) : '');
    const campos = (div) => Object.fromEntries((div || []).map((d) => [d.userId, valorParaCampo(meta.tipo, d.alvo)]));
    setNivelTxt(Object.fromEntries(Object.entries(meta?.niveis || {}).map(([id, n]) => [id, valorParaCampo(meta.tipo, n.alvo)])));
    setGrade(meta ? { [NIVEL_META]: campos(meta.divisao), ...Object.fromEntries(Object.entries(meta.niveis || {}).map(([id, n]) => [id, campos(n.divisao)])) } : {});
    setAuto({});
    setPasso(0);
    setErro('');
    setModo('editor');
  };
  // Trocar o tipo muda a unidade do valor: a meta e a divisão começam de novo.
  const escolherTipo = (t) => {
    if (t === tipo) return;
    setTipo(t);
    setAlvoTxt('');
    setNivelTxt({});
    setGrade({});
    setAuto({});
    if (t !== 'vendas_contrato') setPlanoId('');
  };
  const voltar = () => { setErro(''); if (passo > 0) setPasso(passo - 1); else setModo('lista'); };
  const avancar = async () => {
    if (problema || busy) return;
    if (passo < 2) { setPasso(passo + 1); return; }
    setBusy(true);
    setErro('');
    try {
      await salvarMeta({ db, mes, meta: metaParaGravar(rascunho), appUser });
      toast.success(editandoId ? 'Meta salva.' : 'Meta criada.');
      setModo('lista');
    } catch (e) {
      console.error('Erro ao salvar a meta:', e);
      setErro('Não foi possível salvar. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };
  const copiar = async () => {
    if (busy) return;
    setBusy(true);
    setErro('');
    try {
      await copiarMesAnterior({ db, mes, metas: copiarMetas(metasAnteriores, (vendedores || []).map((u) => u.id), niveis.map((n) => n.id)), appUser });
      toast.success(`Metas de ${nomeAnterior} copiadas.`);
    } catch (e) {
      if (!e?.code) console.error('Erro ao copiar as metas:', e);
      setErro(e?.code ? e.message : 'Não foi possível copiar. Tente de novo.');
    } finally {
      setBusy(false);
    }
  };
  const paraCampos = (partes) => Object.fromEntries(partes.map((d) => [d.userId, valorParaCampo(tipo, d.alvo)]));
  // Preenche colunas da grade e guarda o que foi preenchido (`auto`).
  const preencher = (colunas, limparResto) => {
    setGrade((g) => ({ ...(limparResto ? {} : g), ...colunas }));
    setAuto((a) => ({ ...(limparResto ? {} : a), ...colunas }));
  };
  const dividir = () => {
    const ids = (vendedores || []).map((u) => u.id);
    preencher(Object.fromEntries(usados.map((n) => [n.id, paraCampos(dividirIgual(n.alvo, ids))])), true);
  };
  const proporcional = () => {
    const base = divisao.filter((d) => Number.isInteger(d.alvo));
    preencher(Object.fromEntries(usados.slice(1).map((n) => [n.id, paraCampos(proporcionalAMeta(base, alvo, n.alvo))])), false);
  };
  const naoDividir = () => { setGrade({}); setAuto({}); };
  const trocarParte = (nivelId, userId, texto) => setGrade((g) => ({ ...g, [nivelId]: { ...(g[nivelId] || {}), [userId]: texto } }));
  const aMao = (nivelId, userId) => auto[nivelId] !== undefined && (auto[nivelId][userId] || '') !== (grade[nivelId]?.[userId] || '');
  const temBaseProporcional = Number.isInteger(alvo) && alvo > 0 && divisao.some((d) => d.alvo > 0);

  const somaStatus = !divisao.length
    ? { texto: 'Sem divisão: a meta é da academia inteira.', tom: 'text-muted-foreground' }
    : soma === alvo
      ? { texto: 'igual à meta', tom: 'text-emerald-700 dark:text-emerald-300' }
      : soma < alvo
        ? { texto: `faltam ${valorTexto(tipo, alvo - soma)} para a meta`, tom: 'text-muted-foreground' }
        : { texto: `passa ${valorTexto(tipo, soma - alvo)} da meta`, tom: 'text-rose-700 dark:text-rose-300' };

  return (
    <Dialog open onOpenChange={fechar}>
      <DialogContent
        overlayClassName="z-[130]"
        className={cn(
          'z-[130] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 rounded-[22px] border-border bg-popover p-0 text-popover-foreground',
          // O primitivo traz sm:max-w-lg; a grade e os campos por nível pedem mais largura.
          modo === 'editor' && passo === 2 && emGrade ? 'sm:max-w-[760px]' : modo === 'editor' && passo === 1 && acima.length ? 'sm:max-w-[640px]' : 'max-w-[600px]'
        )}
      >
        {modo === 'lista' ? (
          <>
            <div className="px-6 pb-2 pr-12 pt-6">
              <p className="text-[12.5px] font-semibold text-muted-foreground">{monthText(mes)}</p>
              <DialogTitle ref={tituloRef} tabIndex={-1} className="mt-1 font-display text-[22px] font-bold leading-tight outline-none">
                Metas de {nomeMes}
              </DialogTitle>
              <DialogDescription className="sr-only">As metas do mês. Crie uma meta nova, edite as que existem ou copie as do mês anterior.</DialogDescription>
            </div>
            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-6 pb-5">
              {lista.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[13.5px] text-muted-foreground">Nenhuma meta em {nomeMes}.</p>
              ) : (
                <ul className="flex flex-col">
                  {lista.map((m) => {
                    const nome = nomeDaMeta(m, planos);
                    return (
                      <li key={m.id} className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0">
                        <ChipDoTipo tipo={m.tipo} />
                        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{nome}</span>
                        <span className="num text-[13.5px] text-muted-foreground">{alvoTexto(m)}</span>
                        <SettingsBtn kind="ghost" onClick={() => abrirEditor(m)}>
                          Editar<span className="sr-only"> a meta {nome}</span>
                        </SettingsBtn>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                <SettingsBtn kind="primary" icon={<Plus size={13} />} onClick={() => abrirEditor(null)} disabled={metas == null}>Nova meta</SettingsBtn>
                {podeCopiar && <SettingsBtn onClick={copiar} disabled={busy}>Copiar de {nomeAnterior}</SettingsBtn>}
              </div>
            </div>
            <div className="flex items-center gap-3 border-t border-border px-6 py-3.5">
              <p role="status" className="min-w-0 flex-1 text-[12.5px] text-rose-700 dark:text-rose-300">{erro}</p>
              <SettingsBtn onClick={() => onClose?.()} disabled={busy}>Fechar</SettingsBtn>
            </div>
          </>
        ) : (
          <form
            className="flex min-h-0 flex-col"
            onSubmit={(e) => { e.preventDefault(); avancar(); }}
          >
            <div className="px-6 pb-1.5 pr-12 pt-6">
              <div className="mb-3 flex gap-1.5" aria-hidden="true">
                {[0, 1, 2].map((i) => <i key={i} className={cn('h-1 flex-1 rounded-full', i <= passo ? 'bg-brand-600' : 'bg-border')} />)}
              </div>
              <p className="text-[12.5px] font-semibold text-muted-foreground">Passo {passo + 1} de 3</p>
              <DialogTitle ref={tituloRef} tabIndex={-1} className="mt-1 font-display text-[22px] font-bold leading-tight outline-none">
                {tituloDoPasso(passo, tipo, mes, planos, planoId)}
              </DialogTitle>
              <DialogDescription className="sr-only">{editandoId ? 'Editar a meta do mês.' : 'Nova meta do mês.'}</DialogDescription>
            </div>

            <div inert={busy} className="min-h-0 overflow-y-auto px-6 pb-5 pt-3.5">
              {passo === 0 && (
                <div className="flex flex-col gap-4">
                  <RadioGroup value={tipo ?? ''} onValueChange={escolherTipo} aria-label="O que você quer medir?" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {TIPOS_META.map((t) => (
                      <RadioGroupOption
                        key={t.id}
                        value={t.id}
                        className={cn(
                          'flex items-start gap-3 rounded-2xl border-[1.5px] p-4 text-left transition',
                          tipo === t.id ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-border bg-card hover:border-brand-200 dark:hover:border-brand-500/45'
                        )}
                      >
                        <ChipDoTipo tipo={t.id} />
                        <span>
                          <span className="block text-[14.5px] font-semibold text-foreground">{t.label}</span>
                          <span className="text-[12.5px] text-muted-foreground">{t.descricao}</span>
                        </span>
                      </RadioGroupOption>
                    ))}
                  </RadioGroup>
                  {tipo === 'vendas_contrato' && (
                    <div>
                      <label htmlFor={ids.contrato} className="mb-2 block text-[13px] font-semibold">Qual contrato?</label>
                      <select id={ids.contrato} value={planoId} onChange={(e) => setPlanoId(e.target.value)} className={cn(CAMPO, 'w-full')}>
                        <option value="">Escolha o contrato</option>
                        {planosAVenda.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {passo === 1 && !acima.length && (
                <div>
                  <label htmlFor={ids.alvo} className="sr-only">{tituloDoPasso(1, tipo, mes, planos, planoId)}</label>
                  <div className="flex h-[72px] items-center gap-2.5 rounded-2xl border-[1.5px] border-brand-600 bg-card px-5 focus-within:anel-foco">
                    {dinheiro && <span className="text-[22px] text-muted-foreground">R$</span>}
                    <input
                      id={ids.alvo}
                      autoFocus
                      autoComplete="off"
                      inputMode={dinheiro ? 'decimal' : 'numeric'}
                      placeholder={dinheiro ? '60.000' : '0'}
                      value={alvoTxt}
                      onChange={(e) => setAlvoTxt(e.target.value)}
                      className="num min-w-0 flex-1 bg-transparent font-display text-[34px] font-bold outline-none placeholder:text-muted-foreground/50"
                    />
                    {!dinheiro && <span className="text-[16px] text-muted-foreground">{tipo === 'alunos' ? 'alunos' : 'vendas'}</span>}
                  </div>
                </div>
              )}

              {passo === 1 && acima.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  {niveis.map((n, i) => {
                    const meta = n.id === NIVEL_META;
                    const valor = meta ? alvo : lerValor(tipo, nivelTxt[n.id]);
                    const delta = meta ? 'base' : Number.isInteger(valor) && valor > 0 && Number.isInteger(alvo) && alvo > 0
                      ? `${valor >= alvo ? '+' : ''}${Math.round((valor / alvo - 1) * 100)}% da ${nomeDaMetaBase}` : '';
                    const id = `${ids.alvo}-${n.id}`;
                    return (
                      <div key={n.id} className="grid grid-cols-[34px_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[34px_120px_minmax(0,1fr)_96px]">
                        <NumeroDoNivel i={i} />
                        <label htmlFor={id} className="truncate text-[14px] font-semibold">{n.nome}</label>
                        <div className={cn('col-span-2 flex h-[52px] items-center gap-2 rounded-[14px] border-[1.5px] bg-card px-4 focus-within:anel-foco sm:col-span-1', meta ? 'border-brand-600' : 'border-border')}>
                          {dinheiro && <span className="text-[16px] text-muted-foreground">R$</span>}
                          <input
                            id={id}
                            autoFocus={meta}
                            autoComplete="off"
                            inputMode={dinheiro ? 'decimal' : 'numeric'}
                            placeholder={meta ? (dinheiro ? '60.000' : '0') : 'Em branco: não usa'}
                            value={meta ? alvoTxt : nivelTxt[n.id] || ''}
                            onChange={(e) => (meta ? setAlvoTxt(e.target.value) : setNivelTxt((t) => ({ ...t, [n.id]: e.target.value })))}
                            className="num min-w-0 flex-1 bg-transparent font-display text-[22px] font-bold outline-none placeholder:font-sans placeholder:text-[13px] placeholder:font-normal placeholder:text-muted-foreground/70"
                          />
                          {!dinheiro && <span className="text-[13px] text-muted-foreground">{tipo === 'alunos' ? 'alunos' : 'vendas'}</span>}
                        </div>
                        <span className="col-span-2 text-[12.5px] text-muted-foreground sm:col-span-1 sm:text-right">{delta}</span>
                      </div>
                    );
                  })}
                  <p className="mt-1 flex items-start gap-2 rounded-xl bg-muted px-3 py-2.5 text-[12.5px] text-muted-foreground">
                    <Info size={16} aria-hidden="true" className="mt-px flex-none" />
                    <span>A {nomeDaMetaBase} é obrigatória. Deixe um nível em branco para esta meta não usar esse nível: alunos ativos, por exemplo, pode ter só a {nomeDaMetaBase}. Cada nível precisa ser maior que o de cima.</span>
                  </p>
                </div>
              )}

              {passo === 2 && (
                <div className="flex flex-col gap-3">
                  {(vendedores || []).length === 0 ? (
                    <p className="text-[13.5px] text-muted-foreground">Ninguém da equipe vende ainda. A meta fica para a academia inteira.</p>
                  ) : !emGrade ? (
                    <>
                      <div className="flex flex-wrap gap-2">
                        <SettingsBtn onClick={dividir}>Dividir igual</SettingsBtn>
                        <SettingsBtn kind="ghost" onClick={naoDividir}>Não dividir</SettingsBtn>
                      </div>
                      <ul className="flex flex-col gap-2.5">
                        {vendedores.map((u) => (
                          <li key={u.id} className="grid grid-cols-[28px_minmax(0,1fr)_150px] items-center gap-3 text-[14px]">
                            <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-muted text-[11px] font-bold">{iniciais(u.name)}</span>
                            <span className="truncate">{u.name}</span>
                            <span className="flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3 focus-within:anel-foco">
                              {dinheiro && <span className="text-[13px] text-muted-foreground">R$</span>}
                              <input
                                aria-label={`Meta de ${u.name}`}
                                autoComplete="off"
                                inputMode={dinheiro ? 'decimal' : 'numeric'}
                                value={grade[NIVEL_META]?.[u.id] || ''}
                                onChange={(e) => trocarParte(NIVEL_META, u.id, e.target.value)}
                                className="num min-w-0 flex-1 bg-transparent text-[14px] outline-none"
                              />
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-3 text-[13.5px]">
                        <span className="text-muted-foreground">Soma</span>
                        <span>
                          {divisao.length > 0 && <><b className="num">{valorTexto(tipo, soma)}</b> · </>}
                          <span className={somaStatus.tom}>{somaStatus.texto}</span>
                        </span>
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-2">
                        <SettingsBtn icon={<WandSparkles size={13} />} onClick={proporcional} disabled={!temBaseProporcional}>Proporcional à {nomeDaMetaBase}</SettingsBtn>
                        <SettingsBtn onClick={dividir}>Dividir igual</SettingsBtn>
                        <SettingsBtn kind="ghost" onClick={naoDividir}>Não dividir</SettingsBtn>
                      </div>
                      <div className="-mx-1 overflow-x-auto overscroll-x-contain px-1">
                        <table className="w-full min-w-[520px] border-separate border-spacing-y-1.5 text-[13.5px]">
                          <thead>
                            <tr>
                              <th scope="col" className="px-1.5 pb-0.5 text-left text-[12px] font-semibold text-muted-foreground">Consultor</th>
                              {usados.map((n) => (
                                <th key={n.id} scope="col" className="px-1.5 pb-0.5 text-right text-[12px] font-semibold text-muted-foreground">
                                  <span aria-hidden="true" style={{ color: corDoNivel(n.i) }}>● </span>{n.nome}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {vendedores.map((u) => (
                              <tr key={u.id}>
                                <th scope="row" className="px-1.5 text-left font-medium">
                                  <span className="flex items-center gap-2.5">
                                    <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-full bg-muted text-[11px] font-bold">{iniciais(u.name)}</span>
                                    <span className="truncate">{u.name}</span>
                                  </span>
                                </th>
                                {usados.map((n) => {
                                  const mao = aMao(n.id, u.id);
                                  const maoId = `${ids.alvo}-mao-${n.id}-${u.id}`;
                                  return (
                                    <td key={n.id} className="px-1.5">
                                      <span className={cn('relative flex h-[38px] min-w-[118px] items-center gap-1 rounded-[10px] border bg-card px-2.5 focus-within:anel-foco', mao ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-border')}>
                                        {mao && <span id={maoId} className="text-[10.5px] font-semibold text-brand-700 dark:text-brand-300">à mão</span>}
                                        {dinheiro && <span className="text-[12px] text-muted-foreground">R$</span>}
                                        <input
                                          aria-label={`${n.nome} de ${u.name}`}
                                          aria-describedby={mao ? maoId : undefined}
                                          autoComplete="off"
                                          inputMode={dinheiro ? 'decimal' : 'numeric'}
                                          value={grade[n.id]?.[u.id] || ''}
                                          onChange={(e) => trocarParte(n.id, u.id, e.target.value)}
                                          className="num w-0 min-w-0 flex-1 bg-transparent text-right text-[13.5px] font-semibold outline-none"
                                        />
                                      </span>
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr>
                              <td className="border-t border-border px-1.5 pt-2 text-[12.5px] text-muted-foreground">Soma</td>
                              {usados.map((n) => {
                                const partes = partesDe(n.id).filter((d) => Number.isInteger(d.alvo));
                                const somaN = somaDaDivisao(partes);
                                const st = partes.length ? somaDoNivel(tipo, somaN, n.alvo) : { texto: 'sem divisão', tom: 'text-muted-foreground' };
                                return (
                                  <td key={n.id} className="border-t border-border px-1.5 pt-2 text-right text-[12.5px]">
                                    <b className="num block">{valorTexto(tipo, somaN)}</b>
                                    <span className={cn('font-semibold', st.tom)}>{st.texto}</span>
                                  </td>
                                );
                              })}
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                      <p className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2.5 text-[12.5px] text-muted-foreground">
                        <Info size={16} aria-hidden="true" className="mt-px flex-none" />
                        <span>“Proporcional à {nomeDaMetaBase}” preenche os outros níveis na mesma proporção da {nomeDaMetaBase}. Depois, qualquer valor pode ser trocado à mão. A soma pode ficar abaixo do nível, nunca acima, e a parte de cada um não pode ser menor que a do nível de baixo.</span>
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 border-t border-border px-6 py-3.5">
              <p role="status" className="min-w-0 flex-1 text-[12.5px] text-rose-700 dark:text-rose-300">{erro || problema || ''}</p>
              <SettingsBtn kind="ghost" onClick={voltar} disabled={busy}>{passo > 0 ? 'Voltar' : 'Cancelar'}</SettingsBtn>
              <SettingsBtn kind="primary" type="submit" disabled={busy || Boolean(problema)}>
                {passo < 2 ? 'Continuar' : busy ? 'Salvando...' : 'Salvar meta'}
              </SettingsBtn>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
