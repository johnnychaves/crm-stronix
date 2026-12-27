// As partes do Início (spec 2026-11-29-inicio; mockup proposta A · Painel, card
// "Faixa escura"): o card escuro com os três números, as metas em anéis, o
// bloco "Sua turma hoje" do professor, as notificações do sino e a prévia da
// comissão do consultor (spec 2026-11-29-comissoes, seção 3). Só desenho:
// os números chegam prontos da InicioView. Os efeitos (inicio-sobe,
// inicio-desliza, metas-desenha, metas-enche e metas-brilho) moram no
// index.css e param com o movimento reduzido.
import { cn } from '@/lib/utils';
import { useContagem } from '../../hooks/useContagem.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { AvisoLinha, AvisoPilha } from '../../components/notificacoes/AvisosPartes.jsx';
import { Anel } from '../settings/metas/metasGraficos.jsx';
import { COR_BATIDA, COR_DA_META, pctTexto } from '../settings/metas/metasVisual.js';
import { emptyBellText } from '../../lib/notifications.js';
import { fmtBRL } from '../../lib/format.js';
import { TIPOS_VENDA, formaDoPremioTexto, metaDaLinhaTexto, parteDaEquipeTexto, regraDaLinhaDeMetaTexto } from '../../lib/comissoes/regras.js';
import { descontoTexto } from '../../lib/comissoes/fechamento.js';

// Tons mais claros que o 300: o canto do card fica azul (o centro do gradiente)
// e o 300 não chegava a 4,5:1 ali.
const TOM_DA_VARIACAO = { up: 'text-emerald-200', down: 'text-rose-200', flat: 'text-white/80' };
const LINK = 'rounded text-[13px] font-semibold text-brand-700 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300';

// A linha dos últimos 6 meses, que se desenha.
function Tendencia({ serie, fmt }) {
  const w = 150;
  const h = 34;
  const vals = serie.map((s) => s.valor);
  const mn = Math.min(...vals);
  const mx = Math.max(...vals);
  const X = (i) => (i / (vals.length - 1)) * (w - 6) + 3;
  const Y = (v) => (mx === mn ? h / 2 : h - 4 - ((v - mn) / (mx - mn)) * (h - 10));
  const ultimo = vals.length - 1;
  return (
    <>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="mt-2 block max-w-full">
        <polyline points={vals.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} pathLength={1} fill="none" stroke="#8FB0FF" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="metas-desenha" />
        <circle cx={X(ultimo)} cy={Y(vals[ultimo])} r={3.5} fill="#fff" stroke="#8FB0FF" strokeWidth={2} />
      </svg>
      <span className="sr-only">Últimos 6 meses: {vals.map(fmt).join(', ')}.</span>
    </>
  );
}

// Um número do card: o rótulo, o valor contando, a variação e a linha (ou,
// nos números de hoje, o detalhe).
function Numero({ n }) {
  const contado = useContagem(n.valor ?? 0);
  return (
    <div className="min-w-0 rounded-2xl border border-white/12 bg-white/[0.08] px-[18px] py-4">
      <p className="text-[12.5px] font-semibold text-white/85">{n.titulo}</p>
      <p className="num mt-2 font-display text-[30px] font-bold leading-none tracking-[-0.02em] sm:text-[34px]">
        {n.valor == null ? <><span aria-hidden="true">—</span><span className="sr-only">sem número</span></> : (
          <>
            <span aria-hidden="true">{n.fmt(contado)}</span>
            <span className="sr-only">{n.fmt(n.valor)}</span>
          </>
        )}
      </p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 text-[12.5px]">
        {n.variacao && <span className={cn('font-semibold', TOM_DA_VARIACAO[n.variacao.tom])}>{n.variacao.texto}</span>}
        {n.lado && <span className="text-white/85">{n.lado}</span>}
        {n.detalhe && <span className="text-white/85">{n.detalhe}</span>}
      </p>
      {n.serie && n.serie.length > 1 && <Tendencia serie={n.serie} fmt={n.fmt} />}
    </div>
  );
}

export function InicioCard({ saudacao, subtitulo, numeros }) {
  return (
    <section
      aria-labelledby="inicio-titulo"
      className="inicio-sobe relative overflow-hidden rounded-[22px] bg-[radial-gradient(120%_140%_at_90%_0%,#2B59FF_0%,#1C3FC4_35%,#0E1A40_78%)] px-6 py-6 text-white md:px-[30px]"
    >
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(40%_70%_at_10%_120%,rgba(255,106,43,.38),transparent_70%)]" />
      <div className="relative">
        <h1 id="inicio-titulo" className="font-display text-[24px] font-bold leading-tight md:text-[26px]">{saudacao}</h1>
        <p className="mt-1.5 text-[13.5px] font-medium text-white/70">{subtitulo}</p>
        <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
          {numeros.map((n) => <Numero key={n.titulo} n={n} />)}
        </div>
      </div>
    </section>
  );
}

