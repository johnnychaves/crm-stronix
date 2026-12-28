// O "Renegociar" (spec 2026-12-01-financeiro-contas-a-receber, "As janelas"):
// as parcelas em aberto de um contrato, vencidas primeiro, cada uma com o
// toque que marca; o novo total (começa na soma das marcadas e acompanha a seleção até
// a pessoa digitar), em quantas, o primeiro vencimento e o motivo. As escolhidas
// são canceladas como "Renegociada" e nascem as novas no mesmo contrato.
import { useId, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RefreshCw } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { fmtBRL } from '../lib/format.js';
import { descontoDaRenegociacao, problemaRenegociacao, RENEGOCIACAO_MAX, somaDosTitulos, vezesTexto } from '../lib/financeiro/cobranca.js';
import { lerReais, maskReais } from '../lib/financeiro/recebimento.js';
import { gerarParcelas, hojeEmBrasilia, tituloLegivel } from '../lib/financeiro/titulos.js';
import { renegociar } from '../lib/financeiro/titulosWrites.js';
import { diaCurto } from '../lib/financeiro/telaFinanceiro.js';
import { ACTIONS, can } from '../lib/acesso.js';
import { Button } from '../components/gestao/button.jsx';
import { CampoDaJanela, DiaDaJanela, NumeroGrande } from '../views/ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Linha, Marcar, Muda } from '../views/ficha/JanelaDaFicha.jsx';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => iso.split('-').reverse().join('/');

export function RenegociarModal({ db, lead, appUser, contrato, titulos, marcados = [], onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const lista = useMemo(
    () => (titulos || []).filter((t) => t.status === 'aberto')
      .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)) || (a.ordem ?? 0) - (b.ordem ?? 0)),
    [titulos]
  );
  const [sel, setSel] = useState(() => marcados.filter((id) => lista.some((t) => t.id === id)));
  const [totalDigitado, setTotalDigitado] = useState(null);
  const [vezes, setVezes] = useState(1);
  const [primeiro, setPrimeiro] = useState(hoje);
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const primeiroId = useId();

  const escolhidos = lista.filter((t) => sel.includes(t.id));
  const soma = somaDosTitulos(escolhidos);
  const totalTexto = totalDigitado ?? maskReais(String(soma));
  const total = lerReais(totalTexto);
  // Desconto na renegociação é de quem cancela parcela (o gestor, no perfil de fábrica): o aviso vem antes de gravar.
  const podeDesconto = can(appUser, ACTIONS.FIN_CANCELAR);
  const problema = problemaRenegociacao({ titulos: escolhidos, totalCentavos: total, vezes, primeiroVencimento: primeiro, motivo, hoje, podeDesconto });
  const desconto = descontoDaRenegociacao(escolhidos, total ?? 0);
  const notaDoTotal = !escolhidos.length || !total ? null
    : total < soma ? (podeDesconto ? `Desconto de ${brl(desconto)}` : `Desconto de ${brl(desconto)}, que só o gestor pode dar`)
      : total > soma ? `${brl(total - soma)} a mais do que essas parcelas somam`
        : 'É a soma das parcelas escolhidas';
  const novas = escolhidos.length && total > 0 && primeiro ? gerarParcelas({ totalCentavos: total, vezes, primeiroVencimento: primeiro }) : [];

  const mexeu = (fn) => (v) => { setErro(''); fn(v); };
  const alternar = mexeu((id) => setSel((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id])));

  const confirmar = async () => {
    if (enviando.current || problema) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await renegociar({ db, lead, appUser, titulos: escolhidos, totalCentavos: total, vezes, primeiroVencimento: primeiro, motivo: motivo.trim(), ...(agora ? { agora } : {}) });
      toast.success('Renegociação feita.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao renegociar:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    } finally {
      enviando.current = false;
    }
  };

  return (
    <JanelaDaFicha
      titulo="Renegociar"
      sub={[lead?.name, contrato?.planName].filter(Boolean).join(' · ')}
      assunto="roxo"
      tamanho="larga"
      Icone={RefreshCw}
      botao="Renegociar"
      falta={problema}
      nota={desconto > 0 ? `Desconto de ${brl(desconto)} na renegociação.` : ''}
      salvando={busy}
      salvandoTexto="Renegociando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <section data-falta={!escolhidos.length || undefined}>
        <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Quais parcelas entram?</h4>
        <div role="group" aria-label="Parcelas que entram" className="grid gap-2 sm:grid-cols-2">
          {lista.map((t) => {
            const vencida = t.vencimento < hoje;
            return (
              <Marcar
                key={t.id}
                nome={tituloLegivel(t.rotulo)}
                nota={`${vencida ? 'Venceu' : 'Vence'} ${diaCurto(t.vencimento)}`}
                notaClasse={vencida ? 'font-medium text-grave-texto' : undefined}
                valor={brl(t.valorCentavos)}
                ligada={sel.includes(t.id)}
                onClick={() => alternar(t.id)}
              />
            );
          })}
        </div>
      </section>
      <div data-falta={(escolhidos.length > 0 && !total) || undefined}>
        <NumeroGrande nome="Novo total" visivel valor={totalTexto} onMudar={mexeu((v) => setTotalDigitado(maskReais(v)))} />
        <p className="text-center text-[14px] leading-5 text-muted-foreground">{notaDoTotal}</p>
      </div>
      <Grupo>
        <Linha nome="Em quantas parcelas">
          <span className="flex shrink-0 items-center gap-1.5">
            <Button type="button" variant="secondary" size="icon-lg" aria-label="Menos uma parcela" disabled={vezes <= 1} onClick={() => mexeu(setVezes)(vezes - 1)}><Minus /></Button>
            <output className="min-w-9 text-center text-[17px] font-semibold tabular-nums">{vezes}x</output>
            <Button type="button" variant="secondary" size="icon-lg" aria-label="Mais uma parcela" disabled={vezes >= RENEGOCIACAO_MAX} onClick={() => mexeu(setVezes)(vezes + 1)}><Plus /></Button>
          </span>
        </Linha>
        <Linha nome={<label htmlFor={primeiroId}>{vezes > 1 ? 'A primeira vence em' : 'Vence em'}</label>}>
          <DiaDaJanela id={primeiroId} nome="Primeiro vencimento" valor={primeiro} onMudar={mexeu(setPrimeiro)} hoje={hoje} min={hoje} />
        </Linha>
      </Grupo>
      {novas.length > 0 && (
        <Muda nome={escolhidos.length === 1 ? '1 parcela vira' : `${escolhidos.length} parcelas viram`} para={vezesTexto(total, vezes)}>
          {novas.length > 1 ? `De ${ddmmaaaa(novas[0].vencimento)} até ${ddmmaaaa(novas.at(-1).vencimento)}.` : `Vence em ${ddmmaaaa(novas[0].vencimento)}.`} As escolhidas ficam canceladas como renegociadas, no mesmo contrato.
        </Muda>
      )}
      <div data-falta={!motivo.trim() || undefined}>
        <CampoDaJanela nome="Motivo" maxLength={200} value={motivo} onChange={(e) => mexeu(setMotivo)(e.target.value)} placeholder="O que foi combinado com o cliente" />
      </div>
    </JanelaDaFicha>
  );
}
