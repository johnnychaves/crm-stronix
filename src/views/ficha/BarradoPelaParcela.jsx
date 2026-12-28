// Trancar e transferir só com o cliente em dia, o gestor também. Com parcela
// vencida, a janela mostra só isso e leva ao Receber; recebida, quem a abriu
// volta a desenhar o caminho de sempre, porque as parcelas chegam ao vivo.
import { useState } from 'react';
import { ACTIONS, can } from '../../lib/acesso.js';
import { ddmm, ddmmaaaa } from '../../lib/faltosos/dias.js';
import { comNomeNaTela } from '../../lib/financeiro/cobranca.js';
import { fmtBRL } from '../../lib/format.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { ReceberTitulosModal } from '../../modals/ReceberTitulosModal.jsx';
import { Aviso, JanelaDaFicha } from './JanelaDaFicha.jsx';

export function BarradoPelaParcela({ titulo, sub, Icone, aviso, vencidas, db, lead, appUser, titulos, onFechar }) {
  const { contratos } = useGeneralConfig();
  const [receber, setReceber] = useState(false);
  const [primeira] = vencidas;
  const doContrato = (t) => t.contratoId === primeira.contratoId;
  return (
    <>
      <JanelaDaFicha
        titulo={titulo} sub={sub} assunto="grave" Icone={Icone} acima
        botao={can(appUser, ACTIONS.FIN_RECEBER) ? 'Receber parcela' : null}
        onConfirmar={() => setReceber(true)}
        onVoltar={onFechar}
        onFechar={() => { if (!receber) onFechar(); }}
      >
        <Aviso assunto="grave" titulo={`Parcela de ${ddmm(primeira.vencimento)} vencida`}>
          <p>{aviso}</p>
          <p className="mt-1 tabular-nums">{`${comNomeNaTela(primeira).rotulo || 'Parcela'}, ${fmtBRL((Number(primeira.valorCentavos) || 0) / 100)}, venceu em ${ddmmaaaa(primeira.vencimento)}. Vale para todos, o gestor também.`}</p>
        </Aviso>
      </JanelaDaFicha>
      {receber && (
        <ReceberTitulosModal
          db={db}
          lead={lead}
          appUser={appUser}
          titulo={comNomeNaTela(primeira)}
          titulos={(titulos || []).filter((t) => t.status === 'aberto' && doContrato(t)).map(comNomeNaTela)}
          contrato={(contratos || []).find((c) => c.id === primeira.contratoId) || null}
          marcados={vencidas.filter(doContrato).map((t) => t.id)}
          onClose={() => setReceber(false)}
          onDone={() => setReceber(false)}
        />
      )}
    </>
  );
}
