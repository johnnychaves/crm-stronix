// Configurações → Administrativo → Contratos, só com o Stronix 2.0 (spec
// docs/superpowers/specs/2026-11-28-contratos-e-configuracoes-design.md, seção
// 2, mockup 2026-11-28-contratos.html, proposta A). Uma tabela com os contratos
// e, no fim, os freepass e os adicionais. Clicar numa linha abre o editor na gaveta
// (ContratoGaveta). Os filtros moram no endereço: `tipo` e `mod`, na tabela
// `settings` do screenParams. A leitura é a que o App já assina (planos,
// freepassTypes e adicionais), sem leitura nova.
import { useMemo, useState } from 'react';
import { Dumbbell, Plus } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { fmtBRL } from '../../../lib/format.js';
import { planModalityIds } from '../../../lib/planos.js';
import { FREEPASS_KINDS, freepassQuantityText } from '../../../lib/visitante.js';
import {
  TIPO_TEXTO, comissaoTexto, duracaoTexto, linhasDeContratos, parcelamentoTexto, recorrenciaTexto, parcelasNoCartao, planosQueAceitam,
  regraDeComissao, regraDeTrancamento, tipoDoPlano, trancamentoTexto,
} from '../../../lib/contratosRegras.js';
import { useScreenParams } from '../../../hooks/useScreenParams.js';
import { SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { FilterChip } from '../../dashboard/DashFilterBar.jsx';
import { EmptyState, SettingsBtn } from '../settingsBits.jsx';
import { ContratoGaveta } from './ContratoGaveta.jsx';

const TODAS = '__todas';
const SEG = 'h-7 rounded-full px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco';
const CHIP = 'inline-flex h-[22px] items-center whitespace-nowrap rounded-[7px] bg-muted px-2 text-[12px] text-slate-700 dark:text-slate-300';
const SELO = 'inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold';
const COLUNAS = ['Contrato', 'Tipo', 'Duração', 'Valor', 'Trancamento', 'Parcelamento', 'Comissão'];
const naoSeAplica = <span className="text-muted-foreground">Não se aplica</span>;
const seguePlano = <span className="text-muted-foreground">Segue o plano</span>;

function Valor({ plano }) {
  const meses = Number(plano.durationMonths) || 1;
  return (
    <>
      <span className="num font-semibold text-foreground">{fmtBRL(plano.value)}</span>
      {meses > 1 && <span className="block text-[12px] text-muted-foreground">{fmtBRL(plano.value / meses)} por mês</span>}
    </>
  );
}

// A linha inteira abre a gaveta com o mouse; para o teclado, o nome é o botão.
function Linha({ nome, selo, chips, celulas, aceso, apagada, onAbrir }) {
  return (
    <tr
      onClick={onAbrir}
      className={cn(
        'cursor-pointer border-b border-border last:border-b-0',
        aceso ? 'bg-brand-50 dark:bg-brand-500/10' : 'hover:bg-muted/50',
        apagada && 'opacity-60'
      )}
    >
      <td className="px-4 py-3 align-middle">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onAbrir(); }}
            className="rounded text-left text-[13.5px] font-semibold text-foreground outline-none focus-visible:anel-foco"
          >
            {nome}
          </button>
          {selo && <span className={CHIP}>{selo}</span>}
        </div>
        {chips.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{chips.map((c) => <span key={c} className={CHIP}>{c}</span>)}</div>}
      </td>
      {celulas.map((c, i) => (
        <td key={COLUNAS[i + 1]} className="px-4 py-3 align-middle text-[13px] text-slate-700 dark:text-slate-300">{c}</td>
      ))}
    </tr>
  );
}

