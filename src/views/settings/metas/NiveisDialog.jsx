// O botão Níveis das Metas da academia (spec 2026-11-29-niveis-de-meta, seção
// 1; mockup 2026-11-29-niveis-de-meta.html, tela 1): a lista de níveis da
// academia, do menor para o maior. A Meta é a primeira, obrigatória e só se
// renomeia. O nível em uso em alguma meta, de qualquer mês, não sai nem muda de
// lugar: os botões ficam desligados e o motivo aparece embaixo. A regra de
// comissão por meta batida com o nível também conta como uso (PR 2). A gravação
// confere de novo (niveisWrites.js).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Info, Plus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../components/ui/dialog.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';
import { MAX_NIVEIS, NOME_MAX, motivoDoNivelFixo, novoIdDeNivel, podeTrocar, problemaDosNiveis } from '../../../lib/metas/niveis.js';
import { lerNiveisEmUso, salvarNiveis } from '../../../lib/metas/niveisWrites.js';
import { SettingsBtn } from '../settingsBits.jsx';
import { corDoNivel } from './metasVisual.js';

const SETA = 'grid h-[18px] w-[26px] place-items-center rounded-md text-muted-foreground outline-none transition hover:bg-muted hover:text-foreground focus-visible:anel-foco disabled:opacity-30 disabled:hover:bg-transparent';
const SUGESTOES = ['Meta', 'Supermeta', 'Hipermeta'];

