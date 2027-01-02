// O acompanhamento das réguas de leads: os números de 30 dias de cada régua e a
// lista "Na régua agora", com o "Tirar da régua". Os dados vêm do servidor
// (useTelaDasReguas), porque o estado de cada lead nas réguas só ele lê.
import { useState } from 'react';
import { RefreshCw, UserMinus } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { usePaginas } from '../../hooks/usePaginas.js';
import { cn } from '../../lib/utils.js';
import { pctDe } from '../../lib/mensagens/reguasTela.js';
import { TITULO_DO_BLOCO } from '../crm/aparencia.js';
import { Dica, Erro, Pergunta } from '../crm/pecas.jsx';
import { NOME } from '../financeiro/aparencia.js';
import { Vazio } from '../financeiro/pecas.jsx';
import { Contagem, Paginas } from '../professores/pecas.jsx';

function Barra({ rotulo, valor, de }) {
  const pct = de === undefined ? null : pctDe(valor, de);
  return (
    <div className="grid grid-cols-[116px_minmax(0,1fr)_auto_36px] items-center gap-2.5 text-[14px] leading-6">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-foreground/[.07]"><i className="block h-full rounded-full bg-marca" style={{ width: `${pct ?? 100}%` }} /></dd>
      <dd className="text-right font-semibold tabular-nums">{valor}</dd>
      <dd className="text-right text-[13px] text-muted-foreground tabular-nums">{pct === null ? '' : `${pct}%`}</dd>
    </div>
  );
}

// O pé do quadro da régua: quantos entraram e o que aconteceu com eles.
export function ResultadosDaRegua({ numeros, dias = 30, temPasse, carregando, erro }) {
  let corpo;
  if (!numeros) corpo = <p role="status" className={cn('text-[14px]', erro ? 'text-grave-texto' : 'text-muted-foreground')}>{erro ? 'Não deu para ler os números agora.' : carregando ? 'Lendo os números…' : ''}</p>;
  else if (!numeros.entraram) corpo = <p className="text-[14px] text-muted-foreground">Ninguém entrou ainda.</p>;
  else {
    corpo = (
      <dl>
        <Barra rotulo="Entraram" valor={numeros.entraram} />
        <Barra rotulo="Responderam" valor={numeros.responderam} de={numeros.entraram} />
        <Barra rotulo="Marcaram aula" valor={numeros.marcaram} de={numeros.entraram} />
        <Barra rotulo="Matricularam" valor={numeros.matricularam} de={numeros.entraram} />
        {temPasse && <Barra rotulo="Pediram o passe" valor={numeros.quero} de={numeros.entraram} />}
      </dl>
    );
  }
  return (
    <div className="mt-auto border-t border-border pt-3">
      <p className="pb-1 text-[13px] text-muted-foreground">Últimos {dias} dias</p>
      {corpo}
    </div>
  );
}

function LinhaDoLead({ l, onTirar }) {
  return (
    <li className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0">
      <div className="grid min-w-0 flex-1 gap-x-5 gap-y-1 @3xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1fr)] @3xl:items-center">
        <p className="min-w-0 text-[15px] leading-5">
          <LeadLink leadId={l.leadId} className={NOME}>{l.nome}</LeadLink>
          {l.situacao && <span className="block text-[13px] leading-[18px] text-atencao-texto">{l.situacao}</span>}
        </p>
        <p className="min-w-0 truncate text-[14px] leading-5 text-muted-foreground tabular-nums">{l.reguaNome}, {l.etapaN} de {l.etapaTotal}</p>
        <p className="min-w-0 text-[14px] leading-5">
          {l.proxima ? <><span className="font-medium tabular-nums">{l.proxima.quando}</span> <span className="text-muted-foreground">{l.proxima.nome}</span></> : <span className="text-muted-foreground">Última etapa feita</span>}
        </p>
      </div>
      <Button type="button" variant="ghost" size="icon-lg" className="text-muted-foreground" title="Tirar da régua" aria-label={`Tirar ${l.nome} da régua`} onClick={() => onTirar(l)}><UserMinus /></Button>
    </li>
  );
}

// Quem está recebendo uma régua e qual é a próxima etapa, a mais cedo primeiro.
// `onTirar(linha)` devolve uma promessa.
export function NaReguaAgora({ dados, carregando, erro, onReler, onTirar }) {
  const [tirar, setTirar] = useState(null);
  const [tirando, setTirando] = useState(false);
  const linhas = dados?.linhas || [];
  const total = dados?.total ?? 0;
  const { visiveis, listaRef, pe } = usePaginas(linhas);

  const confirmar = async () => {
    if (tirando || !tirar) return;
    setTirando(true);
    try {
      await onTirar(tirar);
      setTirar(null);
    } catch { /* o aviso já apareceu; a janela fica para tentar de novo */ } finally {
      setTirando(false);
    }
  };

  return (
    <section aria-labelledby="na-regua-agora">
      <div className="flex min-h-9 items-center gap-2">
        <h2 id="na-regua-agora" className={TITULO_DO_BLOCO}>Na régua agora</h2>
        {total > 0 && <Contagem>{total}</Contagem>}
        <Dica sobre="Na régua agora">Quem está recebendo uma régua agora e qual é a próxima etapa de cada um. Um lead fica numa régua de cada vez.</Dica>
        <Button type="button" variant="ghost" className="ml-auto text-muted-foreground" aria-disabled={carregando || undefined} onClick={() => { if (!carregando) onReler(); }}>
          <RefreshCw data-icon="inline-start" className={cn(carregando && 'animate-spin')} aria-hidden="true" />{carregando ? 'Atualizando…' : 'Atualizar'}
        </Button>
      </div>
      <Erro>{erro}</Erro>
      {!dados ? <p role="status" className="py-6 text-[15px] text-muted-foreground">{carregando ? 'Lendo quem está nas réguas…' : ''}</p>
        : !linhas.length ? <div className="mt-2"><Vazio>Nenhum lead numa régua agora.</Vazio></div> : (
          <>
            <ul ref={listaRef} className="mt-1 scroll-mt-20" aria-label="Leads nas réguas">{visiveis.map((l) => <LinhaDoLead key={l.leadId} l={l} onTirar={setTirar} />)}</ul>
            <Paginas {...pe} />
            {total > linhas.length && <p className="pt-2 text-[13px] text-muted-foreground">Mostrando os {linhas.length} com a próxima etapa mais cedo, de {total}.</p>}
          </>
        )}
      <Pergunta
        aberta={Boolean(tirar)} titulo={`Tirar ${tirar?.nome} da régua?`}
        frase={`A régua “${tirar?.reguaNome}” para para esse lead, e ele não recebe as próximas etapas. Um fato novo, como outra falta ou outra aula, pode pôr o lead numa régua de novo.`}
        botao="Tirar da régua" fazendo="Tirando…" gravando={tirando} onConfirmar={confirmar} onFechar={() => setTirar(null)}
      />
    </section>
  );
}
