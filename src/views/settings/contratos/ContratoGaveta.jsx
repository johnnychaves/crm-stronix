// O editor de um contrato ou de um freepass, numa gaveta pela direita (o Sheet
// do shadcn, como o Novo lead). O tipo só se escolhe na criação. "Com
// recorrência" cobra no cartão todo mês pelo STRONIX Pay e só se cria com ele
// ligado (payOn). O contrato grava em
// stronix_planos, com os campos de src/lib/contratosRegras.js. O freepass grava
// a lista em stronix_config/general.freepassTypes, com a validação e a troca do
// padrão de src/lib/visitante.js, e o adicional grava a lista em
// stronix_config/general.adicionais (src/lib/adicionais.js). Nenhum dos dois
// se exclui: saem da venda pela chave. A gravação mora em
// src/lib/contratosWrites.js.
import { useState } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { fmtBRL, lerValorMensal, parseValorBRL, valorToInput } from '../../../lib/format.js';
import { FREEPASS_KINDS, FREEPASS_MAX, freepassTypeProblem } from '../../../lib/visitante.js';
import { adicionalProblem, adicionalTexto } from '../../../lib/adicionais.js';
import {
  AVISO_RENOVACAO_MAX, AVISO_RENOVACAO_MIN, DURACAO_MAX, PARCELAS_MAX, PARCELAS_MIN, RECORRENCIA_MAX, RECORRENCIA_MIN, TIPOS_CONTRATO, TRANCA_MAX_DIAS, TRANCA_MAX_VEZES,
  adicionaisParaPlano, ehRecorrente, planoDoRascunho, planosQueAceitam, problemaDoContrato, rascunhoDoPlano, tipoDoPlano,
} from '../../../lib/contratosRegras.js';
import { AULAS_SEMANA_MAX, PERIODOS_REPOSICAO, REPOSICOES_MAX, rascunhoDaAgenda } from '../../../lib/agenda/regra.js';
import {
  excluirContrato, gravarAdicional, gravarContrato, gravarFreepass, motivoParaNaoExcluir,
} from '../../../lib/contratosWrites.js';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../../components/ui/sheet.jsx';
import { RadioGroup, RadioGroupOption } from '../../../components/ui/radio-group.jsx';
import { Switch } from '../../../components/ui/switch.jsx';
import { Checkbox } from '../../../components/ui/checkbox.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { useModelosDeContrato } from '../../../hooks/useModelosDeContrato.js';
import {
  PRAZO_MAX_DIAS, assinaturaDoRascunho, modelosParaEscolher, problemaDaAssinatura, rascunhoDaAssinatura,
} from '../../../lib/contratoModelos/assinatura.js';

