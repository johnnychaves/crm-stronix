// O topo da ficha na STRONIX Gestão: foto com o anel da situação, o nome, as
// ações, a linha do telefone e os quadros. As contas saem do useFicha e do
// lib/fichaTopo.js.
import { useState } from 'react';
import {
  BadgeCheck, ChevronDown, ChevronLeft, ClipboardList, Copy, CreditCard, Ellipsis, Link2, MessageCircle, RotateCcw, Send, Trash2, UserPlus, Users, UserX, X,
} from 'lucide-react';
import { StronizapMark } from '../../components/brand/StronizapMark.jsx';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/gestao/avatar.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { NovidadeDoRegistro } from '../../components/profile/registro/NovidadeDoRegistro.jsx';
import { RegistroGaveta } from '../../components/profile/registro/RegistroGaveta.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { ACTIONS, can, isSeller } from '../../lib/acesso.js';
import { deriveLeadContractStatus } from '../../lib/contracts.js';
import { podeMarcarPedido } from '../../lib/coordenacao.js';
import {
  quadroDaEtapa, quadroDaFrequencia, quadroDoContato, quadroDoContrato, quadroDoProximo, quadroFinanceiro, situacaoNaFicha,
} from '../../lib/fichaTopo.js';
import { contactLabel, hasPhone, isMinorNow } from '../../lib/guardian.js';
import { getKanbanInitials } from '../../lib/kanban.js';
import { arrivedText } from '../../lib/profileBand.js';
import { catracaParada } from '../../lib/riscoNaLista.js';
import { formatPhone } from '../../lib/masks.js';
import { cn } from '../../lib/utils.js';
import { LiberarBloqueioModal } from '../../modals/LiberarBloqueioModal.jsx';
import { BloqueioDaFicha } from './BloqueioDaFicha.jsx';
import { Balao, Etiqueta, MenuDaFicha, Quadro } from './PartesDaFicha.jsx';

const TOM_DO_CARTAO = { verde: 'tranquilo', ambar: 'atencao', vermelho: 'grave', cinza: 'neutro' };
const LIGADA = 'inline-flex items-center gap-1 rounded-md font-medium text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:anel-foco pointer-coarse:min-h-11';

export function Conversar({ ficha, appUser, size = 'lg', align = 'start', className }) {
  const { contact, handleWhatsApp, handleStronizap } = ficha;
  if (!hasPhone(contact.phone)) return null;
  const ligado = !!appUser?.tenantZap;
  return (
    <MenuDaFicha
      align={align}
      gatilho={(
        <Button size={size} className={className}>
          <MessageCircle data-icon="inline-start" aria-hidden="true" />Conversar<ChevronDown data-icon="inline-end" aria-hidden="true" />
        </Button>
      )}
      grupos={[{
        itens: [
          { id: 'whatsapp', nome: 'WhatsApp', Icone: MessageCircle, acao: handleWhatsApp },
          { id: 'stronizap', nome: ligado ? 'Stronizap' : 'Stronizap não conectado', Icone: StronizapMark, acao: handleStronizap, desligado: !ligado },
        ],
      }]}
    />
  );
}

function Indicar({ ficha }) {
  const { isClient, canIndicar, canQuickReferral, setQuickReferralOpen, copyReferralLink, referralWaHref, contact } = ficha;
  if (!isClient || !canIndicar) return null;
  return (
    <MenuDaFicha
      gatilho={<Button size="lg" variant="secondary"><UserPlus data-icon="inline-start" aria-hidden="true" />Indicar</Button>}
      grupos={[{
        itens: [
          canQuickReferral && { id: 'cadastrar', nome: 'Cadastrar indicação', Icone: UserPlus, janela: true, acao: () => setQuickReferralOpen(true) },
          { id: 'copiar', nome: 'Copiar link de indicação', Icone: Link2, acao: copyReferralLink },
          referralWaHref && { id: 'enviar', nome: contact.viaGuardian ? 'Enviar link ao responsável' : 'Enviar link pelo WhatsApp', Icone: Send, href: referralWaHref },
        ],
      }]}
    />
  );
}

