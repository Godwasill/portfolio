const main = document.querySelector('main');
const intro = document.querySelector('.intro');
const entryProgress = document.querySelector('.entry-progress');
let entering = false;
const preloadedVideos = new Map();
const mute = document.querySelector('.mute');
const gallery = document.querySelector('dialog');
const stage = gallery.querySelector('.stage');
let slide = null;
const external = gallery.querySelector('.external');
const numbers = gallery.querySelector('.numbers');
const nav = gallery.querySelector('nav');
const closeButton = gallery.querySelector('.close');
let cards = [...document.querySelectorAll('[data-cover]')];
const phone = matchMedia('(max-width:620px)');
const hover = matchMedia('(hover:hover) and (pointer:fine)');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const canvas = gallery.querySelector('.canvas');
const scrollArea = gallery.querySelector('.scroll');
const track = gallery.querySelector('.track');
const scrollHint = gallery.querySelector('.scroll-hint');
const thumb = track.firstElementChild;
const footer = document.querySelector('footer');
const ru = /^ru(?:-|$)/i.test(navigator.language);
const text = (r, e) => ru ? r : e;

if (!ru) {
  document.documentElement.lang = 'en';
  document.title = 'KONKRET VASILIY — Design and interactive projects';
  document.querySelector('meta[name=description]').content =
    'KONKRET VASILIY — Portfolio. Visual identities, web design, generative music and interactive spaces.';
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

// Keep one media element for autoplay permission, but ramp its output before
// changing sources. Web Audio also works on iOS, where video.volume is fixed.
const fadeOutMs = 60;
const fadeInMs = 90;
let audioContext = null;
let coverGain = null;
let envelope = null;
let volumeTimer = null;
let soundTimer = null;
let switchTimer = null;
let wantedCover = null;
let restartCover = false;

function enableCoverAudio() {
  if (!coverGain) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (Audio) {
      try {
        const context = new Audio();
        const gain = context.createGain();
        gain.gain.value = 0;
        gain.connect(context.destination);
        const source = context.createMediaElementSource(video);
        source.connect(gain);
        clearInterval(volumeTimer);
        video.volume = 1;
        audioContext = context;
        coverGain = gain;
        envelope = null;
      } catch {
        // Older browsers can still use the native media volume below.
      }
    }
  }
  if (audioContext && audioContext.state !== 'running') {
    audioContext.resume().catch(() => {});
  }
}

function fadeCover(target, ms = fadeInMs) {
  clearInterval(volumeTimer);
  if (coverGain) {
    const now = audioContext.currentTime;
    const p = envelope ? Math.min(1, Math.max(0,
      (now - envelope.start) / Math.max(.000001, envelope.end - envelope.start))) : 1;
    const from = envelope ? envelope.from + (envelope.to - envelope.from) * p : coverGain.gain.value;
    const param = coverGain.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(ms ? from : target, now);
    if (ms) param.linearRampToValueAtTime(target, now + ms / 1000);
    envelope = ms ? {from, to:target, start:now, end:now + ms / 1000} : null;
    return;
  }
  const from = video.volume;
  const start = performance.now();
  if (!ms || from === target) { video.volume = target; return; }
  volumeTimer = setInterval(() => {
    const p = Math.min(1, (performance.now() - start) / ms);
    video.volume = from + (target - from) * p;
    if (p === 1) clearInterval(volumeTimer);
  }, 8);
}

function restoreCoverSound() {
  if (sound && active && switchTimer === null && !video.paused &&
      video.readyState >= video.HAVE_FUTURE_DATA) {
    fadeCover(1);
  }
}

function setSound(enabled) {
  sound = enabled;
  mute.setAttribute('aria-pressed', String(sound));
  mute.title = sound ? text('Выключить звук','Mute') : text('Включить звук','Unmute');
  mute.querySelector('use').setAttribute('href', sound ? '#sound-on' : '#sound-off');
  clearTimeout(soundTimer);
  if (sound) {
    enableCoverAudio();
    video.muted = false;
    restoreCoverSound();
  } else {
    fadeCover(0, fadeOutMs);
    soundTimer = setTimeout(() => { if (!sound) video.muted = true; }, fadeOutMs + 10);
  }
}
mute.onclick = () => {
  setSound(!sound);
  if (frame) syncProject?.();
  else if (active && video.paused) startVideo();
};

