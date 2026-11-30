// O editor de uma regra de comissão, numa gaveta pela direita, como a do
// contrato (spec 2026-11-29-comissoes, seção 1; mockup tela 1). O tipo só se
// escolhe na criação. A regra por venda tem o fixo, o percentual ou os dois e
// filtra tipo de venda, contratos e pessoas. A regra por meta batida escolhe a
// meta e paga um valor fixo ou um percentual do que a pessoa fez (só nas metas
// em dinheiro). Com os níveis de meta (spec 2026-11-29-niveis-de-meta, seção 4;
// mockup tela 4), a meta é uma lista e, com mais de um nível na academia, o nível
// se escolhe embaixo dela, só entre os níveis cadastrados. O prêmio da equipe
// (spec 2026-11-29-premio-da-equipe; mockup tela 1) escolhe a meta e o nível,
// o valor do prêmio, como dividir e para quem vale, e simula a divisão com o
// mês de agora. No fim, o bloco "Como fica" mostra o exemplo do que a regra
// paga e o que ela pagaria no mês aberto (src/lib/comissoes/exemplo.js). A
// validação e o que se grava moram em
// src/lib/comissoes/regras.js, e a gravação em comissoesWrites.js.
import { useMemo, useState } from 'react';
import { ChartNoAxesColumn, Check, Equal } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { fmtBRL } from '../../../lib/format.js';
import { ehDinheiro, lerValor, nomeDaMeta, valorTexto } from '../../../lib/metas/metas.js';
import { dividirPremio } from '../../../lib/comissoes/calcular.js';
import { NIVEL_META } from '../../../lib/metas/niveis.js';
import { regraDeComissao } from '../../../lib/contratosRegras.js';
import {
  BASES_PERCENTUAL, METAS_DA_REGRA, PERCENTUAL_BASE, RATEIO, TIPOS_REGRA, TIPOS_VENDA, baseInicial, nomeDoNivel, novoIdDeRegra, problemaDaRegra,
  rascunhoDaRegra, regraParaGravar,
} from '../../../lib/comissoes/regras.js';
import { excluirRegra, salvarRegra } from '../../../lib/comissoes/comissoesWrites.js';
import { faltaParaExemplo, fraseDoExemplo, premioDoMes, regraDoRascunho } from '../../../lib/comissoes/exemplo.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../../components/ui/sheet.jsx';
import { RadioGroup, RadioGroupOption } from '../../../components/ui/radio-group.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { Bloco, Campo } from '../contratos/ContratoGaveta.jsx';
import { corDoNivel } from '../metas/metasVisual.js';

const HINT = 'mt-2 text-[12.5px] leading-snug text-muted-foreground';
const OPCAO = 'inline-flex h-[34px] items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco';
const OPCAO_ON = 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300';
const OPCAO_OFF = 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300';

// Uma pílula que liga e desliga, para as listas de escolha múltipla.
function Alternar({ on, onClick, disabled, children }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(OPCAO, on ? OPCAO_ON : OPCAO_OFF, disabled && 'cursor-not-allowed opacity-50 hover:bg-card')}
    >
      {on && <Check size={13} strokeWidth={3} aria-hidden="true" />}
      {children}
    </button>
  );
}

// Escolha de uma opção só, em pílulas.
function Escolha({ rotulo, value, onChange, opcoes }) {
  return (
    <RadioGroup value={value} onValueChange={onChange} aria-label={rotulo} className="flex flex-wrap gap-1.5">
      {opcoes.map(([id, texto]) => (
        <RadioGroupOption key={id} value={id} className={cn(OPCAO, value === id ? OPCAO_ON : OPCAO_OFF)}>{texto}</RadioGroupOption>
      ))}
    </RadioGroup>
  );
}

