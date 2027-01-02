// Leads e alunos → Funis e etapas: um bloco por funil, com as colunas que ele
// mostra no Pipeline. A ordem muda arrastando a linha ou, no toque e no
// teclado, pela gaveta do item.
import { useState } from 'react';
import { GripVertical, Plus, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { useAbrir } from '../../../hooks/useAbrir.js';
import { useFunis } from '../../../hooks/useFunis.js';
import { isSystemFunnel, isSystemStage } from '../../../lib/funnels.js';
import { isRenewalFunnel } from '../../../lib/renewalFunnel.js';
import { useConfirmar } from '../confirmar.jsx';
import { Bolinha, EditorDoItem } from '../EditorDoItem.jsx';
import { FOCO } from '../estilos.js';
import { Aviso, AoLadoDoTitulo, Bloco } from '../pecas.jsx';

const quantos = (n) => `${n} ${n === 1 ? 'lead' : 'leads'}`;

const fraseDoFunil = (f) => {
  if (isRenewalFunnel(f)) return 'Do sistema. As colunas são os dias de chamada da página Renovação.';
  if (isSystemFunnel(f)) return 'Do sistema. Você muda só as etapas do meio.';
  return f.isDefault ? 'O funil padrão: o lead novo entra aqui.' : null;
};

// Sem borda própria no meio do arrasto, a linha de destino só escurece.
function Etapa({ etapa, leads, fixa, presa, abrir, soltar, indice }) {
  const [sobre, setSobre] = useState(false);
  const texto = (
    <>
      <GripVertical className={cn('size-4 shrink-0 text-muted-foreground max-sm:hidden pointer-coarse:hidden', presa && 'invisible')} aria-hidden="true" />
      <Bolinha cor={etapa.color || 'blue'} />
      <span className="min-w-0 flex-1 text-[16px] [overflow-wrap:anywhere]">{etapa.name}</span>
      {fixa && <span className="shrink-0 text-[14px] text-muted-foreground">Fixa</span>}
      <span className="w-20 shrink-0 text-right text-[15px] text-muted-foreground tabular-nums">{quantos(leads)}</span>
    </>
  );
  const linha = cn('-mx-3 flex min-h-[54px] w-[calc(100%+1.5rem)] items-center gap-3.5 rounded-2xl px-3 py-2 text-left', sobre && 'bg-muted');
  return (
    <li
      className="border-b border-border last:border-b-0"
      draggable={!presa}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(indice)); e.dataTransfer.effectAllowed = 'move'; }}
      onDragOver={(e) => { e.preventDefault(); setSobre(true); }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e) => { e.preventDefault(); setSobre(false); soltar(e); }}
    >
      {fixa
        ? <div className={linha}>{texto}</div>
        : <button type="button" onClick={abrir} className={cn(linha, 'transition-colors hover:bg-muted motion-reduce:transition-none', FOCO)}>{texto}</button>}
    </li>
  );
}

function Funil({ funil, regras, abrirFunil, abrirEtapa }) {
  const etapas = regras.etapasDe(funil.id);
  const renovacao = isRenewalFunnel(funil);
  const nome = funil.name;
  // O índice do arrasto só vale dentro do mesmo funil.
  const [arrastando, setArrastando] = useState(null);
  return (
    <Bloco
      nome={nome} ajuda={fraseDoFunil(funil)}
      acao={(
        <span className="flex items-center gap-1">
          {!isSystemFunnel(funil) && (
            <Button variant="ghost" size="icon-lg" className="text-muted-foreground pointer-coarse:size-11" aria-label={`Mudar o funil ${nome}`} onClick={abrirFunil}><SlidersHorizontal aria-hidden="true" /></Button>
          )}
          {!renovacao && <Button variant="secondary" size="lg" onClick={() => abrirEtapa(null)} aria-label={`Nova etapa em ${nome}`}><Plus data-icon="inline-start" aria-hidden="true" />Nova etapa</Button>}
        </span>
      )}
    >
      {!renovacao && etapas.length < 2 && <p className="py-2 text-[14px]"><Aviso>Com menos de duas etapas, o Pipeline vira uma coluna só.</Aviso></p>}
      <ul onDragStart={() => setArrastando(funil.id)} onDragEnd={() => setArrastando(null)}>
        {etapas.map((s, i) => (
          <Etapa
            key={s.id} etapa={s} indice={i} fixa={isSystemStage(s)} presa={isSystemStage(s) || Boolean(s.isEntry)}
            leads={regras.leadsNaEtapa(funil.id, s.name)} abrir={() => abrirEtapa(s)}
            soltar={(e) => { if (arrastando === funil.id) regras.ordenarEtapas(funil, Number(e.dataTransfer.getData('text/plain')), i); }}
          />
        ))}
      </ul>
    </Bloco>
  );
}