export function ContratosSection({ db, planos, freepassTypes, adicionais = [], modalities, payOn = false, onLeadsChanged }) {
  const ctx = useMemo(() => ({ modalidades: (modalities || []).map((m) => m.id) }), [modalities]);
  const [filtros, setFiltros] = useScreenParams('settings', ctx);
  // O que a gaveta edita: { kind: 'contrato' | 'freepass' | 'adicional', item } (item null é novo).
  const [aberto, setAberto] = useState(null);
  const modName = (id) => (modalities || []).find((m) => m.id === id)?.name;
  const { contagem, contratos, freepass, adicionais: extras } = linhasDeContratos(planos, freepassTypes, {
    tipo: filtros.tipoContrato, modalidade: filtros.modalidadeContrato, adicionais,
  });
  const pilulas = [
    [null, 'Todos', contagem.todos], ['contratos', 'Contratos', contagem.contratos],
    ['freepass', 'Freepass', contagem.freepass], ['adicionais', 'Adicionais', contagem.adicionais],
  ];
  const vazia = contratos.length + freepass.length + extras.length === 0;

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Contratos"
        hint="O que a academia vende: os contratos, os freepass e os adicionais. Mudar um valor aqui não muda os contratos já vendidos."
      >
        <SettingsBtn kind="primary" size={36} icon={<Plus size={13} />} onClick={() => setAberto({ kind: 'contrato', item: null })}>
          Novo contrato
        </SettingsBtn>
      </SettingsSectionHeader>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Tipo" className="inline-flex rounded-full border border-border bg-card p-[3px]">
          {pilulas.map(([id, texto, n]) => {
            const on = (filtros.tipoContrato || null) === id;
            return (
              <button
                key={texto}
                type="button"
                aria-pressed={on}
                onClick={() => setFiltros({ tipoContrato: id })}
                className={cn(SEG, on ? 'bg-foreground text-background' : 'text-muted-foreground')}
              >
                {texto} <span className="num opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
        <FilterChip
          icon={Dumbbell}
          label="Modalidade"
          valueText={modName(filtros.modalidadeContrato) || 'Todas'}
          active={Boolean(filtros.modalidadeContrato)}
          options={[{ key: TODAS, label: 'Todas' }, ...(modalities || []).map((m) => ({ key: m.id, label: m.name }))]}
          value={filtros.modalidadeContrato || TODAS}
          onPick={(k) => setFiltros({ modalidadeContrato: k === TODAS ? null : k })}
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        {vazia ? (
          <EmptyState>
            {contagem.todos === 0 && !filtros.modalidadeContrato
              ? 'Nenhum contrato ainda. Crie o primeiro em “Novo contrato”.'
              : 'Nada com esse filtro.'}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[1000px] border-collapse">
              <thead>
                <tr>
                  {COLUNAS.map((c) => (
                    <th key={c} scope="col" className="border-b border-border px-4 py-2.5 text-left text-[12px] font-semibold text-muted-foreground">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {contratos.map((p) => (
                  <Linha
                    key={p.id}
                    nome={p.name}
                    selo={p.active === false ? 'Fora da venda' : null}
                    chips={planModalityIds(p).map(modName).filter(Boolean)}
                    aceso={aberto?.item?.id === p.id}
                    apagada={p.active === false}
                    onAbrir={() => setAberto({ kind: 'contrato', item: p })}
                    celulas={[
                      <span key="t" className={cn(SELO, 'bg-muted text-slate-700 dark:text-slate-200')}>{TIPO_TEXTO[tipoDoPlano(p)]}</span>,
                      duracaoTexto(Number(p.durationMonths) || 1),
                      <Valor key="v" plano={p} />,
                      trancamentoTexto(regraDeTrancamento(p)),
                      recorrenciaTexto(p) || parcelamentoTexto(parcelasNoCartao(p)),
                      comissaoTexto(regraDeComissao(p)),
                    ]}
                  />
                ))}
                {freepass.length > 0 && (
                  <tr>
                    <th colSpan={COLUNAS.length} scope="colgroup" className="border-b border-border bg-muted/60 px-4 py-2 text-left font-display text-[13px] font-bold text-foreground">
                      Freepass
                    </th>
                  </tr>
                )}
                {freepass.map((t) => (
                  <Linha
                    key={t.id}
                    nome={t.name}
                    selo={t.padrao ? 'Padrão' : (t.ativo === false ? 'Desligado' : null)}
                    chips={[modName(t.modalidadeId) || 'Modalidade excluída']}
                    aceso={aberto?.item?.id === t.id}
                    apagada={t.ativo === false}
                    onAbrir={() => setAberto({ kind: 'freepass', item: t })}
                    celulas={[
                      <span key="t" className={cn(SELO, 'bg-teal-50 text-teal-800 dark:bg-teal-500/15 dark:text-teal-200')}>Freepass</span>,
                      t.kind === FREEPASS_KINDS.DIAS ? `${freepassQuantityText(t)} de acesso` : freepassQuantityText(t),
                      <span key="v" className="font-semibold text-foreground">Grátis</span>,
                      naoSeAplica,
                      naoSeAplica,
                      naoSeAplica,
                    ]}
                  />
                ))}
                {extras.length > 0 && (
                  <tr>
                    <th colSpan={COLUNAS.length} scope="colgroup" className="border-b border-border bg-muted/60 px-4 py-2 text-left font-display text-[13px] font-bold text-foreground">
                      Adicionais
                    </th>
                  </tr>
                )}
                {extras.map((a) => {
                  const n = planosQueAceitam(a.id, planos).length;
                  return (
                    <Linha
                      key={a.id}
                      nome={a.name}
                      selo={a.ativo === false ? 'Fora da venda' : null}
                      chips={[modName(a.modalidadeId) || 'Modalidade excluída', `Aceito por ${n} ${n === 1 ? 'plano' : 'planos'}`]}
                      aceso={aberto?.item?.id === a.id}
                      apagada={a.ativo === false}
                      onAbrir={() => setAberto({ kind: 'adicional', item: a })}
                      celulas={[
                        <span key="t" className={cn(SELO, 'bg-violet-50 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200')}>Adicional</span>,
                        seguePlano,
                        <span key="v" className="num font-semibold text-foreground">{fmtBRL(a.valorMensal)} por mês</span>,
                        seguePlano,
                        seguePlano,
                        seguePlano,
                      ]}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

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