// Escolha de uma opção só, em segmentos, como o "Vale por" do freepass.
function Segmento({ rotulo, value, onChange, opcoes, disabled }) {
  return (
    <RadioGroup value={value} onValueChange={onChange} disabled={disabled} aria-label={rotulo} className="inline-flex flex-wrap gap-[3px] rounded-[11px] bg-muted p-[3px]">
      {opcoes.map(([id, texto, off]) => (
        <RadioGroupOption
          key={id}
          value={id}
          disabled={disabled || off}
          className={cn('h-8 rounded-lg px-3 text-[13px] font-semibold disabled:opacity-50', value === id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
        >
          {texto}
        </RadioGroupOption>
      ))}
    </RadioGroup>
  );
}

const alternarNa = (lista, id) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);

function CamposVenda({ d, set, planos, vendedores, errado }) {
  const doCatalogo = (planos || []).filter((p) => p.active !== false || d.contratos.includes(p.id));
  return (
    <>
      <Bloco titulo="Quanto paga">
        <div className="grid grid-cols-2 gap-3">
          <Campo id="rg-fixo" rotulo="Valor fixo (R$)">
            <input id="rg-fixo" inputMode="decimal" className={cn(FIELD_INPUT, 'num')} value={d.fixo} onChange={(e) => set('fixo', e.target.value)} placeholder="Opcional" autoComplete="off" aria-invalid={errado('fixo')} />
          </Campo>
          <Campo id="rg-pct" rotulo="Do valor vendido (%)">
            <input id="rg-pct" inputMode="decimal" className={cn(FIELD_INPUT, 'num')} value={d.percentual} onChange={(e) => set('percentual', e.target.value)} placeholder="Opcional" autoComplete="off" aria-invalid={errado('percentual')} />
          </Campo>
        </div>
        <p className={HINT}>Pode usar um, o outro ou os dois.</p>
      </Bloco>
      <Bloco titulo="Tipo de venda">
        <div role="group" aria-label="Tipo de venda" className="flex flex-wrap gap-1.5">
          <Alternar on={d.tiposVenda.length === 0} onClick={() => set('tiposVenda', [])}>Todos</Alternar>
          {TIPOS_VENDA.map((t) => (
            <Alternar key={t.id} on={d.tiposVenda.includes(t.id)} onClick={() => set('tiposVenda', alternarNa(d.tiposVenda, t.id))}>{t.label}</Alternar>
          ))}
        </div>
      </Bloco>
      <Bloco titulo="Contratos">
        <Escolha rotulo="Contratos" value={d.contratosModo} onChange={(v) => set('contratosModo', v)} opcoes={[['todos', 'Todos'], ['escolher', 'Escolher contratos']]} />
        {d.contratosModo === 'escolher' && (
          doCatalogo.length === 0
            ? <p className={HINT}>Nenhum contrato cadastrado.</p>
            : (
              <div role="group" aria-label="Contratos da regra" aria-invalid={errado('contratos')} className="mt-3 flex flex-wrap gap-1.5">
                {doCatalogo.map((p) => {
                  const gera = regraDeComissao(p).geraComissao;
                  return (
                    <Alternar key={p.id} on={d.contratos.includes(p.id)} disabled={!gera && !d.contratos.includes(p.id)} onClick={() => set('contratos', alternarNa(d.contratos, p.id))}>
                      {p.name}{gera ? '' : ' · não gera comissão'}
                    </Alternar>
                  );
                })}
              </div>
            )
        )}
        <p className={HINT}>Contrato com “Gera comissão” desligado nunca entra.</p>
      </Bloco>
      <ParaQuemVale d={d} set={set} vendedores={vendedores} errado={errado} />
    </>
  );
}

// "Para quem vale", da regra por venda e do prêmio da equipe.
function ParaQuemVale({ d, set, vendedores, errado, dica }) {
  return (
    <Bloco titulo="Para quem vale">
      <Escolha rotulo="Para quem vale" value={d.pessoasModo} onChange={(v) => set('pessoasModo', v)} opcoes={[['todos', 'Todos os consultores'], ['escolher', 'Escolher pessoas']]} />
      {d.pessoasModo === 'escolher' && (
        vendedores.length === 0
          ? <p className={HINT}>Ninguém da equipe vende hoje.</p>
          : (
            <div role="group" aria-label="Pessoas da regra" aria-invalid={errado('pessoas')} className="mt-3 flex flex-wrap gap-1.5">
              {vendedores.map((u) => (
                <Alternar key={u.id} on={d.pessoas.includes(u.id)} onClick={() => set('pessoas', alternarNa(d.pessoas, u.id))}>{u.name}</Alternar>
              ))}
            </div>
          )
      )}
      {dica && <p className={HINT}>{dica}</p>}
    </Bloco>
  );
}

// "Qual meta" e "Qual nível", da regra por meta batida e do prêmio da equipe.
// `dica(nivel, daMeta)` é o texto embaixo, que muda com o tipo de regra.
function QualMeta({ d, set, planos, niveis, errado, dica }) {
  // A meta que não é em dinheiro só paga valor fixo.
  const trocarMeta = (v) => { set('metaTipo', v); if (!ehDinheiro(v)) set('metaValor', 'fixo'); };
  const doCatalogo = (planos || []).filter((p) => p.active !== false || p.id === d.metaPlanoId);
  const variosNiveis = (niveis || []).length > 1;
  const nivel = (niveis || []).find((n) => n.id === (d.metaNivelId || NIVEL_META));
  const daMeta = d.metaTipo ? nomeDaMeta({ tipo: d.metaTipo, planoId: d.metaPlanoId }, planos) : null;
  return (
      <Bloco titulo="Qual meta">
        <div className="overflow-hidden rounded-[14px] border border-border">
          <p className="bg-muted px-3.5 pb-1 pt-2 text-[12px] font-semibold text-muted-foreground">Metas da academia</p>
          <RadioGroup value={d.metaTipo} onValueChange={trocarMeta} aria-label="Qual meta" aria-invalid={errado('metaTipo')} className="flex flex-col">
            {METAS_DA_REGRA.map((t) => (
              <RadioGroupOption
                key={t.id}
                value={t.id}
                className={cn(
                  'flex w-full items-center gap-2.5 border-t border-border px-3.5 py-2.5 text-left text-[13.5px] text-foreground outline-none focus-visible:anel-foco focus-visible:ring-inset',
                  d.metaTipo === t.id ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-muted'
                )}
              >
                <span aria-hidden="true" className={cn('grid size-4 flex-none place-items-center rounded-full border-[1.5px]', d.metaTipo === t.id ? 'border-brand-600' : 'border-slate-300 dark:border-slate-600')}>
                  {d.metaTipo === t.id && <span className="size-2 rounded-full bg-brand-600" />}
                </span>
                {t.label}
                {t.id === 'vendas_contrato' && d.metaTipo !== t.id && <span className="ml-auto text-[12.5px] text-muted-foreground">escolha o contrato</span>}
              </RadioGroupOption>
            ))}
          </RadioGroup>
          {d.metaTipo === 'vendas_contrato' && (
            <div className="border-t border-border px-3.5 pb-3 pt-2.5">
              <p className="mb-1.5 text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">Contrato da meta</p>
              {doCatalogo.length === 0
                ? <p className={HINT}>Nenhum contrato cadastrado.</p>
                : <Escolha rotulo="Contrato da meta" value={d.metaPlanoId} onChange={(v) => set('metaPlanoId', v)} opcoes={doCatalogo.map((p) => [p.id, p.name])} />}
            </div>
          )}
          {variosNiveis && (
            <div className="border-t border-border px-3.5 pb-3 pt-2.5">
              <p className="mb-1.5 text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">Qual nível</p>
              <RadioGroup value={d.metaNivelId || NIVEL_META} onValueChange={(v) => set('metaNivelId', v)} aria-label="Qual nível" aria-invalid={errado('metaNivelId')} className="flex flex-wrap gap-1.5">
                {niveis.map((n, i) => (
                  <RadioGroupOption key={n.id} value={n.id} className={cn(OPCAO, (d.metaNivelId || NIVEL_META) === n.id ? OPCAO_ON : OPCAO_OFF)}>
                    <span aria-hidden="true" className="size-2 rounded-full" style={{ background: corDoNivel(i) }} />
                    {n.nome}
                  </RadioGroupOption>
                ))}
              </RadioGroup>
            </div>
          )}
        </div>
        <p className={HINT}>{dica(variosNiveis ? nivel : null, daMeta)}</p>
      </Bloco>
  );
}

const minuscula = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);

