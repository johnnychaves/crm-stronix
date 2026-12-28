// Os títulos em aberto do período, agrupados por dia de vencimento
// (agruparPorVencimento, do PR 1), com o total de cada dia (spec 2026-12-01,
// "Aba A receber"). Cada linha: cliente, contrato ou descrição, quem vendeu,
// valor, Receber e o menu ⋯. A casca manda os grupos já cortados nas
// primeiras 50 parcelas (cortarGrupos), e o "Mostrar mais" pede outras 50 e
// leva o foco à primeira linha nova.
import { useEffect, useRef } from 'react';
import { cn } from '../../lib/utils.js';
import { acoesDoFinanceiro } from '../../lib/financeiro/permissoes.js';
import { LIMITE_LISTA, acaoDoTitulo, brl, descricaoDoTitulo, donoDoTitulo, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { Button } from '../../components/gestao/button.jsx';
import { PeriodoFiltro } from './filtros.jsx';
import { MenuDaParcela } from './MenuDaParcela.jsx';
import { payLigado } from '../../lib/pay/link.js';
import { DINHEIRO, LINHA_DA_TABELA, TD } from './aparencia.js';
import { Aviso, DiaDaLista, Pessoa, Tabela, Vazio } from './pecas.jsx';

const ATALHOS = [{ key: 'hoje', label: 'Hoje' }, { key: 'semana', label: 'Esta semana' }, { key: 'mes', label: 'Este mês' }];

export function AReceberAba({ titulos, grupos, ocultos = 0, onMais, erro = false, janela, onPeriodo, onIntervalo, leadsById, contratosById, appUser, onAcao }) {
  const pode = acoesDoFinanceiro(appUser);
  const lista = useRef(null);
  const focar = useRef(null);
  const visiveis = (grupos || []).reduce((n, g) => n + g.titulos.length, 0);
  useEffect(() => {
    const n = focar.current;
    if (n == null || visiveis <= n) return;
    focar.current = null;
    lista.current?.querySelector(`[data-linha="${n}"] a, [data-linha="${n}"] button`)?.focus();
  }, [visiveis]);
  let linha = 0;
  const total = (titulos || []).reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodoFiltro rotulo="Vence" janela={janela} atalhos={ATALHOS} padrao="semana" onPeriodo={onPeriodo} onIntervalo={onIntervalo} />
        {titulos && <p className="text-[15px] text-muted-foreground tabular-nums">{plural(titulos.length, 'parcela', 'parcelas')}, {brl(total)}</p>}
      </div>
      {erro && <Aviso erro>Não deu para ler as parcelas. Recarregue a página.</Aviso>}
      {!erro && grupos == null && <Aviso>Carregando as parcelas…</Aviso>}
      {grupos && grupos.length === 0 && <div className="mt-5"><Vazio>Nada vence neste período.</Vazio></div>}
      {grupos && grupos.length > 0 && (
        <section ref={lista} data-assunto="atencao">
          {grupos.map((g) => (
            <div key={g.dia}>
              <DiaDaLista total={brl(g.totalCentavos)}>{g.rotulo}</DiaDaLista>
              <Tabela legenda={`Parcelas com vencimento em ${g.rotulo}`} minimo="@2xl:table-fixed">
                <colgroup><col /><col className="w-[150px] @max-2xl:w-0" /><col className="w-[120px] @max-2xl:w-auto" /><col className="w-[140px] @max-2xl:w-auto" /></colgroup>
                <thead className="sr-only">
                  <tr><th scope="col">Cliente</th><th scope="col">Quem vendeu</th><th scope="col">Valor</th><th scope="col">Ações</th></tr>
                </thead>
                <tbody>
                  {g.titulos.map((t) => {
                    const lead = leadsById.get(t.leadId);
                    const nome = lead?.name || 'Cliente';
                    const n = linha++;
                    return (
                      <tr key={t.id} data-linha={n} className={LINHA_DA_TABELA}>
                        <td className={TD}><Pessoa lead={lead} leadId={t.leadId} nome={nome}>{descricaoDoTitulo(t, contratosById)}</Pessoa></td>
                        <td className={cn(TD, 'truncate text-muted-foreground @max-2xl:hidden')}>{donoDoTitulo(t, contratosById).nome || '—'}</td>
                        <td className={cn(TD, DINHEIRO, 'text-[15px] font-semibold text-assunto-texto')}>{brl(t.valorCentavos)}</td>
                        <td className={cn(TD, 'text-right')}>
                          <div className="inline-flex items-center gap-1">
                            {pode.receber && (
                              <Button variant="secondary" className="@max-lg:hidden" onClick={() => onAcao(acaoDoTitulo('receber', t))}>
                                Receber<span className="sr-only"> {t.contratoId ? `a parcela ${t.rotulo}` : t.descricao ? `a cobrança ${t.descricao}` : 'a cobrança avulsa'} de {nome}</span>
                              </Button>
                            )}
                            <MenuDaParcela titulo={t} nome={nome} pode={pode} podeLink={pode.receber && payLigado(appUser)} onAcao={(tipo) => onAcao(acaoDoTitulo(tipo, t))} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Tabela>
            </div>
          ))}
          {ocultos > 0 && (
            <Button size="lg" variant="secondary" className="mt-3" onClick={() => { focar.current = visiveis; onMais?.(); }}>
              Mostrar mais {Math.min(ocultos, LIMITE_LISTA)}<span className="sr-only"> de {plural(ocultos, 'parcela', 'parcelas')} que faltam</span>
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
