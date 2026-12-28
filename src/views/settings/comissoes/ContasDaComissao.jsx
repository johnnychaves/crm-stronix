// A ligação entre o fechamento das Comissões e o Contas a pagar: a janela de
// Fechar o mês, que pergunta se a comissão de cada pessoa vira conta, e a faixa do
// mês fechado, com o que foi lançado. As contas saem de lib/contasPagar/comissao.js.
import { useState } from 'react';
import { ChevronRight, Wallet } from 'lucide-react';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { Switch } from '../../../components/gestao/switch.jsx';
import { problemaDoVencimento, resumoDasContas, vencimentoSugerido } from '../../../lib/contasPagar/comissao.js';
import { brl, plural } from '../../../lib/financeiro/telaFinanceiro.js';
import { hrefFor } from '../../../lib/routes.js';
import { DialogField, FormDialog, SettingsBtn } from '../../configuracoes/bits.jsx';
import { FIELD_INPUT } from '../../configuracoes/estilos.js';

const NOTA = 'text-[14px] leading-relaxed text-muted-foreground';
const contasTexto = (n) => plural(n, 'conta', 'contas');

function AMais({ aMais }) {
  if (!aMais.length) return null;
  return (
    <p className="rounded-2xl bg-atencao/10 px-3.5 py-2.5 text-[14px] leading-relaxed text-atencao-texto">
      {aMais.map((p) => `${p.nome || 'Pessoa fora da equipe'} já tem ${brl(p.centavos)} a mais em Contas a pagar do que a comissão de agora.`).join(' ')} Acerte com a pessoa: nada é descontado sozinho.
    </p>
  );
}

function CampoDoVencimento({ mes, valor, onValor }) {
  const problema = problemaDoVencimento(valor, mes);
  return (
    <DialogField label="Vencimento" hint={problema || undefined}>
      <input type="date" className={FIELD_INPUT} value={valor} min={`${mes}-01`} onChange={(e) => onValor(e.target.value)} />
    </DialogField>
  );
}

// `plano` é null enquanto as contas do mês não chegaram. Sem a leitura (`erro`) ou
// sem a permissão (`pode`), o mês fecha sem lançar nada, e a janela diz isso.
export function FecharMesDialog({ open, onOpenChange, nomeMes, mes, hoje, plano, erro, pode, ocupado, onFechar }) {
  const [lancar, setLancar] = useState(true);
  const [dia, setDia] = useState(null);
  const vencimento = dia ?? vencimentoSugerido(mes, hoje);
  const temConta = Boolean(plano?.criar.length);
  const lanca = pode && !erro && lancar && temConta;
  const fechar = () => { setLancar(true); setDia(null); onOpenChange(false); };
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => { if (!o) fechar(); }}
      title={`Fechar ${nomeMes}`}
      description="Os valores ficam congelados, e mudar uma regra depois não muda este mês."
      onSubmit={async () => { if (await onFechar(lanca ? { vencimento } : null)) fechar(); }}
      submitLabel={`Fechar ${nomeMes}`}
      submitting={ocupado}
      submitDisabled={pode && !erro && (plano == null || (lanca && Boolean(problemaDoVencimento(vencimento, mes))))}
    >
      {!pode ? (
        <p className={NOTA}>As contas a pagar não são criadas agora: quem pode lançar despesas lança depois, por esta tela.</p>
      ) : erro ? (
        <p role="alert" className={NOTA}>Não deu para ler o Contas a pagar. O mês fecha sem lançar as contas, e dá para lançar depois por esta tela.</p>
      ) : plano == null ? (
        <p className={NOTA}>Conferindo o Contas a pagar…</p>
      ) : (
        <>
          {temConta ? (
            <div className="rounded-2xl border border-border">
              <label className="flex cursor-pointer items-center gap-3 px-3.5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-foreground">Lançar em Contas a pagar</span>
                  <span className="mt-0.5 block text-[14px] text-muted-foreground">
                    {contasTexto(plano.criar.length)}, {brl(plano.totalCentavos)}. Uma por pessoa, na categoria Pessoal.
                  </span>
                </span>
                <Switch checked={lancar} onCheckedChange={setLancar} aria-label="Lançar em Contas a pagar" />
              </label>
              {lancar && (
                <div className="border-t border-border px-3.5 py-3">
                  <CampoDoVencimento mes={mes} valor={vencimento} onValor={setDia} />
                </div>
              )}
            </div>
          ) : (
            <p className={NOTA}>Não há comissão nova para lançar em Contas a pagar.</p>
          )}
          <AMais aMais={plano.aMais} />
        </>
      )}
    </FormDialog>
  );
}

