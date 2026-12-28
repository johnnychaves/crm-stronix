// A gaveta que cria ou muda um item de lista (modalidade, unidade, origem,
// etapa...): o nome, os campos que o item tem e a cor. Quem usa grava.
import { useId, useState } from 'react';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { NOME_DA_COR, SETTINGS_COLOR_OPTIONS, settingsColorTone } from '../../lib/coresDoCadastro.js';
import { CAMPO, FOCO } from './estilos.js';
import { Gaveta } from './pecas.jsx';

export const Bolinha = ({ cor }) => <span aria-hidden="true" className={cn('size-3 shrink-0 rounded-full', settingsColorTone(cor).dot)} />;

function Campo({ rotulo, children }) {
  return <label className="block"><span className="mb-1.5 block text-[14px] font-medium">{rotulo}</span>{children}</label>;
}

function EscolhaDaCor({ valor, mudar }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[14px] font-medium">Cor</legend>
      <div className="flex flex-wrap gap-1">
        {SETTINGS_COLOR_OPTIONS.map((c) => (
          <button
            key={c} type="button" aria-label={NOME_DA_COR[c]} aria-pressed={valor === c} onClick={() => mudar(c)}
            className={cn('grid size-9 place-items-center rounded-full pointer-coarse:size-11', valor === c && 'bg-muted', FOCO)}
          >
            <span className={cn('grid size-6 place-items-center rounded-full text-white', settingsColorTone(c).dot)}>
              {valor === c && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
            </span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// `campos` é [{ id, rotulo, exemplo }]; `item` é o que está gravado, ou null no
// novo. `salvar({ nome, cor, ...campos })` e `excluir()` devolvem true quando
// gravaram, e a gaveta fecha. `mover(-1 | 1)` só existe na lista que tem ordem.
function Editor({ aberta, item, fechar, titulo, frase, exemplo, campos = [], comCor, salvando, salvar, excluir, mover, podeSubir, podeDescer, nomeFixo, children }) {
  const formId = useId();
  const [valores, setValores] = useState(() => ({
    nome: item?.name || '', cor: item?.color || 'blue', ...Object.fromEntries(campos.map((c) => [c.id, item?.[c.id] || ''])),
  }));
  const mudar = (campo, valor) => setValores((v) => ({ ...v, [campo]: valor }));
  const enviar = async (e) => {
    e.preventDefault();
    if (!salvando && await salvar(valores)) fechar();
  };
  const falta = !valores.nome.trim();

  return (
    <Gaveta
      rascunho aberta={aberta} fechar={fechar} titulo={titulo} frase={frase}
      rodape={nomeFixo ? null : (
        <>
          {item && excluir
            ? <Button type="button" variant="ghost" size="lg" className="-ml-3 text-destructive" onClick={async () => { if (await excluir()) fechar(); }}>Excluir</Button>
            : <span className="text-[14px] text-muted-foreground" role="status">{falta ? 'Falta o nome.' : ''}</span>}
          <Button type="submit" form={formId} size="lg" aria-disabled={falta || salvando}>{salvando ? 'Salvando…' : item ? 'Salvar' : 'Criar'}</Button>
        </>
      )}
    >
      <form id={formId} onSubmit={enviar} className="space-y-6 pt-4">
        {!nomeFixo && (
          <Campo rotulo="Nome">
            <input className={cn(CAMPO, 'w-full px-3')} value={valores.nome} onChange={(e) => mudar('nome', e.target.value)} placeholder={exemplo} autoComplete="off" />
          </Campo>
        )}
        {campos.map((c) => (
          <Campo key={c.id} rotulo={c.rotulo}>
            <input className={cn(CAMPO, 'w-full px-3')} value={valores[c.id]} onChange={(e) => mudar(c.id, e.target.value)} placeholder={c.exemplo} autoComplete="off" />
          </Campo>
        ))}
        {comCor && <EscolhaDaCor valor={valores.cor} mudar={(c) => mudar('cor', c)} />}
        {mover && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-[14px] font-medium">Ordem</span>
            <span className="flex gap-1">
              <Button type="button" variant="secondary" size="icon-lg" className="pointer-coarse:size-11" aria-label="Mover para cima" disabled={!podeSubir || salvando} onClick={() => mover(-1)}><ArrowUp aria-hidden="true" /></Button>
              <Button type="button" variant="secondary" size="icon-lg" className="pointer-coarse:size-11" aria-label="Mover para baixo" disabled={!podeDescer || salvando} onClick={() => mover(1)}><ArrowDown aria-hidden="true" /></Button>
            </span>
          </div>
        )}
        {children}
      </form>
    </Gaveta>
  );
}

// `aberto` é o do useAbrir: cada abertura começa um rascunho novo, e o fechar
// deixa a gaveta sair com a animação.
export function EditorDoItem({ aberto, ...resto }) {
  if (!aberto) return null;
  return <Editor key={aberto.vez} aberta={aberto.aberta} {...resto} />;
}