function MaisAcoes({ ficha, lead, appUser }) {
  const {
    isClient, cartoes, setCartaoId, podeRegistro, setRegistroAberto, comunidadeOn, setComunidadeOpen, querCancelarOn, setQuerCancelarOpen,
    faltoso, hojeDia, canPerda, loading, setLossModalOpen, handleDelete, maisAcoesRef,
  } = ficha;
  const podeQuerCancelar = querCancelarOn && !podeMarcarPedido(lead, { estado: faltoso, agora: new Date(), hojeDia });
  // O cartão que precisa de alguém pinta um ponto no botão e entra no nome dele.
  const alerta = cartoes.find((c) => c.selo.tom === 'vermelho') || cartoes.find((c) => c.selo.tom === 'ambar') || null;
  return (
    <MenuDaFicha
      triggerRef={maisAcoesRef}
      gatilho={(
        <Button
          size="icon-lg"
          variant="secondary"
          className="relative"
          data-tutorial={podeRegistro ? 'novidade-registro' : undefined}
          aria-label={alerta ? `Mais ações, cartão: ${alerta.selo.texto.toLowerCase()}` : 'Mais ações'}
        >
          <Ellipsis aria-hidden="true" />
          {alerta && <i data-assunto={TOM_DO_CARTAO[alerta.selo.tom]} className="absolute top-1.5 right-1.5 size-2 rounded-full bg-assunto" aria-hidden="true" />}
        </Button>
      )}
      grupos={[
        {
          nome: 'Pagamento',
          itens: cartoes.map((c) => ({
            id: `cartao-${c.id}`, nome: cartoes.length > 1 ? `Cartão, ${c.nome}` : 'Cartão', Icone: CreditCard, janela: true,
            acao: () => setCartaoId(c.id), selo: { assunto: TOM_DO_CARTAO[c.selo.tom], texto: c.selo.texto },
          })),
        },
        {
          nome: 'Cadastro',
          itens: [
            podeRegistro && { id: 'registro', nome: 'Registro geral', Icone: ClipboardList, janela: true, acao: () => setRegistroAberto(true) },
            comunidadeOn && { id: 'comunidade', nome: 'Nome e foto na Comunidade', Icone: Users, janela: true, acao: () => setComunidadeOpen(true) },
          ],
        },
        {
          nome: 'Saída',
          itens: [
            podeQuerCancelar && { id: 'quer-cancelar', nome: 'Quer cancelar', Icone: UserX, janela: true, acao: () => setQuerCancelarOpen(true) },
            !isClient && lead.status !== 'Perda' && canPerda && { id: 'perda', nome: 'Marcar perda', Icone: X, janela: true, desligado: loading, acao: () => setLossModalOpen(true) },
            can(appUser, ACTIONS.LEAD_EXCLUIR) && { id: 'excluir', nome: isClient ? 'Excluir cliente' : 'Excluir lead', Icone: Trash2, perigo: true, janela: true, acao: handleDelete },
          ],
        },
      ]}
    />
  );
}

// ── A linha do telefone ────────────────────────────────────────────────────
function Responsavel({ lead, contact, onVerCadastro }) {
  if (!contact.viaGuardian) return null;
  return (
    <Balao titulo="Responsável" gatilho={() => <button type="button" className={LIGADA}>{contactLabel(contact) || 'Responsável'}</button>}>
      {(fechar) => (
        <>
          <p className="mt-1.5 text-[15px] leading-snug">{contactLabel(contact) || 'Sem nome no cadastro'}</p>
          <p className="mt-1 text-[14px] leading-snug text-muted-foreground">
            {isMinorNow(lead) ? 'É com ele que a equipe fala, porque o aluno é menor de idade.' : 'O número é do responsável.'}
          </p>
          {hasPhone(lead.whatsapp) && <p className="mt-1 text-[14px] text-muted-foreground">Telefone do aluno: {lead.whatsapp}</p>}
          <div className="mt-4 grid gap-2 empty:hidden">
            {lead.guardian?.leadId && <Button asChild size="lg" variant="secondary"><LeadLink leadId={lead.guardian.leadId} draggable={false}>Abrir a ficha</LeadLink></Button>}
            {onVerCadastro && <Button size="lg" variant="secondary" onClick={() => { fechar(); onVerCadastro(); }}>Editar no cadastro</Button>}
          </div>
        </>
      )}
    </Balao>
  );
}

function IndicadoPor({ ficha, lead }) {
  const { isReadOnly, canIndicar, isInReferralFunnel, setReferrerPick, setReferrerDialogOpen } = ficha;
  const podeMudar = !isReadOnly && canIndicar;
  const vincular = () => { setReferrerPick(null); setReferrerDialogOpen(true); };
  if (!lead.referredById && !lead.referredByName) {
    return isInReferralFunnel && podeMudar ? <button type="button" className={LIGADA} onClick={vincular}>Dizer quem indicou</button> : null;
  }
  const nome = lead.referredByName || 'cliente';
  return (
    <span>
      Indicado por{' '}
      <Balao titulo="Quem indicou" gatilho={() => <button type="button" className={LIGADA}>{nome}</button>}>
        {(fechar) => (
          <>
            <p className="mt-1.5 text-[15px] leading-snug">{nome}</p>
            <div className="mt-4 grid gap-2 empty:hidden">
              {lead.referredById && <Button asChild size="lg"><LeadLink leadId={lead.referredById} draggable={false}>Abrir a ficha</LeadLink></Button>}
              {podeMudar && <Button size="lg" variant="secondary" onClick={() => { fechar(); vincular(); }}>Trocar quem indicou</Button>}
            </div>
          </>
        )}
      </Balao>
    </span>
  );
}

