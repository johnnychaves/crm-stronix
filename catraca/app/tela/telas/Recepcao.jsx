import { useEffect, useState } from 'react';
import {
  DoorOpen, Search, Wifi, WifiOff, CloudOff, Printer, ScanFace, Hand, CheckCircle2, AlertTriangle, Clock, ArrowUpRight, KeyRound, FileWarning,
} from 'lucide-react';
import { Avatar, Botao, Fato, Selo } from '../ui.jsx';
import { SITUACAO, cn, diaBr, hojePorExtenso, horaDe } from '../util.js';

export function SeloDaConexao({ retrato }) {
  if (!retrato) return null;
  const { conexao, pendentes } = retrato;
  const n = pendentes.passagens + pendentes.liberacoes;
  if (conexao.motivo === 'acesso') return <Selo tom="vermelho" icone={KeyRound}>Computador desligado no Gestão</Selo>;
  if (conexao.online === false) return <Selo tom="ambar" icone={WifiOff}>Sem internet{n ? <> · <span className="num">{n}</span> para subir</> : null}</Selo>;
  if (conexao.online) return <Selo tom="verde" icone={Wifi}>Online · sincronizado {horaDe(conexao.ultimaSinc)}</Selo>;
  return <Selo tom="cinza" icone={Wifi}>Conectando…</Selo>;
}

function SeloDaCatraca({ retrato }) {
  if (retrato?.config.modo !== 'recepcao') return null;
  if (retrato.catraca.erro === 'sem_logs') return <Selo tom="ambar" icone={FileWarning}>Não achei o log da Next Fit</Selo>;
  if (retrato.catraca.erro) return <Selo tom="ambar" icone={FileWarning}>Leitura da catraca falhou</Selo>;
  if (retrato.catraca.leitura) return <Selo tom="azul" icone={DoorOpen}>Catraca lida às {horaDe(retrato.catraca.leitura)}</Selo>;
  return null;
}

export function Topo({ titulo, sub, retrato, acoes, recepcao, semBusca = false }) {
  const [texto, setTexto] = useState('');
  return (
    <header className="h-16 shrink-0 border-b border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/80 flex items-center justify-between px-6 gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-[19px] font-semibold tracking-tight leading-tight">{titulo}</h1>
        {sub && <p className="text-[12px] text-muted-foreground">{sub}</p>}
      </div>
      <div className="flex items-center gap-2">
        <SeloDaConexao retrato={retrato} />
        <SeloDaCatraca retrato={retrato} />
        {acoes && !semBusca && (
          <form role="search" className="relative ml-2" onSubmit={(e) => { e.preventDefault(); acoes.buscar(texto); }}>
            <Search aria-hidden="true" className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar aluno pelo nome" aria-label="Buscar aluno pelo nome"
              className="h-10 w-[230px] rounded-xl border border-border bg-background pl-9 pr-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          </form>
        )}
        {recepcao && acoes && (
          <Botao tipo="laranja" icone={DoorOpen} onClick={() => acoes.liberar()} aria-keyshortcuts="F2">
            Liberar entrada <kbd className="ml-1 text-[10.5px] font-medium bg-white/20 rounded px-1.5 py-0.5">F2</kbd>
          </Botao>
        )}
      </div>
    </header>
  );
}



