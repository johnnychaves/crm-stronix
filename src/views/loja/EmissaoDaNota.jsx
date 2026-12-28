// src/views/loja/EmissaoDaNota.jsx
// A chave que liga e desliga a emissão das notas e a linha de situação, na
// vitrine da Loja e na página da nota fiscal. Quem grava é o
// servidor (nota-ligar), que confere a chave do emissor antes; o `ligada` novo
// chega pela leitura ao vivo da configuração. Só o gestor tem a chave, e os
// dois lados pedem confirmação: ligar passa a emitir nota de verdade, e o que
// for recebido com a emissão desligada fica sem nota.
import { pedirNota } from '../../lib/notaFiscalApi.js';
import { situacaoDaEmissao } from '../../lib/notaFiscalTela.js';
import { cn } from '../../lib/utils.js';
import { ChaveDeLigar } from './ChaveDeLigar.jsx';

const TOM = { bom: 'text-tranquilo-texto', aviso: 'text-atencao-texto', neutro: 'text-muted-foreground' };

export function SituacaoDaNota({ cfg, emissor, className }) {
  const { tom, texto } = situacaoDaEmissao(cfg, emissor);
  return <p data-slot="situacao-nota" role="status" className={cn('text-[14px] leading-5', TOM[tom], className)}>{texto}</p>;
}

const TEXTO_LIGAR = {
  producao: 'A partir de hoje, cada recebimento gera uma nota de verdade na prefeitura, nas formas de pagamento marcadas como Automática. O que foi recebido antes de hoje continua sem nota.',
  ensaio: 'Em ensaio, só o recebimento do cliente de teste gera nota, e ela não vale para o fisco.',
};

export function ChaveDaEmissao({ cfg, emissor }) {
  const podeLigar = Boolean(situacaoDaEmissao(cfg, emissor).podeLigar);
  return (
    <ChaveDeLigar
      nome="Emitir nota fiscal ao receber" ligada={cfg.ligada} trava={!cfg.ligada && !podeLigar} falha={(e) => e?.message}
      gravar={(ligar) => pedirNota('nota-ligar', { ligar })}
      textos={{
        ligar: { titulo: 'Ligar a emissão de notas?', feito: 'Emissão de notas ligada.', frase: TEXTO_LIGAR[emissor?.ambiente === 'producao' ? 'producao' : 'ensaio'] },
        desligar: { titulo: 'Desligar a emissão de notas?', feito: 'Emissão de notas desligada.', frase: 'O que for recebido enquanto estiver desligada fica sem nota, e as notas agendadas do cartão esperam. As já emitidas não mudam.' },
      }}
    />
  );
}
