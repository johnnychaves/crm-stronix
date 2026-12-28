// A presença na gaveta da aula, na STRONIX Gestão. A catraca deixa a lista
// pronta, e o professor ou a equipe confirma quem fez a aula (Johnny,
// 22/12/2026). As contas e a gravação moram no usePresencaDaAula.
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { useLeadSearch } from '../../../hooks/useLeadSearch.js';
import { usePresencaDaAula } from '../../../hooks/usePresencaDaAula.js';
import { alunosDaAula } from '../../../lib/agenda/presenca.js';
import { quandoFoi } from '../../../lib/agenda/textosDaAula.js';
import { searchPeople } from '../../../lib/globalSearch.js';
import { isClientLead } from '../../../lib/leads.js';
import { Achado, Alerta, CampoDeBusca, Pessoa, TituloDaParte } from './PartesDaAgenda.jsx';

const EXTRAS_MAX = 5;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const nomeDe = (r) => r.nome || 'Aluno';

const RESULTADO = {
  presente: ['Fez a aula', 'text-tranquilo-texto'],
  veio: ['Veio à academia, mas não fez a aula', 'text-atencao-texto'],
  faltou: ['Faltou', 'text-grave-texto'],
  // Quem entrou na aula depois de ela ser confirmada.
  marcada: ['A conferir', 'text-atencao-texto'],
};
const resultadoDe = (r) => RESULTADO[r.status === 'faltou' && r.veioNaAcademia ? 'veio' : r.status] || RESULTADO.faltou;

// Quem apareceu sem estar marcado. O contrato, o limite da semana e a vaga quem
// confere é o servidor, na hora de confirmar.
function PorNaAula({ db, foraDaBusca, onPor }) {
  const [busca, setBusca] = useState('');
  const { candidates, loading } = useLeadSearch({ db, query: busca, candidatePageSize: 60 });
  const achados = busca.trim() ? searchPeople(candidates, busca, { limit: 5, include: (l) => isClientLead(l) && !foraDaBusca.has(l.id) }).results : [];
  return (
    <div className="mt-4">
      <CampoDeBusca id="presenca-busca" rotulo="Alguém fez a aula sem estar marcado?" valor={busca} onMudar={setBusca} />
      {busca.trim() && (achados.length ? (
        <ul aria-label="Alunos encontrados" className="mt-2 rounded-[20px] bg-muted p-1.5">
          {achados.map(({ lead }) => <Achado key={lead.id} nome={lead.name || 'Aluno'} nota="Pôr na aula" onClick={() => { onPor({ leadId: lead.id, nome: lead.name ?? null }); setBusca(''); }} />)}
        </ul>
      ) : <p className="mt-2 text-[14px] text-muted-foreground">{loading ? 'Procurando…' : 'Nenhum cliente encontrado.'}</p>)}
    </div>
  );
}

function Chamada({ aula, db, onPronto, onVoltar }) {
  const { alunos, novos, lendo, hora, fez, alternar, porExtra, tirarExtra, total, faltas, semCatraca, gravando, erro, confirmar } = usePresencaDaAula({ aula, onPronto });
  const ninguem = alunos.length + novos.length === 0;
  return (
    <div inert={gravando || undefined}>
      <p className="mt-1 text-[14px] leading-5 text-muted-foreground">{lendo ? 'Lendo a catraca…' : 'Quem passou na catraca já vem marcado. Tire quem não fez a aula, mesmo que tenha vindo treinar outra coisa.'}</p>
      {semCatraca && <div className="mt-3"><Alerta>Não temos as passagens da catraca neste horário. Marque quem fez a aula.</Alerta></div>}
      <ul aria-label="Quem fez a aula" className="mt-1 divide-y">
        {alunos.map((r) => {
          const sim = fez(r);
          return (
            <Pessoa
              key={r.leadId} leadId={r.leadId} nome={nomeDe(r)} nota={hora(r) ? `Passou na catraca às ${hora(r)}${sim ? '' : ', mas não fez a aula'}` : lendo ? ' ' : semCatraca ? null : 'Não passou na catraca'}
              ao={(
                <Button variant="secondary" aria-pressed={sim} aria-label={`${nomeDe(r)} fez a aula`} onClick={() => alternar(r)} className={cn('min-w-[104px] pointer-coarse:h-11', sim ? 'bg-tranquilo text-white hover:bg-tranquilo/90' : 'text-muted-foreground')}>
                  {sim ? <><Check data-icon="inline-start" aria-hidden="true" />Fez a aula</> : 'Não fez'}
                </Button>
              )}
            />
          );
        })}
        {novos.map((e) => (
          <Pessoa key={e.leadId} leadId={e.leadId} nome={nomeDe(e)} nota="Entra na aula ao confirmar" ao={<Button variant="ghost" className="text-muted-foreground pointer-coarse:h-11" aria-label={`Tirar ${nomeDe(e)}`} onClick={() => tirarExtra(e)}><X data-icon="inline-start" aria-hidden="true" />Tirar</Button>} />
        ))}
        {ninguem && <li className="py-2 text-[14px] text-muted-foreground">Ninguém estava marcado.</li>}
      </ul>
      {novos.length < EXTRAS_MAX && <PorNaAula db={db} foraDaBusca={new Set([...alunos, ...novos].map((x) => x.leadId))} onPor={porExtra} />}
      {erro && <div role="alert" className="mt-3"><Alerta assunto="grave">{erro}</Alerta></div>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span aria-live="polite" className="min-w-0 flex-1 basis-40 text-[14px] text-muted-foreground">{`${plural(total, 'fez', 'fizeram')} a aula, ${plural(faltas, 'não fez', 'não fizeram')}`}</span>
        {onVoltar && <Button size="lg" variant="secondary" onClick={onVoltar}>Voltar</Button>}
        <Button size="lg" aria-disabled={gravando || lendo || ninguem || undefined} onClick={() => { if (!ninguem) confirmar(); }}>{gravando ? 'Confirmando…' : 'Confirmar a aula'}</Button>
      </div>
    </div>
  );
}

export function PresencaNaGaveta({ aula, db, podeConfirmar, editando, onEditar, onFechar }) {
  const quando = quandoFoi(aula.concluidaEm);
  return (
    <section aria-label="Presença na aula">
      <TituloDaParte>{editando ? 'Quem fez a aula?' : 'Presença'}</TituloDaParte>
      {editando ? <Chamada aula={aula} db={db} onVoltar={onFechar} onPronto={() => onFechar?.()} /> : (
        <>
          <p role="status" className="mt-1 text-[14px] text-muted-foreground">{`Aula confirmada${aula.concluidaPor?.nome ? ` por ${aula.concluidaPor.nome}` : ''}${quando ? ` em ${quando}` : ''}.`}</p>
          <ul aria-label="Presença" className="mt-1 divide-y">
            {alunosDaAula(aula).map((r) => {
              const [texto, cor] = resultadoDe(r);
              return <Pessoa key={r.leadId} leadId={r.leadId} nome={nomeDe(r)} nota={r.chegou && `Passou na catraca às ${r.chegou}`} ao={<span className={cn('max-w-[150px] text-right text-[14px] leading-5 font-medium', cor)}>{texto}</span>} />;
            })}
          </ul>
          {podeConfirmar && <Button size="lg" variant="secondary" className="mt-3" onClick={onEditar}>Corrigir a presença</Button>}
        </>
      )}
    </section>
  );
}
