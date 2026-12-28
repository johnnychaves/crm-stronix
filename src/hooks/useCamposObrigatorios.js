// O que os campos do Cadastro obrigatório fazem, sem o desenho: o erro que só aparece depois
// de a pessoa sair do campo, a busca do CEP e o aviso de quem é menor pela data. O Novo lead
// (CamposObrigatorios) e o Lançar contrato da Gestão (CamposDaMatricula) dividem.
import { useRef, useState } from 'react';
import { lookupCep } from '../lib/brazilLookups.js';
import { ENDERECO, problemaDoCampo } from '../lib/cadastroObrigatorio.js';
import { turnedAdult } from '../lib/guardian.js';

export const SEXOS = ['Feminino', 'Masculino', 'Outro'];
export const formatCep = (v) => String(v ?? '').replace(/\D/g, '').slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
export const opcoesDe = (lista) => (lista || []).map((o) => (typeof o === 'string' ? { valor: o, nome: o } : o));
export const falaDosDias = (n) => (n === 1 ? '1 dia por semana' : `${n} dias por semana`);

export function useCamposObrigatorios({ ids, form, onChange, hoje }) {
  const [tocado, setTocado] = useState({});
  const [cep, setCep] = useState(''); // '', 'buscando' ou 'nao-achou'
  const pedidoDoCep = useRef('');
  const tem = (id) => ids.includes(id);

  const mudarCep = async (digitado) => {
    const valor = formatCep(digitado);
    onChange({ cep: valor });
    pedidoDoCep.current = valor;
    if (valor.replace(/\D/g, '').length !== 8) { setCep(''); return; }
    setCep('buscando');
    const achado = await lookupCep(valor);
    if (pedidoDoCep.current !== valor) return;
    if (!achado) { setCep('nao-achou'); return; }
    setCep('');
    // O CEP único da cidade não traz rua nem bairro: fica o que a pessoa digitou.
    onChange(Object.fromEntries(Object.entries({
      street: achado.street, neighborhood: achado.neighborhood, city: achado.city, state: achado.state,
    }).filter(([, v]) => v)));
  };

  return {
    tem,
    cep,
    mudarCep,
    tocar: (chave) => setTocado((t) => ({ ...t, [chave]: true })),
    erroDe: (id, chave) => (tocado[chave] && String(form[chave] ?? '').trim() ? problemaDoCampo(id, form, hoje) : null),
    erroDoResponsavel: tocado.guardianCpf && form.guardianCpf ? problemaDoCampo('cpf', { cpf: form.guardianCpf }) : null,
    comEndereco: ids.some((id) => ENDERECO.includes(id)),
    menorPelaData: tem('nascimento') && !form.isMinor && !problemaDoCampo('nascimento', form, hoje)
      // O isMinorNow pede o responsável já cadastrado, que é justamente o que falta aqui.
      && !turnedAdult({ isMinor: true, birthDate: new Date(`${form.birthDate}T00:00:00`) }, new Date(`${hoje}T12:00:00`)),
  };
}
