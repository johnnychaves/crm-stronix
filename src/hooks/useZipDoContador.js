// O botão "Notas para o contador": junta os XML do mês pelo servidor e baixa um
// ZIP com eles e a planilha. Se os XML não vierem, a planilha vai sozinha.
// `baixando` é null ou { feitos, total }.
import { useCallback, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { baixarArquivo } from '../lib/csvExport.js';
import { pedirNota } from '../lib/notaFiscalApi.js';
import { buscarXmls, resultadoDoZip, zipDoContador } from '../lib/notasDoContador.js';

export function useZipDoContador() {
  const toast = useToast();
  const andando = useRef(false);
  const [baixando, setBaixando] = useState(null);

  const baixar = useCallback(async (mes, notas) => {
    if (andando.current) return;
    andando.current = true;
    setBaixando({ feitos: 0, total: 0 });
    const salvar = (arquivos) => baixarArquivo(`notas-fiscais-${mes}.zip`, new Blob([zipDoContador(mes, notas, arquivos)], { type: 'application/zip' }));
    try {
      const xmls = await buscarXmls(mes, { pedir: pedirNota, aoAndar: (feitos, total) => setBaixando({ feitos, total }) });
      salvar(xmls.arquivos);
      const r = resultadoDoZip(xmls);
      if (r.ok) toast.success(r.texto); else toast.error(r.texto);
    } catch (e) {
      salvar([]);
      toast.error(`Só a planilha foi no arquivo, sem os XML. ${e.message}`);
    } finally {
      andando.current = false;
      setBaixando(null);
    }
  }, [toast]);

  return { baixar, baixando };
}
