import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fromDateInputValue, toDateInputValue } from '../../lib/dates.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { usePaginas } from '../../hooks/usePaginas.js';
import { FOCO, NOTA } from '../financeiro/aparencia.js';
import { Foto, Selo, Vazio } from '../financeiro/pecas.jsx';
import { NotaDoPeriodo, Quadro, TituloDoQuadro } from './PerfilNumeros.jsx';
import { pedacoTexto } from './criterios.js';
import { Paginas } from './pecas.jsx';

// A aba Aderência do perfil: a nota do ano com cada semestre e, embaixo, as
// semanas agrupadas por semestre, da mais nova para a mais antiga, com a taxa,
// quantos vieram uma vez e quantos não vieram. A semana abre com os nomes de
// quem chamar. Antes da primeira importação, "Sem dados ainda".
const ddmm = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
const sextaDe = (iso) => {
  const d = fromDateInputValue(iso);
  return ddmm(toDateInputValue(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 4)));
};
function SeloDaFaixa({ taxa, min, max }) {
  if (taxa == null) return null;
  if (taxa < min) return <Selo tom="aberto">Abaixo da meta</Selo>;
  return <Selo tom="bom">{taxa > max ? 'Acima da meta' : 'Dentro da meta'}</Selo>;
}

function Pessoas({ titulo, ids, leadsById }) {
  const { visiveis, listaRef, pe } = usePaginas(ids);
  return (
    <div ref={listaRef} className="min-w-0 scroll-mt-4">
      <h5 className="text-[14px] font-semibold">{titulo}</h5>
      <ul className="mt-1.5">
        {ids.length === 0 ? <li className={NOTA}>Ninguém</li> : visiveis.map((id) => {
          const lead = leadsById.get(id);
          const nome = String(lead?.name || 'Aluno').trim();
          return (
            <li key={id} className="flex items-center gap-2.5 py-1 pointer-coarse:min-h-11">
              <Foto lead={lead} nome={nome} className="size-7" />
              <LeadLink leadId={id} className={cn('min-w-0 truncate rounded text-[14px] font-medium hover:underline', FOCO)}>{nome}</LeadLink>
            </li>
          );
        })}
      </ul>
      <Paginas {...pe} />
    </div>
  );
}

function Semana({ linha: l, aberto, onAbrir, barra, faixaMin, faixaMax, leadsById }) {
  const poucas = barra > 2 ? `com menos de ${barra}` : 'com 1 presença';
  return (
    <li className="border-b border-border last:border-b-0">
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-2 rounded-2xl px-2 py-3 text-[14px] tabular-nums transition-colors hover:bg-foreground/[.04] motion-reduce:transition-none @3xl:grid-cols-[130px_110px_minmax(120px,1fr)_auto_auto]">
        <span className="text-[15px] font-medium">{ddmm(l.semana)} a {sextaDe(l.semana)}</span>
        <span className="text-right @3xl:text-left"><b className="text-[17px] font-semibold">{l.taxa == null ? '–' : `${l.taxa}%`}</b> <span className="text-[13px] text-muted-foreground">{l.aderentes} de {l.contam}</span></span>
        <span role="img" aria-label={faixaMin != null ? `${l.taxa ?? 0}%, meta de ${faixaMin}% a ${faixaMax}%` : `${l.taxa ?? 0}%`} data-assunto="laranja" className="relative order-4 col-span-3 h-2 overflow-hidden rounded-full bg-foreground/[.08] @3xl:order-none @3xl:col-span-1">
          <span className="block h-full rounded-full bg-assunto" style={{ width: `${Math.min(100, l.taxa ?? 0)}%` }} />
          {faixaMin != null && <span className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `${faixaMin}%` }} />}
        </span>
        <span className="order-5 col-span-3 text-muted-foreground @3xl:order-none @3xl:col-span-1"><b className="font-semibold text-foreground">{l.umaPresenca}</b> {poucas}, <b className="font-semibold text-foreground">{l.nenhuma}</b> sem nenhuma</span>
        {/* A linha inteira é o alvo do toque. */}
        <button type="button" aria-expanded={aberto} aria-label={`${aberto ? 'Esconder nomes' : 'Ver quem chamar'}, semana de ${ddmm(l.semana)}`} onClick={onAbrir} className={cn('order-3 inline-flex size-6 items-center justify-center rounded-full after:absolute after:inset-0 after:rounded-2xl @3xl:order-none', FOCO)}>
          <ChevronDown aria-hidden="true" className={cn('size-4 text-muted-foreground transition-transform motion-reduce:transition-none', aberto && 'rotate-180')} />
        </button>
      </div>
      {aberto && (
        <div className="grid gap-x-10 gap-y-4 px-2 pt-1 pb-4 @2xl:grid-cols-2">
          <Pessoas titulo={barra > 2 ? `Vieram menos de ${barra} vezes` : 'Vieram 1 vez'} ids={l.umaIds} leadsById={leadsById} />
          <Pessoas titulo="Não vieram" ids={l.nenhumaIds} leadsById={leadsById} />
        </div>
      )}
    </li>
  );
}

