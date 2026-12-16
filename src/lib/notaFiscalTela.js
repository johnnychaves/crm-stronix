// Os textos de exemplo e o lembrete do painel da nota fiscal (Configurações →
// Financeiro, NotaFiscalPainel). Fora do componente por causa do Fast Refresh,
// e fora de src/lib/notaFiscal/ porque usa o format.js.
import { fmtBRL } from './format.js';
import { FORMAS_DA_NOTA, modoDaForma } from './notaFiscal/config.js';
import { camposDaDescricao, descricaoDaNota, partesDoRecebimento } from './notaFiscal/notas.js';

const brl = (c) => fmtBRL(c / 100);
const ddmmaaaa = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// O lembrete quando alguma forma não emite: a obrigação da nota de serviço
// não depende da forma de pagamento, e quem decide é a academia com o contador.
export function avisoDasFormas(cfg) {
  const nao = FORMAS_DA_NOTA.filter((f) => modoDaForma(cfg, f) === 'nao');
  if (!nao.length) return '';
  const lista = nao.length === 1 ? nao[0] : `${nao.slice(0, -1).join(', ')} e ${nao[nao.length - 1]}`;
  return `Sem nota pelo sistema em: ${lista}. A nota de serviço é exigida em qualquer forma de pagamento; confirme com o contador como fica a emissão nessas formas.`;
}

// Um recebimento de exemplo para mostrar o texto da nota.
const COMPROVANTE_EXEMPLO = {
  plano: 'Plano Anual',
  aluno: 'Ana Souza',
  itens: [{ rotulo: '4/10', vencimento: '2027-01-05' }],
};

export function exemploDoTexto(modelo) {
  return descricaoDaNota(modelo, camposDaDescricao({ comprovante: COMPROVANTE_EXEMPLO, parte: 2, partes: 10 }));
}

// "R$ 1.200,00 em 10x no cartão, recebido hoje, vira 10 notas de R$ 120,00..."
export function exemploDoRepasse(repasse, hoje) {
  const partes = partesDoRecebimento({ valorCentavos: 120000, forma: 'Cartão de crédito', vezesCartao: 10, data: hoje, repasse });
  if (!partes.length) return '';
  const ultima = partes[partes.length - 1];
  return `Exemplo: um plano de ${brl(120000)} em 10x no cartão, recebido hoje, vira 10 notas de ${brl(partes[0].valorCentavos)}. A primeira sai em ${ddmmaaaa(partes[0].emitirEm)} e a última em ${ddmmaaaa(ultima.emitirEm)}. Sábado e domingo passam para a segunda.`;
}
