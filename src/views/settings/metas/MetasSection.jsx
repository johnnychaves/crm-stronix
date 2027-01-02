// Configurações → Vendas → Metas, só com o Stronix 2.0 (spec 2026-11-29-comissao-no-
// contrato-e-metas, Partes 2 e 3). O mês e a meta aberta moram no endereço
// (`mes` e `meta`, na tabela `settings` do screenParams). A página é a lista das
// metas do mês, medidas pelo medirMetas com os contratos do App e, quando há
// meta de receita, os títulos pagos do mês. Clicar numa abre os detalhes na
// gaveta (MetaDetalhe), com o "Editar meta", que abre o editor em passos
// (EditorDaMeta). O mês sem metas oferece o "Copiar do mês anterior". Embaixo
// ficam os níveis da academia (NiveisDialog), que a medida e o editor leem.
import { donoFiltro } from '../../../lib/acesso.js';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus } from 'lucide-react';
import { addMonthsToKey, monthKeyOf, monthLabel, monthText } from '../../../lib/operacional/month.js';
import { limitesDasMetas } from '../../../lib/screenParams.js';
import { normalizeContracts } from '../../../lib/operacional/base.js';
import { copiarMetas, nomeDaMeta, vendedoresDaDivisao } from '../../../lib/metas/metas.js';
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
import { Button } from '../../../components/gestao/button.jsx';
import { AoLadoDoTitulo, Aviso, Bloco, Gaveta } from '../../configuracoes/pecas.jsx';
import { EditorDaMeta } from './EditorDaMeta.jsx';
import { MetasLista } from './MetasLista.jsx';
import { MetaDetalhe } from './MetaDetalhe.jsx';
import { MesAnoBalao } from './MesAnoBalao.jsx';
import { NiveisDialog } from './NiveisDialog.jsx';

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
  const escolhida = (!falhou && !carregando && medidas.find((m) => m.id === filtros.metaEscolhida)) || null;
  // A gaveta sai deslizando: até ela sumir, continua com a última meta aberta.
  const [ultima, setUltima] = useState(null);
  if (escolhida && escolhida.id !== ultima) setUltima(escolhida.id);
  const mostrada = escolhida || medidas?.find((m) => m.id === ultima) || null;
  const { config: cfgComissao, regras: regrasComissao } = useComissoes({ db, active: listenersActive });
  const premios = useMemo(() => {
    if (!mostrada || !regrasComissao) return null;
    const nomes = Object.fromEntries((usersList || []).map((u) => [u.id, u.name]));
    return premiosDaMeta({ regras: regrasComissao, config: cfgComissao, medida: mostrada, nomes, planos });
  }, [mostrada, regrasComissao, cfgComissao, usersList, planos]);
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

  const novaMeta = (
    <Button size="lg" disabled={metas == null || !niveisCarregados} onClick={() => setEditor({ meta: null })}>
      <Plus data-icon="inline-start" /> Nova meta
    </Button>
  );

  return (
    <>
      <AoLadoDoTitulo>
        <span className="flex items-center gap-1">
          <Button variant="ghost" size="icon-lg" aria-label="Mês anterior" disabled={mes <= limites.primeiro} onClick={() => trocarMes(-1)}><ChevronLeft /></Button>
          <MesAnoBalao db={db} mes={mes} limites={limites} onEscolher={irPara} />
          <span className="sr-only" aria-live="polite">{monthText(mes)}</span>
          <Button variant="ghost" size="icon-lg" aria-label="Mês seguinte" disabled={mes >= limites.ultimo} onClick={() => trocarMes(1)}><ChevronRight /></Button>
        </span>
      </AoLadoDoTitulo>

      {falhou ? (
        <Aviso>Não deu para ler as metas. Recarregue a página.</Aviso>
      ) : carregando ? (
        <Aviso>Carregando as metas…</Aviso>
      ) : (
        <Bloco ajuda={medidas.length ? 'Abra uma meta para ver a parte de cada um.' : `Nenhuma meta em ${monthText(mes, { capitalized: false })}.`} acao={novaMeta}>
          {medidas.length > 0
            ? <MetasLista medidas={medidas} onAbrir={(id) => setFiltros({ metaEscolhida: id })} planos={planos} />
            : podeCopiar && <Button variant="secondary" size="lg" className="mt-3" onClick={copiar} disabled={copiando}>Copiar de {nomeAnterior}</Button>}
        </Bloco>
      )}

      <Bloco
        nome="Níveis"
        ajuda="Passou da meta, vale o nível seguinte. Os nomes valem para todas as metas."
        acao={<Button variant="secondary" size="lg" onClick={() => setEditandoNiveis(true)} disabled={!niveisCarregados}>Mudar os níveis</Button>}
      >
        <ol>
          {niveis.map((n, i) => (
            <li key={n.id} className="flex min-h-12 items-center gap-3.5 border-b border-border text-[16px] last:border-b-0">
              <span className="w-5 text-muted-foreground tabular-nums">{i + 1}</span>{n.nome}
            </li>
          ))}
        </ol>
      </Bloco>

      <Gaveta
        aberta={Boolean(escolhida)}
        fechar={() => setFiltros({ metaEscolhida: null })}
        titulo={mostrada ? nomeDaMeta(mostrada, planos) : 'Meta'}
        rodape={mostrada && (
          <Button size="lg" className="ml-auto" onClick={() => setEditor({ meta: (metas || []).find((x) => x.id === mostrada.id) || null })}>
            <Pencil data-icon="inline-start" /> Editar meta
          </Button>
        )}
      >
        {mostrada && (
          <MetaDetalhe
            key={`${mes}:${mostrada.id}`}
            medida={mostrada}
            janela={janela}
            planos={planos}
            nomeDe={nomeDe}
            premios={premios}
            alto={cfgComissao?.niveisMeta !== 'soma'}
          />
        )}
      </Gaveta>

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
    </>
  );
}
