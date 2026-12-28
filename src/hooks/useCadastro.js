// As regras do cadastro da pessoa que as duas telas dividem: a aba Cadastro do
// Stronilead (components/profile/cadastro/) e a gaveta da Gestão
// (views/ficha/CadastroEmGaveta.jsx). Mudou uma regra aqui, muda nas duas.
import { useState } from 'react';
import { zapMatchKey } from '../../api/_zapPhone.js';
import { isCepComplete, isCpfComplete, isValidCpf, lookupCep } from '../lib/brazilLookups.js';
import { fromDateInputValue, toDateInputValue } from '../lib/dates.js';
import { adultSince } from '../lib/guardian.js';
import { sameContactPhone } from '../lib/leadDerived.js';
import { phoneNoticeLines } from '../lib/phoneNotice.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { findDuplicateLeadRemote, useDuplicateLead } from './useDuplicateLead.js';
import { useGuardianMatches } from './useGuardianMatches.js';

const digitsOf = (v) => String(v || '').replace(/\D/g, '');

// Conferência fresca, na hora de salvar: o aviso do campo tem debounce, e o
// número pode ter virado de outro lead com o cadastro aberto. Só confere quando
// a chave do telefone mudou. Devolve a frase do aviso, ou null.
export async function whatsappDeOutroLead({ db, lead, whatsapp }) {
  if (zapMatchKey(whatsapp) === zapMatchKey(lead.whatsapp)) return null;
  const dup = await findDuplicateLeadRemote({ db, phoneDigits: digitsOf(whatsapp), excludeId: lead.id });
  if (!dup) return null;
  const ownerLabel = dup.consultantName ? ` (consultor: ${dup.consultantName})` : '';
  return `Esse WhatsApp já é de outro lead: ${dup.name}${ownerLabel}.`;
}

// Os avisos da Identidade enquanto a pessoa digita.
export function useAvisosDaIdentidade({ form, lead, db }) {
  const linked = Boolean(form.guardianLeadId);
  const guardianDigits = digitsOf(form.guardianPhone);
  const guardianTooShort = guardianDigits.length > 0 && guardianDigits.length < 10;
  // Vinculado, o número é do próprio cadastro dele: o aviso de "já existe" só repetiria.
  const guardianMatches = useGuardianMatches({ db, phoneDigits: form.isMinor && !linked ? guardianDigits : '', excludeId: lead.id });
  const guardianNotice = phoneNoticeLines({ field: 'guardian', ...guardianMatches });
  // O WhatsApp do aluno pode ser o número de um responsável de outro menor
  // (irmãos, ou o adulto que cadastra os filhos). Só avisa, não barra.
  // withOwner: false porque o dono do número é o useDuplicateLead que procura.
  const studentDigits = digitsOf(form.whatsapp);
  const ownMatches = useGuardianMatches({ db, phoneDigits: studentDigits, excludeId: lead.id, withOwner: false });
  // Número trocado para o de outro lead não salva, como no Novo lead. Foi pela
  // edição que nasceu a cópia da Maria Fernanda na Shape One (29/09/2026). Só
  // confere quando a chave do telefone mudou: o par que já divide um número
  // continua salvando, e pôr o nono dígito no mesmo número não é troca. A
  // conferência fresca, que barra o Salvar, é o whatsappDeOutroLead.
  const numberChanged = zapMatchKey(form.whatsapp) !== zapMatchKey(lead.whatsapp);
  const { duplicate } = useDuplicateLead({ db, phoneDigits: numberChanged ? studentDigits : '', excludeId: lead.id });
  const ownNotice = duplicate ? [] : phoneNoticeLines({ field: 'own', ...ownMatches });
  // O aluno não pode ter o mesmo número do responsável: recriaria o problema que
  // a chave de menor resolve. O Salvar fica barrado por sectionIssue; aqui é o aviso.
  const sameAsGuardian = form.isMinor && sameContactPhone(form.whatsapp, form.guardianPhone);
  const cpfInvalid = isCpfComplete(form.cpf) && !isValidCpf(form.cpf);
  const guardianCpfInvalid = isCpfComplete(form.guardianCpf) && !isValidCpf(form.guardianCpf);
  // form.adultSince só diz que a chave estava ligada na abertura e a pessoa já
  // tinha 18 anos; a data mostrada sai do nascimento ATUAL do campo.
  const currentAdultSince = form.adultSince ? adultSince(fromDateInputValue(form.birthDate)) : null;
  // `new Date()` e não `Date.now()`: o eslint react-hooks/purity barra o segundo no render.
  const stillAdultByDate = Boolean(currentAdultSince) && new Date() >= currentAdultSince;
  const adultNote = !currentAdultSince
    ? null
    : stillAdultByDate
      ? `Fez 18 anos em ${toDateInputValue(currentAdultSince).split('-').reverse().join('/')}.`
      : (form.isMinor ? null : 'Pela data, é menor. Ligue a chave se o contato for o responsável.');
  return { linked, guardianDigits, guardianTooShort, guardianNotice, duplicate, ownNotice, sameAsGuardian, cpfInvalid, guardianCpfInvalid, adultNote };
}

// O CEP completo preenche rua, bairro, cidade e UF, sem apagar o que o serviço
// não devolve.
export function useBuscaDoCep({ cep, setForm }) {
  const toast = useToast();
  const [cepBusy, setCepBusy] = useState(false);
  const onCepBlur = async () => {
    if (!isCepComplete(cep)) return;
    setCepBusy(true);
    const r = await lookupCep(cep);
    setCepBusy(false);
    if (r) {
      setForm((f) => ({
        ...f, street: r.street || f.street, neighborhood: r.neighborhood || f.neighborhood,
        city: r.city || f.city, state: r.state || f.state,
      }));
    } else {
      toast.warning('CEP não encontrado. Confira o número.');
    }
  };
  return { cepBusy, onCepBlur };
}
