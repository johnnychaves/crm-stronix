// Os Ajustes das Automações, numa gaveta: quando pode sair, quantas por aluno e
// por onde. Remonta quando os ajustes gravados mudam (key no chamador), então o
// rascunho sempre parte do gravado.
import { useState } from 'react';
import { Input } from '../../components/gestao/input.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { DIAS_DA_SEMANA, MAX_POR_ALUNO, problemaDosAjustes } from '../../lib/mensagens/ajustes.js';
import { salvarAjustes } from '../../lib/mensagens/mensagensWrites.js';
import { ESCOLHIDA, PILULA } from '../crm/aparencia.js';
import { CampoCurto, Dica, GavetaDoCrm, PeDaGaveta, Rotulado } from '../crm/pecas.jsx';
import { NumeroDoZap } from './NumeroDoZap.jsx';
import { ICONE_DO_CANAL } from './partes.jsx';

const HORA = 'h-10 w-[138px] rounded-xl px-3 text-[16px] tabular-nums pointer-coarse:h-11 md:text-[15px] dark:scheme-dark';

function Canal({ canal, nome, dica, children }) {
  const Icone = ICONE_DO_CANAL[canal];
  return (
    <div className="flex gap-3 border-b border-border py-3 last:border-b-0">
      <Icone className="mt-0.5 size-5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden="true" />
      <div className="min-w-0 flex-1 text-[14px] leading-5">
        <p className="flex items-center gap-0.5 text-[15px] font-medium">{nome}<Dica sobre={nome}>{dica}</Dica></p>
        <div className="text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}

export function AjustesGaveta({ db, appUser, ajustes, onFechar }) {
  const toast = useToast();
  const [a, setA] = useState(() => ({ horaInicio: ajustes.horaInicio, horaFim: ajustes.horaFim, dias: [...ajustes.dias], maxPorAluno: ajustes.maxPorAluno }));
  const [gravando, setGravando] = useState(false);
  const problema = problemaDosAjustes(a);
  const mudou = a.horaInicio !== ajustes.horaInicio || a.horaFim !== ajustes.horaFim || a.maxPorAluno !== ajustes.maxPorAluno
    || [...a.dias].sort().join() !== [...ajustes.dias].sort().join();
  const alternaDia = (d) => setA((x) => ({ ...x, dias: x.dias.includes(d) ? x.dias.filter((y) => y !== d) : [...x.dias, d] }));

  const salvar = async () => {
    if (!mudou) { onFechar(); return; }
    if (problema || gravando) return;
    setGravando(true);
    try {
      // O número das automações fica como está gravado (ele tem a janela própria).
      await salvarAjustes({ db, appUser, ajustes: { ...a, comecou: ajustes.comecou, zapCanalId: ajustes.zapCanalId, zapCanalNome: ajustes.zapCanalNome } });
      toast.success('Ajustes salvos.');
      onFechar();
    } catch (e) {
      console.error('mensagens: salvar ajustes', e);
      toast.error(e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
      setGravando(false);
    }
  };

  return (
    <GavetaDoCrm
      titulo="Ajustes" sub="Quando e por onde as automações podem sair." rascunho={mudou} gravando={gravando} onFechar={onFechar}
      pe={<PeDaGaveta aviso={problema || (mudou ? 'Há mudanças sem salvar.' : '')} erro={Boolean(problema)} botao="Salvar" gravando={gravando} onCancelar={onFechar} onSalvar={salvar} />}
    >
      <Rotulado rotulo="Horário" dica="Fora disso a mensagem espera o próximo horário livre.">
        <span className="flex items-center gap-2.5 text-[15px]">
          <Input type="time" step={300} aria-label="Começa às" value={a.horaInicio} onChange={(e) => setA((x) => ({ ...x, horaInicio: e.target.value }))} className={HORA} />
          até
          <Input type="time" step={300} aria-label="Termina às" value={a.horaFim} onChange={(e) => setA((x) => ({ ...x, horaFim: e.target.value }))} className={HORA} />
        </span>
      </Rotulado>
      <Rotulado rotulo="Dias da semana" dica="Caiu num dia sem envio, sai no próximo dia permitido.">
        <span className="flex flex-wrap gap-1.5" role="group" aria-label="Dias da semana">
          {DIAS_DA_SEMANA.map(([d, nome]) => (
            <button
              key={d}
              type="button" aria-pressed={a.dias.includes(d)} onClick={() => alternaDia(d)}
              className={cn(PILULA, 'min-w-[52px] justify-center px-2.5', a.dias.includes(d) ? ESCOLHIDA : 'text-muted-foreground')}
            >
              {nome}
            </button>
          ))}
        </span>
      </Rotulado>
      <Rotulado rotulo="Por aluno" dica="Passou, vale a mais importante: cobrança, depois contrato, agenda e relacionamento.">
        <span className="flex items-center gap-2.5 text-[15px]">
          No máximo
          <CampoCurto type="number" min={1} max={MAX_POR_ALUNO} aria-label="Mensagens por aluno por dia" value={a.maxPorAluno} onChange={(e) => setA((x) => ({ ...x, maxPorAluno: Number(e.target.value) }))} />
          mensagens por dia
        </span>
      </Rotulado>
      <section aria-label="Canais">
        <h3 className="text-[14px] font-semibold">Canais</h3>
        <Canal canal="zap" nome="WhatsApp" dica="Sai pelo Stronizap da academia, uma mensagem por vez, de 30 a 60 segundos entre uma e outra, até 250 por dia. Use um número que não seja o de vendas: se o WhatsApp bloquear, o atendimento continua. Quem responde SAIR deixa de receber.">
          <NumeroDoZap db={db} appUser={appUser} ajustes={ajustes} />
        </Canal>
        <Canal canal="email" nome="E-mail" dica="Plano grátis do e-mail: até 80 automáticas por dia, somando todas as academias. O e-mail de relacionamento leva o Não quero mais receber.">Sai do e-mail da academia, com as respostas indo para a recepção.</Canal>
        <Canal canal="app" nome="App" dica="O app ainda não foi lançado para os alunos. Até lá, só os testadores recebem.">Notificação do STRONIX Coach, para quem tem o app com a notificação ligada.</Canal>
      </section>
    </GavetaDoCrm>
  );
}
