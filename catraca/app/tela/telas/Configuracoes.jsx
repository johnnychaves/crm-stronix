import { useEffect, useState } from 'react';
import { Lock, LogIn, LogOut, ScanFace, Printer, Users, FolderOpen, Monitor, Trash2, Plus, Save, Plug, DoorOpen, Power } from 'lucide-react';
import { Aviso, Botao, Campo, Dialogo, Opcao } from '../ui.jsx';
import { ENTRADA, cn } from '../util.js';
import { Topo } from './Recepcao.jsx';

function Cartao({ icone: I, titulo, sub, children }) {
  return (
    <section className="rounded-2xl bg-card border border-border shadow-card p-5 flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="size-9 rounded-xl grid place-items-center bg-brand-50 text-brand-600 dark:bg-white/[0.06] dark:text-brand-300 shrink-0"><I className="size-[18px]" /></span>
        <div>
          <h2 className="text-[14.5px] font-semibold leading-tight">{titulo}</h2>
          {sub && <p className="text-[12.5px] text-muted-foreground">{sub}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Entrar({ aoEntrar }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState(null);
  async function entrar(e) {
    e.preventDefault();
    if (indo) return;
    if (!email.trim() || !senha) return setErro('Entre com o e-mail e a senha de gestor do Gestão.');
    setIndo(true); setErro(null);
    const r = await window.catraca.entrarConfig({ email: email.trim(), senha });
    setIndo(false);
    if (r?.erro) return setErro(r.erro);
    aoEntrar();
  }
  return (
    <form onSubmit={entrar} noValidate className="w-[420px] max-w-full mx-auto mt-10 rounded-2xl bg-card border border-border shadow-card-lg p-7 flex flex-col gap-4">
      <span aria-hidden="true" className="size-11 rounded-xl grid place-items-center bg-brand-50 text-brand-600 dark:bg-white/[0.06] dark:text-brand-300"><Lock className="size-5" /></span>
      <div>
        <h2 className="font-display text-[19px] font-semibold tracking-tight">Só o gestor mexe aqui</h2>
        <p className="text-[12.5px] text-muted-foreground">Entre com o login de gestor do Gestão. Fica aberto por 15 minutos.</p>
      </div>
      <Campo rotulo="E-mail do gestor"><input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={ENTRADA} /></Campo>
      <Campo rotulo="Senha"><input type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} className={ENTRADA} /></Campo>
      {erro && <Aviso>{erro}</Aviso>}
      <Botao type="submit" tipo="azul" icone={LogIn} carregando={indo}>Entrar</Botao>
    </form>
  );
}

function Operadores({ aoFechar }) {
  const [lista, setLista] = useState([]);
  const [nome, setNome] = useState('');
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState(null);
  const carregar = () => window.catraca.operadores().then((l) => setLista(Array.isArray(l) ? l : []));
  useEffect(() => { carregar(); }, []);
  async function adicionar(e) {
    e.preventDefault();
    setErro(null);
    const r = await window.catraca.salvarOperador({ nome, pin });
    if (r?.fechada) return aoFechar();
    if (r?.erro) return setErro(r.erro);
    setNome(''); setPin('');
    carregar();
  }
  async function remover(id) {
    const r = await window.catraca.removerOperador({ id });
    if (r?.fechada) return aoFechar();
    carregar();
  }
  return (
    <div className="flex flex-col gap-3">
      {lista.length === 0 && <p className="text-[12.5px] text-muted-foreground">Ninguém ainda. Sem ninguém aqui, a liberação à mão não funciona.</p>}
      {lista.length > 0 && (
        <ul className="rounded-xl border border-border">
          {lista.map((o) => (
            <li key={o.id} className="flex items-center justify-between px-3 py-2 border-t border-border first:border-t-0 text-[13px]">
              <span className="font-medium">{o.nome}</span>
              <button type="button" onClick={() => remover(o.id)} aria-label={`Tirar ${o.nome}`} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={adicionar} noValidate className="grid grid-cols-[minmax(0,1fr)_110px_auto] gap-2 items-end">
        <Campo rotulo="Nome"><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} className={ENTRADA} /></Campo>
        <Campo rotulo="PIN de 4 números">
          <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} className={cn(ENTRADA, 'num tracking-[.4em]')} />
        </Campo>
        <Botao type="submit" icone={Plus}>Adicionar</Botao>
      </form>
      {erro && <Aviso>{erro}</Aviso>}
    </div>
  );
}

export function Configuracoes({ inicio, retrato, acoes, recarregar }) {
  const recepcao = inicio.config.modo === 'recepcao';
  const [aberta, setAberta] = useState(inicio.configAberta);
  const c = inicio.config;
  const [ip, setIp] = useState(c.leitor.ip || '');
  const [porta, setPorta] = useState(String(c.leitor.porta || 80));
  const [usuario, setUsuario] = useState(c.leitor.usuario || 'admin');
  const [senhaLeitor, setSenhaLeitor] = useState('');
  const [impressoras, setImpressoras] = useState([]);
  const [impressora, setImpressora] = useState(c.impressora.nome || '');
  const [formato, setFormato] = useState(c.impressora.formato || 'cupom');
  const [pastaLog, setPastaLog] = useState(c.pastaLog || '');
  const [banco, setBanco] = useState(c.banco || '');
  const [msg, setMsg] = useState(null);
  const [teste, setTeste] = useState(null);
  const [indo, setIndo] = useState(null);
  const [desligar, setDesligar] = useState(false);

  useEffect(() => { if (aberta) window.catraca.impressoras().then((l) => setImpressoras(Array.isArray(l) ? l : [])); }, [aberta]);

  const fechou = () => setAberta(false);

  async function salvar() {
    if (indo) return;
    setIndo('salvar'); setMsg(null);
    const r = await window.catraca.salvarConfig({
      leitor: { ip: ip.trim(), porta: Number(porta) || 80, usuario: usuario.trim() },
      senhaLeitor,
      impressora: { nome: impressora, formato },
      ...(recepcao ? { pastaLog: pastaLog.trim(), banco: banco.trim() } : {}),
    });
    setIndo(null);
    if (r?.fechada) return fechou();
    if (r?.erro) return setMsg({ tom: 'vermelho', texto: r.erro });
    setSenhaLeitor('');
    setMsg({ tom: 'verde', texto: 'Salvo.' });
    recarregar();
  }

  async function testar(abrir) {
    if (indo) return;
    setIndo(abrir ? 'abrir' : 'testar'); setTeste(null);
    const r = await window.catraca.testarLeitor({ abrir });
    setIndo(null);
    if (r?.fechada) return fechou();
    if (r?.erro) return setTeste({ tom: 'vermelho', texto: r.erro });
    setTeste({ tom: 'verde', texto: abrir ? `A catraca abriu. Leitor: ${r.modelo || 'Intelbras'}.` : `Achei o leitor: ${r.modelo || 'Intelbras'}.` });
  }

  async function confirmarDesligar() {
    const r = await window.catraca.desligarComputador();
    if (r?.fechada) { setDesligar(false); return fechou(); }
    recarregar();
  }

  async function sair() {
    await window.catraca.sairConfig();
    fechou();
  }

  return (
    <>
      <Topo titulo="Configurações" sub={aberta ? 'Aberto para o gestor' : 'Fechado'} retrato={retrato} acoes={acoes} recepcao={recepcao} />
      <div className="flex-1 min-h-0 p-6 overflow-y-auto">
        {!aberta ? <Entrar aoEntrar={() => setAberta(true)} /> : (
          <div className="max-w-[980px] mx-auto flex flex-col gap-4">
            <div className="flex justify-end"><Botao icone={LogOut} onClick={sair}>Fechar as Configurações</Botao></div>

            <Cartao icone={Monitor} titulo="Este computador" sub="Ligado à academia pelo login do gestor. A chave fica guardada e nunca aparece.">
              <dl className="grid grid-cols-4 gap-4 text-[13px]">
                <div><dt className="text-[11.5px] text-muted-foreground">Nome</dt><dd className="font-semibold">{c.nome}</dd></div>
                <div><dt className="text-[11.5px] text-muted-foreground">Academia</dt><dd className="font-semibold">{c.academia}</dd></div>
                <div><dt className="text-[11.5px] text-muted-foreground">Uso</dt><dd className="font-semibold">{recepcao ? 'Recepção, com a catraca' : 'Só impressão de treinos'}</dd></div>
                <div><dt className="text-[11.5px] text-muted-foreground">Versão</dt><dd className="font-semibold num">{inicio.versao}</dd></div>
              </dl>
            </Cartao>

            <div className={cn('grid gap-4', recepcao ? 'grid-cols-2' : 'grid-cols-1')}>
              {recepcao && (
                <Cartao icone={ScanFace} titulo="Leitor facial" sub="Para a liberação à mão abrir a catraca. O leitor fica na rede da academia.">
                  <div className="grid grid-cols-[minmax(0,1fr)_90px] gap-3">
                    <Campo rotulo="Endereço do leitor" dica="Como 192.168.0.40"><input value={ip} onChange={(e) => setIp(e.target.value)} className={ENTRADA} /></Campo>
                    <Campo rotulo="Porta"><input inputMode="numeric" value={porta} onChange={(e) => setPorta(e.target.value.replace(/\D/g, '').slice(0, 5))} className={cn(ENTRADA, 'num')} /></Campo>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Campo rotulo="Usuário"><input autoComplete="off" value={usuario} onChange={(e) => setUsuario(e.target.value)} className={ENTRADA} /></Campo>
                    <Campo rotulo="Senha" dica="Em branco, fica a de antes"><input type="password" autoComplete="off" value={senhaLeitor} onChange={(e) => setSenhaLeitor(e.target.value)} className={ENTRADA} /></Campo>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <Botao icone={Plug} carregando={indo === 'testar'} onClick={() => testar(false)}>Testar a conexão</Botao>
                    <Botao icone={DoorOpen} carregando={indo === 'abrir'} onClick={() => testar(true)}>Testar a abertura</Botao>
                  </div>
                  <p className="text-[12px] text-muted-foreground -mt-1">Salve antes de testar. Se o leitor não abrir por aqui, a liberação fica só registrada e a recepção abre pela Next Fit.</p>
                  {teste && <Aviso tom={teste.tom}>{teste.texto}</Aviso>}
                </Cartao>
              )}

              <Cartao icone={Printer} titulo="Impressora" sub="Para a ficha de treino.">
                <Campo rotulo="Impressora">
                  <select value={impressora} onChange={(e) => setImpressora(e.target.value)} className={ENTRADA}>
                    <option value="">A padrão do Windows</option>
                    {impressoras.map((p) => <option key={p.nome} value={p.nome}>{p.rotulo}{p.padrao ? ' (padrão)' : ''}</option>)}
                  </select>
                </Campo>
                <fieldset>
                  <legend className="text-[12.5px] font-semibold mb-2">Formato de sempre</legend>
                  <div className="grid grid-cols-2 gap-2">
                    <Opcao nome="formato-config" valor="cupom" marcado={formato === 'cupom'} onEscolher={setFormato} titulo="Cupom 80 mm" sub="Térmica, como a Epson" />
                    <Opcao nome="formato-config" valor="a4" marcado={formato === 'a4'} onEscolher={setFormato} titulo="Folha A4" sub="Impressora comum" />
                  </div>
                </fieldset>
              </Cartao>
            </div>

            {recepcao && (
              <div className="grid grid-cols-2 gap-4">
                <Cartao icone={Users} titulo="Quem libera" sub="Cada pessoa da recepção com o próprio PIN. A liberação fica no nome de quem digitou.">
                  <Operadores aoFechar={fechou} />
                </Cartao>
                <Cartao icone={FolderOpen} titulo="Next Fit neste computador" sub="Onde o programa lê as passagens. Só mude se a Next Fit estiver em outra pasta.">
                  <Campo rotulo="Pasta dos logs do Controle de acesso"><input value={pastaLog} onChange={(e) => setPastaLog(e.target.value)} className={cn(ENTRADA, 'font-mono text-[12px]')} /></Campo>
                  <Campo rotulo="Arquivo do banco da Next Fit"><input value={banco} onChange={(e) => setBanco(e.target.value)} className={cn(ENTRADA, 'font-mono text-[12px]')} /></Campo>
                </Cartao>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 rounded-2xl bg-card border border-border shadow-card px-5 py-4">
              <Botao tipo="perigo" icone={Power} onClick={() => setDesligar(true)}>Desligar este computador da academia</Botao>
              <div className="flex items-center gap-3">
                {msg && <Aviso tom={msg.tom}>{msg.texto}</Aviso>}
                <Botao tipo="azul" icone={Save} carregando={indo === 'salvar'} onClick={salvar}>Salvar</Botao>
              </div>
            </div>
          </div>
        )}
      </div>
      <Dialogo aberto={desligar} onFechar={() => setDesligar(false)} titulo="Desligar este computador?" largura={480}
        rodape={<><span /><div className="flex gap-2"><Botao onClick={() => setDesligar(false)}>Cancelar</Botao><Botao tipo="perigo" icone={Power} onClick={confirmarDesligar}>Desligar</Botao></div></>}>
        <p className="text-[13.5px]">O programa para de mandar passagens e de imprimir treinos. Para ligar de novo, o gestor entra com o login dele.</p>
        {retrato && (retrato.pendentes.passagens + retrato.pendentes.liberacoes + (retrato.pendentes.impressoes ?? 0)) > 0 && (
          <Aviso tom="ambar">Ainda há {retrato.pendentes.passagens + retrato.pendentes.liberacoes + (retrato.pendentes.impressoes ?? 0)} registros que não subiram ao Gestão. Espere a internet voltar antes de desligar.</Aviso>
        )}
      </Dialogo>
    </>
  );
}