function LancarContasDialog({ open, onOpenChange, nomeMes, mes, hoje, plano, ocupado, onLancar }) {
  const [dia, setDia] = useState(null);
  const vencimento = dia ?? vencimentoSugerido(mes, hoje);
  const fechar = () => { setDia(null); onOpenChange(false); };
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => { if (!o) fechar(); }}
      title="Lançar em Contas a pagar"
      description={`A comissão de ${nomeMes} vira ${contasTexto(plano.criar.length)}, uma por pessoa, na categoria Pessoal. Total de ${brl(plano.totalCentavos)}.`}
      onSubmit={async () => { if (await onLancar(vencimento)) fechar(); }}
      submitLabel="Lançar"
      submitting={ocupado}
      submitDisabled={!plano.criar.length || Boolean(problemaDoVencimento(vencimento, mes))}
    >
      <CampoDoVencimento mes={mes} valor={vencimento} onValor={setDia} />
    </FormDialog>
  );
}

function situacaoTexto({ quantas, totalCentavos, abertas, pagas }) {
  const partes = [abertas && `${abertas} em aberto`, pagas && plural(pagas, 'paga', 'pagas')].filter(Boolean);
  return `${contasTexto(quantas)} em Contas a pagar, ${brl(totalCentavos)}: ${partes.join(' e ')}.`;
}

// Embaixo da linha do mês fechado. Some quando não há o que dizer: ninguém ganhou
// comissão ou a leitura ainda não chegou.
export function FaixaDasContas({ tenantId, nomeMes, mes, hoje, contas, erro, plano, podeLancar, abreFinanceiro, ocupado, onLancar }) {
  const [lancando, setLancando] = useState(false);
  if (erro) return <p role="status" className="border-t border-border px-5 py-3 text-[14px] text-muted-foreground">Não deu para ler as contas a pagar deste mês.</p>;
  if (!contas || !plano) return null;
  const resumo = resumoDasContas(contas);
  const falta = plano.criar.length;
  if (!resumo.quantas && !falta) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-5 py-3">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Wallet size={15} /></span>
      <p className="min-w-[200px] flex-1 text-[14px] text-foreground">
        {resumo.quantas > 0 && situacaoTexto(resumo)}
        {falta > 0 && ` ${resumo.quantas ? 'Falta lançar' : 'A comissão deste mês ainda não está em Contas a pagar:'} ${contasTexto(falta)}, ${brl(plano.totalCentavos)}.`}
      </p>
      {falta > 0 && podeLancar && (
        <SettingsBtn size={36} onClick={() => setLancando(true)} disabled={ocupado}>Lançar em Contas a pagar</SettingsBtn>
      )}
      {resumo.quantas > 0 && abreFinanceiro && (
        <AppLink
          to={`${hrefFor(tenantId, 'financeiro', { sub: 'pagar' })}?mes=${resumo.primeiroMes}&cat=pessoal`}
          className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-[14px] font-semibold text-foreground hover:bg-muted focus-visible:anel-foco outline-none"
        >
          Ver contas <ChevronRight size={14} aria-hidden="true" />
        </AppLink>
      )}
      <LancarContasDialog open={lancando} onOpenChange={setLancando} nomeMes={nomeMes} mes={mes} hoje={hoje} plano={plano} ocupado={ocupado} onLancar={onLancar} />
    </div>
  );
}