const FREEPASS = 'freepass';
const ADICIONAL = 'adicional';
const HINT = 'mt-2 text-[12.5px] leading-snug text-muted-foreground';
const INLINE = 'flex flex-wrap items-center gap-2 text-[13.5px] text-slate-700 dark:text-slate-300';
const OPCAO = 'inline-flex h-[34px] items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold';
const OPCAO_OFF = 'border-border bg-card text-slate-700 hover:bg-muted dark:text-slate-300';
const FP_VAZIO = { name: '', modalidadeId: '', kind: FREEPASS_KINDS.DIAS, quantity: '', padrao: false, ativo: true };
const CHIP_PLANO = 'inline-flex h-[22px] items-center whitespace-nowrap rounded-[7px] bg-muted px-2 text-[12px] text-slate-700 dark:text-slate-300';
const AD_VAZIO = { name: '', modalidadeId: '', valorMensal: '', ativo: true };
const novoIdFreepass = () => `fp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function Bloco({ titulo, chave, children }) {
  return (
    <section className="border-b border-border py-4 last:border-b-0">
      {(titulo || chave) && (
        <div className="mb-2.5 flex items-center justify-between gap-3">
          {titulo && <h3 className="font-display text-[14px] font-bold text-foreground">{titulo}</h3>}
          {chave}
        </div>
      )}
      {children}
    </section>
  );
}

export const Campo = ({ id, rotulo, children }) => (
  <div className="flex flex-col gap-1.5">
    <label htmlFor={id} className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">{rotulo}</label>
    {children}
  </div>
);

// A chave liga e desliga. `nome` é o que o leitor de tela ouve, quando o
// rótulo à vista se repete (os dois "Permite").
function Chave({ checked, onChange, rotulo, nome }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 text-[13.5px] font-medium text-foreground">
      <Switch checked={checked} onCheckedChange={onChange} aria-label={nome || rotulo} />
      {rotulo}
    </label>
  );
}

function Numero({ rotulo, value, onChange, min, max, invalido }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      aria-label={rotulo}
      aria-invalid={invalido || undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(FIELD_INPUT, 'num w-[84px]')}
    />
  );
}

function TipoCartao({ value, titulo, sub, on = false, freepass = false, adicional = false, disabled }) {
  return (
    <RadioGroupOption
      value={value}
      disabled={disabled}
      className={cn(
        'flex flex-col items-start gap-0.5 rounded-xl border-[1.5px] px-3 py-2.5 text-left',
        on
          ? (freepass ? 'border-teal-600 bg-teal-50 disabled:opacity-100 dark:bg-teal-500/10'
            : (adicional ? 'border-violet-600 bg-violet-50 disabled:opacity-100 dark:bg-violet-500/10' : 'border-brand-600 bg-brand-50 disabled:opacity-100 dark:bg-brand-500/15'))
          : 'border-border bg-card'
      )}
    >
      <span className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-semibold text-foreground">
        {titulo}
      </span>
      <span className="text-[12px] leading-snug text-muted-foreground">{sub}</span>
    </RadioGroupOption>
  );
}

// "Com 50%, uma venda de R$ 2.988,00 soma R$ 1.494,00 para a meta de
// faturamento." Sem valor ou percentual válido, a frase geral.
function exemploMeta(valor, percentual) {
  const pct = Number(percentual);
  if (valor == null || valor <= 0 || String(percentual).trim() === '' || !Number.isInteger(pct) || pct < 0 || pct > 100) {
    return 'O percentual diz quanto do valor da venda conta para a meta de faturamento.';
  }
  return `Com ${pct}%, uma venda de ${fmtBRL(valor)} soma ${fmtBRL((valor * pct) / 100)} para a meta de faturamento.`;
}

const PERIODOS = [
  [PERIODOS_REPOSICAO.SEMANA, 'Por semana'],
  [PERIODOS_REPOSICAO.MES, 'Por mês'],
  [PERIODOS_REPOSICAO.CONTRATO, 'No contrato inteiro'],
];

// Uma linha do bloco Agenda. Em branco, a modalidade é livre e o resto some.
function LinhaAgenda({ nome, e, mudar, problema }) {
  const temAulas = String(e.aulasSemana).trim() !== '';
  const erroRep = problema?.campo === 'reposicoes';
  return (
    <div role="group" aria-label={`Agenda de ${nome}`} className="flex flex-col gap-2.5 rounded-xl border border-border px-3 py-2.5">
      <div className={INLINE}>
        <span className="min-w-[96px] font-semibold text-foreground">{nome}</span>
        <Numero rotulo={`Aulas por semana de ${nome}`} value={e.aulasSemana} onChange={(v) => mudar({ aulasSemana: v })} min={1} max={AULAS_SEMANA_MAX} invalido={(problema && !erroRep) || undefined} />
        aulas por semana
      </div>
      {temAulas ? (
        <>
          <div className={INLINE}>
            Até <Numero rotulo={`Reposições de ${nome}`} value={e.reposicoes} onChange={(v) => mudar({ reposicoes: v })} min={0} max={REPOSICOES_MAX} invalido={erroRep || undefined} /> reposições
            <RadioGroup value={e.periodo} onValueChange={(v) => mudar({ periodo: v })} aria-label={`Período das reposições de ${nome}`} className="inline-flex gap-[3px] rounded-[11px] bg-muted p-[3px]">
              {PERIODOS.map(([p, rotulo]) => (
                <RadioGroupOption
                  key={p}
                  value={p}
                  className={cn('h-8 rounded-lg px-3 text-[13px] font-semibold', e.periodo === p ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
                >
                  {rotulo}
                </RadioGroupOption>
              ))}
            </RadioGroup>
          </div>
          <div>
            <Chave checked={e.noApp} onChange={(v) => mudar({ noApp: v })} rotulo="O aluno agenda pelo app" nome={`O aluno agenda ${nome} pelo app`} />
            <p className={HINT}>Vale quando o app do aluno tiver a aba Aulas.</p>
          </div>
        </>
      ) : (
        <p className="text-[12.5px] leading-snug text-muted-foreground">Em branco é livre, sem agenda.</p>
      )}
      {problema && <p className="text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">{problema.message}</p>}
    </div>
  );
}

// O contrato para assinar (etapa 2 dos modelos de contrato): o modelo que quem
// compra este contrato assina e a trava da catraca. Fica fora do rascunho do
// plano (contratosRegras.js) porque o modelo mora em contratoModelos/.
function BlocoAssinatura({ a, mudar, modelos, problema }) {
  const lista = modelosParaEscolher(modelos, a.modeloId);
  const carregando = modelos == null;
  return (
    <Bloco titulo="Contrato para assinar">
      <Campo id="ct-modelo" rotulo="Modelo">
        <select
          id="ct-modelo"
          className={FIELD_INPUT}
          value={a.modeloId}
          disabled={carregando}
          onChange={(e) => mudar({ modeloId: e.target.value, ...(e.target.value ? {} : { bloquear: false }) })}
        >
          <option value="">{carregando ? 'Carregando os modelos…' : 'Nenhum, não manda contrato para assinar'}</option>
          {lista.map((m) => (
            <option key={m.id} value={m.id}>{m.nome}{m.arquivado ? ' (arquivado)' : ` · versão ${m.versao}`}</option>
          ))}
        </select>
      </Campo>
      <p className={HINT}>
        {!carregando && lista.length === 0
          ? 'Nenhum modelo publicado ainda. Monte e publique um em Modelos de contrato, logo abaixo de Contratos.'
          : 'Quem comprar este contrato recebe o texto do modelo, já preenchido, para assinar pelo celular. Vários contratos podem usar o mesmo modelo.'}
      </p>
      {a.modeloId && (
        <div className="mt-3 flex flex-col gap-2">
          <Chave checked={a.bloquear} onChange={(v) => mudar({ bloquear: v })} rotulo="Bloquear a catraca até assinar" />
          {a.bloquear && (
            <div className={INLINE}>
              Prazo de <Numero rotulo="Dias para assinar" value={a.prazoDias} onChange={(v) => mudar({ prazoDias: v })} min={1} max={PRAZO_MAX_DIAS} invalido={problema?.field === 'prazoDias'} /> dias depois do envio
            </div>
          )}
          <p className="text-[12.5px] leading-snug text-muted-foreground">
            {a.bloquear
              ? 'Passou o prazo sem assinar, o aluno entra em Clientes bloqueados. Enquanto a catraca for da Next Fit, a recepção bloqueia lá; quando a Gestão comandar a catraca, o bloqueio será sozinho.'
              : 'Desligado, o aluno recebe o contrato e treina normalmente, assinando ou não.'}
          </p>
        </div>
      )}
    </Bloco>
  );
}

const FIM = 'flex min-h-11 w-full flex-col items-start gap-0.5 rounded-xl border-[1.5px] px-3 py-2.5 text-left';

// A cobrança do plano com recorrência: o valor de cada mês, quantos meses e o
// que acontece quando eles acabam.
function CamposRecorrencia({ d, set, errado, total }) {
  const meses = Number(d.durationMonths);
  return (
    <>
      <Bloco titulo="Cobrança no cartão">
        <div className="grid grid-cols-2 gap-3">
          <Campo id="ct-mensal" rotulo="Valor por mês (R$)">
            <input id="ct-mensal" inputMode="decimal" className={cn(FIELD_INPUT, 'num')} value={d.valorMensal} onChange={(e) => set('valorMensal', e.target.value)} placeholder="273,90" autoComplete="off" aria-invalid={errado('valorMensal')} />
          </Campo>
          <Campo id="ct-meses" rotulo="Duração (meses)">
            <input id="ct-meses" type="number" inputMode="numeric" min={RECORRENCIA_MIN} max={RECORRENCIA_MAX} step={1} className={cn(FIELD_INPUT, 'num')} value={d.durationMonths} onChange={(e) => set('durationMonths', e.target.value)} aria-invalid={errado('durationMonths')} />
          </Campo>
        </div>
        <p className="mt-2 text-[13px] text-slate-700 dark:text-slate-300">
          {total == null
            ? 'O cartão do aluno é cobrado uma vez por mês, sozinho.'
            : <>São <b className="num font-semibold">{meses}</b> cobranças de <b className="num font-semibold">{fmtBRL(total / meses)}</b>. Contrato de <b className="num font-semibold">{fmtBRL(total)}</b>.</>}
        </p>
      </Bloco>
      <Bloco titulo={Number.isInteger(meses) && meses > 1 ? `Quando os ${meses} meses acabarem` : 'Quando os meses acabarem'}>
        <RadioGroup value={d.renova ? 'renova' : 'nao'} onValueChange={(v) => set('renova', v === 'renova')} aria-label="Quando os meses acabarem" className="grid gap-2">
          <RadioGroupOption value="nao" className={cn(FIM, d.renova ? 'border-border bg-card' : 'border-brand-600 bg-brand-50 dark:bg-brand-500/15')}>
            <span className="text-[13.5px] font-semibold text-foreground">Não renova</span>
            <span className="text-[12px] leading-snug text-muted-foreground">As cobranças param na última. A renovação entra na Meta do consultor.</span>
          </RadioGroupOption>
          <RadioGroupOption value="renova" className={cn(FIM, d.renova ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/15' : 'border-border bg-card')}>
            <span className="text-[13.5px] font-semibold text-foreground">Renova sozinho</span>
            <span className="text-[12px] leading-snug text-muted-foreground">Começa outro contrato igual, pelo preço do plano no dia do aviso, no mesmo cartão.</span>
          </RadioGroupOption>
        </RadioGroup>
        {d.renova && (
          <div className={cn(INLINE, 'mt-3')}>
            Avisar o aluno <Numero rotulo="Dias de aviso antes de renovar" value={d.avisoDias} onChange={(v) => set('avisoDias', v)} min={AVISO_RENOVACAO_MIN} max={AVISO_RENOVACAO_MAX} invalido={errado('avisoDias')} /> dias antes de renovar
          </div>
        )}
        <p className={HINT}>Vale para as próximas vendas deste plano. Na ficha, dá para mudar só para um aluno.</p>
      </Bloco>
    </>
  );
}

function CamposContrato({ d, set, modalities, adicionais, problema, assinatura }) {
  const errado = (campo) => problema?.field === campo || undefined;
  const recorrente = ehRecorrente(d);
  const meses = Number(d.durationMonths);
  const mensal = parseValorBRL(d.valorMensal);
  const mesesValidos = Number.isInteger(meses) && meses >= RECORRENCIA_MIN && meses <= RECORRENCIA_MAX;
  const totalRecorrente = mensal > 0 && mesesValidos ? (Math.round(mensal * 100) * meses) / 100 : null;
  const valor = recorrente ? totalRecorrente : parseValorBRL(d.value);
  const porMes = valor != null && valor >= 0 && Number.isInteger(meses) && meses >= 1 && meses <= DURACAO_MAX ? valor / meses : null;
  const alternar = (id) => {
    const marcar = !d.modalityIds.includes(id);
    set('modalityIds', marcar ? [...d.modalityIds, id] : d.modalityIds.filter((x) => x !== id));
    // Desmarcar não apaga a entrada, para o número voltar se marcar de novo.
    if (marcar && !d.agenda[id]) set('agenda', { ...d.agenda, ...rascunhoDaAgenda(null, [id]) });
  };
  const mudarAgenda = (id, parte) => set('agenda', { ...d.agenda, [id]: { ...d.agenda[id], ...parte } });
  const comAgenda = modalities.filter((m) => d.modalityIds.includes(m.id));
  const oferecidos = adicionaisParaPlano(adicionais, d.modalityIds);
  const marcarAdicional = (id, on) => set('adicionaisAceitos', on ? [...d.adicionaisAceitos, id] : d.adicionaisAceitos.filter((x) => x !== id));
  return (
    <>
      <Bloco>
        <Campo id="ct-nome" rotulo="Nome">
          <input id="ct-nome" className={FIELD_INPUT} value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Clube+ Start" autoComplete="off" aria-invalid={errado('name')} />
        </Campo>
      </Bloco>
      <Bloco titulo="Modalidades">
        {modalities.length === 0 ? (
          <p className={HINT}>Nenhuma modalidade cadastrada. Cadastre em Modalidades e unidades.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {modalities.map((m) => {
              const on = d.modalityIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => alternar(m.id)}
                  className={cn(OPCAO, 'outline-none focus-visible:anel-foco', on ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' : OPCAO_OFF)}
                >
                  {on && <Check size={13} strokeWidth={3} aria-hidden="true" />}
                  {m.name}
                </button>
              );
            })}
          </div>
        )}
        <p className={HINT}>O que o aluno pode fazer com este contrato.</p>
      </Bloco>
      <Bloco titulo="Agenda">
        {comAgenda.length === 0 ? (
          <p className={HINT}>Marque uma modalidade para definir a agenda.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {comAgenda.map((m) => (
              <LinhaAgenda
                key={m.id}
                nome={m.name}
                e={d.agenda[m.id] || rascunhoDaAgenda(null, [m.id])[m.id]}
                mudar={(parte) => mudarAgenda(m.id, parte)}
                problema={problema?.field === 'agenda' && problema.modalidadeId === m.id ? problema : null}
              />
            ))}
          </div>
        )}
      </Bloco>
      {/* Só os adicionais ativos cuja modalidade o plano ainda não tem. */}
      <Bloco titulo="Adicionais aceitos">
        {oferecidos.length === 0 ? (
          <p className={HINT}>
            {adicionais.some((a) => a.ativo !== false)
              ? 'Este contrato já tem as modalidades dos adicionais cadastrados.'
              : 'Nenhum adicional cadastrado. Crie um em “Novo contrato”, escolhendo o tipo Adicional.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {oferecidos.map((a) => (
              <li key={a.id} className="flex items-center gap-2.5">
                <Checkbox id={`ad-${a.id}`} checked={d.adicionaisAceitos.includes(a.id)} onCheckedChange={(v) => marcarAdicional(a.id, v === true)} />
                <label htmlFor={`ad-${a.id}`} className="cursor-pointer text-[13.5px] font-medium text-foreground">
                  {adicionalTexto({ nome: a.name, valorMensal: a.valorMensal })}
                </label>
              </li>
            ))}
          </ul>
        )}
        <p className={HINT}>O cliente pode incluir estes adicionais na venda, com preço próprio.</p>
      </Bloco>
      {recorrente && <CamposRecorrencia d={d} set={set} errado={errado} total={totalRecorrente} />}
      {!recorrente && <Bloco>
        <div className="grid grid-cols-2 gap-3">
          <Campo id="ct-meses" rotulo="Duração (meses)">
            <input id="ct-meses" type="number" inputMode="numeric" min={1} max={DURACAO_MAX} step={1} className={cn(FIELD_INPUT, 'num')} value={d.durationMonths} onChange={(e) => set('durationMonths', e.target.value)} aria-invalid={errado('durationMonths')} />
          </Campo>
          <Campo id="ct-valor" rotulo="Valor total (R$)">
            <input id="ct-valor" inputMode="decimal" className={cn(FIELD_INPUT, 'num')} value={d.value} onChange={(e) => set('value', e.target.value)} placeholder="1.308,00" autoComplete="off" aria-invalid={errado('value')} />
          </Campo>
        </div>
        <p className="mt-2 text-[13px] text-slate-700 dark:text-slate-300">
          {porMes == null ? 'Com a duração e o valor, aparece quanto dá por mês.' : <>Dá <b className="num font-semibold">{fmtBRL(porMes)}</b> por mês.</>}
        </p>
      </Bloco>}
      <Bloco titulo="Trancamento" chave={<Chave checked={d.trancaPermite} onChange={(v) => set('trancaPermite', v)} rotulo="Permite" nome="Permite trancamento" />}>
        {d.trancaPermite ? (
          <>
            <div className={INLINE}>
              Até <Numero rotulo="Dias de trancamento" value={d.trancaDias} onChange={(v) => set('trancaDias', v)} min={1} max={TRANCA_MAX_DIAS} invalido={errado('trancaDias')} /> dias no total, em até
              <Numero rotulo="Vezes de trancamento" value={d.trancaVezes} onChange={(v) => set('trancaVezes', v)} min={1} max={TRANCA_MAX_VEZES} invalido={errado('trancaVezes')} /> vezes
            </div>
            <p className={HINT}>Deixe vazio para não ter limite.</p>
          </>
        ) : (
          <p className={HINT}>Este contrato não tranca.</p>
        )}
      </Bloco>
      {!recorrente && <Bloco titulo="Parcelamento no cartão" chave={<Chave checked={d.parcelaPermite} onChange={(v) => set('parcelaPermite', v)} rotulo="Permite" nome="Permite parcelamento no cartão" />}>
        {d.parcelaPermite && (
          <div className={INLINE}>
            Em até <Numero rotulo="Número de parcelas" value={d.parcelas} onChange={(v) => set('parcelas', v)} min={PARCELAS_MIN} max={PARCELAS_MAX} invalido={errado('parcelas')} />x
          </div>
        )}
        <p className={HINT}>Fica no contrato para o consultor saber o que pode oferecer. As parcelas vêm com o Financeiro.</p>
      </Bloco>}
      {/* Se a venda gera comissão e quanto dela entra para a meta de
          faturamento (spec 2026-11-29-comissao-no-contrato-e-metas, Parte 1).
          O percentual vale mesmo sem comissão: ele é da meta. Quanto cada venda
          paga mora nas regras de Comissões (spec 2026-11-29-comissoes). */}
      <Bloco titulo="Comissão e meta" chave={<Chave checked={d.geraComissao} onChange={(v) => set('geraComissao', v)} rotulo="Gera comissão" />}>
        <div className="grid grid-cols-2 gap-3">
          <Campo id="ct-meta" rotulo="Entra para a meta (%)">
            <input id="ct-meta" type="number" inputMode="numeric" min={0} max={100} step={1} className={cn(FIELD_INPUT, 'num')} value={d.percentualMeta} onChange={(e) => set('percentualMeta', e.target.value)} aria-invalid={errado('percentualMeta')} />
          </Campo>
        </div>
        <p className={HINT}>
          {d.geraComissao ? 'Quanto cada venda paga fica nas regras, em Comissões. ' : 'A venda deste contrato não conta para comissão. '}
          {exemploMeta(valor, d.percentualMeta)}
        </p>
      </Bloco>
      {assinatura && <BlocoAssinatura {...assinatura} problema={problema} />}
      <Bloco>
        <Chave checked={d.active} onChange={(v) => set('active', v)} rotulo="Disponível para venda" />
        <p className={HINT}>Desligado, sai da lista de venda e continua no histórico de quem já tem.</p>
      </Bloco>
    </>
  );
}

function CamposAdicional({ d, set, modalities, aceitoPor, problema }) {
  const errado = (campo) => problema?.field === campo || undefined;
  return (
    <>
      <Bloco>
        <Campo id="ad-nome" rotulo="Nome">
          <input id="ad-nome" className={FIELD_INPUT} value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Musculação" autoComplete="off" aria-invalid={errado('name')} />
        </Campo>
      </Bloco>
      <Bloco titulo="Modalidade">
        {modalities.length === 0 ? (
          <p className={HINT}>Nenhuma modalidade cadastrada. Cadastre em Modalidades e unidades.</p>
        ) : (
          <RadioGroup value={d.modalidadeId} onValueChange={(v) => set('modalidadeId', v)} aria-label="Modalidade" aria-invalid={errado('modalidadeId')} className="flex flex-wrap gap-1.5">
            {modalities.map((m) => (
              <RadioGroupOption
                key={m.id}
                value={m.id}
                className={cn(OPCAO, d.modalidadeId === m.id ? 'border-violet-600 bg-violet-50 text-violet-800 dark:bg-violet-500/10 dark:text-violet-200' : OPCAO_OFF)}
              >
                {m.name}
              </RadioGroupOption>
            ))}
          </RadioGroup>
        )}
        <p className={HINT}>O que o aluno passa a poder fazer quando o adicional entra no contrato.</p>
      </Bloco>
      <Bloco>
        <Campo id="ad-valor" rotulo="Valor de tabela por mês (R$)">
          <input id="ad-valor" inputMode="decimal" className={cn(FIELD_INPUT, 'num')} value={d.valorMensal} onChange={(e) => set('valorMensal', e.target.value)} placeholder="9,90" autoComplete="off" aria-invalid={errado('valorMensal')} />
        </Campo>
        <p className={HINT}>O sistema multiplica pela duração do contrato. Na venda, o consultor pode trocar o preço por mês, com motivo.</p>
      </Bloco>
      <Bloco titulo="Aceito por">
        {aceitoPor.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">{aceitoPor.map((p) => <span key={p.id} className={CHIP_PLANO}>{p.name}</span>)}</div>
        ) : (
          <p className={HINT}>Nenhum plano aceita este adicional ainda.</p>
        )}
        <p className={HINT}>Cada plano marca os adicionais que aceita, na gaveta dele, em Adicionais aceitos.</p>
      </Bloco>
      <Bloco>
        <Chave checked={d.ativo} onChange={(v) => set('ativo', v)} rotulo="Disponível para venda" />
        <p className={HINT}>Desligado, sai da lista de venda e continua nos contratos que já o têm. Adicional não se exclui.</p>
      </Bloco>
    </>
  );
}

function CamposFreepass({ d, set, modalities, problema }) {
  const errado = (campo) => problema?.field === campo || undefined;
  return (
    <>
      <Bloco>
        <Campo id="fp-nome" rotulo="Nome">
          <input id="fp-nome" className={FIELD_INPUT} value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Freepass Pilates" autoComplete="off" aria-invalid={errado('name')} />
        </Campo>
      </Bloco>
      <Bloco titulo="Modalidade">
        {modalities.length === 0 ? (
          <p className={HINT}>Nenhuma modalidade cadastrada. Cadastre em Modalidades e unidades.</p>
        ) : (
          <RadioGroup value={d.modalidadeId} onValueChange={(v) => set('modalidadeId', v)} aria-label="Modalidade" aria-invalid={errado('modalidadeId')} className="flex flex-wrap gap-1.5">
            {modalities.map((m) => (
              <RadioGroupOption
                key={m.id}
                value={m.id}
                className={cn(OPCAO, d.modalidadeId === m.id ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-500/10 dark:text-teal-200' : OPCAO_OFF)}
              >
                {m.name}
              </RadioGroupOption>
            ))}
          </RadioGroup>
        )}
        <p className={HINT}>Um freepass vale para uma modalidade.</p>
      </Bloco>
      <Bloco titulo="Vale por">
        <RadioGroup value={d.kind} onValueChange={(v) => set('kind', v)} aria-label="Vale por" className="inline-flex gap-[3px] rounded-[11px] bg-muted p-[3px]">
          {[[FREEPASS_KINDS.DIAS, 'Dias de acesso'], [FREEPASS_KINDS.AULAS, 'Aulas']].map(([k, rotulo]) => (
            <RadioGroupOption
              key={k}
              value={k}
              className={cn('h-8 rounded-lg px-3 text-[13px] font-semibold', d.kind === k ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
            >
              {rotulo}
            </RadioGroupOption>
          ))}
        </RadioGroup>
        <div className={cn(INLINE, 'mt-3')}>
          Quantidade <Numero rotulo="Quantidade" value={d.quantity} onChange={(v) => set('quantity', v)} min={1} max={FREEPASS_MAX} invalido={errado('quantity')} />
          {d.kind === FREEPASS_KINDS.AULAS ? 'aulas' : 'dias'}
        </div>
        <p className={HINT}>De 1 a {FREEPASS_MAX}.</p>
      </Bloco>
      <Bloco>
        <Chave checked={d.padrao} onChange={(v) => set('padrao', v)} rotulo="Padrão da modalidade" />
        <p className={HINT}>É o que o Stronizap e a IA lançam sozinhos quando alguém agenda a primeira aula.</p>
      </Bloco>
      <Bloco>
        <Chave checked={d.ativo} onChange={(v) => set('ativo', v)} rotulo="Disponível para lançar" />
      </Bloco>
    </>
  );
}

// O adicionalProblem devolve só o texto; o campo sai dele para o aria-invalid.
function campoDoProblemaAdicional(message) {
  if (!message) return null;
  const field = /^(Dê|Já)/.test(message) ? 'name' : (message.startsWith('Escolha') ? 'modalidadeId' : 'valorMensal');
  return { field, message };
}

export function ContratoGaveta({ db, kind, item, planos, tipos, adicionais = [], modalities, payOn = false, onClose, onLeadsChanged }) {
  const toast = useToast();
  const { contratos } = useGeneralConfig();
  const novo = !item;
  const [tipo, setTipo] = useState(kind === FREEPASS || kind === ADICIONAL ? kind : tipoDoPlano(item));
  const [contrato, setContrato] = useState(() => rascunhoDoPlano(kind === 'contrato' ? item : null));
  const [fp, setFp] = useState(() => (kind === FREEPASS && item ? { ...item } : { ...FP_VAZIO, id: novoIdFreepass() }));
  const [ad, setAd] = useState(() => (kind === ADICIONAL && item ? { ...item, valorMensal: valorToInput(item.valorMensal) } : { ...AD_VAZIO }));
  const [assin, setAssin] = useState(() => rascunhoDaAssinatura(kind === 'contrato' ? item : null));
  const [problema, setProblema] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const ehFreepass = tipo === FREEPASS;
  const ehAdicional = tipo === ADICIONAL;
  const { modelos } = useModelosDeContrato({ db, active: !ehFreepass && !ehAdicional });
  const mudarAssin = (parte) => { setProblema(null); setAssin((a) => ({ ...a, ...parte })); };
  const setC = (campo, v) => { setProblema(null); setContrato((d) => ({ ...d, [campo]: v })); };
  // O recorrente nasce com 12 meses, o caso de sempre. Quem já mexeu na duração fica com a dela.
  const mudarTipoDoContrato = (v) => setContrato((d) => ({
    ...d, tipo: v, durationMonths: v === TIPOS_CONTRATO.COM_RECORRENCIA && d.durationMonths === '1' ? '12' : d.durationMonths,
  }));
  const setF = (campo, v) => { setProblema(null); setFp((d) => ({ ...d, [campo]: v })); };
  const setA = (campo, v) => { setProblema(null); setAd((d) => ({ ...d, [campo]: v })); };

  const titulo = novo ? (ehFreepass ? 'Novo freepass' : (ehAdicional ? 'Novo adicional' : 'Novo contrato')) : item.name;
  const descricao = novo
    ? 'Escolha primeiro se é um contrato, um freepass ou um adicional.'
    : (ehFreepass ? 'As mudanças valem para os próximos lançamentos.' : 'As mudanças valem para as próximas vendas.');
  const aceitoPor = planosQueAceitam(item?.id, planos);
  const nomeDoTipo = ehFreepass ? 'freepass' : (ehAdicional ? 'adicional' : 'contrato');

  const salvar = async () => {
    if (salvando) return;
    // O valor do adicional é lido do texto uma vez, para a conferência e a gravação verem o mesmo número.
    const adLido = { ...ad, valorMensal: lerValorMensal(ad.valorMensal) };
    let p;
    if (ehFreepass) p = freepassTypeProblem(fp, tipos);
    else if (ehAdicional) p = campoDoProblemaAdicional(adicionalProblem(adLido, adicionais));
    else p = problemaDoContrato(contrato, planos) || problemaDaAssinatura(assin);
    if (p) { setProblema(p); return; }
    setSalvando(true);
    try {
      if (ehFreepass) {
        await gravarFreepass(db, tipos, fp);
      } else if (ehAdicional) {
        await gravarAdicional(db, adicionais, adLido);
      } else {
        const { leadsMudaram } = await gravarContrato(db, { plano: item, payload: { ...planoDoRascunho(contrato, adicionais), assinatura: assinaturaDoRascunho(assin) }, planos });
        if (leadsMudaram) onLeadsChanged?.();
      }
      toast.success(`${nomeDoTipo[0].toUpperCase()}${nomeDoTipo.slice(1)} salvo.`);
      onClose();
    } catch (err) {
      console.error(err);
      setProblema({ field: null, message: `Não foi possível salvar o ${nomeDoTipo}.` });
      setSalvando(false);
    }
  };

  const excluir = async () => {
    if (salvando) return;
    let motivo;
    try {
      motivo = await motivoParaNaoExcluir(db, item, contratos);
    } catch (err) {
      console.error(err);
      setProblema({ field: null, message: 'Não foi possível conferir se o contrato está em uso. Tente de novo.' });
      return;
    }
    if (motivo) { setProblema({ field: null, message: motivo }); return; }
    if (!window.confirm(`Excluir "${item.name}"?`)) return;
    try {
      await excluirContrato(db, item);
    } catch (err) {
      console.error(err);
      setProblema({ field: null, message: 'Não foi possível excluir o contrato.' });
      return;
    }
    toast.success('Contrato excluído.');
    onClose();
  };

  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        overlayClassName="z-[130] bg-ink-950/35"
        // Fundo opaco, como o Novo lead: no escuro o bg-card é translúcido e a tabela aparecia por trás.
        className="z-[130] w-full gap-0 border-border bg-white p-0 sm:max-w-[520px] dark:bg-ink-900"
      >
        <header className="border-b border-border px-6 pb-3.5 pt-5">
          <SheetTitle className="font-display text-[20px] font-bold leading-tight text-foreground">{titulo}</SheetTitle>
          <SheetDescription className="mt-1 text-[13px] text-muted-foreground">{descricao}</SheetDescription>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-6 pb-6">
          <Bloco titulo="Tipo">
            <RadioGroup value={tipo} onValueChange={(v) => { setProblema(null); setTipo(v); if (v !== FREEPASS && v !== ADICIONAL) mudarTipoDoContrato(v); }} disabled={!novo} aria-label="Tipo" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <TipoCartao value={TIPOS_CONTRATO.SEM_RECORRENCIA} titulo="Sem recorrência" sub="Pago à vista ou parcelado" on={tipo === TIPOS_CONTRATO.SEM_RECORRENCIA} disabled={!novo} />
              <TipoCartao value={TIPOS_CONTRATO.COM_RECORRENCIA} titulo="Com recorrência" sub={payOn || !novo ? 'Cobrança todo mês no cartão' : 'Ligue o STRONIX Pay em Conexões'} on={tipo === TIPOS_CONTRATO.COM_RECORRENCIA} disabled={!novo || !payOn} />
              <TipoCartao value={FREEPASS} titulo="Freepass" sub="Experiência por dias ou aulas" freepass on={ehFreepass} disabled={!novo} />
              <TipoCartao value={ADICIONAL} titulo="Adicional" sub="Uma modalidade a mais dentro de um contrato" adicional on={ehAdicional} disabled={!novo} />
            </RadioGroup>
            <p className={HINT}>
              {novo ? 'O tipo não muda depois de criado. O freepass aparece no Agendar, e o adicional só na venda dos contratos que o aceitam.' : 'O tipo não muda depois de criado.'}
            </p>
          </Bloco>
          {ehFreepass && <CamposFreepass d={fp} set={setF} modalities={modalities} problema={problema} />}
          {ehAdicional && <CamposAdicional d={ad} set={setA} modalities={modalities} aceitoPor={aceitoPor} problema={problema} />}
          {!ehFreepass && !ehAdicional && <CamposContrato d={contrato} set={setC} modalities={modalities} adicionais={adicionais} problema={problema} assinatura={{ a: assin, mudar: mudarAssin, modelos }} />}
        </div>
        <footer className="flex flex-col gap-1 border-t border-border px-6 py-3.5">
          <p role="status" className="min-h-[18px] text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">{problema?.message || ''}</p>
          <div className="flex items-center gap-2">
            {!novo && !ehFreepass && !ehAdicional && (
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
            <SettingsBtn kind="primary" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</SettingsBtn>
          </div>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
