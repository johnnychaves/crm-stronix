// Configurações → Equipe → Transferir carteira, na STRONIX Gestão (visual novo
// de 27/12/2026). As contas e a gravação moram no useTransferencia, o mesmo da
// tela do Stronilead. O modo só marca a lista; a pessoa ajusta e confirma.
import { ChevronLeft, ChevronRight, Plus, Search, Undo2, X } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { Checkbox } from '../../../components/gestao/checkbox.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../components/gestao/dialog.jsx';
import { useTransferencia } from '../../../hooks/useTransferencia.js';
import { FATIAS_MAX, MODO, TIPO, TURNOS, palavraDoTipo } from '../../../lib/carteira/transferencia.js';
import { ESCOPOS, MOTIVO_TEXTO, SITUACAO_TEXTO, horaTexto, primeiroNome } from '../../../lib/carteira/telaTransferencia.js';
import { cn } from '../../../lib/utils.js';
import { CAMPO, CHIP, FIELD_INPUT } from '../estilos.js';
import { Aviso, Bloco, Escolha, Linha, Pilulas } from '../pecas.jsx';

const TIPOS = [{ id: TIPO.CONSULTOR, nome: 'De um consultor' }, { id: TIPO.PROFESSOR, nome: 'De um professor' }];
const MODOS = [{ id: MODO.TOTAL, nome: 'Todos' }, { id: MODO.PORCENTAGEM, nome: 'Uma parte' }, { id: MODO.TURNO, nome: 'Por turno' }];
const NOMES_DOS_TURNOS = TURNOS.map((t) => ({ id: t.id, nome: t.nome.replace(/^./, (c) => c.toUpperCase()) }));

const opcoes = (lista, vazio) => [
  { value: '', label: vazio },
  ...lista.map((o) => ({ value: o.id, label: o.nota ? `${o.nome} (${o.nota})` : o.nome })),
];

function Recentes({ t }) {
  if (t.recentes.estado === 'erro') return <Bloco nome="Últimas transferências"><p className="text-[15px]"><Aviso>Não deu para ler as últimas transferências.</Aviso></p></Bloco>;
  if (!t.recentes.lista.length) return null;
  return (
    <Bloco nome="Últimas transferências" ajuda="Dá para desfazer por 24 horas.">
      {t.recentes.lista.map((r) => (
        <Linha
          key={r.id}
          nome={`${palavraDoTipo(r.tipo, r.total)} de ${primeiroNome(r.deNome)} para ${r.paraNomes.map(primeiroNome).join(', ')}`}
          ajuda={`${horaTexto(r.em)}${r.porNome ? `, por ${primeiroNome(r.porNome)}` : ''}`}
        >
          <Button variant="secondary" size="lg" disabled={t.desfazendo === r.id} onClick={() => t.desfazer(r.id)}>
            <Undo2 data-icon="inline-start" />{t.desfazendo === r.id ? 'Desfazendo…' : 'Desfazer'}
          </Button>
        </Linha>
      ))}
    </Bloco>
  );
}

// O que aconteceu na última: quem passou, quem ficou e por quê.
function Resultado({ r }) {
  return (
    <div role="status" className="mt-7">
      <p className="text-[17px] font-semibold text-tranquilo-texto">
        {palavraDoTipo(r.tipo, r.passados)} de {primeiroNome(r.deNome)} {r.passados === 1 ? 'passou' : 'passaram'}.
      </p>
      {r.pulados?.length > 0 && (
        <>
          <p className="mt-1 text-[15px]">{r.pulados.length} não {r.pulados.length === 1 ? 'passou' : 'passaram'}:</p>
          <ul className="mt-1 text-[14px] text-muted-foreground">
            {r.pulados.slice(0, 30).map((p) => <li key={p.leadId}>{r.nomes.get(p.leadId) || 'Aluno'}: {MOTIVO_TEXTO[p.motivo] || 'não deu'}</li>)}
          </ul>
        </>
      )}
    </div>
  );
}

function Fatias({ t }) {
  const mudar = (i, novo) => { t.setFatias((x) => x.map((f, k) => (k === i ? { ...f, ...novo } : f))); t.limparMarcacao(); };
  return (
    <>
      {t.fatias.map((f, i) => (
        <Linha key={i} nome={i === 0 ? 'Para' : 'E para'} className="max-sm:flex-wrap">
          <Escolha
            nome={`Quem recebe a parte ${i + 1}`} valor={f.para} mudar={(v) => mudar(i, { para: v })}
            opcoes={opcoes(t.recebe.filter((r) => r.id === f.para || !t.fatias.some((y) => y.para === r.id)), 'Escolha quem recebe')}
          />
          <label className="flex items-center gap-1.5 text-[15px] text-muted-foreground">
            <input
              type="number" inputMode="numeric" min={1} max={100} value={f.pct}
              aria-label={`Porcentagem para ${t.nomeDe(f.para) || 'a pessoa'}`}
              onChange={(e) => { const v = Math.round(Number(e.target.value)); mudar(i, { pct: Number.isFinite(v) ? v : 0 }); }}
              className={cn(CAMPO, 'w-16 px-2 text-center tabular-nums')}
            />
            %
          </label>
          {t.fatias.length > 1 && (
            <Button
              variant="ghost" size="icon-lg" className="text-muted-foreground pointer-coarse:size-11" aria-label="Tirar esta pessoa"
              onClick={() => { t.setFatias((x) => x.filter((_, k) => k !== i)); t.limparMarcacao(); }}
            >
              <X aria-hidden="true" />
            </Button>
          )}
        </Linha>
      ))}
      {t.fatias.length < FATIAS_MAX && (
        <Button
          variant="ghost" size="lg" className="-ml-3 mt-1"
          onClick={() => { t.setFatias((x) => [...x, { pct: Math.max(1, 100 - x.reduce((s, y) => s + y.pct, 0)), para: '' }]); t.limparMarcacao(); }}
        >
          <Plus data-icon="inline-start" />Dividir com mais uma pessoa
        </Button>
      )}
    </>
  );
}