const BLOCO = 'inicio-sobe rounded-[20px] border border-border bg-card px-[22px] py-5 shadow-card';

function Cabecalho({ titulo, link }) {
  return (
    <div className="mb-3.5 flex items-center justify-between gap-3">
      <h2 className="font-display text-[16px] font-bold">{titulo}</h2>
      {link && <AppLink to={link.href} className={LINK}>{link.texto}</AppLink>}
    </div>
  );
}

// As metas do mês em anéis. `metas` é [{ id, nome, tipo, pct, batida, bateu,
// cor, texto }]: `texto` é o do nível, na meta com mais de um nível. `estado`
// ('lendo', 'erro' ou 'pronto') troca o vazio enquanto as metas não chegaram:
// "Nenhuma meta" ali mandaria montar o que já existe. `aviso` é a nota da meta
// que o perfil não vê.
export function InicioMetas({ titulo, metas, link, vazio, estado = 'pronto', aviso = null }) {
  return (
    <section className={BLOCO} style={{ animationDelay: '.25s' }}>
      <Cabecalho titulo={titulo} link={link} />
      {estado === 'erro' ? (
        <p role="alert" className="text-[13.5px] text-rose-700 dark:text-rose-300">Não deu para ler as metas. Recarregue a página.</p>
      ) : estado === 'lendo' ? (
        <p className="text-[13.5px] text-muted-foreground">Lendo as metas…</p>
      ) : metas.length === 0 ? (
        <p className="text-[13.5px] text-muted-foreground">{vazio}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
          {metas.map((m) => (
            <li
              key={m.id}
              className={cn(
                'relative flex flex-col items-center gap-2 overflow-hidden rounded-2xl bg-page px-2.5 py-3.5 text-center',
                m.batida && 'metas-brilho bg-emerald-500/[0.08]'
              )}
            >
              <Anel pct={m.pct} cor={m.cor || (m.batida ? COR_BATIDA : COR_DA_META[m.tipo])} size={62} stroke={7}>
                <span className="num font-display text-[14px] font-bold">{pctTexto(m.pct)}</span>
              </Anel>
              <span className="text-[13.5px] font-semibold">{m.nome}</span>
              <span className={cn('text-[12px]', m.batida || (m.texto && m.bateu) ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-slate-600 dark:text-muted-foreground')}>
                {m.texto || (m.batida ? 'Batida' : `Faltam ${Math.max(0, 100 - Math.floor(m.pct * 100))}%`)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {aviso && <p className="mt-3 text-[12.5px] text-muted-foreground">{aviso}</p>}
    </section>
  );
}

// O bloco do professor no lugar das metas.
export function InicioTurma({ texto, link }) {
  return (
    <section className={BLOCO} style={{ animationDelay: '.25s' }}>
      <Cabecalho titulo="Sua turma hoje" link={link} />
      <p className="text-[13.5px] text-muted-foreground">{texto}</p>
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
    <section className={BLOCO} style={{ animationDelay: '.35s' }} aria-labelledby="inicio-avisos">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="inicio-avisos" tabIndex={-1} className="flex items-center gap-2 rounded font-display text-[16px] font-bold outline-none">
          Notificações
          {unreadCount > 0 && (
            <span className="num rounded-full bg-[#d92b22] px-2 py-0.5 font-sans text-[12px] font-bold text-white">
              {unreadCount}<span className="sr-only"> sem ler</span>
            </span>
          )}
        </h2>
        {unreadCount > 0 && (
          <button type="button" onClick={marcarTodas} className={LINK}>Marcar como lidas</button>
        )}
      </div>
      {avisos.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-muted-foreground">{emptyBellText(appUser)}</p>
      ) : (
        <ul className="-mx-3">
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
      {resto > 0 && <p className="mt-2 text-[12px] text-muted-foreground">Mais {resto} {resto === 1 ? 'aviso' : 'avisos'} no sino, no alto da tela.</p>}
    </section>
  );
}

// A prévia da comissão do consultor (mockup das Comissões, tela 2): o painel
// escuro com o total do mês até agora e as partes por venda, por meta e de
// descontos, e a lista "De onde vem", com as metas batidas primeiro, as vendas
// das mais novas para as mais antigas e os descontos no fim. `comissao` é a
// pessoa do calcularComissoes.
const LINHAS_DA_PREVIA = 8;
const reaisDe = (centavos) => (centavos < 0 ? `−${fmtBRL(-centavos / 100)}` : fmtBRL(centavos / 100));
const tipoDaVenda = (id) => TIPOS_VENDA.find((t) => t.id === id)?.label || 'Venda';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Uma parte da prévia numa linha, com o valor à direita: o painel é estreito, e
// dois cartões lado a lado quebravam o valor em duas linhas.
function Parte({ titulo, valor, detalhe, destaque = false }) {
  return (
    <div className={cn('flex items-center justify-between gap-3 rounded-[14px] border px-4 py-3', destaque ? 'border-amber-300/40 bg-amber-300/15' : 'border-white/12 bg-white/[0.08]')}>
      <div className="min-w-0">
        <p className="text-[12.5px] font-semibold text-white/70">{titulo}</p>
        <p className="text-[12.5px] text-white/75">{detalhe}</p>
      </div>
      <p className="num whitespace-nowrap font-display text-[20px] font-bold leading-none">{reaisDe(valor)}</p>
    </div>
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
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <section
        aria-labelledby="inicio-comissao"
        className="inicio-sobe relative overflow-hidden rounded-[22px] bg-[radial-gradient(120%_140%_at_90%_0%,#2B59FF_0%,#1C3FC4_35%,#0E1A40_78%)] px-6 py-6 text-white"
        style={{ animationDelay: '.3s' }}
      >
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(40%_70%_at_10%_120%,rgba(255,106,43,.38),transparent_70%)]" />
        <div className="relative">
          <h2 id="inicio-comissao" className="text-[13px] font-semibold text-white/70">Sua comissão de {nomeMes} · prévia</h2>
          <p className="num mt-2.5 font-display text-[40px] font-bold leading-none tracking-[-0.02em]">
            <span aria-hidden="true">{reaisDe(contado)}</span>
            <span className="sr-only">{reaisDe(comissao.total)}</span>
          </p>
          <p className="mt-2 text-[13px] text-white/85">{quandoAtualiza(naVenda, recebimento)} O valor final sai no fechamento do mês.</p>
          {semReceita && <p className="mt-1.5 text-[12.5px] text-white/85">Sem a meta de receita, que o seu perfil não vê.</p>}
          <div className="mt-4 flex flex-col gap-2.5">
            <Parte titulo="Por venda" valor={comissao.porVenda} detalhe={comissao.vendas.length ? plural(comissao.vendas.length, 'venda', 'vendas') : 'nenhuma venda ainda'} />
            <Parte titulo="Por meta batida" valor={comissao.porMeta} detalhe={comissao.metas.length ? plural(comissao.metas.length, 'meta batida', 'metas batidas') : 'nenhuma meta batida'} />
            {premios.length > 0 && (
              <Parte titulo="Prêmio da equipe" valor={comissao.porPremio} detalhe={`Sua parte de ${fmtBRL(premioInteiro / 100)}`} destaque />
            )}
            {comissao.descontoTotal > 0 && (
              <Parte titulo="Descontos" valor={-comissao.descontoTotal} detalhe={descontosTexto(comissao.descontos)} />
            )}
          </div>
        </div>
      </section>
      <section className={BLOCO} style={{ animationDelay: '.4s' }} aria-labelledby="inicio-comissao-de-onde">
        <h2 id="inicio-comissao-de-onde" className="mb-2 font-display text-[16px] font-bold">De onde vem</h2>
        {linhas.length === 0 ? (
          <p className="py-4 text-[13.5px] text-muted-foreground">Nenhuma venda sua com comissão em {nomeMes} ainda.</p>
        ) : (
          <table className="w-full border-collapse text-[13.5px]">
            <thead className="sr-only">
              <tr><th scope="col">Origem</th><th scope="col">Regras</th><th scope="col">Comissão</th></tr>
            </thead>
            <tbody>
              {mostradas.map((l) => (
                <tr key={l.chave} className="border-t border-border first:border-t-0">
                  <td className="py-2.5 pr-3">
                    <span className="block font-semibold text-foreground">{l.titulo}</span>
                    <span className="block text-[12.5px] text-muted-foreground">{l.sub}</span>
                  </td>
                  <td className="hidden py-2.5 pr-3 text-[12.5px] text-muted-foreground sm:table-cell">{l.regras}</td>
                  <td className={cn('num whitespace-nowrap py-2.5 text-right font-semibold', l.valor < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-foreground')}>{reaisDe(l.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {resto > 0 && <p className="mt-1 text-[12.5px] text-muted-foreground">E mais {plural(resto, 'linha', 'linhas')} neste mês.</p>}
      </section>
    </div>
  );
}