export function AderenciaTab({ linhas, resumo, barra, meta, faixaMax, semestral = false, leadsById, professorLogado, primeiroNome }) {
  const [aberta, setAberta] = useState(null);
  // A meta é a do nível de agora; sem nível ou com a meta em branco, a aba
  // não mostra meta.
  const faixaMin = meta;

  if (!linhas.length) {
    return (
      <Vazio titulo="Sem dados ainda.">
        {professorLogado ? 'A sua turma' : `A turma de ${primeiroNome}`} ainda não tem presença registrada neste período. As presenças chegam pela catraca ou pelo relatório importado da Next Fit.
      </Vazio>
    );
  }

  const fechados = resumo.semestres.filter((s) => s.fechado && s.taxa != null).length;
  // No semestral com o período aberto, o número é a taxa até agora, como no placar.
  const numero = semestral && resumo.nota == null ? resumo.taxa : resumo.nota;
  const andamento = semestral && resumo.nota == null && resumo.emAndamento;
  // Um grupo por pedaço do período, do mais novo para o mais antigo, e no fim
  // as semanas fora de qualquer pedaço (o dezembro), que não entram na conta.
  const noPedaco = (l, p) => { const d = fromDateInputValue(l.semana); return d >= p.inicio && d < p.fim; };
  const grupos = [...resumo.semestres].reverse().map((p) => ({ g: pedacoTexto(p), ls: linhas.filter((l) => noPedaco(l, p)) }));
  grupos.push({ g: 'Fora da conta, dezembro', ls: linhas.filter((l) => !resumo.semestres.some((p) => noPedaco(l, p))) });
  const gruposComSemana = grupos.filter((x) => x.ls.length);
  const somaDoGrupo = (ls) => ls.reduce((a, l) => ({ contam: a.contam + l.contam, aderentes: a.aderentes + l.aderentes, uma: a.uma + l.umaPresenca, zero: a.zero + l.nenhuma }), { contam: 0, aderentes: 0, uma: 0, zero: 0 });

  return (
    <div className="flex flex-col gap-4">
      <NotaDoPeriodo
        rotulo={semestral ? 'Aderência do período' : 'Aderência do ano'}
        selo={faixaMin != null && <SeloDaFaixa taxa={numero} min={faixaMin} max={faixaMax} />}
        valor={numero == null ? null : `${numero}%`}
        vazio={semestral ? 'Sem dados no período' : 'Sem semestre fechado'}
        extra={andamento && 'em andamento'}
        frase={(
          <>
            {semestral
              ? (resumo.nota == null ? 'A nota sai quando o período fechar.' : 'Soma das semanas do período.')
              : fechados === 2 ? 'Média dos dois semestres.' : fechados === 1 ? 'Só um semestre fechou, então a nota do ano é a dele.' : 'A nota do ano sai quando o primeiro semestre fechar.'} Dezembro fica fora.{faixaMin != null && ` Meta: ${faixaMin}% a ${faixaMax}%, do nível de agora.`}
          </>
        )}
        partes={resumo.semestres.map((s, i) => ({
          id: i,
          nome: `${pedacoTexto(s)}${!s.fechado && s.taxa != null ? ', em andamento' : ''}`,
          valor: s.taxa == null ? '–' : `${s.taxa}%`,
          sub: `${s.aderentes} de ${s.contam} aluno-semanas`,
        }))}
      />

      <Quadro id="ader-semanas" className="px-3">
        <div className="px-2">
          <TituloDoQuadro id="ader-semanas">Semanas com {barra} ou mais {barra === 1 ? 'presença' : 'presenças'}</TituloDoQuadro>
          <p className={cn('mt-1 max-w-[70ch]', NOTA)}>De segunda a sexta. Ficam fora a semana de trancamento e a primeira semana do contrato.</p>
        </div>
        {gruposComSemana.map(({ g, ls }) => {
          const t = somaDoGrupo(ls);
          const taxa = t.contam ? Math.round((t.aderentes / t.contam) * 100) : null;
          return (
            <div key={g} className="mt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-border px-2 pb-2">
                <h4 className="text-[15px] font-semibold">{g}</h4>
                <span className={cn(NOTA, 'tabular-nums')}>{taxa == null ? '' : `${taxa}% aderentes, ${t.aderentes} de ${t.contam} aluno-semanas. `}{t.uma} {barra > 2 ? `com menos de ${barra}` : 'com 1 presença'} e {t.zero} sem nenhuma.</span>
              </div>
              <ul>
                {ls.map((l) => (
                  <Semana key={l.semana} linha={l} aberto={aberta === l.semana} onAbrir={() => setAberta(aberta === l.semana ? null : l.semana)} barra={barra} faixaMin={faixaMin} faixaMax={faixaMax} leadsById={leadsById} />
                ))}
              </ul>
            </div>
          );
        })}
      </Quadro>

      <p className={NOTA}>
        {professorLogado
          ? 'As presenças vêm da catraca ou do relatório importado da Next Fit. O aluno sem ligação com a catraca aparece como se não tivesse vindo.'
          : `As presenças vêm da catraca ou do relatório importado da Next Fit, com a carteira de ${primeiroNome} no cadastro. O aluno sem ligação com a catraca aparece como se não tivesse vindo.`}
      </p>
    </div>
  );
}
