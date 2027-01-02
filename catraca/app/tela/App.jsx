// A casca do programa: menu ao lado, a tela escolhida e as janelas.
import { useCallback, useEffect, useState } from 'react';
import { LayoutDashboard, Users, RefreshCw, Settings, Printer, Download } from 'lucide-react';
import { SurgeMark } from './ui.jsx';
import { cn } from './util.js';
import { Recepcao } from './telas/Recepcao.jsx';
import { Alunos } from './telas/Alunos.jsx';
import { Sincronizacao } from './telas/Sincronizacao.jsx';
import { Configuracoes } from './telas/Configuracoes.jsx';
import { Ligar } from './telas/Ligar.jsx';
import { Liberar } from './telas/Liberar.jsx';
import { Ficha } from './telas/Ficha.jsx';

// A versão nova baixada entra sozinha com o computador parado; o botão
// adianta a troca (o programa fecha e abre de novo em uns segundos).
function VersaoNova({ atualizacao }) {
  const [trocando, setTrocando] = useState(false);
  if (atualizacao?.estado !== 'pronta') return null;
  return (
    <div className="mt-2 rounded-lg bg-brand-50 dark:bg-white/[0.06] ring-1 ring-brand-100 dark:ring-white/[0.08] p-2.5 text-[11.5px] text-foreground">
      <p className="font-medium">Versão {atualizacao.versao} pronta</p>
      <p className="text-muted-foreground">Entra sozinha quando ninguém estiver usando o computador.</p>
      <button type="button" disabled={trocando}
        onClick={async () => { setTrocando(true); const r = await window.catraca.atualizarAgora(); if (r?.erro) setTrocando(false); }}
        className="mt-2 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-brand-600 text-white font-medium disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Download aria-hidden="true" className="size-3.5" />
        {trocando ? 'Atualizando…' : 'Atualizar agora'}
      </button>
    </div>
  );
}

