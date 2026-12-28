// Configurações → Vendas → Planos, só na STRONIX Gestão. Três listas numa
// página: os planos, os passes livres e os adicionais, uma por vez. Clicar numa
// linha abre o editor na gaveta (ContratoGaveta). Os filtros moram no endereço:
// `tipo` e `mod`, na tabela `settings` do screenParams. A leitura é a que o App
// já assina (planos, freepassTypes e adicionais), sem leitura nova.
import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { fmtBRL } from '../../../lib/format.js';
import { planModalityIds } from '../../../lib/planos.js';
import { FREEPASS_KINDS, freepassQuantityText } from '../../../lib/visitante.js';
import {
  duracaoTexto, linhasDeContratos, parcelamentoTexto, parcelasNoCartao, planosQueAceitam, recorrenciaTexto,
} from '../../../lib/contratosRegras.js';
import { useScreenParams } from '../../../hooks/useScreenParams.js';
import { Button } from '../../../components/gestao/button.jsx';
import { AoLadoDoTitulo, Escolha, LinhaQueAbre, ListaDaPagina, Pilulas } from '../../configuracoes/pecas.jsx';
import { EmptyState } from '../../configuracoes/bits.jsx';
import { ContratoGaveta } from './ContratoGaveta.jsx';

// Cada lista: o nome na pílula, o botão de criar, o que a gaveta abre e o vazio.
const LISTAS = {
  contratos: { nome: 'Planos', novo: 'Novo plano', kind: 'contrato', vazio: 'Nenhum plano ainda. Crie o primeiro em “Novo plano”.' },
  freepass: { nome: 'Passes livres', novo: 'Novo passe livre', kind: 'freepass', vazio: 'Nenhum passe livre ainda.' },
  adicionais: { nome: 'Adicionais', novo: 'Novo adicional', kind: 'adicional', vazio: 'Nenhum adicional ainda.' },
};

const junta = (partes) => partes.filter(Boolean).join(' · ');

export function ContratosSection({ db, planos, freepassTypes, adicionais = [], modalities, payOn = false, onLeadsChanged }) {
  const ctx = useMemo(() => ({ modalidades: (modalities || []).map((m) => m.id) }), [modalities]);
  const [filtros, setFiltros] = useScreenParams('settings', ctx);
  // O que a gaveta edita: { kind: 'contrato' | 'freepass' | 'adicional', item } (item null é novo).
  const [aberto, setAberto] = useState(null);
  const modName = (id) => (modalities || []).find((m) => m.id === id)?.name;
  const lista = LISTAS[filtros.tipoContrato] ? filtros.tipoContrato : 'contratos';
  const { nome, novo, kind, vazio } = LISTAS[lista];
  const { contratos, freepass, adicionais: extras } = linhasDeContratos(planos, freepassTypes, {
    tipo: lista, modalidade: filtros.modalidadeContrato, adicionais,
  });

  const linhas = {
    contratos: () => contratos.map((p) => {
      const meses = Number(p.durationMonths) || 1;
      return {
        item: p, ligado: p.active !== false, fora: 'Fora da venda',
        sub: junta([planModalityIds(p).map(modName).filter(Boolean).join(' e '), duracaoTexto(meses), recorrenciaTexto(p) || parcelamentoTexto(parcelasNoCartao(p))]),
        valor: fmtBRL(p.value), porMes: meses > 1 ? `${fmtBRL(p.value / meses)} por mês` : null,
      };
    }),
    freepass: () => freepass.map((t) => ({
      item: t, ligado: t.ativo !== false, fora: 'Desligado',
      sub: junta([modName(t.modalidadeId) || 'Modalidade excluída', t.padrao && 'Padrão da modalidade']),
      valor: t.kind === FREEPASS_KINDS.DIAS ? `${freepassQuantityText(t)} de acesso` : freepassQuantityText(t),
    })),
    adicionais: () => extras.map((a) => {
      const n = planosQueAceitam(a.id, planos).length;
      return {
        item: a, ligado: a.ativo !== false, fora: 'Fora da venda',
        sub: junta([modName(a.modalidadeId) || 'Modalidade excluída', `Aceito por ${n} ${n === 1 ? 'plano' : 'planos'}`]),
        valor: `${fmtBRL(a.valorMensal)} por mês`,
      };
    }),
  }[lista]();

  return (
    <div>
      <AoLadoDoTitulo>
        <Button size="lg" onClick={() => setAberto({ kind, item: null })}><Plus data-icon="inline-start" aria-hidden="true" />{novo}</Button>
      </AoLadoDoTitulo>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Pilulas
          rotulo="O que mostrar"
          itens={Object.entries(LISTAS).map(([id, l]) => ({ id, nome: l.nome }))}
          valor={lista}
          mudar={(id) => setFiltros({ tipoContrato: id === 'contratos' ? null : id })}
        />
        {(modalities || []).length > 1 && (
          <Escolha
            nome="Modalidade"
            valor={filtros.modalidadeContrato || ''}
            opcoes={[{ value: '', label: 'Todas as modalidades' }, ...modalities.map((m) => ({ value: m.id, label: m.name }))]}
            mudar={(id) => setFiltros({ modalidadeContrato: id || null })}
          />
        )}
      </div>

      {linhas.length === 0 ? (
        <EmptyState>{filtros.modalidadeContrato ? 'Nada nesta modalidade.' : vazio}</EmptyState>
      ) : (
        <ListaDaPagina aria-label={nome}>
          {linhas.map(({ item, ligado, fora, sub, valor, porMes }) => (
            <LinhaQueAbre
              key={item.id}
              nome={<span className={ligado ? undefined : 'text-muted-foreground'}>{item.name}</span>}
              sub={ligado ? sub : junta([fora, sub])}
              valor={<><span className={ligado ? 'text-foreground' : undefined}>{valor}</span>{porMes && <span className="block text-[13px]">{porMes}</span>}</>}
              onClick={() => setAberto({ kind, item })}
            />
          ))}
        </ListaDaPagina>
      )}

      {aberto && (
        <ContratoGaveta
          key={aberto.item?.id || `novo-${aberto.kind}`}
          db={db}
          kind={aberto.kind}
          item={aberto.item}
          planos={planos}
          tipos={freepassTypes || []}
          adicionais={adicionais || []}
          modalities={modalities || []}
          payOn={payOn}
          onClose={() => setAberto(null)}
          onLeadsChanged={onLeadsChanged}
        />
      )}
    </div>
  );
}
