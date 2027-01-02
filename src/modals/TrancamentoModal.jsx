// O trancamento com data de volta (spec 2026-12-04-trancamento-design): o
// Trancar (agora ou marcado para uma data futura), o Mudar a volta, o Desfazer
// (só o gestor) e o Desmarcar. A conta mora em lib/trancamento.js; a gravação,
// no commitContractPatch, com as parcelas adiadas no mesmo lote. Só a Gestão
// tranca, então a janela é a do visual novo.
// Desenho: https://claude.ai/artifact/V9TA8E1unricGM5oHUe6ae
import { useState } from 'react';
import { CalendarX2, Lock, Undo2 } from 'lucide-react';
import { CONTRACT_PAUSE_REASONS } from '../lib/contracts.js';
import { commitContractPatch } from '../lib/contractsWrites.js';
import {
  VOLTA, contatoDaVolta, diaDoInstante, ehContatoDaVolta, faixaDoMarcado, montarDesfazer, montarDesmarcar, montarTrancamento,
  montarVoltaMudada, parcelasParaAdiar, planoDaVolta, planoDoTrancamento,
} from '../lib/trancamento.js';
import { avisoDoProximo, moverProximo, proximoDoContrato } from '../lib/proximoDoTrancado.js';
import { ACTIONS, can } from '../lib/acesso.js';
import { fromDateInputValue, toDateInputValue } from '../lib/dates.js';
import { ddmm, ddmmaaaa, somarDias } from '../lib/faltosos/dias.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { Aviso, Chave, Grupo, JanelaDaFicha, Linha, Muda } from '../views/ficha/JanelaDaFicha.jsx';
import { CampoDaJanela, DiaDaJanela, Pilulas, Segmento } from '../views/ficha/CamposDaJanela.jsx';
import { BarradoPelaParcela } from '../views/ficha/BarradoPelaParcela.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

const CONFIG = {
  trancar: { titulo: 'Trancar contrato', Icone: Lock, assunto: 'atencao', botao: 'Trancar', gravando: 'Trancando…' },
  mudarVolta: { titulo: 'Mudar a volta', Icone: Lock, assunto: 'atencao', botao: 'Mudar a volta', gravando: 'Salvando…' },
  desfazer: { titulo: 'Desfazer o trancamento', Icone: Undo2, assunto: 'atencao', botao: 'Desfazer', gravando: 'Desfazendo…' },
  desmarcar: { titulo: 'Desmarcar o trancamento', Icone: CalendarX2, assunto: 'atencao', botao: 'Desmarcar', gravando: 'Desmarcando…' },
};

const limiteTexto = (regra) => {
  const partes = [regra.maxDias ? plural(regra.maxDias, 'dia', 'dias') : null, regra.maxVezes ? `em até ${plural(regra.maxVezes, 'vez', 'vezes')}` : null].filter(Boolean);
  return partes.length ? `Limite do contrato: ${partes.join(', ')}` : null;
};

