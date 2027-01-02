import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Info, Plus, Search, Undo2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '../../../lib/utils.js';
import { useTransferencia } from '../../../hooks/useTransferencia.js';
import { SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { SettingsBtn } from '../settingsBits.jsx';
import { FATIAS_MAX, MODO, TIPO, TURNOS, palavraDoTipo } from '../../../lib/carteira/transferencia.js';
import { ESCOPOS, MOTIVO_TEXTO, SITUACAO_TEXTO, horaTexto, primeiroNome } from '../../../lib/carteira/telaTransferencia.js';

// ==========================================
// TRANSFERIR CARTEIRA (proposta aprovada pelo Johnny em 11/12/2026,
// https://claude.ai/artifact/CaNHLXrKGmVAtHu5QrVa49). Substitui o Migrar leads:
// o gestor passa a carteira de um professor ou de um consultor, em três modos
// (total, porcentagem e turno). O modo só marca a lista; a pessoa ajusta à mão
// e confirma, e o servidor grava (api/_transferencia.js). Depois, o Desfazer
// vale por 24 horas.
// ==========================================

const ROTULO = 'text-[12px] font-semibold text-muted-foreground mb-1.5';
const CHIP = 'inline-flex items-center gap-2 h-9 px-3.5 rounded-[10px] text-[12.5px] font-semibold transition border focus-visible:outline-none focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background';
const chip = (on) => cn(CHIP, on ? 'bg-brand-600 text-white border-brand-600' : 'bg-card text-muted-foreground border-border hover:bg-muted');

function Escolha({ label, value, onChange, options, vazio = 'Escolha…', className }) {
  const atual = options.find((o) => o.id === value) || null;
  return (
    <label className={cn('block min-w-0', className)}>
      <span className={ROTULO}>{label}</span>
      <span className="relative flex items-center gap-2 h-11 px-3 rounded-xl border border-border bg-card has-[:focus-visible]:anel-foco">
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{atual ? atual.nome : vazio}</span>
        {atual?.nota && <span className="text-[12px] text-muted-foreground num shrink-0">{atual.nota}</span>}
        <ChevronDown size={16} className="text-muted-foreground shrink-0" />
        <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
          className="absolute inset-0 size-full appearance-none bg-transparent opacity-0 cursor-pointer focus-visible:outline-none">
          <option value="">{vazio}</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.nome}{o.nota ? ` · ${o.nota}` : ''}</option>)}
        </select>
      </span>
    </label>
  );
}