function Destaque({ p, recepcao, acoes }) {
  const [aluno, setAluno] = useState(null);
  useEffect(() => {
    let vivo = true;
    if (p?.leadId) window.catraca.aluno({ leadId: p.leadId }).then((a) => { if (vivo) setAluno(a); });
    return () => { vivo = false; };
  }, [p?.leadId]);
  if (!p) {
    return (
      <section className="rounded-2xl bg-card border border-border shadow-card p-6 grid place-items-center text-center text-muted-foreground min-h-[320px]">
        <div className="flex flex-col items-center gap-2">
          <ScanFace aria-hidden="true" className="size-10 text-muted-foreground/60" />
          <p className="text-[14px] font-medium text-foreground">Ninguém passou ainda hoje</p>
          <p className="text-[12.5px]">Quem passar na catraca aparece aqui, com os avisos do Gestão.</p>
        </div>
      </section>
    );
  }
  const temAviso = p.avisos.length > 0;
  const a = aluno && aluno.leadId === p.leadId ? aluno : null;
  return (
    <section aria-live="polite" className={cn('rounded-2xl bg-card border shadow-card-lg p-6 flex flex-col gap-5',
      temAviso ? 'border-amber-300 ring-4 ring-amber-100 dark:border-amber-400/40 dark:ring-amber-400/10' : 'border-emerald-300 ring-4 ring-emerald-100 dark:border-emerald-400/30 dark:ring-emerald-400/10')}>
      <div className="flex items-center justify-between">
        <p className="text-[12.5px] font-medium text-muted-foreground">{recepcao ? 'Última passagem' : 'Chegou por último'}</p>
        <span className="text-[12px] text-muted-foreground num inline-flex items-center gap-1.5"><Clock aria-hidden="true" className="size-3.5" /> {p.hora}</span>
      </div>
      <div className="flex items-center gap-5">
        <Avatar nome={p.nome} foto={p.foto} size={104} ring={temAviso ? 'ring-4 ring-amber-400' : 'ring-4 ring-emerald-400'} />
        <div className="min-w-0 flex flex-col gap-2">
          <h2 className="font-display text-[30px] font-semibold tracking-tight leading-none truncate">{p.nome || 'Sem cadastro no Gestão'}</h2>
          <div className="flex items-center gap-2 flex-wrap">
            {temAviso
              ? p.avisos.map((av) => <Selo key={av.tipo} tom="ambar" icone={AlertTriangle}>{av.texto}</Selo>)
              : p.semCadastro ? <Selo tom="ambar" icone={AlertTriangle}>Código da Next Fit sem aluno ligado no Gestão</Selo>
                : <Selo tom="verde" icone={CheckCircle2}>Sem avisos</Selo>}
            <span className="text-[12.5px] text-muted-foreground inline-flex items-center gap-1">
              {p.meio === 'mao' ? <><Hand aria-hidden="true" className="size-3.5" /> Liberado à mão por {p.porNome}</> : <><ScanFace aria-hidden="true" className="size-3.5" /> Entrou pelo rosto</>}
            </span>
          </div>
        </div>
      </div>
      {p.leadId && (
        <div className="grid grid-cols-2 gap-x-6 gap-y-3.5 rounded-xl bg-muted/60 dark:bg-white/[0.03] px-5 py-4">
          <Fato rot="Contrato" val={a?.plano} sub={a?.venceEm ? `até ${diaBr(a.venceEm)}/${a.venceEm.slice(0, 4)}` : SITUACAO[a?.situacao]} />
          <Fato rot="Professor" val={a?.professor} />
          <Fato rot="Situação" val={SITUACAO[a?.situacao]} />
          <Fato rot="Presença anterior" val={a?.ultimaPresenca ? `${diaBr(a.ultimaPresenca.dia)}${a.ultimaPresenca.hora ? `, ${a.ultimaPresenca.hora}` : ''}` : null} />
        </div>
      )}
      {p.meio === 'mao' && p.motivo && <p className="text-[12.5px] text-muted-foreground">Motivo: {p.motivo}{p.abriu ? '' : '. A catraca não abriu por aqui.'}</p>}
      <div className="flex items-center gap-2 flex-wrap">
        {p.leadId && <Botao tipo="azul" icone={Printer} onClick={() => acoes.imprimir(p.leadId, p.nome)}>Imprimir ficha de treino</Botao>}
        {recepcao && temAviso && <Botao tipo="laranja" icone={DoorOpen} onClick={() => acoes.liberar(p.leadId)}>Liberar assim mesmo</Botao>}
        {p.leadId && <Botao icone={ArrowUpRight} onClick={() => acoes.abrirNoGestao(p.leadId)}>Abrir a ficha no Gestão</Botao>}
      </div>
    </section>
  );
}