// Com a meta individual (spec 2026-11-30-meta-individual-na-comissao), a regra
// por meta batida tem "Sobre o quê" no percentual e "Para quem vale".
function CamposMeta({ d, set, planos, niveis, vendedores, errado }) {
  const dinheiro = ehDinheiro(d.metaTipo);
  const dica = (nivel, daMeta) => (nivel
    ? `A lista mostra só os níveis cadastrados em Metas da academia. Paga quem bate a própria parte${daMeta ? ` na ${nivel.nome} de ${minuscula(daMeta)}` : ''}, em todo mês que tiver esse nível.`
    : 'Paga quem bate a própria parte na divisão da meta do mês. Meta sem divisão não paga ninguém.');
  return (
    <>
      <QualMeta d={d} set={set} planos={planos} niveis={niveis} errado={errado} dica={dica} />
      <Bloco titulo="Quanto paga">
        <Segmento
          rotulo="Quanto paga"
          value={d.metaValor}
          onChange={(v) => set('metaValor', v)}
          opcoes={[['fixo', 'Valor fixo'], ['percentual', '% do que a pessoa fez', !dinheiro]]}
        />
        <div className="mt-3 max-w-[220px]">
          {d.metaValor === 'percentual' ? (
            <Campo id="rg-meta-pct" rotulo="Percentual (%)">
              <input id="rg-meta-pct" inputMode="decimal" className={cn(FIELD_INPUT, 'num')} value={d.percentual} onChange={(e) => set('percentual', e.target.value)} autoComplete="off" aria-invalid={errado('percentual')} />
            </Campo>
          ) : (
            <Campo id="rg-meta-fixo" rotulo="Valor (R$)">
              <input id="rg-meta-fixo" inputMode="decimal" className={cn(FIELD_INPUT, 'num')} value={d.fixo} onChange={(e) => set('fixo', e.target.value)} autoComplete="off" aria-invalid={errado('fixo')} />
            </Campo>
          )}
        </div>
        {d.metaValor === 'percentual' && dinheiro ? (
          <div className="mt-3">
            <p className="mb-1.5 text-[12.5px] font-semibold text-foreground">Sobre o quê</p>
            <Escolha rotulo="Sobre o quê" value={d.percentualBase} onChange={(v) => set('percentualBase', v)} opcoes={BASES_PERCENTUAL.map((b) => [b.id, b.label])} />
            <p className={HINT}>O percentual incide sobre o que a pessoa fez, só sobre o que passou da parte dela ou sobre a própria parte, sempre no nível da regra. Quem não bate a parte não recebe.</p>
          </div>
        ) : (
          <p className={HINT}>{dinheiro || !d.metaTipo ? 'O percentual é do que a pessoa fez na meta.' : 'O percentual só vale nas metas em dinheiro.'}</p>
        )}
      </Bloco>
      <ParaQuemVale
        d={d}
        set={set}
        vendedores={vendedores}
        errado={errado}
        dica="Só recebe quem está na lista e bate a própria parte. Para dar valores diferentes a pessoas diferentes, faça uma regra para cada uma."
      />
    </>
  );
}

