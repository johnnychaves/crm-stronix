// A parte da pessoa em cada meta do mês, para o "Suas metas do mês" da Meta
// diária (o cartão do Stronilead e o da STRONIX Gestão). Sem meta para ela, `minhas` é vazia.
import { donoFiltro } from '../lib/acesso.js';
import { useMemo } from 'react';
import { monthKeyOf } from '../lib/operacional/month.js';
import { normalizeContracts } from '../lib/operacional/base.js';
import { medirMetas, metasDaPessoa } from '../lib/metas/medir.js';
import { niveisDaMeta, pessoasDosNiveis } from '../lib/metas/niveis.js';
import { useNiveisDaAcademia } from './useNiveisDaAcademia.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useMetasDoMes } from './useMetasDoMes.js';
import { useTitulosPagosDoMes } from './useTitulosPagosDoMes.js';

export function useSuasMetas({ db, appUser, enabled = true, now }) {
  const mes = monthKeyOf(now || new Date());
  const { metas } = useMetasDoMes({ db, mes, active: enabled });
  const { contratos, planos } = useGeneralConfig();
  const { niveis } = useNiveisDaAcademia({ db, active: enabled });
  // Com "Só os dele" no Financeiro, a pessoa só lê as parcelas dos próprios
  // leads, e a Receita (pela venda) sairia errada: essa meta fica de fora.
  const soDele = Boolean(donoFiltro(appUser, 'financeiro'));
  const daPessoa = useMemo(
    () => (metas || []).filter((m) => pessoasDosNiveis(niveisDaMeta(m, niveis)).includes(appUser?.id) && !(soDele && m.tipo === 'receita')),
    [metas, niveis, appUser?.id, soDele]
  );
  const precisaTitulos = daPessoa.some((m) => m.tipo === 'receita');
  const titulos = useTitulosPagosDoMes({ db, mes, active: enabled && precisaTitulos });
  // Os contratos só são normalizados com meta para a pessoa, e não a cada minuto do relógio.
  const temMeta = daPessoa.length > 0;
  const normalizados = useMemo(() => (temMeta ? normalizeContracts(contratos) : []), [temMeta, contratos]);
  const minhas = useMemo(() => {
    if (!temMeta || (precisaTitulos && titulos == null)) return [];
    const medidas = medirMetas({ metas: daPessoa, mes, agora: now || new Date(), contratos: normalizados, titulos: titulos || [], niveis });
    return metasDaPessoa(medidas, appUser?.id);
  }, [temMeta, daPessoa, precisaTitulos, titulos, mes, now, normalizados, niveis, appUser?.id]);

  return {
    mes, planos, niveis, minhas,
  };
}
