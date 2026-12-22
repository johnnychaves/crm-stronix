// O acompanhamento das réguas de leads (parte 4 da proposta aprovada pelo
// Johnny em 21/12/2026: https://claude.ai/artifact/R8vqeZHtkoBAF4qnLkPeXC):
// os números de 30 dias de cada régua e a lista "Na régua agora", com o
// "Tirar da régua". Os dados vêm do servidor (useTelaDasReguas), porque o
// estado de cada lead nas réguas só o servidor lê.
import { useState } from 'react';
import { Info, RefreshCw, UserMinus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { cn } from '../../lib/utils.js';
import { pctDe } from '../../lib/mensagens/reguasTela.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, CARTAO } from './partes.jsx';
import { IconeDaEtapa, IconeDaRegua } from './reguaPartes.jsx';

const MOSTRA = 8;

function Numero({ rotulo, valor, de }) {
  const pct = de === undefined ? null : pctDe(valor, de);
  return (
    <div className="flex min-w-[92px] flex-col">
      <dt className="text-[11.5px] text-muted-foreground">{rotulo}</dt>
      <dd className="mt-0.5 flex items-baseline gap-1.5">
        <span className="num text-[18px] font-bold leading-none text-foreground">{valor}</span>
        {pct !== null && <span className="num text-[12px] font-semibold text-muted-foreground">{pct}%</span>}
      </dd>
    </div>
  );
}

// A faixa de baixo do cartão da régua: quantos entraram nos últimos 30 dias
// e o que aconteceu com eles.
export function ResultadosDaRegua({ numeros, dias = 30, temPasse, carregando, erro }) {
  const titulo = `Últimos ${dias} dias`;
  let corpo;
  if (!numeros) {
    corpo = (
      <p className={cn('text-[12.5px]', erro ? 'text-red-700 dark:text-red-400' : 'text-muted-foreground')} role="status">
        {erro ? 'Não deu para ler os números agora.' : carregando ? 'Lendo os números…' : ''}
      </p>
    );
  } else if (!numeros.entraram) {
    corpo = <p className="text-[12.5px] text-muted-foreground">Ninguém entrou nesta régua nos últimos {dias} dias.</p>;
  } else {
    corpo = (
      <dl className="flex flex-wrap gap-x-6 gap-y-3">
        <Numero rotulo="Entraram" valor={numeros.entraram} />
        <Numero rotulo="Responderam" valor={numeros.responderam} de={numeros.entraram} />
        <Numero rotulo="Marcaram aula" valor={numeros.marcaram} de={numeros.entraram} />
        <Numero rotulo="Matricularam" valor={numeros.matricularam} de={numeros.entraram} />
        {temPasse && <Numero rotulo="Pediram o passe" valor={numeros.quero} de={numeros.entraram} />}
      </dl>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border bg-muted/40 px-5 py-3 dark:bg-white/[0.02]">
      <p className="w-[110px] shrink-0 text-[12.5px] font-semibold text-foreground">{titulo}</p>
      <div className="min-w-0 flex-1">{corpo}</div>
    </div>
  );
}

// A confirmação do "Tirar da régua".
function TirarDialogo({ linha, tirando, onConfirmar, onClose }) {
  return (
    <Dialog open={Boolean(linha)} onOpenChange={(v) => { if (!v && !tirando) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-0 border-border bg-white p-0 dark:bg-ink-900 sm:max-w-[460px]">
        {linha && (
          <div className="flex flex-col gap-3 px-6 py-5">
            <DialogTitle className="font-display text-[19px] font-bold tracking-tight">Tirar {linha.nome} da régua?</DialogTitle>
            <DialogDescription className="text-[13.5px] text-muted-foreground">
              A régua “{linha.reguaNome}” para para esse lead, e ele não recebe as próximas etapas. Um fato novo, como outra falta ou outra aula, pode pôr o lead numa régua de novo.
            </DialogDescription>
            <div className="mt-2 flex justify-end gap-2.5">
              <button type="button" onClick={onClose} aria-disabled={tirando || undefined} className={BOTAO_CONTORNO}>Agora não</button>
              <button type="button" onClick={onConfirmar} aria-disabled={tirando || undefined} className={BOTAO_CHEIO}>
                {tirando ? 'Tirando…' : 'Tirar da régua'}
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function LinhaDoLead({ l, onTirar }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]">
      <div className="min-w-0">
        <LeadLink leadId={l.leadId} className="block truncate rounded-md text-[14px] font-semibold text-foreground outline-none hover:underline focus-visible:anel-foco">
          {l.nome}
        </LeadLink>
        {l.situacao && <span className="mt-0.5 block text-[12px] text-amber-800 dark:text-amber-200">{l.situacao}</span>}
      </div>
      <div className="col-span-2 row-start-2 flex min-w-0 items-center gap-2.5 lg:col-span-1 lg:row-start-auto">
        <IconeDaRegua id={l.reguaId} className="size-7 rounded-lg [&_svg]:size-3.5" />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold text-foreground">{l.reguaNome}</span>
          <span className="num block text-[12px] text-muted-foreground">Etapa {l.etapaN} de {l.etapaTotal}</span>
        </span>
      </div>
      <div className="col-span-2 row-start-3 flex min-w-0 items-center gap-2.5 lg:col-span-1 lg:row-start-auto">
        {l.proxima ? (
          <>
            <IconeDaEtapa tipo={l.proxima.tipo} pequeno />
            <span className="min-w-0">
              <span className="block truncate text-[13px] text-foreground">{l.proxima.nome}</span>
              <span className="num block text-[12px] font-semibold text-muted-foreground">{l.proxima.quando}</span>
            </span>
          </>
        ) : <span className="text-[12.5px] text-muted-foreground">Última etapa feita</span>}
      </div>
      <button type="button" onClick={() => onTirar(l)} aria-label={`Tirar ${l.nome} da régua`}
        className={cn(BOTAO_CONTORNO, 'col-start-2 row-start-1 h-8 px-3 text-[12.5px] lg:col-start-auto lg:row-start-auto')}>
        <UserMinus className="size-3.5" aria-hidden="true" />Tirar da régua
      </button>
    </li>
  );
}

// A lista "Na régua agora": quem está recebendo uma régua e qual é a próxima
// etapa, a mais cedo primeiro. `onTirar(linha)` devolve uma promessa.
export function NaReguaAgora({ dados, carregando, erro, onReler, onTirar }) {
  const [todos, setTodos] = useState(false);
  const [tirar, setTirar] = useState(null);
  const [tirando, setTirando] = useState(false);
  const linhas = dados?.linhas || [];
  const total = dados?.total ?? 0;
  const vistas = todos ? linhas : linhas.slice(0, MOSTRA);

  const confirmar = async () => {
    if (tirando || !tirar) return;
    setTirando(true);
    try {
      await onTirar(tirar);
      setTirar(null);
    } finally {
      setTirando(false);
    }
  };

  return (
    <section className={CARTAO} aria-labelledby="na-regua-agora">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-5 py-3.5">
        <h2 id="na-regua-agora" className="font-display text-[16px] font-bold tracking-tight">Na régua agora</h2>
        {dados && <span className="num rounded-full bg-muted px-2 py-0.5 text-[12px] font-semibold text-muted-foreground">{total}</span>}
        <p className="w-full text-[12.5px] text-muted-foreground sm:order-last">Quem está recebendo uma régua agora e qual é a próxima etapa de cada um.</p>
        <button type="button" onClick={() => { if (!carregando) onReler(); }} aria-disabled={carregando || undefined}
          className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:anel-foco aria-disabled:opacity-55">
          <RefreshCw className={cn('size-3.5', carregando && 'animate-spin')} aria-hidden="true" />{carregando ? 'Atualizando…' : 'Atualizar'}
        </button>
      </div>
      {erro && (
        <p className="flex items-start gap-2 border-b border-border px-5 py-2.5 text-[12.5px] text-red-700 dark:text-red-400" role="alert">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{erro}
        </p>
      )}
      {!dados ? (
        <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground" role="status">{carregando ? 'Lendo quem está nas réguas…' : ''}</p>
      ) : !linhas.length ? (
        <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground">Nenhum lead numa régua agora.</p>
      ) : (
        <>
          <ul className="divide-y divide-border" aria-label="Leads nas réguas">
            {vistas.map((l) => <LinhaDoLead key={l.leadId} l={l} onTirar={setTirar} />)}
          </ul>
          {(linhas.length > MOSTRA || total > linhas.length) && (
            <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3 text-[12.5px] text-muted-foreground">
              {linhas.length > MOSTRA && (
                <button type="button" onClick={() => setTodos((v) => !v)}
                  className="rounded-md font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
                  {todos ? 'Mostrar menos' : `Ver todos os ${linhas.length}`}
                </button>
              )}
              {total > linhas.length && <span>Mostrando os {linhas.length} com a próxima etapa mais cedo, de {total}.</span>}
            </div>
          )}
        </>
      )}
      <TirarDialogo linha={tirar} tirando={tirando} onClose={() => setTirar(null)} onConfirmar={confirmar} />
    </section>
  );
}