function Lista({ passagens, escolhido, escolher, recepcao, acoes }) {
  return (
    <section className="rounded-2xl bg-card border border-border shadow-card flex flex-col min-h-0">
      <div className="px-5 h-12 flex items-center justify-between border-b border-border shrink-0">
        <h2 className="text-[13.5px] font-semibold">{recepcao ? 'Passagens de hoje' : 'Quem chegou hoje'}</h2>
        <p className="text-[12px] text-muted-foreground num">{passagens.length} {passagens.length === 1 ? 'registro' : 'registros'}</p>
      </div>
      {passagens.length === 0 && <p className="px-5 py-6 text-[13px] text-muted-foreground">Nada por aqui ainda.</p>}
      <ul className="flex-1 overflow-y-auto">
        {passagens.map((p) => (
          <li key={p.chave} className={cn('border-t border-border first:border-t-0', p.avisos.length && 'bg-amber-50/60 dark:bg-amber-400/[0.04]', escolhido === p.chave && 'bg-brand-50/70 dark:bg-white/[0.04]')}>
            <div className="flex items-center gap-3 px-5 py-2.5">
              <button type="button" onClick={() => escolher(p.chave)} className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="text-[12px] text-muted-foreground num w-10 shrink-0">{p.hora}</span>
                <Avatar nome={p.nome} foto={p.foto} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold truncate">{p.nome || 'Sem cadastro no Gestão'}</span>
                  <span className={cn('block text-[11.5px] truncate', p.avisos.length ? 'text-amber-800 dark:text-amber-300' : 'text-muted-foreground')}>
                    {p.avisos.length ? p.avisos.map((a) => a.texto).join(' · ') : p.meio === 'mao' ? `À mão por ${p.porNome} · ${p.motivo}` : p.semCadastro ? 'Sem aluno ligado no Gestão' : 'Sem avisos'}
                  </span>
                </span>
              </button>
              {p.guardada && <CloudOff className="size-3.5 text-amber-600 dark:text-amber-400 shrink-0" role="img" aria-label="Guardada aqui, sobe quando a internet voltar" />}
              {recepcao
                ? <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1 w-14 shrink-0">{p.meio === 'mao' ? <><Hand aria-hidden="true" className="size-3.5" />À mão</> : <><ScanFace aria-hidden="true" className="size-3.5" />Rosto</>}</span>
                : p.leadId && <Botao className="h-8 px-3 text-[12.5px]" icone={Printer} onClick={() => acoes.imprimir(p.leadId, p.nome)}>Imprimir</Botao>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Contadores({ c, recepcao }) {
  const itens = recepcao
    ? [['Entradas', c.entradas, 'text-foreground'], ['Com aviso', c.comAviso, 'text-amber-700 dark:text-amber-300'], ['Liberadas à mão', c.aMao, 'text-accent-600'], ['Sem cadastro', c.semCadastro, 'text-muted-foreground']]
    : [['Chegaram hoje', c.entradas, 'text-foreground'], ['Com aviso', c.comAviso, 'text-amber-700 dark:text-amber-300']];
  return (
    <div className={cn('grid gap-3', recepcao ? 'grid-cols-4' : 'grid-cols-2')}>
      {itens.map(([r, v, t]) => (
        <div key={r} className="rounded-2xl bg-card border border-border shadow-card px-4 py-3">
          <p className="text-[11.5px] text-muted-foreground whitespace-nowrap">{r}</p>
          <p className={cn('font-display text-[24px] font-semibold num leading-tight', t)}>{v}</p>
        </div>
      ))}
    </div>
  );
}

function FaixaOffline({ retrato }) {
  const { conexao, pendentes, alunos } = retrato;
  if (conexao.online !== false) return null;
  if (conexao.motivo === 'acesso') {
    return (
      <div role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 dark:bg-rose-400/[0.07] dark:border-rose-400/30 px-5 py-3.5 text-[13px] text-rose-900 dark:text-rose-200">
        <b>O Gestão recusou este computador.</b> Ele pode ter sido desligado em Configurações → Conexões → Catraca. O gestor liga de novo em Configurações deste programa.
      </div>
    );
  }
  const n = pendentes.passagens + pendentes.liberacoes;
  return (
    <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-400/[0.07] dark:border-amber-400/30 px-5 py-3.5 flex items-center gap-4">
      <span aria-hidden="true" className="size-10 rounded-xl grid place-items-center bg-amber-100 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300"><WifiOff className="size-5" /></span>
      <div className="flex-1 min-w-0">
        <p className="text-[13.5px] font-semibold text-amber-900 dark:text-amber-200">Sem internet desde {horaDe(conexao.falhaDesde)}. A catraca continua funcionando.</p>
        <p className="text-[12.5px] text-amber-800/90 dark:text-amber-200/80">
          Os avisos vêm da lista guardada {alunos.geradoEm ? `às ${horaDe(alunos.geradoEm)}` : ''}. {n ? <>As <b className="num">{n}</b> entradas e liberações desde então ficam guardadas aqui e sobem ao Gestão sozinhas quando a conexão voltar.</> : 'O que acontecer fica guardado e sobe sozinho quando a conexão voltar.'}
        </p>
      </div>
    </div>
  );
}

export function Recepcao({ inicio, retrato, acoes }) {
  const recepcao = inicio.config.modo === 'recepcao';
  const [escolhido, setEscolhido] = useState(null);
  const passagens = retrato?.passagens ?? [];
  const destaque = passagens.find((p) => p.chave === escolhido) ?? passagens[0] ?? null;
  return (
    <>
      <Topo titulo={recepcao ? 'Recepção' : 'Chegadas'} sub={hojePorExtenso()} retrato={retrato} acoes={acoes} recepcao={recepcao} />
      <div className="flex-1 min-h-0 p-6 flex flex-col gap-4">
        {retrato && <FaixaOffline retrato={retrato} />}
        <div className="flex-1 min-h-0 grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-4">
          <div className="flex flex-col gap-4 min-h-0">
            <Destaque p={destaque} recepcao={recepcao} acoes={acoes} />
            {retrato && <Contadores c={retrato.contadores} recepcao={recepcao} />}
            {recepcao && <p className="text-[12px] text-muted-foreground">Quem decide a entrada ainda é a Next Fit. Os avisos aqui são do Gestão, para a recepção conversar com o aluno.</p>}
          </div>
          <Lista passagens={passagens} escolhido={destaque?.chave} escolher={setEscolhido} recepcao={recepcao} acoes={acoes} />
        </div>
      </div>
    </>
  );
}