let playRequest = 0;
function startVideo() {
  const request = ++playRequest;
  fadeCover(0, 0);
  video.muted = !sound;
  active.setAttribute('aria-busy', 'true');
  video.play().catch(error => {
    if (request !== playRequest || !active) return;
    if (error.name === 'NotAllowedError' && sound) {
      setSound(false);
      startVideo();
    } else if (!video.error) {
      active.removeAttribute('aria-busy');
      video.classList.remove('ready');
    }
  });
}
video.onwaiting = () => {
  if (active && !video.paused && video.readyState < video.HAVE_FUTURE_DATA) {
    active.setAttribute('aria-busy', 'true');
    fadeCover(0, fadeOutMs);
  }
};
video.onplaying = () => {
  if (!active || video.paused || video.readyState < video.HAVE_FUTURE_DATA) return;
  active.removeAttribute('aria-busy');
  video.classList.add('ready');
  restoreCoverSound();
};

function playCover(card, immediate = false) {
  wantedCover = card;
  if (immediate) {
    clearTimeout(switchTimer);
    switchTimer = null;
    restartCover = false;
    switchCover(card);
    return;
  }
  if (active === card && !restartCover) {
    if (switchTimer !== null) {
      clearTimeout(switchTimer);
      switchTimer = null;
      if (active && video.paused) startVideo();
      else restoreCoverSound();
    }
    return;
  }
  // Scroll/hover can change rapidly: the latest selection wins.
  if (switchTimer !== null) return;
  if (active && sound && !video.paused && !video.muted) {
    fadeCover(0, fadeOutMs);
    switchTimer = setTimeout(() => {
      switchTimer = null;
      restartCover = false;
      switchCover(wantedCover);
    }, fadeOutMs + 15);
  } else {
    restartCover = false;
    switchCover(card);
  }
}

function coverSources(card) {
  const path = 'assets/covers/' + card.dataset.cover;
  return [
    (phone.matches ? card.dataset.tall : card.dataset.wide) || path + (phone.matches ? '-tall.mp4' : '-wide.mp4'),
    (phone.matches ? card.dataset.wide : card.dataset.tall) || path + (phone.matches ? '-wide.mp4' : '-tall.mp4')
  ];
}
function switchCover(card) {
  fadeCover(0, 0);
  ++playRequest;
  active?.removeAttribute('aria-busy');
  video.pause();
  video.classList.remove('ready');
  active = card;
  if (!card) return;
  if (video.parentElement !== card) card.append(video);
  const [primaryURL, fallbackURL] = coverSources(card);
  const primary = preloadedVideos.get(primaryURL) || primaryURL;
  const fallback = preloadedVideos.get(fallbackURL) || fallbackURL;
  video.loop = hover.matches;
  video.muted = !sound;
  video.onerror = () => {
    if (card !== active || !video.error) return;
    video.classList.remove('ready');
    if (video.getAttribute('src') === fallback) {
      card.removeAttribute('aria-busy');
      return;
    }
    video.src = fallback;
    startVideo();
  };
  if (video.error || video.getAttribute('src') !== primary) video.src = primary;
  startVideo();
}

