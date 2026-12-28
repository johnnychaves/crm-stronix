// Transferir contrato e Mudar validade (Registro geral, fase 2), no visual novo: só a
// Gestão abre as duas. A conta mora em lib/transferencia.js; a
// gravação da transferência, em lib/transferenciaWrites.js (um lote só, com as
// duas fichas); a validade grava pelo commitContractPatch.
// Mockup aprovado pelo Johnny em 04/12/2026: https://claude.ai/artifact/XmEasVoaZLuN2JVtdvo7sQ
import { useRef, useState } from 'react';
import { ArrowLeftRight, CalendarClock } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { CONTRACT_STATUS, deriveContractStatus } from '../lib/contracts.js';
import { commitContractPatch } from '../lib/contractsWrites.js';
import {
  ATALHOS_DA_VALIDADE, MOTIVOS_DA_VALIDADE, diasDaValidade, diasRestantes, diferencaTexto, fimComDias,
  montarValidade, planoDaTransferencia, primeiraValidade, problemaDaValidade, ultimaValidade,
} from '../lib/transferencia.js';
import { gravarTransferencia } from '../lib/transferenciaWrites.js';
import { ACTIONS, can } from '../lib/acesso.js';
import { getSafeDateOrNull, toDateInputValue } from '../lib/dates.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { aulasDoAluno } from '../lib/agenda/aulasGravadas.js';
import { cancelarAulasDoContrato } from '../lib/agenda/agendaWrites.js';
import { ddmmaaaa, somarDias } from '../lib/faltosos/dias.js';
import { lerReais } from '../lib/financeiro/recebimento.js';
import { isClientLead, normalizeLeadDoc } from '../lib/leads.js';
import { deriveLeadState } from '../lib/leadState.js';
import { fmtBRL } from '../lib/format.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { BarradoPelaParcela } from '../views/ficha/BarradoPelaParcela.jsx';
import { CampoDaJanela, CampoNaLinha, DiaDaJanela, Pilulas, Segmento } from '../views/ficha/CamposDaJanela.jsx';
import { Aviso, Chave, Grupo, JanelaDaFicha, Linha, Muda } from '../views/ficha/JanelaDaFicha.jsx';
import { PessoaDaJanela } from '../views/ficha/PessoaDaJanela.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const brl = (c) => fmtBRL((Number(c) || 0) / 100);
const fmtDia = (d) => (getSafeDateOrNull(d) ? getSafeDateOrNull(d).toLocaleDateString('pt-BR') : '');
const primeiroNome = (nome) => (String(nome || '').trim().split(/\s+/)[0]) || 'O cliente';
const soDigitos = (v) => String(v || '').replace(/\D/g, '');
// O que só pede um campo preenchido fica no rodapé, sem aviso.
const soFaltaPreencher = (problema) => /^(Escolha|Escreva|Informe)/.test(problema);

// O que a janela diz embaixo do nome de quem recebe.
function situacaoDe(pessoa, contrato, dias) {
  if (!pessoa) return '';
  if (!isClientLead(pessoa)) return ['Lead', pessoa.status].filter(Boolean).join(' · ');
  return `Cliente · ${contrato?.planName && getSafeDateOrNull(contrato.endsAt)
    ? `${contrato.planName} até ${fmtDia(contrato.endsAt)}`
    : deriveLeadState(pessoa, new Date(), dias).label}`;
}

