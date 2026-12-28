// A primeira tela: uma linha por relatório do grupo, com o número e o que ele
// tem de mais importante. O que é do período fica em cima, e o retrato de agora,
// embaixo.
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { RETRATOS, contaDoRelatorio } from '../../../hooks/useRelatorios.js';
import { RELATORIOS_DA_GESTAO, nomeDoPeriodo } from '../../../lib/relatoriosGestao.js';
import { FOCO, LINHA, assuntoDe } from './estilos.js';
import { Seta } from './Partes.jsx';

function LinhaDoRelatorio({ id, dados }) {
  const conf = RELATORIOS_DA_GESTAO[id];
  const { pronto, falhou } = dados.estadoDe(id);
  const ctx = dados.ctxDe(id);
  const { recorteDaBarra } = dados;
  const r = useMemo(() => (pronto ? contaDoRelatorio(id, ctx, recorteDaBarra) : null), [pronto, id, ctx, recorteDaBarra]);
  const topo = r && conf.topo(r);
  return (
    <AppLink
      to={dados.hrefOf(id)}
      data-assunto={assuntoDe(dados.grupo, id)}
      className={cn(LINHA, FOCO, 'relative gap-4 px-4 py-[15px] before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-border first:before:hidden max-md:gap-3 max-md:px-3 max-md:before:inset-x-3')}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold tracking-[-.01em]">{conf.nome}</span>
        <span className="mt-0.5 block text-[14px] text-muted-foreground">{r ? conf.achado(r) : falhou ? 'Não deu para carregar. Confira a internet.' : 'Carregando'}</span>
      </span>
      {r ? (
        <span className="shrink-0 text-right">
          <span className="block text-[24px] leading-tight font-semibold tracking-[-.02em] text-assunto-texto tabular-nums max-md:text-[20px]">{topo.valor}</span>
          <span className="block text-[13px] text-muted-foreground">{topo.rotulo}</span>
        </span>
      ) : !falhou && <span aria-hidden="true" className="h-8 w-20 shrink-0 animate-pulse rounded-xl bg-tinta-forte" />}
      <Seta />
    </AppLink>
  );
}

function Bloco({ nome, ids, dados }) {
  if (!ids.length) return null;
  return (
    <section aria-label={nome} className="mt-7">
      <h2 className="text-[14px] font-medium text-muted-foreground">{nome}</h2>
      <div className="mt-2 rounded-3xl bg-tinta p-1.5">{ids.map((id) => <LinhaDoRelatorio key={id} id={id} dados={dados} />)}</div>
    </section>
  );
}

export function GrupoDeRelatorios({ dados, secoes, ano }) {
  return (
    <>
      <Bloco nome={nomeDoPeriodo(dados.period, ano)} ids={secoes.filter((id) => !RETRATOS.includes(id))} dados={dados} />
      <Bloco nome="Agora" ids={secoes.filter((id) => RETRATOS.includes(id))} dados={dados} />
    </>
  );
}