function updateCovers() {
  if (!intro.hidden || entering || document.hidden || gallery.open || reduced.matches || navigator.connection?.saveData) {
    return playCover(null);
  }
  // Explicit mouse/keyboard selection wins even at the edge of the viewport.
  if (hover.matches) {
    return playCover(hovered?.matches(':hover, :focus-visible') ? hovered : null);
  }
  let best = null;
  let distance = Infinity;
  for (let i = 0; i < cards.length; i++) {
    const card = cards[(touchIndex + i) % cards.length];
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
  if (!active || switchTimer !== null) return;
  touchIndex = (cards.indexOf(active) + 1) % cards.length;
  playCover(null, true);
  updateCovers();
};
let liveCard = null, liveFrame = null, liveReady = false, liveSettled = null;
let liveX = 0, liveY = 0;
function updateLiveCover() {
  if (!liveFrame || !liveReady) return;
  const r = liveCard.getBoundingClientRect();
  const visible = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  const active = visible && !entering && !gallery.open && !document.hidden && !reduced.matches;
  const y = hover.matches ? liveY : Math.max(-1, Math.min(1, 1 - (r.top + r.height/2) / innerHeight * 2));
  liveFrame.contentWindow?.postMessage({type:'outline:cover', active, x:liveX, y}, '*');
}
function prepareLiveCover() {
  liveCard = main.querySelector('[data-scene-cover]');
  if (!liveCard) return Promise.resolve();
  if (liveFrame) return Promise.resolve();
  liveFrame = document.createElement('iframe');
  liveFrame.className = 'live-cover';
  liveFrame.title = 'Outline';
  liveFrame.tabIndex = -1;
  liveFrame.setAttribute('aria-hidden','true');
  liveFrame.setAttribute('sandbox','allow-scripts');
  const url = new URL(liveCard.dataset.sceneCover, location.href);
  url.searchParams.set('cover','1');
  liveFrame.src = url.href;
  const result = new Promise(resolve => {
    const timer = setTimeout(() => {
      liveSettled = null;
      liveCard.classList.add('scene-failed');
      resolve();
    }, 18000);
    liveSettled = () => { clearTimeout(timer); liveSettled = null; resolve(); };
  });
  liveCard.append(liveFrame);
  liveCard.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = liveCard.getBoundingClientRect();
    liveX = (e.clientX-r.left)/r.width*2-1;
    liveY = 1-(e.clientY-r.top)/r.height*2;
    updateLiveCover();
  });
  liveCard.addEventListener('pointerleave', () => { liveX = liveY = 0; updateLiveCover(); });
  return result;
}
window.addEventListener('message', e => {
  if (!liveFrame || e.source !== liveFrame.contentWindow) return;
  if (e.data === 'outline:ready') {
    liveReady = true;
    liveCard.classList.remove('scene-failed');
    liveSettled?.();
    updateLiveCover();
  } else if (e.data === 'outline:failed') {
    liveReady = false;
    liveCard.classList.add('scene-failed');
    liveSettled?.();
  }
});
for (const event of ['scroll','resize','pageshow']) window.addEventListener(event, updateLiveCover, {passive:true});
document.addEventListener('visibilitychange', updateLiveCover);
reduced.addEventListener('change', updateLiveCover);
hover.addEventListener('change', updateLiveCover);
function waitImage(img) {
  img.loading = 'eager';
  return new Promise(resolve => {
    let timer;
    const done = () => {
      clearTimeout(timer);
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      resolve();
    };
    timer = setTimeout(done, 12000);
    img.addEventListener('load', done, {once:true});
    img.addEventListener('error', done, {once:true});
    if (img.complete) {
      if (img.decode) img.decode().then(done,done);
      else done();
    }
  });
}
async function preloadVideo(card) {
  const [primary, fallback] = coverSources(card);
  for (const url of new Set([primary, fallback])) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const response = await fetch(url, {signal:ctrl.signal});
      if (!response.ok) continue;
      const blob = await response.blob();
      if (!blob.size) continue;
      preloadedVideos.set(url, URL.createObjectURL(blob));
      // If the alternate file was needed, use it for the selected layout too.
      if (url !== primary) preloadedVideos.set(primary, preloadedVideos.get(url));
      return;
    } catch {} finally { clearTimeout(timer); }
  }
}
async function enter(enabled) {
  if (entering) return;
  entering = true;
  setSound(enabled); // Unlock audio while still inside the trusted click.
  entryProgress.hidden = false;
  const positionProgress = () => entryProgress.style.setProperty('--entry-top',
    Math.min(innerHeight, document.querySelector('header').getBoundingClientRect().bottom) + 'px');
  positionProgress();
  window.addEventListener('resize', positionProgress);
  const catalogueTimeout = new Promise(resolve => setTimeout(resolve, 5000));
  await Promise.race([catalogueReady, catalogueTimeout]);
  intro.hidden = true;
  main.hidden = false;
  const tasks = [...main.querySelectorAll('.card img')].map(waitImage);
  tasks.push(prepareLiveCover());
  if (!navigator.connection?.saveData && !reduced.matches) {
    tasks.push(...cards.map(preloadVideo));
  }
  let done = 0;
  const progress = () => {
    const value = tasks.length ? done / tasks.length : 1;
    entryProgress.style.setProperty('--progress', value);
    entryProgress.setAttribute('aria-valuenow', Math.round(value*100));
  };
  await Promise.race([
    Promise.allSettled(tasks.map(task => task.finally(() => { if (done < tasks.length) { done++; progress(); } }))),
    new Promise(resolve => setTimeout(resolve, 20000))
  ]);
  done = tasks.length;
  progress();
  await new Promise(resolve => setTimeout(resolve, reduced.matches ? 0 : 180));
  window.removeEventListener('resize', positionProgress);
  entryProgress.hidden = true;
  entering = false;
  mute.hidden = false;
  footer.hidden = false;
  resizeFooter();
  updateClock();
  hovered = hover.matches ? main.querySelector('[data-cover]:hover') : null;
  updateCovers();
  updateLiveCover();
}
intro.querySelector('.with-sound').onclick = () => enter(true);
intro.querySelector('.no-sound').onclick = () => enter(false);
function setHovered(card) {
  if (!hover.matches) return;
  hovered = card;
  updateCovers();
}
main.addEventListener('pointerover', event => {
  if (event.pointerType === 'mouse') setHovered(event.target.closest('[data-cover]'));
});
main.addEventListener('pointerleave', () => setHovered(null));
main.addEventListener('focusin', event => {
  if (event.target.matches(':focus-visible')) setHovered(event.target.closest('[data-cover]'));
});
function restoreHover() {
  if (!gallery.open) setHovered(main.querySelector('[data-cover]:hover'));
}
main.addEventListener('focusout', restoreHover);
window.addEventListener('focus', restoreHover);
window.addEventListener('blur', () => setHovered(null));
phone.addEventListener('change', () => {
  restartCover = true;
  updateCovers();
});
hover.addEventListener('change', () => {
  video.loop = hover.matches;
  updateCovers();
});
reduced.addEventListener('change', updateCovers);
document.addEventListener('visibilitychange', updateCovers);
window.addEventListener('pageshow', updateCovers);
window.addEventListener('pagehide', () => playCover(null, true));
window.addEventListener('scroll', updateCovers, {passive:true});
window.addEventListener('resize', updateCovers);

