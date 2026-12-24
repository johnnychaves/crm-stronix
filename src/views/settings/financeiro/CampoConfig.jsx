import { useId, useState } from 'react';
import { problemaDoCampo } from '../../../lib/financeiro/config.js';
import { cn } from '../../../lib/utils.js';

// Um campo da configuração. O texto digitado fica aqui; quando o valor muda por
// fora (outra aba gravou), o texto acompanha.
export function CampoConfig({ campo, rotulo, unidade, ajuda, vazio, valor, ler, texto, onSalvar }) {
  const id = useId();
  const ajudaId = useId();
  const erroId = useId();
  const [rascunho, setRascunho] = useState(() => texto(valor));
  const [visto, setVisto] = useState(valor);
  const [erro, setErro] = useState('');
  if (!Object.is(visto, valor)) {
    setVisto(valor);
    setRascunho(texto(valor));
  }
  async function salvar() {
    const n = ler(rascunho);
    if (Object.is(n, valor)) { setErro(''); return; }
    const problema = problemaDoCampo(campo, n);
    if (problema) { setErro(problema); return; }
    setErro('');
    try {
      await onSalvar(campo, n);
    } catch (e) {
      // Só a recusa da validação tem texto para a tela; a do Firestore vem em inglês.
      if (e?.code !== 'invalido') console.error('Erro ao salvar a configuração do Financeiro:', e);
      setErro(e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
    }
  }
  return (
    <div className="flex w-[200px] flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-foreground">{rotulo}</label>
      <div className={cn('inline-flex h-10 items-center gap-1.5 rounded-[11px] border bg-card px-3 focus-within:anel-foco', erro ? 'border-rose-500' : 'border-border')}>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={rascunho}
          placeholder={vazio}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${ajudaId} ${erroId}` : ajudaId}
          onChange={(e) => { setErro(''); setRascunho(e.target.value); }}
          onBlur={salvar}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          className="w-full min-w-0 border-0 bg-transparent p-0 text-right text-[15px] font-semibold tabular-nums outline-none placeholder:text-[12px] placeholder:font-medium placeholder:text-muted-foreground"
        />
        <span className="text-[12.5px] text-muted-foreground">{unidade}</span>
      </div>
      <p id={ajudaId} className="text-[12.5px] leading-snug text-muted-foreground">{ajuda}</p>
      {erro && <p id={erroId} role="alert" className="text-[12.5px] font-medium text-rose-700 dark:text-rose-300">{erro}</p>}
    </div>
  );
}
