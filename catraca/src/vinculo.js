// Cópia do embaralhamento de api/_catracaVinculo.js (e da nomeChave de
// src/lib/faltosos/nextfitArquivos.js). O CPF e o nome saem do computador da
// recepção só embaralhados com a chave da integração. O
// src/lib/__tests__/catracaEspelho.test.js compara as duas cópias.
import { createHmac } from 'node:crypto';

export const nomeChave = (texto) => String(texto ?? '')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

export const cpfDigitos = (valor) => {
  const digitos = String(valor ?? '').replace(/\D/g, '');
  return digitos.length === 11 ? digitos : null;
};

export const embaralhar = (chave, tipo, valor) => createHmac('sha256', String(chave)).update(`${tipo}:${valor}`, 'utf8').digest('hex');

export const hashDoCpf = (chave, cpf) => {
  const digitos = cpfDigitos(cpf);
  return digitos ? embaralhar(chave, 'cpf', digitos) : null;
};

export const hashDoNome = (chave, nome) => {
  const k = nomeChave(nome);
  return k ? embaralhar(chave, 'nome', k) : null;
};