// Same-origin projects expose their own controls.
// Use the project's own master control, preserving the exhibition's volume.
function bindAudio() {
  disconnect?.();
  disconnect = syncProject = null;
  const doc = frame?.contentDocument;
  if (!doc) { mute.hidden = true; return; }
  mute.hidden = false;
  if (!doc.querySelector('#audioVolume, #mute')) {
    if (!doc.getElementById('audioControls')) { mute.hidden = true; return; }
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
let sceneFrame = null;
function removeScene() {
  sceneFrame?.remove();
  sceneFrame = null;
}
window.addEventListener('message', event => {
  if (!sceneFrame || event.source !== sceneFrame.contentWindow || !gallery.open) return;
  if (event.data === 'outline:escape') dismiss();
  else if (event.data === 'outline:previous') showSlide(index - 1);
  else if (event.data === 'outline:next') showSlide(index + 1);
});
function updateTrack() {
  if (!canvas.classList.contains('long')) return;
  const h = scrollArea.clientHeight;
  const range = scrollArea.scrollHeight - h;
  track.hidden = range <= 1;
  if (track.hidden) return;
  const size = Math.max(22, h * h / scrollArea.scrollHeight);
  thumb.style.height = size + 'px';
  thumb.style.transform = 'translateY(' + scrollArea.scrollTop / range * (h-size) + 'px)';
}
// Each slide owns its image request. A late response cannot replace the selection.
const images = new Map();
function prepareImage(i) {
  const item = current.items[i];
  if (item.video || item.scene) return null;
  if (images.has(i)) return images.get(i);
  const img = new Image();
  img.className = 'slide';
  img.draggable = false;
  img.alt = (current.getAttribute('aria-label') || current.querySelector('img').alt)
    + ' — ' + (i + 1) + '/' + count;
  img.onload = img.onerror = () => {
    if (!img.naturalWidth && images.get(i) === img) images.delete(i);
    if (img === slide) finishImage();
  };
  img.src = item.src;
  images.set(i, img);
  return img;
}
function finishImage() {
  canvas.removeAttribute('aria-busy');
  slide.hidden = false;
  if (slide.naturalHeight > slide.naturalWidth * 2) canvas.classList.add('long');
  updateTrack();
}
new ResizeObserver(updateTrack).observe(scrollArea);
scrollArea.onscroll = () => {
  if (scrollArea.scrollTop > 0) scrollHint.setAttribute('hidden', '');
  updateTrack();
};
function dragTrack(event) {
  const size = thumb.offsetHeight;
  const y = event.clientY - track.getBoundingClientRect().top - size / 2;
  scrollArea.scrollTop = y / Math.max(1, track.clientHeight-size)
    * (scrollArea.scrollHeight-scrollArea.clientHeight);
}
track.onpointerdown = event => {
  track.setPointerCapture(event.pointerId);
  dragTrack(event);
};
track.onpointermove = event => {
  if (track.hasPointerCapture(event.pointerId)) dragTrack(event);
};

function showSlide(position) {
  index = (position + count) % count;
  const item = current.items[index];
  stage.querySelector('video')?.remove();
  removeScene();
  canvas.hidden = !!(item.video || item.scene);
  canvas.classList.toggle('long', !!item.long);
  scrollArea.scrollTop = 0;
  track.hidden = true;
  scrollHint.removeAttribute('hidden');
  slide = prepareImage(index);
  if (item.scene) {
    canvas.removeAttribute('aria-busy');
    scrollArea.replaceChildren();
    sceneFrame = document.createElement('iframe');
    sceneFrame.title = text('Outline — виртуальное пространство', 'Outline — virtual space');
    sceneFrame.setAttribute('sandbox', 'allow-scripts');
    sceneFrame.src = item.src;
    stage.append(sceneFrame);
  } else if (item.video) {
    canvas.removeAttribute('aria-busy');
    scrollArea.replaceChildren();
    const movie = document.createElement('video');
    movie.controls = movie.playsInline = true;
    movie.muted = !sound;
    movie.src = item.src;
    stage.append(movie);
  } else {
    slide.hidden = !slide.complete;
    scrollArea.replaceChildren(slide);
    if (slide.complete) finishImage();
    else canvas.setAttribute('aria-busy', 'true');
  }
  if (count > 1) {
    const next = (index + 1) % count;
    const prev = (index + count - 1) % count;
    for (const i of images.keys()) {
      if (i !== index && i !== next && i !== prev) images.delete(i);
    }
    if (!navigator.connection?.saveData) {
      for (const i of [next, prev]) {
        if (!images.has(i)) prepareImage(i)?.decode().catch(() => {});
      }
    }
  }
  for (const [i, key] of [...numbers.children].entries()) {
    key.setAttribute('aria-current', String(i === index));
    if (i === index && numbers.scrollWidth > numbers.clientWidth) {
      numbers.scrollLeft = key.offsetLeft - numbers.firstElementChild.offsetLeft
        - (numbers.clientWidth - key.offsetWidth)/2;
    }
  }
}

function openGallery(card) {
  current = card;
  count = card.items.length;
  for (let i = 0; count > 1 && i < count; i++) {
    const key = document.createElement('button');
    key.type = 'button';
    key.textContent = i + 1;
    key.onclick = () => { if (i !== index) showSlide(i); };
    key.onpointerenter = event => {
      if (event.pointerType === 'mouse' && i !== index) showSlide(i);
    };
    numbers.append(key);
  }
  showSlide(0);
}
// The two owned apps live on github.io. On the custom domain, load only
// verified HTML from those exact releases, resolving assets at their original URLs.
// An updated or third-party app always opens as an ordinary external iframe.
const releases = new Map([
  ['https://godwasill.github.io/Gen-sounds/', 'sha256-QjCcbM3SvjJW1L2WUXAnaFxHjjdk8R1RW6QuSlmxy28='],
  ['https://godwasill.github.io/SMS-3d/', 'sha256-ggdK2/FhKmsuUf03DIKt6eqZW4F9mLRrhwjuu47EkhQ='],
]);
async function mountProject(el, url) {
  const integrity = releases.get(url);
  if (integrity && ['vasiliykonkret.art','www.vasiliykonkret.art'].includes(location.hostname)) {
    try {
      const result = await fetch(url, {integrity, credentials:'omit', redirect:'error', signal:AbortSignal.timeout(8000)});
      const html = await result.text();
      if (frame !== el) return;
      el.srcdoc = html.replace('<head>', '<head><base href="' + url + '">');
      stage.append(el);
      return;
    } catch {
      // An unverified build must stay on its own origin.
    }
  }
  if (frame !== el) return;
  el.src = url;
  stage.append(el);
}

function openProject(card) {
  frame = document.createElement('iframe');
  frame.title = card.getAttribute('aria-label') || card.querySelector('img').alt;
  frame.allow = 'autoplay; fullscreen';
  frame.onload = () => {
    bindAudio();
    const doc = frame?.contentDocument;
    // Leave Escape to the 3D space while it handles its own navigation.
    if (doc?.getElementById('mute')) doc.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.defaultPrevented) dismiss();
    });
  };
  external.href = card.href;
  external.hidden = false;
  canvas.hidden = true;
  mute.disabled = true;
  nav.append(mute);
  mountProject(frame,card.href);
}
for (const card of main.querySelectorAll('a.card')) {
  card.setAttribute('aria-haspopup', 'dialog');
  if (!card.dataset.slides) continue;
  card.items = Array.from({length:Number(card.dataset.slides)}, (_,i) => {
    if (i === 1 && card.dataset.long) return {src:card.dataset.long, long:true};
    return {src:card.href.replace(/-1\.webp$/, '-' + (i+1) + '.webp')};
  });
}
main.addEventListener('click', event => {
  const card = event.target.closest('a.card');
  if (entering || !card || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !gallery.showModal) return;
  event.preventDefault();
  hovered = null;
  playCover(null);
  if (card.hasAttribute('data-project')) openProject(card);
  else openGallery(card);
  gallery.showModal();
  updateLiveCover();
});
const catalogueReady = loadCatalogue(main,ru).then(() => {
  cards = [...main.querySelectorAll('[data-cover]')];
  if (intro.hidden && !entering) prepareLiveCover().then(updateLiveCover);
  updateCovers();
}).catch(error => console.warn('Using built-in portfolio', error));

