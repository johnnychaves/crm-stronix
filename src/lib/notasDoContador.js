// O arquivo do mês para o contador: um ZIP com a planilha e o XML de cada nota
// (o contador da STRONIX pediu por ZIP, 23/12/2026). Os XML chegam em lotes pelo
// servidor, que é quem fala com o emissor; aqui se juntam.
import { COLUNAS_DO_CONTADOR, linhasDoContador } from './notaFiscalMes.js';
import { toCsv } from './csvExport.js';
import { montarZip } from './zip.js';

// Quanto esperar quando o emissor pede um tempo, e quantas vezes seguidas sem
// andar até desistir.
const ESPERA_MS = 20 * 1000;
const PARADAS_MAX = 4;
const dormir = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

// Busca os XML do mês. `pedir` é o pedirNota; `aoAndar(feitos, total)` conta o
// caminho. Devolve { arquivos: [{ nome, xml }], faltaram }.
export async function buscarXmls(mes, { pedir, aoAndar = () => {}, esperar = dormir }) {
  const arquivos = [];
  let faltaram = 0;
  let depois = null;
  let paradas = 0;
  for (;;) {
    const r = await pedir('nota-xmls', { mes, depois });
    arquivos.push(...r.arquivos);
    faltaram += r.faltaram;
    aoAndar(arquivos.length + faltaram, r.total);
    if (r.acabou) return { arquivos, faltaram };
    paradas = r.proximo === depois ? paradas + 1 : 0;
    if (paradas >= PARADAS_MAX) throw new Error('O emissor não está respondendo. Tente de novo daqui a pouco.');
    depois = r.proximo;
    if (r.espera) await esperar(ESPERA_MS);
  }
}

// O ZIP: a planilha na frente e os XML numa pasta.
export function zipDoContador(mes, notas, arquivos) {
  const planilha = `\uFEFF${toCsv(linhasDoContador(notas), COLUNAS_DO_CONTADOR)}`;
  return montarZip([
    { nome: `notas-fiscais-${mes}.csv`, texto: planilha },
    ...arquivos.map((a) => ({ nome: `xml/${a.nome}`, texto: a.xml })),
  ]);
}

// A frase de depois de baixar.
export function resultadoDoZip({ arquivos, faltaram }) {
  const n = arquivos.length;
  const levou = n === 1 ? 'A planilha e 1 XML foram no arquivo.' : `A planilha e ${n} XML foram no arquivo.`;
  if (!faltaram) return { ok: true, texto: levou };
  const falta = faltaram === 1 ? 'Faltou 1 XML que o emissor não entregou' : `Faltaram ${faltaram} XML que o emissor não entregou`;
  return { ok: false, texto: `${n ? levou : 'Só a planilha foi no arquivo.'} ${falta}. Baixe de novo mais tarde.` };
}
