// Os filtros de Clientes da Gestão: consultor, plano e risco. No computador
// ficam no alto à direita; no celular, num balão (`largo`). A situação não está
// aqui: o filtro dela é a faixa da carteira.
import { Filtro, FiltrosDaTela } from '../lista/filtros.jsx';
import { NOME_DO_RISCO } from '../../lib/riscoNaLista.js';
import { RISCOS } from '../../lib/screenParams.js';
import { PONTO_DO_RISCO } from './aparencia.js';

const ITENS_DO_RISCO = RISCOS.map((id) => ({ id, name: NOME_DO_RISCO[id], ponto: PONTO_DO_RISCO[id] }));

function Controles({ lista, euId, largo = false }) {
  const { sellers, consultantFilters, planItems, planSel, setPlanFilters, riscoOn, riscoFilters, setParams } = lista;
  return (
    <>
      <Filtro
        rotulo="Consultor" limpar="Toda a equipe" largo={largo}
        itens={sellers.map((u) => ({ id: u.id, name: u.name, nota: u.id === euId ? 'você' : null }))}
        curto={(u) => (u.name || '').split(' ')[0] || 'Consultor'}
        valor={consultantFilters} onValor={(ids) => setParams({ resp: ids })}
      />
      {planItems.length > 0 && <Filtro rotulo="Plano" limpar="Todos os planos" itens={planItems} valor={planSel} onValor={setPlanFilters} largo={largo} />}
      {riscoOn && (
        <Filtro
          rotulo="Risco" limpar="Todos os clientes" itens={ITENS_DO_RISCO} largo={largo}
          curto={(r) => (r.id === 'sem_vir' ? r.name : `Risco ${r.name.toLowerCase()}`)}
          valor={riscoFilters} onValor={(ids) => setParams({ risco: ids })}
        />
      )}
    </>
  );
}

export const FiltrosDeClientes = ({ lista, euId }) => (
  <FiltrosDaTela ativo={lista.hasPillFilters}>
    {(largo) => <Controles lista={lista} euId={euId} largo={largo} />}
  </FiltrosDaTela>
);
