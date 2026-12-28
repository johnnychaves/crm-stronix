// O texto de um modelo como o aluno vai ler: página branca, letra de
// documento. Sem `valores`, os campos aparecem como etiquetas; com eles, o
// valor (o que falta sai em vermelho, para a pessoa ver o que pedir na venda).
import { cn } from '../../../lib/utils.js';
import { BLOCOS_DO_DOCUMENTO, ETIQUETA_DO_CAMPO, FONTE_DO_DOCUMENTO, PAGINA } from './documentoEstilo.js';
import { faltaTexto, nomeDoCampo } from '../../../lib/contratoModelos/campos.js';

function Peca({ p, valores }) {
  let no;
  if (p.k) {
    const v = valores ? valores[p.k] : undefined;
    if (v === undefined) no = <span className={ETIQUETA_DO_CAMPO}>{nomeDoCampo(p.k)}</span>;
    else if (v === null) no = <span className="rounded bg-grave/10 px-1 font-semibold text-grave-texto">{faltaTexto(p.k)}</span>;
    else no = <span className="bg-atencao/10 underline decoration-amber-400 decoration-2 underline-offset-2">{v}</span>;
  } else {
    no = p.x;
  }
  if (p.u) no = <u>{no}</u>;
  if (p.i) no = <em>{no}</em>;
  if (p.b) no = <strong>{no}</strong>;
  return no;
}

const alinhar = (a) => (a ? { textAlign: a } : undefined);

function Linha({ b, valores }) {
  const filhos = b.c.length ? b.c.map((p, i) => <Peca key={i} p={p} valores={valores} />) : <br />;
  if (b.t === 'h1') return <h1 style={alinhar(b.a)}>{filhos}</h1>;
  if (b.t === 'h2') return <h2 style={alinhar(b.a)}>{filhos}</h2>;
  if (b.t === 'li' || b.t === 'ol') return <li style={alinhar(b.a)}>{filhos}</li>;
  return <p style={alinhar(b.a)}>{filhos}</p>;
}

// Junta os itens de lista seguidos numa lista só, como o editor desenha.
function agrupar(blocos) {
  const out = [];
  for (const b of blocos) {
    const lista = b.t === 'li' ? 'ul' : b.t === 'ol' ? 'ol' : null;
    const ultimo = out[out.length - 1];
    if (lista && ultimo?.lista === lista) ultimo.itens.push(b);
    else if (lista) out.push({ lista, itens: [b] });
    else out.push({ bloco: b });
  }
  return out;
}

export function DocumentoContrato({ blocos, valores = null, className = '' }) {
  const grupos = agrupar(blocos || []);
  return (
    <div className={cn(PAGINA, className)} style={FONTE_DO_DOCUMENTO}>
      <div className={BLOCOS_DO_DOCUMENTO}>
        {grupos.length === 0 && <p className="text-muted-foreground">O modelo ainda está sem texto.</p>}
        {grupos.map((g, i) => {
          if (g.bloco) return <Linha key={i} b={g.bloco} valores={valores} />;
          const Tag = g.lista;
          return <Tag key={i}>{g.itens.map((b, j) => <Linha key={j} b={b} valores={valores} />)}</Tag>;
        })}
      </div>
    </div>
  );
}
