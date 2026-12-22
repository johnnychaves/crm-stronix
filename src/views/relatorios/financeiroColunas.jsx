// As peças comuns das telas do Financeiro nos Relatórios: a aba de recorte em
// dinheiro, as células de valor e o aviso de quem tem "Só os dele".
import { emReais, emReaisInteiros } from '../../lib/relatorios/financeiro/comum.js';

export const NUM = 'num whitespace-nowrap';
const VAZIO = <span className="text-muted-foreground">—</span>;
export const AVISO_SO_MINHAS = 'Aqui estão só as parcelas dos seus clientes.';

export const abaEmDinheiro = (value, label, rows, emptyText) => ({ value, label, rows, emptyText, format: emReaisInteiros });
// Sem valor (a taxa do Pix, que não existe, ou a que não foi registrada) sai em traço.
export const colValor = (key, label, campo, className) => ({
  key,
  label,
  className: NUM,
  render: (r) => (!r[campo] ? VAZIO : <span className={className}>{emReais(r[campo])}</span>),
});
export const FORTE = 'font-semibold text-foreground';
