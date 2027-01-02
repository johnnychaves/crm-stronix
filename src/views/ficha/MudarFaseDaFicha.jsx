// O Mudar fase da ficha da STRONIX Gestão, em janela, como o Agendar: o funil, a
// fase de destino e a observação numa tela só. As regras são as do useMudarFase,
// as mesmas da ficha do Stronilead. Venda e Perda abrem a janela delas no lugar
// desta, e quem desiste lá volta para cá com a escolha guardada.
import { RefreshCw } from 'lucide-react';
import { PERDA, useMudarFase, VENDA } from '../../hooks/useMudarFase.js';
import { CampoDaJanela, Pilulas } from './CamposDaJanela.jsx';
import { Aviso, JanelaDaFicha, Marcar } from './JanelaDaFicha.jsx';
import { PessoaDaJanela } from './PessoaDaJanela.jsx';

const Rotulo = ({ children }) => <h4 className="px-1 pb-1.5 text-[14px] font-semibold">{children}</h4>;

const BOTAO = { [VENDA]: 'Ir para a venda', [PERDA]: 'Dizer o motivo' };

export function MudarFaseDaFicha({ ficha, db, statuses, onTab }) {
  const { isClient, firstName, upgradeFunnel, phaseChangerLead: lead, phaseChangerFunnels: funis, handlePhaseConfirm, closeComposer, loading, matriculaOpen, lossModalOpen } = ficha;
  const {
    originalStage, funnel, funnelId, fases, target, encerra, changed, needsReferrer, ready, ehAtual, anda, resumo,
    note, setNote, referrer, setReferrer, pickFunnel, pickTarget, confirmar,
  } = useMudarFase({ lead, funnels: funis, statuses, onConfirm: handlePhaseConfirm });
  const falta = !changed ? 'Escolha a fase.' : ready ? '' : 'Escolha quem indicou.';

  if (matriculaOpen || lossModalOpen) return null;

  return (
    <JanelaDaFicha
      titulo="Mudar fase"
      sub={[lead.name, originalStage && `em ${originalStage}`].filter(Boolean).join(' · ')}
      assunto="azul"
      Icone={RefreshCw}
      botao={BOTAO[target] || 'Mudar'}
      falta={falta}
      nota={encerra ? resumo : `Vai para ${target}. ${resumo}`}
      salvando={loading}
      onConfirmar={confirmar}
      onVoltar={closeComposer}
      onFechar={closeComposer}
    >
      {isClient && (
        <Aviso titulo={`${firstName} é cliente e não volta a ser lead.`}>
          {upgradeFunnel
            ? 'Aqui você muda a etapa no funil Upgrade. '
            : 'O funil Upgrade nasce quando um gestor abre o sistema. '}
          A matrícula e o contrato ficam em{' '}
          <button type="button" onClick={() => { closeComposer(); onTab('contratos'); }} className="rounded font-medium underline underline-offset-4 outline-none focus-visible:anel-foco pointer-coarse:py-3">Contratos</button>.
        </Aviso>
      )}
      {funis.length > 1 && (
        <div>
          <Rotulo>Funil</Rotulo>
          <Pilulas nome="Funil" itens={funis.map((f) => [f.id, f.name])} valor={funnel?.id || funnelId} onMudar={pickFunnel} />
        </div>
      )}
      <div data-falta={!changed || undefined} className="grid gap-4">
        {fases.length > 0 && (
          <div>
            <Rotulo>Vai para qual fase?</Rotulo>
            <div role="group" aria-label="Vai para qual fase?" className="grid gap-2 sm:grid-cols-2">
              {fases.map((f, i) => (
                <Marcar
                  key={f.id || f.name} nome={f.name} nota={ehAtual(f.name) ? 'Está aqui' : anda(i)}
                  desligada={ehAtual(f.name)} ligada={target === f.name} onClick={() => pickTarget(f.name)}
                />
              ))}
            </div>
          </div>
        )}
        <div>
          <Rotulo>Ou encerra o ciclo</Rotulo>
          <div role="group" aria-label="Ou encerra o ciclo" className="grid grid-cols-2 gap-2">
            {[[VENDA, 'Virou matrícula'], [PERDA, 'Não vai fechar']].map(([nome, nota]) => (
              <Marcar key={nome} nome={nome} nota={nota} ligada={target === nome} onClick={() => pickTarget(nome)} />
            ))}
          </div>
        </div>
      </div>
      {needsReferrer && (
        <div data-falta={!referrer || undefined}>
          <PessoaDaJanela nome="Quem indicou?" db={db} pessoa={referrer} onEscolher={setReferrer} excluirId={lead.id} soClientes falta={!referrer} ajuda="O funil de Indicações só recebe quem um cliente indicou." />
        </div>
      )}
      {changed && !encerra && (
        <CampoDaJanela nome="Observação (opcional)" Como="textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Por que mudou de fase?" />
      )}
    </JanelaDaFicha>
  );
}
