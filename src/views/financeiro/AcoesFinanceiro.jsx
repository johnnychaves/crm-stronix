// Abre a janela da ação escolhida na tela Financeiro, com as parcelas do
// cliente lidas na hora (useLeadTitulos), porque as listas da tela só têm as
// vencidas e as do período. A tela monta este componente com uma key por
// abertura, então a leitura de um cliente nunca aparece na janela de outro.
// Enquanto as parcelas não chegam, nada abre.
import { useLeadTitulos } from '../../hooks/useLeadTitulos.js';
import { ReceberTitulosModal } from '../../modals/ReceberTitulosModal.jsx';
import { CancelarTituloModal } from '../../modals/CancelarTituloModal.jsx';
import { TrocarVencimentoModal } from '../../modals/TrocarVencimentoModal.jsx';
import { RenegociarModal } from '../../modals/RenegociarModal.jsx';
import { NovaCobrancaModal } from '../../modals/NovaCobrancaModal.jsx';

export function AcoesFinanceiro({ acao, db, appUser, leadsById, contratosById, contratos, onFechar }) {
  const titulosDoLead = useLeadTitulos({ db, leadId: acao.leadId || null, active: Boolean(acao.leadId) });
  const fechar = () => onFechar(false);
  const feito = () => onFechar(true);
  const lead = acao.leadId ? leadsById.get(acao.leadId) || { id: acao.leadId, name: '' } : null;
  if (acao.tipo === 'nova') return <NovaCobrancaModal db={db} lead={lead} appUser={appUser} contratos={contratos} onClose={fechar} onDone={feito} />;
  if (!titulosDoLead) return null;
  const titulo = titulosDoLead.find((t) => t.id === acao.tituloId) || null;
  if (!titulo) return null;
  const doMesmo = titulosDoLead.filter((t) => t.status === 'aberto' && (t.contratoId ?? null) === (acao.contratoId ?? null));
  const contrato = acao.contratoId ? contratosById.get(acao.contratoId) || null : null;
  const comum = { db, lead, appUser, onClose: fechar, onDone: feito };
  if (acao.tipo === 'receber') return <ReceberTitulosModal {...comum} titulo={titulo} titulos={doMesmo} contrato={contrato} marcados={acao.marcados} />;
  if (acao.tipo === 'trocar') return <TrocarVencimentoModal {...comum} titulo={titulo} contrato={contrato} />;
  if (acao.tipo === 'renegociar') return <RenegociarModal {...comum} contrato={contrato} titulos={doMesmo} marcados={acao.marcados} />;
  if (acao.tipo === 'cancelar') return <CancelarTituloModal {...comum} titulo={titulo} contrato={contrato} />;
  return null;
}
