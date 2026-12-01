import { getSafeDateOrNull } from '../src/lib/dates.js';
import { isValidCpf } from '../src/lib/brazilLookups.js';
import { birthIsoOf, isEligibleStudent } from './_referralIdentify.js';

// Quantos clientes ativos o link universal consegue reconhecer hoje. Só leitura:
// quem usa é o scripts/cobertura-link-indicacao.js, antes de ligar o módulo.
// Devolve ids, nunca nome, CPF ou telefone.

// O nascimento tem de estar gravado à meia-noite local de um fuso a oeste de
// Greenwich (02:00 a 05:00 UTC cobre todo o Brasil, o horário de verão antigo
// incluído) ou à meia-noite UTC. Outro horário é dado a conferir: a comparação
// do link lê o dia em UTC, e um fuso a leste de Greenwich cairia na véspera.
const ACCEPTED_UTC_HOURS = new Set([0, 2, 3, 4, 5]);

export function coverageOf(leads, now = new Date()) {
  const out = {
    clientesAtivos: 0,
    prontos: 0,
    semCpf: [],
    cpfSemDigitos: [],
    cpfInvalido: [],
    semNascimento: [],
    nascimentoEstranho: [],
    cpfRepetido: [],
  };
  const porCpf = new Map();
  const completos = [];

  for (const lead of leads) {
    if (!isEligibleStudent(lead, now)) continue;
    out.clientesAtivos += 1;

    const cpfDigits = String(lead.cpfDigits || '');
    const temCpf = cpfDigits.length === 11;
    if (!temCpf) {
      const cpfNoTexto = String(lead.cpf || '').replace(/\D/g, '').length === 11;
      (cpfNoTexto ? out.cpfSemDigitos : out.semCpf).push(lead.id);
    }

    const nascimento = birthIsoOf(lead.birthDate);
    if (!nascimento) {
      out.semNascimento.push(lead.id);
    } else {
      const d = getSafeDateOrNull(lead.birthDate);
      if (d.getUTCMinutes() !== 0 || d.getUTCSeconds() !== 0 || !ACCEPTED_UTC_HOURS.has(d.getUTCHours())) {
        out.nascimentoEstranho.push(lead.id);
      }
    }

    // CPF gravado com dígito verificador errado: o aluno digitaria o CPF certo e
    // não acharia a ficha. O Cadastro da ficha deixa gravar CPF inválido.
    const cpfValido = temCpf && isValidCpf(cpfDigits);
    if (temCpf && !cpfValido) out.cpfInvalido.push(lead.id);
    if (temCpf) porCpf.set(cpfDigits, [...(porCpf.get(cpfDigits) || []), lead.id]);
    if (cpfValido && nascimento) completos.push(lead.id);
  }

  for (const ids of porCpf.values()) if (ids.length > 1) out.cpfRepetido.push(...ids);
  const repetidos = new Set(out.cpfRepetido);
  out.prontos = completos.filter((id) => !repetidos.has(id)).length;
  return out;
}
