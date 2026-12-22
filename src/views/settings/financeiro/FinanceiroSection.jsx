// src/views/settings/financeiro/FinanceiroSection.jsx
// Configurações → Administrativo → Financeiro, só com o Stronix 2.0 (spec
// 2026-12-01-financeiro-c, "A configuração do Financeiro"). A multa, os juros ao
// mês e a tolerância da parcela vencida, e a taxa da maquininha por forma e,
// no crédito, por vez (PR 3). Em cima, a nota fiscal de serviço
// (NotaFiscalPainel, spec 2026-12-16-nota-fiscal-design). Cada campo grava sozinho ao sair dele
// (blur ou Enter), com merge; o que não passa mostra o problema e não grava. A
// configuração chega pelo GeneralConfigContext (o App assina o documento).
import { useId, useState } from 'react';
import { SettingsPanel, SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { acrescimoDe } from '../../../lib/financeiro/acrescimo.js';
import { isGestor } from '../../../lib/acesso.js';
import { cobraAcrescimo, configFinanceiro, CREDITO_VEZES_NA_TELA, lerDias, lerPercentual, percentualTexto, problemaDoCampo, TAXA_FORMAS } from '../../../lib/financeiro/config.js';
import { gravarConfigFinanceiro } from '../../../lib/financeiro/configWrites.js';
import { fmtBRL } from '../../../lib/format.js';
import { configNotaFiscal } from '../../../lib/notaFiscal/config.js';
import { gravarConfigNota } from '../../../lib/notaFiscalWrites.js';
import { cn } from '../../../lib/utils.js';
import { NotaFiscalPainel } from './NotaFiscalPainel.jsx';

const brl = (c) => fmtBRL(c / 100);
const diasTexto = (n) => (n ? String(n) : '');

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

function exemploTexto(cfg) {
  if (!cobraAcrescimo(cfg)) return 'Sem multa e sem juros, o Receber cobra só o valor da parcela.';
  const a = acrescimoDe({ valorCentavos: 10000, vencimento: '2026-01-01', hoje: '2026-01-11', config: cfg });
  if (a.multaCentavos + a.jurosCentavos === 0) return 'Exemplo: uma parcela de R$ 100,00 paga 10 dias depois do vencimento não paga acréscimo, porque está dentro da tolerância.';
  return `Exemplo: uma parcela de R$ 100,00 paga 10 dias depois do vencimento fica ${brl(10000 + a.multaCentavos + a.jurosCentavos)} (multa de ${brl(a.multaCentavos)} e juros de ${brl(a.jurosCentavos)}).`;
}

export function FinanceiroSection({ db, appUser, notasHref = null }) {
  const toast = useToast();
  const lido = useGeneralConfig()?.financeiro;
  const cfg = configFinanceiro(lido);
  const salvar = async (campo, valor) => {
    await gravarConfigFinanceiro({ db, campo, valor, appUser });
    toast.success('Salvo.');
  };
  // O App entrega a configuração da nota já lida (notaFiscal); fora dele, o padrão.
  const nota = lido?.notaFiscal ?? configNotaFiscal(null);
  const salvarNota = async (campo, valor) => {
    await gravarConfigNota({ db, campo, valor, appUser });
    toast.success('Salvo.');
  };
  let corpo;
  if (lido?.erro) {
    corpo = <p role="alert" className="rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] text-rose-700 dark:text-rose-300">Não deu para ler a configuração do Financeiro. Recarregue a página.</p>;
  } else if (lido && lido.pronta === false) {
    corpo = <p className="rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] text-muted-foreground">Carregando a configuração…</p>;
  } else {
    corpo = (
      <>
        <NotaFiscalPainel cfg={nota} onSalvar={salvarNota} gestor={isGestor(appUser)} notasHref={notasHref} />
        <SettingsPanel title="Multa e juros" hint="Cobrados no Receber quando a parcela está vencida. Quem recebe pode dispensar, com o motivo." padded>
          <div className="flex flex-wrap gap-6">
            <CampoConfig campo="multaPercent" rotulo="Multa" unidade="%" vazio="não cobra" ajuda="Uma vez, sobre o valor da parcela. De 0 a 20%." valor={cfg.multaPercent} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            <CampoConfig campo="jurosMesPercent" rotulo="Juros ao mês" unidade="%" vazio="não cobra" ajuda="Contados por dia de atraso, sem juros sobre juros. De 0 a 10%." valor={cfg.jurosMesPercent} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            <CampoConfig campo="toleranciaDias" rotulo="Tolerância" unidade="dias" vazio="0" ajuda="Atraso até aqui não paga acréscimo. Passou, conta desde o vencimento." valor={cfg.toleranciaDias} ler={lerDias} texto={diasTexto} onSalvar={salvar} />
          </div>
          <p data-slot="exemplo" className="mt-5 rounded-xl bg-muted px-3 py-2.5 text-[13px] text-foreground">{exemploTexto(cfg)}</p>
        </SettingsPanel>
        <SettingsPanel title="Taxa da maquininha" hint="O que a maquininha ou o banco desconta de cada forma, de 0 a 30%. O Caixa do dia mostra o valor líquido com ela. Não muda o que o aluno paga." padded>
          <div className="flex flex-wrap gap-6">
            {TAXA_FORMAS.map((f) => (
              <CampoConfig key={f} campo={`taxas.${f}`} rotulo={f} unidade="%" vazio="0" ajuda="" valor={cfg.taxas[f] ?? null} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            ))}
          </div>
          <h4 className="mt-6 text-[13.5px] font-semibold text-foreground">Cartão de crédito, por número de vezes</h4>
          <p className="mt-1 text-[12.5px] text-muted-foreground">A vez sem taxa usa a da vez anterior. De 13x em diante, vale a última vez preenchida.</p>
          <div className="mt-3 flex flex-wrap gap-6">
            {Array.from({ length: CREDITO_VEZES_NA_TELA }, (_, i) => i + 1).map((n) => (
              <CampoConfig key={n} campo={`taxas.credito.${n}`} rotulo={`Crédito ${n}x`} unidade="%" vazio={n === 1 ? '0' : 'a anterior'} ajuda="" valor={cfg.taxas.credito[n] ?? null} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            ))}
          </div>
        </SettingsPanel>
      </>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <SettingsSectionHeader title="Financeiro" hint="A nota fiscal de serviço, a multa e os juros da parcela vencida e a taxa da maquininha. Valem para os próximos recebimentos." />
      {corpo}
    </div>
  );
}
