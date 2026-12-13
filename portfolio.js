// Hyphaz Capture: one active loop, wide/tall sources and a still while loading.
const cards = [...document.querySelectorAll('[data-cover]')];
const phone = matchMedia('(max-width:620px)');
const hover = matchMedia('(hover:hover) and (pointer:fine)');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const gallery = document.querySelector('dialog');
let active = null;
let hovered = null;
let touchIndex = 0;

function playCover(card) {
  if (active === card) return;
  active?.querySelector('video').pause();
  active = card;
  if (!card) return;

  const video = card.querySelector('video');
  const path = 'assets/covers/' + card.dataset.cover;
  const primary = phone.matches ? '-tall.mp4' : '-wide.mp4';
  const fallback = phone.matches ? '-wide.mp4' : '-tall.mp4';
  video.muted = true;
  video.onplaying = () => video.classList.add('ready');
  video.onerror = () => {
    video.classList.remove('ready');
    if (card !== active || video.src.endsWith(fallback)) return;
    video.src = path + fallback;
    video.play().catch(() => {});
  };
  if (!video.src) video.src = path + primary;
  // Autoplay can be disabled in the browser. The poster stays clickable.
  video.play().catch(() => {});
}

function updateCovers() {
  if (document.hidden || gallery.open || reduced.matches || navigator.connection?.saveData) {
    return playCover(null);
  }
  let best = null;
  let distance = Infinity;
  for (let i = 0; i < cards.length; i++) {
    // When two covers share a row, alternate them after each complete loop.
    const card = cards[(touchIndex + i) % cards.length];
    if (hover.matches && card !== hovered) continue;
    const rect = card.getBoundingClientRect();
    const visible = Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top);
    const delta = Math.abs((rect.top + rect.bottom - innerHeight) / 2);
    if (visible >= Math.min(rect.height, innerHeight) * .35 && delta < distance) {
      best = card;
      distance = delta;
    }
  }
  playCover(best);
}

for (const card of cards) {
  const video = card.querySelector('video');
  video.loop = hover.matches;
  video.onended = () => {
    if (active !== card) return;
    touchIndex = (cards.indexOf(card) + 1) % cards.length;
    playCover(null);
    updateCovers();
  };
  function select() {
    hovered = card;
    updateCovers();
  }
  card.addEventListener('pointerenter', select);
  card.addEventListener('focus', select);
}
phone.addEventListener('change', () => {
  playCover(null);
  for (const video of document.querySelectorAll('video')) {
    video.onerror = null;
    video.classList.remove('ready');
    video.removeAttribute('src');
    video.load();
  }
  updateCovers();
});
hover.addEventListener('change', () => {
  for (const card of cards) card.querySelector('video').loop = hover.matches;
  updateCovers();
});
reduced.addEventListener('change', updateCovers);
document.addEventListener('visibilitychange', updateCovers);
window.addEventListener('pageshow', updateCovers);
window.addEventListener('pagehide', () => playCover(null));
window.addEventListener('scroll', updateCovers, {passive:true});
window.addEventListener('resize', updateCovers);
updateCovers();

const slide = gallery.querySelector('.slide');
const prev = gallery.querySelector('.prev');
const next = gallery.querySelector('.next');
const counter = gallery.querySelector('output');
let current, count, index;

function showSlide(position) {
  index = (position + count) % count;
  slide.src = current.href.replace(/-1\.webp$/, '-' + (index + 1) + '.webp');
  slide.alt = current.querySelector('img').alt;
  counter.textContent = (index + 1) + ' / ' + count;
}

for (const card of document.querySelectorAll('[data-slides]')) {
  card.setAttribute('aria-haspopup', 'dialog');
  card.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !gallery.showModal) return;
    event.preventDefault();
    current = card;
    count = Number(card.dataset.slides);
    prev.hidden = next.hidden = counter.hidden = count === 1;
    showSlide(0);
    gallery.showModal();
    updateCovers();
  });
}
prev.onclick = () => showSlide(index - 1);
next.onclick = () => showSlide(index + 1);
gallery.querySelector('.close').onclick = () => gallery.close();
gallery.addEventListener('close', updateCovers);
gallery.onkeydown = event => {
  if (event.key === 'ArrowLeft') prev.click();
  if (event.key === 'ArrowRight') next.click();
};
gallery.onclick = event => {
  if (event.target === gallery) gallery.close();
};
let start;
slide.ontouchstart = event => {
  start = event.touches.length === 1 ? event.touches[0] : null;
};
slide.ontouchend = event => {
  if (!start) return;
  const dx = event.changedTouches[0].clientX - start.clientX;
  const dy = event.changedTouches[0].clientY - start.clientY;
  if (Math.abs(dx) > Math.max(45, Math.abs(dy))) showSlide(index - Math.sign(dx));
  start = null;
};
