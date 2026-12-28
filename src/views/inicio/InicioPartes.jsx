// As partes do Início no visual da Gestão (docs/design.md): o cumprimento com os
// três números, as metas em anéis, o bloco "Sua turma hoje" do professor, as
// notificações do sino e a prévia da comissão do consultor. Só desenho: os
// números chegam prontos da InicioView. Os efeitos (metas-desenha, metas-enche e
// inicio-desliza) moram no index.css e param com o movimento reduzido.
import { ArrowDown, ArrowUp, CalendarCheck, CircleCheck, UserPlus, UserRoundX, UsersRound, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useContagem } from '../../hooks/useContagem.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { AvisoLinha, AvisoPilha } from '../../components/notificacoes/AvisosPartes.jsx';
import { Badge } from '../../components/gestao/badge.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { Icone } from '../financeiro/pecas.jsx';
import { CAIXA, FOCO, NOTA, TITULO } from '../financeiro/aparencia.js';
import { Anel } from '../settings/metas/metasGraficos.jsx';
import { pctTexto } from '../settings/metas/metasVisual.js';
import { emptyBellText } from '../../lib/notifications.js';
import { fmtBRL } from '../../lib/format.js';
import { TIPOS_VENDA, formaDoPremioTexto, metaDaLinhaTexto, parteDaEquipeTexto, regraDaLinhaDeMetaTexto } from '../../lib/comissoes/regras.js';
import { descontoTexto } from '../../lib/comissoes/fechamento.js';

const LINK = cn('rounded-full text-[14px] font-medium text-marca-texto hover:underline', FOCO);

// O ícone e a cor de cada número. É a única cor do quadro.
const ICONES = {
  alunos: { de: UsersRound, assunto: 'azul' },
  novos: { de: UserPlus, assunto: 'ciano' },
  dinheiro: { de: Wallet, assunto: 'laranja' },
  tarefas: { de: CircleCheck, assunto: 'laranja' },
  faltosos: { de: UserRoundX, assunto: 'laranja' },
  aulas: { de: CalendarCheck, assunto: 'roxo' },
};

// A linha dos últimos 6 meses, que se desenha.
function Tendencia({ serie, fmt }) {
  const w = 104;
  const h = 32;
  const vals = serie.map((s) => s.valor);
  const mn = Math.min(...vals);
  const mx = Math.max(...vals);
  const X = (i) => (i / (vals.length - 1)) * (w - 8) + 4;
  const Y = (v) => (mx === mn ? h / 2 : h - 5 - ((v - mn) / (mx - mn)) * (h - 10));
  const ultimo = vals.length - 1;
  return (
    <span className="shrink-0 self-end pb-0.5">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="block text-neutral-400 dark:text-neutral-500">
        <polyline points={vals.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} pathLength={1} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="metas-desenha" />
        <circle cx={X(ultimo)} cy={Y(vals[ultimo])} r={3.5} className="fill-foreground" />
      </svg>
      <span className="sr-only">Últimos 6 meses: {vals.map(fmt).join(', ')}.</span>
    </span>
  );
}

// Um número do alto: o rótulo, o valor contando, a variação e a linha (ou, nos
// números de hoje, o detalhe).
function Numero({ n, icone }) {
  const contado = useContagem(n.valor ?? 0);
  const Seta = { up: ArrowUp, down: ArrowDown }[n.variacao?.tom];
  return (
    <div className={cn(CAIXA, 'flex min-w-0 items-start gap-3 px-4 py-3.5')}>
      <Icone {...ICONES[icone]} />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-5 font-medium text-muted-foreground">{n.titulo}</p>
        <div className="flex items-end justify-between gap-3">
          <p className="mt-0.5 text-[24px] leading-8 font-semibold tracking-tight whitespace-nowrap tabular-nums">
            {n.valor == null ? <><span aria-hidden="true" className="text-muted-foreground">—</span><span className="sr-only">sem número</span></> : (
              <>
                <span aria-hidden="true">{n.fmt(contado)}</span>
                <span className="sr-only">{n.fmt(n.valor)}</span>
              </>
            )}
          </p>
          {n.serie && n.serie.length > 1 && <Tendencia serie={n.serie} fmt={n.fmt} />}
        </div>
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-[13px] leading-[18px] text-muted-foreground">
          {n.variacao && (
            <span>
              {Seta && <Seta aria-hidden="true" className="mr-0.5 inline size-3.5 align-[-2px] text-foreground" strokeWidth={2.4} />}
              {n.variacao.texto}
            </span>
          )}
          {n.lado && <span>{n.lado}</span>}
          {n.detalhe && <span>{n.detalhe}</span>}
        </p>
      </div>
    </div>
  );
}

