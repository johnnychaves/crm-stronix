import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/gestao/popover.jsx';
import { Bloco, Linha, LinhaQueAbre } from '../../configuracoes/pecas.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useCarreira } from '../../../hooks/useCarreira.js';
import { gravarTrilhaDaPessoa, salvarTrilha, tirarDoPlano } from '../../../lib/carreiraWrites.js';
import { novaTrilha, pessoasDaTrilha, pessoasPorNivel, totalDePessoas } from '../../../lib/carreira/rascunho.js';
import { podeTrocarNivel } from '../../../lib/acesso.js';
import { hrefFor } from '../../../lib/routes.js';
import { maiuscula, pessoasTexto } from './carreiraTexto.js';
import { TrilhaEditor } from './TrilhaEditor.jsx';

// Configurações → Plano de carreira (spec 2026-11-26-plano-de-carreira-
// configuravel, mockup A). Sem trilha no endereço, a lista das trilhas; com
// ela, o editor. O id que não existe (ou de trilha arquivada) cai na lista. A
// trilha nova vive no estado da seção até salvar: o F5 antes disso a perde.
// Abrir a trilha empilha no histórico (link), trocar de aba troca a entrada
// (`onAba`, o goToSub do App), e arquivar ou descartar a nova voltam à lista
// com replace.
function NovaTrilha({ onCriar }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="lg"><Plus data-icon="inline-start" /> Nova trilha</Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-1.5">
        <p className="px-2.5 pb-1 pt-1.5 text-[13px] font-semibold text-muted-foreground">Para quem é a trilha?</p>
        {[['professor', 'Para professores'], ['consultor', 'Para consultores']].map(([base, rotulo]) => (
          <button
            key={base}
            type="button"
            onClick={() => onCriar(base)}
            className="flex w-full items-center rounded-xl px-2.5 py-2 text-left text-[15px] font-medium outline-none hover:bg-muted focus-visible:anel-foco"
          >
            {rotulo}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export function CarreiraSettingsSection({ db, appUser, usersList, listenersActive, tenantSlug, trilhaId, trilhaAba, onAba }) {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { professores, modalities } = useGeneralConfig();
  const { carreira, trilhas } = useCarreira({ db, listenersActive });
  const [nova, setNova] = useState(null);

  const listaHref = hrefFor(tenantSlug, 'settings', { sub: 'carreira' });
  const trilhaHref = (id) => hrefFor(tenantSlug, 'settings', { sub: 'carreira', trilhaId: id });
  const pessoasDe = (t) => pessoasPorNivel(t, { professores, usuarios: usersList });
  const voltarALista = () => navigate(listaHref, { replace: true, state: location.state });

  if (!trilhas) return <p className="text-[14px] text-muted-foreground">Carregando as trilhas…</p>;
  // Sem a leitura, `trilhas` são as padrão: editar e salvar daqui gravaria por
  // cima da trilha da academia.
  if (carreira?.erro) return (
    <p role="alert" className="text-[14px] font-semibold text-grave-texto">Não deu para ler as trilhas gravadas. Recarregue a página.</p>
  );

  const outrasDe = (id) => trilhas.filter((t) => t.id !== id);
  const gravada = trilhaId ? (trilhas.find((t) => t.id === trilhaId && !t.arquivada) ?? null) : null;
  const aberta = gravada ?? (trilhaId && nova?.id === trilhaId ? nova : null);

  const falhou = (err, texto) => {
    console.error(texto, err);
    toast.error(err?.paraTela ? err.message : texto);
  };

  // A aba Pessoas grava no cadastro da pessoa, na hora. Devolvem se gravou,
  // como o onSalvar do balão "Trilha e nível" espera.
  const podeMudar = (pessoa) => podeTrocarNivel(appUser, pessoa);
  const gravarPessoa = async (pessoa, dados) => {
    if (!podeMudar(pessoa)) return false;
    try {
      await gravarTrilhaDaPessoa(db, pessoa, dados);
      toast.success('Trilha e nível salvos.');
      return true;
    } catch (err) {
      falhou(err, 'Não deu para salvar. Tente de novo.');
      return false;
    }
  };
  const tirarPessoa = async (pessoa) => {
    if (!podeMudar(pessoa)) return false;
    try {
      await tirarDoPlano(db, pessoa);
      toast.success(`${pessoa.nome || 'A pessoa'} saiu do plano de carreira.`);
      return true;
    } catch (err) {
      falhou(err, 'Não deu para tirar do plano. Tente de novo.');
      return false;
    }
  };

  if (aberta) {
    const pessoas = pessoasDe(gravada ?? aberta);
    const salvar = (rascunho) => salvarTrilha(db, {
      trilha: rascunho, gravada, outras: outrasDe(rascunho.id), pessoasPorNivel: pessoas, appUser,
    });
    const arquivar = async () => {
      try {
        await salvarTrilha(db, { trilha: { ...gravada, arquivada: true }, gravada, outras: outrasDe(gravada.id), pessoasPorNivel: pessoas, appUser });
        toast.success('Trilha arquivada.');
        voltarALista();
      } catch (err) {
        falhou(err, 'Não deu para arquivar a trilha. Tente de novo.');
      }
    };
    return (
      <div className="flex flex-col gap-4">
        <TrilhaEditor
          key={aberta.id}
          inicial={aberta}
          gravada={gravada}
          outras={outrasDe(aberta.id)}
          pessoas={pessoas}
          aba={trilhaAba === 'regras' || (trilhaAba === 'pessoas' && gravada) ? trilhaAba : 'metas'}
          equipe={gravada ? pessoasDaTrilha(gravada, { professores, usuarios: usersList }) : null}
          podeMudarPessoa={podeMudar}
          onGravarPessoa={gravarPessoa}
          onTirarPessoa={tirarPessoa}
          onAba={(a) => onAba(aberta.id, a)}
          voltarHref={listaHref}
          modalities={modalities}
          onSalvar={salvar}
          onArquivar={arquivar}
          onDescartarNova={() => {
            setNova(null);
            voltarALista();
          }}
        />
      </div>
    );
  }

  const criar = (base) => {
    const t = novaTrilha(base, trilhas);
    setNova(t);
    navigate(trilhaHref(t.id));
  };
  const desarquivar = async (t) => {
    try {
      await salvarTrilha(db, { trilha: { ...t, arquivada: false }, gravada: t, outras: outrasDe(t.id), pessoasPorNivel: pessoasDe(t), appUser });
      toast.success('Trilha desarquivada.');
    } catch (err) {
      falhou(err, 'Não deu para desarquivar a trilha. Tente de novo.');
    }
  };
  const ativas = trilhas.filter((t) => !t.arquivada);
  const arquivadas = trilhas.filter((t) => t.arquivada);

  return (
    <>
      <Bloco ajuda="Cada trilha tem os níveis, o que conta para subir e a meta de cada nível." acao={<NovaTrilha onCriar={criar} />}>
        <ul>
          {ativas.map((t) => (
            <LinhaQueAbre
              key={t.id}
              to={trilhaHref(t.id)}
              nome={t.nome}
              sub={t.niveis.map((n) => n.nome).join(', ')}
              valor={maiuscula(pessoasTexto(totalDePessoas(pessoasDe(t))))}
            />
          ))}
        </ul>
      </Bloco>
      {arquivadas.length > 0 && (
        <Bloco nome="Arquivadas">
          {arquivadas.map((t) => (
            <Linha key={t.id} nome={t.nome} ajuda={`${maiuscula(pessoasTexto(totalDePessoas(pessoasDe(t))))} nesta trilha`}>
              <Button variant="secondary" size="lg" onClick={() => desarquivar(t)}>Desarquivar</Button>
            </Linha>
          ))}
        </Bloco>
      )}
    </>
  );
}
