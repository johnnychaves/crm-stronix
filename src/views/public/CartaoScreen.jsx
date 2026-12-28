import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronRight, CreditCard, QrCode, X } from 'lucide-react';
import { formatCPF } from '../../lib/masks.js';
import { fmtBRL } from '../../lib/format.js';
import { Alert } from './IndicacaoPartes.jsx';
import { Abrindo, Linhas, PaginaClara, Recado } from './PorLinkPartes.jsx';
import { chamar } from '../../lib/chamarPorLink.js';
import { usePaginaReservada } from '../../hooks/usePaginaReservada.js';

// A página PÚBLICA do cartão do plano recorrente (/cartao/<academia>/<id>,
// STRONIX Pay), aberta pelo link que a academia manda, sem login. Quem decide
// tudo é o servidor (api/_payRecorrencia.js). O número do cartão é digitado na
// página da Stripe, nunca aqui.

const reais = (c) => fmtBRL((c || 0) / 100);
const data = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const doCartao = (c) => (c?.final ? `${c.bandeira} final ${c.final}` : null);

// O cartão do aluno, desenhado: em branco no cadastro, com a bandeira e o final quando a
// academia já tem um. O selo diz se passou ou foi recusado.
function Cartao({ cartao, selo }) {
  return (
    <div className="ur-objeto" aria-hidden="true">
      <div className={`ur-plastico${cartao?.final ? '' : ' vazio'}`}>
        <i className="ur-chipe" />
        <span>•••• •••• •••• {cartao?.final || '••••'}</span>
        <b>{cartao?.final ? cartao.bandeira : 'Seu cartão'}</b>
      </div>
      {selo && <span className={`ur-selo${selo === 'recusado' ? ' grave' : ''}`}>{selo === 'recusado' ? <X /> : <Check />}</span>}
    </div>
  );
}

const Valor = ({ rotulo, centavos, porMes }) => (
  <div className="ur-valor">
    <p>{rotulo}</p>
    <b>{reais(centavos)}{porMes && <span> por mês</span>}</b>
  </div>
);

