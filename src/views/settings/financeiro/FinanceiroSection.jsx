// src/views/settings/financeiro/FinanceiroSection.jsx
// Configurações → Administrativo → Financeiro, só com o Stronix 2.0 (spec
// 2026-12-01-financeiro-c, "A configuração do Financeiro"). A multa, os juros ao
// mês e a tolerância da parcela vencida, o bloqueio por inadimplência, e a taxa
// da maquininha por forma e, no crédito, por vez (PR 3). A nota fiscal de serviço se liga e se configura
// na Loja (views/loja/NotaFiscalPagina.jsx); aqui fica só o caminho até ela.
// Cada campo grava sozinho ao sair dele (blur ou Enter), com merge; o que não passa mostra o problema e não grava. A
// configuração chega pelo GeneralConfigContext (o App assina o documento).
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { SettingsPanel, SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { acrescimoDe } from '../../../lib/financeiro/acrescimo.js';
import { cobraAcrescimo, configFinanceiro, CREDITO_VEZES_NA_TELA, lerDias, lerPercentual, percentualTexto, TAXA_FORMAS } from '../../../lib/financeiro/config.js';
import { gravarConfigFinanceiro } from '../../../lib/financeiro/configWrites.js';
import { fmtBRL } from '../../../lib/format.js';
import { donoFiltro } from '../../../lib/acesso.js';
import { BOTAO_PEQUENO } from '../../financeiro/estilos.js';
import { BloqueioPanel } from './BloqueioPanel.jsx';
import { CampoConfig } from './CampoConfig.jsx';

const brl = (c) => fmtBRL(c / 100);
const diasTexto = (n) => (n ? String(n) : '');

function exemploTexto(cfg) {
  if (!cobraAcrescimo(cfg)) return 'Sem multa e sem juros, o Receber cobra só o valor da parcela.';
  const a = acrescimoDe({ valorCentavos: 10000, vencimento: '2026-01-01', hoje: '2026-01-11', config: cfg });
  if (a.multaCentavos + a.jurosCentavos === 0) return 'Exemplo: uma parcela de R$ 100,00 paga 10 dias depois do vencimento não paga acréscimo, porque está dentro da tolerância.';
  return `Exemplo: uma parcela de R$ 100,00 paga 10 dias depois do vencimento fica ${brl(10000 + a.multaCentavos + a.jurosCentavos)} (multa de ${brl(a.multaCentavos)} e juros de ${brl(a.jurosCentavos)}).`;
}

export function FinanceiroSection({ db, appUser, notaFiscalHref = null, bloqueadosHref = null }) {
  const toast = useToast();
  const lido = useGeneralConfig()?.financeiro;
  const cfg = configFinanceiro(lido);
  const salvar = async (campo, valor) => {
    await gravarConfigFinanceiro({ db, campo, valor, appUser });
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
        <SettingsPanel title="Multa e juros" hint="Cobrados no Receber quando a parcela está vencida. Quem recebe pode dispensar, com o motivo." padded>
          <div className="flex flex-wrap gap-6">
            <CampoConfig campo="multaPercent" rotulo="Multa" unidade="%" vazio="não cobra" ajuda="Uma vez, sobre o valor da parcela. De 0 a 20%." valor={cfg.multaPercent} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            <CampoConfig campo="jurosMesPercent" rotulo="Juros ao mês" unidade="%" vazio="não cobra" ajuda="Contados por dia de atraso, sem juros sobre juros. De 0 a 10%." valor={cfg.jurosMesPercent} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            <CampoConfig campo="toleranciaDias" rotulo="Tolerância" unidade="dias" vazio="0" ajuda="Atraso até aqui não paga acréscimo. Passou, conta desde o vencimento." valor={cfg.toleranciaDias} ler={lerDias} texto={diasTexto} onSalvar={salvar} />
          </div>
          <p data-slot="exemplo" className="mt-5 rounded-xl bg-muted px-3 py-2.5 text-[13px] text-foreground">{exemploTexto(cfg)}</p>
        </SettingsPanel>
        <BloqueioPanel db={db} bloqueio={cfg.bloqueio} dono={donoFiltro(appUser, 'financeiro')} bloqueadosHref={bloqueadosHref} onSalvar={salvar} />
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
      <SettingsSectionHeader title="Financeiro" hint="A multa e os juros da parcela vencida, o bloqueio de quem está devendo e a taxa da maquininha." />
      {corpo}
      {notaFiscalHref && (
        <div data-slot="nota-na-loja" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-3.5 shadow-card">
          <p className="text-[13.5px] text-muted-foreground">A nota fiscal de serviço se liga e se configura na Loja.</p>
          <AppLink to={notaFiscalHref} className={BOTAO_PEQUENO}>Abrir a nota fiscal</AppLink>
        </div>
      )}
    </div>
  );
}