function QuemPassa({ t }) {
  const { alunos, carteira } = t;
  const marcados = t.itens.length + t.faltaQuem + t.semModalidade;
  if (carteira.estado === 'lendo') return <p role="status" className="mt-8 text-[16px] text-muted-foreground">Lendo a carteira…</p>;
  if (carteira.estado === 'erro') return <p role="alert" className="mt-8 text-[16px]"><Aviso>Não deu para ler a carteira. Escolha de novo.</Aviso></p>;
  return (
    <Bloco
      nome={`${marcados} de ${alunos.length} marcados`}
      acao={alunos.length > 0 && (
        <Button variant="secondary" size="lg" onClick={() => t.marcarTodos(marcados < alunos.length)}>
          {marcados < alunos.length ? 'Marcar todos' : 'Desmarcar todos'}
        </Button>
      )}
    >
      {alunos.length > 0 && (
        <label className="relative mt-2 mb-2 block">
          <span className="sr-only">Buscar pelo nome</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input type="search" value={t.busca} onChange={(e) => { t.setBusca(e.target.value); t.setPag(1); }} placeholder="Buscar pelo nome" autoComplete="off" className={`${FIELD_INPUT} pl-9`} />
        </label>
      )}
      {t.linhas.length === 0 && <p className="py-4 text-[16px] text-muted-foreground">{alunos.length ? 'Ninguém com esse nome.' : 'Ninguém nessa carteira com esse recorte.'}</p>}
      <ul>
        {t.linhas.map((a) => {
          const d = t.mapa.get(a.id);
          const mod = t.modalidadeDe(a);
          const info = [mod ? t.modNome.get(mod) : null, t.modo === MODO.TURNO ? t.turnoTexto(a) : SITUACAO_TEXTO[a.situacao]].filter(Boolean).join(', ');
          return (
            <li key={a.id} className="flex min-h-[58px] items-center gap-3.5 border-b border-border py-2 last:border-b-0">
              <Checkbox id={`tc-${a.id}`} checked={!!d} onCheckedChange={(v) => t.marcar(a.id, v === true)} />
              <label htmlFor={`tc-${a.id}`} className="min-w-0 flex-1 cursor-pointer">
                <span className="block truncate text-[16px]">{a.nome}</span>
                <span className={cn('block text-[14px] leading-snug', t.semDados.has(a.id) ? 'text-atencao-texto' : 'text-muted-foreground')}>{info}</span>
              </label>
              {d?.para && !d.motivo && <span className="shrink-0 text-[14px] text-muted-foreground">para {primeiroNome(t.nomeDe(d.para))}</span>}
              {d?.motivo === 'modalidade' && <span className="max-w-[40%] text-right text-[14px] text-atencao-texto">{primeiroNome(t.nomeDe(d.para))} não dá essa modalidade</span>}
            </li>
          );
        })}
      </ul>
      {t.total > 1 && (
        <nav className="mt-3 flex items-center justify-end gap-2" aria-label="Páginas">
          <Button variant="ghost" size="icon-lg" className="pointer-coarse:size-11" aria-label="Página anterior" disabled={t.pagAtual <= 1} onClick={() => t.setPag(t.pagAtual - 1)}><ChevronLeft /></Button>
          <span className="text-[14px] text-muted-foreground tabular-nums">{t.pagAtual} de {t.total}</span>
          <Button variant="ghost" size="icon-lg" className="pointer-coarse:size-11" aria-label="Próxima página" disabled={t.pagAtual >= t.total} onClick={() => t.setPag(t.pagAtual + 1)}><ChevronRight /></Button>
        </nav>
      )}
    </Bloco>
  );
}

