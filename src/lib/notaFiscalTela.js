// Os textos de exemplo e o lembrete do painel da nota fiscal (Configurações →
// Financeiro, NotaFiscalPainel). Fora do componente por causa do Fast Refresh,
// e fora de src/lib/notaFiscal/ porque usa o format.js.
import { fmtBRL } from './format.js';
import { faltaParaEmitir, FORMAS_DA_NOTA, modoDaForma } from './notaFiscal/config.js';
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

// A linha de situação do painel e o que a chave "Emitir nota fiscal" pode
// fazer. O emissor é a resposta do nota-situacao: null enquanto não chega, e
// { falhou: true } quando não deu para perguntar (no `npm run dev` não há api/).
export function situacaoDaEmissao(cfg, emissor) {
  const falta = faltaParaEmitir(cfg);
  const ensaio = emissor?.conectado && emissor.ambiente !== 'producao';
  if (cfg.ligada) {
    const desde = cfg.desde ? ` desde ${ddmmaaaa(cfg.desde)}` : '';
    if (ensaio) return { tom: 'aviso', texto: `Ligada em ensaio${desde}. Só o cliente de teste leva nota, e ela não vale para o fisco.` };
    if (emissor && !emissor.falhou && !emissor.conectado) return { tom: 'aviso', texto: `Ligada${desde}, mas o emissor de notas não está conectado. As notas esperam na fila.` };
    return { tom: 'bom', texto: `Ligada${desde}. A nota sai sozinha a cada recebimento.` };
  }
  if (falta.length) return { tom: 'aviso', texto: `Desligada. Falta preencher: ${falta.join(' e ')}. A emissão liga quando o emissor de notas estiver conectado.` };
  if (emissor?.conectado) return { tom: 'neutro', texto: ensaio ? 'Desligada. Os dados estão prontos para o ensaio, só com o cliente de teste.' : 'Desligada. Os dados estão prontos: é só ligar.', podeLigar: true };
  if (emissor?.falhou) return { tom: 'neutro', texto: 'Desligada. Não deu para conferir o emissor de notas agora. Recarregue a página.' };
  return { tom: 'neutro', texto: 'Desligada. Os dados estão prontos; a emissão liga quando o emissor de notas estiver conectado.' };
}