function Opcao({ Icone, titulo, texto, cheio, ...props }) {
  return (
    <button type="button" className={`ur-escolha${cheio ? ' cheia' : ''}`} {...props}>
      <Icone size={26} aria-hidden="true" />
      <span><b>{titulo}</b>{texto}</span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

function Formulario({ p, ids, ir, enviando, erro, setErro }) {
  const [concordo, setConcordo] = useState(false);
  const [outro, setOutro] = useState(false);
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const id = useId();
  const trocar = p.situacao !== 'cadastrar';

  const enviar = (e) => {
    e.preventDefault();
    if (!concordo) { setErro('Marque que autoriza a cobrança.'); return; }
    if (outro && (!nome.trim().includes(' ') || cpf.replace(/\D/g, '').length !== 11)) { setErro('Digite o nome completo e o CPF do dono do cartão.'); return; }
    ir({ action: 'cartao-comecar', ...ids, concordo: true, ...(outro ? { titular: { nome, cpf } } : {}) });
  };

  return (
    <form className="ur-tela" onSubmit={enviar} noValidate>
      <div className="ur-corpo">
        <Valor rotulo={p.plano} centavos={p.valorCentavos} porMes />
        <Linhas itens={[
          trocar && ['Cartão de hoje', doCartao(p.cartao)],
          [trocar ? 'Cobrança agora' : 'Primeira cobrança', p.agoraCentavos ? (trocar ? reais(p.agoraCentavos) : 'Hoje') : null],
          ['Depois', p.proxima ? `Todo dia ${p.dia}` : null],
          p.renova ? ['Renova sozinho em', data(p.renovaEm)] : ['Última cobrança', data(p.ultima)],
        ]} />
        <div className="ur-grupo">
          <label className="ur-marcar">
            <input type="checkbox" checked={concordo} onChange={(e) => { setConcordo(e.target.checked); setErro(''); }} />
            <span>{p.aceite}</span>
          </label>
          <label className="ur-marcar">
            <input type="checkbox" checked={outro} onChange={(e) => { setOutro(e.target.checked); setErro(''); }} />
            <span>O cartão é de outra pessoa</span>
          </label>
        </div>
        {outro && (
          <div className="ur-conferir">
            <label htmlFor={`${id}-n`}>Nome do dono do cartão</label>
            <div className="ur-grupo"><div className="ur-campo">
              <input id={`${id}-n`} className="ur-input" autoComplete="off" maxLength={80} placeholder="Nome completo" value={nome} onChange={(e) => setNome(e.target.value)} />
            </div></div>
            <label htmlFor={`${id}-c`}>CPF do dono do cartão</label>
            <div className="ur-grupo"><div className="ur-campo">
              <input id={`${id}-c`} className="ur-input" autoComplete="off" inputMode="numeric" maxLength={14} placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(formatCPF(e.target.value))} />
            </div></div>
          </div>
        )}
        <details className="ur-regras">
          <summary>Regras de cancelamento</summary>
          <ul>{p.regras.map((r) => <li key={r}>{r}</li>)}</ul>
        </details>
        <p className="ur-hint">O cartão é digitado na página da Stripe. A academia não vê o número.</p>
      </div>
      <div className="ur-acao">
        {erro && <Alert>{erro}</Alert>}
        <button type="submit" className="ur-btn" aria-disabled={enviando || undefined}>{enviando ? 'Abrindo…' : 'Continuar para o cartão'}</button>
      </div>
    </form>
  );
}

const FIM = {
  encerrado: ['Este plano não é mais cobrado no cartão.', 'Se tiver dúvida, fale com a academia.'],
  vencido: ['O link passou do prazo.', 'Peça um novo à academia.'],
  processando: ['Estamos conferindo a cobrança.', 'Abra este link de novo em alguns minutos.'],
};

export function CartaoScreen({ slug, id, voltou = false }) {
  const [p, setP] = useState(null);
  const [trocando, setTrocando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const titulo = useRef(null);

  useEffect(() => {
    let vivo = true;
    let relogio = null;
    // Quem volta da Stripe pode chegar antes da confirmação: pergunta de novo por
    // até 20 segundos.
    const ler = (vez) => chamar({ action: 'cartao-info', slug, id })
      .then((r) => {
        if (!vivo) return;
        const ok = r.status === 200 && r.found;
        if (ok && voltou && ['cadastrar', 'trocar', 'recusado'].includes(r.situacao) && vez < 8) {
          setP({ found: true, situacao: 'esperando', academia: r.academia, logoUrl: r.logoUrl, logoEscuroUrl: r.logoEscuroUrl, cor: r.cor });
          relogio = setTimeout(() => ler(vez + 1), 2500);
          return;
        }
        setP(ok ? r : { found: false, limite: r.status === 429, falhou: r.status >= 500 });
      })
      .catch(() => { if (vivo) setP({ found: false, falhou: true }); });
    ler(0);
    return () => { vivo = false; clearTimeout(relogio); };
  }, [slug, id, voltou]);

  usePaginaReservada(p?.found ? `Cartão do plano · ${p.academia}` : 'Cartão do plano');
  useEffect(() => { titulo.current?.focus(); }, [p?.situacao, trocando]);

  const ir = async (body) => {
    if (enviando) return;
    setErro('');
    setEnviando(true);
    try {
      const r = await chamar(body);
      if (r.status === 200 && typeof r.ir === 'string' && r.ir.startsWith('https://')) { window.location.assign(r.ir); return; }
      if (r.status === 200) { setP(r.found ? r : { found: false }); setTrocando(false); } else setErro(r.message || 'Não deu para abrir agora. Tente de novo em instantes.');
    } catch {
      setErro('Não deu para abrir agora. Confira a internet e tente de novo.');
    }
    setEnviando(false);
  };

  const recado = (t, texto) => <PaginaClara info={p}><Recado tituloRef={titulo} titulo={t} texto={texto} /></PaginaClara>;

  if (!p) return <PaginaClara><Abrindo>Abrindo…</Abrindo></PaginaClara>;
  if (!p.found) {
    if (p.limite) return recado('Muitas tentativas.', 'Aguarde um pouco e abra o link de novo.');
    if (p.falhou) return recado('Não deu para abrir agora.', 'Tente de novo em instantes.');
    return recado('Não encontramos este link.', 'Ele pode ter sido trocado por um mais novo. Use o último que a academia mandou.');
  }
  if (p.situacao === 'esperando') return <PaginaClara info={p}><Abrindo>Confirmando com o banco…</Abrindo></PaginaClara>;
  if (FIM[p.situacao]) return recado(...FIM[p.situacao]);

  if (p.situacao === 'pronto') {
    return (
      <PaginaClara info={p}>
        <div className="ur-tela">
          <div className="ur-corpo ur-ultimo">
            <Cartao cartao={p.cartao} selo="ok" />
            <div className="ur-meio">
              <h1 className="ur-pt" ref={titulo} tabIndex={-1}>{p.primeiroNome ? `Tudo certo, ${p.primeiroNome}` : 'Tudo certo'}</h1>
              <p className="ur-sub">{p.cobradoCentavos ? `A cobrança de ${reais(p.cobradoCentavos)} foi aprovada.` : 'O cartão novo já vale para as próximas cobranças.'}</p>
            </div>
            <Linhas itens={[
              ['Cartão', doCartao(p.cartao)],
              ['Próxima cobrança', data(p.proxima)],
              ['Última cobrança', p.renova ? null : data(p.ultima)],
            ]} />
            <p className="ur-foot ur-meio">Você já pode fechar esta página.</p>
          </div>
        </div>
      </PaginaClara>
    );
  }

  if (p.situacao === 'recusado' && !trocando) {
    return (
      <PaginaClara info={p}>
        <div className="ur-tela">
          <div className="ur-corpo ur-ultimo">
            <Cartao cartao={p.cartao} selo="recusado" />
            <h1 className="ur-pt" ref={titulo} tabIndex={-1}>Seu cartão não passou</h1>
            <p className="ur-sub">
              O banco recusou a cobrança de {data(p.recusada.dia).slice(0, 5)}{doCartao(p.cartao) ? ` no ${doCartao(p.cartao)}` : ''}.
            </p>
            <Valor rotulo={`${p.plano}, parcela ${p.recusada.rotulo}`} centavos={p.agoraCentavos} />
            <div className="ur-escolhas">
              <Opcao Icone={CreditCard} titulo="Trocar o cartão" texto="Paga agora e segue no cartão novo" cheio onClick={() => { setErro(''); setTrocando(true); }} />
              <Opcao Icone={QrCode} titulo="Pagar só este mês por Pix" texto="O cartão de hoje continua para os próximos" aria-disabled={enviando || undefined} onClick={() => ir({ action: 'cartao-pix', slug, id })} />
            </div>
            {erro && <Alert>{erro}</Alert>}
            {p.recusada.proximaEm && <p className="ur-hint">Se preferir não fazer nada, tentamos de novo no mesmo cartão em {data(p.recusada.proximaEm).slice(0, 5)}.</p>}
          </div>
        </div>
      </PaginaClara>
    );
  }
  return (
    <PaginaClara info={p}>
      <Cartao cartao={p.situacao === 'cadastrar' ? null : p.cartao} />
      <h1 className="ur-pt" ref={titulo} tabIndex={-1}>
        {p.situacao === 'cadastrar' ? `${p.primeiroNome ? `${p.primeiroNome}, cadastre` : 'Cadastre'} o cartão do seu plano` : 'Troque o cartão do seu plano'}
      </h1>
      <Formulario p={p} ids={{ slug, id }} ir={ir} enviando={enviando} erro={erro} setErro={setErro} />
    </PaginaClara>
  );
}