function Lateral({ tela, irPara, inicio, retrato, atualizacao }) {
  const recepcao = inicio.config.modo === 'recepcao';
  const pendentes = (retrato?.pendentes.passagens ?? 0) + (retrato?.pendentes.liberacoes ?? 0);
  const itens = [
    ['recepcao', recepcao ? LayoutDashboard : Printer, recepcao ? 'Recepção' : 'Chegadas'],
    ['alunos', Users, 'Alunos'],
    ['sinc', RefreshCw, 'Sincronização'],
    ['config', Settings, 'Configurações'],
  ];
  return (
    <aside className="w-[208px] shrink-0 bg-white dark:bg-ink-900 border-r border-border flex flex-col">
      <div className="h-16 px-4 flex items-center gap-3 border-b border-slate-200/80 dark:border-white/[0.06]">
        <div className="w-9 h-9 rounded-xl grid place-items-center bg-brand-50 dark:bg-white/[0.06] ring-1 ring-brand-100 dark:ring-white/[0.08]"><SurgeMark size={22} /></div>
        <div className="leading-tight min-w-0">
          <p className="font-display text-[15px] font-semibold tracking-tight">Catraca</p>
          <p className="text-[11px] text-muted-foreground truncate">{inicio.config.academia || 'STRONIX'}</p>
        </div>
      </div>
      <nav aria-label="Menu" className="flex-1 px-3 pt-5 flex flex-col gap-1">
        {itens.map(([id, I, rot]) => {
          const on = id === tela;
          return (
            <button key={id} type="button" onClick={() => irPara(id)} aria-current={on ? 'page' : undefined}
              className={cn('relative w-full h-11 pl-3.5 pr-3 rounded-xl flex items-center gap-3 text-[13.5px] font-medium text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                on ? 'bg-brand-600 text-white shadow-[0_6px_16px_-6px_rgba(43,89,255,.65)]' : 'text-gray-600 dark:text-neutral-300 hover:bg-muted')}>
              {on && <span aria-hidden="true" className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-accent-500" />}
              <I aria-hidden="true" className={cn('size-[18px]', on ? 'text-white' : 'text-gray-400 dark:text-neutral-500')} />
              <span className="tracking-tight">{rot}</span>
              {id === 'sinc' && pendentes > 0 && <span className="ml-auto text-[11px] font-semibold rounded-full px-1.5 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300 num" aria-label={`${pendentes} para subir`}>{pendentes}</span>}
            </button>
          );
        })}
      </nav>
      <div className="p-4 border-t border-border text-[11px] text-muted-foreground leading-snug">
        <p className="font-medium text-foreground truncate">{inicio.config.nome}</p>
        <p>{recepcao ? 'Recepção, com a catraca' : 'Só impressão de treinos'} · versão {inicio.versao}</p>
        <VersaoNova atualizacao={atualizacao} />
      </div>
    </aside>
  );
}

export function App() {
  const [inicio, setInicio] = useState(null);
  const [retrato, setRetrato] = useState(null);
  const [tela, setTela] = useState('recepcao');
  const [busca, setBusca] = useState('');
  const [liberar, setLiberar] = useState(null); // { leadId } | {}
  const [ficha, setFicha] = useState(null); // { leadId, nome }
  const [atualizacao, setAtualizacao] = useState(null);

  const carregar = useCallback(async () => {
    const i = await window.catraca.inicio();
    setInicio(i);
    if (i.ligado) setRetrato(await window.catraca.retrato());
  }, []);

  useEffect(() => {
    let vivo = true;
    window.catraca.inicio().then(async (i) => {
      const r = i.ligado ? await window.catraca.retrato() : null;
      if (!vivo) return;
      setInicio(i);
      setRetrato(r);
      setAtualizacao((atual) => atual ?? i.atualizacao ?? null);
    });
    const parar = window.catraca.aoMudar(setRetrato);
    const pararAtualizacao = window.catraca.aoAtualizar(setAtualizacao);
    return () => { vivo = false; parar(); pararAtualizacao(); };
  }, []);

  useEffect(() => window.catraca.aoAtalho((nome) => {
    if (nome === 'liberar' && inicio?.ligado && inicio.config.modo === 'recepcao') setLiberar((atual) => atual ?? {});
  }), [inicio]);

  if (!inicio) return <div className="h-screen grid place-items-center bg-page text-muted-foreground text-[13px]">Abrindo…</div>;
  if (!inicio.ligado) return <Ligar inicio={inicio} aoLigar={async () => { await carregar(); setTela('config'); }} />;

  const acoes = {
    liberar: (leadId = null) => setLiberar(leadId ? { leadId } : {}),
    imprimir: (leadId, nome) => setFicha({ leadId, nome }),
    abrirNoGestao: (leadId) => window.catraca.abrirNoGestao({ leadId }),
    buscar: (texto) => { setBusca(texto); setTela('alunos'); },
  };

  return (
    <div className="h-screen flex bg-page text-gray-900 dark:text-white overflow-hidden">
      <Lateral tela={tela} irPara={setTela} inicio={inicio} retrato={retrato} atualizacao={atualizacao} />
      <main className="flex-1 min-w-0 flex flex-col">
        {tela === 'recepcao' && <Recepcao inicio={inicio} retrato={retrato} acoes={acoes} />}
        {tela === 'alunos' && <Alunos inicio={inicio} retrato={retrato} acoes={acoes} busca={busca} setBusca={setBusca} />}
        {tela === 'sinc' && <Sincronizacao inicio={inicio} retrato={retrato} acoes={acoes} setRetrato={setRetrato} />}
        {tela === 'config' && <Configuracoes inicio={inicio} retrato={retrato} acoes={acoes} recarregar={carregar} />}
      </main>
      {liberar && <Liberar inicio={inicio} pedido={liberar} onFechar={() => setLiberar(null)} />}
      {ficha && <Ficha inicio={inicio} pedido={ficha} onFechar={() => setFicha(null)} />}
    </div>
  );
}