export function FunisPagina({ db, funnels, statuses, leads, onLeadsChanged }) {
  const { confirmar, pergunta } = useConfirmar();
  const regras = useFunis({ db, funnels, statuses, leads, confirmar, onLeadsChanged });
  const editorDoFunil = useAbrir();
  const editorDaEtapa = useAbrir();
  const { funis, saving } = regras;

  // O item da gaveta aberta, como está agora: a ordem muda com ela aberta. O que
  // acabou de ser excluído some da lista antes de ela fechar, e aí vale o da
  // abertura; sem isso ela viraria a de criar.
  const funil = funis.find((f) => f.id === editorDoFunil.aberto?.id) || editorDoFunil.aberto?.item || null;
  const lugar = funis.indexOf(funil);
  const donoDaEtapa = funis.find((f) => f.id === editorDaEtapa.aberto?.funilId) || null;
  const etapas = donoDaEtapa ? regras.etapasDe(donoDaEtapa.id) : [];
  const etapa = etapas.find((s) => s.id === editorDaEtapa.aberto?.id) || editorDaEtapa.aberto?.item || null;
  const posicao = etapas.indexOf(etapa);
  // A etapa de entrada de Indicações não sai do começo (pinEntryFirst).
  const entradaNoComeco = Boolean(etapas[0]?.isEntry);

  return (
    <>
      <AoLadoDoTitulo><Button size="lg" onClick={() => editorDoFunil.abrir({ id: null })}><Plus data-icon="inline-start" aria-hidden="true" />Novo funil</Button></AoLadoDoTitulo>
      {funis.length === 0 && <p className="mt-7 text-[15px] text-muted-foreground">Nenhum funil ainda. O Pipeline precisa de um.</p>}
      {funis.map((f) => (
        <Funil
          key={f.id}
          funil={f} regras={regras} abrirFunil={() => editorDoFunil.abrir({ id: f.id, item: f })}
          abrirEtapa={(s) => editorDaEtapa.abrir({ funilId: f.id, id: s?.id || null, item: s })}
        />
      ))}

      <EditorDoItem
        aberto={editorDoFunil.aberto} fechar={editorDoFunil.fechar} item={funil} salvando={saving} exemplo="Ex.: Empresas"
        titulo={funil ? funil.name : 'Novo funil'}
        frase={funil ? 'Mudar o nome não mexe nas etapas nem nos leads.' : 'O funil nasce com a etapa Negociação. As outras você cria depois.'}
        salvar={async ({ nome }) => Boolean(await regras.salvarFunil(funil, nome))}
        excluir={funil && !funil.isDefault ? () => regras.excluirFunil(funil) : null}
        mover={funil ? (passo) => regras.ordenarFunis(lugar, lugar + passo) : null}
        podeSubir={lugar > 0} podeDescer={lugar < funis.length - 1}
      >
        {funil && !funil.isDefault && <Button type="button" variant="outline" size="lg" disabled={saving} onClick={() => regras.tornarPadrao(funil)}>Tornar o funil padrão</Button>}
      </EditorDoItem>
      <EditorDoItem
        aberto={editorDaEtapa.aberto} fechar={editorDaEtapa.fechar} item={etapa} salvando={saving} comCor exemplo="Ex.: Contato feito"
        titulo={etapa ? etapa.name : 'Nova etapa'}
        frase={etapa ? 'O nome novo vale também para os leads que estão nela.' : `Vira uma coluna do funil ${donoDaEtapa?.name || ''} no Pipeline.`}
        salvar={({ nome, cor }) => regras.salvarEtapa(donoDaEtapa, etapa, { nome, cor })}
        excluir={() => regras.excluirEtapa(donoDaEtapa, etapa)}
        mover={etapa ? (passo) => regras.ordenarEtapas(donoDaEtapa, posicao, posicao + passo) : null}
        podeSubir={posicao > (entradaNoComeco ? 1 : 0)} podeDescer={posicao >= 0 && !etapa?.isEntry && posicao < etapas.length - 1}
      />
      {pergunta}
    </>
  );
}
