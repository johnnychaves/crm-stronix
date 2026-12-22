// As Pesquisas (NPS) como item da Loja da STRONIX Gestão (Johnny, 22/12/2026:
// "ela vai ser ativada na loja também"). A chave mora em
// stronix_config/pesquisas e vale para tudo junto: o menu Pesquisas, o app do
// aluno, o link e o QR de cada professor e os avisos no celular. Desligar não
// apaga nada: a pesquisa aberta sai do ar e volta com a chave, se ainda estiver
// no prazo.
//
// Puro e sem import, porque a api/ lê (api/_npsDados.js).

export const CONFIG_PESQUISAS_ID = 'pesquisas';

// Só o `true` gravado liga: sem documento, ou com outro valor, é desligada.
export const pesquisasLigadas = (dados) => dados?.ligada === true;

// Até quando o item Pesquisas do menu leva o balão "Novo".
export const PESQUISAS_NOVO_ATE = '2027-01-31';
