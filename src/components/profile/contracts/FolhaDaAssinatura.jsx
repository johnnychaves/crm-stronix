import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { quandoAssinou } from '../../../lib/contratoModelos/assinatura.js';
import { DocumentoContrato } from '../../../views/settings/modelosContrato/DocumentoContrato.jsx';

// A folha impressa (Salvar em PDF): o texto assinado e o registro, num portal
// no body. O CSS de impressão do index.css esconde o resto da página quando a
// folha está lá (o mesmo dos relatórios).
export function FolhaDaAssinatura({ linha, onFim }) {
  const fimRef = useRef(onFim);
  useEffect(() => { fimRef.current = onFim; });
  useEffect(() => {
    const fim = () => fimRef.current();
    window.addEventListener('afterprint', fim);
    const t = setTimeout(() => window.print(), 50);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', fim); };
  }, []);
  const a = linha.assinatura;
  return createPortal(
    <div data-relatorio-impresso="" className="hidden print:block">
      <style>{'@page { size: A4; margin: 14mm; }'}</style>
      <DocumentoContrato blocos={linha.blocos} className="max-w-none px-0 py-0 shadow-none ring-0 sm:px-0 sm:py-0" />
      {a && (
        <div className="mt-6 break-inside-avoid rounded-md border border-slate-300 p-4 text-[11pt] text-slate-900">
          <p className="font-bold">Assinado eletronicamente</p>
          {a.desenho && <img src={a.desenho} alt="" className="mt-2 h-20 object-contain" />}
          <p className="mt-2">{a.nome} · CPF {a.cpfFinal} · {quandoAssinou(new Date(a.em).toISOString())} (horário de Brasília)</p>
          <p>Contrato {linha.codigo}{linha.versao ? ` · versão ${linha.versao}` : ''} · código do texto {String(a.hash || '').slice(0, 16)}</p>
          <p className="mt-1 text-[9pt] text-slate-600">Assinatura eletrônica com conferência do CPF e da data de nascimento (MP 2.200-2/2001, art. 10, § 2º, e Lei 14.063/2020).</p>
        </div>
      )}
    </div>,
    document.body,
  );
}
