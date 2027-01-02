// A página da Comunidade na Loja da STRONIX Gestão (Johnny, 24/12/2026): a chave,
// a meta e o prêmio deste mês e do próximo, o total até agora e quem está sem o
// nome no app. Quem escreve a meta é o gestor. O aluno só vê o resultado no app.
import { useId, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { AppLink, LeadLink } from '../../components/nav/AppLink.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useResumoDaComunidade } from '../../hooks/useComunidade.js';
import { usePaginas } from '../../hooks/usePaginas.js';
import { nomeDoMes, PREMIO_MAX, problemaDaMeta, somarMes } from '../../lib/comunidade/config.js';
import { MOTIVO_SEM_NOME } from '../../lib/comunidade/contas.js';
import { salvarMeta } from '../../lib/comunidadeWrites.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { cn } from '../../lib/utils.js';
import { CAMPO, TITULO_DO_BLOCO } from '../crm/aparencia.js';
import { Dica, Erro, Quadro, Rotulado, TelaDoCrm } from '../crm/pecas.jsx';
import { NOME } from '../financeiro/aparencia.js';
import { Aviso } from '../financeiro/pecas.jsx';
import { VOLTAR } from '../professores/aparencia.js';
import { Paginas } from '../professores/pecas.jsx';
import { ChaveDaComunidade } from './ChaveDaComunidade.jsx';

const numero = (n) => Number(n || 0).toLocaleString('pt-BR');
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const lerAlvo = (t) => (/^\d+$/.test(t.replace(/[.\s]/g, '')) ? Number(t.replace(/[.\s]/g, '')) : Number.NaN);
const MOTIVO = { [MOTIVO_SEM_NOME.PEDIU]: 'Pediu para não aparecer', [MOTIVO_SEM_NOME.MENOR]: 'Menor de 18, sem a autorização do responsável' };

export function ComunidadePagina({ db, appUser, config, gestor, vitrineHref }) {
  const { dados, erro, reler } = useResumoDaComunidade();
  const mes = dados?.mes ?? hojeEmBrasilia().slice(0, 7);
  const proximo = somarMes(mes, 1);
  const comum = { db, appUser, gestor, sugerida: dados?.sugerida ?? null };
  return (
    <TelaDoCrm
      titulo="Comunidade" nota="Todos os alunos somam treinos para a mesma meta do mês. Conta um treino por dia, pela catraca."
      voltar={<AppLink to={vitrineHref} className={cn(VOLTAR, '-mb-3')}><ChevronLeft className="size-4" aria-hidden="true" />Loja</AppLink>}
      acao={config.pronta && !config.erro && (gestor ? <ChaveDaComunidade db={db} appUser={appUser} ligada={config.ligada} /> : <span className="text-[14px] font-medium text-muted-foreground">{config.ligada ? 'Ligada' : 'Desligada'}</span>)}
    >
      <Erro>{config.erro && 'Não deu para ler se a Comunidade está ligada. Recarregue a página.'}</Erro>
      {erro && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-[15px] text-grave-texto">
          Não deu para ler os treinos do mês. <Button type="button" variant="secondary" onClick={reler}>Tentar de novo</Button>
        </div>
      )}
      {config.pronta && (
        <div className="grid items-start gap-3 @3xl:grid-cols-2">
          <MetaDoMes {...comum} mes={mes} escrita={config.metas[mes]} total={dados?.total ?? null} />
          <MetaDoMes {...comum} mes={proximo} escrita={config.metas[proximo]} />
        </div>
      )}
      {!dados && !erro && <Aviso>Lendo os treinos do mês…</Aviso>}
      {dados && (
        <div className="grid items-start gap-x-12 gap-y-8 @3xl:grid-cols-2">
          <section aria-labelledby="com-meses">
            <h2 id="com-meses" className={TITULO_DO_BLOCO}>Meses anteriores</h2>
            {dados.meses.length === 0
              ? <p className="mt-2 text-[15px] text-muted-foreground">Ainda não há um mês inteiro de catraca.</p>
              : (
                <ul className="mt-1">
                  {[...dados.meses].reverse().map((m) => (
                    <li key={m.mes} className="flex justify-between gap-3 border-b border-border py-2.5 text-[15px] last:border-b-0">
                      <span>{maiuscula(nomeDoMes(m.mes))} de {m.mes.slice(0, 4)}</span>
                      <span className="font-semibold tabular-nums">{numero(m.total)} treinos</span>
                    </li>
                  ))}
                </ul>
              )}
          </section>
          <SemNome lista={dados.semNome} />
        </div>
      )}
    </TelaDoCrm>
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

  const esteMes = total !== undefined;
  const parte = total != null && valendo > 0 ? Math.min(100, (total / valendo) * 100) : 0;
  return (
    <Quadro aria-label={`Meta de ${nome}`} className="p-5">
      <h2 className={TITULO_DO_BLOCO}>{maiuscula(nome)}</h2>
      {total != null ? (
        <>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <strong className="text-[34px] leading-10 font-bold tracking-tight tabular-nums">{numero(total)}</strong>
            <span className="text-[15px] text-muted-foreground">{valendo ? `de ${numero(valendo)} treinos` : 'treinos'}</span>
          </p>
          <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-foreground/[.08]"><i className="block h-full rounded-full bg-marca" style={{ width: `${parte}%` }} /></div>
        </>
      ) : <p className="mt-1 text-[14px] text-muted-foreground">{esteMes ? 'O total aparece quando os treinos do mês forem lidos.' : 'O próximo mês. Dá para deixar pronto.'}</p>}
      <form onSubmit={salvar} noValidate className="mt-5 flex flex-col gap-4">
        <Rotulado rotulo="Meta de treinos" htmlFor={`${id}-alvo`} notaId={`${id}-ajuda`} nota={sugerida ? `Em branco, vale a sugestão: ${numero(sugerida)}.` : 'Escreva quantos treinos a academia quer somar no mês.'} dica={sugerida ? 'A sugestão é um pouco acima do melhor dos três últimos meses.' : null}>
          <Input
            id={`${id}-alvo`} inputMode="numeric" autoComplete="off" readOnly={!gestor} value={alvo} onChange={(e) => mudar('alvo', e.target.value)}
            placeholder={sugerida ? numero(sugerida) : 'Ex.: 4.000'} aria-invalid={erro?.campo === 'alvo' || undefined} aria-describedby={`${id}-ajuda`} className={CAMPO}
          />
        </Rotulado>
        <Rotulado rotulo="Prêmio para todos, se quiser" htmlFor={`${id}-premio`}>
          <Input
            id={`${id}-premio`} autoComplete="off" readOnly={!gestor} maxLength={PREMIO_MAX} value={premio} onChange={(e) => mudar('premio', e.target.value)}
            placeholder="Ex.: Um sábado de aulão e café da manhã" aria-invalid={erro?.campo === 'premio' || undefined} className={CAMPO}
          />
        </Rotulado>
        <Erro>{erro?.texto}</Erro>
        {gestor && <Button type="submit" size="lg" variant={rascunho ? 'default' : 'outline'} className="self-start" aria-disabled={gravando || undefined}>{gravando ? 'Salvando…' : `Salvar a meta de ${nome}`}</Button>}
      </form>
    </Quadro>
  );
}

function SemNome({ lista }) {
  const { visiveis, listaRef, pe } = usePaginas(lista);
  return (
    <section aria-labelledby="com-sem-nome">
      <h2 id="com-sem-nome" className={cn(TITULO_DO_BLOCO, 'flex items-center gap-0.5')}>Sem nome e foto no app<Dica sobre="Sem nome e foto no app">Os treinos deles somam na meta. Para mudar, abra a ficha e use Mais ações.</Dica></h2>
      {lista.length === 0
        ? <p className="mt-2 text-[15px] text-muted-foreground">Todos os alunos aparecem com o nome e a foto do cadastro.</p>
        : (
          <>
            <ul ref={listaRef} className="mt-1 scroll-mt-20">
              {visiveis.map((a) => (
                <li key={a.id} className="border-b border-border py-2 text-[15px] leading-5 last:border-b-0">
                  <LeadLink leadId={a.id} className={NOME}>{a.nome}</LeadLink>
                  <span className="block text-[13px] leading-[18px] text-muted-foreground">{MOTIVO[a.motivo]}</span>
                </li>
              ))}
            </ul>
            <Paginas {...pe} />
          </>
        )}
    </section>
  );
}
