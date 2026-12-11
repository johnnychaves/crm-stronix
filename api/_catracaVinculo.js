// O vínculo entre o código do cliente na Next Fit e o aluno do Stronilead.
// Puro: o handler lê os alunos e grava o resultado. O CPF e o nome chegam
// embaralhados (HMAC-SHA256 com a chave da integração como segredo), então quem
// não é aluno do Stronilead nunca aparece em claro. O programa da catraca tem
// uma cópia pequena de cpfDigitos, nomeChave e embaralhar, e um teste compara
// as duas (src/lib/__tests__/catracaEspelho.test.js).
import { createHmac } from 'node:crypto';
import { nomeChave } from '../src/lib/faltosos/nextfitArquivos.js';
import { MAXIMOS } from './_catracaMensagens.js';
import { MOTIVO_CONFLITO } from '../src/lib/catracaIntegration.js';

export const HMAC_RE = /^[0-9a-f]{64}$/;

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

const juntar = (mapa, k, v) => {
  if (!mapa.has(k)) mapa.set(k, []);
  mapa.get(k).push(v);
};
const contar = (lista) => lista.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());

// clientes: [{ idCliente, cpf (hmac|null), nome (hmac|null), ativo }]
// leads: [{ id, name, cpfDigits }]
// Devolve { vinculos: [{ idCliente, leadId, por }], conflitos: [idCliente],
// motivos: { [idCliente]: MOTIVO_CONFLITO (src/lib/catracaIntegration.js) }, semVinculo: [idCliente] }.
// Cliente que não casa só entra em semVinculo quando tem contrato valendo.
//
// CPF repetido na Next Fit (cadastro duplicado) liga o único cadastro com
// contrato valendo, porque a catraca só libera quem tem contrato: é por ele que
// o aluno passa. Os outros cadastros do CPF continuam em conflito.
export function casarClientes({ clientes, leads, chave }) {
  const leadsPorCpf = new Map();
  const leadsPorNome = new Map();
  const leadsSemCpf = new Set();
  for (const l of leads) {
    const hc = hashDoCpf(chave, l.cpfDigits);
    if (hc) juntar(leadsPorCpf, hc, l.id);
    else leadsSemCpf.add(l.id);
    const hn = hashDoNome(chave, l.name);
    if (hn) juntar(leadsPorNome, hn, l.id);
  }
  const clientesPorCpf = contar(clientes.map((c) => c.cpf).filter(Boolean));
  const ativosPorCpf = contar(clientes.filter((c) => c.ativo).map((c) => c.cpf).filter(Boolean));
  const clientesPorNome = contar(clientes.map((c) => c.nome).filter(Boolean));

  const vinculos = [];
  const conflitos = [];
  const motivos = {};
  const emConflito = (idCliente, motivo) => {
    conflitos.push(idCliente);
    motivos[idCliente] = motivo;
  };
  const semVinculo = [];
  for (const c of clientes) {
    const doCpf = c.cpf ? leadsPorCpf.get(c.cpf) || [] : [];
    const unicoDoCpf = clientesPorCpf.get(c.cpf) === 1 || (c.ativo && ativosPorCpf.get(c.cpf) === 1);
    if (doCpf.length === 1 && unicoDoCpf) {
      vinculos.push({ idCliente: c.idCliente, leadId: doCpf[0], por: 'cpf' });
      continue;
    }
    if (doCpf.length > 0) {
      emConflito(c.idCliente, doCpf.length > 1 ? MOTIVO_CONFLITO.CPF_NOS_ALUNOS : MOTIVO_CONFLITO.CPF_NA_NEXTFIT);
      continue;
    }
    // Pelo nome, só quando um dos lados não tem CPF: o cliente sem CPF casa com
    // qualquer aluno de mesmo nome, e o cliente com CPF só com aluno sem CPF.
    const doNome = (c.nome ? leadsPorNome.get(c.nome) || [] : []).filter((id) => !c.cpf || leadsSemCpf.has(id));
    const nomesIguais = c.nome ? clientesPorNome.get(c.nome) : 0;
    if (doNome.length === 1 && nomesIguais === 1) {
      vinculos.push({ idCliente: c.idCliente, leadId: doNome[0], por: 'nome' });
      continue;
    }
    if (doNome.length > 1 || (doNome.length === 1 && nomesIguais > 1)) {
      emConflito(c.idCliente, MOTIVO_CONFLITO.NOME);
      continue;
    }
    if (c.ativo) semVinculo.push(c.idCliente);
  }
  return { vinculos, conflitos, motivos, semVinculo };
}

const idValido = (n) => Number.isInteger(n) && n >= 1 && n <= 2147483647;

// O pedido catraca-vinculos. Devolve a lista limpa, ou null se qualquer item
// estiver fora do formato.
export function lerClientes(lista) {
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAXIMOS.clientes) return null;
  const vistos = new Set();
  const saida = [];
  for (const c of lista) {
    if (!idValido(c?.idCliente) || vistos.has(c.idCliente) || typeof c.ativo !== 'boolean') return null;
    const hmac = (v) => (v === null || v === undefined ? null : (typeof v === 'string' && HMAC_RE.test(v) ? v : false));
    const cpf = hmac(c.cpf);
    const nome = hmac(c.nome);
    if (cpf === false || nome === false) return null;
    vistos.add(c.idCliente);
    saida.push({ idCliente: c.idCliente, cpf, nome, ativo: c.ativo });
  }
  return saida;
}

const limparNome = (texto) => Array.from(
  String(texto).replace(/[‪-‮⁦-⁩]/g, '').replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim(),
).slice(0, 100).join('').trim();

// O pedido catraca-rotulos: o nome em claro, só de quem ficou sem vínculo.
export function lerRotulos(lista) {
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAXIMOS.rotulos) return null;
  const saida = [];
  for (const r of lista) {
    if (!idValido(r?.idCliente) || typeof r.nome !== 'string') return null;
    const nome = limparNome(r.nome);
    if (!nome) return null;
    saida.push({ idCliente: r.idCliente, nome });
  }
  return saida;
}
