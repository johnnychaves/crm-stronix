// O editor de um perfil de acesso (perfis livres, PR 2; mockup polido em
// https://claude.ai/artifact/4sgEnnXibbgSabPzq3Pi64): no perfil novo, de onde
// começar; o nome; o resumo do que o perfil abre; o mapa das áreas com o
// detalhe da escolhida; as pessoas do perfil e a barra de salvar, que diz
// quais áreas mudaram. Quem grava é o servidor (perfisApi.js); o editor só
// guarda o rascunho.
import { useState } from 'react';
import { Eye, GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PERFIS_FABRICA, daAula, problemaDoPerfil } from '../../../lib/acesso.js';
import { rascunhoDe, perfilDoRascunho, mudouORascunho, nomesUsadosPor } from '../../../lib/perfis.js';
import {
  IDS_DO_MAPA, MODELOS_DE_PERFIL, areaDoMapa, areasMudadas, menuDoPerfil, resumoDoPerfil,
} from '../../../lib/perfisTela.js';
import { salvarPerfil, apagarPerfil, atribuirPerfil } from '../../../lib/perfisApi.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { MapaDasAreas, DetalheDaArea } from './MapaDoPerfil.jsx';

const pessoasTexto = (n) => (n === 1 ? '1 pessoa' : `${n} pessoas`);
const CARTAO = (on) => cn('flex flex-col rounded-xl border p-3 text-left outline-none focus-visible:anel-foco',
  on ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/15' : 'border-border bg-card hover:bg-muted/60');
const BRANCO = { atende: false, coach: 'off', permissoes: [], alcance: {} };

const Fato = ({ rotulo, valor }) => (
  <div className="flex flex-col">
    <dt className="text-[11.5px] text-muted-foreground">{rotulo}</dt>
    <dd className="font-semibold">{valor}</dd>
  </div>
);

function Resumo({ rascunho }) {
  const r = resumoDoPerfil(rascunho);
  const menu = menuDoPerfil(rascunho);
  return (
    <div className="grid gap-3 rounded-xl border border-border bg-muted/30 p-4">
      <dl className="flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
        <Fato rotulo="Áreas ligadas" valor={`${r.ligadas} de ${r.total}`} />
        <Fato rotulo="Atende leads" valor={r.atende ? 'Sim, ocupa vaga' : 'Não'} />
        <Fato rotulo="Vê os dados de" valor={r.soOsDele ? 'Só os dele, em parte' : 'Toda a academia'} />
        <Fato rotulo="STRONIX Coach" valor={r.coach} />
      </dl>
      <div>
        <p id="menu-do-perfil" className="mb-1.5 text-[12px] font-semibold text-muted-foreground">No menu, a pessoa vai ver</p>
        <ul aria-labelledby="menu-do-perfil" className="flex flex-wrap gap-1.5">
          {menu.map(({ nome, soVe }) => (
            <li key={nome} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[12.5px]">
              {nome}
              {soVe && <Eye size={12} aria-hidden="true" className="text-brand-600 dark:text-brand-300" />}
              {soVe && <span className="sr-only">(só vê)</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function PerfilEditor({ perfil, pessoas, perfis, onSalvo, onApagado, onDuplicar }) {
  const toast = useToast();
  const [rascunho, setRascunho] = useState(() => rascunhoDe(perfil));
  const [sel, setSel] = useState('leads');
  const [cmpId, setCmpId] = useState('');
  const [modelo, setModelo] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const novo = rascunho.id === null;
  const mudou = novo || mudouORascunho(rascunho, perfil);
  const problema = problemaDoPerfil(perfilDoRascunho(rascunho), { nomesUsados: nomesUsadosPor(perfis, rascunho.id), comModulo: true });
  const salvo = rascunhoDe(perfil);
  const mudadas = novo ? [] : areasMudadas(rascunho, salvo);
  const cmp = (perfis || []).find((p) => p.id === cmpId && p.id !== rascunho.id) || null;
  let atendeTravado = null;
  if (perfil.fabrica) atendeTravado = 'Nos perfis Consultor e Professor, isso não muda.';
  else if (!novo && pessoas.length > 0) atendeTravado = 'Passe as pessoas para outro perfil antes de mudar isso.';
  const editar = (r) => { setRascunho(r); setErro(''); };

  const comecarDe = (m) => {
    setModelo(m?.id || null);
    const base = m || BRANCO;
    editar({ ...rascunho, atende: base.atende, coach: base.coach, permissoes: [...base.permissoes], alcance: { ...base.alcance } });
  };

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
    const r = await atribuirPerfil({ userDocId: pessoa.id, perfilId, daAula: daAula(pessoa), allowExtra });
    if (r.extra != null) {
      if (window.confirm(`Os consultores inclusos no seu plano já foram usados. Esta pessoa entra como extra: +R$ ${Number(r.extra).toLocaleString('pt-BR')}/mês na mensalidade. Confirmar?`)) await trocar(pessoa, perfilId, true);
      return;
    }
    if (r.erro) { toast.error(r.erro); return; }
    const nome = perfis.find((p) => p.id === perfilId)?.nome || '';
    toast.success(`O perfil de ${pessoa.name || 'Essa pessoa'} agora é ${nome}. O acesso novo vale quando a pessoa entrar de novo.`);
  };

  // Troca de perfil só entre perfis com o mesmo Atende leads: atender ou não
  // muda a vaga e o papel da pessoa, e isso passa por Equipe & acessos.
  const mesmoAtende = (perfis || []).filter((p) => (p.atende !== false) === (perfil.atende !== false));
  const voltarAoPadrao = () => {
    const fab = PERFIS_FABRICA[perfil.id];
    editar({ ...rascunho, coach: fab.coach, permissoes: [...fab.permissoes], alcance: {} });
  };

  let rodape;
  if (problema) rodape = <span className="text-amber-700 dark:text-amber-300">{problema}</span>;
  else if (novo) rodape = <span className="text-muted-foreground">Ninguém está neste perfil ainda.</span>;
  else {
    rodape = (
      <>
        {mudadas.length > 0 && (
          <>
            <span className="font-semibold">{mudadas.length === 1 ? '1 área mudou' : `${mudadas.length} áreas mudaram`}:</span>{' '}
            <span className="text-muted-foreground">{mudadas.map((id) => areaDoMapa(id).nome).join(', ')}.</span>{' '}
          </>
        )}
        <span className="text-muted-foreground">
          {pessoas.length > 0 ? `Vale para ${pessoasTexto(pessoas.length)}, que vão precisar entrar de novo.` : 'Ninguém está neste perfil ainda.'}
        </span>
      </>
    );
  }

  return (
    <section aria-label={`Perfil ${perfil.nome || 'novo'}`} className="flex min-w-0 flex-col rounded-2xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h3 className="font-display text-[18px] font-semibold">{rascunho.nome.trim() || 'Perfil novo'}</h3>
          <p className="text-[12.5px] text-muted-foreground">
            {novo ? 'Ainda não salvo' : `${perfil.fabrica ? 'Perfil de fábrica' : 'Criado pela academia'}, ${pessoasTexto(pessoas.length)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
            Comparar com
            <select className={cn(FIELD_INPUT, 'h-9 w-auto min-w-[150px]')} value={cmp ? cmp.id : ''} onChange={(e) => setCmpId(e.target.value)}>
              <option value="">Nenhum</option>
              {(perfis || []).filter((p) => p.id !== rascunho.id).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </label>
          {!novo && <SettingsBtn onClick={() => onDuplicar(rascunho)}>Duplicar</SettingsBtn>}
          {!novo && perfil.fabrica && <SettingsBtn onClick={voltarAoPadrao}>Voltar ao padrão</SettingsBtn>}
          {!novo && !perfil.fabrica && (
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
        {!novo && !perfil.fabrica && pessoas.length > 0 && (
          <p id="apagar-motivo" className="w-full text-[12px] text-muted-foreground">Passe as pessoas para outro perfil antes de apagar.</p>
        )}
      </div>

      <div className="flex flex-col gap-4 px-5 py-4">
        {novo && (
          <div className="flex flex-col gap-2">
            <span id="comecar-de" className="text-[13px] font-medium">Começar de</span>
            <ul aria-labelledby="comecar-de" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {MODELOS_DE_PERFIL.map((m) => {
                const r = resumoDoPerfil(m);
                return (
                  <li key={m.id} className="flex">
                    <button type="button" aria-pressed={modelo === m.id} onClick={() => comecarDe(m)} className={cn(CARTAO(modelo === m.id), 'flex-1')}>
                      <span className="text-[14px] font-semibold">{m.nome}</span>
                      <span className="text-[12px] text-muted-foreground">{r.ligadas} de {r.total} áreas{m.atende ? ', atende leads' : ''}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button type="button" aria-pressed={modelo === null} onClick={() => comecarDe(null)}
              className="self-start rounded-[10px] px-1 text-[12.5px] font-semibold text-brand-700 outline-none focus-visible:anel-foco dark:text-brand-300">
              {modelo === null ? 'Em branco, tudo desligado' : 'Ou começar em branco'}
            </button>
          </div>
        )}

        <label className="flex max-w-sm flex-col gap-1.5 text-[13px] font-medium">
          Nome
          <input className={FIELD_INPUT} maxLength={40} value={rascunho.nome} onChange={(e) => editar({ ...rascunho, nome: e.target.value })} />
        </label>

        <Resumo rascunho={rascunho} />

        <div className="grid items-start gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
          <MapaDasAreas rascunho={rascunho} sel={sel} onSel={setSel} cmp={cmp} mudadas={mudadas} />
          <DetalheDaArea key={sel} areaId={IDS_DO_MAPA.includes(sel) ? sel : 'leads'} rascunho={rascunho}
            onChange={editar} cmp={cmp} atendeTravado={atendeTravado} />
        </div>

        {!novo && (
          <div className="border-t border-border pt-4">
            <h4 className="mb-2 text-[13px] font-semibold">Pessoas com este perfil</h4>
            {pessoas.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground">Ninguém está neste perfil ainda. Para trocar o perfil de alguém, use a lista do perfil em que a pessoa está.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {pessoas.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-1 py-1">
                    <span className="flex flex-wrap items-center gap-2 text-[13.5px]">
                      {u.name || u.email || 'Sem nome'}
                      {daAula(u) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800 dark:bg-violet-500/15 dark:text-violet-300">
                          <GraduationCap size={12} aria-hidden="true" /> Dá aula
                        </span>
                      )}
                    </span>
                    <select aria-label={`Perfil de ${u.name || 'pessoa'}`} className={cn(FIELD_INPUT, 'h-9 w-auto min-w-[180px]')}
                      value={perfil.id} onChange={(e) => trocar(u, e.target.value)}>
                      {mesmoAtende.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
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
          <div className="min-w-0 flex-1 basis-[320px] text-[12.5px]">
            <p role="status">{rodape}</p>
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
