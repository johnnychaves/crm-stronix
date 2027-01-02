import { useEffect, useId, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { formatCPF } from '../../lib/masks.js';
import { mascaraDeData, quandoAssinou, rotulosDaConferencia } from '../../lib/contratoModelos/assinatura.js';
import { DocumentoContrato } from '../settings/modelosContrato/DocumentoContrato.jsx';
import { QuadroDeAssinatura } from '../../components/assinatura/QuadroDeAssinatura.jsx';
import { Alert } from './IndicacaoPartes.jsx';
import { Abrindo, Linhas, PaginaClara, Recado } from './PorLinkPartes.jsx';
import { chamar } from '../../lib/chamarPorLink.js';
import { usePaginaReservada } from '../../hooks/usePaginaReservada.js';

// A página PÚBLICA do contrato para assinar (/assinar/<academia>/<id>; etapa 2
// dos modelos de contrato), aberta pelo link que chega por e-mail ou WhatsApp,
// sem login. Quem decide tudo é o servidor (api/_assinaturaPublica.js): a
// página pergunta o CPF e a data de nascimento, mostra o texto, recebe o
// desenho e mostra o registro. O CPF e a data ficam só na memória da página.
// O título da aba não leva nome, e nenhum buscador indexa a página.

// A folha do contrato, desenhada. Assinada, leva o rabisco e o selo.
function Folha({ assinado }) {
  return (
    <div className="ur-objeto" aria-hidden="true">
      <div className="ur-folha">
        <i /><i /><i /><i /><i /><i />
        <svg viewBox="0 0 82 34" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          {assinado
            ? <path d="M6 24C14 6 22 4 20 14S10 30 18 28 32 10 34 14 28 28 36 24 44 12 47 17 46 26 54 21 66 15 76 18" />
            : <path d="M6 28H76" strokeWidth="1.6" strokeDasharray="4 4" />}
        </svg>
      </div>
      {assinado && <span className="ur-selo"><Check /></span>}
    </div>
  );
}

function Conferir({ capa, onAberto }) {
  const [cpf, setCpf] = useState('');
  const [nasc, setNasc] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const id = useId();
  const rot = rotulosDaConferencia(capa.papel);
  const assinado = capa.situacao === 'assinado';

  const abrir = async (e) => {
    e.preventDefault();
    if (enviando) return;
    if (cpf.replace(/\D/g, '').length !== 11) { setErro('Digite o CPF com os 11 números.'); return; }
    if (nasc.length !== 10) { setErro('Digite a data no formato dia/mês/ano.'); return; }
    setErro('');
    setEnviando(true);
    try {
      const r = await chamar({ action: 'assinatura-abrir', slug: capa.slug, id: capa.id, cpf, nascimento: nasc });
      if (r.status === 200 && r.found && r.documento) { onAberto(r, { cpf, nascimento: nasc }); return; }
      if (r.status === 200 && !r.found) { setErro('Este link não vale mais. Peça um novo à academia.'); return; }
      setErro(r.message || 'Não deu para abrir agora. Tente de novo em instantes.');
    } catch {
      setErro('Não deu para abrir agora. Confira a internet e tente de novo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="ur-tela" onSubmit={abrir} noValidate>
      <div className="ur-corpo">
        <Folha assinado={assinado} />
        <h1 className="ur-pt">{assinado ? 'Este contrato já foi assinado.' : `Olá, ${capa.primeiroNome || 'tudo bem'}.`}</h1>
        <p className="ur-sub">
          {assinado
            ? 'Para ver o contrato e o registro da assinatura, confirme quem é você.'
            : capa.papel === 'responsavel'
              ? `A ${capa.academia} mandou o contrato de matrícula do aluno que você é responsável. Para abrir, confirme quem é você.`
              : `A ${capa.academia} mandou o seu contrato para assinar. Para abrir, confirme quem é você.`}
        </p>
        <div className="ur-conferir">
          <label htmlFor={`${id}-cpf`}>{rot.cpf}</label>
          <div className="ur-grupo">
            <div className="ur-campo">
              <input
                id={`${id}-cpf`} className="ur-input" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00"
                value={cpf} onChange={(e) => setCpf(formatCPF(e.target.value))} maxLength={14}
              />
            </div>
          </div>
          <label htmlFor={`${id}-nasc`}>{rot.nascimento}</label>
          <div className="ur-grupo">
            <div className="ur-campo">
              <input
                id={`${id}-nasc`} className="ur-input" inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa"
                value={nasc} onChange={(e) => setNasc(mascaraDeData(e.target.value))} maxLength={10}
              />
            </div>
          </div>
        </div>
        <p className="ur-hint">Os dados servem só para conferir que é você. A academia já tem o seu cadastro.</p>
      </div>
      <div className="ur-acao">
        {erro && <Alert>{erro}</Alert>}
        <button type="submit" className="ur-btn" aria-disabled={enviando || undefined}>
          {enviando ? 'Conferindo…' : assinado ? 'Ver o contrato' : 'Abrir o contrato'}
        </button>
      </div>
    </form>
  );
}

function Registro({ doc }) {
  const a = doc.assinatura;
  return (
    <section aria-labelledby="registro-titulo" className="ur-secao ur-registro">
      <h2 id="registro-titulo">Assinado eletronicamente</h2>
      <img src={a.desenho} alt={`Assinatura de ${a.nome}`} />
      <Linhas itens={[
        ['Quem assinou', a.nome],
        ['CPF', a.cpfFinal],
        ['Quando', `${quandoAssinou(a.em)} (horário de Brasília)`],
        ['Código do contrato', `${doc.codigo}${doc.versao ? ` · versão ${doc.versao}` : ''}`],
      ]} />
      <p className="ur-hint">
        Assinatura eletrônica com a conferência do CPF e da data de nascimento, guardada com a hora do servidor, o aparelho e o código de verificação do texto (MP 2.200-2/2001, art. 10, § 2º, e Lei 14.063/2020).
      </p>
    </section>
  );
}

function Assinar({ capa, doc, conferencia, onAssinado }) {
  const [concordo, setConcordo] = useState(false);
  const [desenho, setDesenho] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const id = useId();

  const assinar = async () => {
    if (enviando) return;
    if (!concordo) { setErro('Marque que leu e concorda com o contrato.'); return; }
    if (!desenho) { setErro('Desenhe a sua assinatura no quadro.'); return; }
    setErro('');
    setEnviando(true);
    try {
      const r = await chamar({
        action: 'assinatura-assinar', slug: capa.slug, id: capa.id, ...conferencia, desenho, concordo: true, hash: doc.hash,
      });
      if (r.status === 200 && r.documento?.assinatura) { onAssinado(r); return; }
      setErro(r.message || 'Não deu para assinar agora. Tente de novo em instantes.');
    } catch {
      setErro('Não deu para assinar agora. Confira a internet e tente de novo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section aria-labelledby={`${id}-t`} className="ur-secao ur-nao-imprime">
      <h2 id={`${id}-t`}>Assinar</h2>
      <div className="ur-grupo">
        <label className="ur-marcar">
          <input type="checkbox" checked={concordo} onChange={(e) => setConcordo(e.target.checked)} />
          <span>
            Li o contrato e concordo com ele
            {doc.papel === 'responsavel' && doc.nomeDoAluno ? `, como responsável por ${doc.nomeDoAluno}` : ''}.
          </span>
        </label>
      </div>
      <QuadroDeAssinatura onChange={setDesenho} desabilitado={enviando} />
      <p className="ur-hint">Ao assinar, guardamos o seu nome, o final do CPF, a hora, o aparelho e o desenho, junto com o código do texto que você leu.</p>
      <div className="ur-acao">
        {erro && <Alert>{erro}</Alert>}
        <button type="button" onClick={assinar} className="ur-btn" aria-disabled={enviando || undefined}>
          {enviando ? 'Assinando…' : 'Assinar o contrato'}
        </button>
      </div>
    </section>
  );
}

export function AssinarScreen({ slug, id }) {
  const [capa, setCapa] = useState(null);
  const [aberto, setAberto] = useState(null); // { doc, conferencia }
  const [acabouDeAssinar, setAcabouDeAssinar] = useState(false);
  const topo = useRef(null);

  useEffect(() => {
    let cancelado = false;
    chamar({ action: 'assinatura-info', slug, id })
      .then((r) => {
        if (cancelado) return;
        setCapa(r.status === 200 && r.found ? { ...r, slug, id } : { found: false, limite: r.status === 429, falhou: r.status >= 500 || r.status === 0 });
      })
      .catch(() => { if (!cancelado) setCapa({ found: false, falhou: true }); });
    return () => { cancelado = true; };
  }, [slug, id]);

  usePaginaReservada(capa?.found ? `Contrato · ${capa.academia}` : 'Contrato');

  const doc = aberto?.doc;
  useEffect(() => {
    if (!doc) return;
    window.scrollTo?.(0, 0);
    topo.current?.focus({ preventScroll: true });
  }, [doc, acabouDeAssinar]);

  if (!capa) return <PaginaClara><Abrindo>Abrindo o contrato…</Abrindo></PaginaClara>;
  if (!capa.found) {
    const [titulo, texto] = capa.limite
      ? ['Muitas tentativas.', 'Aguarde um pouco e abra o link de novo.']
      : capa.falhou
        ? ['Não deu para abrir agora.', 'Tente de novo em instantes.']
        : ['Não encontramos este contrato.', 'O link pode ter sido trocado por um mais novo. Use o último que a academia mandou.'];
    return <PaginaClara><Recado titulo={titulo} texto={texto} /></PaginaClara>;
  }
  if ((doc ?? capa).situacao === 'vencido') {
    return <PaginaClara info={capa}><Recado tituloRef={topo} titulo="O link passou do prazo." texto={`Peça um novo à ${capa.academia}.`} /></PaginaClara>;
  }
  if (!doc) {
    return (
      <PaginaClara info={capa}>
        <Conferir capa={capa} onAberto={(r, conferencia) => setAberto({ doc: r.documento, conferencia })} />
      </PaginaClara>
    );
  }

  const assinado = Boolean(doc.assinatura);
  return (
    <PaginaClara info={capa} larga>
      <div className={`ur-nao-imprime${assinado ? ' ur-meio' : ''}`} role={acabouDeAssinar ? 'status' : undefined}>
        {assinado && <Folha assinado />}
        <h1 className={`ur-pt${assinado ? '' : ' ur-solto'}`} ref={topo} tabIndex={-1}>
          {!assinado ? 'Leia o contrato até o fim' : acabouDeAssinar ? 'Pronto, contrato assinado.' : 'Contrato assinado.'}
        </h1>
        <p className="ur-sub">
          {assinado ? 'Você pode salvar uma cópia em PDF. A academia também fica com a cópia.' : 'A assinatura fica no final da página.'}
        </p>
        {assinado && <button type="button" className="ur-btn ur-curto" onClick={() => window.print()}>Salvar em PDF</button>}
      </div>
      <div className="ur-contrato"><DocumentoContrato blocos={doc.blocos} /></div>
      {assinado
        ? <Registro doc={doc} />
        : (
          <Assinar
            capa={capa} doc={doc} conferencia={aberto.conferencia}
            onAssinado={(r) => { setAberto((v) => ({ ...v, doc: r.documento })); setAcabouDeAssinar(true); }}
          />
        )}
      <p className="ur-pe">Contrato enviado pela {capa.academia} pelo STRONIX Gestão</p>
    </PaginaClara>
  );
}
