import { useEffect, useRef, useState } from 'react';
import { DoorOpen, Search, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Avatar, Aviso, Botao, Campo, Dialogo, Opcao } from '../ui.jsx';
import { ENTRADA, cn } from '../util.js';

// Liberação à mão (F2). Toda a recepção libera: quem libera escolhe o nome e
// digita o PIN de 4 números. Fica guardada no computador e sobe ao Gestão.
export function Liberar({ inicio, pedido, onFechar }) {
  const [aba, setAba] = useState('aluno');
  const [aluno, setAluno] = useState(null);
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState([]);
  const [nome, setNome] = useState('');
  const [motivo, setMotivo] = useState(null);
  const [obs, setObs] = useState('');
  const [operadores, setOperadores] = useState(null);
  const [operadorId, setOperadorId] = useState('');
  const [pin, setPin] = useState('');
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState(null);
  const [feito, setFeito] = useState(null);
  const buscaRef = useRef(null);

  useEffect(() => {
    window.catraca.operadores().then((l) => setOperadores(Array.isArray(l) ? l : []));
    if (pedido.leadId) window.catraca.aluno({ leadId: pedido.leadId }).then((a) => a && setAluno(a));
  }, [pedido.leadId]);

  useEffect(() => {
    if (aba !== 'aluno' || aluno) return undefined;
    let vivo = true;
    window.catraca.buscarAlunos({ texto: busca }).then((r) => { if (vivo) setAchados(Array.isArray(r) ? r.slice(0, 6) : []); });
    return () => { vivo = false; };
  }, [busca, aba, aluno]);

  const pedeObs = motivo === inicio.motivoQuePedeObs;
  const falta = aba === 'aluno' && !aluno ? 'Escolha o aluno.'
    : aba === 'sem' && !nome.trim() ? 'Escreva o nome de quem vai passar.'
      : !motivo ? 'Escolha o motivo.'
        : pedeObs && !obs.trim() ? 'Conte numa linha o motivo.'
          : !operadorId ? 'Escolha quem está liberando.'
            : !/^\d{4}$/.test(pin) ? 'Digite o PIN de 4 números.' : null;

  async function confirmar() {
    if (indo || falta) return;
    setIndo(true); setErro(null);
    const r = await window.catraca.liberar({
      leadId: aba === 'aluno' ? aluno.leadId : null,
      nome: aba === 'sem' ? nome.trim() : '',
      motivo, obs: obs.trim(), operadorId, pin,
    });
    setIndo(false);
    if (r?.erro) { setPin(''); return setErro(r.erro); }
    setFeito(r);
  }

  if (feito) {
    return (
      <Dialogo aberto onFechar={onFechar} titulo="Entrada liberada" largura={480}
        rodape={<><span /><Botao tipo="azul" autoFocus onClick={onFechar}>Fechar</Botao></>}>
        <div className="flex items-start gap-3">
          {feito.abriu
            ? <CheckCircle2 aria-hidden="true" className="size-6 text-emerald-600 shrink-0" />
            : <AlertTriangle aria-hidden="true" className="size-6 text-amber-600 shrink-0" />}
          <div className="text-[13.5px] flex flex-col gap-1.5" role="status">
            {feito.abriu
              ? <p><b>A catraca abriu.</b> A liberação ficou registrada e sobe ao Gestão.</p>
              : <p><b>A liberação ficou registrada, mas a catraca não abriu por aqui.</b> Libere pela Next Fit, como antes.</p>}
            {!feito.abriu && feito.textoDoLeitor && <p className="text-muted-foreground">{feito.textoDoLeitor}</p>}
          </div>
        </div>
      </Dialogo>
    );
  }

  return (
    <Dialogo aberto onFechar={onFechar} travado={indo} titulo="Liberar entrada" sub="Fica registrado no nome de quem libera, com o motivo." largura={600}
      rodape={(
        <>
          <p className="text-[12.5px] text-muted-foreground" role="status">{falta || 'Tudo certo.'}</p>
          <div className="flex gap-2">
            <Botao onClick={onFechar} aria-disabled={indo || undefined}>Cancelar</Botao>
            <Botao tipo="laranja" icone={DoorOpen} carregando={indo} aria-disabled={Boolean(falta) || undefined} onClick={confirmar}>Liberar</Botao>
          </div>
        </>
      )}>
      <div role="tablist" aria-label="Quem vai passar" className="inline-flex rounded-xl bg-muted p-1 self-start">
        {[['aluno', 'Aluno'], ['sem', 'Sem cadastro']].map(([id, rot]) => (
          <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
            className={cn('h-8 px-4 rounded-lg text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', aba === id ? 'bg-card shadow-sm' : 'text-muted-foreground')}>{rot}</button>
        ))}
      </div>

      {aba === 'aluno' && (aluno ? (
        <div className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5">
          <Avatar nome={aluno.nome} foto={aluno.foto} size={40} />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold truncate">{aluno.nome}</p>
            <p className={cn('text-[12px] truncate', aluno.avisos.length ? 'text-amber-800 dark:text-amber-300' : 'text-muted-foreground')}>
              {aluno.avisos.length ? aluno.avisos.map((a) => a.texto).join(' · ') : aluno.plano || 'Sem avisos'}
            </p>
          </div>
          <button type="button" onClick={() => { setAluno(null); setTimeout(() => buscaRef.current?.focus(), 0); }} aria-label="Trocar o aluno"
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" /></button>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <label className="relative block">
            <span className="sr-only">Buscar aluno pelo nome</span>
            <Search aria-hidden="true" className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input ref={buscaRef} autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite o nome do aluno" className={cn(ENTRADA, 'w-full pl-9')} />
          </label>
          {achados.length > 0 && (
            <ul className="rounded-xl border border-border overflow-hidden">
              {achados.map((a) => (
                <li key={a.leadId}>
                  <button type="button" onClick={() => setAluno(a)} className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-muted/60 border-t border-border first:border-t-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                    <Avatar nome={a.nome} foto={a.foto} size={28} />
                    <span className="text-[13px] font-medium truncate">{a.nome}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      {aba === 'sem' && (
        <Campo rotulo="Nome de quem vai passar" dica="Visitante, aula experimental, entregador…">
          <input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} className={ENTRADA} />
        </Campo>
      )}

      <fieldset>
        <legend className="text-[12.5px] font-semibold mb-2">Motivo</legend>
        <div className="grid grid-cols-2 gap-2">
          {inicio.motivos.map((m) => <Opcao key={m} nome="motivo" valor={m} marcado={motivo === m} onEscolher={setMotivo} titulo={m} />)}
        </div>
      </fieldset>
      {pedeObs && (
        <Campo rotulo="Conte numa linha">
          <input value={obs} onChange={(e) => setObs(e.target.value)} maxLength={200} className={ENTRADA} />
        </Campo>
      )}

      {operadores && operadores.length === 0 ? (
        <Aviso tom="ambar">Ninguém foi cadastrado para liberar neste computador. O gestor cadastra em Configurações → Quem libera.</Aviso>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_140px] gap-3">
          <Campo rotulo="Quem está liberando">
            <select value={operadorId} onChange={(e) => setOperadorId(e.target.value)} className={ENTRADA}>
              <option value="">Escolha</option>
              {(operadores || []).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
          </Campo>
          <Campo rotulo="PIN">
            <input type="password" inputMode="numeric" maxLength={4} autoComplete="off" value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              onKeyDown={(e) => { if (e.key === 'Enter') confirmar(); }} className={cn(ENTRADA, 'num tracking-[.4em]')} />
          </Campo>
        </div>
      )}
      {erro && <Aviso>{erro}</Aviso>}
    </Dialogo>
  );
}
