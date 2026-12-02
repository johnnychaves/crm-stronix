// O botão desligado dos pop-ups usa aria-disabled, e não disabled, para o foco
// não cair no body (ver "Padrão de UI" no CLAUDE.md). Desligado é os dois juntos:
// aria-disabled="true" e o botão ainda focável.
export const desligado = (b) => b.getAttribute('aria-disabled') === 'true' && !b.disabled;
