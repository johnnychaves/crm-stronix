// src/views/settings/financeiro/NotaFiscalPainel.jsx
// Configurações → Financeiro → Nota fiscal de serviço (spec
// docs/superpowers/specs/2026-12-16-nota-fiscal-design.md, etapa 1). Os dados
// da academia que a nota leva (CNPJ, inscrição, município, código do serviço),
// o texto da nota, se multa e juros entram, em que formas de pagamento a nota
// sai sozinha, espera alguém emitir ou não sai pelo sistema, se a avulsa leva nota e o repasse do
// cartão de crédito. Cada campo grava sozinho ao sair dele, com merge, como
// o resto do Financeiro. A chave que liga a emissão é do gestor e passa pelo
// servidor (EmissaoDaNota.jsx). O "Ver as notas" leva à aba do Financeiro.
import { useId, useState } from 'react';
import { FileText } from 'lucide-react';
import { SettingsPanel } from '../../../components/ui/SettingsCard.jsx';
import { RadioGroup, RadioGroupItem } from '../../../components/ui/radio-group.jsx';
import { Switch } from '../../../components/ui/switch.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { lerPercentual, percentualTexto } from '../../../lib/financeiro/config.js';
import { hojeEmBrasilia } from '../../../lib/financeiro/titulos.js';
import {
  CAMPOS_DA_DESCRICAO, cnpjTexto, codigoTributacaoTexto, DESCRICAO_MAX, FORMAS_DA_NOTA, lerCodigoDigitado, modoDaForma, problemaDaNota,
} from '../../../lib/notaFiscal/config.js';
import { avisoDasFormas, exemploDoRepasse, exemploDoTexto } from '../../../lib/notaFiscalTela.js';
import { cn } from '../../../lib/utils.js';
import { BOTAO_PEQUENO } from '../../financeiro/estilos.js';
import { useEmissor } from '../../../hooks/useEmissor.js';
import { ChaveDaEmissao, SituacaoDaNota } from './EmissaoDaNota.jsx';

const comoEsta = (v) => v ?? '';
const lerTexto = (t) => String(t ?? '').trim();
const lerDiasInteiros = (t) => (/^\d{1,2}$/.test(String(t ?? '').trim()) ? Number(String(t).trim()) : Number.NaN);
const diasTexto = (n) => (Number.isInteger(n) ? String(n) : '');