// `titulos`: as parcelas do cliente (Stronix 2.0), ou null sem o módulo.
// `titulosCarregando`: ainda não chegaram; o Trancar espera, porque a regra da
// parcela vencida precisa delas.
function TrancamentoModal({
  lead, appUser, db, contract, action = 'trancar', titulos = null, titulosErro = false, titulosCarregando = false, onClose, onDone, agora = null,
}) {
  const toast = useToast();
  const { contratos } = useGeneralConfig();
  const cfg = CONFIG[action] || CONFIG.trancar;
  const now = agora || new Date();
  const hojeDia = toDateInputValue(now);
  const primeiro = (lead?.name || '').trim().split(/\s+/)[0] || 'O cliente';
  const isCurrent = !contract?.id || contract.id === lead?.currentContractId;
  const role = isCurrent ? 'current' : 'inUse';
  const podePassar = can(appUser, ACTIONS.CONTRATO_TRANCAR_ACIMA);
  const podeAdiar = Boolean(titulos) && can(appUser, ACTIONS.FIN_VENCIMENTO);
  const planName = contract?.planName || lead?.currentPlanName || 'Plano';
  const fimDia = diaDoInstante(contract?.endsAt);
  // O próximo contrato acompanha o trancamento: a data de início dele anda, as
  // parcelas não (decisão do Johnny, 28/12/2026; lib/proximoDoTrancado.js).
  const proximo = proximoDoContrato({ contratos, contrato: contract, agora: now });

  const [reason, setReason] = useState(null);
  const [trancaDia, setTrancaDia] = useState(action === 'trancar' ? hojeDia : diaDoInstante(contract?.pausedAt));
  const [voltaTipo, setVoltaTipo] = useState(action === 'mudarVolta' ? (contract?.voltaTipo || VOLTA.DATA) : VOLTA.DATA);
  const [voltaDia, setVoltaDia] = useState(action === 'mudarVolta' ? (contract?.voltaDia || '') : '');
  const [obs, setObs] = useState('');
  const [motivoAcima, setMotivoAcima] = useState('');
  const [motivoDesfazer, setMotivoDesfazer] = useState('');
  const [adiar, setAdiar] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [erro, setErro] = useState('');

  const trancar = action === 'trancar';
  const mudar = action === 'mudarVolta';
  const conferir = (muda = {}) => planoDoTrancamento({
    contrato: contract, trancaDia, voltaTipo, voltaDia, hojeDia, agora: now,
    titulos, titulosErro, podePassar, motivoAcima, nome: primeiro, ...muda,
  });
  const plano = trancar
    ? conferir()
    : mudar ? planoDaVolta({ contrato: contract, voltaTipo, voltaDia, hojeDia, podePassar, motivoAcima }) : null;
  const lendo = trancar && titulosCarregando && !titulosErro;
  const regra = plano?.regra || null;
  const comLimiteDeDias = regra?.maxDias != null;
  const restante = plano?.diasRestantes ?? null;
  const acima = Boolean(plano && (plano.acimaDias > 0 || plano.acimaVezes));
  const parcelas = trancar && podeAdiar && plano && !plano.vencidas?.length
    ? parcelasParaAdiar(titulos, contract?.id, trancaDia) : [];
  const adiadas = mudar ? (contract?.adiamento?.ids || []).length : 0;

  const semDiaDaVolta = (trancar || mudar) && voltaTipo === VOLTA.DATA && !voltaDia;
  // O que não se resolve mexendo na janela: some o resto e fica só o aviso.
  // Os dias ou as vezes que acabaram se dizem antes de a pessoa escolher o dia.
  const acabou = trancar && (restante === 0 || plano?.vezesRestantes === 0);
  const jaUsou = acabou ? conferir({ voltaTipo: VOLTA.LIMITE, motivoAcima: '' }).problema : null;
  const semSaida = Boolean(trancar && plano && (titulosErro || !plano.regra?.permite || (acabou && !podePassar)));
  const soComDia = voltaTipo === VOLTA.LIMITE && restante === 0;
  const pedeMotivoAcima = podePassar && !soComDia && (acima || plano?.liberavel);
  const falta = (() => {
    if (action === 'desfazer') return motivoDesfazer.trim() ? '' : 'Escreva o motivo.';
    if (action === 'desmarcar') return '';
    if (lendo) return 'Lendo as parcelas do cliente…';
    if (semSaida) return 'Não dá para trancar.';
    if (semDiaDaVolta || soComDia) return 'Escolha o dia da volta.';
    if (plano?.liberavel) return 'Escreva por que vai passar do limite.';
    if (plano?.problema) return 'Escolha outro dia.';
    if (trancar && !reason) return 'Escolha o motivo.';
    if (mudar && voltaTipo === (contract?.voltaTipo || VOLTA.DATA) && (voltaTipo === VOLTA.LIMITE || voltaDia === contract?.voltaDia)) return 'Escolha o novo dia.';
    return '';
  })();

  // A frase de baixo: o que acontece, com as datas, e o que muda no próximo.
  const comPlano = trancar || mudar;
  const preview = (() => {
    const base = fraseDoPlano();
    if (!base || !proximo || (comPlano && (lendo || !plano || plano.problema))) return base;
    const mov = moverProximo({
      contrato: contract, proximo, lead, fimPrevistoDia: comPlano ? plano.fimNovoDia : fimDia, desfazer: !comPlano, agora: now,
    });
    return `${base}${avisoDoProximo(mov, { proximo, semData: comPlano && !plano.fimNovoDia })}`;
  })();

  function fraseDoPlano() {
    if (action === 'desfazer') {
      const n = (contract?.adiamento?.ids || []).length;
      return `O contrato volta como se não tivesse trancado: o término fica em ${ddmmaaaa(fimDia)}, os dias e a vez não contam no limite${n ? ', e as parcelas adiadas voltam para as datas de antes' : ''}. Fica no Registro geral da ficha, com o seu nome.`;
    }
    if (action === 'desmarcar') {
      const n = (contract?.adiamento?.ids || []).length;
      return `O contrato segue ativo e não tranca em ${ddmmaaaa(contract?.trancaMarcadaDia)}.${n ? ' As parcelas adiadas voltam para as datas de antes.' : ''}`;
    }
    if (lendo || !plano || plano.problema) return null;
    // As duas datas do término já aparecem em cima da frase.
    const termino = plano.fimNovoDia ? '' : ' O término anda pelos dias parados.';
    const contato = trancar && plano.voltaDia && contatoDaVolta(lead, plano.voltaDia).nextFollowUp
      ? ` No dia da volta, ${lead?.consultantName || 'o responsável'} recebe a tarefa de falar com ${primeiro} na Meta.` : '';
    if (mudar) {
      return plano.voltaDia
        ? `Volta sozinho em ${ddmmaaaa(plano.voltaDia)}.${termino}${adiadas && podeAdiar ? ' As parcelas adiadas acompanham a data nova.' : ''}${ehContatoDaVolta(lead) ? ' O contato da volta na Meta também muda.' : ''}`
        : 'Sem data, o contrato fica trancado até alguém reativar. O término anda pelos dias parados.';
    }
    if (plano.marcado) {
      return `O contrato segue ativo até ${ddmmaaaa(somarDias(trancaDia, -1))}. Tranca sozinho em ${ddmmaaaa(trancaDia)}${plano.voltaDia ? ` e volta sozinho em ${ddmmaaaa(plano.voltaDia)}` : ''}.${contato}`;
    }
    if (!plano.voltaDia) return 'Sem data, o contrato fica trancado até alguém reativar. O término anda pelos dias parados.';
    return `${plano.voltaTipo === VOLTA.LIMITE ? `Sem data, o contrato fica trancado até alguém reativar ou até ${ddmmaaaa(plano.voltaDia)}, quando volta sozinho.` : `Volta sozinho em ${ddmmaaaa(plano.voltaDia)}.`}${termino}${contato}`;
  }

  const fechar = () => { if (!submitting) onClose && onClose(); };

  const gravar = async () => {
    if (falta || submitting) return;
    setErro('');
    setSubmitting(true);
    try {
      let built;
      let acao;
      let motivo;
      if (trancar) {
        built = montarTrancamento({
          contrato: contract, lead, plano, trancaDia, quando: fromDateInputValue(trancaDia), motivo: reason, obs,
          adiar: adiar && parcelas.length > 0, parcelas, role, motivoAcima, por: appUser, proximo, agora: now,
        });
        acao = built.marcado ? 'marcarTrancamento' : 'trancar';
        motivo = [reason, obs.trim() || null, acima ? `Acima do limite de trancamento: ${motivoAcima.trim()}` : null].filter(Boolean).join(' · ') || null;
      } else if (mudar) {
        built = montarVoltaMudada({ contrato: contract, lead, plano, titulos: titulos || [], ajustarParcelas: podeAdiar, motivoAcima, proximo, agora: now });
        acao = 'mudarVolta';
        motivo = acima ? `Acima do limite de trancamento: ${motivoAcima.trim()}` : null;
      } else if (action === 'desfazer') {
        built = montarDesfazer({ contrato: contract, lead, motivo: motivoDesfazer, role, titulos: titulos || [], agora: now, proximo });
        acao = 'desfazerTrancamento';
        motivo = motivoDesfazer.trim();
      } else {
        built = montarDesmarcar({ contrato: contract, lead, titulos: titulos || [], agora: now, proximo });
        acao = 'desmarcarTrancamento';
        motivo = null;
      }
      await commitContractPatch({
        db, lead, appUser,
        contractId: contract ? contract.id : lead?.currentContractId,
        contractPatch: built.contractPatch,
        leadPatch: built.leadPatch,
        interactionText: built.interactionText,
        linkedContractId: built.nextId,
        linkedContractPatch: built.nextPatch,
        titulosAdiados: built.titulosAdiados,
        registro: { acao, contract: contract || null, motivo, parcelas: titulos || [], linkedContract: built.nextPatch ? proximo : null },
      });
      toast.success(
        trancar ? (built.marcado ? 'Trancamento marcado.' : 'Contrato trancado.')
          : mudar ? 'Volta mudada.' : action === 'desfazer' ? 'Trancamento desfeito.' : 'Trancamento desmarcado.'
      );
      onDone && onDone();
    } catch (e) {
      console.error('Erro no trancamento:', e?.code || e?.message || 'erro');
      setErro('Não foi possível salvar. Tente de novo.');
    } finally {
      setSubmitting(false);
    }
  };

  const atalhos = comLimiteDeDias && restante > 0
    ? [7, 15, 30, 60].filter((n) => n < restante).slice(-3).concat([restante])
    : [15, 30, 60];
  const diasAgora = plano?.dias ?? null;
  const voltaPrimeiroDia = somarDias(trancaDia && trancaDia > hojeDia ? trancaDia : hojeDia, 1);
  const nome = lead?.name || 'Cliente';
  const sub = action === 'desfazer'
    ? `${nome}, ${planName}, trancado desde ${ddmmaaaa(diaDoInstante(contract?.pausedAt))}`
    : `${nome}, ${planName}${fimDia ? `, até ${ddmmaaaa(fimDia)}` : ''}`;
  const faixa = action === 'desmarcar' ? faixaDoMarcado(contract) : null;
  const casca = {
    titulo: plano?.marcado ? 'Marcar trancamento' : cfg.titulo,
    sub, assunto: cfg.assunto, Icone: cfg.Icone, acima: true,
    botao: plano?.marcado ? 'Marcar' : cfg.botao,
    onConfirmar: gravar, falta, salvando: submitting, salvandoTexto: cfg.gravando, erro,
    onVoltar: fechar, onFechar: fechar,
  };

  if (plano?.vencidas?.length) {
    return (
      <BarradoPelaParcela
        titulo={cfg.titulo} sub={sub} Icone={cfg.Icone} aviso={plano.problema} vencidas={plano.vencidas}
        db={db} lead={lead} appUser={appUser} titulos={titulos} onFechar={fechar}
      />
    );
  }

  if (action === 'desfazer') {
    return (
      <JanelaDaFicha {...casca}>
        <Muda nome="Fica como se não tivesse trancado">{preview}</Muda>
        <div data-falta={falta ? true : undefined}>
          <CampoDaJanela
            id="tranca-desfazer-motivo"
            nome="Por que desfazer?"
            nota="Use quando o trancamento foi lançado por engano. Para o cliente que voltou, use o Reativar."
            value={motivoDesfazer}
            onChange={(e) => setMotivoDesfazer(e.target.value)}
            placeholder="Lançado no contrato errado, por exemplo"
            maxLength={200}
          />
        </div>
      </JanelaDaFicha>
    );
  }

  if (action === 'desmarcar') {
    return (
      <JanelaDaFicha {...casca}>
        {faixa && <p className="px-1 text-[15px] leading-[22px]">{faixa.texto}</p>}
        <Muda nome="O contrato segue ativo">{preview}</Muda>
      </JanelaDaFicha>
    );
  }

  if (semSaida) {
    return (
      <JanelaDaFicha {...casca} botao={null}>
        <Aviso>{jaUsou || plano.problema}</Aviso>
      </JanelaDaFicha>
    );
  }

  const avisoTexto = semDiaDaVolta ? jaUsou : plano?.problema;
  const limite = regra ? limiteTexto(regra) : null;
  const usados = comLimiteDeDias ? regra.maxDias - (restante ?? 0) : 0;
  const notaDoLimite = [
    comLimiteDeDias && usados > 0 ? `Já usou ${plural(usados, 'dia', 'dias')}.` : null,
    trancar && !plano.problema && (restante != null || plano.vezesRestantes != null) ? depoisTexto(plano) : null,
  ].filter(Boolean).join(' ');

  return (
    <JanelaDaFicha {...casca}>
      <Segmento
        nome="Volta"
        valor={voltaTipo}
        onMudar={setVoltaTipo}
        itens={[[VOLTA.DATA, 'Com dia para voltar'], [VOLTA.LIMITE, 'Sem dia marcado']]}
      />

      <div className="flex flex-col gap-3">
        <Grupo falta={semDiaDaVolta}>
          {trancar && (
            <Linha nome="Tranca em">
              <DiaDaJanela id="tranca-dia" nome="Tranca em" valor={trancaDia || ''} hoje={hojeDia} onMudar={setTrancaDia} />
            </Linha>
          )}
          {voltaTipo === VOLTA.DATA ? (
            <Linha nome="Volta em" nota={diasAgora != null ? plural(diasAgora, 'dia parado', 'dias parado') : null}>
              <DiaDaJanela id="volta-dia" nome="Volta em" valor={voltaDia || ''} hoje={hojeDia} min={voltaPrimeiroDia || undefined} onMudar={setVoltaDia} />
            </Linha>
          ) : (
            <Linha
              nome={plano?.voltaDia ? `Volta sozinho em ${ddmmaaaa(plano.voltaDia)}` : 'Fica trancado até alguém reativar'}
              nota={plano?.voltaDia ? `Quando acabam os ${plural(plano.dias, 'dia', 'dias')} que restam` : null}
            />
          )}
        </Grupo>
        {voltaTipo === VOLTA.DATA && trancaDia && (
          <Pilulas
            nome="Dias parado"
            valor={atalhos.find((n) => somarDias(trancaDia, n) === voltaDia) ?? null}
            onMudar={(n) => setVoltaDia(somarDias(trancaDia, n))}
            itens={atalhos.map((n, i) => [n, comLimiteDeDias && restante > 0 && i === atalhos.length - 1 ? `Até o limite (${plural(n, 'dia', 'dias')})` : plural(n, 'dia', 'dias')])}
          />
        )}
        {limite && (
          <div className="px-1 text-[14px] leading-5 text-muted-foreground">
            <p className="flex flex-wrap justify-between gap-x-3">
              <span>{limite}</span>
              {trancar && regra.maxVezes != null && (plano.vezesUsadas || 0) < regra.maxVezes && <span>{`${(plano.vezesUsadas || 0) + 1}ª vez de ${regra.maxVezes}`}</span>}
            </p>
            {notaDoLimite && <p>{notaDoLimite}</p>}
          </div>
        )}
      </div>

      {avisoTexto && !lendo && <Aviso>{avisoTexto}</Aviso>}
      {pedeMotivoAcima && (
        <div data-falta={plano?.liberavel || undefined}>
          <CampoDaJanela
            id="tranca-motivo-acima"
            nome="Por que passar do limite?"
            nota="Fica na linha do tempo da ficha, com o seu nome."
            value={motivoAcima}
            onChange={(e) => setMotivoAcima(e.target.value)}
            maxLength={200}
          />
        </div>
      )}

      {trancar && (
        <section data-falta={!reason || undefined}>
          <h4 className="px-1 pb-2 text-[14px] font-semibold">Por que vai parar?</h4>
          <Pilulas nome="Motivo" valor={reason} onMudar={setReason} itens={CONTRACT_PAUSE_REASONS.map((r) => [r, r])} />
        </section>
      )}

      {parcelas.length > 0 && !plano?.problema && (
        <Grupo>
          <Chave
            nome={diasAgora ? `Adiar as parcelas em aberto em ${plural(diasAgora, 'dia', 'dias')}` : 'Adiar as parcelas em aberto até a volta'}
            nota={!adiar ? 'Os vencimentos ficam como estão.'
              : diasAgora ? `${plural(parcelas.length, 'parcela', 'parcelas')}. A de ${ddmm(parcelas[0].vencimento)} passa para ${ddmm(somarDias(parcelas[0].vencimento, diasAgora))}.`
                : `${plural(parcelas.length, 'parcela', 'parcelas')}. Andam pelos dias parado, quando reativar.`}
            ligada={adiar}
            onMudar={setAdiar}
          />
        </Grupo>
      )}

      {preview && (
        <Muda
          nome={plano.fimNovoDia ? 'O contrato termina em' : 'O que acontece'}
          de={plano.fimNovoDia && fimDia !== plano.fimNovoDia ? ddmmaaaa(fimDia) : null}
          para={plano.fimNovoDia ? ddmmaaaa(plano.fimNovoDia) : null}
        >{preview}</Muda>
      )}

      {trancar && <CampoDaJanela id="tranca-obs" nome="Observação, se quiser" value={obs} onChange={(e) => setObs(e.target.value)} maxLength={200} />}
    </JanelaDaFicha>
  );
}

// "Depois deste, restam 40 dias e 1 vez de trancamento."
function depoisTexto(plano) {
  const dias = plano.diasRestantes == null || plano.dias == null ? null : Math.max(0, plano.diasRestantes - plano.dias);
  const vezes = plano.vezesRestantes == null ? null : Math.max(0, plano.vezesRestantes - 1);
  if (plano.voltaTipo === VOLTA.LIMITE && plano.diasRestantes != null) {
    return `Este trancamento pode usar os ${plural(plano.diasRestantes, 'dia', 'dias')} que restam.${vezes === 0 ? ' É a última vez.' : ''}`;
  }
  const partes = [];
  if (dias != null) partes.push(plural(dias, 'dia', 'dias'));
  if (vezes != null) partes.push(vezes === 0 ? 'nenhuma vez' : plural(vezes, 'vez', 'vezes'));
  if (!partes.length) return '';
  return `Depois deste, ${(dias ?? vezes) === 1 ? 'resta' : 'restam'} ${partes.join(' e ')} de trancamento.`;
}

export { TrancamentoModal };
