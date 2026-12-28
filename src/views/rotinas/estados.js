// Os estados da tarefa ('done', 'doneLate', 'late', 'now', 'later' e 'open', os
// da regra do dia em src/lib/rotinas.js). Verde é feita, vermelho é atrasada,
// laranja é a de agora, e o resto é cinza.
export const CIRCULO = {
  done: 'border-tranquilo bg-tranquilo text-background',
  doneLate: 'border-tranquilo bg-tranquilo text-background',
  late: 'border-grave',
  now: 'border-primary ring-4 ring-primary/15',
};
export const TEXTO_DO_ESTADO = {
  done: 'text-tranquilo-texto',
  doneLate: 'text-atencao-texto',
  late: 'font-medium text-grave-texto',
  now: 'font-medium text-marca-texto',
};
