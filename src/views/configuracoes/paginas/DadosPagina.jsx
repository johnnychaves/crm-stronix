// Academia → Dados da academia: cada campo grava ao sair dele. O CNPJ completo
// traz a razão social e o CEP traz a rua, sem apagar o que já estava escrito.
import { useState } from 'react';
import { isCepComplete, isCnpjComplete, isCpfComplete, isValidCpf, lookupCep, lookupCnpj } from '../../../lib/brazilLookups.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { usePerfilDaAcademia } from '../../../hooks/usePerfilDaAcademia.js';
import { Aviso, Bloco, CampoQueGrava, Linha } from '../pecas.jsx';

const BLOCOS = [
  ['Identificação', [
    ['cnpjCpf', 'CNPJ', 'Traz a razão social da Receita.'],
    ['legalName', 'Razão social'],
    ['tradeName', 'Nome fantasia', 'Se ficar vazio, vale a razão social.', true],
  ]],
  ['Responsável', [
    ['responsibleName', 'Nome'],
    ['responsibleCpf', 'CPF'],
    ['responsibleBirth', 'Nascimento'],
  ]],
  ['Contato', [
    ['whatsapp', 'WhatsApp'],
    ['phone', 'Telefone'],
    ['email', 'E-mail'],
  ]],
  ['Endereço', [
    ['cep', 'CEP', 'Traz a rua, o bairro e a cidade.'],
    ['street', 'Rua'],
    ['number', 'Número'],
    ['complement', 'Complemento', null, true],
    ['neighborhood', 'Bairro'],
    ['city', 'Cidade'],
    ['state', 'UF'],
  ]],
];

const DETALHES = {
  email: { type: 'email' }, whatsapp: { type: 'tel' }, phone: { type: 'tel' },
  responsibleBirth: { type: 'date' }, state: { maxLength: 2 },
};

// No celular o campo de texto vai para baixo do nome, na largura toda.
const CAMPO_EMBAIXO = 'max-sm:flex-col max-sm:items-stretch max-sm:gap-1.5 max-sm:[&_input]:w-full max-sm:[&_input]:text-left';

// O que a consulta trouxe, sem trocar por vazio o que já estava escrito.
const soComValor = (campos) => Object.fromEntries(Object.entries(campos).filter(([, v]) => v));

export function DadosPagina() {
  const toast = useToast();
  const { form, estado, gravar } = usePerfilDaAcademia();
  const [buscando, setBuscando] = useState('');

  if (estado === 'lendo') return <p className="mt-7 text-[15px] text-muted-foreground">Lendo os dados…</p>;
  if (estado === 'erro') return <p role="alert" className="mt-7 text-[15px] text-grave-texto">Não deu para ler os dados da academia. Recarregue a página.</p>;

  const buscar = async (campo, consulta, naoAchou) => {
    setBuscando(campo);
    const r = await consulta();
    setBuscando('');
    if (!r) toast.warning(naoAchou);
    return r ? soComValor(r) : {};
  };

  const gravarCampo = async (campo, texto) => {
    if (campo === 'responsibleCpf' && texto && !(isCpfComplete(texto) && isValidCpf(texto))) {
      toast.warning('Esse CPF não é válido. Confira os números.');
      return false;
    }
    if (campo === 'cnpjCpf' && isCnpjComplete(texto)) {
      const r = await buscar(campo, () => lookupCnpj(texto), 'CNPJ não encontrado na Receita. Confira o número.');
      return gravar({ cnpjCpf: texto, ...soComValor({ legalName: r.legalName, tradeName: r.tradeName }) });
    }
    if (campo === 'cep' && isCepComplete(texto)) {
      const r = await buscar(campo, () => lookupCep(texto), 'CEP não encontrado. Confira o número.');
      return gravar({ cep: texto, ...soComValor({ street: r.street, neighborhood: r.neighborhood, city: r.city, state: r.state }) });
    }
    return gravar({ [campo]: campo === 'state' ? texto.toUpperCase() : texto });
  };

  const falta = BLOCOS.flatMap(([, campos]) => campos).filter(([k, , , opcional]) => !opcional && !String(form[k] || '').trim()).length;

  return (
    <>
      {falta > 0 && <p className="mt-6 text-[15px]"><Aviso>{falta === 1 ? 'Falta 1 campo' : `Faltam ${falta} campos`}</Aviso></p>}
      {BLOCOS.map(([nome, campos]) => (
        <Bloco key={nome} nome={nome}>
          {campos.map(([k, rotulo, ajuda, opcional]) => (
            <Linha key={k} nome={rotulo} ajuda={buscando === k ? 'Buscando…' : ajuda} className={CAMPO_EMBAIXO}>
              <CampoQueGrava
                {...DETALHES[k]} nome={rotulo} valor={String(form[k] ?? '')}
                placeholder={opcional ? 'Opcional' : 'Falta preencher'} gravar={(t) => gravarCampo(k, t)}
              />
            </Linha>
          ))}
        </Bloco>
      ))}
    </>
  );
}
