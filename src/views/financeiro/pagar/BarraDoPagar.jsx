// O mês, os filtros e o "Nova conta", no alto do Contas a pagar. Tudo mora no
// endereço; trocar de mês solta o dia escolhido, que era do mês de antes.
import { ListFilter, Plus, Tag } from 'lucide-react';
import { FilterChip, PeriodControl } from '../../dashboard/DashFilterBar.jsx';
import { MESES_A_FRENTE, MESES_ATRAS } from '../../../lib/notaFiscalMes.js';
import { somarMes } from '../../../lib/pay/conta.js';
import { CATEGORIAS, FILTROS_DE_SITUACAO, mesPorExtenso } from '../../../lib/contasPagar/contas.js';
import { BOTAO_CHEIO } from '../estilos.js';

const TODAS = '';
const OPCOES_DE_CATEGORIA = [{ key: TODAS, label: 'Todas as categorias' }, ...CATEGORIAS.map((c) => ({ key: c.id, label: c.nome }))];
const OPCOES_DE_SITUACAO = [{ key: TODAS, label: 'Todas' }, ...FILTROS_DE_SITUACAO.map((f) => ({ key: f.id, label: f.nome }))];
const nomeDa = (opcoes, v) => opcoes.find((o) => o.key === (v || TODAS))?.label;
const comMaiuscula = (s) => s.replace(/^./, (c) => c.toUpperCase());

export function BarraDoPagar({ params, hoje, onParams, onNova }) {
  const { mesNotas: mes, catPagar, sitPagar } = params;
  const atual = hoje.slice(0, 7);
  const primeiro = somarMes(atual, -MESES_ATRAS);
  const ultimo = somarMes(atual, MESES_A_FRENTE);
  const meses = Array.from({ length: MESES_ATRAS + MESES_A_FRENTE + 1 }, (_, i) => somarMes(ultimo, -i));
  const trocarMes = (m) => onParams({ mesNotas: m, diaPagar: null });
  return (
    <>
      <PeriodControl
        label={comMaiuscula(mesPorExtenso(mes))}
        options={meses.map((m) => ({ key: m, label: comMaiuscula(mesPorExtenso(m)), note: m === atual ? 'este mês' : undefined }))}
        value={mes}
        onPick={trocarMes}
        canPrev={mes > primeiro}
        onPrev={() => trocarMes(somarMes(mes, -1))}
        canNext={mes < ultimo}
        onNext={() => trocarMes(somarMes(mes, 1))}
        ariaLabel="Mês do vencimento"
      />
      <FilterChip icon={Tag} label="Categoria" valueText={catPagar ? nomeDa(OPCOES_DE_CATEGORIA, catPagar) : 'Todas'} active={Boolean(catPagar)} options={OPCOES_DE_CATEGORIA} value={catPagar || TODAS} onPick={(v) => onParams({ catPagar: v || null })} />
      <FilterChip icon={ListFilter} label="Situação" valueText={nomeDa(OPCOES_DE_SITUACAO, sitPagar)} active={Boolean(sitPagar)} options={OPCOES_DE_SITUACAO} value={sitPagar || TODAS} onPick={(v) => onParams({ sitPagar: v || null })} />
      {onNova && <button type="button" onClick={onNova} className={BOTAO_CHEIO}><Plus size={15} aria-hidden="true" /> Nova conta</button>}
    </>
  );
}