function Confirmacao({ t }) {
  const professor = t.tipo === TIPO.PROFESSOR;
  return (
    <Dialog open={t.confirmar} onOpenChange={(v) => !t.enviando && t.setConfirmar(v)}>
      <DialogContent showCloseButton={false} className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="text-[19px] font-semibold tracking-[-.01em]">Confirmar a transferência</DialogTitle>
          <DialogDescription className="text-[15px]">{t.resumo}.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-[15px] text-muted-foreground">
          <p>O histórico de cada ficha continua igual. Só {professor ? 'o professor' : 'o responsável'} muda.</p>
          <p>{professor
            ? 'No STRONIX Coach, os alunos aparecem na hora para quem recebe, com os treinos.'
            : 'As vendas já feitas continuam de quem vendeu. As parcelas do Financeiro vão junto.'}</p>
          <p>Dá para desfazer por 24 horas.</p>
        </div>
        <DialogFooter>
          <Button variant="secondary" size="lg" disabled={t.enviando} onClick={() => t.setConfirmar(false)}>Voltar</Button>
          <Button size="lg" aria-disabled={t.enviando} onClick={t.enviar}>{t.enviando ? 'Passando…' : `Passar ${palavraDoTipo(t.tipo, t.itens.length)}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TransferirPagina(props) {
  const t = useTransferencia(props);
  const professor = t.tipo === TIPO.PROFESSOR;
  const partes = t.modo === MODO.PORCENTAGEM;

  return (
    <>
      <div className="mt-6"><Pilulas itens={TIPOS} valor={t.tipo} mudar={t.trocarTipo} rotulo="De quem é a carteira" /></div>
      {t.resultado && <Resultado r={t.resultado} />}

      <Bloco nome="De quem para quem">
        <Linha nome="De">
          <Escolha nome="De quem sai a carteira" valor={t.de} mudar={t.trocarDe} opcoes={opcoes(t.deOpcoes, professor ? 'Escolha o professor' : 'Escolha o consultor')} />
        </Linha>
        {!partes && !t.multiMod && (
          <Linha nome="Para">
            <Escolha nome="Quem recebe" valor={t.paraUnico} mudar={t.setParaUnico} opcoes={opcoes(t.recebe, 'Escolha quem recebe')} />
          </Linha>
        )}
        {!partes && t.multiMod && t.modsComAluno.map((s) => {
          const nome = t.modNome.get(s.modalidadeId) || 'Modalidade';
          return (
            <Linha key={s.modalidadeId} nome={`Para, em ${nome}`}>
              <Escolha
                nome={`Quem recebe em ${nome}`} valor={t.paraPorMod[s.modalidadeId] || ''}
                mudar={(v) => t.setParaPorMod((m) => ({ ...m, [s.modalidadeId]: v }))}
                opcoes={opcoes(s.opcoes, s.opcoes.length ? 'Escolha quem recebe' : 'Ninguém mais dá essa aula')}
              />
            </Linha>
          );
        })}
        {partes && <Fatias t={t} />}
      </Bloco>

      {t.de && (
        <Bloco nome="Quem passa">
          <Linha nome="Entram" className="max-sm:flex-col max-sm:items-start max-sm:gap-2">
            <div role="group" aria-label="O que entra" className="flex flex-wrap gap-2 sm:justify-end">
              {ESCOPOS[t.tipo].map((e) => {
                const on = t.escopos.includes(e.id);
                const n = t.carteira.leads.filter((l) => l[t.campo] === t.de && e.match(l)).length;
                return (
                  <button
                    key={e.id} type="button" aria-pressed={on} className={CHIP}
                    onClick={() => { t.setEscopos((x) => (on ? x.filter((y) => y !== e.id) : [...x, e.id])); t.limparMarcacao(); }}
                  >
                    {e.label}{t.carteira.estado === 'pronta' && <span className="ml-1.5 tabular-nums">{n}</span>}
                  </button>
                );
              })}
            </div>
          </Linha>
          <Linha nome="Como escolher" className="max-sm:flex-col max-sm:items-start max-sm:gap-2">
            <Pilulas itens={t.gestao ? MODOS : MODOS.slice(0, 2)} valor={t.modo} rotulo="Como escolher" mudar={(m) => { t.setModo(m); t.limparMarcacao(); }} />
          </Linha>
          {t.modo === MODO.TURNO && (
            <Linha nome="Turno" ajuda="Quem veio nesse turno em 40% ou mais das vezes, nos últimos 90 dias." className="max-sm:flex-col max-sm:items-start max-sm:gap-2">
              <Pilulas itens={NOMES_DOS_TURNOS} valor={t.turno} rotulo="Turno" mudar={(id) => { t.setTurno(id); t.limparMarcacao(); }} />
            </Linha>
          )}
          {partes && <p className="mt-2 text-[14px] text-muted-foreground">Cada pessoa recebe uma parte parecida com a carteira inteira, com um pouco de cada modalidade e situação.</p>}
        </Bloco>
      )}

      {t.de && <QuemPassa t={t} />}

      {t.de && (
        <div className="sticky -bottom-4 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background py-4 md:-bottom-8">
          <p role="status" className="min-w-0 flex-1 basis-60 text-[15px]">
            {t.falta || `${t.resumo}.`}{!t.falta && t.semModalidade ? ` ${t.semModalidade} não ${t.semModalidade === 1 ? 'passa' : 'passam'}: quem recebe não dá a modalidade.` : ''}
          </p>
          <Button size="lg" aria-disabled={!!t.falta} onClick={() => { if (!t.falta) t.setConfirmar(true); }}>Revisar e passar</Button>
        </div>
      )}

      <Recentes t={t} />
      <Confirmacao t={t} />
    </>
  );
}
