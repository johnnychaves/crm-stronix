// As células do painel (cada uma filtra a lista) e as colunas comuns dos
// relatórios de Clientes.
import { fmtScreenDate } from '../../lib/relatorios/leads/base.js';
import { NameCell, CellText } from './ReportParts.jsx';

// As células do relatório viram botões da lista. A de key null é o total: ela
// limpa o filtro.
export const celulasDaLista = (report, onCut, compareText) => report.cells.map((c) => {
  const active = c.key === null ? report.cut === null : report.cut === c.key;
  return {
    ...c,
    key: c.key ?? 'total',
    label: c.name,
    active,
    onClick: () => onCut(c.key === null || active ? null : c.key),
    title: c.delta ? compareText ?? undefined : undefined,
  };
});

export const colNome = Object.freeze({
  key: 'nome', label: 'Nome', className: 'min-w-[10rem]', render: (r) => <NameCell id={r.leadId} name={r.name} />,
});
export const colTexto = (key, label, campo) => ({ key, label, render: (r) => <CellText text={r[campo]} /> });
export const colDia = (key, label, campo, year) => ({
  key, label, className: 'num whitespace-nowrap', render: (r) => fmtScreenDate(r[campo], year),
});