// `titulos`: as parcelas de quem passa (Stronix 2.0), ou null sem o módulo.
function TransferirContratoModal({
  lead, appUser, db, contract, titulos = null, titulosErro = false, titulosCarregando = false, onClose, onDone, agora = null,
}) {
  const toast = useToast();
  const { contratos, planos, contractThresholdDays } = useGeneralConfig();
  const now = agora || new Date();
  const de = primeiroNome(lead?.name);
  const planName = contract?.planName || lead?.currentPlanName || 'Plano';
  const restantes = diasRestantes(contract, now);
  const podePassarParcelas = can(appUser, ACTIONS.FIN_CANCELAR);

  const [destino, setDestino] = useState(null);
  const [lendoDestino, setLendoDestino] = useState(false);
  const leitura = useRef(0);
  const [modo, setModo] = useState('todos');
  const [diasParte, setDiasParte] = useState('');
  const [parcelas, setParcelas] = useState('ficam');
  const [taxaLigada, setTaxaLigada] = useState(false);
  const [taxaTexto, setTaxaTexto] = useState('');
  const [quemPaga, setQuemPaga] = useState('origem');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const destinoContrato = destino?.currentContractId
    ? (contratos || []).find((c) => c.id === destino.currentContractId) || null
    : null;
  const para = destino ? primeiroNome(destino.name) : 'quem recebe';
  const taxa = { ligada: taxaLigada, centavos: lerReais(taxaTexto), quem: quemPaga };
  const entrada = {
    contrato: contract, lead, destinoLead: destino, destinoContrato, modo,
    diasParte: modo === 'parte' ? (soDigitos(diasParte) ? Number(soDigitos(diasParte)) : null) : null,
    parcelas, taxa, motivo, titulos, titulosErro, podePassarParcelas, agora: now,
  };
  const plano = planoDaTransferencia(entrada);
  const lendo = Boolean(titulos) && titulosCarregando && !titulosErro;
  const barrado = lendo || lendoDestino || Boolean(plano.problema);

  // A pessoa escolhida na busca é relida na hora, para o contrato dela e o
  // dono estarem certos na gravação.
  const escolher = async (pessoa) => {
    const n = ++leitura.current;
    setDestino(pessoa);
    if (!pessoa) { setLendoDestino(false); return; }
    setLendoDestino(true);
    try {
      const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, pessoa.id));
      if (n !== leitura.current) return;
      if (!snap.exists()) { setDestino(null); toast.warning('Esse cadastro não existe mais.'); return; }
      setDestino(normalizeLeadDoc(snap));
    } catch (e) {
      if (n !== leitura.current) return;
      console.error('Leitura de quem recebe:', e?.code || e?.message || 'erro');
      setDestino(null);
      toast.error('Não deu para ler esse cadastro. Tente de novo.');
    } finally {
      if (n === leitura.current) setLendoDestino(false);
    }
  };

  const gravar = async () => {
    if (barrado || submitting) return;
    setSubmitting(true);
    setErro('');
    const quando = new Date();
    try {
      // Refeito com o relógio do clique: o dia pode ter virado com a janela aberta.
      const final = planoDaTransferencia({ ...entrada, agora: quando });
      if (final.problema) { setErro(final.problema); return; }
      const feito = await gravarTransferencia({
        db, appUser, plano: final, contrato: contract, lead, destinoLead: destino, destinoContrato,
        modo, parcelas, taxa, motivo, agora: quando,
      });
      toast.success(modo === 'parte' ? `${plural(final.dias, 'dia transferido', 'dias transferidos')} para ${para}.` : `Contrato transferido para ${para}.`);
      // Passando todos os dias, o contrato de quem passou termina hoje: as aulas
      // marcadas depois liberam a vaga, como no Cancelar (decisão 24 das
      // Agendas). A falha só avisa: a transferência já está gravada.
      if (modo === 'todos' && hasModule(appUser?.tenantModules, MODULES.FALTOSOS)) {
        try {
          const aPartirDe = somarDias(toDateInputValue(quando), 1);
          const aulas = await aulasDoAluno({ db, leadId: lead.id });
          const chaves = aulas.filter((a) => a.dia >= aPartirDe && (a.status ?? 'aberta') === 'aberta').map((a) => a.id);
          if (chaves.length) {
            const doAluno = (contratos || []).filter((c) => c?.leadId === lead?.id);
            await cancelarAulasDoContrato({
              db, appUser, leadId: lead.id, chaves, aPartirDe, agora: new Date(), planos,
              contratoCancelado: { ...contract, ...feito.origemPatch },
              contratosQueFicam: doAluno.filter((c) => c.id !== contract.id),
            });
          }
        } catch (e) {
          console.error('Agenda depois da transferência:', e?.code || e?.message || 'erro');
          toast.warning('O contrato foi transferido, mas as aulas marcadas depois de hoje continuam na Agenda. Cancele pela aba Frequência da ficha.');
        }
      }
      onDone && onDone();
    } catch (e) {
      console.error('Erro na transferência:', e?.code || e?.message || 'erro');
      setErro('Não deu para transferir. Tente de novo.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!lendo && plano.vencidas?.length) {
    return (
      <BarradoPelaParcela
        titulo="Transferir contrato" sub={`${lead?.name || 'Cliente'}, ${planName}`} Icone={ArrowLeftRight} aviso={plano.problema}
        vencidas={plano.vencidas} db={db} lead={lead} appUser={appUser} titulos={titulos} onFechar={() => onClose?.()}
      />
    );
  }

  const n = plano.dias;
  const abertas = plano.abertas || [];
  const somaAbertas = abertas.reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);
  const parteN = Number(soDigitos(diasParte)) || 0;
  const ficaCom = modo === 'parte' && parteN > 0 && parteN < restantes ? restantes - parteN : null;
  const quemRecebe = destino ? para : 'Quem recebe';
  const falta = lendo ? 'Lendo as parcelas do cliente…' : lendoDestino ? 'Conferindo o cadastro…' : plano.problema || '';
  // Contrato trancado, sem permissão para passar parcela: dito por extenso.
  // O que só pede um campo preenchido fica no rodapé.
  const recusa = destino && !lendo && !lendoDestino && plano.problema && !soFaltaPreencher(plano.problema) ? plano.problema : null;

  return (
    <JanelaDaFicha
      titulo="Transferir contrato"
      sub={`${de} tem ${plural(restantes, 'dia', 'dias')} de ${planName}, até ${fmtDia(contract?.endsAt)}`}
      assunto="azul" Icone={ArrowLeftRight} acima
      botao={n ? `Passar ${plural(n, 'dia', 'dias')}` : 'Passar os dias'}
      falta={falta} salvando={submitting} salvandoTexto="Transferindo…" erro={erro}
      onConfirmar={gravar} onFechar={() => onClose?.()}
    >
      <PessoaDaJanela
        nome="Quem recebe" db={db} pessoa={destino} excluirId={lead?.id} falta={!destino}
        detalhe={lendoDestino ? 'Conferindo o cadastro…' : situacaoDe(destino, destinoContrato, contractThresholdDays)}
        ajuda="Lead ou cliente. Quem não está cadastrado entra antes pelo Cadastrar lead."
        onEscolher={escolher}
      />

      <section>
        <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Quantos dias?</h4>
        <Segmento
          nome="Quantos dias" valor={modo} onMudar={setModo}
          itens={[['todos', restantes === 1 ? 'O único dia' : `Todos os ${restantes} dias`], ['parte', 'Só uma parte']]}
        />
        {modo === 'parte' && (
          <Grupo className="mt-2" falta={!n || ficaCom == null}>
            <CampoNaLinha
              nome="Dias que passam"
              nota={ficaCom != null && plano.origemFimNovo ? `${de} fica com ${plural(ficaCom, 'dia', 'dias')}, até ${fmtDia(plano.origemFimNovo)}` : `De 1 a ${Math.max(1, restantes - 1)}`}
              prefixo={null} placeholder="0" valor={diasParte}
              onMudar={(v) => setDiasParte(soDigitos(v).slice(0, 4))}
            />
          </Grupo>
        )}
      </section>

      {modo === 'todos' && abertas.length > 0 && (
        <section>
          <h4 className="px-1 pb-1.5 text-[14px] font-semibold">{abertas.length === 1 ? 'A parcela em aberto' : `As ${abertas.length} parcelas em aberto`}</h4>
          <Segmento
            nome="Parcelas em aberto" valor={parcelas} onMudar={setParcelas}
            itens={[['ficam', `${de} paga`], ['passam', `${quemRecebe} paga`]]}
          />
          <p className="px-1 pt-1.5 text-[13px] leading-[18px] text-muted-foreground tabular-nums">
            {`${brl(somaAbertas)}, a próxima em ${ddmmaaaa(abertas[0].vencimento)}. As datas não mudam.`}
          </p>
        </section>
      )}

      {titulos && (
        <Grupo falta={taxaLigada && !taxa.centavos}>
          <Chave nome="Cobrar taxa de transferência" nota="Vira uma cobrança avulsa de quem paga." ligada={taxaLigada} onMudar={setTaxaLigada} />
          {taxaLigada && <CampoNaLinha nome="Valor da taxa" valor={taxaTexto} onMudar={setTaxaTexto} />}
          {taxaLigada && (
            <div className="px-3 py-3">
              <Segmento nome="Quem paga a taxa" valor={quemPaga} onMudar={setQuemPaga} itens={[['origem', `${de} paga`, `${de} paga a taxa`], ['destino', `${quemRecebe} paga`, `${quemRecebe} paga a taxa`]]} />
            </div>
          )}
        </Grupo>
      )}

      <div data-falta={!motivo.trim() || undefined}>
        <CampoDaJanela
          id="tr-motivo" nome="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200}
          placeholder="Mudou de cidade e passou para o irmão"
        />
      </div>

      {recusa && <Aviso assunto="atencao">{recusa}</Aviso>}

      {destino && plano.inicio && plano.fim && !recusa && (
        <Muda nome="O que muda">
          <p><b className="font-semibold">{para}</b>{` treina de ${fmtDia(plano.inicio)} a ${fmtDia(plano.fim)}, no mesmo plano e sem valor.${plano.emendado ? ' Começa no dia seguinte ao fim do contrato que já tem.' : ''}`}</p>
          <p className="mt-1"><b className="font-semibold">{de}</b>{modo === 'parte'
            ? ` treina até ${fmtDia(plano.origemFimNovo)}.${abertas.length ? ' As parcelas continuam no mesmo nome.' : ''}`
            : ' fica sem este contrato a partir de hoje, e as aulas marcadas liberam a vaga.'}</p>
        </Muda>
      )}
    </JanelaDaFicha>
  );
}

