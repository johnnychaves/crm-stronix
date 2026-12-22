// As ações de uma nota fiscal, as mesmas na aba Notas fiscais, no Ver
// recebimento e na ficha: abrir o PDF e o XML, emitir, tentar de novo, enviar
// ao aluno e cancelar. Quem chama desenha; a situação nova chega pela leitura
// ao vivo. `ocupadas` são os ids com pedido em andamento.
import { useCallback, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { pedirNota, resultadoDaNota } from '../lib/notaFiscalApi.js';
import { pdfDaNota, xmlDaNota } from '../lib/notaFiscalMes.js';

const abrir = (url) => window.open(url, '_blank', 'noopener,noreferrer');

export function useAcoesDaNota() {
  const toast = useToast();
  const emAndamento = useRef(new Set());
  const [ocupadas, setOcupadas] = useState(() => new Set());
  const [cancelando, setCancelando] = useState(null);

  const comTrava = useCallback(async (id, fn) => {
    if (emAndamento.current.has(id)) return undefined;
    emAndamento.current.add(id);
    setOcupadas(new Set(emAndamento.current));
    try {
      return await fn();
    } finally {
      emAndamento.current.delete(id);
      setOcupadas(new Set(emAndamento.current));
    }
  }, []);

  const emitir = useCallback((nota) => comTrava(nota.id, async () => {
    try {
      const { nota: depois } = await pedirNota('nota-emitir', { notaId: nota.id });
      const r = resultadoDaNota(depois);
      if (r.ok) toast.success(r.texto); else toast.error(r.texto);
    } catch (e) { toast.error(e.message); }
  }), [comTrava, toast]);

  // Uma por vez, para não passar do limite do emissor. A recusa de um pedido
  // (chave, limite, permissão) para tudo: as outras teriam a mesma resposta.
  const emitirTodas = useCallback(async (notas) => {
    let foram = 0;
    let recusadas = 0;
    for (const nota of notas) {
      try {
        const r = await comTrava(nota.id, () => pedirNota('nota-emitir', { notaId: nota.id }));
        if (!r) continue;
        if (r.nota?.status === 'erro') recusadas += 1; else foram += 1;
      } catch (e) {
        if (e.codigo === 'mudou') continue; // outra pessoa já emitiu
        toast.error(foram ? `${foram} de ${notas.length} notas foram. Parou aqui: ${e.message}` : e.message);
        return;
      }
    }
    if (recusadas) toast.error(`${recusadas} ${recusadas === 1 ? 'nota não saiu' : 'notas não saíram'}. O motivo está em cada linha.`);
    else if (foram) toast.success(foram === 1 ? '1 nota foi para a prefeitura.' : `${foram} notas foram para a prefeitura.`);
  }, [comTrava, toast]);

  const enviar = useCallback((nota) => comTrava(nota.id, async () => {
    try {
      const { para } = await pedirNota('nota-email', { notaId: nota.id });
      toast.success(para ? `Nota enviada para ${para}.` : 'Nota enviada ao aluno.');
    } catch (e) { toast.error(e.message); }
  }), [comTrava, toast]);

  // Lança o erro para a janela mostrar a frase do servidor.
  const confirmarCancelar = useCallback(async (motivo) => {
    const emitida = cancelando.status === 'autorizada';
    const { nota } = await pedirNota(emitida ? 'nota-cancelar' : 'nota-dispensar', { notaId: cancelando.id, motivo });
    if (!emitida) toast.success('Essa nota não vai sair.');
    else toast.success(nota?.status === 'cancelada' ? 'Nota cancelada.' : 'Cancelamento pedido. A resposta da prefeitura aparece aqui.');
    setCancelando(null);
  }, [cancelando, toast]);

  // Devolve true quando a ação era desta lista.
  const agir = useCallback((tipo, arg) => {
    if (tipo === 'emitir' || tipo === 'tentar') emitir(arg);
    else if (tipo === 'emitir-todas') emitirTodas(arg);
    else if (tipo === 'enviar') enviar(arg);
    else if (tipo === 'cancelar') setCancelando(arg);
    else if (tipo === 'pdf' || tipo === 'xml') {
      const url = tipo === 'pdf' ? pdfDaNota(arg) : xmlDaNota(arg);
      if (url) abrir(url); else toast.error('O emissor ainda não mandou o arquivo desta nota.');
    } else return false;
    return true;
  }, [emitir, emitirTodas, enviar, toast]);

  return { agir, ocupadas, cancelando, fecharCancelar: () => setCancelando(null), confirmarCancelar };
}