// `icones` vai na ordem dos números: cada papel tem os três dele.
export function InicioCard({ saudacao, subtitulo, numeros, icones }) {
  return (
    <section aria-labelledby="inicio-titulo">
      <h1 id="inicio-titulo" className="text-[clamp(26px,2.4vw,32px)] leading-[1.15] font-bold tracking-[-.025em]">{saudacao}</h1>
      <p className="mt-1 text-[15px] leading-6 text-muted-foreground">{subtitulo}</p>
      <div data-assunto="neutro" className="mt-5 grid grid-cols-1 gap-2.5 @3xl:grid-cols-3">
        {numeros.map((n, i) => <Numero key={n.titulo} n={n} icone={icones[i]} />)}
      </div>
    </section>
  );
}

function Cabecalho({ titulo, link }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <h2 className={TITULO}>{titulo}</h2>
      {link && <AppLink to={link.href} className={LINK}>{link.texto}</AppLink>}
    </div>
  );
}

// As metas do mês em anéis. `metas` é [{ id, nome, tipo, pct, batida, bateu,
// texto }]: `texto` é o do nível, na meta com mais de um nível. `estado`
// ('lendo', 'erro' ou 'pronto') troca o vazio enquanto as metas não chegaram:
// "Nenhuma meta" ali mandaria montar o que já existe. `aviso` é a nota da meta
// que o perfil não vê.
export function InicioMetas({ titulo, metas, link, vazio, estado = 'pronto', aviso = null }) {
  return (
    <section className="min-w-0">
      <Cabecalho titulo={titulo} link={link} />
      {estado === 'erro' ? (
        <p role="alert" className="mt-1 text-[15px] text-grave-texto">Não deu para ler as metas. Recarregue a página.</p>
      ) : estado === 'lendo' ? (
        <p className="mt-1 text-[15px] text-muted-foreground">Lendo as metas…</p>
      ) : metas.length === 0 ? (
        <p className="mt-1 text-[15px] text-muted-foreground">{vazio}</p>
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {metas.map((m) => (
            <li key={m.id} className="flex items-center gap-4 py-3">
              <Anel pct={m.pct} cor={m.batida ? 'var(--tranquilo)' : 'var(--marca)'} size={52} stroke={6} trilho="stroke-foreground/[.08]">
                <span className="text-[13px] font-semibold tabular-nums">{pctTexto(m.pct)}</span>
              </Anel>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] leading-5 font-medium">{m.nome}</span>
                <span className={cn('block text-[14px] leading-5', m.batida || (m.texto && m.bateu) ? 'font-medium text-tranquilo-texto' : 'text-muted-foreground')}>
                  {m.texto || (m.batida ? 'Batida' : `Faltam ${Math.max(0, 100 - Math.floor(m.pct * 100))}%`)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {aviso && <p className="mt-2 text-[13px] text-muted-foreground">{aviso}</p>}
    </section>
  );
}

// O bloco do professor no lugar das metas.
export function InicioTurma({ texto, link }) {
  return (
    <section className="min-w-0">
      <Cabecalho titulo="Sua turma hoje" link={link} />
      <p className="mt-1 max-w-[60ch] text-[15px] leading-6 text-muted-foreground">{texto}</p>
    </section>
  );
}

// As notificações do sino numa lista só, na mesma ordem dele (lib/avisosTela.js):
// parcelas, indicações, transferências e o resto. Mostra as 6 primeiras; o resto
// fica no sino. A pilha das parcelas é uma linha que leva ao Financeiro.
const AVISOS_NA_TELA = 6;
export function InicioAvisos({ appUser, avisos, unreadCount, onMarkAllSeen, agora }) {
  const mostrados = avisos.slice(0, AVISOS_NA_TELA);
  // O botão some com o clique: o foco vai para o título, e não para o body.
  const marcarTodas = () => {
    document.getElementById('inicio-avisos')?.focus();
    onMarkAllSeen?.();
  };
  const resto = avisos.length - mostrados.length;
  return (
    <section className="min-w-0" aria-labelledby="inicio-avisos">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id="inicio-avisos" tabIndex={-1} className={cn(TITULO, 'flex items-center gap-2 rounded outline-none')}>
          Notificações
          {unreadCount > 0 && (
            <Badge data-assunto="grave" className="bg-tinta-forte text-assunto-texto tabular-nums">
              {unreadCount}<span className="sr-only"> sem ler</span>
            </Badge>
          )}
        </h2>
        {unreadCount > 0 && (
          <Button variant="ghost" size="sm" onClick={marcarTodas} className="-mr-2.5 text-marca-texto">Marcar como lidas</Button>
        )}
      </div>
      {avisos.length === 0 ? (
        <p className="py-6 text-[15px] text-muted-foreground">{emptyBellText(appUser)}</p>
      ) : (
        <ul className="-mx-3 mt-1">
          {mostrados.map((a, i) => (
            <li key={a.key} className="inicio-desliza" style={{ animationDelay: `${0.3 + i * 0.07}s` }}>
              {/* Sem um destino só, a linha abre a lista, como no sino. */}
              {a.itens && !a.href
                ? <AvisoPilha aviso={a} agora={agora} plana />
                : <AvisoLinha aviso={a} agora={agora} className="rounded-xl" />}
            </li>
          ))}
        </ul>
      )}
      {resto > 0 && <p className="mt-2 text-[13px] text-muted-foreground">Mais {resto} {resto === 1 ? 'aviso' : 'avisos'} no sino, no alto da tela.</p>}
    </section>
  );
}

// A prévia da comissão do consultor: o quadro com o total do mês até agora e
// as partes por venda, por meta e de
// descontos, e a lista "De onde vem", com as metas batidas primeiro, as vendas
// das mais novas para as mais antigas e os descontos no fim. `comissao` é a
// pessoa do calcularComissoes.
const LINHAS_DA_PREVIA = 8;
const reaisDe = (centavos) => (centavos < 0 ? `−${fmtBRL(-centavos / 100)}` : fmtBRL(centavos / 100));
const tipoDaVenda = (id) => TIPOS_VENDA.find((t) => t.id === id)?.label || 'Venda';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Uma parte da prévia numa linha, com o valor à direita.
function Parte({ titulo, valor, detalhe }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[15px] leading-5 font-medium">{titulo}</p>
        <p className="text-[13px] leading-[18px] text-muted-foreground">{detalhe}</p>
      </div>
      <p className={cn('text-[15px] font-semibold whitespace-nowrap tabular-nums', valor < 0 && 'text-grave-texto')}>{reaisDe(valor)}</p>
    </li>
  );
}

// O que mexe na prévia: com a troca de "Quando a venda conta", os dois.
const quandoAtualiza = (naVenda, recebimento) => {
  if (naVenda && recebimento) return 'Atualiza a cada venda e a cada parcela recebida.';
  return recebimento ? 'Atualiza a cada parcela recebida.' : 'Atualiza a cada venda.';
};
function descontosTexto(descontos) {
  const n = descontos.length;
  const estornos = descontos.filter((l) => l.tipo === 'estorno').length;
  if (estornos === n) return plural(n, 'recebimento desfeito', 'recebimentos desfeitos');
  return estornos ? `${n} descontos` : plural(n, 'cancelamento', 'cancelamentos');
}

export function InicioComissao({ comissao, nomeMes, naVenda = true, recebimento = false, semReceita = false }) {
  const contado = useContagem(comissao.total);
  const premios = comissao.premios || [];
  // O prêmio inteiro de cada regra que pagou, para "Sua parte de R$ 2.500".
  const premioInteiro = [...new Map(premios.map((l) => [l.regraId, l.premio || 0])).values()].reduce((s, v) => s + v, 0);
  const linhas = [
    ...premios.map((l) => ({
      chave: l.chave,
      titulo: 'Prêmio da equipe',
      sub: [`${l.nivelNome || 'Meta'} de ${(l.metaNome || 'meta').toLowerCase()} batida pela academia`, formaDoPremioTexto(l)].filter(Boolean).join(' · '),
      regras: parteDaEquipeTexto(l),
      valor: l.valor,
    })),
    ...comissao.metas.map((l) => ({ chave: l.chave, titulo: l.nome, sub: `Você bateu a sua parte: ${metaDaLinhaTexto(l)}`, regras: regraDaLinhaDeMetaTexto(l), valor: l.valor })),
    ...comissao.vendas.map((l) => ({
      chave: l.chave,
      titulo: l.cliente || 'Cliente',
      sub: [tipoDaVenda(l.tipoVenda), l.parcela || l.plano].filter(Boolean).join(' · '),
      regras: l.regras.map((r) => r.nome).join(' + '),
      valor: l.valor,
    })),
    ...comissao.descontos.map((l) => ({
      chave: l.chave,
      titulo: l.cliente || 'Cliente',
      sub: descontoTexto(l),
      regras: 'Desconto',
      valor: -l.valor,
    })),
  ];
  const mostradas = linhas.slice(0, LINHAS_DA_PREVIA);
  const resto = linhas.length - mostradas.length;
  return (
    <div className="grid items-start gap-x-10 gap-y-7 @4xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
      <section aria-labelledby="inicio-comissao" data-assunto="neutro" className={cn(CAIXA, 'px-5 py-4')}>
        <div className="flex items-center gap-3">
          <Icone {...ICONES.dinheiro} />
          <h2 id="inicio-comissao" className="text-[14px] leading-5 font-medium text-muted-foreground">Sua comissão de {nomeMes} · prévia</h2>
        </div>
        <p className="mt-2.5 text-[28px] leading-9 font-semibold tracking-tight tabular-nums">
          <span aria-hidden="true">{reaisDe(contado)}</span>
          <span className="sr-only">{reaisDe(comissao.total)}</span>
        </p>
        <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{quandoAtualiza(naVenda, recebimento)} O valor final sai no fechamento do mês.</p>
        {semReceita && <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">Sem a meta de receita, que o seu perfil não vê.</p>}
        <ul className="mt-3 divide-y divide-foreground/[.08] border-t border-foreground/[.08]">
          <Parte titulo="Por venda" valor={comissao.porVenda} detalhe={comissao.vendas.length ? plural(comissao.vendas.length, 'venda', 'vendas') : 'nenhuma venda ainda'} />
          <Parte titulo="Por meta batida" valor={comissao.porMeta} detalhe={comissao.metas.length ? plural(comissao.metas.length, 'meta batida', 'metas batidas') : 'nenhuma meta batida'} />
          {premios.length > 0 && (
            <Parte titulo="Prêmio da equipe" valor={comissao.porPremio} detalhe={`Sua parte de ${fmtBRL(premioInteiro / 100)}`} />
          )}
          {comissao.descontoTotal > 0 && (
            <Parte titulo="Descontos" valor={-comissao.descontoTotal} detalhe={descontosTexto(comissao.descontos)} />
          )}
        </ul>
      </section>
      <section className="min-w-0" aria-labelledby="inicio-comissao-de-onde">
        <h2 id="inicio-comissao-de-onde" className={cn(TITULO, 'flex min-h-9 items-center')}>De onde vem</h2>
        {linhas.length === 0 ? (
          <p className="mt-1 text-[15px] text-muted-foreground">Nenhuma venda sua com comissão em {nomeMes} ainda.</p>
        ) : (
          <table className="mt-1 w-full border-collapse text-[15px]">
            <thead className="sr-only">
              <tr><th scope="col">Origem</th><th scope="col">Regras</th><th scope="col">Comissão</th></tr>
            </thead>
            <tbody>
              {mostradas.map((l) => (
                <tr key={l.chave} className="border-t border-border first:border-t-0">
                  <td className="py-2.5 pr-3">
                    <span className="block leading-5 font-medium">{l.titulo}</span>
                    <span className="block text-[13px] leading-[18px] text-muted-foreground">{l.sub}</span>
                  </td>
                  <td className="hidden py-2.5 pr-3 text-[13px] text-muted-foreground @2xl:table-cell">{l.regras}</td>
                  <td className={cn('py-2.5 text-right font-semibold whitespace-nowrap tabular-nums', l.valor < 0 && 'text-grave-texto')}>{reaisDe(l.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {resto > 0 && <p className={cn(NOTA, 'mt-1')}>E mais {plural(resto, 'linha', 'linhas')} neste mês.</p>}
      </section>
    </div>
  );
}
