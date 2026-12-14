// A prévia de um modelo: o texto preenchido com o cadastro de uma pessoa
// escolhida e uma venda de exemplo (o plano escolhido começando hoje), e a
// lista do que falta no cadastro. Os dados da academia vêm do Perfil da
// academia, que só responde no site publicado.
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { nomeDoCampo } from '../../../lib/contratoModelos/campos.js';
import { camposUsados } from '../../../lib/contratoModelos/documento.js';
import { ReferrerPicker } from '../../../components/profile/ReferrerPicker.jsx';
import { FIELD_INPUT } from '../settingsBits.jsx';

// O painel ao lado do documento no modo Prévia.
export function PainelDaPrevia({ db, blocos, previa }) {
  const { lead, setLead, lista, plano, setPlanoId, valores, erroPerfil, perfilPronto } = previa;
  const usados = camposUsados(blocos);
  const faltam = usados.filter((k) => valores[k] === null);
  const primeiroNome = lead?.name ? String(lead.name).trim().split(/\s+/)[0] : '';
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="mb-1.5 text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">Prévia com o cadastro de</div>
        <ReferrerPicker
          db={db}
          value={lead}
          onSelect={setLead}
          clientsOnly={false}
          papel="cliente"
          placeholder="Buscar pessoa por nome, CPF ou telefone"
          emptyText="Ninguém encontrado"
          emptyHint="Procure um lead ou um cliente."
        />
        {!lead && <p className="mt-1.5 text-[12px] text-muted-foreground">Sem pessoa escolhida, os dados do aluno aparecem como etiqueta.</p>}
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">Com a venda de exemplo</span>
        <select className={FIELD_INPUT} value={plano?.id || ''} onChange={(e) => setPlanoId(e.target.value)} disabled={!lista.length}>
          {!lista.length && <option value="">Nenhum contrato cadastrado</option>}
          {lista.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <span className="text-[12px] text-muted-foreground">Começando hoje, pelo valor de tabela.</span>
      </label>
      {erroPerfil && (
        <p className="rounded-xl border border-border bg-muted/60 px-3 py-2 text-[12px] text-muted-foreground">
          Não deu para ler o Perfil da academia agora, então os dados da academia ficam em vermelho na prévia.
        </p>
      )}
      {lead && faltam.length > 0 && (
        <div role="status" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[12.5px] text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <div>
            <b>{faltam.length === 1 ? 'Falta 1 dado' : `Faltam ${faltam.length} dados`}{primeiroNome ? ` para ${primeiroNome}` : ''}: {faltam.map(nomeDoCampo).join(', ')}.</b>
            {' '}Quando os contratos forem enviados, a venda vai pedir o que faltar antes de mandar.
          </div>
        </div>
      )}
      {lead && faltam.length === 0 && usados.length > 0 && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[12.5px] font-semibold text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
          <CheckCircle2 size={15} className="shrink-0" /> Todos os dados do modelo estão preenchidos.
        </div>
      )}
      {usados.length > 0 && (
        <div className="rounded-xl border border-border">
          {usados.map((k) => {
            const v = valores[k];
            return (
              <div key={k} className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-[12.5px] last:border-b-0">
                <span className="text-muted-foreground">{nomeDoCampo(k)}</span>
                {v === null
                  ? <span className="font-semibold text-rose-700 dark:text-rose-300">Falta</span>
                  : v === undefined
                    ? <span className="text-muted-foreground">{k.startsWith('academia.') && !perfilPronto ? 'Lendo…' : 'Escolha acima'}</span>
                    : <CheckCircle2 size={14} aria-label="Preenchido" className="text-emerald-600 dark:text-emerald-400" />}
              </div>
            );
          })}
        </div>
      )}
      {usados.length === 0 && <p className="text-[12.5px] text-muted-foreground">O modelo ainda não tem campos. Volte ao Editar e ponha os campos onde entram os dados.</p>}
    </div>
  );
}
