import { useState } from 'react';
import { DoorOpen, Printer, LogIn } from 'lucide-react';
import { Aviso, Botao, Campo, Opcao, SurgeMark } from '../ui.jsx';
import { ENTRADA } from '../util.js';

const NOME_PADRAO = { recepcao: 'Recepção', impressao: 'Professores' };

// A primeira vez que o programa abre: para que serve este computador e o
// login do gestor, que liga o computador à academia. A chave nunca aparece.
export function Ligar({ aoLigar }) {
  const [modo, setModo] = useState('recepcao');
  const [nome, setNome] = useState(NOME_PADRAO.recepcao);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState(null);

  function escolherModo(m) {
    if (nome === NOME_PADRAO[modo]) setNome(NOME_PADRAO[m]);
    setModo(m);
  }

  async function ligar(e) {
    e.preventDefault();
    if (indo) return;
    if (!nome.trim()) return setErro('Dê um nome a este computador.');
    if (!email.trim() || !senha) return setErro('Entre com o e-mail e a senha de gestor do Gestão.');
    setIndo(true); setErro(null);
    const r = await window.catraca.ligar({ modo, nome: nome.trim(), email: email.trim(), senha });
    setIndo(false);
    if (r?.erro) return setErro(r.erro);
    setSenha('');
    aoLigar();
  }

  return (
    <div className="h-screen grid place-items-center bg-page text-gray-900 dark:text-white p-6 overflow-y-auto">
      <form onSubmit={ligar} noValidate className="w-[560px] max-w-full rounded-2xl bg-card border border-border shadow-card-lg p-8 flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl grid place-items-center bg-brand-50 dark:bg-white/[0.06] ring-1 ring-brand-100 dark:ring-white/[0.08]"><SurgeMark size={26} /></div>
          <div>
            <h1 className="font-display text-[22px] font-semibold tracking-tight leading-tight">Bem-vindo ao STRONIX Catraca</h1>
            <p className="text-[12.5px] text-muted-foreground">Vamos ligar este computador à sua academia. É só uma vez.</p>
          </div>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-[12.5px] font-semibold mb-2">Para que serve este computador?</legend>
          <div className="grid grid-cols-2 gap-2">
            <Opcao nome="modo" valor="recepcao" marcado={modo === 'recepcao'} onEscolher={escolherModo} icone={DoorOpen}
              titulo="Recepção, com a catraca" sub="Mostra quem passa, avisa o que o Gestão diz, libera à mão e imprime treinos." />
            <Opcao nome="modo" valor="impressao" marcado={modo === 'impressao'} onEscolher={escolherModo} icone={Printer}
              titulo="Só impressão de treinos" sub="Para o computador dos professores: busca o aluno, mostra quem chegou e imprime." />
          </div>
        </fieldset>

        <Campo rotulo="Nome deste computador" dica="Aparece no Gestão, em Configurações → Conexões → Catraca.">
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} className={ENTRADA} />
        </Campo>

        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="E-mail do gestor">
            <input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={ENTRADA} />
          </Campo>
          <Campo rotulo="Senha">
            <input type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} className={ENTRADA} />
          </Campo>
        </div>
        <p className="text-[12px] text-muted-foreground -mt-3">O login do Gestão só serve para ligar. Este computador não guarda a senha.</p>

        {erro && <Aviso>{erro}</Aviso>}
        <Botao type="submit" tipo="azul" icone={LogIn} carregando={indo} className="h-11">{indo ? 'Ligando…' : 'Ligar este computador'}</Botao>
      </form>
    </div>
  );
}