function dismiss() {
  removeScene();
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
  slide = null;
  images.clear();
  scrollArea.replaceChildren();
  canvas.removeAttribute('aria-busy');
  mute.hidden = false;
  canvas.hidden = false;
  stage.querySelector('video')?.remove();
  numbers.replaceChildren();
  gallery.close();
  updateLiveCover();
  restoreHover();
  updateCovers();
}
closeButton.onclick = dismiss;
gallery.oncancel = event => {
  event.preventDefault();
  dismiss();
};
gallery.onkeydown = event => {
  if (frame) return;
  if (canvas.classList.contains('long') && ['ArrowDown','ArrowUp','PageDown','PageUp'].includes(event.key)) {
    event.preventDefault();
    const step = event.key.startsWith('Page') ? scrollArea.clientHeight * .85 : 60;
    scrollArea.scrollBy(0, event.key.endsWith('Up') ? -step : step);
  }
  if (event.key === 'ArrowLeft') showSlide(index - 1);
  if (event.key === 'ArrowRight') showSlide(index + 1);
};
gallery.onclick = event => {
  if (event.target.closest('button, a, video, .track')) return;
  if (frame) {
    if ([gallery,stage,nav].includes(event.target)) dismiss();
    return;
  }
  if (!hover.matches || event.pointerType === 'touch') {
    if (event.clientY <= stage.getBoundingClientRect().bottom && count > 1) {
      if (event.clientX < innerWidth * .22) return showSlide(index-1);
      if (event.clientX > innerWidth * .78) return showSlide(index+1);
    }
  }
  if (event.target !== slide) dismiss();
};
let start;
stage.ontouchstart = event => {
  start = null;
  if (frame || sceneFrame || event.touches.length !== 1 || event.target.closest('.track, video, iframe')) return;
  const finger = event.touches[0];
  const long = canvas.classList.contains('long') && scrollArea.contains(event.target);
  start = {
    x:finger.clientX, y:finger.clientY,
    top:!long || scrollArea.scrollTop <= 1,
    bottom:!long || scrollArea.scrollTop + scrollArea.clientHeight >= scrollArea.scrollHeight - 1
  };
};
stage.addEventListener('touchmove', event => {
  if (!start || !event.cancelable) return;
  const {clientX,clientY} = event.touches[0];
  const dy = clientY - start.y;
  if (Math.abs(clientX-start.x) > Math.abs(dy) || (dy>0 ? start.top : start.bottom)) event.preventDefault();
}, {passive:false});
stage.ontouchcancel = () => { start = null; };
stage.ontouchend = event => {
  if (!start || frame || sceneFrame) return;
  const {x,y,top,bottom} = start;
  start = null;
  const dx = event.changedTouches[0].clientX - x;
  const dy = event.changedTouches[0].clientY - y;
  if (Math.abs(dx) > Math.max(40, Math.abs(dy)*1.2)) {
    if (count > 1) showSlide(index - Math.sign(dx));
  } else if (Math.abs(dy) > Math.max(60, Math.abs(dx)*1.2) && (dy>0 ? top : bottom)) {
    dismiss();
  }
};

