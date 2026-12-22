import { Fragment, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { fmtBRL } from '../../lib/format.js';
import { formaTexto, nomeDoItem } from '../../lib/financeiro/comprovante.js';
import './comprovante.css';

// A página PÚBLICA do comprovante do recebimento (/c/<academia>/<id>,
// Financeiro C, PR 2), aberta pelo link que a recepção manda no WhatsApp, sem
// login. Desenho A do mockup 2026-12-01-financeiro-c-comprovante.html (o
// recibo claro, que imprime em A4) e, pelo botão "Cupom 80 mm", o desenho C (o
// cupom da impressora térmica). Quem decide o que aparece é o servidor
// (api/_comprovantePublico.js): a página só desenha. O título da aba não leva
// o nome do aluno, porque o histórico do navegador da recepção guarda o título.
const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const numero = (centavos) => ((Number(centavos) || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ddmmaaaa = (iso) => (iso ? String(iso).split('-').reverse().join('/') : '');
const FOLHA = { a4: '@page { size: A4; margin: 16mm; }', cupom: '@page { size: 80mm auto; margin: 3mm; }' };

async function chamar(body) {
  const r = await fetch('/api/tenant-resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, ...dados };
}

function Cancelado({ c }) {
  if (c.status !== 'cancelado') return null;
  return <p className="cpv-cancelado" role="status">{c.canceladoEm ? `Este comprovante foi cancelado em ${ddmmaaaa(c.canceladoEm)}.` : 'Este comprovante foi cancelado.'}</p>;
}

// O total do cancelado vai riscado: o pagamento foi desfeito.
const Total = ({ c }) => (c.status === 'cancelado' ? <del>{brl(c.totalCentavos)}</del> : brl(c.totalCentavos));

// A nota fiscal do recebimento. Com uma só, o número, o código e o botão de
// baixar embaixo; com várias (o cartão de crédito, uma por repasse), a lista
// dos números, cada um com o próprio link.
function NotasDoRecibo({ notas }) {
  if (!notas.length) return null;
  if (notas.length === 1) {
    return (
      <>
        <div><dt>Nota fiscal</dt><dd className="num">NFS-e nº {notas[0].numero}</dd></div>
        {notas[0].verificacao && <div><dt>Código de verificação</dt><dd className="num cpv-codigo">{notas[0].verificacao}</dd></div>}
      </>
    );
  }
  return (
    <div className="cpv-notas">
      <dt>Notas fiscais (NFS-e)</dt>
      <dd className="num">
        {notas.map((n) => (
          n.pdf
            ? <a key={n.numero} href={n.pdf} target="_blank" rel="noopener noreferrer">nº {n.numero}</a>
            : <span key={n.numero}>nº {n.numero}</span>
        ))}
      </dd>
    </div>
  );
}

function Recibo({ info }) {
  const c = info.comprovante;
  const cancelado = c.status === 'cancelado';
  return (
    <article className="cpv-recibo">
      <header className="cpv-topo">
        <div className="cpv-logo">{info.logoUrl ? <img src={info.logoUrl} alt={info.academia} /> : <b>{info.academia}</b>}</div>
        <div className="cpv-cod">Comprovante<b>{c.codigo}</b></div>
      </header>
      <Cancelado c={c} />
      <h1>{cancelado ? 'Pagamento desfeito' : 'Pagamento recebido'}</h1>
      <p className="cpv-quem">{[c.aluno, c.plano].filter(Boolean).join(' · ')}</p>
      <div className="cpv-linhas">
        {c.itens.map((i, n) => (
          <Fragment key={n}>
            <div className="ln">
              <span>
                {nomeDoItem(i, c.comContrato)}
                {i.vencimento && <small>{`${i.vencimento <= c.data ? 'venceu' : 'vence'} em ${ddmmaaaa(i.vencimento)}`}</small>}
              </span>
              <b className="num">{brl(i.valorCentavos)}</b>
            </div>
            {i.multaCentavos > 0 && <div className="ln ac"><span>Multa</span><b className="num">{brl(i.multaCentavos)}</b></div>}
            {i.jurosCentavos > 0 && <div className="ln ac"><span>Juros</span><b className="num">{brl(i.jurosCentavos)}</b></div>}
          </Fragment>
        ))}
        {c.dispensado && <div className="ln"><span>Multa e juros dispensados</span></div>}
      </div>
      <div className="cpv-total"><span>{cancelado ? 'Total' : 'Total pago'}</span><b className="num"><Total c={c} /></b></div>
      <dl className="cpv-meta">
        <div><dt>Forma</dt><dd>{formaTexto(c)}</dd></div>
        <div><dt>Data</dt><dd>{ddmmaaaa(c.data)}</dd></div>
        {c.autorizacao && <div><dt>Autorização</dt><dd className="num">{c.autorizacao}</dd></div>}
        {c.nsu && <div><dt>NSU</dt><dd className="num">{c.nsu}</dd></div>}
        {c.recebidoPorNome && <div><dt>Recebido por</dt><dd>{c.recebidoPorNome}</dd></div>}
        {info.local && <div><dt>Academia</dt><dd>{info.local}</dd></div>}
        <NotasDoRecibo notas={c.notas || []} />
      </dl>
    </article>
  );
}

function Cupom({ info }) {
  const c = info.comprovante;
  return (
    <article className="cpv-cupom">
      <p className="c t">{info.academia}</p>
      {info.local && <p className="c">{info.local}</p>}
      <hr />
      <p className="c t">COMPROVANTE DE PAGAMENTO</p>
      <p className="c">{c.codigo}</p>
      <Cancelado c={c} />
      <hr />
      <p>Aluno: {c.aluno}</p>
      {c.plano && <p>Plano: {c.plano}</p>}
      <hr />
      {c.itens.map((i, n) => (
        <Fragment key={n}>
          <p className="l"><span>{nomeDoItem(i, c.comContrato)}</span><span>{numero(i.valorCentavos)}</span></p>
          {i.multaCentavos > 0 && <p className="l"><span>Multa</span><span>{numero(i.multaCentavos)}</span></p>}
          {i.jurosCentavos > 0 && <p className="l"><span>Juros</span><span>{numero(i.jurosCentavos)}</span></p>}
        </Fragment>
      ))}
      {c.dispensado && <p>Multa e juros dispensados</p>}
      <hr />
      <p className="l g"><span>TOTAL</span><span><Total c={c} /></span></p>
      <p className="l"><span>{formaTexto(c)}</span><span>{ddmmaaaa(c.data)}</span></p>
      {(c.autorizacao || c.nsu) && (
        <p className="l"><span>{c.autorizacao ? `AUT ${c.autorizacao}` : ''}</span><span>{c.nsu ? `NSU ${c.nsu}` : ''}</span></p>
      )}
      <hr />
      {c.recebidoPorNome && <p>Recebido por: {c.recebidoPorNome}</p>}
      <p className="c fim">Obrigado!</p>
    </article>
  );
}

export function ComprovanteScreen({ slug, id }) {
  const [info, setInfo] = useState(null);
  const [formato, setFormato] = useState('a4');

  useEffect(() => {
    let cancelado = false;
    chamar({ action: 'comprovante-info', slug, id })
      .then((r) => { if (!cancelado) setInfo(r.status === 200 ? r : { found: false, limite: r.status === 429, falhou: r.status !== 429 }); })
      .catch(() => { if (!cancelado) setInfo({ found: false, falhou: true }); });
    return () => { cancelado = true; };
  }, [slug, id]);

  // O comprovante leva o nome do aluno: nenhum buscador indexa a página.
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  useEffect(() => {
    document.title = info?.found ? `Comprovante · ${info.academia}` : 'Comprovante';
  }, [info]);

  if (!info) return <main className="cpv cpv-msg"><p role="status">Abrindo o comprovante…</p></main>;
  if (!info.found) {
    const [titulo, texto] = info.limite
      ? ['Muitas tentativas.', 'Aguarde um momento e abra o link de novo.']
      : info.falhou
        ? ['Não deu para abrir agora.', 'Tente de novo em instantes.']
        : ['Não encontramos este comprovante.', 'Confira o link com a recepção da academia.'];
    return <main className="cpv cpv-msg"><h1>{titulo}</h1><p>{texto}</p></main>;
  }

  // O botão do cupom troca a página e imprime na mesma hora: o flushSync põe o
  // cupom e a folha de 80 mm na tela antes de o navegador abrir a impressão.
  const imprimirCupom = () => {
    flushSync(() => setFormato('cupom'));
    window.print();
  };

  const notas = info.comprovante.notas || [];
  const pdfDaNota = notas.length === 1 ? notas[0].pdf : null;
  return (
    <main className="cpv" data-formato={formato}>
      <style>{FOLHA[formato]}</style>
      {formato === 'cupom' ? <Cupom info={info} /> : <Recibo info={info} />}
      <div className="cpv-acoes">
        {formato === 'cupom' ? (
          <>
            <button type="button" className="pri" onClick={() => window.print()}>Imprimir cupom</button>
            <button type="button" onClick={() => setFormato('a4')}>Ver o recibo</button>
          </>
        ) : (
          <>
            <button type="button" className="pri" onClick={() => window.print()}>Imprimir ou salvar PDF</button>
            <button type="button" onClick={imprimirCupom}>Cupom 80 mm</button>
            {pdfDaNota && <a href={pdfDaNota} target="_blank" rel="noopener noreferrer">Baixar a nota fiscal</a>}
          </>
        )}
      </div>
      <p className="cpv-pe">Comprovante gerado pelo Stronilead</p>
    </main>
  );
}
