// A conferência do dia: conta os documentos de cada coleção nos dois lados e
// lê uma amostra do espelho de novo no Firestore. Grava uma linha por medida
// em espelho.conferencias e devolve o resumo (só caminhos, nunca dados).

import { caminhoDaColecao, colunasDoCaminho } from './caminhos.js';
import { descobrir } from './descobrir.js';
import { linhaDoDoc } from './linha.js';
import { canonico } from './valores.js';
import { diaDeBrasilia } from './alerta.js';


const tenantDoPar = ({ pai, colecao }) =>
  colunasDoCaminho([...caminhoDaColecao(pai, colecao).split('/'), 'x']).tenant_id;

export async function conferir({ fs, banco, agora = () => new Date(), amostra = 50, pagina = 300 }) {
  const dia = diaDeBrasilia(agora());
  const linhas = [];

  const pares = await descobrir(fs, banco, { pagina });
  for (const par of pares) {
    linhas.push({
      tenant_id: tenantDoPar(par),
      colecao: caminhoDaColecao(par.pai, par.colecao),
      medida: 'documentos',
      firestore: await fs.contar(par.pai, par.colecao),
      espelho: await banco.contarAtivos(par.pai, par.colecao),
    });
  }

  let conferidos = 0;
  let iguais = 0;
  let mudaram = 0;
  const divergentes = [];
  for (const r of await banco.amostra(amostra)) {
    const doc = await fs.lerDocumento(r.caminho);
    const linha = doc ? linhaDoDoc(doc) : null;
    if (doc && doc.updateTime && Date.parse(doc.updateTime) > Date.parse(r.copiado_em)) {
      mudaram++;
      continue;
    }
    conferidos++;
    if (linha && canonico(linha.dados) === canonico(r.dados)) iguais++;
    else divergentes.push(r.caminho);
  }
  linhas.push({ tenant_id: null, colecao: '*', medida: 'amostra', firestore: conferidos, espelho: iguais });

  await banco.gravarConferencias(dia, linhas);
  const contagensErradas = linhas.filter((l) => l.medida === 'documentos' && l.firestore !== l.espelho);
  return {
    dia,
    conferidas: linhas.length - 1,
    contagensErradas: contagensErradas.map((l) => l.colecao),
    diferencas: contagensErradas.map(({ colecao, firestore, espelho }) => ({ colecao, firestore, espelho })),
    amostra: { conferidos, iguais, mudaram, divergentes },
  };
}
