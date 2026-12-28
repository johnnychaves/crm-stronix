// Academia → Cobrança e taxas: a multa e os juros da parcela atrasada, o
// bloqueio de quem está devendo e a taxa da maquininha. Cada campo grava ao sair
// dele; o que não passa diz o problema e volta ao que era. Ligar e desligar o
// bloqueio confirmam antes, porque mudam a situação dos clientes na hora.
import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { Button } from '../../../components/gestao/button.jsx';
import { Switch } from '../../../components/gestao/switch.jsx';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { useTitulosVencidos } from '../../../hooks/useTitulosFinanceiro.js';
import { donoFiltro } from '../../../lib/acesso.js';
import { bloqueioDoCliente, vencidasPorCliente } from '../../../lib/bloqueioInadimplencia.js';
import { acrescimoDe } from '../../../lib/financeiro/acrescimo.js';
import { taxaDoRecebimento } from '../../../lib/financeiro/taxa.js';
import { cobraAcrescimo, configFinanceiro, CREDITO_VEZES_NA_TELA, lerDias, lerPercentual, percentualTexto, problemaDoCampo, TAXA_FORMAS } from '../../../lib/financeiro/config.js';
import { gravarConfigFinanceiro } from '../../../lib/financeiro/configWrites.js';
import { hojeEmBrasilia } from '../../../lib/financeiro/titulos.js';
import { fmtBRL } from '../../../lib/format.js';
import { useConfirmar } from '../confirmar.jsx';
import { Bloco, CampoQueGrava, Linha } from '../pecas.jsx';

const LUGARES = [
  { id: 'recepcao', nome: 'Avisar na recepção', ajuda: 'Aparece no STRONIX Catraca. Quem abre a catraca ainda é a Next Fit.' },
  { id: 'app', nome: 'Barrar aula no app', ajuda: 'Cancelar continua liberado.' },
  { id: 'equipe', nome: 'Barrar aula marcada pela equipe', ajuda: 'Vale também para a fila e o horário fixo.' },
];

const reais = (c) => fmtBRL(c / 100);
const clientes = (n) => `${n} ${n === 1 ? 'cliente fica bloqueado' : 'clientes ficam bloqueados'}`;

function exemploTexto(cfg) {
  if (!cobraAcrescimo(cfg)) return 'Sem multa e sem juros, o cliente paga só o valor da parcela.';
  const a = acrescimoDe({ valorCentavos: 10000, vencimento: '2026-01-01', hoje: '2026-01-11', config: cfg });
  const total = a.multaCentavos + a.jurosCentavos;
  return total === 0
    ? 'R$ 100,00 com 10 dias de atraso continuam R$ 100,00, porque estão dentro da tolerância.'
    : `R$ 100,00 com 10 dias de atraso viram ${reais(10000 + total)}.`;
}

