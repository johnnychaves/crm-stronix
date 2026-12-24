// A página da Comunidade na Loja da STRONIX Gestão (Johnny, 24/12/2026): a chave,
// a meta e o prêmio deste mês e do próximo, o total até agora e quem está sem o
// nome no app. Quem escreve a meta é o gestor. O aluno só vê o resultado no app.
import { useId, useState } from 'react';
import { ArrowLeft, Users } from 'lucide-react';
import { SettingsPanel } from '../../components/ui/SettingsCard.jsx';
import { AppLink, LeadLink } from '../../components/nav/AppLink.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useResumoDaComunidade } from '../../hooks/useComunidade.js';
import { nomeDoMes, PREMIO_MAX, problemaDaMeta, somarMes } from '../../lib/comunidade/config.js';
import { MOTIVO_SEM_NOME } from '../../lib/comunidade/contas.js';
import { salvarMeta } from '../../lib/comunidadeWrites.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { cn } from '../../lib/utils.js';
import { BOTAO_CHEIO, BOTAO_PEQUENO } from '../financeiro/estilos.js';
import { ChaveDaComunidade } from './ChaveDaComunidade.jsx';

const numero = (n) => Number(n || 0).toLocaleString('pt-BR');
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const lerAlvo = (t) => (/^\d+$/.test(t.replace(/[.\s]/g, '')) ? Number(t.replace(/[.\s]/g, '')) : Number.NaN);
const CAMPO = 'h-10 w-full rounded-xl border border-border bg-background px-3 text-[14px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:anel-foco read-only:opacity-70 dark:bg-white/[0.03]';
const MOTIVO = { [MOTIVO_SEM_NOME.PEDIU]: 'Pediu para não aparecer', [MOTIVO_SEM_NOME.MENOR]: 'Menor de 18, sem a autorização do responsável' };

export function ComunidadePagina({ db, appUser, config, gestor, vitrineHref }) {
  const { dados, erro, reler } = useResumoDaComunidade();
  const mes = dados?.mes ?? hojeEmBrasilia().slice(0, 7);
  const proximo = somarMes(mes, 1);
  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-5 pb-10">
      <AppLink to={vitrineHref} className="inline-flex w-fit items-center gap-1.5 rounded-md text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:anel-foco">
        <ArrowLeft className="size-4" aria-hidden="true" /> Loja
      </AppLink>

      <section aria-labelledby="comunidade-titulo" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-card">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><Users size={24} aria-hidden="true" /></span>
          <div className="min-w-[280px] max-w-[640px] flex-1">
            <h2 id="comunidade-titulo" className="font-display text-2xl font-bold leading-tight tracking-tight">Comunidade</h2>
            <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">Todos os alunos somam treinos para a mesma meta do mês, e quem mais veio aparece no ranking do app. Conta um treino por dia, pela catraca.</p>
          </div>
          {config.pronta && !config.erro && (
            <div className="ml-auto">
              {gestor ? <ChaveDaComunidade db={db} appUser={appUser} ligada={config.ligada} /> : <span className="text-[13px] font-semibold text-muted-foreground">{config.ligada ? 'Ligada' : 'Desligada'}</span>}
            </div>
          )}
        </div>
        {config.erro && <p role="alert" className="text-[13px] font-medium text-rose-700 dark:text-rose-300">Não deu para ler se a Comunidade está ligada. Recarregue a página.</p>}
      </section>

      {erro && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] text-rose-700 dark:text-rose-300">
          Não deu para ler os treinos do mês. <button type="button" onClick={reler} className={BOTAO_PEQUENO}>Tentar de novo</button>
        </p>
      )}

      {config.pronta && (
        <div className="grid gap-5 lg:grid-cols-2">
          <MetaDoMes db={db} appUser={appUser} gestor={gestor} mes={mes} escrita={config.metas[mes]} sugerida={dados?.sugerida ?? null} total={dados?.total ?? null} />
          <MetaDoMes db={db} appUser={appUser} gestor={gestor} mes={proximo} escrita={config.metas[proximo]} sugerida={dados?.sugerida ?? null} />
        </div>
      )}

      {dados && (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <SettingsPanel title="Meses anteriores" hint="Treinos da academia inteira, um por aluno por dia." padded>
            {dados.meses.length === 0
              ? <p className="text-[13.5px] text-muted-foreground">Ainda não há um mês inteiro de catraca.</p>
              : (
                <ul className="m-0 flex list-none flex-col p-0">
                  {[...dados.meses].reverse().map((m) => (
                    <li key={m.mes} className="flex justify-between gap-3 border-t border-border py-2.5 text-[13.5px] first:border-t-0">
                      <span>{maiuscula(nomeDoMes(m.mes))} de {m.mes.slice(0, 4)}</span>
                      <strong className="font-semibold tabular-nums">{numero(m.total)} treinos</strong>
                    </li>
                  ))}
                </ul>
              )}
          </SettingsPanel>
          <SemNome lista={dados.semNome} />
        </div>
      )}
    </div>
  );
}

