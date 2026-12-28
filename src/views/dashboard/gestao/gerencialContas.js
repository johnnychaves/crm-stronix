// Contas pequenas que os quadros e a gaveta do Gerencial da Gestão dividem.
import { fmtNum } from '../../../lib/format.js';
import { TOM } from './cores.js';

export const quantos = (n, um, varios) => `${fmtNum(n)} ${n === 1 ? um : varios}`;
export const contratos = (n) => quantos(n, 'contrato', 'contratos');
export const soma = (lista, de) => lista.reduce((s, x) => s + (Number(de(x)) || 0), 0);
export const parteDe = (v, total) => (total > 0 ? Math.round(((Number(v) || 0) / total) * 100) : 0);

export const TIPOS = {
  nova: { nome: 'Matrícula nova', tom: TOM.cheio },
  renovacao: { nome: 'Renovação', tom: TOM.medio },
  upgrade: { nome: 'Upgrade', tom: TOM.claro },
  retorno: { nome: 'Retorno de ex-cliente', tom: TOM.resto },
};

// Contrato sem valor entra na contagem e fica fora do valor.
export const pessoasDe = (h) => (Number(h.count) || 0) + (Number(h.blind) || 0);
