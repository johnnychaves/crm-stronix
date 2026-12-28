// As regras da aba Financeiro da ficha, que o Stronilead (FinanceiroTab) e a
// STRONIX Gestão (FinanceiroDaFicha) usam: o que a pessoa pode fazer, a janela
// aberta, as notas fiscais, o STRONIX Fit e a volta do foco. As janelas ficam
// em components/profile/financeiro/JanelasDoFinanceiro.jsx.
//
// `titulos` é null enquanto carrega e na falha. `contratos` são os contratos do
// lead (leadContracts), de onde saem o plano, o valor, a data da venda e o
// limite do cartão. Sem `db`, a aba fica só de leitura. O relógio anda por
// minuto, para a parcela virar vencida com o dia; `agora` só para teste.
// `ativo` é o portão de ociosidade, para a leitura das notas.
import { useRef, useState } from 'react';
import { acoesDoFinanceiro, veQuemAssinaOFit } from '../lib/financeiro/permissoes.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { assinaturaDoAluno } from '../lib/financeiro/fit.js';
import { nomeDaLinha } from '../lib/financeiro/abaDaFicha.js';
import { payLigado } from '../lib/pay/link.js';
import { donoFiltro } from '../lib/acesso.js';
import { notasDoTitulo, temNotaFiscal } from '../lib/notaFiscalMes.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useAcoesDaNota } from './useAcoesDaNota.js';
import { useFitDaAcademia } from './useFitDaAcademia.js';
import { useMinuteClock } from './useMinuteClock.js';
import { useNotasDoLead } from './useNotas.js';

export function useFinanceiroDaFicha({ titulos, contratos, db = null, lead = null, appUser = null, ativo = true, agora: agoraFixo = null }) {
  const relogio = useMinuteClock();
  const agora = agoraFixo || relogio;
  // A ação aberta: { tipo: 'receber' | 'ver' | 'cancelar' | 'trocar' | 'renegociar' | 'link' | 'nova', id }.
  const [acao, setAcao] = useState(null);
  const configFinanceiro = useGeneralConfig()?.financeiro;
  const celulas = useRef(new Map());
  const novaRef = useRef(null);
  const comNotas = temNotaFiscal(configFinanceiro?.notaFiscal);
  const { notas: notasLidas } = useNotasDoLead({ db, leadId: lead?.id ?? null, dono: donoFiltro(appUser, 'financeiro'), active: ativo && comNotas });
  const daNota = useAcoesDaNota();
  // Quem assina o STRONIX Fit, só para o gestor. A falha não aparece aqui: as
  // mensalidades já pagas vêm das parcelas e continuam na tela.
  const { fit } = useFitDaAcademia({ active: ativo && veQuemAssinaOFit(appUser) });

  const pode = acoesDoFinanceiro(appUser);
  const comAcoes = Boolean(db && lead);
  // Uma nota pode cobrir várias parcelas do mesmo recebimento: um aviso só.
  const naoSairam = [];
  if (comNotas) {
    for (const t of (titulos || []).filter((x) => x.status === 'pago')) {
      const nota = notasDoTitulo(notasLidas, t.id).find((n) => n.status === 'erro');
      if (nota && !naoSairam.some((x) => x.nota.id === nota.id)) naoSairam.push({ nome: nomeDaLinha(t), nota });
    }
  }

  return {
    titulos, contratos, db, lead, appUser, agora, configFinanceiro, pode, comAcoes, acao, novaRef, daNota, naoSairam,
    hoje: hojeEmBrasilia(agora),
    // O link para pagar (STRONIX Pay) é de quem recebe, só com o Pay ligado.
    podeLink: comAcoes && pode.receber && payLigado(appUser),
    contratoDe: (id) => (contratos || []).find((c) => c.id === id) || null,
    abrir: (tipo, id = null) => setAcao({ tipo, id }),
    registrar: (id) => (el) => { if (el) celulas.current.set(id, el); else celulas.current.delete(id); },
    // O pop-up não tem gatilho próprio: fechado, o foco volta à célula de ação da
    // linha (ou ao Nova cobrança), que continua na tela quando o botão dela troca.
    fechar: () => {
      const id = acao?.id;
      setAcao(null);
      setTimeout(() => (id ? celulas.current.get(id) : novaRef.current)?.focus(), 0);
    },
    notas: comNotas ? notasLidas || [] : null,
    abrirPdf: (n) => daNota.agir('pdf', n),
    fit: { assinatura: assinaturaDoAluno(fit?.assinantes, lead?.id), casa: fit?.casa },
  };
}
