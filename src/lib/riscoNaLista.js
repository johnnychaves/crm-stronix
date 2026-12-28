// O risco de abandono numa lista de clientes da Gestão, nas três cores que o
// Johnny pediu (27/12/2026): vermelho é grave, amarelo pede atenção e verde é
// baixo. A conta diária só grava o Alto e o Médio (faltosos/risco.js); o "Sem
// vir" e o Baixo saem daqui, na leitura, do resumo da presença do lead. Sem
// leitura da catraca não há cor: a tela não diz que está tudo bem sem saber.
// Puro (riscoNaLista.test.js).
import { CONTRACT_STATUS } from './contracts.js';
import { dataCurta, diasEntre, diaValido, somarDias } from './faltosos/dias.js';
import { medidoTexto, motivoNaTela } from './faltosos/risco.js';
import { resumoDaPresenca } from './presencaResumo.js';

// A partir do oitavo dia, como no relatório Sem vir.
export const DIAS_SEM_VIR = 7;

// Os ids vão no endereço (`risco`, em screenParams.js).
export const NOME_DO_RISCO = Object.freeze({ sem_vir: 'Sem vir', alto: 'Alto', medio: 'Médio', baixo: 'Baixo' });

// A conta da catraca parada: sem passagem nenhuma chegando, os dias sem vir
// sobem para todo mundo e a lista inteira ficaria vermelha. O servidor para de
// contar quando a catraca fica 2 dias sem sinal (_faltososDiario.js); aqui, com a
// última conta há mais de 2 dias, sai a frase que explica por que não há risco.
export function catracaParada(faltosos, hojeDia) {
  const ultima = faltosos?.ultimaContaCatraca;
  if (!ultima || !(diasEntre(ultima, hojeDia) > 2)) return null;
  return `O risco não aparece porque a leitura da catraca parou. Última conta em ${dataCurta(ultima, hojeDia)}.`;
}

// As mesmas 6 semanas da conta diária: 7 dias cada, da mais antiga à atual, que
// termina ontem.
function semanasDe(lead, hojeDia) {
  const dias = [...new Set((lead.presenca?.dias || []).filter(diaValido))];
  return [6, 5, 4, 3, 2, 1].map((k) => {
    const [de, ate] = [somarDias(hojeDia, -7 * k), somarDias(hojeDia, -7 * k + 6)];
    return dias.filter((d) => d >= de && d <= ate).length;
  });
}

const vezes = (n) => `${n} ${n === 1 ? 'vez' : 'vezes'}`;

// null quando não há o que dizer: contrato que não está valendo, ou aluno sem
// nenhuma passagem na catraca e sem risco gravado.
export function riscoNaLista(lead, situacao, hojeDia) {
  if (situacao !== CONTRACT_STATUS.ATIVO && situacao !== CONTRACT_STATUS.A_VENCER) return null;
  const presenca = resumoDaPresenca(lead, hojeDia);
  const gravado = lead.risco?.nivel === 'alto' || lead.risco?.nivel === 'medio' ? lead.risco : null;
  const monta = (id, detalhe, motivo) => ({ id, nome: NOME_DO_RISCO[id], detalhe, motivo, semanas: semanasDe(lead, hojeDia) });

  // Vem antes do risco gravado de manhã: quem sumiu há dias já não é de quem "ainda vem".
  if (presenca && presenca.diasSemVir > DIAS_SEM_VIR) {
    return monta('sem_vir', `há ${presenca.diasSemVir} dias`, `Última presença: ${presenca.longo.toLowerCase()}.`);
  }
  if (gravado) {
    const detalhe = gravado.tipo === 'novo' ? 'Aluno novo' : gravado.queda > 0 ? `Caiu ${gravado.queda}%` : null;
    const medido = medidoTexto(gravado.calculadoEm, hojeDia);
    const motivo = [motivoNaTela(gravado, lead.clienteSince, hojeDia), medido && `${medido}.`].filter(Boolean).join(' ');
    return { ...monta(gravado.nivel, detalhe, motivo), ...(gravado.semanas?.length === 6 && { semanas: gravado.semanas }) };
  }
  if (!presenca) return null;
  return monta('baixo', null, `Veio ${vezes(presenca.vezes30)} nos últimos 30 dias.`);
}