// `niveis` é a lista de agora (niveisDaAcademia).
export function NiveisDialog({ db, appUser, niveis, onClose }) {
  const toast = useToast();
  const [rascunho, setRascunho] = useState(() => (niveis || []).map((n) => ({ id: n.id, nome: n.nome })));
  const [emUso, setEmUso] = useState(null);
  const [erroUso, setErroUso] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const listaRef = useRef(null);
  const focoRef = useRef(null);

  useEffect(() => {
    let vivo = true;
    lerNiveisEmUso(db)
      .then((s) => { if (vivo) setEmUso(s); })
      .catch((e) => { console.error('Erro ao ler os níveis em uso:', e); if (vivo) setErroUso(true); });
    return () => { vivo = false; };
  }, [db]);

  // Depois de mover, criar ou excluir, o foco vai para o lugar marcado, e nunca
  // fica no body quando o botão clicado some ou desliga.
  useLayoutEffect(() => {
    const alvos = focoRef.current;
    focoRef.current = null;
    if (!alvos) return;
    const el = alvos.map((sel) => listaRef.current?.querySelector(sel)).find((e) => e && !e.disabled);
    el?.focus();
  }, [rascunho]);

  const problema = problemaDosNiveis(rascunho);
  const conferindo = !emUso && !erroUso;
  const fixoDe = (n) => (emUso ? motivoDoNivelFixo(n, emUso) : n.id === 'meta' ? motivoDoNivelFixo(n, null) : null);

  const renomear = (id, nome) => setRascunho((r) => r.map((n) => (n.id === id ? { ...n, nome } : n)));
  const mover = (i, passo) => {
    const n = rascunho[i];
    const dir = passo < 0 ? 'sobe' : 'desce';
    const outra = passo < 0 ? 'desce' : 'sobe';
    focoRef.current = [`[data-mover="${n.id}:${dir}"]`, `[data-mover="${n.id}:${outra}"]`, `[data-nome="${n.id}"]`];
    setRascunho((r) => {
      const lista = [...r];
      [lista[i], lista[i + passo]] = [lista[i + passo], lista[i]];
      return lista;
    });
  };
  const excluir = (i) => {
    focoRef.current = [`[data-nome="${rascunho[i - 1].id}"]`];
    setRascunho((r) => r.filter((_, j) => j !== i));
  };
  const novo = () => {
    const usados = new Set(rascunho.map((n) => n.nome.trim().toLowerCase()));
    const sugestao = SUGESTOES[rascunho.length];
    const id = novoIdDeNivel();
    focoRef.current = [`[data-nome="${id}"]`];
    setRascunho((r) => [...r, { id, nome: sugestao && !usados.has(sugestao.toLowerCase()) ? sugestao : '' }]);
  };
  const salvar = async () => {
    if (busy || problema || !emUso) return;
    setBusy(true);
    setErro('');
    try {
      await salvarNiveis({ db, niveis: rascunho, appUser });
      toast.success('Níveis salvos.');
      onClose?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao salvar os níveis:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    }
  };

  const status = erroUso
    ? 'Não deu para conferir onde os níveis são usados. Feche e abra de novo.'
    : erro || problema || (conferindo ? 'Conferindo onde os níveis são usados…' : '');
  const total = rascunho.length;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose?.(); }}>
      <DialogContent
        overlayClassName="z-[130]"
        className="z-[130] flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-[640px] gap-0 rounded-[22px] border-border bg-popover p-0 text-popover-foreground"
      >
        <div className="px-6 pb-2 pr-12 pt-6">
          <p className="text-[12.5px] font-semibold text-muted-foreground">Vale para todas as metas e todos os meses</p>
          <DialogTitle className="mt-1 font-display text-[22px] font-bold leading-tight">Níveis das metas</DialogTitle>
          <DialogDescription className="mt-1.5 max-w-[62ch] text-[13.5px] text-muted-foreground">
            Os nomes ficam iguais em todo mês. O valor de cada nível você define em cada meta, mês a mês.
          </DialogDescription>
        </div>

        <div ref={listaRef} inert={busy} className="min-h-0 overflow-y-auto px-6 pb-5 pt-2">
          <div aria-hidden="true" className="mb-4 flex h-[74px] items-end gap-2 px-1">
            {rascunho.map((n, i) => (
              <div
                key={n.id}
                className="flex flex-1 items-end justify-center truncate rounded-t-[10px] rounded-b-[4px] px-1 pb-2 text-[12px] font-semibold text-white"
                style={{ height: `${40 + (total > 1 ? (i * 60) / (total - 1) : 0)}%`, background: corDoNivel(i) }}
              >
                {n.nome.trim() || '…'}
              </div>
            ))}
          </div>

          <ol className="flex flex-col gap-2">
            {rascunho.map((n, i) => {
              const fixo = fixoDe(n);
              const motivoId = `nivel-motivo-${n.id}`;
              const nome = n.nome.trim() || `nível ${i + 1}`;
              const podeSubir = Boolean(emUso) && podeTrocar(rascunho, i, i - 1, emUso);
              const podeDescer = Boolean(emUso) && podeTrocar(rascunho, i, i + 1, emUso);
              return (
                <li key={n.id} className="rounded-[14px] border border-border px-3.5 py-3">
                  <div className="grid grid-cols-[26px_34px_minmax(0,1fr)_auto] items-center gap-3">
                    <div className="flex flex-col gap-0.5">
                      <button type="button" data-mover={`${n.id}:sobe`} aria-label={`Subir ${nome}`} aria-describedby={fixo && i > 0 ? motivoId : undefined} disabled={!podeSubir} onClick={() => mover(i, -1)} className={SETA}>
                        <ChevronUp size={14} aria-hidden="true" />
                      </button>
                      <button type="button" data-mover={`${n.id}:desce`} aria-label={`Descer ${nome}`} aria-describedby={fixo && i > 0 ? motivoId : undefined} disabled={!podeDescer} onClick={() => mover(i, 1)} className={SETA}>
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>
                    </div>
                    <span aria-hidden="true" className="grid size-[34px] place-items-center rounded-[10px] font-display text-[13px] font-bold text-white" style={{ background: corDoNivel(i) }}>
                      {i + 1}
                    </span>
                    <input
                      data-nome={n.id}
                      aria-label={`Nome do nível ${i + 1}`}
                      autoComplete="off"
                      maxLength={NOME_MAX}
                      value={n.nome}
                      onChange={(e) => renomear(n.id, e.target.value)}
                      className="h-[38px] min-w-0 rounded-[10px] border border-border bg-card px-3 text-[14px] font-semibold text-foreground outline-none focus-visible:anel-foco"
                    />
                    {i === 0 ? (
                      <span className="text-[12px] text-muted-foreground">Obrigatório</span>
                    ) : (
                      <SettingsBtn kind="ghost" disabled={Boolean(fixo) || !emUso} aria-describedby={fixo ? motivoId : undefined} onClick={() => excluir(i)}>
                        Excluir<span className="sr-only"> {nome}</span>
                      </SettingsBtn>
                    )}
                  </div>
                  {fixo && i > 0 && <p id={motivoId} className="mt-1.5 pl-[72px] text-[12px] text-muted-foreground">{fixo}</p>}
                </li>
              );
            })}
          </ol>

          <div className="mt-3">
            <SettingsBtn icon={<Plus size={13} />} onClick={novo} disabled={total >= MAX_NIVEIS}>Novo nível</SettingsBtn>
            {total >= MAX_NIVEIS && <span className="ml-2 text-[12px] text-muted-foreground">No máximo {MAX_NIVEIS} níveis.</span>}
          </div>

          <p className="mt-3 flex items-start gap-2 rounded-xl bg-muted px-3 py-2.5 text-[12.5px] text-muted-foreground">
            <Info size={16} aria-hidden="true" className="mt-px flex-none" />
            <span>
              O primeiro é a meta de sempre, e cada nível de baixo é mais alto que o de cima: quem bate o último bateu todos. Um nível usado em alguma meta ou regra de comissão não sai da lista nem muda de lugar, só pode ser renomeado.
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3 border-t border-border px-6 py-3.5">
          <span className="text-[12.5px] text-muted-foreground">{total === 1 ? '1 nível' : `${total} níveis`}</span>
          <p role="status" className={cn('min-w-0 flex-1 text-right text-[12.5px]', erro || erroUso || problema ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>{status}</p>
          <SettingsBtn kind="ghost" onClick={() => onClose?.()} disabled={busy}>Cancelar</SettingsBtn>
          <SettingsBtn kind="primary" onClick={salvar} disabled={busy || Boolean(problema) || !emUso}>
            {busy ? 'Salvando...' : 'Salvar níveis'}
          </SettingsBtn>
        </div>
      </DialogContent>
    </Dialog>
  );
}
