import { ROUTINE_ON_TIME_MINUTES, MODEL_NAME_MAX, TASK_HOW_MAX, TASK_TITLE_MAX, modelOfUser } from '../../lib/rotinas.js';
import { useNovoModelo } from '../../hooks/useNovoModelo.js';
import { useTarefaDaRotina } from '../../hooks/useTarefaDaRotina.js';
import { Button } from '../../components/gestao/button.jsx';
import { Checkbox } from '../../components/gestao/checkbox.jsx';
import { Field, FieldDescription, FieldError, FieldLabel } from '../../components/gestao/field.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/gestao/select.jsx';
import { Textarea } from '../../components/gestao/textarea.jsx';
import { Gaveta } from '../configuracoes/pecas.jsx';
import { NOTA } from '../financeiro/aparencia.js';
import { Pilulas } from '../financeiro/pecas.jsx';
import { DiasDaSemana } from './pecas.jsx';

// As duas gavetas das Rotinas na STRONIX Gestão: o modelo novo e a tarefa. As
// regras são as do Stronilead (useNovoModelo e useTarefaDaRotina).
const Rotulo = ({ id, children }) => <p id={id} className="text-[15px] font-medium">{children}</p>;
const Opcional = ({ children = 'opcional' }) => <span className="font-normal text-muted-foreground">({children})</span>;

