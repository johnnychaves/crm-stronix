// src/views/loja/NotaFiscalPagina.jsx
// A página da nota fiscal de serviço na Loja da STRONIX Gestão (Johnny,
// 22/12/2026: ligar, desligar e configurar num lugar só; spec
// docs/superpowers/specs/2026-12-16-nota-fiscal-design.md). Em cima, a chave da
// emissão e a situação. Embaixo, em abas (no endereço, `aba`), os dados da academia que a nota leva (CNPJ,
// inscrição, município, código do serviço), o texto da nota, se multa e juros
// entram, em que formas de pagamento a nota sai sozinha, espera alguém emitir ou
// não sai pelo sistema, se a avulsa leva nota e o repasse do cartão de crédito.
// Cada campo grava sozinho ao sair dele, com merge, como o Financeiro das
// Configurações. A chave é do gestor e passa pelo servidor (EmissaoDaNota.jsx).
import { useId, useState } from 'react';
import { ArrowLeft, ReceiptText } from 'lucide-react';
import { SettingsPanel } from '../../components/ui/SettingsCard.jsx';
import { RadioGroup, RadioGroupItem } from '../../components/ui/radio-group.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { lerPercentual, percentualTexto } from '../../lib/financeiro/config.js';
import { hojeEmBrasilia } from '../../lib/financeiro/titulos.js';
import {
  CAMPOS_DA_DESCRICAO, cnpjTexto, codigoTributacaoTexto, DESCRICAO_MAX, FORMAS_DA_NOTA, lerCodigoDigitado, modoDaForma, problemaDaNota,
} from '../../lib/notaFiscal/config.js';
import { avisoDasFormas, exemploDoRepasse, exemploDoTexto } from '../../lib/notaFiscalTela.js';
import { cn } from '../../lib/utils.js';
import { BOTAO_PEQUENO } from '../financeiro/estilos.js';
import { ChaveDaEmissao, SituacaoDaNota } from './EmissaoDaNota.jsx';

const comoEsta = (v) => v ?? '';
const lerTexto = (t) => String(t ?? '').trim();
const lerDiasInteiros = (t) => (/^\d{1,2}$/.test(String(t ?? '').trim()) ? Number(String(t).trim()) : Number.NaN);
const diasTexto = (n) => (Number.isInteger(n) ? String(n) : '');