// Um número da configuração. `solto` é o da grade do crédito, sem a linha.
function Numero({ campo, nome, ajuda, sufixo, valor, ler, texto, gravar, solto = false, vale = 0 }) {
  const [erro, setErro] = useState('');
  const salvar = async (t) => {
    const n = ler(t);
    if (Object.is(n, valor)) { setErro(''); return true; }
    const problema = problemaDoCampo(campo, n);
    if (problema) { setErro(problema); return false; }
    try {
      await gravar(campo, n);
      setErro('');
      return true;
    } catch (e) {
      if (e?.code !== 'invalido') console.error('Erro ao salvar a configuração do Financeiro:', e?.code);
      setErro(e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
      return false;
    }
  };
  const entrada = <CampoQueGrava numero nome={solto ? `Crédito em ${nome}` : nome} sufixo={sufixo} valor={texto(valor)} placeholder={texto(vale) || '0'} gravar={salvar} aria-invalid={erro ? true : undefined} />;
  if (!solto) return <Linha nome={nome} ajuda={ajuda} erro={erro}>{entrada}</Linha>;
  return (
    <div>
      <div className="flex items-center justify-between gap-3"><span className="text-[16px] tabular-nums">{nome}</span>{entrada}</div>
      {erro && <p role="alert" className="text-[14px] leading-snug text-grave-texto">{erro}</p>}
    </div>
  );
}

export function CobrancaPagina({ db, appUser, notaFiscalHref = null, bloqueadosHref = null }) {
  const toast = useToast();
  const { confirmar, pergunta } = useConfirmar();
  const lido = useGeneralConfig()?.financeiro;
  const cfg = configFinanceiro(lido);
  const { bloqueio } = cfg;
  const hoje = hojeEmBrasilia();
  // Quem tem "Só os dele" só lê as próprias parcelas: a conta seria de menos.
  const { titulos } = useTitulosVencidos({ db, hoje: donoFiltro(appUser, 'financeiro') ? null : hoje });

  if (lido?.erro) return <p role="alert" className="mt-7 text-[15px] text-grave-texto">Não deu para ler a configuração. Recarregue a página.</p>;
  if (lido && lido.pronta === false) return <p className="mt-7 text-[15px] text-muted-foreground">Lendo a configuração…</p>;

  const naConta = { bloqueio: { ...bloqueio, ligado: true } };
  const quantos = titulos
    ? [...vencidasPorCliente(titulos, hoje).values()].filter((v) => bloqueioDoCliente({ maisAntiga: v.maisAntiga, config: naConta, hoje })).length
    : null;
  const depois = bloqueio.dias === 0 ? 'no dia seguinte ao vencimento' : `com mais de ${bloqueio.dias} ${bloqueio.dias === 1 ? 'dia' : 'dias'} de atraso`;

  const gravar = async (campo, valor) => {
    await gravarConfigFinanceiro({ db, campo, valor, appUser });
    toast.success('Salvo.');
  };
  const trocar = async (campo, valor) => {
    try { await gravar(campo, valor); } catch (e) {
      console.error('Erro ao salvar o bloqueio por inadimplência:', e?.code);
      toast.error('Não deu para salvar. Tente de novo.');
    }
  };
  const ligar = async (sim) => {
    const ok = await confirmar(sim ? {
      titulo: 'Bloquear quem está devendo?',
      frase: `O cliente fica bloqueado ${depois}.${quantos == null ? '' : quantos === 0 ? ' Agora ninguém fica bloqueado.' : ` Agora mesmo ${clientes(quantos)}.`}`,
      botao: 'Ligar bloqueio',
    } : {
      titulo: 'Desligar o bloqueio?',
      frase: 'Todos ficam livres na hora. As parcelas continuam vencidas.',
      botao: 'Desligar bloqueio',
    });
    if (ok) trocar('bloqueio.ligado', sim);
  };
  const taxa = { ler: lerPercentual, texto: percentualTexto, sufixo: '%', gravar };

  return (
    <>
      <Bloco nome="Parcela atrasada" ajuda="Somado na hora de receber. Quem recebe pode dispensar, com o motivo.">
        <Numero {...taxa} campo="multaPercent" nome="Multa" ajuda="Cobrada uma vez." valor={cfg.multaPercent} />
        <Numero {...taxa} campo="jurosMesPercent" nome="Juros ao mês" ajuda="Contados por dia de atraso." valor={cfg.jurosMesPercent} />
        <Numero campo="toleranciaDias" nome="Tolerância" ajuda="Até aqui não cobra nada." sufixo="dias" valor={cfg.toleranciaDias} ler={lerDias} texto={(n) => (n ? String(n) : '')} gravar={gravar} />
        <p data-slot="exemplo" className="mt-2 text-[14px] text-muted-foreground">{exemploTexto(cfg)}</p>
      </Bloco>

      <Bloco
        nome="Bloquear quem está devendo"
        ajuda={bloqueio.ligado ? (quantos == null ? null : quantos === 0 ? 'Agora ninguém está bloqueado.' : `Agora ${quantos === 1 ? '1 cliente está bloqueado' : `${quantos} clientes estão bloqueados`}.`) : 'Desligado: ninguém é bloqueado por parcela vencida.'}
        acao={<Switch checked={bloqueio.ligado} onCheckedChange={ligar} aria-label="Bloquear quem está devendo" />}
      >
        <Numero campo="bloqueio.dias" nome="Bloquear depois de" sufixo="dias" valor={bloqueio.dias} ler={lerDias} texto={(n) => String(n ?? 0)} gravar={gravar} />
        {LUGARES.map((l) => (
          <Linha key={l.id} nome={l.nome} ajuda={l.ajuda}>
            <Switch checked={bloqueio[l.id]} onCheckedChange={(v) => trocar(`bloqueio.${l.id}`, v)} aria-label={l.nome} />
          </Linha>
        ))}
        {bloqueadosHref && bloqueio.ligado && (
          <Button asChild variant="ghost" size="lg" className="mt-2 -ml-3"><AppLink to={bloqueadosHref}>Ver quem está bloqueado<ArrowUpRight data-icon="inline-end" aria-hidden="true" /></AppLink></Button>
        )}
      </Bloco>

      <Bloco nome="Taxas da maquininha" ajuda="Só para mostrar o líquido no Caixa. O aluno paga o mesmo valor.">
        {TAXA_FORMAS.map((f) => <Numero key={f} {...taxa} campo={`taxas.${f}`} nome={f} valor={cfg.taxas[f] ?? null} />)}
      </Bloco>
      <Bloco solto nome="Crédito, por número de vezes" ajuda="Em branco, vale a taxa da vez anterior.">
        <div className="grid gap-x-10 gap-y-3 sm:grid-cols-3">
          {Array.from({ length: CREDITO_VEZES_NA_TELA }, (_, i) => i + 1).map((n) => (
            <Numero key={n} {...taxa} solto campo={`taxas.credito.${n}`} nome={`${n}x`} valor={cfg.taxas.credito[n] ?? null} vale={taxaDoRecebimento({ forma: 'Cartão de crédito', vezesCartao: n, config: cfg })} />
          ))}
        </div>
      </Bloco>

      {notaFiscalHref && (
        <Bloco nome="Nota fiscal" ajuda="Liga e se configura na Loja.">
          <Button asChild variant="ghost" size="lg" className="-ml-3"><AppLink to={notaFiscalHref}>Abrir a nota fiscal<ArrowUpRight data-icon="inline-end" aria-hidden="true" /></AppLink></Button>
        </Bloco>
      )}
      {pergunta}
    </>
  );
}
