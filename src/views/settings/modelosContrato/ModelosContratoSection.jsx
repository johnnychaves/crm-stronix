// Configurações → Administrativo → Modelos de contrato (Stronix 2.0): a lista
// dos modelos e, com um modelo no endereço, o editor dele. Aqui só se monta,
// importa e edita o texto; ligar o modelo ao contrato vendido e mandar ao
// aluno para assinar vêm na etapa 2.
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Archive, ArchiveRestore, Copy, FileText, Plus, Trash2, Upload } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { hrefFor } from '../../../lib/routes.js';
import { hasModule, MODULES } from '../../../lib/modules.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { camposUsados, NOME_MAX } from '../../../lib/contratoModelos/documento.js';
import { modeloDeExemplo } from '../../../lib/contratoModelos/exemplo.js';
import { apagarModelo, arquivarModelo, criarModelo } from '../../../lib/contratoModelos/modelosWrites.js';
import { useModelosDeContrato } from '../../../hooks/useModelosDeContrato.js';
import { DialogField, EmptyState, FIELD_INPUT, FormDialog, RowAction, SettingsBtn } from '../settingsBits.jsx';
import { EditorDoModelo } from './EditorDoModelo.jsx';
import { ImportarModelo } from './ImportarModelo.jsx';

const SELO = 'inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold';
const TH = 'border-b border-border px-4 py-2.5 text-left text-[12px] font-semibold text-muted-foreground';
const TD = 'px-4 py-3 align-middle text-[13px] text-slate-700 dark:text-slate-300';
const dia = (d) => (d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');

function Passos() {
  const passos = [
    ['1', 'Monte ou importe', 'Escreva aqui ou traga o Word, o PDF ou o texto que a academia já usa.', false],
    ['2', 'Ligue aos contratos', 'Cada contrato de venda vai dizer qual modelo o aluno assina.', true],
    ['3', 'O aluno assina', 'Na venda, ele recebe por e-mail, Stronizap ou no app, lê e assina pelo celular.', true],
  ];
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {passos.map(([n, t, s, depois]) => (
        <div key={n} className="flex gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-card">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-50 font-display text-[13px] font-bold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{n}</span>
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-semibold text-foreground">
              {t}
              {depois && <span className="rounded-full bg-muted px-2 py-px text-[11px] font-semibold text-muted-foreground">Em breve</span>}
            </div>
            <div className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{s}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Situacao({ m }) {
  if (m.arquivado) return <span className={cn(SELO, 'bg-muted text-slate-700 dark:text-slate-200')}>Arquivado</span>;
  if (m.versao === 0) return <span className={cn(SELO, 'bg-muted text-slate-700 dark:text-slate-200')}>Rascunho</span>;
  return (
    <div className="flex flex-col items-start gap-1">
      <span className={cn(SELO, 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200')}>Publicado</span>
      {m.alterado && <span className="text-[12px] text-amber-700 dark:text-amber-300">Mudanças não publicadas</span>}
    </div>
  );
}

export function ModelosContratoSection({
  db, appUser, tenantSlug, modeloContratoId, planos, modalities, tenantName, listenersActive,
}) {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const moduloOn = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const active = listenersActive !== false && moduloOn;
  const { modelos, erro } = useModelosDeContrato({ db, active });
  const [verArquivados, setVerArquivados] = useState(false);
  const [novo, setNovo] = useState(null);
  const [criando, setCriando] = useState(false);
  const [importar, setImportar] = useState(false);
  const [apagar, setApagar] = useState(null);
  const [apagando, setApagando] = useState(false);

  const listaHref = hrefFor(tenantSlug, 'settings', { sub: 'modelosContrato' });
  const modeloHref = (id) => hrefFor(tenantSlug, 'settings', { sub: 'modelosContrato', modeloContratoId: id });
  const abrir = (id) => navigate(modeloHref(id), { state: location.state });

  if (modeloContratoId) {
    if (erro) return <EmptyState>Não deu para ler os modelos. Recarregue a página.</EmptyState>;
    if (!modelos) return <EmptyState>Abrindo o modelo…</EmptyState>;
    const modelo = modelos.find((m) => m.id === modeloContratoId);
    if (!modelo) {
      return (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-5 py-12 text-center shadow-card">
          <p className="text-[13px] text-muted-foreground">Esse modelo não existe mais.</p>
          <AppLink to={listaHref} className="text-[13px] font-semibold text-brand-700 underline underline-offset-2 dark:text-brand-300">Ver os modelos de contrato</AppLink>
        </div>
      );
    }
    return (
      <EditorDoModelo
        key={modelo.id}
        db={db}
        appUser={appUser}
        modelo={modelo}
        listaHref={listaHref}
        planos={planos}
        modalities={modalities}
        tenantName={tenantName}
        active={active}
      />
    );
  }

  const arquivados = (modelos || []).filter((m) => m.arquivado);
  const lista = (modelos || []).filter((m) => verArquivados || !m.arquivado);

  const criarNovo = async () => {
    const nome = String(novo?.nome || '').trim();
    if (!nome) { toast.error('Dê um nome ao modelo.'); return; }
    setCriando(true);
    try {
      const id = await criarModelo({ db, nome, blocos: novo.exemplo ? modeloDeExemplo() : [], origem: 'branco', appUser });
      setNovo(null);
      abrir(id);
    } catch (e) {
      console.error('criar modelo de contrato', e);
      toast.error(e?.code === 'invalido' ? e.message : 'Não deu para criar o modelo. Tente de novo.');
    } finally {
      setCriando(false);
    }
  };

  const duplicar = async (m) => {
    try {
      const id = await criarModelo({ db, nome: `${m.nome} (cópia)`.slice(0, NOME_MAX), blocos: m.blocos, origem: 'copia', appUser });
      toast.success('Cópia criada.');
      abrir(id);
    } catch (e) {
      console.error('duplicar modelo de contrato', e);
      toast.error('Não deu para duplicar. Tente de novo.');
    }
  };

  const arquivar = async (m, arquivado) => {
    try {
      await arquivarModelo({ db, id: m.id, arquivado, appUser });
      toast.success(arquivado ? 'Modelo arquivado.' : 'Modelo de volta à lista.');
    } catch (e) {
      console.error('arquivar modelo de contrato', e);
      toast.error('Não deu para mudar o modelo. Tente de novo.');
    }
  };

  const confirmarApagar = async () => {
    setApagando(true);
    try {
      await apagarModelo({ db, id: apagar.id });
      setApagar(null);
      toast.success('Modelo apagado.');
    } catch (e) {
      console.error('apagar modelo de contrato', e);
      toast.error(e?.code === 'publicado' ? e.message : 'Não deu para apagar. Tente de novo.');
    } finally {
      setApagando(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Modelos de contrato"
        hint="O texto que o aluno lê e assina. Mudar um modelo não muda o que já foi enviado ou assinado."
      >
        <div className="flex flex-wrap gap-2">
          <SettingsBtn size={36} icon={<Upload size={13} />} onClick={() => setImportar(true)}>Importar arquivo</SettingsBtn>
          <SettingsBtn kind="primary" size={36} icon={<Plus size={13} />} onClick={() => setNovo({ nome: '', exemplo: false })}>Novo modelo</SettingsBtn>
        </div>
      </SettingsSectionHeader>
      <Passos />

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        {erro && <EmptyState>Não deu para ler os modelos. Recarregue a página.</EmptyState>}
        {!erro && !modelos && <EmptyState>Carregando os modelos…</EmptyState>}
        {!erro && modelos && lista.length === 0 && (
          <EmptyState>
            {modelos.length ? 'Todos os modelos estão arquivados.' : 'Nenhum modelo ainda. Crie um novo ou importe o contrato que a academia já usa.'}
          </EmptyState>
        )}
        {!erro && lista.length > 0 && (
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr>
                  <th className={TH}>Modelo</th>
                  <th className={TH}>Campos</th>
                  <th className={TH}>Situação</th>
                  <th className={TH}><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {lista.map((m) => (
                  <tr key={m.id} className="border-b border-border last:border-b-0 hover:bg-muted/50">
                    <td className="px-4 py-3 align-middle">
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-slate-600 dark:text-slate-300"><FileText size={16} aria-hidden /></span>
                        <div className="min-w-0">
                          <AppLink to={modeloHref(m.id)} className="text-[13.5px] font-semibold text-foreground hover:text-brand-700 hover:underline focus-visible:outline-none focus-visible:anel-foco dark:hover:text-brand-300">
                            {m.nome || 'Sem nome'}
                          </AppLink>
                          <div className="mt-0.5 text-[12px] text-muted-foreground">
                            {m.versao ? `Versão ${m.versao}` : 'Sem versão publicada'}
                            {m.atualizadoEm ? ` · editado em ${dia(m.atualizadoEm)}` : ''}
                            {m.atualizadoPorNome ? ` por ${m.atualizadoPorNome}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className={cn(TD, 'num')}>{camposUsados(m.blocos).length}</td>
                    <td className={TD}><Situacao m={m} /></td>
                    <td className={cn(TD, 'w-[120px]')}>
                      <div className="flex justify-end gap-1.5">
                        <RowAction icon={<Copy size={14} />} title={`Duplicar ${m.nome}`} kind="neutral" onClick={() => duplicar(m)} />
                        {m.arquivado
                          ? <RowAction icon={<ArchiveRestore size={14} />} title={`Desarquivar ${m.nome}`} kind="neutral" onClick={() => arquivar(m, false)} />
                          : <RowAction icon={<Archive size={14} />} title={`Arquivar ${m.nome}`} kind="neutral" onClick={() => arquivar(m, true)} />}
                        {m.versao === 0 && <RowAction icon={<Trash2 size={14} />} title={`Apagar ${m.nome}`} kind="danger" onClick={() => setApagar(m)} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {arquivados.length > 0 && (
        <button
          type="button"
          onClick={() => setVerArquivados((v) => !v)}
          className="self-start text-[12.5px] font-semibold text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:anel-foco"
        >
          {verArquivados ? 'Esconder os arquivados' : `Ver os arquivados (${arquivados.length})`}
        </button>
      )}

      <FormDialog
        open={Boolean(novo)}
        onOpenChange={(o) => { if (!criando && !o) setNovo(null); }}
        title="Novo modelo de contrato"
        description="O modelo nasce como rascunho. Ele só vale depois de publicado."
        submitLabel="Criar e abrir"
        submitting={criando}
        submitDisabled={!String(novo?.nome || '').trim()}
        onSubmit={criarNovo}
      >
        <DialogField label="Nome">
          <input
            className={FIELD_INPUT}
            value={novo?.nome || ''}
            maxLength={NOME_MAX}
            autoFocus
            placeholder="Ex.: Contrato dos planos anuais"
            onChange={(e) => setNovo((s) => ({ ...s, nome: e.target.value }))}
          />
        </DialogField>
        <label className="flex items-start gap-2.5 text-[13px] text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-brand-600"
            checked={Boolean(novo?.exemplo)}
            onChange={(e) => setNovo((s) => ({ ...s, exemplo: e.target.checked }))}
          />
          <span>
            Começar com um texto de exemplo
            <span className="block text-[12px] text-muted-foreground">Um contrato curto com os campos já postos. Revise com o advogado da academia antes de publicar.</span>
          </span>
        </label>
      </FormDialog>

      <FormDialog
        open={Boolean(apagar)}
        onOpenChange={(o) => { if (!apagando && !o) setApagar(null); }}
        title="Apagar o modelo?"
        description={`"${apagar?.nome || ''}" nunca foi publicado, então nenhum contrato usa esse texto. Apagar não tem volta.`}
        submitLabel="Apagar"
        submitting={apagando}
        onSubmit={confirmarApagar}
      />

      <ImportarModelo open={importar} onOpenChange={setImportar} db={db} appUser={appUser} onCriado={abrir} />
    </div>
  );
}
