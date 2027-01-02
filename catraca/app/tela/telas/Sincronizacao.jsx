import { useState } from 'react';
import { RefreshCw, Users, DoorOpen, Hand, Printer, Wifi, WifiOff, Clock } from 'lucide-react';
import { Aviso, Botao } from '../ui.jsx';
import { cn, diaBr, horaDe } from '../util.js';
import { Topo } from './Recepcao.jsx';

const quando = (iso) => (iso ? `${diaBr(iso.slice(0, 10))} às ${horaDe(iso)}` : 'ainda não');

function Bloco({ icone: I, titulo, valor, sub, tom = 'neutro' }) {
  return (
    <div className="rounded-2xl bg-card border border-border shadow-card p-5 flex flex-col gap-2">
      <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
        <I aria-hidden="true" className="size-4" /> {titulo}
      </div>
      <p className={cn('font-display text-[24px] font-semibold num leading-tight', tom === 'ambar' && 'text-amber-700 dark:text-amber-300', tom === 'verde' && 'text-emerald-700 dark:text-emerald-300')}>{valor}</p>
      {sub && <p className="text-[12px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function Sincronizacao({ inicio, retrato, acoes, setRetrato }) {
  const recepcao = inicio.config.modo === 'recepcao';
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState(null);
  if (!retrato) return <Topo titulo="Sincronização" retrato={retrato} acoes={acoes} recepcao={recepcao} />;
  const { conexao, pendentes, alunos, acontecimentos } = retrato;

  async function agora() {
    setIndo(true); setErro(null);
    const r = await window.catraca.sincronizar();
    setIndo(false);
    if (r?.erro) setErro(r.erro); else setRetrato(r);
  }

  return (
    <>
      <Topo titulo="Sincronização" sub="O que ficou guardado aqui e o que já subiu" retrato={retrato} acoes={acoes} recepcao={recepcao} />
      <div className="flex-1 min-h-0 p-6 flex flex-col gap-4 overflow-y-auto">
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-card border border-border shadow-card px-5 py-4">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className={cn('size-10 rounded-xl grid place-items-center', conexao.online === false ? 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300')}>
              {conexao.online === false ? <WifiOff className="size-5" /> : <Wifi className="size-5" />}
            </span>
            <div>
              <p className="text-[14px] font-semibold">
                {conexao.motivo === 'acesso' ? 'O Gestão recusou este computador' : conexao.online === false ? `Sem internet desde ${quando(conexao.falhaDesde)}` : 'Conectado ao Gestão'}
              </p>
              <p className="text-[12.5px] text-muted-foreground">Última sincronização: {quando(conexao.ultimaSinc)}. Sincroniza sozinho, sem precisar apertar nada.</p>
            </div>
          </div>
          <Botao tipo="azul" icone={RefreshCw} carregando={indo} onClick={agora}>Sincronizar agora</Botao>
        </div>
        {erro && <Aviso>{erro}</Aviso>}

        <div className={cn('grid gap-4', recepcao ? 'grid-cols-4' : 'grid-cols-2')}>
          <Bloco icone={Users} titulo="Alunos guardados" valor={alunos.total} sub={`Lista do Gestão de ${quando(alunos.geradoEm)}. ${alunos.comAviso} com aviso.`} />
          {recepcao && <Bloco icone={DoorOpen} titulo="Passagens para subir" valor={pendentes.passagens} tom={pendentes.passagens ? 'ambar' : 'verde'} sub={pendentes.passagens ? 'Sobem sozinhas quando a internet voltar.' : 'Tudo já está no Gestão.'} />}
          {recepcao && <Bloco icone={Hand} titulo="Liberações para subir" valor={pendentes.liberacoes} tom={pendentes.liberacoes ? 'ambar' : 'verde'} sub={pendentes.liberacoes ? 'Ficam guardadas aqui até subir.' : 'Tudo já está no Gestão.'} />}
          <Bloco icone={Printer} titulo="Treinos impressos para subir" valor={pendentes.impressoes ?? 0} tom={pendentes.impressoes ? 'ambar' : 'verde'} sub={pendentes.impressoes ? 'Contam como feitos no Coach quando subirem.' : 'Todos já contam no Coach.'} />
        </div>

        <section className="rounded-2xl bg-card border border-border shadow-card flex flex-col min-h-0">
          <h2 className="px-5 h-12 flex items-center text-[13.5px] font-semibold border-b border-border">O que aconteceu</h2>
          {acontecimentos.length === 0 && <p className="px-5 py-6 text-[13px] text-muted-foreground">Nada ainda desde que o programa abriu.</p>}
          <ul>
            {acontecimentos.map((a, i) => (
              <li key={`${a.em}-${i}`} className="flex items-start gap-3 px-5 py-2.5 border-t border-border first:border-t-0 text-[13px]">
                <span className="text-[12px] text-muted-foreground num w-12 shrink-0 inline-flex items-center gap-1"><Clock aria-hidden="true" className="size-3" />{horaDe(a.em)}</span>
                <span>{a.texto}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
