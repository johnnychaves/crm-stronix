// A lista das metas do mês nas Configurações da Gestão: uma linha por meta, com a
// barra do quanto já foi feito. A linha abre os detalhes na gaveta. Com níveis
// (spec 2026-11-29-niveis-de-meta, seção 3), a barra mede o caminho até o
// próximo nível e o texto diz o nível batido e o que falta.
import { cn } from '@/lib/utils';
import { nomeDaMeta } from '../../../lib/metas/metas.js';
import { faltaTexto } from '../../../lib/metas/medir.js';
import { LinhaQueAbre } from '../../configuracoes/pecas.jsx';
import { pctTexto } from './metasVisual.js';
import { Barra } from './MetaDetalhe.jsx';

export function MetasLista({ medidas, onAbrir, planos }) {
  return (
    <ul aria-label="Metas do mês">
      {medidas.map((m) => (
        <LinhaQueAbre
          key={m.id}
          nome={nomeDaMeta(m, planos)}
          valor={pctTexto(m.pctProximo)}
          onClick={() => onAbrir(m.id)}
          sub={<span className={cn(m.nivelBatido && 'font-medium text-tranquilo-texto')}>{faltaTexto(m)}</span>}
        >
          <Barra pct={m.pctProximo} cheia={m.todosBatidos} className="mt-2 max-w-[420px]" />
        </LinhaQueAbre>
      ))}
    </ul>
  );
}