// Um campo de texto da nota. Como o CampoConfig do Financeiro, mas conferido
// pelo problemaDaNota.
function CampoNota({ campo, rotulo, ajuda, vazio, valor, ler, texto, onSalvar, onErro, largo = false, inputMode = 'numeric', unidade }) {
  const id = useId();
  const ajudaId = useId();
  const erroId = useId();
  const [rascunho, setRascunho] = useState(() => texto(valor));
  const [visto, setVisto] = useState(valor);
  const [erro, setErroDoCampo] = useState('');
  // A aba do campo também mostra que ele não salvou, para quem já foi a outra.
  const setErro = (texto) => { setErroDoCampo(texto); onErro(campo, texto !== ''); };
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
    <div className="flex min-w-0 flex-col gap-1.5">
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
const DUAS = 'grid gap-x-5 gap-y-4 sm:grid-cols-2';
const TRES = 'grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3';
const LADO_A_LADO = 'grid items-start gap-5 lg:grid-cols-2';
const TAB_TRIGGER = 'h-10 flex-none rounded-t-lg px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground after:rounded-full after:bg-brand-600 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]';
// As abas (Johnny, 22/12/2026) e os campos de texto de cada uma. Todas ficam
// montadas: o campo grava ao sair dele, também quando se sai trocando de aba.
const ABAS = [
  { id: 'empresa', nome: 'Empresa', campos: ['cnpj', 'inscricaoMunicipal', 'codigoMunicipio'] },
  { id: 'servico', nome: 'Serviço', campos: ['codigoTributacao', 'codigoNbs', 'percentualSimples'] },
  { id: 'texto', nome: 'Texto e valor', campos: ['descricao'] },
  { id: 'formas', nome: 'Formas de pagamento', campos: [] },
  { id: 'cartao', nome: 'Repasse do cartão', campos: ['repasse.primeiroDias', 'repasse.intervaloDias'] },
];
const EXEMPLO = 'rounded-xl bg-muted px-3 py-2.5 text-[13px] text-foreground';
const NOTA_DE_PE = 'mt-2 text-[12.5px] leading-snug text-muted-foreground';

export function NotaFiscalPagina({ cfg, emissor, onSalvar, agora, gestor = false, vitrineHref, notasHref = null }) {
  const hoje = hojeEmBrasilia(agora);
  const [params, setParams] = useScreenParams('loja');
  const aba = params.abaDaNota ?? 'empresa';
  const [comErro, setComErro] = useState({});
  const marcarErro = (campo, tem) => setComErro((c) => (Boolean(c[campo]) === tem ? c : { ...c, [campo]: tem }));
  const [erroEscolha, setErroEscolha] = useState(null); // o painel que falhou
  const salvarEscolha = async (onde, campo, valor) => {
    setErroEscolha(null);
    try {
      await onSalvar(campo, valor);
    } catch (e) {
      console.error('Erro ao salvar a configuração da nota fiscal:', e);
      setErroEscolha(onde);
    }
  };
  const erroDe = (onde) => erroEscolha === onde && <p role="alert" className="mt-2 text-[12.5px] font-medium text-rose-700 dark:text-rose-300">Não deu para salvar. Tente de novo.</p>;
  const campos = CAMPOS_DA_DESCRICAO.map((c) => `{${c}}`).join(', ');
  const aviso = avisoDasFormas(cfg);
  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-5 pb-10">
      <AppLink to={vitrineHref} className="inline-flex w-fit items-center gap-1.5 rounded-md text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:anel-foco">
        <ArrowLeft className="size-4" aria-hidden="true" /> Loja
      </AppLink>

      <section aria-labelledby="nota-titulo" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-card">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"><ReceiptText size={24} aria-hidden="true" /></span>
          <div className="min-w-[280px] max-w-[640px] flex-1">
            <h2 id="nota-titulo" className="font-display text-2xl font-bold leading-tight tracking-tight">Nota fiscal de serviço</h2>
            <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">A nota acompanha o dinheiro que entra: no Pix, no dinheiro e no débito sai no dia do recebimento; no cartão de crédito, uma nota por repasse da maquininha.</p>
          </div>
          {gestor && <div className="ml-auto"><ChaveDaEmissao cfg={cfg} emissor={emissor} /></div>}
        </div>
        <SituacaoDaNota cfg={cfg} emissor={emissor}>
          {notasHref && cfg.desde && <AppLink to={notasHref} className={BOTAO_PEQUENO}>Ver as notas</AppLink>}
        </SituacaoDaNota>
      </section>

      <Tabs value={aba} onValueChange={(v) => setParams({ abaDaNota: v === 'empresa' ? null : v })} className="gap-5">
        <TabsList variant="line" aria-label="Configuração da nota fiscal" className="w-full justify-start gap-1 rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10">
          {ABAS.map((a) => (
            <TabsTrigger key={a.id} value={a.id} className={TAB_TRIGGER}>
              {a.nome}
              {a.campos.some((c) => comErro[c]) && <><span className="size-1.5 rounded-full bg-rose-600 dark:bg-rose-400" aria-hidden="true" /><span className="sr-only">, com um campo não salvo</span></>}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="empresa" forceMount hidden={aba !== 'empresa'} tabIndex={-1}>
          <SettingsPanel title="Empresa que emite" padded>
            <div className={TRES}>
              <CampoNota campo="cnpj" rotulo="CNPJ" vazio="00.000.000/0000-00" ajuda="O CNPJ da academia que presta o serviço." valor={cfg.cnpj} ler={lerCodigoDigitado} texto={(v) => (v ? cnpjTexto(v) : '')} onSalvar={onSalvar} onErro={marcarErro} />
              <CampoNota campo="inscricaoMunicipal" rotulo="Inscrição municipal" vazio="só números" ajuda="Opcional no Emissor Nacional. O contador confirma." valor={cfg.inscricaoMunicipal} ler={lerCodigoDigitado} texto={comoEsta} onSalvar={onSalvar} onErro={marcarErro} />
              <CampoNota campo="codigoMunicipio" rotulo="Município (IBGE)" vazio="4314902" ajuda="Porto Alegre é 4314902." valor={cfg.codigoMunicipio} ler={lerCodigoDigitado} texto={comoEsta} onSalvar={onSalvar} onErro={marcarErro} />
            </div>
          </SettingsPanel>
        </TabsContent>
        <TabsContent value="servico" forceMount hidden={aba !== 'servico'} tabIndex={-1}>
          <SettingsPanel title="Serviço" padded>
            <div className={TRES}>
              <CampoNota campo="codigoTributacao" rotulo="Código do serviço" vazio="06.04.01" ajuda="Código de tributação nacional. Academia costuma ser 06.04.01; o contador confirma." valor={cfg.codigoTributacao} ler={lerCodigoDigitado} texto={(v) => (v ? codigoTributacaoTexto(v) : '')} onSalvar={onSalvar} onErro={marcarErro} />
              <CampoNota campo="codigoNbs" rotulo="Código NBS" vazio="1.2602.30.00" ajuda="Pedido pela reforma tributária. Academia costuma ser 1.2602.30.00; o contador confirma." valor={cfg.codigoNbs} ler={lerCodigoDigitado} texto={comoEsta} onSalvar={onSalvar} onErro={marcarErro} />
              <CampoNota campo="percentualSimples" rotulo="Imposto no Simples" unidade="%" inputMode="decimal" vazio="opcional" ajuda="O percentual total do Simples, com todos os impostos, e não só o ISS. A nota mostra esse número. O contador passa e atualiza." valor={cfg.percentualSimples} ler={lerPercentual} texto={percentualTexto} onSalvar={onSalvar} onErro={marcarErro} />
            </div>
          </SettingsPanel>
        </TabsContent>
        <TabsContent value="texto" forceMount hidden={aba !== 'texto'} tabIndex={-1}>
          <div className={LADO_A_LADO}>
            <SettingsPanel title="Texto da nota" padded>
              <CampoNota largo inputMode="text" campo="descricao" rotulo="Descrição do serviço" vazio="Mensalidade {plano}, {parcela}{repasse}." ajuda={`Cada campo entre chaves é trocado pelo valor do recebimento: ${campos}.`} valor={cfg.descricao} ler={lerTexto} texto={comoEsta} onSalvar={onSalvar} onErro={marcarErro} />
              <p data-slot="exemplo-texto" className={cn('mt-3', EXEMPLO)}>Exemplo: {exemploDoTexto(cfg.descricao)}</p>
            </SettingsPanel>
            <SettingsPanel title="Valor da nota" padded>
              <RadioGroup
                value={cfg.comAcrescimo ? 'com' : 'sem'}
                onValueChange={(v) => salvarEscolha('valor', 'comAcrescimo', v === 'com')}
                aria-label="Valor da nota"
                className="gap-2.5"
              >
                <label className="flex items-start gap-2.5 text-[13.5px]"><RadioGroupItem value="com" className="mt-0.5" />Tudo o que entrou, com multa e juros.</label>
                <label className="flex items-start gap-2.5 text-[13.5px]"><RadioGroupItem value="sem" className="mt-0.5" />Só a parcela. Multa e juros ficam fora da nota.</label>
              </RadioGroup>
              <p className={NOTA_DE_PE}>O padrão é só a parcela. O contador da academia confirma.</p>
              {erroDe('valor')}
            </SettingsPanel>
          </div>
        </TabsContent>
        <TabsContent value="formas" forceMount hidden={aba !== 'formas'} tabIndex={-1}>
          <div className={LADO_A_LADO}>
            <SettingsPanel title="Em quais formas de pagamento a nota sai" padded>
              <p className="text-[12.5px] leading-snug text-muted-foreground">Automática: sai sozinha. À mão: espera alguém clicar em Emitir. Não emitir: o sistema não emite nessa forma; o recebimento continua no Caixa e nos relatórios.</p>
              <ul data-slot="formas-nota" className="mt-3 flex flex-col divide-y divide-border border-y border-border">
                {FORMAS_DA_NOTA.map((f) => (
                  <li key={f} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5 text-[13.5px]">
                    <span className="min-w-[130px] flex-1 font-medium">{f}</span>
                    <RadioGroup
                      value={modoDaForma(cfg, f)}
                      onValueChange={(v) => salvarEscolha('formas', `formas.${f}`, v)}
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
              {aviso && <p data-slot="aviso-formas" className="mt-3 text-[12.5px] leading-snug text-amber-700 dark:text-amber-300">{aviso}</p>}
              {erroDe('formas')}
            </SettingsPanel>
            <SettingsPanel title="Cobranças avulsas" padded>
              <label className="inline-flex items-center gap-2.5 text-[13.5px]">
                <Switch checked={cfg.avulsas} onCheckedChange={(v) => salvarEscolha('avulsas', 'avulsas', v)} />
                Emitir nota também na cobrança avulsa, sem contrato
              </label>
              <p className={NOTA_DE_PE}>Produto (água, suplemento) não é serviço: fica fora desta nota mesmo quando vem junto com a mensalidade, e leva a nota de mercadoria, que é outra.</p>
              {erroDe('avulsas')}
            </SettingsPanel>
          </div>
        </TabsContent>
        <TabsContent value="cartao" forceMount hidden={aba !== 'cartao'} tabIndex={-1}>
          <SettingsPanel title="Repasse do cartão de crédito" padded>
            <p className="text-[12.5px] leading-snug text-muted-foreground">Quando a maquininha passa cada parte do cartão parcelado. Cada nota sai no dia do repasse dela.</p>
            <div className={cn('mt-3 max-w-[640px]', DUAS)}>
              <CampoNota campo="repasse.primeiroDias" rotulo="Primeiro repasse" unidade="dias" vazio="30" ajuda="Dias depois do recebimento. De 0 a 60." valor={cfg.repasse.primeiroDias} ler={lerDiasInteiros} texto={diasTexto} onSalvar={onSalvar} onErro={marcarErro} />
              <CampoNota campo="repasse.intervaloDias" rotulo="Os outros, a cada" unidade="dias" vazio="30" ajuda="Dias entre um repasse e o seguinte. De 1 a 60." valor={cfg.repasse.intervaloDias} ler={lerDiasInteiros} texto={diasTexto} onSalvar={onSalvar} onErro={marcarErro} />
            </div>
            <p data-slot="exemplo-repasse" className={cn('mt-4 max-w-[640px]', EXEMPLO)}>{exemploDoRepasse(cfg.repasse, hoje)}</p>
          </SettingsPanel>
        </TabsContent>
      </Tabs>
    </div>
  );
}