// ── O topo ─────────────────────────────────────────────────────────────────
export function TopoDaFicha({ ficha, lead, appUser, db, onBack, onTab }) {
  const {
    interactions, freepassOn, contractThresholdDays, financeiro, canEditCadastro, canMudarFase, canTimeline, financeiroOn, presencasOn,
    loading, headerRef, setPhotoMenuOpen, photoBusy, contact, handleWin, canContrato, setReactivateOpen, reactivateFunnels, openCadastro,
    isClient, profileState, upgradeStage, freepassTag, querCancelar, titulos, titulosErro, hojeDia, faltoso, bloqueio,
    leadContracts, bandNow, band, goToNext, goToPresencas, copyPhone, openComposer, podeRegistro, registroAberto, setRegistroAberto, maisAcoesRef,
  } = ficha;
  const { faltosos } = useGeneralConfig();
  const [liberando, setLiberando] = useState(false);

  const situacao = situacaoNaFicha({ estado: profileState.key, bloqueio, visitante: freepassOn && freepassTag?.label === 'Visitante' });
  const quadros = isClient ? [
    quadroDoContrato({ lead, contracts: leadContracts, thresholdDays: contractThresholdDays, now: bandNow, hojeDia }),
    financeiroOn && quadroFinanceiro({ titulos, erro: titulosErro, hojeDia }),
    presencasOn && quadroDaFrequencia({ lead, situacao: deriveLeadContractStatus(lead, bandNow, contractThresholdDays), faltoso, hojeDia, parada: catracaParada(faltosos, hojeDia) }),
    quadroDoProximo(band.next, bandNow),
  ].filter(Boolean) : [quadroDaEtapa(band.mid, lead.status), quadroDoProximo(band.next, bandNow), quadroDoContato(band.mid)].filter(Boolean);
  const irParaLinha = (modo) => { onTab('timeline'); if (modo) openComposer(modo); };
  const aoTocar = {
    contrato: () => onTab('contratos'),
    financeiro: () => onTab('financeiro'),
    frequencia: goToPresencas,
    proximo: () => (band.next.item || !canTimeline ? goToNext() : irParaLinha('schedule')),
    etapa: () => irParaLinha(canMudarFase ? 'status' : null),
    contato: () => irParaLinha(null),
  };
  const sub = [
    isClient ? band.since?.text : arrivedText(lead, bandNow) || profileState.hint,
    band.age?.text,
    isMinorNow(lead) && 'Menor de idade',
    freepassOn && freepassTag?.label === 'Upgrade' ? `Upgrade: ${freepassTag.text}` : upgradeStage && `Upgrade: ${upgradeStage.name}`,
  ].filter(Boolean);
  const foto = (
    <Avatar className="size-full">
      {lead.photoUrl && <AvatarImage src={lead.photoUrl} alt="" />}
      <AvatarFallback className="text-[22px] font-semibold">{getKanbanInitials(lead.name)}</AvatarFallback>
    </Avatar>
  );
  const anel = 'size-[72px] shrink-0 rounded-full outline-[3px] outline-offset-[3px] outline-solid sm:size-20';

  return (
    <header>
      <Button variant="ghost" className="-ml-3 text-muted-foreground" onClick={onBack}><ChevronLeft data-icon="inline-start" aria-hidden="true" />Voltar</Button>

      <div ref={headerRef} className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-5">
        <div className="flex min-w-0 flex-1 basis-[340px] items-center gap-5 pl-1.5">
          {canEditCadastro ? (
            <button
              type="button"
              data-assunto={situacao.assunto}
              style={{ outlineColor: 'var(--assunto)' }}
              className={cn(anel, 'focus-visible:shadow-[0_0_0_8px_var(--ring)]')}
              aria-label={lead.photoUrl ? 'Trocar a foto' : 'Pôr uma foto'}
              aria-disabled={photoBusy || undefined}
              onClick={() => { if (!photoBusy) setPhotoMenuOpen(true); }}
            >
              {foto}
            </button>
          ) : <span data-assunto={situacao.assunto} style={{ outlineColor: 'var(--assunto)' }} className={anel}>{foto}</span>}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="text-[26px] leading-tight font-bold tracking-tight [overflow-wrap:anywhere] sm:text-[34px]">{lead.name}</h1>
              <Etiqueta nome={situacao.nome} assunto={situacao.assunto} titulo={bloqueio?.bloqueado ? 'Bloqueado' : 'Bloqueio liberado'}>
                {bloqueio ? (fechar) => (
                  <BloqueioDaFicha
                    bloqueio={bloqueio}
                    config={financeiro}
                    db={db}
                    lead={lead}
                    appUser={appUser}
                    podeLiberar={can(appUser, ACTIONS.FIN_RECEBER) && isSeller(appUser)}
                    onLiberar={() => setLiberando(true)}
                    onVerParcela={financeiroOn ? () => onTab('financeiro') : null}
                    fechar={fechar}
                  />
                ) : null}
              </Etiqueta>
              {situacao.id === 'visitante' && <span className="text-[14px] text-muted-foreground">{freepassTag.text}</span>}
              {querCancelar && <Etiqueta nome="Quer cancelar" assunto="grave" />}
            </div>
            <p className="mt-1 text-[15px] leading-snug text-muted-foreground">
              {sub.join(' · ')}
              {!band.age && canEditCadastro && (
                <>
                  {sub.length > 0 && ' · '}
                  <button type="button" className={cn(LIGADA, 'font-normal text-muted-foreground')} onClick={() => openCadastro('identidade', 'birthDate')}>Idade não informada</button>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Conversar ficha={ficha} appUser={appUser} />
          {canEditCadastro && <Button size="lg" variant="secondary" data-editar-cadastro="" onClick={() => openCadastro()}>Editar cadastro</Button>}
          <Indicar ficha={ficha} />
          {!isClient && lead.status !== 'Perda' && canContrato && (
            <Button size="lg" variant="secondary" disabled={loading || lead.status === 'Venda'} onClick={handleWin}><BadgeCheck data-icon="inline-start" aria-hidden="true" />Matricular</Button>
          )}
          {!isClient && lead.status === 'Perda' && canMudarFase && (
            <Button size="lg" variant="secondary" disabled={loading || !reactivateFunnels.length} onClick={() => setReactivateOpen(true)}><RotateCcw data-icon="inline-start" aria-hidden="true" />Reativar</Button>
          )}
          <MaisAcoes ficha={ficha} lead={lead} appUser={appUser} />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14px] text-muted-foreground">
        {hasPhone(contact.phone) ? (
          <span className="inline-flex items-center gap-1 tabular-nums">
            {formatPhone(contact.phone)}
            <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label="Copiar o número" onClick={() => copyPhone(contact.phone)}><Copy aria-hidden="true" /></Button>
          </span>
        ) : canEditCadastro && <button type="button" className={LIGADA} onClick={() => openCadastro('identidade', 'whatsapp')}>Pôr o telefone</button>}
        <Responsavel lead={lead} contact={contact} onVerCadastro={canEditCadastro ? () => openCadastro('identidade') : null} />
        <IndicadoPor ficha={ficha} lead={lead} />
        <span>Consultor: <span className="text-foreground">{band.team.consultant || 'sem consultor'}</span></span>
        {band.team.professor && <span>{band.team.professorRole === 'professor' ? 'Professor' : band.team.professorRole.replace(/^p/, 'P')}: <span className="text-foreground">{band.team.professor}</span></span>}
      </div>
      {contact.missingOwnPhone && (
        <p data-assunto="atencao" className="mt-3 flex flex-wrap items-center gap-x-2 rounded-2xl bg-tinta px-4 py-3 text-[14px]">
          Fez 18 anos e ainda usa o número do responsável.
          {canEditCadastro && <button type="button" className={LIGADA} onClick={() => openCadastro('identidade', 'whatsapp')}>Cadastrar o WhatsApp próprio</button>}
        </p>
      )}

      <div className={cn('mt-6 grid gap-3', isClient ? 'grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3', quadros.length === 2 && 'xl:grid-cols-2', quadros.length === 3 && isClient && 'xl:grid-cols-3')}>
        {quadros.map((q) => <Quadro key={q.id} quadro={q} onClick={aoTocar[q.id]} />)}
      </div>

      {liberando && <LiberarBloqueioModal db={db} lead={lead} appUser={appUser} bloqueio={bloqueio} hoje={hojeDia} onClose={() => setLiberando(false)} />}
      {podeRegistro && (
        <>
          <RegistroGaveta
            open={registroAberto}
            onOpenChange={setRegistroAberto}
            db={db}
            lead={lead}
            interactions={interactions}
            podeExportar={can(appUser, ACTIONS.CLIENTES_EXPORTAR)}
            onCloseFocus={() => maisAcoesRef.current?.focus()}
            gestao={freepassOn}
            appUser={appUser}
          />
          <NovidadeDoRegistro db={db} appUser={appUser} pode={podeRegistro} gestao={freepassOn} registroAberto={registroAberto} onAbrirRegistro={() => setRegistroAberto(true)} botaoRef={maisAcoesRef} />
        </>
      )}
    </header>
  );
}
