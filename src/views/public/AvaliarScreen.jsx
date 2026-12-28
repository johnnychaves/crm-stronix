import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { chamar } from '../../lib/chamarPorLink.js';
import { accentVars, coresDaCena } from '../../lib/accentColor.js';
import { isValidCpf } from '../../lib/brazilLookups.js';
import { formaDaAcademia } from '../../lib/indicacaoPecas.js';
import { useFontesDaIndicacao } from '../../hooks/useFontesDaIndicacao.js';
import { Alert, Marca } from './IndicacaoPartes.jsx';
import { PecasDaIndicacao } from './PecasDaIndicacao.jsx';
import './avaliar.css';

// A página PÚBLICA da pesquisa de NPS dos alunos (/avaliar/<academia>/<código>,
// PR 5 do perfil do professor), aberta no celular, sem login, pelo link ou pelo
// QR code do professor. No padrão do link de indicação (Johnny, 28/12/2026): uma peça
// leva o nome de quem dá a aula, a outra enche com a nota, e no envio as duas se
// encaixam. Quem confere tudo é o servidor (api/_npsPublico.js), que também manda as
// perguntas já com o nome do professor e, por último, a da academia (Johnny, 22/12/2026).
const COMENTARIO_MAX = 500;
// O id da pergunta da academia, o mesmo do `ACADEMIA_ID` de lib/professor/pesquisas.js.
const ACADEMIA_ID = 'academia';
// Sem cor cadastrada, vale o laranja da STRONIX Gestão. Sem pesquisa, a peça é cinza.
const DA_GESTAO = '#EA5636';
const CINZA = '#3A3A3C';
const so = (v) => String(v || '').replace(/\D/g, '').slice(0, 11);
const mascara = (d) => d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2');
const palavra = (v) => (v === 0 ? 'Péssimo' : v <= 2 ? 'Muito ruim' : v <= 4 ? 'Ruim' : v <= 6 ? 'Mais ou menos' : v <= 8 ? 'Bom' : v === 9 ? 'Muito bom' : 'Excelente');

// A foto (quando o professor tem uma) e as modalidades, acima do título.
function Professor({ prof }) {
  const mods = (prof.modalidades || []).join(' e ');
  if (!prof.photoUrl && !mods) return null;
  return (
    <div className="ur-professor">
      {prof.photoUrl && <img src={prof.photoUrl} alt="" />}
      {mods && <span>{mods}</span>}
    </div>
  );
}

// O topo, igual ao do link de indicação: voltar, o logo e o passo.
function Topo({ info, onVoltar, voltar, conta }) {
  return (
    <div className="ur-topo">
      {onVoltar
        ? <button type="button" className="ur-volta" aria-label={voltar} onClick={onVoltar}><ChevronLeft aria-hidden="true" /></button>
        : <span aria-hidden="true" />}
      {info?.academia ? <Marca logo={info.logoUrl} gymName={info.academia} /> : <span aria-hidden="true" />}
      {conta && <span className="ur-conta">{conta}</span>}
    </div>
  );
}

const ALERTAS = {
  fora: ['Não encontramos esse CPF na turma.', 'Confira com a recepção.'],
  ja: ['Você já respondeu esta pesquisa.', 'Obrigado! Cada pessoa responde uma vez.'],
  limite: ['Muitas tentativas.', 'Aguarde alguns minutos e tente de novo.'],
  erro: ['Não deu para continuar agora.', 'Tente de novo em instantes.'],
};

