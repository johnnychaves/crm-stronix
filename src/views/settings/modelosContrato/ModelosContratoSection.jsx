// Configurações → Vendas → Contrato para assinar (STRONIX Gestão): a lista dos
// modelos e, com um modelo no endereço, o editor dele. Qual plano usa qual
// modelo se escolhe no próprio plano.
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Archive, ArchiveRestore, Copy, Plus, Trash2, Upload } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { Checkbox } from '../../../components/gestao/checkbox.jsx';
import { Aviso, Bloco, LinhaQueAbre, MenuDaLinha } from '../../configuracoes/pecas.jsx';
import { hrefFor } from '../../../lib/routes.js';
import { hasModule, MODULES } from '../../../lib/modules.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { NOME_MAX } from '../../../lib/contratoModelos/documento.js';
import { modeloDeExemplo } from '../../../lib/contratoModelos/exemplo.js';
import { apagarModelo, arquivarModelo, criarModelo } from '../../../lib/contratoModelos/modelosWrites.js';
import { useModelosDeContrato } from '../../../hooks/useModelosDeContrato.js';
import { DialogField, EmptyState, FormDialog } from '../../configuracoes/bits.jsx';
import { FIELD_INPUT } from '../../configuracoes/estilos.js';
import { EditorDoModelo } from './EditorDoModelo.jsx';
import { ImportarModelo } from './ImportarModelo.jsx';

const RECADO = 'py-6 text-[15px] text-muted-foreground';
const dia = (d) => (d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');

// Quantos planos à venda mandam este modelo para o aluno assinar.
const usoTexto = (n) => (n === 0 ? 'Nenhum plano usa' : n === 1 ? 'Usado em 1 plano' : `Usado em ${n} planos`);

function situacaoDe(m) {
  if (m.arquivado) return 'Arquivado';
  return m.versao === 0 ? 'Rascunho' : `Versão ${m.versao}`;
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
        <div className="flex flex-col items-center gap-3 px-5 py-16 text-center">
          <p className="text-[14px] text-muted-foreground">Esse modelo não existe mais.</p>
          <AppLink to={listaHref} className="text-[14px] font-semibold text-foreground underline underline-offset-2">Ver os modelos</AppLink>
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

  const usoDe = (m) => (planos || []).filter((p) => p.active !== false && p.assinatura?.modeloId === m.id).length;

  return (
    <>
      <Bloco
        ajuda="Mudar um modelo não muda o que já foi enviado ou assinado."
        acao={(
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="lg" onClick={() => setImportar(true)}><Upload data-icon="inline-start" /> Importar arquivo</Button>
            <Button size="lg" onClick={() => setNovo({ nome: '', exemplo: false })}><Plus data-icon="inline-start" /> Novo modelo</Button>
          </div>
        )}
      >
        {erro && <p role="alert" className={RECADO}>Não deu para ler os modelos. Recarregue a página.</p>}
        {!erro && !modelos && <p className={RECADO}>Carregando os modelos…</p>}
        {!erro && modelos && lista.length === 0 && (
          <p className={RECADO}>
            {modelos.length ? 'Todos os modelos estão arquivados.' : 'Nenhum modelo ainda. Crie um novo ou importe o contrato que a academia já usa.'}
          </p>
        )}
        {!erro && lista.length > 0 && (
          <ul>
            {lista.map((m) => (
              <LinhaQueAbre
                key={m.id}
                to={modeloHref(m.id)}
                nome={m.nome || 'Sem nome'}
                sub={[usoTexto(usoDe(m)), m.atualizadoEm && `mudou em ${dia(m.atualizadoEm)}`].filter(Boolean).join(' · ')}
                valor={situacaoDe(m)}
                acoes={(
                  <MenuDaLinha
                    de={m.nome || 'Sem nome'}
                    itens={[
                      { nome: 'Duplicar', icone: Copy, fazer: () => duplicar(m) },
                      m.arquivado
                        ? { nome: 'Desarquivar', icone: ArchiveRestore, fazer: () => arquivar(m, false) }
                        : { nome: 'Arquivar', icone: Archive, fazer: () => arquivar(m, true) },
                      m.versao === 0 && { nome: 'Apagar', icone: Trash2, grave: true, fazer: () => setApagar(m) },
                    ]}
                  />
                )}
              >
                {!m.arquivado && m.versao > 0 && m.alterado && <span className="mt-0.5 block text-[14px]"><Aviso>Tem mudança que ainda não vale</Aviso></span>}
              </LinhaQueAbre>
            ))}
          </ul>
        )}
      </Bloco>
      {arquivados.length > 0 && (
        <Button variant="ghost" size="lg" className="mt-3 -ml-3 text-muted-foreground" onClick={() => setVerArquivados((v) => !v)}>
          {verArquivados ? 'Esconder os arquivados' : `Ver os arquivados (${arquivados.length})`}
        </Button>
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
        <label className="flex items-start gap-2.5 text-[15px] text-foreground">
          <Checkbox
            className="mt-0.5"
            checked={Boolean(novo?.exemplo)}
            onCheckedChange={(v) => setNovo((s) => ({ ...s, exemplo: v === true }))}
          />
          <span>
            Começar com um texto de exemplo
            <span className="block text-[13px] text-muted-foreground">Um contrato curto com os campos já postos. Revise com o advogado da academia antes de publicar.</span>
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
    </>
  );
}
