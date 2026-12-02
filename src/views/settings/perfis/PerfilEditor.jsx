// O editor de um perfil de acesso (desenho C do mockup
// 2026-12-01-perfis-de-acesso): nome, o que a pessoa faz, uma linha por área,
// as pessoas do perfil e a barra de salvar. Quem grava é o servidor
// (perfisApi.js); o editor só guarda o rascunho.
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { RadioGroup, RadioGroupOption } from '@/components/ui/radio-group';
import { AREAS, PERFIS_FABRICA, problemaDoPerfil } from '../../../lib/acesso.js';
import { rascunhoDe, perfilDoRascunho, mudouORascunho, nomesUsadosPor } from '../../../lib/perfis.js';
import { salvarPerfil, apagarPerfil, atribuirPerfil } from '../../../lib/perfisApi.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { AreaNivel } from './AreaNivel.jsx';

const TIPOS = [['vende', 'Vende', 'É dona de lead, entra na Meta diária e ocupa vaga de consultor.'], ['aula', 'Dá aula', 'Tem alunos, faltosos e NPS. Não ocupa vaga de consultor.']];
const pessoasTexto = (n) => (n === 1 ? '1 pessoa' : `${n} pessoas`);
const CARTAO_TIPO = (on) => cn('flex flex-1 flex-col rounded-xl border p-3 text-left',
  on ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/15' : 'border-border bg-card hover:bg-muted/60');

export function PerfilEditor({ perfil, pessoas, perfis, onSalvo, onApagado, onDuplicar }) {
  const toast = useToast();
  const [rascunho, setRascunho] = useState(() => rascunhoDe(perfil));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const novo = rascunho.id === null;
  const mudou = novo || mudouORascunho(rascunho, perfil);
  const problema = problemaDoPerfil(perfilDoRascunho(rascunho), { nomesUsados: nomesUsadosPor(perfis, rascunho.id), comModulo: true });
  const tipoTravado = perfil.fabrica || pessoas.length > 0;
  const editar = (r) => { setRascunho(r); setErro(''); };

  const salvar = async () => {
    if (problema || salvando) return;
    setSalvando(true);
    setErro('');
    const r = await salvarPerfil(perfilDoRascunho(rascunho));
    setSalvando(false);
    if (r.erro) { setErro(r.erro); return; }
    toast.success(r.sessoesEncerradas > 0 ? `Perfil salvo. ${pessoasTexto(r.sessoesEncerradas)} vão precisar entrar de novo.` : 'Perfil salvo.');
    onSalvo(r.perfilId);
  };

  const apagar = async () => {
    if (pessoas.length > 0 || novo) return;
    if (!window.confirm(`Apagar o perfil ${perfil.nome}?`)) return;
    const r = await apagarPerfil(perfil.id);
    if (r.erro) { setErro(r.erro); return; }
    toast.success('Perfil apagado.');
    onApagado();
  };

  const trocar = async (pessoa, perfilId, allowExtra = false) => {
    if (!allowExtra && !window.confirm(`${pessoa.name || 'Essa pessoa'} vai precisar entrar de novo. Trocar o perfil?`)) return;
    const r = await atribuirPerfil({ userDocId: pessoa.id, perfilId, allowExtra });
    if (r.extra != null) {
      if (window.confirm(`Os consultores inclusos no seu plano já foram usados. Esta pessoa entra como extra: +R$ ${Number(r.extra).toLocaleString('pt-BR')}/mês na mensalidade. Confirmar?`)) await trocar(pessoa, perfilId, true);
      return;
    }
    if (r.erro) { toast.error(r.erro); return; }
    const nome = perfis.find((p) => p.id === perfilId)?.nome || '';
    toast.success(`O perfil de ${pessoa.name || 'Essa pessoa'} agora é ${nome}. O acesso novo vale quando a pessoa entrar de novo.`);
  };

  const mesmoTipo = perfis.filter((p) => p.tipo === perfil.tipo);

  return (
    <section aria-label={`Perfil ${perfil.nome || 'novo'}`} className="flex min-w-0 flex-col rounded-2xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h3 className="font-display text-[18px] font-semibold">{rascunho.nome.trim() || 'Perfil novo'}</h3>
          <p className="text-[12.5px] text-muted-foreground">
            {novo ? 'Ainda não salvo' : `${perfil.fabrica ? 'Perfil de fábrica' : 'Criado pela academia'}, ${pessoasTexto(pessoas.length)}`}
          </p>
        </div>
        {!novo && (
          <div className="flex flex-wrap gap-2">
            <SettingsBtn onClick={() => onDuplicar(rascunho)}>Duplicar</SettingsBtn>
            {perfil.fabrica ? (
              <SettingsBtn onClick={() => editar({ ...rascunho, permissoes: [...PERFIS_FABRICA[perfil.id].permissoes], alcance: {} })}>
                Voltar ao padrão
              </SettingsBtn>
            ) : (
              <SettingsBtn
                aria-disabled={pessoas.length > 0}
                aria-describedby={pessoas.length > 0 ? 'apagar-motivo' : undefined}
                className={pessoas.length > 0 ? 'opacity-50' : ''}
                onClick={apagar}
              >
                Apagar
              </SettingsBtn>
            )}
          </div>
        )}
        {!novo && !perfil.fabrica && pessoas.length > 0 && (
          <p id="apagar-motivo" className="w-full text-[12px] text-muted-foreground">Passe as pessoas para outro perfil antes de apagar.</p>
        )}
      </div>

      <div className="flex flex-col gap-4 px-5 py-4">
        <label className="flex max-w-sm flex-col gap-1.5 text-[13px] font-medium">
          Nome
          <input className={FIELD_INPUT} maxLength={40} value={rascunho.nome} onChange={(e) => editar({ ...rascunho, nome: e.target.value })} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span id="tipo-rotulo" className="text-[13px] font-medium">O que a pessoa faz</span>
          <RadioGroup aria-labelledby="tipo-rotulo" value={rascunho.tipo} disabled={tipoTravado}
            onValueChange={(v) => editar({ ...rascunho, tipo: v })} className="flex flex-col gap-2 sm:flex-row">
            {TIPOS.map(([v, t, d]) => (
              <RadioGroupOption key={v} value={v} className={CARTAO_TIPO(rascunho.tipo === v)}>
                <span className="text-[14px] font-semibold">{t}</span>
                <span className="text-[12.5px] text-muted-foreground">{d}</span>
              </RadioGroupOption>
            ))}
          </RadioGroup>
          {tipoTravado && (
            <p className="text-[12px] text-muted-foreground">
              {perfil.fabrica ? 'Nos perfis Consultor e Professor, isso não muda.' : 'Passe as pessoas para outro perfil antes de mudar isso.'}
            </p>
          )}
        </div>

        <div>
          <h4 className="text-[13px] font-semibold">O que o perfil pode</h4>
          {AREAS.map((a) => <AreaNivel key={a.id} area={a} rascunho={rascunho} onChange={editar} />)}
        </div>

        {!novo && (
          <div>
            <h4 className="mb-2 text-[13px] font-semibold">Pessoas com este perfil</h4>
            {pessoas.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground">Ninguém está neste perfil ainda. Para trocar o perfil de alguém, use a lista do perfil em que a pessoa está.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {pessoas.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-1 py-1">
                    <span className="text-[13.5px]">{u.name || u.email || 'Sem nome'}</span>
                    <select aria-label={`Perfil de ${u.name || 'pessoa'}`} className={cn(FIELD_INPUT, 'h-9 w-auto min-w-[180px]')}
                      value={perfil.id} onChange={(e) => trocar(u, e.target.value)}>
                      {mesmoTipo.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {mudou && (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-b-2xl border-t border-border bg-card px-5 py-3">
          <div className="min-w-0 text-[12.5px]">
            <p role="status" className={problema ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground'}>
              {problema || (pessoas.length > 0 ? `Vale para ${pessoasTexto(pessoas.length)}. Elas vão precisar entrar de novo.` : 'Ninguém está neste perfil ainda.')}
            </p>
            {erro && <p role="alert" className="text-red-700 dark:text-red-300">{erro}</p>}
          </div>
          <div className="flex gap-2">
            {!novo && <SettingsBtn kind="ghost" onClick={() => editar(rascunhoDe(perfil))}>Descartar</SettingsBtn>}
            <SettingsBtn kind="primary" aria-disabled={!!problema || salvando} className={problema || salvando ? 'opacity-50' : ''} onClick={salvar}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </SettingsBtn>
          </div>
        </div>
      )}
    </section>
  );
}
