import { Ban, Play } from 'lucide-react';
import { Button } from '../components/gestao/button.jsx';
import { DevolucaoNoCartao } from '../components/financeiro/DevolucaoNoCartao.jsx';
import { fmtDate, useDesfecho } from '../hooks/useDesfecho.js';
import { fmtBRL } from '../lib/format.js';
import { MOMENTOS, OUTRO_PEDE_FRASE, faltaFrase } from '../lib/motivos.js';
import { CampoDaJanela, DiaDaJanela, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { Aviso, Chave, Grupo, JanelaDaFicha, Linha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

// Cancelar, reativar e cancelar a renovação na Gestão. As regras e a gravação são
// as do Stronilead (useDesfecho); aqui é só o desenho.

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export function DesfechoGestao(props) {
  const d = useDesfecho(props);
  const comum = { ...props, d };
  if (props.action === 'reativar') return <Reativar {...comum} />;
  return d.undo ? <CancelarRenovacao {...comum} /> : <Cancelar {...comum} />;
}

const nomeDe = (lead) => lead?.name || 'Cliente';
const planoDe = (lead, contract) => contract?.planName || lead?.currentPlanName || 'Plano';
const casca = ({ d, onClose }) => ({
  salvando: d.submitting,
  erro: d.erro,
  onConfirmar: d.handleConfirm,
  onFechar: () => onClose?.(),
});

function Reativar({ lead, contract, d, onClose }) {
  return (
    <JanelaDaFicha
      {...casca({ d, onClose })}
      titulo="Reativar contrato"
      sub={`${nomeDe(lead)}${d.pausedAt ? `, trancado desde ${fmtDate(d.pausedAt)}` : `, ${planoDe(lead, contract)}`}`}
      assunto="tranquilo"
      Icone={Play}
      botao="Reativar"
      salvandoTexto="Reativando…"
      falta={!d.when ? 'Escolha o dia da volta.' : d.dataRecusada ? 'Escolha outro dia.' : null}
    >
      <Grupo falta={!d.when || Boolean(d.dataRecusada)}>
        <Linha nome="Voltou em">
          <DiaDaJanela
            id="contract-outcome-date"
            nome="Voltou em"
            valor={d.dateStr}
            hoje={d.hojeStr}
            min={d.trancadoStr || undefined}
            max={d.hojeStr}
            onMudar={d.setDateStr}
          />
        </Linha>
        <Linha nome="Ficou parado">
          <span className="text-[15px] font-semibold tabular-nums">{plural(d.pausedDays, 'dia', 'dias')}</span>
        </Linha>
      </Grupo>
      {d.dataRecusada
        ? <Aviso>{d.dataRecusada}</Aviso>
        : (
          <Muda nome="O contrato termina em" de={d.pausedDays > 0 ? fmtDate(d.endsAt) : null} para={fmtDate(d.novoFim)}>
            {d.pausedDays > 0
              ? `O término anda ${plural(d.pausedDays, 'dia', 'dias')}, o tempo que ficou parado.`
              : 'Nenhum dia parado: a vigência segue igual.'}
            {d.adiadasVoltam && ' As parcelas adiadas acompanham os dias parados.'}
          </Muda>
        )}
      {!d.dataRecusada && d.avisosDaVolta.length > 0 && <Aviso>{d.avisosDaVolta.join(' ')}</Aviso>}
    </JanelaDaFicha>
  );
}

const Motivo = ({ d }) => {
  const semFrase = faltaFrase(d.reason, d.note);
  const outro = d.reason === 'Outro';
  return (
    <>
      <section data-falta={!d.reason || undefined}>
        <h4 className="px-1 pb-2 text-[14px] font-semibold">
          {MOMENTOS.contrato.pergunta}
          {d.dito && d.reason && !outro && <span className="font-normal text-muted-foreground">, já com o que {d.primeiro} disse</span>}
        </h4>
        <Pilulas nome="Motivo" valor={d.reason} onMudar={d.setReason} itens={d.reasons} />
      </section>
      <div data-falta={semFrase || undefined}>
        <CampoDaJanela
          id="contract-cancel-note"
          nome={outro ? 'Qual foi o motivo?' : 'Observação, se quiser'}
          value={d.note}
          onChange={(e) => d.setNote(e.target.value)}
          maxLength={300}
        />
      </div>
    </>
  );
};

const faltaDoCancelar = (d) => (
  !d.when ? 'Escolha o último dia.'
    : d.parcelasIlegiveis ? 'Recarregue a página para cancelar.'
      : d.lendoNotas ? 'Conferindo as notas fiscais…'
        : !d.reason ? 'Escolha o motivo.'
          : faltaFrase(d.reason, d.note) ? OUTRO_PEDE_FRASE
            : d.notasFuturas.length && d.podeParar && d.devolve === null ? 'Responda se vai devolver no cartão.'
              : null
);

// As parcelas em aberto, com a chave que decide se elas saem junto.
const Parcelas = ({ d }) => {
  const n = d.parcelasAbertas.length;
  const total = fmtBRL(d.totalAberto / 100);
  if (d.parcelasIlegiveis) return <Aviso>Não deu para ler as parcelas deste contrato. Recarregue a página antes de cancelar.</Aviso>;
  if (!n) return null;
  return (
    <Grupo>
      <Chave
        nome={n > 1 ? `Cancelar as ${n} parcelas em aberto` : 'Cancelar a parcela em aberto'}
        nota={d.cancelarParcelas ? `${total} deixam de ser cobrados. As pagas não mudam.` : `${total} continuam em aberto.`}
        ligada={d.cancelarParcelas}
        onMudar={d.setCancelarParcelas}
      />
    </Grupo>
  );
};

function Cancelar({ lead, contract, d, onClose, onConversar }) {
  return (
    <JanelaDaFicha
      {...casca({ d, onClose })}
      titulo="Cancelar contrato"
      sub={`${nomeDe(lead)}, ${planoDe(lead, contract)}`}
      assunto="grave"
      Icone={Ban}
      botao="Cancelar contrato"
      salvandoTexto="Cancelando…"
      falta={faltaDoCancelar(d)}
    >
      <Grupo falta={!d.when}>
        <Linha nome="Último dia">
          <DiaDaJanela id="contract-outcome-date" nome="Último dia" valor={d.dateStr} hoje={d.hojeStr} onMudar={d.setDateStr} />
        </Linha>
      </Grupo>
      <Motivo d={d} />
      <Parcelas d={d} />
      {d.comNotas && d.notasErro && (
        <Aviso>Não deu para ler as notas fiscais. Se você devolver dinheiro no cartão, pare as notas futuras em Financeiro, Notas fiscais.</Aviso>
      )}
      {d.notasFuturas.length > 0 && <DevolucaoNoCartao notas={d.notasFuturas} valor={d.devolve} onChange={d.setDevolve} podeParar={d.podeParar} />}
      <Muda nome="O contrato termina em" de={d.endsAt ? fmtDate(d.endsAt) : null} para={d.when ? fmtDate(d.when) : null}>
        {d.previaTexto} As aulas marcadas depois desse dia liberam a vaga.
      </Muda>
      {onConversar && !d.dito && (
        <Button variant="ghost" size="lg" className="self-start whitespace-normal text-marca-texto" onClick={onConversar}>
          Ainda dá para conversar? Avisar a coordenação
        </Button>
      )}
    </JanelaDaFicha>
  );
}

function CancelarRenovacao({ lead, contract, d, onClose }) {
  const valor = Number(contract?.value);
  return (
    <JanelaDaFicha
      {...casca({ d, onClose })}
      titulo="Cancelar a renovação"
      sub={`${nomeDe(lead)}, ${planoDe(lead, contract)}`}
      assunto="grave"
      Icone={Ban}
      botao="Cancelar a renovação"
      salvandoTexto="Cancelando…"
      falta={faltaDoCancelar(d)}
    >
      <Grupo>
        <Linha nome="Começaria em"><span className="text-[15px] font-semibold tabular-nums">{d.inicio ? fmtDate(d.inicio) : 'Sem data'}</span></Linha>
        {valor > 0 && <Linha nome="Valor"><span className="text-[15px] font-semibold tabular-nums">{fmtBRL(valor)}</span></Linha>}
      </Grupo>
      <Motivo d={d} />
      <Parcelas d={d} />
      <Muda nome="O contrato de agora continua" para={null}>{d.previaTexto}</Muda>
    </JanelaDaFicha>
  );
}