const FEZ_A_EQUIPE = { faturamento: 'a equipe vendeu', receita: 'entrou', alunos: 'a equipe tem', vendas_contrato: 'a equipe vendeu' };
const OPCAO_CARTAO = 'flex items-start gap-2.5 rounded-[14px] border-[1.5px] p-3 text-left outline-none focus-visible:anel-foco';

// A simulação do prêmio com o mês de agora, como se o nível fosse batido. No
// prêmio em percentual, `doPremio` ({ premio, texto }) é o prêmio do mês aberto.
function Simulacao({ d, simular, nomes, doPremio }) {
  const valida = d.metaTipo && (d.metaTipo !== 'vendas_contrato' || d.metaPlanoId);
  const medida = useMemo(() => (valida && simular ? simular(d.metaTipo, d.metaPlanoId) : null), [valida, simular, d.metaTipo, d.metaPlanoId]);
  const porPercentual = d.metaValor === 'percentual';
  const premio = porPercentual ? (doPremio?.premio ?? null) : lerValor('faturamento', d.fixo);
  const feitos = Object.entries(medida?.feitoPorPessoa || {})
    .filter(([id]) => d.pessoasModo !== 'escolher' || d.pessoas.includes(id))
    .map(([userId, feito]) => ({ userId, feito, nome: nomes?.[userId] }));
  const total = feitos.reduce((s, f) => s + (f.feito > 0 ? f.feito : 0), 0);
  const partes = Number.isInteger(premio) && premio > 0 ? dividirPremio(premio, feitos, d.rateio) : [];
  const igual = d.rateio === RATEIO.IGUAL;
  let aviso = null;
  if (!valida) aviso = 'Escolha a meta para simular.';
  else if (porPercentual && doPremio && doPremio.premio == null) aviso = doPremio.texto;
  else if (!(Number.isInteger(premio) && premio > 0)) aviso = porPercentual ? 'Informe o percentual da meta para simular.' : 'Informe o valor do prêmio para simular.';
  else if (!partes.length) aviso = 'Ninguém fez nada nesta meta ainda neste mês.';
  return (
    <div className="mt-3 rounded-[14px] border border-border bg-muted/60 px-3.5 py-3 text-[13px]">
      <p className="text-muted-foreground">
        <b className="font-semibold text-foreground">Simulação com o mês de hoje</b>
        {valida && medida && <> · {FEZ_A_EQUIPE[d.metaTipo]} <span className="num">{valorTexto(d.metaTipo, total)}</span></>}
      </p>
      {aviso ? <p className="mt-1.5 text-muted-foreground">{aviso}</p> : (
        <ul className="mt-2 flex flex-col gap-2">
          {partes.map((p) => (
            <li key={p.userId} className="grid grid-cols-[minmax(72px,130px)_minmax(0,1fr)_auto] items-center gap-2.5">
              <span className="truncate">{nomes?.[p.userId] || 'Fora da equipe'}</span>
              <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-border">
                <span className="block h-full rounded-full bg-brand-600" style={{ width: `${igual ? 100 / partes.length : (p.feito / total) * 100}%` }} />
              </span>
              <b className="num whitespace-nowrap text-right font-semibold text-foreground">{fmtBRL(p.valor / 100)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// O "Como fica" (spec 2026-11-29-premio-da-equipe, "Exemplo na gaveta"): a frase
// de exemplo e o que a regra sozinha pagaria no mês aberto, a cada campo, antes
// de salvar. Não é região viva, para o leitor de tela não repetir a cada tecla.
function ComoFica({ d, planos, niveis, nomes, config, simular, medidas, noMes, mesTexto }) {
  const regra = useMemo(() => regraDoRascunho(d), [d]);
  const falta = faltaParaExemplo(regra);
  const equipe = d.tipo === TIPOS_REGRA.EQUIPE;
  const frase = !falta && !equipe ? fraseDoExemplo(regra, { planos, config, medidas, niveis, nomes }) : null;
  const doPremio = equipe && !falta && regra.percentual ? premioDoMes(regra, { medidas, niveis, mesTexto }) : null;
  const doMes = useMemo(() => (!falta && noMes ? noMes(regra) : null), [falta, noMes, regra]);
  return (
    <Bloco titulo="Como fica">
      <p className={cn(HINT, 'mt-0')}>É uma simulação com o que a academia tem hoje. O valor de verdade sai no fechamento do mês.</p>
      {equipe && doPremio?.premio != null && <p className="mt-3 text-[13px] text-foreground">{doPremio.texto}</p>}
      {equipe ? <Simulacao d={d} simular={simular} nomes={nomes} doPremio={doPremio} /> : (
        <div className="mt-3 rounded-[14px] border border-border bg-muted/60 px-3.5 py-3 text-[13px]">
          <p className={falta ? 'text-muted-foreground' : 'text-foreground'}>{falta || frase.texto}</p>
          {frase?.detalhe && <p className="mt-1 text-muted-foreground">{frase.detalhe}</p>}
        </div>
      )}
      {!falta && (
        <div className="mt-3 rounded-[14px] border border-border px-3.5 py-3 text-[13px]">
          <h4 className="font-semibold text-foreground">Neste mês, com o que já foi feito até agora</h4>
          {doMes == null && <p className="mt-1.5 text-muted-foreground">Calculando…</p>}
          {doMes && !doMes.pessoas.length && <p className="mt-1.5 text-muted-foreground">Até agora, esta regra não pagaria nada em {mesTexto}.</p>}
          {doMes?.pessoas.length > 0 && (
            <>
              <ul aria-label="O que a regra pagaria neste mês" className="mt-2 flex flex-col gap-1.5">
                {doMes.pessoas.map((p) => (
                  <li key={p.userId} className="flex items-baseline justify-between gap-3">
                    <span className="truncate">{nomes?.[p.userId] || 'Fora da equipe'}</span>
                    <b className="num whitespace-nowrap font-semibold text-foreground">{fmtBRL(p.valor / 100)}</b>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex items-baseline justify-between gap-3 border-t border-border pt-2 font-semibold text-foreground">
                <span>Total</span>
                <span className="num">{fmtBRL(doMes.total / 100)}</span>
              </p>
            </>
          )}
        </div>
      )}
    </Bloco>
  );
}

function CamposEquipe({ d, set, planos, niveis, vendedores, errado }) {
  const dinheiro = ehDinheiro(d.metaTipo);
  const primeiro = nomeDoNivel(niveis, NIVEL_META);
  const dica = (nivel) => `${nivel ? 'A lista mostra só os níveis cadastrados em Metas da academia. ' : ''}Vale o total da academia, então funciona também com a meta sem divisão.`;
  const opcoes = [
    [RATEIO.PROPORCIONAL, 'Proporcional ao que cada um fez', 'Quem fez mais leva mais', ChartNoAxesColumn],
    [RATEIO.IGUAL, 'Igual entre todos', 'Todos que fizeram levam o mesmo', Equal],
  ];
  return (
    <>
      <QualMeta d={d} set={set} planos={planos} niveis={niveis} errado={errado} dica={dica} />
      <Bloco titulo="Valor do prêmio">
        <Segmento
          rotulo="Valor do prêmio"
          value={d.metaValor}
          onChange={(v) => set('metaValor', v)}
          opcoes={[['fixo', 'Valor fixo'], ['percentual', 'Percentual da meta da academia', !dinheiro]]}
        />
        {d.metaValor === 'percentual' && dinheiro ? (
          <>
            <div className="mt-3 max-w-[220px]">
              <Campo id="rg-premio-pct" rotulo="Percentual da meta (%)">
                <input id="rg-premio-pct" inputMode="decimal" className={cn(FIELD_INPUT, 'num')} value={d.percentual} onChange={(e) => set('percentual', e.target.value)} placeholder="1,5" autoComplete="off" aria-invalid={errado('percentual')} />
              </Campo>
            </div>
            <div className="mt-3">
              <p className="mb-1.5 text-[12.5px] font-semibold text-foreground">Sobre qual nível</p>
              <Escolha
                rotulo="Sobre qual nível"
                value={d.percentualBase}
                onChange={(v) => set('percentualBase', v)}
                opcoes={[[PERCENTUAL_BASE.ALVO_BASE, `Da ${primeiro}`], [PERCENTUAL_BASE.ALVO, 'Do próprio nível']]}
              />
            </div>
            <p className={HINT}>O prêmio acompanha a meta de cada mês: é o percentual do valor do nível escolhido, e só sai quando a academia bate o nível da regra.</p>
          </>
        ) : (
          <>
            <div className="mt-3 max-w-[220px]">
              <Campo id="rg-premio" rotulo="Valor do prêmio (R$)">
                <input id="rg-premio" inputMode="decimal" className={cn(FIELD_INPUT, 'num')} value={d.fixo} onChange={(e) => set('fixo', e.target.value)} placeholder="2.500,00" autoComplete="off" aria-invalid={errado('fixo')} />
              </Campo>
            </div>
            <p className={HINT}>{dinheiro || !d.metaTipo ? 'É o valor inteiro, dividido entre os consultores sempre que a academia bate o nível.' : 'O percentual da meta só vale nas metas em dinheiro.'}</p>
          </>
        )}
      </Bloco>
      <Bloco titulo="Como dividir">
        <RadioGroup value={d.rateio} onValueChange={(v) => set('rateio', v)} aria-label="Como dividir" aria-invalid={errado('rateio')} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {opcoes.map(([id, titulo, sub, Icone]) => (
            <RadioGroupOption
              key={id}
              value={id}
              className={cn(OPCAO_CARTAO, d.rateio === id ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/15' : 'border-border bg-card hover:bg-muted')}
            >
              <Icone size={18} strokeWidth={1.7} aria-hidden="true" className="mt-0.5 flex-none text-muted-foreground" />
              <span>
                <span className="block text-[13.5px] font-semibold text-foreground">{titulo}</span>
                <span className="block text-[12.5px] text-muted-foreground">{sub}</span>
              </span>
            </RadioGroupOption>
          ))}
        </RadioGroup>
      </Bloco>
      <ParaQuemVale
        d={d}
        set={set}
        vendedores={vendedores}
        errado={errado}
        dica="Quem fica de fora não entra na divisão, e a parte dele se espalha entre os outros. Quem não fez nada não recebe."
      />
    </>
  );
}

// `simular(tipo, planoId)` mede a meta no mês de agora (o que cada um fez), para
// a simulação do prêmio da equipe, e `nomes` dá o nome de cada pessoa. Para o
// "Como fica": `config` (quando a venda conta), `medidas` (as metas do mês aberto
// medidas), `noMes(regra)` (o que a regra sozinha pagaria no mês, ou null
// enquanto as leituras chegam) e `mesTexto`.
export function RegraGaveta({ db, regra, planos, vendedores, niveis, appUser, onClose, simular, nomes, config, medidas, noMes, mesTexto }) {
  const toast = useToast();
  const novo = !regra;
  const [d, setD] = useState(() => rascunhoDaRegra(regra));
  const [problema, setProblema] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const set = (campo, v) => { setProblema(null); setD((x) => ({ ...x, [campo]: v })); };
  const errado = (campo) => problema?.field === campo || undefined;

  const salvar = async () => {
    if (salvando) return;
    const p = problemaDaRegra(d, { niveis });
    if (p) { setProblema(p); return; }
    setSalvando(true);
    try {
      await salvarRegra({ db, id: d.id || novoIdDeRegra(), regra: regraParaGravar(d), appUser });
      toast.success('Regra salva.');
      onClose();
    } catch (err) {
      console.error(err);
      setProblema({ field: null, message: 'Não foi possível salvar a regra.' });
      setSalvando(false);
    }
  };

  const excluir = async () => {
    if (salvando || !window.confirm(`Excluir a regra "${regra.nome}"?`)) return;
    try {
      await excluirRegra({ db, id: regra.id });
    } catch (err) {
      console.error(err);
      setProblema({ field: null, message: 'Não foi possível excluir a regra.' });
      return;
    }
    toast.success('Regra excluída.');
    onClose();
  };

  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        overlayClassName="z-[130] bg-ink-950/35"
        // Fundo opaco, como a gaveta do contrato: no escuro o bg-card é translúcido.
        className="z-[130] w-full gap-0 border-border bg-white p-0 sm:max-w-[520px] dark:bg-ink-900"
      >
        <header className="border-b border-border px-6 pb-3.5 pt-5">
          <SheetTitle className="font-display text-[20px] font-bold leading-tight text-foreground">{novo ? 'Nova regra' : regra.nome}</SheetTitle>
          <SheetDescription className="mt-1 text-[13px] text-muted-foreground">
            {novo ? 'Escolha primeiro se a regra paga por venda, por meta batida ou um prêmio para a equipe.' : 'As mudanças valem para a conta do mês aberto.'}
          </SheetDescription>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-6 pb-6">
          <Bloco titulo="Tipo de regra">
            <Segmento
              rotulo="Tipo de regra"
              value={d.tipo}
              onChange={(v) => { set('tipo', v); set('percentualBase', baseInicial(v)); }}
              disabled={!novo}
              opcoes={[[TIPOS_REGRA.VENDA, 'Por venda'], [TIPOS_REGRA.META, 'Por meta batida'], [TIPOS_REGRA.EQUIPE, 'Prêmio da equipe']]}
            />
            {novo && d.tipo === TIPOS_REGRA.EQUIPE && <p className={HINT}>Quando a academia bate a meta, um valor é dividido entre os consultores.</p>}
            {!novo && <p className={HINT}>O tipo não muda depois de criado.</p>}
          </Bloco>
          <Bloco>
            <Campo id="rg-nome" rotulo="Nome">
              <input id="rg-nome" className={FIELD_INPUT} value={d.nome} onChange={(e) => set('nome', e.target.value)} placeholder="Ex.: Matrícula nova" maxLength={80} autoComplete="off" aria-invalid={errado('nome')} />
            </Campo>
          </Bloco>
          {d.tipo === TIPOS_REGRA.META && <CamposMeta d={d} set={set} planos={planos} niveis={niveis} vendedores={vendedores} errado={errado} />}
          {d.tipo === TIPOS_REGRA.EQUIPE && (
            <CamposEquipe d={d} set={set} planos={planos} niveis={niveis} vendedores={vendedores} errado={errado} />
          )}
          {d.tipo === TIPOS_REGRA.VENDA && <CamposVenda d={d} set={set} planos={planos} vendedores={vendedores} errado={errado} />}
          <ComoFica d={d} planos={planos} niveis={niveis} nomes={nomes} config={config} simular={simular} medidas={medidas} noMes={noMes} mesTexto={mesTexto} />
        </div>
        <footer className="flex flex-col gap-1 border-t border-border px-6 py-3.5">
          <p role="status" className="min-h-[18px] text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">{problema?.message || ''}</p>
          <div className="flex items-center gap-2">
            {!novo && (
              <button
                type="button"
                onClick={excluir}
                disabled={salvando}
                className="h-9 rounded-[10px] px-3 text-[13px] font-semibold text-rose-700 outline-none hover:bg-rose-50 focus-visible:anel-foco dark:text-rose-300 dark:hover:bg-rose-500/10"
              >
                Excluir
              </button>
            )}
            <span className="flex-1" />
            <SettingsBtn onClick={onClose}>Cancelar</SettingsBtn>
            <SettingsBtn kind="primary" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar regra'}</SettingsBtn>
          </div>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