export function TransferirCarteiraSection(props) {
  const {
    gestao, campo, tipo, de, deOpcoes, recebe, nomeDe, escopos, setEscopos, modo, setModo, turno, setTurno,
    fatias, setFatias, paraUnico, setParaUnico, paraPorMod, setParaPorMod, busca, setBusca, setPag, carteira,
    confirmar, setConfirmar, enviando, resultado, recentes, desfazendo, multiMod, modsComAluno, modNome,
    modalidadeDe, alunos, mapa, itens, semDados, faltaQuem, semModalidade, linhas, total, pagAtual, resumo, falta,
    turnoTexto, limparMarcacao, trocarTipo, trocarDe, marcar, marcarTodos, enviar, desfazer,
  } = useTransferencia(props);

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Transferir carteira"
        hint="Passe a carteira de um professor ou de um consultor para outra pessoa: toda, uma porcentagem ou quem vem num turno. O histórico de cada ficha continua igual."
      />

      <section className="rounded-2xl border border-border bg-card shadow-card p-6 flex flex-col gap-5">
        <div className="flex flex-wrap gap-2" role="group" aria-label="De quem é a carteira">
          {[[TIPO.CONSULTOR, 'Consultor'], [TIPO.PROFESSOR, 'Professor']].map(([t, nome]) => (
            <button key={t} type="button" aria-pressed={tipo === t} onClick={() => trocarTipo(t)} className={chip(tipo === t)}>{nome}</button>
          ))}
        </div>

        <div className="grid gap-3 items-end @lg:grid-cols-[1fr_32px_1fr]">
          <Escolha label="De" value={de} onChange={trocarDe} options={deOpcoes} vazio={tipo === TIPO.PROFESSOR ? 'Escolha o professor' : 'Escolha o consultor'} />
          <div className="hidden @lg:grid place-items-center h-11"><ArrowRight size={18} className="text-brand-600" /></div>
          {modo !== MODO.PORCENTAGEM && !multiMod && (
            <Escolha label="Para" value={paraUnico} onChange={setParaUnico} options={recebe} vazio="Escolha quem recebe" />
          )}
          {modo !== MODO.PORCENTAGEM && multiMod && (
            <div className="flex flex-col gap-2">
              {modsComAluno.map((s) => (
                <Escolha key={s.modalidadeId} label={`Para (${modNome.get(s.modalidadeId) || 'Modalidade'})`} value={paraPorMod[s.modalidadeId] || ''}
                  onChange={(v) => setParaPorMod((m) => ({ ...m, [s.modalidadeId]: v }))} options={s.opcoes.map((p) => ({ id: p.id, nome: p.nome }))}
                  vazio={s.opcoes.length ? 'Escolha quem recebe' : 'Nenhum outro professor dá essa modalidade'} />
              ))}
            </div>
          )}
        </div>

        <div>
          <div className={ROTULO}>O que entra</div>
          <div className="flex flex-wrap gap-2">
            {ESCOPOS[tipo].map((e) => {
              const on = escopos.includes(e.id);
              const n = carteira.leads.filter((l) => l[campo] === de && e.match(l)).length;
              return (
                <button key={e.id} type="button" aria-pressed={on} className={chip(on)}
                  onClick={() => { setEscopos((x) => (on ? x.filter((y) => y !== e.id) : [...x, e.id])); limparMarcacao(); }}>
                  {e.label}{de && carteira.estado === 'pronta' && <span className={cn('num', on ? 'text-white/70' : 'opacity-60')}>{n}</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className={ROTULO}>Como escolher</div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Como escolher">
            {[[MODO.TOTAL, 'Todos'], [MODO.PORCENTAGEM, 'Porcentagem'], ...(gestao ? [[MODO.TURNO, 'Turno']] : [])].map(([m, nome]) => (
              <button key={m} type="button" aria-pressed={modo === m} className={chip(modo === m)} onClick={() => { setModo(m); limparMarcacao(); }}>{nome}</button>
            ))}
          </div>
          {modo === MODO.TURNO && (
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Turno">
                {TURNOS.map((t) => (
                  <button key={t.id} type="button" aria-pressed={turno === t.id} className={chip(turno === t.id)} onClick={() => { setTurno(t.id); limparMarcacao(); }}>
                    {t.nome.replace(/^./, (c) => c.toUpperCase())}
                  </button>
                ))}
              </div>
              <p className="text-[12.5px] text-muted-foreground">Entra quem fez pelo menos 40% das entradas na catraca nesse turno nos últimos 90 dias, com 4 entradas ou mais. Manhã é antes das 12h, tarde das 12h às 18h e noite depois das 18h.</p>
            </div>
          )}
          {modo === MODO.PORCENTAGEM && (
            <div className="mt-3 flex flex-col gap-2">
              {fatias.map((f, i) => (
                <div key={i} className="grid gap-2 items-end grid-cols-[minmax(0,1fr)_96px_36px]">
                  <Escolha label={i === 0 ? 'Para' : 'E para'} value={f.para}
                    onChange={(v) => { setFatias((x) => x.map((y, k) => (k === i ? { ...y, para: v } : y))); limparMarcacao(); }}
                    options={recebe.filter((r) => r.id === f.para || !fatias.some((y) => y.para === r.id))} vazio="Escolha quem recebe" />
                  <label className="block">
                    <span className={ROTULO}>Porcentagem</span>
                    <span className="flex items-center h-11 px-3 rounded-xl border border-border bg-card has-[:focus-visible]:anel-foco">
                      <input type="number" inputMode="numeric" min={1} max={100} value={f.pct} aria-label={`Porcentagem para ${nomeDe(f.para) || 'a pessoa'}`}
                        onChange={(e) => { const v = Math.round(Number(e.target.value)); setFatias((x) => x.map((y, k) => (k === i ? { ...y, pct: Number.isFinite(v) ? v : 0 } : y))); limparMarcacao(); }}
                        className="w-full bg-transparent text-[14px] font-semibold num outline-none" />
                      <span className="text-muted-foreground">%</span>
                    </span>
                  </label>
                  {fatias.length > 1 ? (
                    <button type="button" aria-label="Tirar esta pessoa" onClick={() => { setFatias((x) => x.filter((_, k) => k !== i)); limparMarcacao(); }}
                      className="size-9 mb-1 grid place-items-center rounded-[10px] text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:anel-foco"><X size={16} /></button>
                  ) : <span />}
                </div>
              ))}
              {fatias.length < FATIAS_MAX && (
                <SettingsBtn kind="dashed" size={34} className="self-start" icon={<Plus size={14} />}
                  onClick={() => { setFatias((x) => [...x, { pct: Math.max(1, 100 - x.reduce((s, y) => s + y.pct, 0)), para: '' }]); limparMarcacao(); }}>
                  Dividir com mais uma pessoa
                </SettingsBtn>
              )}
              <p className="text-[12.5px] text-muted-foreground">A escolha mistura modalidades e situações (em dia, vencendo, sem vir), para quem recebe ficar com uma fatia parecida com a carteira inteira.</p>
            </div>
          )}
        </div>
      </section>

      {de && (
        <section className="rounded-2xl border border-border bg-card shadow-card" aria-labelledby="transferir-lista">
          <div className="flex flex-wrap items-center gap-3 p-4 border-b border-border">
            <h3 id="transferir-lista" className="text-[14px] font-bold">
              {carteira.estado === 'pronta' ? `${itens.length + faltaQuem + semModalidade} de ${alunos.length} marcados` : 'Carteira'}
            </h3>
            <SettingsBtn kind="soft" size={34} onClick={() => marcarTodos(true)} disabled={!alunos.length}>Marcar todos</SettingsBtn>
            <SettingsBtn kind="soft" size={34} onClick={() => marcarTodos(false)} disabled={!alunos.length}>Desmarcar todos</SettingsBtn>
            <label className="ml-auto flex items-center gap-2 h-9 px-3 rounded-[10px] border border-border bg-card has-[:focus-visible]:anel-foco">
              <Search size={14} className="text-muted-foreground" />
              <input value={busca} onChange={(e) => { setBusca(e.target.value); setPag(1); }} placeholder="Buscar pelo nome" aria-label="Buscar pelo nome"
                className="bg-transparent text-[13px] outline-none w-40" />
            </label>
          </div>
          {carteira.estado === 'lendo' && <p className="p-6 text-[13px] text-muted-foreground">Lendo a carteira…</p>}
          {carteira.estado === 'erro' && <p className="p-6 text-[13px] text-rose-700 dark:text-rose-300" role="alert">Não deu para ler a carteira. Escolha de novo.</p>}
          {carteira.estado === 'pronta' && !alunos.length && <p className="p-6 text-[13px] text-muted-foreground">Ninguém nessa carteira com esse recorte.</p>}
          {carteira.estado === 'pronta' && alunos.length > 0 && (
            <ul>
              {linhas.map((a) => {
                const d = mapa.get(a.id);
                const mod = modalidadeDe(a);
                const info = [mod ? modNome.get(mod) : null, modo === MODO.TURNO ? turnoTexto(a) : SITUACAO_TEXTO[a.situacao]].filter(Boolean).join(' · ');
                return (
                  <li key={a.id} className="flex items-center gap-3 px-4 py-2.5 border-b border-border last:border-b-0">
                    <Checkbox id={`tc-${a.id}`} checked={!!d} onCheckedChange={(v) => marcar(a.id, v === true)} className="border-border" />
                    <label htmlFor={`tc-${a.id}`} className="min-w-0 flex-1 cursor-pointer">
                      <span className="block truncate text-[13.5px] font-semibold">{a.nome}</span>
                      <span className={cn('block truncate text-[12px]', semDados.has(a.id) ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground')}>{info}</span>
                    </label>
                    {d?.para && !d.motivo && <span className="text-[12px] text-muted-foreground shrink-0">vai para {primeiroNome(nomeDe(d.para))}</span>}
                    {d?.motivo === 'modalidade' && <span className="text-[12px] text-amber-700 dark:text-amber-300 shrink-0">{primeiroNome(nomeDe(d.para))} não dá essa modalidade</span>}
                    {d?.motivo === 'falta' && <span className="text-[12px] text-muted-foreground shrink-0">falta quem recebe</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {total > 1 && (
            <nav className="flex items-center justify-end gap-2 p-3 border-t border-border" aria-label="Páginas">
              <SettingsBtn kind="soft" size={34} aria-label="Página anterior" disabled={pagAtual <= 1} onClick={() => setPag(pagAtual - 1)}><ChevronLeft size={15} /></SettingsBtn>
              <span className="text-[12.5px] text-muted-foreground num">Página {pagAtual} de {total}</span>
              <SettingsBtn kind="soft" size={34} aria-label="Próxima página" disabled={pagAtual >= total} onClick={() => setPag(pagAtual + 1)}><ChevronRight size={15} /></SettingsBtn>
            </nav>
          )}
        </section>
      )}

      {de && (
        <div className="flex items-center gap-3.5 flex-wrap px-[18px] py-4 rounded-xl bg-brand-50 dark:bg-brand-500/15">
          <Info size={16} className="text-brand-700 dark:text-brand-300 shrink-0" />
          <p className="text-[13px] text-brand-700 dark:text-brand-200 flex-1 min-w-[240px]" role="status">
            {falta || `${resumo}.`}{!falta && semModalidade ? ` ${semModalidade} não ${semModalidade === 1 ? 'passa' : 'passam'}: quem recebe não dá a modalidade.` : ''}
          </p>
          <SettingsBtn kind="primary" size={38} aria-disabled={!!falta} onClick={() => { if (!falta) setConfirmar(true); }}
            className={cn(falta && 'opacity-50 cursor-not-allowed')}>
            Revisar e passar
          </SettingsBtn>
        </div>
      )}

      {resultado && (
        <section className="rounded-2xl border border-border bg-card shadow-card p-5" aria-live="polite">
          <p className="text-[14px] font-semibold">{palavraDoTipo(resultado.tipo, resultado.passados)} de {primeiroNome(resultado.deNome)} {resultado.passados === 1 ? 'passou' : 'passaram'}.</p>
          {resultado.pulados?.length > 0 && (
            <div className="mt-2 text-[13px] text-muted-foreground">
              <p>{resultado.pulados.length} não {resultado.pulados.length === 1 ? 'passou' : 'passaram'}:</p>
              <ul className="mt-1 list-disc pl-5">
                {resultado.pulados.slice(0, 30).map((p) => <li key={p.leadId}>{resultado.nomes.get(p.leadId) || 'Aluno'}: {MOTIVO_TEXTO[p.motivo] || 'não deu'}</li>)}
              </ul>
            </div>
          )}
          {resultado.transferenciaId && (
            <SettingsBtn kind="secondary" size={34} className="mt-3" icon={<Undo2 size={14} />} disabled={desfazendo === resultado.transferenciaId}
              onClick={() => desfazer(resultado.transferenciaId)}>
              {desfazendo === resultado.transferenciaId ? 'Desfazendo…' : 'Desfazer'}
            </SettingsBtn>
          )}
        </section>
      )}

      {recentes.lista.length > 0 && (
        <section className="rounded-2xl border border-border bg-card shadow-card" aria-labelledby="transferir-recentes">
          <h3 id="transferir-recentes" className="p-4 border-b border-border text-[14px] font-bold">Dá para desfazer (até 24 horas depois)</h3>
          <ul>
            {recentes.lista.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-border last:border-b-0">
                <div className="min-w-0 flex-1 text-[13px]">
                  <span className="font-semibold">{palavraDoTipo(t.tipo, t.total)} de {primeiroNome(t.deNome)} para {t.paraNomes.map(primeiroNome).join(', ')}</span>
                  <span className="block text-[12px] text-muted-foreground">{horaTexto(t.em)}{t.porNome ? ` · por ${primeiroNome(t.porNome)}` : ''} · até {horaTexto(t.desfazerAte)}</span>
                </div>
                <SettingsBtn kind="secondary" size={34} icon={<Undo2 size={14} />} disabled={desfazendo === t.id} onClick={() => desfazer(t.id)}>
                  {desfazendo === t.id ? 'Desfazendo…' : 'Desfazer'}
                </SettingsBtn>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={confirmar} onOpenChange={(v) => !enviando && setConfirmar(v)}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogTitle>Confirmar a transferência</DialogTitle>
          <DialogDescription>{resumo}.</DialogDescription>
          <ul className="text-[13px] text-muted-foreground list-disc pl-5 flex flex-col gap-1">
            <li>O histórico de cada ficha continua igual. Só {tipo === TIPO.PROFESSOR ? 'o professor' : 'o responsável'} muda.</li>
            {tipo === TIPO.PROFESSOR
              ? <li>No STRONIX Coach, os alunos aparecem na carteira de quem recebe na hora, com os treinos.</li>
              : <li>As vendas já feitas continuam de quem vendeu. As parcelas do Financeiro vão junto.</li>}
            <li>Dá para desfazer por 24 horas.</li>
          </ul>
          <div className="flex justify-end gap-2 mt-2">
            <SettingsBtn kind="soft" size={36} disabled={enviando} onClick={() => setConfirmar(false)}>Voltar</SettingsBtn>
            <SettingsBtn kind="primary" size={36} aria-disabled={enviando} onClick={enviar}>
              {enviando ? 'Passando…' : `Passar ${palavraDoTipo(tipo, itens.length)}`}
            </SettingsBtn>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
