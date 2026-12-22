// Segurar para confirmar: dispara o evento "confirmado" quando a barra enche.
// Funciona com mouse, toque, Espaço e Enter.
for (const b of document.querySelectorAll('.btn-segurar')) {
  const segurar = on => b.classList.toggle('segurando', on);
  const tecla = e => e.key === ' ' || e.key === 'Enter';
  b.addEventListener('pointerdown', e => e.button === 0 && segurar(true));
  b.addEventListener('keydown', e => { if (tecla(e)) { e.preventDefault(); if (!e.repeat) segurar(true); } });
  b.addEventListener('keyup', e => tecla(e) && segurar(false));
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(ev, () => segurar(false));
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('transitionend', e => {
    if (e.pseudoElement !== '::before' || !b.classList.contains('segurando')) return;
    segurar(false);
    b.dispatchEvent(new CustomEvent('confirmado', { bubbles: true }));
  });
}
