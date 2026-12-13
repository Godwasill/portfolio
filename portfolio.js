const main = document.querySelector('main');
const intro = document.querySelector('.intro');
const mute = document.querySelector('.mute');
const gallery = document.querySelector('dialog');
const stage = gallery.querySelector('.stage');
const slide = gallery.querySelector('.slide');
const external = gallery.querySelector('.external');
const numbers = gallery.querySelector('.numbers');
const nav = gallery.querySelector('nav');
const closeButton = gallery.querySelector('.close');
const cards = [...document.querySelectorAll('[data-cover]')];
const phone = matchMedia('(max-width:620px)');
const hover = matchMedia('(hover:hover) and (pointer:fine)');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const ru = /^ru(?:-|$)/i.test(navigator.language);
const text = (r, e) => ru ? r : e;

if (!ru) {
  document.documentElement.lang = 'en';
  document.title = 'Vasiliy Konkret — Design and interactive projects';
  document.querySelector('meta[name=description]').content =
    'Vasiliy Konkret’s portfolio. Visual identities, web design, generative music and interactive spaces.';
  const words = document.querySelectorAll('h1 b');
  words[0].textContent = 'KONKRET';
  words[1].textContent = 'VASILIY';
  for (const img of document.querySelectorAll('img[data-en]')) img.alt = img.dataset.en;
  document.querySelector('.with-sound span').textContent = 'Sound on';
  document.querySelector('.no-sound span').textContent = 'Sound off';
  for (const [el, label] of [
    [intro, 'Continue'], [main, 'Projects'], [nav, 'Gallery'], [gallery, 'Project viewer'],
    [external, 'Open in a new window'], [closeButton, 'Close'], [mute, 'Sound'],
    [document.querySelector('.contact'), 'Get in touch via Telegram']
  ]) el.setAttribute('aria-label', label);
}
external.title = external.getAttribute('aria-label');
closeButton.title = closeButton.getAttribute('aria-label');
main.hidden = true;
intro.hidden = false;

// Reuse one media element so the entry click unlocks sound across Capture clips.
const video = document.createElement('video');
video.playsInline = true;
video.preload = 'none';
video.setAttribute('aria-hidden', 'true');
let sound = false;
let active = null;
let hovered = null;
let touchIndex = 0;
let frame = null;
let syncProject = null;
let disconnect = null;

function setSound(enabled) {
  sound = enabled;
  mute.setAttribute('aria-pressed', String(sound));
  mute.title = sound ? text('Выключить звук','Mute') : text('Включить звук','Unmute');
  mute.querySelector('use').setAttribute('href', sound ? '#sound-on' : '#sound-off');
  video.muted = !sound;
}
mute.onclick = () => {
  setSound(!sound);
  if (frame) syncProject?.();
  else if (active && video.paused) startVideo();
};

function startVideo() {
  const card = active;
  video.play().catch(error => {
    if (card !== active || error.name !== 'NotAllowedError' || !sound) return;
    setSound(false);
    video.play().catch(() => {}); // The linked poster remains usable.
  });
}
function playCover(card) {
  if (active === card) return;
  video.pause();
  active = card;
  if (!card) return;
  card.append(video);
  const path = 'assets/covers/' + card.dataset.cover;
  const primary = path + (phone.matches ? '-tall.mp4' : '-wide.mp4');
  const fallback = path + (phone.matches ? '-wide.mp4' : '-tall.mp4');
  video.loop = hover.matches;
  video.muted = !sound;
  video.onplaying = () => video.classList.add('ready');
  video.onerror = () => {
    video.classList.remove('ready');
    if (card !== active || video.src.endsWith(fallback)) return;
    video.src = fallback;
    startVideo();
  };
  if (!video.src.endsWith(primary)) {
    video.classList.remove('ready');
    video.src = primary;
  }
  startVideo();
}