// Um campo de texto da nota. Como o CampoConfig do Financeiro, mas conferido
// pelo problemaDaNota.
function CampoNota({ campo, rotulo, ajuda, vazio, valor, ler, texto, onSalvar, largo = false, inputMode = 'numeric', unidade }) {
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
    const problema = problemaDaNota(campo, n);
    if (problema) { setErro(problema); return; }
    setErro('');
    try {
      await onSalvar(campo, n);
    } catch (e) {
      if (e?.code !== 'invalido') console.error('Erro ao salvar a configuração da nota fiscal:', e);
      setErro(e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
    }
  }
  return (
    <div className={cn('flex flex-col gap-1.5', largo ? 'w-full' : 'w-[220px]')}>
      <label htmlFor={id} className="text-[13px] font-semibold text-foreground">{rotulo}</label>
      <div className={cn('inline-flex h-10 items-center gap-1.5 rounded-[11px] border bg-card px-3 focus-within:anel-foco', erro ? 'border-rose-500' : 'border-border')}>
        <input
          id={id}
          inputMode={inputMode}
          autoComplete="off"
          value={rascunho}
          placeholder={vazio}
          maxLength={largo ? DESCRICAO_MAX : 24}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${ajudaId} ${erroId}` : ajudaId}
          onChange={(e) => { setErro(''); setRascunho(e.target.value); }}
          onBlur={salvar}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          className={cn(
            'w-full min-w-0 border-0 bg-transparent p-0 text-[14.5px] outline-none placeholder:text-[12.5px] placeholder:font-medium placeholder:text-muted-foreground',
            largo ? 'font-medium' : 'font-semibold tabular-nums',
          )}
        />
        {unidade && <span className="text-[12.5px] text-muted-foreground">{unidade}</span>}
      </div>
      <p id={ajudaId} className="text-[12.5px] leading-snug text-muted-foreground">{ajuda}</p>
      {erro && <p id={erroId} role="alert" className="text-[12.5px] font-medium text-rose-700 dark:text-rose-300">{erro}</p>}
    </div>
  );
}

const MODOS = [['auto', 'Automática'], ['manual', 'À mão'], ['nao', 'Não emitir']];

export function NotaFiscalPainel({ cfg, onSalvar, agora, gestor = false, notasHref = null }) {
  const emissor = useEmissor();
  const hoje = hojeEmBrasilia(agora);
  const [erroEscolha, setErroEscolha] = useState('');
  const salvarEscolha = async (campo, valor) => {
    setErroEscolha('');
    try {
      await onSalvar(campo, valor);
    } catch (e) {
      console.error('Erro ao salvar a configuração da nota fiscal:', e);
      setErroEscolha('Não deu para salvar. Tente de novo.');
    }
  };
  const campos = CAMPOS_DA_DESCRICAO.map((c) => `{${c}}`).join(', ');
  const aviso = avisoDasFormas(cfg);
  return (
    <SettingsPanel
      icon={<FileText size={17} aria-hidden="true" />}
      iconTone="brand"
      title="Nota fiscal de serviço"
      hint="A nota acompanha o dinheiro que entra: no Pix, no dinheiro e no débito sai no dia do recebimento; no cartão de crédito, uma nota por repasse da maquininha."
      action={gestor ? <ChaveDaEmissao cfg={cfg} emissor={emissor} /> : null}
      padded
    >
      <SituacaoDaNota cfg={cfg} emissor={emissor}>
        {notasHref && cfg.desde && <AppLink to={notasHref} className={BOTAO_PEQUENO}>Ver as notas</AppLink>}
      </SituacaoDaNota>

      <h4 className="mt-5 text-[13.5px] font-semibold text-foreground">Empresa que emite</h4>
      <div className="mt-3 flex flex-wrap gap-6">
        <CampoNota campo="cnpj" rotulo="CNPJ" vazio="00.000.000/0000-00" ajuda="O CNPJ da academia que presta o serviço." valor={cfg.cnpj} ler={lerCodigoDigitado} texto={(v) => (v ? cnpjTexto(v) : '')} onSalvar={onSalvar} />
        <CampoNota campo="inscricaoMunicipal" rotulo="Inscrição municipal" vazio="só números" ajuda="Opcional no Emissor Nacional. O contador confirma." valor={cfg.inscricaoMunicipal} ler={lerCodigoDigitado} texto={comoEsta} onSalvar={onSalvar} />
        <CampoNota campo="codigoMunicipio" rotulo="Município (IBGE)" vazio="4314902" ajuda="Porto Alegre é 4314902." valor={cfg.codigoMunicipio} ler={lerCodigoDigitado} texto={comoEsta} onSalvar={onSalvar} />
      </div>

      <h4 className="mt-6 text-[13.5px] font-semibold text-foreground">Serviço</h4>
      <div className="mt-3 flex flex-wrap gap-6">
        <CampoNota campo="codigoTributacao" rotulo="Código do serviço" vazio="06.04.01" ajuda="Código de tributação nacional. Academia costuma ser 06.04.01; o contador confirma." valor={cfg.codigoTributacao} ler={lerCodigoDigitado} texto={(v) => (v ? codigoTributacaoTexto(v) : '')} onSalvar={onSalvar} />
        <CampoNota campo="codigoNbs" rotulo="Código NBS" vazio="opcional" ajuda="Pedido pela reforma tributária. O contador passa o número." valor={cfg.codigoNbs} ler={lerCodigoDigitado} texto={comoEsta} onSalvar={onSalvar} />
        <CampoNota campo="percentualSimples" rotulo="Imposto no Simples" unidade="%" inputMode="decimal" vazio="opcional" ajuda="O percentual total que a academia paga no Simples, para a nota mostrar os tributos. O contador passa e atualiza." valor={cfg.percentualSimples} ler={lerPercentual} texto={percentualTexto} onSalvar={onSalvar} />
      </div>

      <h4 className="mt-6 text-[13.5px] font-semibold text-foreground">Texto da nota</h4>
      <div className="mt-3">
        <CampoNota largo inputMode="text" campo="descricao" rotulo="Descrição do serviço" vazio="Mensalidade {plano}, {parcela}{repasse}." ajuda={`Cada campo entre chaves é trocado pelo valor do recebimento: ${campos}.`} valor={cfg.descricao} ler={lerTexto} texto={comoEsta} onSalvar={onSalvar} />
        <p data-slot="exemplo-texto" className="mt-2 rounded-xl bg-muted px-3 py-2.5 text-[13px] text-foreground">Exemplo: {exemploDoTexto(cfg.descricao)}</p>
      </div>

      <h4 className="mt-6 text-[13.5px] font-semibold text-foreground">Valor da nota</h4>
      <RadioGroup
        value={cfg.comAcrescimo ? 'com' : 'sem'}
        onValueChange={(v) => salvarEscolha('comAcrescimo', v === 'com')}
        aria-label="Valor da nota"
        className="mt-3 gap-2.5"
      >
        <label className="flex items-start gap-2.5 text-[13.5px]"><RadioGroupItem value="com" className="mt-0.5" />Tudo o que entrou, com multa e juros.</label>
        <label className="flex items-start gap-2.5 text-[13.5px]"><RadioGroupItem value="sem" className="mt-0.5" />Só a parcela. Multa e juros ficam fora da nota.</label>
      </RadioGroup>
      <p className="mt-1.5 text-[12.5px] text-muted-foreground">O contador confirma qual dos dois.</p>

      <h4 className="mt-6 text-[13.5px] font-semibold text-foreground">Em quais formas de pagamento a nota sai</h4>
      <p className="mt-1 text-[12.5px] text-muted-foreground">Automática: sai sozinha. À mão: espera alguém clicar em Emitir. Não emitir: o sistema não emite nessa forma; o recebimento continua no Caixa e nos relatórios.</p>
      <ul data-slot="formas-nota" className="mt-3 flex flex-col gap-2.5">
        {FORMAS_DA_NOTA.map((f) => (
          <li key={f} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px]">
            <span className="w-[150px] font-medium">{f}</span>
            <RadioGroup
              value={modoDaForma(cfg, f)}
              onValueChange={(v) => salvarEscolha(`formas.${f}`, v)}
              aria-label={`Nota no ${f}`}
              className="flex flex-wrap gap-4"
            >
              {MODOS.map(([v, t]) => (
                <label key={v} className="flex items-center gap-2"><RadioGroupItem value={v} />{t}</label>
              ))}
            </RadioGroup>
          </li>
        ))}
      </ul>
      {aviso && <p data-slot="aviso-formas" className="mt-2 text-[12.5px] text-amber-700 dark:text-amber-300">{aviso}</p>}

      <h4 className="mt-6 text-[13.5px] font-semibold text-foreground">Cobranças avulsas</h4>
      <label className="mt-3 inline-flex items-center gap-2.5 text-[13.5px]">
        <Switch checked={cfg.avulsas} onCheckedChange={(v) => salvarEscolha('avulsas', v)} />
        Emitir nota também na cobrança avulsa, sem contrato
      </label>
      <p className="mt-1.5 text-[12.5px] text-muted-foreground">Produto (água, suplemento) não é serviço: fica fora desta nota mesmo quando vem junto com a mensalidade, e leva a nota de mercadoria, que é outra.</p>
      {erroEscolha && <p role="alert" className="mt-1.5 text-[12.5px] font-medium text-rose-700 dark:text-rose-300">{erroEscolha}</p>}

      <h4 className="mt-6 text-[13.5px] font-semibold text-foreground">Repasse do cartão de crédito</h4>
      <p className="mt-1 text-[12.5px] text-muted-foreground">Quando a maquininha passa cada parte do cartão parcelado. Cada nota sai no dia do repasse dela.</p>
      <div className="mt-3 flex flex-wrap gap-6">
        <CampoNota campo="repasse.primeiroDias" rotulo="Primeiro repasse" unidade="dias" vazio="30" ajuda="Dias depois do recebimento. De 0 a 60." valor={cfg.repasse.primeiroDias} ler={lerDiasInteiros} texto={diasTexto} onSalvar={onSalvar} />
        <CampoNota campo="repasse.intervaloDias" rotulo="Os outros, a cada" unidade="dias" vazio="30" ajuda="Dias entre um repasse e o seguinte. De 1 a 60." valor={cfg.repasse.intervaloDias} ler={lerDiasInteiros} texto={diasTexto} onSalvar={onSalvar} />
      </div>
      <p data-slot="exemplo-repasse" className="mt-4 rounded-xl bg-muted px-3 py-2.5 text-[13px] text-foreground">{exemploDoRepasse(cfg.repasse, hoje)}</p>
    </SettingsPanel>
  );
}
