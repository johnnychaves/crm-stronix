// Leads e alunos → Faltas e risco: quando o aluno que sumiu vira chamada para o
// professor e quando quem ainda vem entra em risco (specs
// 2026-10-02-professor-e-faltosos e 2026-12-01-risco-de-abandono). Grava
// stronix_config/faltosos com merge, um campo por vez.
//
// Com a catraca conectada (ultimaContaCatraca, gravado pela conta diária), as
// faltas saem dela e o risco aparece. Sem catraca, elas vêm das planilhas da
// Next Fit: aí a página tem a importação, os professores de lá e quem não foi
// achado.
//
// Só o gestor vê (importaFaltosos), e só com a configuração já lida, para
// ninguém gravar o padrão por cima do que a academia tem.
import { lazy, Suspense, useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import { collection, doc, documentId, getDocs, query, setDoc, serverTimestamp, where } from 'firebase/firestore';
import { appId, CONFIG_PATH, CONFIG_FALTOSOS_ID, FALTOSOS_PATH, LEADS_PATH } from '../../../lib/firebase.js';
import { chunk } from '../../../lib/operacional/queries.js';
import { useRegistroDaImportacao } from '../../../hooks/useRegistroDaImportacao.js';
import { configDasTelas } from '../../../lib/faltosos/configFaltosos.js';
import { hojeEmBrasilia } from '../../../lib/faltosos/dias.js';
import { importaFaltosos, lembreteExportacao, resumoDaUltimaImportacao } from '../../../lib/faltosos/abaFaltosos.js';
import {
  MARCOS_MAX, adicionarMarco, removerMarco, trocarMarco, validarJanelaUrgente, trocarLigacaoProfessor,
  ligacoesEmOrdem, opcoesDeProfessor, validarCampoDoRisco,
} from '../../../lib/faltosos/configuracoes.js';
import { normalizarRisco } from '../../../lib/faltosos/risco.js';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { Button } from '../../../components/gestao/button.jsx';
import { Switch } from '../../../components/gestao/switch.jsx';
import { AoLadoDoTitulo, Bloco, CampoQueGrava, Escolha, Linha, ListaDeDias } from '../pecas.jsx';

// Carregada só quando abre: ela traz o motor da importação e lê os caminhos do
// Firestore já ao carregar o arquivo, o que quebraria todo teste que troca o
// firebase.js por um dublê sem eles.
const ImportarPlanilhasDialog = lazy(() => import('../../faltosos/importacao/ImportarPlanilhasDialog.jsx')
  .then((m) => ({ default: m.ImportarPlanilhasDialog })));

const CHAMADA = { nome: 'chamada', genero: 'a' };

// Os alunos faltando sem professor, com o nome lido do lead, em lotes de 30.
// `releitura` muda a cada importação ou conta da catraca.
function useSemProfessor({ db, enabled, releitura }) {
  const [nomes, setNomes] = useState([]);
  useEffect(() => {
    if (!db || !enabled) return undefined;
    let vivo = true;
    const col = (path) => collection(db, 'artifacts', appId, 'public', 'data', path);
    (async () => {
      const snap = await getDocs(query(col(FALTOSOS_PATH), where('professorId', '==', null)));
      const ids = snap.docs.filter((d) => d.data().status === 'faltando').map((d) => d.id);
      const lidos = [];
      for (const lote of chunk(ids, 30)) {
        const leads = await getDocs(query(col(LEADS_PATH), where(documentId(), 'in', lote)));
        leads.docs.forEach((d) => lidos.push(d.data().name || 'Sem nome'));
      }
      if (vivo) setNomes(lidos.sort((a, b) => a.localeCompare(b, 'pt-BR')));
    })().catch(() => {});
    return () => { vivo = false; };
  }, [db, enabled, releitura]);
  return nomes;
}

export function FaltasPagina({ db, appUser }) {
  const toast = useToast();
  const { professores, faltosos } = useGeneralConfig();
  const {
    marcos, janelaUrgenteDias, professorLinks, ultimaImportacao, ultimaContaCatraca = null, pronta, erro, risco: riscoLido,
  } = configDasTelas(faltosos);
  const catraca = Boolean(ultimaContaCatraca);
  const [importando, setImportando] = useState(false);
  const [hojeDia] = useState(() => hojeEmBrasilia());
  const visivel = importaFaltosos(appUser) && pronta && !erro;
  const registro = useRegistroDaImportacao({ db, id: visivel && !catraca ? ultimaImportacao?.id : null });
  const semProfessor = useSemProfessor({ db, enabled: visivel, releitura: ultimaContaCatraca ?? ultimaImportacao?.id ?? null });
  const naoAchados = catraca ? [] : registro?.naoLigados || [];

  if (!importaFaltosos(appUser)) return null;
  if (!pronta) return <p className="mt-7 text-[15px] text-muted-foreground">Lendo as regras de falta…</p>;
  if (erro) {
    return (
      <p role="alert" className="mt-7 text-[15px] text-grave-texto">
        Não deu para ler a configuração dos faltosos. Recarregue a página.
      </p>
    );
  }

  const risco = normalizarRisco(riscoLido);
  const proxima = catraca ? 'Vale a partir da próxima conta.' : 'Vale a partir da próxima importação.';

  // A ref é montada na hora de gravar, não no render: render não toca no SDK.
  const salvar = async (campos, falha) => {
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_FALTOSOS_ID),
        { ...campos, updatedAt: serverTimestamp() },
        { merge: true }
      );
      toast.success(`Salvo. ${proxima}`);
      return true;
    } catch (err) {
      console.error(err);
      toast.error(falha);
      return false;
    }
  };

  const salvarMarcos = (r) => {
    if (r.erro) { toast.warning(r.erro); return false; }
    return salvar({ marcos: r.marcos }, 'Não foi possível salvar os marcos de falta.');
  };
  const salvarJanela = (texto) => {
    const r = validarJanelaUrgente(texto);
    if (r.erro) { toast.warning(r.erro); return false; }
    if (r.dias === janelaUrgenteDias) return false;
    return salvar({ janelaUrgenteDias: r.dias }, 'Não foi possível salvar a janela do urgente.');
  };
  const salvarRisco = (campo, texto) => {
    const r = validarCampoDoRisco(risco, campo, texto);
    if (r.erro) { toast.warning(r.erro); return false; }
    if (r.valor === risco[campo]) return false;
    return salvar({ risco: { [campo]: r.valor } }, 'Não foi possível salvar o risco de abandono.');
  };

  const linhaDoRisco = (campo, nome, sufixo, ajuda) => (
    <Linha nome={nome} ajuda={ajuda}>
      <CampoQueGrava numero nome={nome} sufixo={sufixo} valor={String(risco[campo])} gravar={(t) => salvarRisco(campo, t)} />
    </Linha>
  );

  const ligacoes = ligacoesEmOrdem(professorLinks);
  const resumo = resumoDaUltimaImportacao(ultimaImportacao);
  const lembrete = lembreteExportacao({ marcos, ultimaImportacao, hojeDia });

  return (
    <>
      {!catraca && (
        <>
          <AoLadoDoTitulo>
            <Button size="lg" onClick={() => setImportando(true)}>
              <Upload data-icon="inline-start" aria-hidden="true" />Importar planilhas
            </Button>
          </AoLadoDoTitulo>
          <Bloco nome={resumo ? `Última importação: ${resumo.quando}` : 'Nenhuma importação ainda'} ajuda={resumo ? `${resumo.faltantes} · ${resumo.presencas}` : null}>
            <p className="max-w-[62ch] text-[14px] leading-snug text-muted-foreground">
              Como exportar da Next Fit. {lembrete.faltantes} {lembrete.presencas}
            </p>
          </Bloco>
        </>
      )}

      <Bloco nome="Sem vir" ajuda="O aluno entra na Meta do professor nestes dias.">
        <ListaDeDias
          que={CHAMADA} novo="Nova chamada" valores={marcos} max={MARCOS_MAX}
          trocar={(antigo, t) => salvarMarcos(trocarMarco(marcos, antigo, t))}
          tirar={(n) => salvarMarcos(removerMarco(marcos, n))}
          incluir={(t) => salvarMarcos(adicionarMarco(marcos, t))}
        />
        <Linha className="mt-2 border-t" nome="Urgente se o contrato vence em" ajuda="Sobe para o topo da lista do professor.">
          <CampoQueGrava numero nome="Urgente se o contrato vence em" sufixo="dias" valor={String(janelaUrgenteDias)} gravar={salvarJanela} />
        </Linha>
      </Bloco>

      {catraca && (
        <>
          <Bloco nome="Risco de quem diminuiu" ajuda="Quem vinha sempre e caiu. É sempre risco alto.">
            {linhaDoRisco('vinhaSemana', 'Vinha pelo menos', 'por semana', 'Em três das quatro semanas anteriores.')}
            {linhaDoRisco('caiuSemana', 'Caiu para até', 'por semana', 'Por duas semanas seguidas.')}
          </Bloco>
          <Bloco nome="Risco do aluno novo" ajuda="Conta as vezes que ele veio nas últimas duas semanas.">
            {linhaDoRisco('diasNovo', 'É aluno novo até', 'dias', 'Depois da primeira matrícula.')}
            {linhaDoRisco('novoAlto', 'Risco alto com até', 'vezes')}
            {linhaDoRisco('novoMedio', 'Risco médio com até', 'vezes')}
            <Linha nome="Chamar também no risco médio" ajuda="O risco alto já entra na Meta do professor.">
              <Switch
                aria-label="Chamar também no risco médio" checked={risco.tarefaMedio}
                onCheckedChange={(v) => salvar({ risco: { tarefaMedio: v } }, 'Não foi possível salvar o risco de abandono.')}
              />
            </Linha>
          </Bloco>
        </>
      )}

      {!catraca && (
        <Bloco nome="Professores da Next Fit" ajuda="Cada nome que vem no relatório Faltantes aponta para um professor daqui. Sem professor, o aluno fica com o gestor.">
          {ligacoes.length === 0 && <p className="py-3 text-[15px] text-muted-foreground">Os nomes aparecem depois da primeira importação.</p>}
          {ligacoes.map((l) => (
            <Linha key={l.nome} nome={l.nome}>
              <Escolha
                nome={`Professor ligado a ${l.nome}`} valor={l.professorId ?? ''} opcoes={opcoesDeProfessor(professores, l.professorId)}
                mudar={(id) => salvar({ professorLinks: trocarLigacaoProfessor(professorLinks, l.nome, id) }, 'Não foi possível salvar a ligação do professor.')}
              />
            </Linha>
          ))}
        </Bloco>
      )}

      {semProfessor.length > 0 && (
        <Bloco
          nome={`Sem professor (${semProfessor.length})`}
          ajuda={catraca ? 'Estão faltando e ninguém os chama. Escolha o professor na ficha do aluno.' : 'Estão faltando e ninguém os chama. Ligue o professor da Next Fit logo acima.'}
        >
          <ul>
            {semProfessor.map((nome, i) => <li key={`${nome}-${i}`} className="border-b border-border py-2.5 text-[16px] last:border-b-0">{nome}</li>)}
          </ul>
        </Bloco>
      )}

      {naoAchados.length > 0 && (
        <Bloco nome={`Não achados (${naoAchados.length})`} ajuda="Nenhum cliente tem esse nome ou telefone. Ligue na próxima importação.">
          <ul>
            {naoAchados.map((n, i) => (
              <li key={`${n.nome}-${i}`} className="flex items-baseline justify-between gap-4 border-b border-border py-2.5 text-[16px] last:border-b-0">
                <span className="min-w-0 truncate">{n.nome}</span>
                <span className="shrink-0 text-[14px] text-muted-foreground">
                  {[n.telefone, n.relatorio === 'faltantes' ? 'no Faltantes' : 'no Presenças'].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </Bloco>
      )}

      <p className="mt-6 text-[14px] text-muted-foreground">
        {catraca ? 'O que mudar aqui vale a partir da conta da manhã seguinte.' : 'O que mudar aqui vale a partir da próxima importação.'}
      </p>

      {importando && (
        <Suspense fallback={null}>
          <ImportarPlanilhasDialog appUser={appUser} db={db} onClose={() => setImportando(false)} />
        </Suspense>
      )}
    </>
  );
}
