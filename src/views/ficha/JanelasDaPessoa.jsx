// As janelas da ficha da Gestão que mexem no cadastro da pessoa: reativar o lead
// perdido, dizer quem indicou e excluir. Quem grava é o useFicha.
import { useState } from 'react';
import { Ban, Repeat, Trash2, UserPlus } from 'lucide-react';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { reactivationStages } from '../../lib/stageMove.js';
import { Pilulas } from './CamposDaJanela.jsx';
import { Aviso, Grupo, JanelaDaFicha, Linha, Marcar } from './JanelaDaFicha.jsx';
import { PessoaDaJanela } from './PessoaDaJanela.jsx';

const Rotulo = ({ children }) => <h4 className="px-1 pb-1.5 text-[14px] font-semibold">{children}</h4>;

// As mesmas opções do ReactivateLeadModal (reactivationFunnels e reactivationStages).
export function ReativarLead({ lead, funnels, statuses, onClose, onConfirm }) {
  const funis = funnels || [];
  const [funil, setFunil] = useState((funis.find((f) => f.id === lead?.funnelId) || funis[0])?.id || '');
  const [escolhida, setEscolhida] = useState('');
  const [salvando, setSalvando] = useState(false);
  const fases = reactivationStages(statuses, funil);
  const perdidoEm = getSafeDateOrNull(lead?.lostAt);
  const perda = [
    perdidoEm ? `perdido em ${perdidoEm.toLocaleDateString('pt-BR')}` : 'perdido',
    lead?.lossReason && `motivo: ${lead.lossReason}`,
  ].filter(Boolean).join(' · ');

  const confirmar = async () => {
    setSalvando(true);
    const ok = await onConfirm({ funnelId: funil, targetStatus: escolhida });
    setSalvando(false);
    if (ok) onClose();
  };

  return (
    <JanelaDaFicha
      titulo="Reativar"
      sub={[lead?.name, perda].filter(Boolean).join(' · ')}
      assunto="azul"
      Icone={Repeat}
      botao="Reativar"
      falta={escolhida ? '' : 'Escolha a fase.'}
      nota={`Volta para ${escolhida}.`}
      salvando={salvando}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      {funis.length > 1 && (
        <div>
          <Rotulo>Funil</Rotulo>
          <Pilulas nome="Funil" itens={funis.map((f) => [f.id, f.name])} valor={funil} onMudar={(id) => { setFunil(id); setEscolhida(''); }} />
        </div>
      )}
      <div data-falta={!escolhida || undefined}>
        <Rotulo>Volta em qual fase?</Rotulo>
        {fases.length > 0 ? (
          <div role="group" aria-label="Volta em qual fase?" className="grid gap-2">
            {fases.map((f) => <Marcar key={f.id || f.name} nome={f.name} ligada={escolhida === f.name} onClick={() => setEscolhida(f.name)} />)}
          </div>
        ) : <p className="px-1 text-[15px] leading-6 text-muted-foreground">Este funil não tem fase aberta.</p>}
      </div>
    </JanelaDaFicha>
  );
}

export function QuemIndicou({ db, lead, pessoa, onEscolher, salvando, onSalvar, onTirar, onFechar }) {
  return (
    <JanelaDaFicha
      titulo="Quem indicou"
      sub={lead.name}
      assunto="ciano"
      Icone={UserPlus}
      botao="Salvar"
      falta={pessoa ? '' : 'Escolha quem indicou.'}
      salvando={salvando}
      onConfirmar={onSalvar}
      onVoltar={onFechar}
      onFechar={onFechar}
    >
      {(lead.referredByName || lead.referredById) && (
        <Grupo>
          {lead.referredByName && <Linha nome="Hoje">{lead.referredByName}</Linha>}
          {lead.referredById && (
            <button type="button" aria-disabled={salvando || undefined} onClick={() => { if (!salvando) onTirar(); }} className="flex min-h-12 w-full items-center px-4 text-left text-[15px] font-medium text-grave-texto outline-none focus-visible:anel-foco focus-visible:ring-inset">Tirar a indicação</button>
          )}
        </Grupo>
      )}
      <PessoaDaJanela
        nome={lead.referredByName ? 'Trocar por' : 'Cliente que indicou'}
        db={db} pessoa={pessoa} onEscolher={onEscolher} excluirId={lead.id} soClientes falta={!pessoa}
      />
    </JanelaDaFicha>
  );
}

export const NaoDaParaExcluir = ({ nome, pendencias, onFechar }) => (
  <JanelaDaFicha
    titulo="Não dá para excluir"
    sub={`${nome || 'Este cadastro'} ainda tem coisas em aberto`}
    assunto="atencao"
    Icone={Ban}
    botao="Entendi"
    voltar={null}
    onConfirmar={onFechar}
    onFechar={onFechar}
  >
    <Grupo titulo="Resolva antes" data-slot="exclusao-pendencias">
      {pendencias.map((p) => <p key={p} className="flex min-h-12 items-center px-4 py-2 text-[15px] leading-5">{p}</p>)}
    </Grupo>
  </JanelaDaFicha>
);

export const ExcluirCadastro = ({ nome, cliente, salvando, onConfirmar, onFechar }) => (
  <JanelaDaFicha
    titulo={`Excluir ${nome || (cliente ? 'este cliente' : 'este lead')}?`}
    sub="Isso não tem volta."
    assunto="grave"
    Icone={Trash2}
    botao="Excluir"
    salvando={salvando}
    salvandoTexto="Excluindo…"
    onConfirmar={onConfirmar}
    onVoltar={onFechar}
    onFechar={onFechar}
  >
    <Aviso titulo="O que some" assunto="grave">
      A ficha e a linha do tempo inteira.{cliente ? '' : ' Se a pessoa só desistiu, o melhor é marcar perda.'}
    </Aviso>
  </JanelaDaFicha>
);
