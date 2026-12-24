// A presença na gaveta da aula. A catraca deixa a lista pronta (quem passou
// aparece marcado, com a hora), e o professor ou a equipe confirma quem estava na
// aula: entrar na academia não é fazer a aula (Johnny, 22/12/2026).
// Regras em src/lib/agenda/presenca.js; gravação em api/_aulaPresenca.js.
import { useEffect, useRef, useState } from 'react';
import { Check, TriangleAlert, X } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { isClientLead } from '../../lib/leads.js';
import { searchPeople } from '../../lib/globalSearch.js';
import { alunosDaAula } from '../../lib/agenda/presenca.js';
import { confirmarPresenca, lerChegadas } from '../../lib/agenda/presencaApi.js';
import { ddmm, diaEmBrasilia } from '../../lib/faltosos/dias.js';
import { horaDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { useLeadSearch } from '../../hooks/useLeadSearch.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';

const EXTRAS_MAX = 5;
const LINHA = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-t border-border py-2.5 first:border-t-0';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const nomeDe = (r) => r.nome || 'Aluno';

const RESULTADO = {
  presente: { texto: 'Fez a aula', cls: 'text-teal-800 dark:text-teal-300' },
  veio: { texto: 'Veio à academia, mas não fez a aula', cls: 'text-amber-800 dark:text-amber-300' },
  faltou: { texto: 'Faltou', cls: 'text-rose-700 dark:text-rose-300' },
};
// Quem entrou na aula depois de ela ser confirmada.
const CONFERIR = { texto: 'A conferir', cls: 'text-amber-800 dark:text-amber-300' };
const resultadoDe = (r) => (r.status === 'marcada' ? CONFERIR : r.status === 'presente' ? RESULTADO.presente : r.veioNaAcademia ? RESULTADO.veio : RESULTADO.faltou);

function quemConfirmou(aula) {
  const t = new Date(aula.concluidaEm);
  const quando = Number.isFinite(t.getTime()) ? ` em ${ddmm(diaEmBrasilia(t))} às ${horaDeBrasilia(t)}` : '';
  return `Aula confirmada${aula.concluidaPor?.nome ? ` por ${aula.concluidaPor.nome}` : ''}${quando}.`;
}

function Nome({ r }) {
  return <LeadLink leadId={r.leadId} className="rounded font-semibold text-foreground outline-none hover:underline focus-visible:anel-foco">{nomeDe(r)}</LeadLink>;
}

// Quem apareceu sem estar marcado. O contrato, o limite da semana e a vaga quem
// confere é o servidor, na hora de confirmar.
function PorNaAula({ db, foraDaBusca, onPor }) {
  const [busca, setBusca] = useState('');
  const { candidates, loading } = useLeadSearch({ db, query: busca, candidatePageSize: 60 });
  const achados = busca.trim()
    ? searchPeople(candidates, busca, { limit: 5, include: (l) => isClientLead(l) && !foraDaBusca.has(l.id) }).results.map(({ lead }) => lead)
    : [];
  return (
    <div className="mt-3">
      <label htmlFor="presenca-busca" className="mb-1.5 block text-[12.5px] font-semibold text-foreground">Alguém fez a aula sem estar marcado?</label>
      <input
        id="presenca-busca" type="search" autoComplete="off" value={busca} placeholder="Nome, CPF ou telefone"
        onChange={(e) => setBusca(e.target.value)}
        className="block h-10 w-full rounded-[10px] border border-border bg-card px-3 text-[14px] text-foreground outline-none focus-visible:anel-foco"
      />
      {busca.trim() && (
        <ul className="mt-1 flex flex-col" aria-label="Alunos encontrados">
          {achados.map((lead) => (
            <li key={lead.id} className={LINHA}>
              <span className="min-w-0 text-[13.5px] font-semibold text-foreground">{lead.name || 'Aluno'}</span>
              <SettingsBtn kind="soft" aria-label={`Pôr ${lead.name || 'Aluno'} na aula`} onClick={() => { onPor({ leadId: lead.id, nome: lead.name ?? null }); setBusca(''); }}>Pôr na aula</SettingsBtn>
            </li>
          ))}
          {achados.length === 0 && <li className="py-2 text-[12.5px] text-muted-foreground">{loading ? 'Procurando…' : 'Nenhum cliente encontrado.'}</li>}
        </ul>
      )}
    </div>
  );
}

function Lista({ aula, db, onPronto, onVoltar }) {
  const [catraca, setCatraca] = useState(null);
  const [erroCatraca, setErroCatraca] = useState(false);
  // Só o que a pessoa tocou. Sem toque, vale a confirmação de antes ou a catraca.
  const [toques, setToques] = useState({});
  const [extras, setExtras] = useState([]);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState(null);
  const vivo = useRef(true);
  const { chave } = aula;
  const alunos = alunosDaAula(aula);

  useEffect(() => {
    vivo.current = true;
    lerChegadas(chave)
      .then((r) => { if (vivo.current) setCatraca(r); })
      .catch(() => { if (vivo.current) setErroCatraca(true); });
    return () => { vivo.current = false; };
  }, [chave]);

  const lendo = !catraca && !erroCatraca;
  const hora = (r) => catraca?.chegadas?.[r.leadId] ?? r.chegou ?? null;
  const fez = (r) => toques[r.leadId] ?? (aula.concluidaEm && r.status !== 'marcada' ? r.status === 'presente' : Boolean(hora(r)));
  const novos = extras.filter((e) => !alunos.some((r) => r.leadId === e.leadId));
  const presentes = alunos.filter(fez);
  const faltas = alunos.length - presentes.length;
  const total = presentes.length + novos.length;
  const semCatraca = erroCatraca || (catraca && !catraca.catraca?.emDia);

  async function confirmar() {
    if (gravando || lendo) return;
    setGravando(true);
    setErro(null);
    try {
      await confirmarPresenca({
        chave,
        presentes: presentes.map((r) => r.leadId),
        faltas: alunos.filter((r) => !fez(r)).map((r) => r.leadId),
        extras: novos.map((e) => e.leadId),
      });
      if (vivo.current) onPronto();
    } catch (e) {
      if (vivo.current) { setErro(e.message); setGravando(false); }
    }
  }

  return (
    <div inert={gravando || undefined}>
      <p className="text-[12.5px] text-muted-foreground">
        {lendo ? 'Lendo a catraca…' : 'Quem passou na catraca já vem marcado. Tire quem não fez a aula, mesmo que tenha vindo treinar outra coisa.'}
      </p>
      {semCatraca && (
        <p className="mt-2.5 flex gap-2.5 rounded-xl bg-amber-500/12 px-3.5 py-2.5 text-[12.5px] text-amber-800 dark:text-amber-300">
          <TriangleAlert size={16} className="mt-px shrink-0" aria-hidden="true" />
          Não temos as passagens da catraca neste horário. Marque quem fez a aula.
        </p>
      )}
      <ul className="mt-2 flex flex-col" aria-label="Quem fez a aula">
        {alunos.map((r) => {
          const sim = fez(r);
          return (
            <li key={r.leadId} className={LINHA}>
              <span className="min-w-0 text-[13.5px]">
                <Nome r={r} />
                <small className="block text-[12px] text-muted-foreground">
                  {hora(r) ? `Passou na catraca às ${hora(r)}${sim ? '' : ', mas não fez a aula'}` : lendo ? ' ' : 'Não passou na catraca'}
                </small>
              </span>
              <button
                type="button" aria-pressed={sim} aria-label={`${nomeDe(r)} fez a aula`}
                onClick={() => setToques((t) => ({ ...t, [r.leadId]: !sim }))}
                className={cn('inline-flex h-9 min-w-[104px] items-center justify-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco',
                  sim ? 'border-teal-700 bg-teal-700 text-white' : 'border-border bg-card text-muted-foreground hover:bg-muted')}
              >
                {sim ? <><Check size={15} aria-hidden="true" />Fez a aula</> : 'Não fez'}
              </button>
            </li>
          );
        })}
        {novos.map((e) => (
          <li key={e.leadId} className={LINHA}>
            <span className="min-w-0 text-[13.5px]"><Nome r={e} /><small className="block text-[12px] text-muted-foreground">Entra na aula ao confirmar</small></span>
            <SettingsBtn kind="soft" aria-label={`Tirar ${nomeDe(e)}`} onClick={() => setExtras((l) => l.filter((x) => x.leadId !== e.leadId))}><X size={15} aria-hidden="true" />Tirar</SettingsBtn>
          </li>
        ))}
        {alunos.length + novos.length === 0 && <li className="py-2 text-[12.5px] text-muted-foreground">Ninguém estava marcado.</li>}
      </ul>
      {novos.length < EXTRAS_MAX && (
        <PorNaAula db={db} foraDaBusca={new Set([...alunos, ...novos].map((x) => x.leadId))} onPor={(e) => setExtras((l) => [...l, e])} />
      )}
      {erro && <p role="alert" className="mt-3 rounded-xl bg-rose-500/10 px-3.5 py-2.5 text-[12.5px] text-rose-800 dark:text-rose-300">{erro}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] text-muted-foreground" aria-live="polite">{`${plural(total, 'fez', 'fizeram')} a aula, ${plural(faltas, 'não fez', 'não fizeram')}`}</span>
        <span className="flex gap-2">
          {onVoltar && <SettingsBtn onClick={onVoltar}>Voltar</SettingsBtn>}
          <SettingsBtn kind="primary" aria-disabled={gravando || lendo || alunos.length + novos.length === 0 || undefined} onClick={() => { if (alunos.length + novos.length > 0) confirmar(); }}>
            {gravando ? 'Confirmando…' : 'Confirmar a aula'}
          </SettingsBtn>
        </span>
      </div>
    </div>
  );
}

// `podeConfirmar` já junta a permissão e o dia. `aberta` diz se a lista ocupa o
// lugar dos Marcados (a gaveta guarda, porque na aula em andamento ela só entra
// quando a pessoa pede).
export function PresencaDaAula({ aula, db, podeConfirmar, editando, onEditar, onFechar, titulo }) {
  const alunos = alunosDaAula(aula);
  if (editando) {
    return (
      <>
        {titulo}
        <Lista aula={aula} db={db} onVoltar={onFechar} onPronto={() => onFechar?.()} />
      </>
    );
  }
  if (!aula.concluidaEm) return null;
  return (
    <>
      {titulo}
      <p role="status" className="text-[12.5px] text-muted-foreground">{quemConfirmou(aula)}</p>
      <ul className="mt-1 flex flex-col" aria-label="Presença">
        {alunos.map((r) => {
          const x = resultadoDe(r);
          return (
            <li key={r.leadId} className={LINHA}>
              <span className="min-w-0 text-[13.5px]"><Nome r={r} />{r.chegou && <small className="block text-[12px] text-muted-foreground">{`Passou na catraca às ${r.chegou}`}</small>}</span>
              <span className={cn('max-w-[170px] text-right text-[12.5px] font-semibold', x.cls)}>{x.texto}</span>
            </li>
          );
        })}
      </ul>
      {podeConfirmar && <SettingsBtn kind="soft" className="mt-2" onClick={onEditar}>Corrigir a presença</SettingsBtn>}
    </>
  );
}
