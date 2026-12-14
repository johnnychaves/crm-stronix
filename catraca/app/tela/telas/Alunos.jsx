import { useEffect, useState } from 'react';
import { Search, Printer, DoorOpen, ArrowUpRight, AlertTriangle, CheckCircle2, UserRound } from 'lucide-react';
import { Avatar, Botao, Fato, Selo } from '../ui.jsx';
import { SITUACAO, cn, diaBr } from '../util.js';
import { Topo } from './Recepcao.jsx';

// Busca na lista guardada no computador: funciona sem internet.
export function Alunos({ inicio, retrato, acoes, busca, setBusca }) {
  const recepcao = inicio.config.modo === 'recepcao';
  const [lista, setLista] = useState([]);
  const [escolhido, setEscolhido] = useState(null);

  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      window.catraca.buscarAlunos({ texto: busca }).then((r) => { if (vivo) setLista(Array.isArray(r) ? r : []); });
    }, 120);
    return () => { vivo = false; clearTimeout(t); };
  }, [busca, retrato?.alunos.geradoEm]);

  const atual = lista.find((a) => a.leadId === escolhido) ?? lista[0] ?? null;

  return (
    <>
      <Topo titulo="Alunos" sub={retrato?.alunos.total ? `${retrato.alunos.total} alunos na lista guardada neste computador` : 'A lista chega do Gestão na primeira sincronização'} retrato={retrato} recepcao={recepcao} acoes={acoes} semBusca />
      <div className="flex-1 min-h-0 p-6 grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-4">
        <section className="rounded-2xl bg-card border border-border shadow-card flex flex-col min-h-0">
          <div className="p-4 border-b border-border">
            <label className="relative block">
              <span className="sr-only">Buscar aluno pelo nome</span>
              <Search aria-hidden="true" className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite o nome do aluno"
                className="h-11 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </label>
          </div>
          {!busca.trim() && <p className="px-5 py-6 text-[13px] text-muted-foreground">Digite parte do nome para achar o aluno.</p>}
          {busca.trim() && lista.length === 0 && <p className="px-5 py-6 text-[13px] text-muted-foreground">Ninguém com esse nome na lista guardada.</p>}
          <ul className="flex-1 overflow-y-auto">
            {lista.map((a) => (
              <li key={a.leadId} className="border-t border-border first:border-t-0">
                <button type="button" onClick={() => setEscolhido(a.leadId)} aria-current={atual?.leadId === a.leadId ? 'true' : undefined}
                  className={cn('w-full flex items-center gap-3 px-5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    atual?.leadId === a.leadId ? 'bg-brand-50/70 dark:bg-white/[0.04]' : 'hover:bg-muted/60')}>
                  <Avatar nome={a.nome} foto={a.foto} size={34} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold truncate">{a.nome}</span>
                    <span className={cn('block text-[11.5px] truncate', a.avisos.length ? 'text-amber-800 dark:text-amber-300' : 'text-muted-foreground')}>
                      {a.avisos.length ? a.avisos.map((x) => x.texto).join(' · ') : [a.plano, SITUACAO[a.situacao]].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl bg-card border border-border shadow-card p-6 flex flex-col gap-5 min-h-0">
          {!atual ? (
            <div className="flex-1 grid place-items-center text-center text-muted-foreground">
              <div className="flex flex-col items-center gap-2">
                <UserRound aria-hidden="true" className="size-10 text-muted-foreground/60" />
                <p className="text-[13px]">Escolha um aluno na lista.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-5">
                <Avatar nome={atual.nome} foto={atual.foto} size={88} ring={atual.avisos.length ? 'ring-4 ring-amber-400' : 'ring-4 ring-emerald-400'} />
                <div className="min-w-0 flex flex-col gap-2">
                  <h2 className="font-display text-[26px] font-semibold tracking-tight leading-none truncate">{atual.nome}</h2>
                  <div className="flex gap-2 flex-wrap">
                    {atual.avisos.length
                      ? atual.avisos.map((av) => <Selo key={av.tipo} tom="ambar" icone={AlertTriangle}>{av.texto}</Selo>)
                      : <Selo tom="verde" icone={CheckCircle2}>Sem avisos</Selo>}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-3.5 rounded-xl bg-muted/60 dark:bg-white/[0.03] px-5 py-4">
                <Fato rot="Contrato" val={atual.plano} sub={atual.venceEm ? `até ${diaBr(atual.venceEm)}/${atual.venceEm.slice(0, 4)}` : null} />
                <Fato rot="Situação" val={SITUACAO[atual.situacao]} />
                <Fato rot="Professor" val={atual.professor} />
                <Fato rot="Última presença" val={atual.ultimaPresenca ? `${diaBr(atual.ultimaPresenca.dia)}${atual.ultimaPresenca.hora ? `, ${atual.ultimaPresenca.hora}` : ''}` : null} />
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Botao tipo="azul" icone={Printer} onClick={() => acoes.imprimir(atual.leadId, atual.nome)}>Imprimir ficha de treino</Botao>
                {recepcao && <Botao tipo="laranja" icone={DoorOpen} onClick={() => acoes.liberar(atual.leadId)}>Liberar entrada</Botao>}
                <Botao icone={ArrowUpRight} onClick={() => acoes.abrirNoGestao(atual.leadId)}>Abrir a ficha no Gestão</Botao>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