function updateCovers() {
  if (!intro.hidden || document.hidden || gallery.open || reduced.matches || navigator.connection?.saveData) {
    return playCover(null);
  }
  let best = null;
  let distance = Infinity;
  for (let i = 0; i < cards.length; i++) {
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
video.onended = () => {
  if (!active) return;
  touchIndex = (cards.indexOf(active) + 1) % cards.length;
  playCover(null);
  updateCovers();
};
function enter(enabled) {
  setSound(enabled);
  intro.hidden = true;
  main.hidden = false;
  mute.hidden = false;
  if (enabled) hovered = cards[0];
  updateCovers();
}
intro.querySelector('.with-sound').onclick = () => enter(true);
intro.querySelector('.no-sound').onclick = () => enter(false);
for (const card of cards) {
  function select() {
    hovered = card;
    updateCovers();
  }
  card.addEventListener('pointerenter', select);
  card.addEventListener('focus', select);
}
phone.addEventListener('change', () => {
  playCover(null);
  video.classList.remove('ready');
  updateCovers();
});
hover.addEventListener('change', () => {
  video.loop = hover.matches;
  updateCovers();
});
reduced.addEventListener('change', updateCovers);
document.addEventListener('visibilitychange', updateCovers);
window.addEventListener('pageshow', updateCovers);
window.addEventListener('pagehide', () => playCover(null));
window.addEventListener('scroll', updateCovers, {passive:true});
window.addEventListener('resize', updateCovers);

// Both projects are served by the same GitHub Pages origin as the portfolio.
// Use the project's own master control, preserving the exhibition's volume.
function bindAudio() {
  disconnect?.();
  disconnect = syncProject = null;
  const doc = frame?.contentDocument;
  if (!doc) return;
  if (!doc.querySelector('#audioVolume, #mute')) {
    // OSМ creates the slider only after Three.js has initialized.
    const waiting = new MutationObserver(() => {
      if (doc.querySelector('#audioVolume, #mute')) bindAudio();
    });
    waiting.observe(doc.body, {subtree:true, childList:true});
    disconnect = () => waiting.disconnect();
    return;
  }
  const toggle = doc?.getElementById('mute');
  const volume = doc?.getElementById('audioVolume');
  if (toggle) {
    const isOn = () => toggle.getAttribute('aria-pressed') !== 'true';
    syncProject = () => { if (isOn() !== sound) toggle.click(); };
    const observer = new MutationObserver(() => setSound(isOn()));
    observer.observe(toggle, {attributes:true, attributeFilter:['aria-pressed']});
    disconnect = () => observer.disconnect();
  } else if (volume) {
    let saved = Number(volume.value) || 75;
    syncProject = () => {
      volume.value = sound ? saved : 0;
      volume.dispatchEvent(new Event('input', {bubbles:true}));
    };
    function changed() {
      if (+volume.value > 0) saved = +volume.value;
      setSound(+volume.value > 0);
    }
    volume.addEventListener('input', changed);
    disconnect = () => volume.removeEventListener('input', changed);
  }
  mute.disabled = !syncProject;
  syncProject?.();
}

let current, count, index;
function showSlide(position) {
  index = (position + count) % count;
  slide.src = current.href.replace(/-1\.webp$/, '-' + (index + 1) + '.webp');
  slide.alt = current.querySelector('img').alt + ' — ' + (index + 1) + '/' + count;
  for (const [i, key] of [...numbers.children].entries()) {
    key.setAttribute('aria-current', String(i === index));
  }
}

function openGallery(card) {
  current = card;
  count = Number(card.dataset.slides);
  for (let i = 0; count > 1 && i < count; i++) {
    const key = document.createElement('button');
    key.type = 'button';
    key.textContent = i + 1;
    key.onclick = () => showSlide(i);
    key.onpointerenter = event => {
      if (event.pointerType === 'mouse') showSlide(i);
    };
    numbers.append(key);
  }
  showSlide(0);
}
function openProject(card) {
  frame = document.createElement('iframe');
  frame.title = card.querySelector('img').alt;
  frame.allow = 'autoplay; fullscreen';
  frame.onload = () => {
    bindAudio();
    const doc = frame?.contentDocument;
    // Leave Escape to the 3D space while it handles its own navigation.
    if (doc?.getElementById('mute')) doc.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.defaultPrevented) dismiss();
    });
  };
  frame.src = card.href;
  external.href = card.href;
  external.hidden = false;
  slide.hidden = true;
  mute.disabled = true;
  nav.append(mute);
  stage.append(frame);
}
for (const card of main.querySelectorAll('a.card')) {
  card.setAttribute('aria-haspopup', 'dialog');
  card.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !gallery.showModal) return;
    event.preventDefault();
    playCover(null);
    if (card.dataset.cover) openProject(card);
    else openGallery(card);
    gallery.showModal();
  });
}

function dismiss() {
  if (frame) {
    disconnect?.();
    disconnect = syncProject = null;
    frame.onload = null;
    frame.remove();
    frame = null;
    external.hidden = true;
    mute.disabled = false;
    gallery.before(mute);
  }
  slide.removeAttribute('src');
  slide.hidden = false;
  numbers.replaceChildren();
  gallery.close();
  updateCovers();
}
closeButton.onclick = dismiss;
gallery.oncancel = event => {
  event.preventDefault();
  dismiss();
};
gallery.onkeydown = event => {
  if (frame) return;
  if (event.key === 'ArrowLeft') showSlide(index - 1);
  if (event.key === 'ArrowRight') showSlide(index + 1);
};
gallery.onclick = event => {
  if ([gallery, stage, nav].includes(event.target)) dismiss();
};
let start;
stage.ontouchstart = event => {
  start = event.touches.length === 1 ? event.touches[0] : null;
};
stage.ontouchcancel = () => { start = null; };
stage.ontouchend = event => {
  if (!start || frame) return;
  const dx = event.changedTouches[0].clientX - start.clientX;
  const dy = event.changedTouches[0].clientY - start.clientY;
  start = null;
  if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 1.4)) dismiss();
};
