import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { Switch } from '../../../components/gestao/switch.jsx';
import { NUMEROS, numerosDaBase } from '../../../lib/carreira/numeros.js';
import { MAX_NIVEIS } from '../../../lib/carreira/trilhas.js';
import {
  acrescentarNivel, apagarNivel, ligarNumero, metasEmBranco, motivoDoApagar, renomearNivel, trocarMeses, trocarMeta,
} from '../../../lib/carreira/rascunho.js';
import { FOCO } from '../../configuracoes/estilos.js';
import { NUMERO_UI, pessoasTexto, unidadeDe } from './carreiraTexto.js';
import { CampoNumero } from './CampoNumero.jsx';

// A aba Níveis e metas: os níveis no topo, o tempo mínimo na primeira linha e
// um número por linha, com o liga e desliga e um campo por nível. A
// grade rola de lado quando não cabe. `pessoas` conta quem está em cada nível
// (pessoasPorNivel), `onMudar` recebe a função que muda o rascunho e `avisar`
// mostra o motivo de um botão desligado.
// A coluna do nível cabe o campo mais largo (em branco, com "% dos dias").
const COLUNA_NOME = 280;
const COLUNA_NIVEL = 180;
const COLUNA_FIM = 110;

function Linha({ colunas, className, children }) {
  return <div style={colunas} className={cn('grid border-b border-border', className)}>{children}</div>;
}

function Celula({ children }) {
  return <div className="flex items-center py-3 pr-4">{children}</div>;
}

function NomeDaLinha({ chave, nome, legenda, apagado = false }) {
  return (
    <div className="flex items-center gap-3.5 py-3 pr-4">
      {chave ?? <span aria-hidden="true" className="w-8 flex-none" />}
      <span className="min-w-0">
        <span className={cn('block text-[16px] font-medium', apagado && 'text-muted-foreground')}>{nome}</span>
        <span className="block text-[14px] leading-snug text-muted-foreground">{legenda}</span>
      </span>
    </div>
  );
}

export function TrilhaGrade({ trilha, pessoas, onMudar, onRegras, avisar }) {
  const N = trilha.niveis.length;
  const colunas = {
    gridTemplateColumns: `minmax(${COLUNA_NOME}px,1.35fr) repeat(${N}, minmax(${COLUNA_NIVEL}px,1fr)) ${COLUNA_FIM}px`,
    minWidth: `${COLUNA_NOME + N * COLUNA_NIVEL + COLUNA_FIM}px`,
  };
  const brancas = metasEmBranco(trilha);
  const cheio = N >= MAX_NIVEIS;
  const motivoDoCheio = `A trilha tem no máximo ${MAX_NIVEIS} níveis.`;

  return (
    <section aria-label="Níveis e metas" className="@container -mx-3 overflow-x-auto overscroll-x-contain px-3">
      <div style={colunas} className="grid border-b border-border">
        <div className="flex items-end pb-3 text-[14px] text-muted-foreground">Do primeiro ao último nível</div>
        {trilha.niveis.map((nivel, i) => {
          const motivo = motivoDoApagar(trilha, nivel, pessoas);
          const n = Number(pessoas?.[nivel.id]) || 0;
          const nome = nivel.nome || `nível ${i + 1}`;
          return (
            <div key={nivel.id} className="flex flex-col pt-1 pr-4 pb-3">
              <div className="flex items-center gap-1">
                <input
                  value={nivel.nome}
                  onChange={(e) => onMudar((t) => renomearNivel(t, nivel.id, e.target.value))}
                  aria-label={`Nome do nível ${i + 1}`}
                  className={cn('-mx-2 h-9 pointer-coarse:h-11 min-w-0 flex-1 rounded-xl bg-transparent px-2 text-[17px] font-semibold hover:bg-muted', FOCO, 'focus-visible:ring-inset')}
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Apagar o nível ${nome}`}
                  aria-disabled={motivo ? 'true' : undefined}
                  title={motivo ?? undefined}
                  onClick={() => (motivo ? avisar(motivo) : onMudar((t) => apagarNivel(t, nivel.id)))}
                  className="text-muted-foreground hover:text-grave-texto aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
                >
                  <Trash2 />
                </Button>
              </div>
              <span className="text-[14px] text-muted-foreground">{pessoasTexto(n)}</span>
            </div>
          );
        })}
        <div className="flex items-start pt-1">
          <Button
            variant="secondary"
            size="lg"
            aria-label="Acrescentar nível"
            aria-disabled={cheio ? 'true' : undefined}
            title={cheio ? motivoDoCheio : undefined}
            onClick={() => (cheio ? avisar(motivoDoCheio) : onMudar((t) => acrescentarNivel(t)))}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          >
            <Plus data-icon="inline-start" /> Nível
          </Button>
        </div>
      </div>

      <Linha colunas={colunas}>
        <NomeDaLinha nome="Tempo mínimo no nível" legenda="antes de poder subir" />
        {trilha.niveis.map((nivel, i) => (
          <Celula key={nivel.id}>
            {i < N - 1 ? (
              <CampoNumero
                valor={nivel.mesesMinimos}
                onValor={(v) => onMudar((t) => trocarMeses(t, nivel.id, v))}
                depois="meses"
                vazio=""
                rotulo={`Meses mínimos em ${nivel.nome || `nível ${i + 1}`} antes de subir`}
              />
            ) : (
              <span className="text-[14px] text-muted-foreground">último nível</span>
            )}
          </Celula>
        ))}
      </Linha>

      {numerosDaBase(trilha.base).map((id) => {
        const numero = trilha.numeros[id];
        const nome = NUMEROS[id].nome;
        const un = unidadeDe(id, trilha.ajustes);
        const chave = (
          <Switch
            checked={numero.ligado}
            onCheckedChange={(v) => onMudar((t) => ligarNumero(t, id, v))}
            aria-label={`${nome} conta nesta trilha`}
          />
        );
        return (
          <Linha key={id} colunas={colunas}>
            <NomeDaLinha
              chave={chave}
              nome={nome}
              legenda={NUMERO_UI[id].legenda(trilha.ajustes)}
              apagado={!numero.ligado}
            />
            {numero.ligado ? (
              <>
                {trilha.niveis.map((nivel, i) => (
                  <Celula key={nivel.id}>
                    <CampoNumero
                      valor={numero.metas[nivel.id] ?? null}
                      onValor={(v) => onMudar((t) => trocarMeta(t, id, nivel.id, v))}
                      antes={un.antes}
                      depois={un.depois}
                      escala={un.escala}
                      rotulo={`${nome}, ${nivel.nome || `nível ${i + 1}`}`}
                    />
                  </Celula>
                ))}
              </>
            ) : (
              <div style={{ gridColumn: '2 / -1' }} className="flex items-center text-[14px] text-muted-foreground">
                Não conta nesta trilha
              </div>
            )}
          </Linha>
        );
      })}

      {/* Preso à parte que se vê (100cqw é a largura da grade). */}
      <p className="sticky left-0 max-w-[min(62ch,100cqw)] pt-4 text-[14px] leading-snug text-muted-foreground">
        {brancas > 0 && 'Meta em branco: o número aparece no placar sem dizer se bateu. '}
        Como cada número é contado está em{' '}
        <button type="button" onClick={onRegras} className={cn('rounded font-medium text-foreground underline underline-offset-4', FOCO)}>
          Regras da trilha
        </button>
        .
      </p>
    </section>
  );
}