// Fit each line as a unit to the full footer width.
const lines = footer.querySelectorAll('h2 span');
if (!ru) {
  lines[0].textContent = 'INDEPENDENT';
  lines[1].textContent = 'CREATIVE DIRECTOR';
}
const clock = footer.querySelector('.clock');
const month = footer.querySelector('.month');
const credits = footer.querySelector('.credits');
const timeFormat = new Intl.DateTimeFormat('en-GB', {hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const monthFormat = new Intl.DateTimeFormat(ru ? 'ru-RU' : 'en-US',{month:'long'});
function updateClock() {
  const now = new Date();
  clock.textContent = timeFormat.format(now);
  month.textContent = monthFormat.format(now) + ' ' + now.getFullYear();
  setTimeout(updateClock, 1000 - now.getMilliseconds());
}
function liftMute() {
  if (footer.hidden) return;
  const rect = credits.getBoundingClientRect();
  const lift = Math.min(rect.height, Math.max(0,innerHeight-rect.top));
  mute.style.setProperty('--lift', lift + 'px');
  const heading = lines[0].parentElement.getBoundingClientRect();
  const edge = innerHeight - lift - 12;
  mute.classList.toggle('over-title', heading.top < edge && heading.bottom > edge - mute.offsetHeight);
}
function resizeFooter() {
  if (footer.hidden) return;
  for (const line of lines) {
    const scale = line.parentElement.clientWidth / line.offsetWidth;
    line.style.transform = 'scaleX(' + scale + ')';
  }
  liftMute();
}
document.fonts.ready.then(resizeFooter);
new ResizeObserver(resizeFooter).observe(footer);
window.addEventListener('scroll',liftMute,{passive:true});