// Mudar validade: o fim do contrato vai para outro dia, por um atalho (o mês
// bônus) ou pela data escolhida, para mais ou para menos. As parcelas não mudam.
const OUTRA_DATA = 'data';

function ValidadeModal({ lead, appUser, db, contract, onClose, onDone, agora = null }) {
  const toast = useToast();
  const now = agora || new Date();
  const planName = contract?.planName || lead?.currentPlanName || 'Plano';
  const [atalho, setAtalho] = useState(null);
  const [data, setData] = useState('');
  const [motivo, setMotivo] = useState(null);
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const trancado = deriveContractStatus(contract, now) === CONTRACT_STATUS.TRANCADO;
  const dias = diasDaValidade(contract, { atalho, data: atalho === OUTRA_DATA ? data : '' });
  const problema = problemaDaValidade({ contrato: contract, lead, dias, motivo, agora: now });
  const fim = dias ? fimComDias(contract, dias) : null;
  const dataRuim = Boolean(dias && problema && !soFaltaPreencher(problema));

  const gravar = async () => {
    if (problema || submitting) return;
    setSubmitting(true);
    setErro('');
    try {
      const built = montarValidade({ contrato: contract, lead, dias, motivo, obs, appUser, agora: new Date() });
      await commitContractPatch({
        db, lead, appUser,
        contractId: contract.id,
        contractPatch: built.contractPatch,
        leadPatch: built.leadPatch,
        interactionText: built.interactionText,
        linkedContractId: null,
        linkedContractPatch: null,
        registro: { acao: 'darDias', contract, motivo: built.motivoDoRegistro, parcelas: [] },
      });
      toast.success(`O contrato agora vai até ${fmtDia(fim)}.`);
      onDone && onDone();
    } catch (e) {
      console.error('Erro ao mudar a validade:', e?.code || e?.message || 'erro');
      setErro('Não deu para salvar. Tente de novo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <JanelaDaFicha
      titulo="Mudar validade" sub={`${lead?.name || 'Cliente'}, ${planName}`}
      assunto="tranquilo" Icone={CalendarClock} acima
      botao="Mudar validade"
      falta={problema || ''} salvando={submitting} salvandoTexto="Salvando…" erro={erro}
      onConfirmar={gravar} onFechar={() => onClose?.()}
    >
      <section data-falta={!dias || undefined}>
        <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Até quando?</h4>
        <Pilulas
          nome="Nova validade" valor={atalho} onMudar={setAtalho}
          itens={[...ATALHOS_DA_VALIDADE.map((a) => [a.id, a.nome]), [OUTRA_DATA, 'Escolher a data']]}
        />
        {atalho === OUTRA_DATA && (
          <Grupo className="mt-2" falta={!dias || dataRuim}>
            <Linha nome="Vale até">
              <DiaDaJanela
                nome="Vale até" valor={data} onMudar={setData} hoje={toDateInputValue(now)}
                min={toDateInputValue(primeiraValidade(contract, now))} max={toDateInputValue(ultimaValidade(contract))}
              />
            </Linha>
          </Grupo>
        )}
      </section>
      <Muda nome="O contrato vale até" de={fim ? fmtDia(contract?.endsAt) : null} para={fmtDia(fim || contract?.endsAt)}>
        {[fim && `${diferencaTexto(dias)}.`, 'As parcelas não mudam.', trancado && 'Os dias trancados entram por cima, na volta.'].filter(Boolean).join(' ')}
      </Muda>
      <section data-falta={!motivo || undefined}>
        <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Por quê?</h4>
        <Pilulas nome="Motivo" valor={motivo} onMudar={setMotivo} itens={MOTIVOS_DA_VALIDADE} />
      </section>
      <CampoDaJanela
        id="validade-obs" nome="Observação, se quiser" value={obs} onChange={(e) => setObs(e.target.value)} maxLength={200}
        placeholder="O que aconteceu, em uma linha"
      />
    </JanelaDaFicha>
  );
}

export { TransferirContratoModal, ValidadeModal };