// A meta de um mês: o número e o prêmio que todos ganham. Sem nada escrito, o app
// usa a sugestão, que sai dos três últimos meses.
function MetaDoMes({ db, appUser, gestor, mes, escrita, sugerida, total }) {
  const toast = useToast();
  const id = useId();
  const [rascunho, setRascunho] = useState(null); // null enquanto ninguém mexe
  const [erro, setErro] = useState(null);
  const [gravando, setGravando] = useState(false);
  const nome = nomeDoMes(mes);
  const alvo = rascunho?.alvo ?? (escrita?.alvo != null ? numero(escrita.alvo) : '');
  const premio = rascunho?.premio ?? escrita?.premio ?? '';
  const mudar = (campo, v) => { setErro(null); setRascunho({ alvo, premio, [campo]: v }); };
  const valendo = escrita?.alvo ?? sugerida;

  async function salvar(e) {
    e.preventDefault();
    if (gravando || !gestor) return;
    // Em branco, vale a sugestão que está escrita no campo.
    const n = alvo.trim() === '' && sugerida ? sugerida : lerAlvo(alvo);
    const problema = problemaDaMeta({ alvo: n, premio });
    if (problema) { setErro(problema); return; }
    setGravando(true);
    try {
      await salvarMeta({ db, mes, alvo: n, premio, appUser });
      setRascunho(null);
      toast.success(`Meta de ${nome} salva.`);
    } catch (err) {
      console.error('salvarMeta', err);
      setErro({ campo: null, texto: 'Não deu para salvar. Tente de novo.' });
    } finally {
      setGravando(false);
    }
  }

  return (
    <SettingsPanel title={maiuscula(nome)} hint={total == null ? 'O próximo mês. Dá para deixar pronto.' : 'Este mês, até agora.'} padded>
      {total != null && (
        <div className="mb-5">
          <p className="m-0 flex flex-wrap items-baseline gap-x-2">
            <strong className="font-display text-[34px] font-bold leading-none tracking-tight tabular-nums">{numero(total)}</strong>
            <span className="text-[13.5px] text-muted-foreground">{valendo ? `de ${numero(valendo)} treinos` : 'treinos'}</span>
          </p>
          {valendo > 0 && (
            <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (total / valendo) * 100)}%` }} />
            </div>
          )}
        </div>
      )}
      <form onSubmit={salvar} noValidate className="flex flex-col gap-4">
        <div>
          <label htmlFor={`${id}-alvo`} className="mb-1.5 block text-[13px] font-semibold">Meta de treinos</label>
          <input
            id={`${id}-alvo`} inputMode="numeric" autoComplete="off" readOnly={!gestor} value={alvo} onChange={(e) => mudar('alvo', e.target.value)}
            placeholder={sugerida ? numero(sugerida) : 'Ex.: 4.000'} aria-invalid={erro?.campo === 'alvo' || undefined} aria-describedby={`${id}-ajuda`} className={CAMPO}
          />
          <p id={`${id}-ajuda`} className="mt-1.5 text-[12.5px] text-muted-foreground">
            {sugerida ? `Sugestão: ${numero(sugerida)}, um pouco acima do melhor dos três últimos meses. Em branco, vale ela.` : 'Escreva quantos treinos a academia quer somar no mês.'}
          </p>
        </div>
        <div>
          <label htmlFor={`${id}-premio`} className="mb-1.5 block text-[13px] font-semibold">Prêmio para todos (opcional)</label>
          <input
            id={`${id}-premio`} autoComplete="off" readOnly={!gestor} maxLength={PREMIO_MAX} value={premio} onChange={(e) => mudar('premio', e.target.value)}
            placeholder="Ex.: Um sábado de aulão e café da manhã" aria-invalid={erro?.campo === 'premio' || undefined} className={CAMPO}
          />
        </div>
        {erro && <p role="alert" className="m-0 text-[13px] font-medium text-rose-700 dark:text-rose-300">{erro.texto}</p>}
        {gestor && (
          <button type="submit" aria-disabled={gravando || undefined} className={cn(BOTAO_CHEIO, 'w-fit')}>{gravando ? 'Salvando…' : `Salvar a meta de ${nome}`}</button>
        )}
      </form>
    </SettingsPanel>
  );
}

const MOSTRA = 8;
function SemNome({ lista }) {
  const [tudo, setTudo] = useState(false);
  const vistos = tudo ? lista : lista.slice(0, MOSTRA);
  return (
    <SettingsPanel title="Sem nome e foto no app" hint="Os treinos deles somam na meta. Para mudar, abra a ficha e use Mais ações." padded>
      {lista.length === 0
        ? <p className="text-[13.5px] text-muted-foreground">Todos os alunos aparecem com o nome e a foto do cadastro.</p>
        : (
          <ul className="m-0 flex list-none flex-col p-0">
            {vistos.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-border py-2.5 text-[13.5px] first:border-t-0">
                <LeadLink leadId={a.id} className="rounded font-semibold hover:underline focus-visible:anel-foco">{a.nome}</LeadLink>
                <span className="text-[12.5px] text-muted-foreground">{MOTIVO[a.motivo]}</span>
              </li>
            ))}
          </ul>
        )}
      {lista.length > MOSTRA && !tudo && <button type="button" onClick={() => setTudo(true)} className={cn(BOTAO_PEQUENO, 'mt-3')}>Mostrar os outros {lista.length - MOSTRA}</button>}
    </SettingsPanel>
  );
}