export function NovoModeloGaveta({ onOpenChange, aoFechar, db, appUser, models, people, onCreated }) {
  const {
    name, setName, start, setStart, chosen, chooseCopy, followerIds, toggle,
    errors, saving, nameErrorId, copyErrorId, canCopy, save,
  } = useNovoModelo({ onOpenChange, db, appUser, models, onCreated });
  return (
    <Gaveta
      aberta rascunho fechar={() => onOpenChange(false)} aoFechar={aoFechar}
      titulo="Novo modelo" frase="Depois de criar, você põe as tarefas dentro dele."
      rodape={(
        <>
          <Button variant="secondary" size="lg" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button size="lg" aria-disabled={saving || undefined} onClick={save}>Criar modelo</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-7 pt-4">
        <Field>
          <FieldLabel htmlFor="modelo-nome">Nome do modelo</FieldLabel>
          <Input id="modelo-nome" autoFocus value={name} maxLength={MODEL_NAME_MAX} placeholder="Ex.: Consultor do fim de semana" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? nameErrorId : undefined} onChange={(e) => setName(e.target.value)} />
          <FieldError id={nameErrorId}>{errors.name}</FieldError>
        </Field>
        {canCopy && (
          <div className="flex flex-col gap-3">
            <Rotulo>Começar</Rotulo>
            <Pilulas className="self-start" rotulo="Começar" valor={start} onValor={setStart} opcoes={[{ id: 'blank', nome: 'Em branco' }, { id: 'copy', nome: 'Cópia de um modelo' }]} />
            {start === 'copy' && (
              <>
                <Select value={chosen ?? ''} onValueChange={chooseCopy}>
                  <SelectTrigger aria-label="Modelo para copiar" aria-invalid={Boolean(errors.copyFrom)} aria-describedby={errors.copyFrom ? copyErrorId : undefined} className="w-full text-[15px] pointer-coarse:h-11"><SelectValue placeholder="Escolha o modelo" /></SelectTrigger>
                  <SelectContent>{models.map((m) => <SelectItem key={m.id} value={m.id}>{m.name} ({(m.tasks || []).length} tarefas)</SelectItem>)}</SelectContent>
                </Select>
                <FieldError id={copyErrorId}>{errors.copyFrom}</FieldError>
                <p className={NOTA}>As tarefas são copiadas. Mudar a cópia não mexe no original.</p>
              </>
            )}
          </div>
        )}
        <div role="group" aria-labelledby="modelo-quem">
          <Rotulo id="modelo-quem">Quem segue <Opcional>opcional, dá para escolher depois</Opcional></Rotulo>
          {people.length === 0 && <p className={NOTA}>Nenhum consultor na equipe ainda.</p>}
          <div className="mt-1">
            {people.map((p) => {
              const atual = modelOfUser(models, p.id);
              return (
                <label key={p.id} className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-border text-[15px] last:border-b-0">
                  <Checkbox checked={followerIds.includes(p.id)} onCheckedChange={(v) => toggle(p.id, v === true)} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className={NOTA}>{atual ? `sai do ${atual.name}` : 'sem modelo'}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </Gaveta>
  );
}

export function TarefaGaveta({ onOpenChange, aoFechar, onTaskRemoved, db, appUser, model, followers, task }) {
  const {
    form, set, errors, saving, titleErrorId, editing, whoSees, save, togglePause, remove, toggleDay,
  } = useTarefaDaRotina({ onOpenChange, onTaskRemoved, db, appUser, model, followers, task });
  return (
    <Gaveta
      aberta rascunho fechar={() => onOpenChange(false)} aoFechar={aoFechar}
      titulo={editing ? 'Editar tarefa' : 'Nova tarefa'} frase={`No modelo ${model.name}. ${whoSees}`}
      rodape={(
        <>
          <Button variant="secondary" size="lg" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button size="lg" aria-disabled={saving || undefined} onClick={save}>{editing ? 'Salvar alterações' : 'Criar tarefa'}</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-7 pt-4">
        <Field>
          <FieldLabel htmlFor="tarefa-nome">Nome da tarefa</FieldLabel>
          <Input id="tarefa-nome" autoFocus value={form.title} maxLength={TASK_TITLE_MAX} placeholder="Ex.: Conferir a agenda do dia na recepção" aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? titleErrorId : undefined} onChange={(e) => set({ title: e.target.value })} />
          <FieldError id={titleErrorId}>{errors.title}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="tarefa-como">Como fazer <Opcional /></FieldLabel>
          <Textarea id="tarefa-como" value={form.how} maxLength={TASK_HOW_MAX} rows={3} placeholder="O que o consultor precisa saber para fazer do jeito certo." onChange={(e) => set({ how: e.target.value })} />
          <FieldError>{errors.how}</FieldError>
        </Field>
        <div className="flex flex-col gap-3">
          <Rotulo>Em que dias</Rotulo>
          <Pilulas className="self-start" rotulo="Em que dias" valor={form.daysMode} onValor={(v) => set({ daysMode: v })} opcoes={[{ id: 'all', nome: 'Todos os dias de trabalho' }, { id: 'week', nome: 'Dias da semana' }]} />
          {form.daysMode === 'week' ? <DiasDaSemana dias={form.days} onDia={toggleDay} /> : <FieldDescription>Os dias da Meta da academia, definidos em Configurações.</FieldDescription>}
          <FieldError>{errors.days}</FieldError>
        </div>
        <div className="flex flex-col gap-3">
          <Rotulo>Horário</Rotulo>
          <Pilulas className="self-start" rotulo="Horário" valor={form.timeMode} onValor={(v) => set({ timeMode: v })} opcoes={[{ id: 'time', nome: 'Com horário' }, { id: 'none', nome: 'Sem horário' }]} />
          {form.timeMode === 'time' ? (
            <>
              <Input type="time" value={form.time} aria-label="Horário da tarefa" onChange={(e) => set({ time: e.target.value })} className="w-32" />
              <FieldDescription>Até {ROUTINE_ON_TIME_MINUTES} minutos depois do horário ela aparece como "agora". Depois disso, como atrasada.</FieldDescription>
            </>
          ) : <FieldDescription>Vale até o fim do dia.</FieldDescription>}
          <FieldError>{errors.time}</FieldError>
        </div>
        {editing && (
          <div className="border-t border-border pt-5">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="lg" aria-disabled={saving || undefined} onClick={togglePause}>{form.active ? 'Pausar tarefa' : 'Reativar tarefa'}</Button>
              <Button variant="destructive" size="lg" aria-disabled={saving || undefined} onClick={remove}>Excluir tarefa</Button>
            </div>
            <p className={`mt-3 ${NOTA}`}>A mudança vale a partir de hoje. Os dias anteriores continuam como estavam no histórico.</p>
          </div>
        )}
      </div>
    </Gaveta>
  );
}
