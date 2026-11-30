import { hasPhone } from './guardian.js';
import { formatPhone } from './masks.js';

// Os campos do formulário que a escolha de um cadastro como responsável
// preenche (ficha e Novo lead). Sem telefone de verdade no cadastro dele (10
// dígitos ou mais), o telefone fica vazio para digitar. Fica fora de guardian.js
// porque a api/ lê aquele arquivo e ele não importa nada além de dates.js.
export const guardianFieldsFrom = (lead) => ({
  guardianName: lead.name || '',
  guardianPhone: hasPhone(lead.whatsapp) ? formatPhone(lead.whatsapp) : '',
  guardianLeadId: lead.id,
});
