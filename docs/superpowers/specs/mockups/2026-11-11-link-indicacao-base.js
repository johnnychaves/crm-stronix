// Comportamento compartilhado dos mockups do link universal de indicação.
// Só simula o desenho: nenhum dado sai da página.
(() => {
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const digits = (v) => v.replace(/\D/g, '');

  const masks = {
    cpf: (v) => digits(v).slice(0, 11)
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4'),
    date: (v) => digits(v).slice(0, 8)
      .replace(/(\d{2})(\d)/, '$1/$2')
      .replace(/(\d{2})\/(\d{2})(\d)/, '$1/$2/$3'),
    phone: (v) => {
      const d = digits(v).slice(0, 11);
      if (d.length > 10) return d.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3');
      if (d.length > 6) return d.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3');
      if (d.length > 2) return d.replace(/(\d{2})(\d+)/, '($1) $2');
      return d;
    }
  };
  $$('[data-mask]').forEach((el) => el.addEventListener('input', () => { el.value = masks[el.dataset.mask](el.value); }));

  // Estados pela hash: cada bloco diz em quais estados aparece (data-show="a b").
  const screen = document.querySelector('.screen');
  const buttons = $$('[data-state-btn]');
  const fallback = document.body.dataset.default;
  const apply = () => {
    const s = location.hash.slice(1) || fallback;
    document.body.dataset.state = s;
    $$('[data-show]').forEach((el) => { el.hidden = !el.dataset.show.split(' ').includes(s); });
    buttons.forEach((b) => b.setAttribute('aria-current', String(b.dataset.stateBtn === s)));
    if (screen) screen.scrollTop = 0;
  };
  window.addEventListener('hashchange', apply);
  $$('[data-go]').forEach((el) => el.addEventListener('click', (e) => {
    e.preventDefault();
    location.hash = el.dataset.go;
  }));
  $$('[data-state-btn]').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.stateBtn; }));

  // Modalidade: escolha única, e clicar de novo desmarca.
  $$('.chips').forEach((group) => group.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    const wasOn = chip.getAttribute('aria-pressed') === 'true';
    $$('.chip', group).forEach((c) => c.setAttribute('aria-pressed', 'false'));
    chip.setAttribute('aria-pressed', String(!wasOn));
  }));

  // O nome digitado aparece no passe.
  const friend = document.querySelector('[data-friend]');
  const showFriend = () => {
    const first = (friend?.value || '').trim().split(/\s+/)[0] || 'Pedro';
    $$('[data-friend-out]').forEach((n) => { n.textContent = first; });
  };
  friend?.addEventListener('input', showFriend);
  showFriend();

  apply();
})();