export function AvaliarScreen({ slug, code }) {
  const [info, setInfo] = useState(null);
  const [tela, setTela] = useState('cpf'); // cpf | perguntas | obrigado
  const [cpf, setCpf] = useState('');
  const [erroCpf, setErroCpf] = useState('');
  const [alerta, setAlerta] = useState(null);
  const [nome, setNome] = useState('');
  const [passo, setPasso] = useState(0);
  const [notas, setNotas] = useState([]);
  const [comentario, setComentario] = useState('');
  const [editando, setEditando] = useState(false);
  const [website, setWebsite] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [status, setStatus] = useState('');
  const palcoRef = useRef(null);
  const cpfRef = useRef(null);
  const tituloRef = useRef(null);
  const sliderRef = useRef(null);
  const [focarTitulo, setFocarTitulo] = useState(0);

  useFontesDaIndicacao();

  useEffect(() => {
    let cancelado = false;
    chamar({ action: 'nps-info', slug, code })
      .then((r) => { if (!cancelado) setInfo(r.status === 200 ? r : { found: false, falhou: true }); })
      .catch(() => { if (!cancelado) setInfo({ found: false, falhou: true }); });
    return () => { cancelado = true; };
  }, [slug, code]);

  useEffect(() => {
    if (!focarTitulo) return;
    tituloRef.current?.focus({ preventScroll: true });
    window.scrollTo?.(0, 0);
  }, [focarTitulo]);

  const perguntas = info?.pesquisa?.perguntas || [];
  const N = perguntas.length;
  const temAcademia = perguntas.some((q) => q.id === ACADEMIA_ID);
  const nota = passo < N ? notas[passo] : null;
  const media = notas.length && notas.every(Number.isInteger) ? notas.reduce((x, y) => x + y, 0) / notas.length : 0;

  const conferirCpf = async (e) => {
    e.preventDefault();
    if (enviando) return;
    setAlerta(null);
    const d = so(cpf);
    if (d.length < 11) { setErroCpf(d.length ? 'Faltam números no CPF.' : 'Digite o seu CPF.'); cpfRef.current?.focus(); return; }
    if (!isValidCpf(d)) { setErroCpf('Esse CPF não é válido. Confira os números.'); cpfRef.current?.focus(); return; }
    setEnviando(true);
    try {
      const r = await chamar({ action: 'nps-check', slug, code, cpf: d });
      if (r.ok) {
        setNome(r.nome || '');
        setNotas(perguntas.map(() => null));
        setPasso(0);
        setEditando(false);
        setComentario('');
        setStatus('');
        setTela('perguntas');
        setFocarTitulo((n) => n + 1);
      } else if (r.motivo === 'fechada') setInfo((i) => ({ ...i, pesquisa: null }));
      else if (r.motivo === 'link') setInfo({ found: false });
      else setAlerta(r.status === 429 ? 'limite' : ALERTAS[r.motivo] ? r.motivo : 'erro');
    } catch {
      setAlerta('erro');
    } finally {
      setEnviando(false);
    }
  };

  const marcar = (v) => {
    setNotas((ns) => ns.map((x, i) => (i === passo ? v : x)));
    setStatus('');
  };

  const irPara = (p) => { setPasso(p); setStatus(''); setFocarTitulo((n) => n + 1); };
  const avancar = async () => {
    if (passo < N && nota == null) {
      setStatus('Arraste a régua para dar a nota.');
      sliderRef.current?.focus();
      return;
    }
    if (passo < N) {
      if (editando) { setEditando(false); irPara(N); } else irPara(passo + 1);
      return;
    }
    setEnviando(true);
    setStatus('Enviando…');
    try {
      const r = await chamar({
        action: 'nps-answer', slug, code, cpf: so(cpf), website,
        notas: Object.fromEntries(perguntas.map((q, i) => [q.id, notas[i]])),
        comentario: comentario.trim(),
      });
      if (r.ok) {
        setTela('obrigado');
        setStatus('');
        setFocarTitulo((n) => n + 1);
      } else if (r.motivo === 'ja' || r.motivo === 'fora') {
        setTela('cpf');
        setAlerta(r.motivo);
        setStatus('');
      } else if (r.motivo === 'fechada') {
        setInfo((i) => ({ ...i, pesquisa: null }));
      } else if (r.motivo === 'link') {
        setInfo({ found: false });
      } else {
        setStatus(r.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' : 'Não deu para enviar agora. Tente de novo em instantes.');
      }
    } catch {
      setStatus('Não deu para enviar agora. Tente de novo em instantes.');
    } finally {
      setEnviando(false);
    }
  };
  const voltar = () => {
    if (editando) { setEditando(false); irPara(N); return; }
    if (passo === 0) { setTela('cpf'); setStatus(''); requestAnimationFrame(() => cpfRef.current?.focus()); return; }
    irPara(passo - 1);
  };

  const professor = info?.professor?.nome || '';
  const naPergunta = tela === 'perguntas' && passo < N;
  const daAcademia = naPergunta && perguntas[passo].id === ACADEMIA_ID;
  let cena = 'vencido';
  let topo = null;
  let conteudo;
  if (!info) {
    cena = 'cpf';
    conteudo = <div className="ur-tela"><p className="ur-sub ur-ultimo" role="status">Carregando a pesquisa…</p></div>;
  } else if (!info.found) {
    conteudo = (
      <Aviso titulo="Link fora do ar">
        {info.falhou
          ? 'Não deu para abrir a pesquisa. Confira a internet e recarregue a página.'
          : 'Este link não está funcionando. Confira o link com quem dá a sua aula ou na recepção.'}
      </Aviso>
    );
  } else if (!info.pesquisa) {
    topo = <Topo info={info} />;
    conteudo = (
      <Aviso titulo="Nenhuma pesquisa aberta agora.">
        Este link volta a funcionar quando a próxima pesquisa sobre o atendimento de {professor} abrir.
      </Aviso>
    );
  } else if (tela === 'obrigado') {
    cena = 'sent';
    conteudo = (
      <section className="ur-tela ur-enviado" aria-labelledby="avl-fim">
        <div className="ur-corpo ur-ultimo">
          <h1 className="ur-h1" id="avl-fim" ref={tituloRef} tabIndex={-1}>Obrigado!</h1>
          <p className="ur-sub">Sua resposta foi registrada. Pode fechar esta página.</p>
        </div>
      </section>
    );
  } else if (tela === 'perguntas') {
    const ultimo = passo === N;
    cena = ultimo ? 'resumo' : 'nota';
    topo = (
      <Topo
        info={info} onVoltar={voltar} conta={ultimo ? null : `${passo + 1} de ${N}`}
        voltar={editando ? 'Voltar para o resumo' : passo === 0 ? 'Voltar para o CPF' : 'Voltar para a pergunta anterior'}
      />
    );
    conteudo = (
      <section className="ur-tela" aria-label="Pesquisa" key={passo}>
        {!ultimo ? (
          <div className="ur-corpo">
            <p className="ur-sobre">{passo === 0 && nome && `Oi, ${nome}! `}{daAcademia ? info.academia : `Atendimento de ${professor}`}</p>
            <h2 className="ur-pergunta" id="avl-pt" ref={tituloRef} tabIndex={-1}>{perguntas[passo].texto}</h2>
            <p className="ur-nota">{nota == null ? 'Arraste para dar a nota' : <><b>{nota}</b> {palavra(nota)}</>}</p>
            <input
              ref={sliderRef}
              className={nota == null ? 'ur-regua vazia' : 'ur-regua'}
              style={{ '--v': nota ?? 5 }}
              type="range"
              min="0"
              max="10"
              step="1"
              defaultValue={nota ?? 5}
              aria-labelledby="avl-pt"
              aria-valuetext={nota == null ? 'Sem nota ainda. Use as setas para escolher de 0 a 10.' : `${nota}, ${palavra(nota)}`}
              onChange={(e) => marcar(Number(e.target.value))}
              onPointerUp={(e) => marcar(Number(e.currentTarget.value))}
              onKeyDown={(e) => { if (e.key === 'Enter' && nota != null) avancar(); }}
            />
            <div className="ur-pontas" aria-hidden="true">
              <span>0, {daAcademia ? 'não recomendaria' : 'pior nota'}</span><span>10, {daAcademia ? 'com certeza' : 'melhor nota'}</span>
            </div>
          </div>
        ) : (
          <div className="ur-corpo">
            <h2 className="ur-pt" ref={tituloRef} tabIndex={-1}>Quer contar mais alguma coisa?</h2>
            <p className="ur-sub">É opcional. Só a gestão da academia lê o comentário.</p>
            <div className="ur-grupo">
              <textarea
                id="avl-com" className="ur-texto" aria-label="Seu comentário" maxLength={COMENTARIO_MAX} placeholder="Escreva aqui, se quiser"
                aria-describedby="avl-com-cont" value={comentario} onChange={(e) => setComentario(e.target.value)}
              />
            </div>
            <p className="ur-contador" id="avl-com-cont">{comentario.length} de {COMENTARIO_MAX}</p>
            <div className="ur-notas" role="group" aria-label="Suas notas">
              {notas.map((n, i) => (
                <button key={perguntas[i].id} type="button" aria-label={`Pergunta ${i + 1}, nota ${n}. Mudar a nota`} onClick={() => { setEditando(true); irPara(i); }}>
                  <span>{perguntas[i].texto}</span>
                  <b>{n}</b>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              ))}
            </div>
            <p className="ur-hint">Toque numa nota para mudar.</p>
            <div className="ur-hp" aria-hidden="true">
              <label htmlFor="avl-site">Não preencha</label>
              <input id="avl-site" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>
          </div>
        )}
        <div className="ur-acao">
          <p className="ur-espera" role="status">{status}</p>
          <button type="button" className="ur-btn" aria-disabled={(!ultimo && nota == null) || enviando || undefined} onClick={() => { if (!enviando) avancar(); }}>
            {ultimo ? 'Enviar resposta' : editando ? 'Salvar nota' : passo === N - 1 ? 'Continuar' : 'Próxima'}
          </button>
        </div>
      </section>
    );
  } else {
    const [titulo, texto] = alerta ? ALERTAS[alerta] : [];
    cena = 'hello';
    topo = <Topo info={info} />;
    conteudo = (
      <form className="ur-tela" noValidate aria-labelledby="avl-cpf-t" onSubmit={conferirCpf}>
        <div className="ur-corpo">
          <Professor prof={info.professor} />
          <h1 className="ur-pt" id="avl-cpf-t">Avalie o atendimento de {professor}{temAcademia && ' e a academia'}</h1>
          <p className="ur-sub">{N === 1 ? '1 pergunta' : `${N} perguntas`}, menos de 1 minuto.</p>
          <div className="ur-grupo">
            <label className="ur-campo">
              <span className="ur-rot">Seu CPF</span>
              <input
                ref={cpfRef}
                id="avl-cpf"
                className="ur-input"
                inputMode="numeric"
                autoComplete="off"
                placeholder="000.000.000-00"
                maxLength={14}
                value={cpf}
                aria-invalid={erroCpf ? true : undefined}
                aria-describedby="avl-cpf-erro avl-cpf-priv"
                onChange={(e) => { setCpf(mascara(so(e.target.value))); setErroCpf(''); setAlerta(null); }}
              />
            </label>
          </div>
          <p className="ur-status" id="avl-cpf-erro" aria-live="polite">{erroCpf}</p>
          {alerta && <Alert><b>{titulo}</b> {texto}</Alert>}
          <p className="ur-hint" id="avl-cpf-priv">
            Usamos o seu CPF só para confirmar que você é aluno e para que cada pessoa responda uma vez. A gestão da academia vê a sua resposta. Quem dá a aula vê só o resultado da turma, sem nomes.
          </p>
        </div>
        <div className="ur-acao">
          <button className="ur-btn" type="submit" aria-disabled={enviando || undefined}>{enviando ? 'Conferindo…' : 'Começar'}</button>
        </div>
      </form>
    );
  }

  const cores = coresDaCena(info?.cor || DA_GESTAO);
  return (
    <div
      className="ur-root" lang="pt-BR"
      style={{ ...accentVars(info?.cor || DA_GESTAO), '--ur-cena': cores.cor, '--ur-cena-sobre': cores.sobre, '--ur-cena-texto': cores.texto }}
    >
      <main className={`ur-page${cena === 'sent' ? ' ur-cheia' : ''}`}>
        <PecasDaIndicacao
          step={cena} forma={formaDaAcademia(slug)} palcoRef={palcoRef} cor={cena === 'vencido' ? CINZA : cores.cor} corSobre={cores.sobre}
          aluno={daAcademia ? info.academia : professor} marca={nota == null ? null : String(nota)}
          pronto={(cena === 'resumo' ? media : nota ?? 0) / 10}
        />
        {topo ?? <div className="ur-topo" />}
        <div className="ur-palco" ref={palcoRef} aria-hidden="true" />
        {conteudo}
      </main>
    </div>
  );
}

function Aviso({ titulo, children }) {
  return (
    <section className="ur-tela">
      <div className="ur-corpo ur-ultimo">
        <h1 className="ur-pt">{titulo}</h1>
        <p className="ur-sub">{children}</p>
      </div>
    </section>
  );
}
