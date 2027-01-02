// O que as páginas de Conexões dividem: a espera da leitura, a situação, o dado
// que se copia e a chave, que só aparece logo depois de gerada.
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { Bloco, Linha } from '../pecas.jsx';

const PONTO = { bom: 'bg-tranquilo', espera: 'bg-atencao', ruim: 'bg-grave', neutro: 'bg-muted-foreground' };
const TEXTO = { bom: 'text-tranquilo-texto', espera: 'text-atencao-texto', ruim: 'text-grave-texto', neutro: 'text-muted-foreground' };

// No lugar da página enquanto a leitura não chega, ou quando ela falhou.
export function EsperaDaLeitura({ falhou }) {
  if (falhou) return <p role="alert" className="mt-8 text-[15px] text-muted-foreground">Não deu para ler a situação da ligação. Recarregue a página. Nada foi mudado.</p>;
  return <p role="status" className="mt-8 text-[15px] text-muted-foreground">Carregando…</p>;
}

export function Situacao({ tom, children, ajuda }) {
  return (
    <Linha nome="Situação" ajuda={ajuda}>
      <span role="status" className={cn('inline-flex items-center gap-2 text-[15px] font-medium', TEXTO[tom])}>
        <span aria-hidden="true" className={cn('size-2 rounded-full', PONTO[tom])} />{children}
      </span>
    </Linha>
  );
}

export function Valor({ children }) {
  return <span className="text-right text-[15px] text-muted-foreground tabular-nums">{children}</span>;
}

function useCopiar() {
  const toast = useToast();
  return async (texto) => {
    try { await navigator.clipboard.writeText(texto); toast.success('Copiado.'); } catch { toast.info('Não deu para copiar. Selecione e copie à mão.'); }
  };
}

export function DadoParaCopiar({ nome, valor }) {
  const copiar = useCopiar();
  return (
    <div className="flex min-h-[58px] items-center justify-between gap-5 border-b border-border py-2.5 last:border-b-0">
      <div className="min-w-0">
        <p className="text-[16px]">{nome}</p>
        <p className="truncate text-[14px] text-muted-foreground select-all">{valor}</p>
      </div>
      <Button variant="secondary" size="lg" disabled={!valor} aria-label={`Copiar ${nome.toLowerCase()}`} onClick={() => copiar(valor)}>Copiar</Button>
    </div>
  );
}

// `gerar()` e `revogar()` já perguntam antes, quando precisam. `gerar` devolve a
// chave nova, ou nada. O servidor guarda só o embaralhado dela.
export function ChaveDeConexao({ nome, ajuda, temChave, prefixo, ocupado, gerar, revogar, children }) {
  const copiar = useCopiar();
  const [nova, setNova] = useState('');
  return (
    <Bloco nome={nome} ajuda={ajuda}>
      {children}
      {nova ? (
        <div className="mt-3 rounded-3xl bg-muted p-5">
          <p className="text-[14px] font-medium text-atencao-texto">Copie agora. A chave não aparece de novo.</p>
          <code className="mt-2 block text-[15px] break-all select-all">{nova}</code>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="lg" onClick={() => copiar(nova)}>Copiar a chave</Button>
            <Button variant="ghost" size="lg" onClick={() => setNova('')}>Já copiei</Button>
          </div>
        </div>
      ) : (
        <Linha nome="Chave" ajuda={temChave ? (prefixo ? `Começa com ${prefixo}` : 'Gerada.') : 'Ainda não foi gerada.'}>
          {temChave && <Button variant="ghost" size="lg" className="text-destructive" disabled={ocupado} onClick={async () => { if (await revogar()) setNova(''); }}>Revogar</Button>}
          <Button variant={temChave ? 'secondary' : 'default'} size="lg" disabled={ocupado} onClick={async () => setNova((await gerar()) || '')}>{temChave ? 'Gerar outra' : 'Gerar chave'}</Button>
        </Linha>
      )}
    </Bloco>
  );
}
