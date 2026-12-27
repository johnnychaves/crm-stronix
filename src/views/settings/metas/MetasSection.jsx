// Configurações → Administrativo → Metas da academia, só com o Stronix 2.0
// (spec 2026-11-29-comissao-no-contrato-e-metas, Partes 2 e 3). O mês e a meta
// escolhida moram no endereço (`mes` e `meta`, na tabela `settings` do
// screenParams), com as setas. O corpo é a proposta B do mockup: a lista das
// metas com os anéis e o painel escuro da meta escolhida, medidos pelo
// medirMetas com os contratos do App e, quando há meta de receita, os títulos
// pagos do mês. O "Nova meta" do cabeçalho e o "Editar meta" do painel abrem o
// editor em passos (EditorDaMeta), direto no primeiro passo; o mês sem metas
// oferece o "Nova meta" e o "Copiar do mês anterior" no próprio quadro (layout
// de 30/11/2026, opção B). O botão Níveis das metas abre a lista de níveis da
// academia (NiveisDialog, spec 2026-11-29-niveis-de-meta), que a medida e o
// editor leem.
// O painel mostra também o prêmio da equipe de cada nível e como ele se divide
// agora (premiosDaMeta, spec 2026-11-29-premio-da-equipe).
import { donoFiltro } from '../../../lib/acesso.js';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Layers, Plus } from 'lucide-react';
import { addMonthsToKey, monthKeyOf, monthLabel, monthText } from '../../../lib/operacional/month.js';
import { limitesDasMetas } from '../../../lib/screenParams.js';
import { normalizeContracts } from '../../../lib/operacional/base.js';
import { copiarMetas, vendedoresDaDivisao } from '../../../lib/metas/metas.js';
import { copiarMesAnterior } from '../../../lib/metas/metasWrites.js';
import { janelaDoMes, medirMetas } from '../../../lib/metas/medir.js';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { useScreenParams } from '../../../hooks/useScreenParams.js';
import { useMetasDoMes } from '../../../hooks/useMetasDoMes.js';
import { useMinuteClock } from '../../../hooks/useMinuteClock.js';
import { useTitulosPagosDoMes } from '../../../hooks/useTitulosPagosDoMes.js';
import { useTitulosDoFit } from '../../../hooks/useTitulosDoFit.js';
import { useNiveisDaAcademia } from '../../../hooks/useNiveisDaAcademia.js';
import { useComissoes } from '../../../hooks/useComissoes.js';
import { premiosDaMeta } from '../../../lib/comissoes/calcular.js';
import { SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { EmptyState, SettingsBtn } from '../settingsBits.jsx';
import { EditorDaMeta } from './EditorDaMeta.jsx';
import { MetasLista } from './MetasLista.jsx';
import { MetaPainel } from './MetaPainel.jsx';
import { MesAnoBalao } from './MesAnoBalao.jsx';
import { NiveisDialog } from './NiveisDialog.jsx';

const SETA = 'grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground outline-none focus-visible:anel-foco disabled:opacity-40 disabled:hover:bg-transparent';

// `agora` só para teste.
export function MetasSection({ db, appUser, planos, usersList, listenersActive = true, agora = null, contratosEstado = 'pronto' }) {
  const relogio = useMinuteClock();
  const instante = agora || relogio;
  const atual = monthKeyOf(instante);
  const [mesLido] = useScreenParams('settings', useMemo(() => ({ currentKey: atual }), [atual]));
  const mes = mesLido.mesMetas || atual;
  const toast = useToast();
  // null fechado; { meta: null } é meta nova, e { meta } edita a meta.
  const [editor, setEditor] = useState(null);
  const [copiando, setCopiando] = useState(false);
  const [editandoNiveis, setEditandoNiveis] = useState(false);
  const { niveis, carregado: niveisCarregados } = useNiveisDaAcademia({ db, active: listenersActive });

  const doMes = useMetasDoMes({ db, mes, active: listenersActive });
  // O mês anterior só é lido com o mês aberto vazio, para o "Copiar de outubro".
  const doAnterior = useMetasDoMes({ db, mes: addMonthsToKey(mes, -1), active: listenersActive && doMes.metas?.length === 0 });
  const metas = doMes.metas;
  const metaIds = useMemo(() => (metas || []).map((m) => m.id), [metas]);
  const ctx = useMemo(() => ({ currentKey: atual, metaIds }), [atual, metaIds]);
  const [filtros, setFiltros] = useScreenParams('settings', ctx);
  const vendedores = useMemo(() => vendedoresDaDivisao(usersList), [usersList]);
  const nomeDe = (id) => (usersList || []).find((u) => u.id === id)?.name;

  const { contratos } = useGeneralConfig();
  const normalizados = useMemo(() => normalizeContracts(contratos), [contratos]);
  const precisaTitulos = (metas || []).some((m) => m.tipo === 'receita');
  const dono = donoFiltro(appUser, 'financeiro');
  const titulos = useTitulosPagosDoMes({ db, mes, dono, active: listenersActive && precisaTitulos });
  // Quem só vê os dele não lê todas as mensalidades do Fit.
  const precisaFit = !dono && (metas || []).some((m) => m.tipo === 'faturamento');
  const fit = useTitulosDoFit({ db, desde: `${mes}-01`, ate: `${mes}-31`, active: listenersActive && precisaFit });
  const janela = useMemo(() => janelaDoMes(mes, instante), [mes, instante]);
  const medidas = useMemo(
    () => (metas ? medirMetas({ metas, mes, agora: instante, contratos: normalizados, titulos: titulos || [], fit, niveis }) : null),
    [metas, mes, instante, normalizados, titulos, fit, niveis]
  );
  // Sem os contratos lidos, toda meta apareceria zerada.
  const semContratos = Boolean(metas?.length) && contratosEstado !== 'pronto';
  const falhou = doMes.erro || (semContratos && contratosEstado === 'erro');
  const carregando = semContratos || medidas == null || (precisaTitulos && titulos == null) || (precisaFit && fit == null);
  const escolhida = medidas?.find((m) => m.id === filtros.metaEscolhida) || medidas?.[0] || null;
  const { config: cfgComissao, regras: regrasComissao } = useComissoes({ db, active: listenersActive });
  const premios = useMemo(() => {
    if (!escolhida || !regrasComissao) return null;
    const nomes = Object.fromEntries((usersList || []).map((u) => [u.id, u.name]));
    return premiosDaMeta({ regras: regrasComissao, config: cfgComissao, medida: escolhida, nomes, planos });
  }, [escolhida, regrasComissao, cfgComissao, usersList, planos]);
  // As setas e o balão de mês e ano vão de 12 meses para trás até dezembro do
  // ano seguinte, os limites do endereço (limitesDasMetas).
  const limites = limitesDasMetas(atual);
  const irPara = (key) => setFiltros({ mesMetas: key, metaEscolhida: null });
  const trocarMes = (passo) => irPara(addMonthsToKey(mes, passo));
  const nomeAnterior = monthLabel(addMonthsToKey(mes, -1), { capitalized: false, withYear: false });
  const podeCopiar = metas != null && metas.length === 0 && (doAnterior.metas || []).length > 0;
  const copiar = async () => {
    if (copiando) return;
    setCopiando(true);
    try {
      await copiarMesAnterior({ db, mes, metas: copiarMetas(doAnterior.metas, vendedores.map((u) => u.id), niveis.map((n) => n.id)), appUser });
      toast.success(`Metas de ${nomeAnterior} copiadas.`);
    } catch (e) {
      if (!e?.code) console.error('Erro ao copiar as metas:', e);
      toast.error(e?.code ? e.message : 'Não foi possível copiar. Tente de novo.');
    } finally {
      setCopiando(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Metas da academia"
        hint="O que a academia quer alcançar no mês."
      >
        <div className="inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-[3px]">
          <button type="button" aria-label="Mês anterior" disabled={mes <= limites.primeiro} onClick={() => trocarMes(-1)} className={SETA}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <MesAnoBalao db={db} mes={mes} limites={limites} onEscolher={irPara} />
          <span className="sr-only" aria-live="polite">{monthText(mes)}</span>
          <button type="button" aria-label="Mês seguinte" disabled={mes >= limites.ultimo} onClick={() => trocarMes(1)} className={SETA}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
        <SettingsBtn kind="ghost" size={36} icon={<Layers size={13} />} onClick={() => setEditandoNiveis(true)} disabled={!niveisCarregados}>
          Níveis das metas
        </SettingsBtn>
        <SettingsBtn kind="primary" size={36} icon={<Plus size={13} />} onClick={() => setEditor({ meta: null })} disabled={metas == null || !niveisCarregados}>
          Nova meta
        </SettingsBtn>
      </SettingsSectionHeader>

      {falhou || carregando || medidas.length === 0 ? (
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
          {falhou ? (
            <EmptyState>Não deu para ler as metas. Recarregue a página.</EmptyState>
          ) : carregando ? (
            <EmptyState>Carregando as metas…</EmptyState>
          ) : (
            <div className="px-5 pb-10 pt-12 text-center">
              <p className="text-[12.5px] text-muted-foreground">Nenhuma meta em {monthText(mes, { capitalized: false })}.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <SettingsBtn kind="primary" icon={<Plus size={13} />} onClick={() => setEditor({ meta: null })} disabled={!niveisCarregados}>Nova meta</SettingsBtn>
                {podeCopiar && <SettingsBtn onClick={copiar} disabled={copiando}>Copiar de {nomeAnterior}</SettingsBtn>}
              </div>
            </div>
          )}
        </section>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <MetasLista medidas={medidas} escolhida={escolhida.id} onEscolher={(id) => setFiltros({ metaEscolhida: id })} planos={planos} niveis={niveis} />
          <MetaPainel
            key={`${mes}:${escolhida.id}`}
            medida={escolhida}
            janela={janela}
            planos={planos}
            nomeDe={nomeDe}
            niveis={niveis}
            premios={premios}
            alto={cfgComissao?.niveisMeta !== 'soma'}
            onEditar={() => setEditor({ meta: (metas || []).find((m) => m.id === escolhida.id) || null })}
          />
        </div>
      )}

      {editor && (
        <EditorDaMeta
          db={db}
          appUser={appUser}
          mes={mes}
          metas={metas}
          meta={editor.meta}
          planos={planos}
          vendedores={vendedores}
          niveis={niveis}
          onClose={() => setEditor(null)}
        />
      )}
      {editandoNiveis && <NiveisDialog db={db} appUser={appUser} niveis={niveis} onClose={() => setEditandoNiveis(false)} />}
    </div>
  );
}
