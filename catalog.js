// GitHub Pages renders catalog.json at build time. The original HTML is also
// usable offline, or while a new catalogue is loading.
async function loadCatalogue(main, ru) {
  if (location.protocol === 'file:') return;
  const response = await fetch('catalog.json', {cache:'no-cache'});
  if (!response.ok) throw Error('catalog.json: ' + response.status);
  const {files, projects, version} = await response.json();
  const groups = new Map();
  for (const path of files.sort()) {
    const cover = path.match(/^assets\/covers\/([a-z0-9][a-z0-9_-]*?)(?:-(wide|tall))?\.(mp4|webm|webp|png|jpg|jpeg|avif)$/);
    const work = path.match(/^assets\/projects\/([a-z0-9_-]+)\/(?:(\d+)(-long)?\.(webp|png|jpg|jpeg|avif)|index\.html)$/);
    const id = (cover || work)?.[1];
    if (!id) continue;
    if (!groups.has(id)) groups.set(id, {images:{}, clips:{}, slides:new Map()});
    const entry = groups.get(id);
    const src = path + '?v=' + version;
    if (cover) {
      const kind = /^(mp4|webm)$/.test(cover[3]) ? entry.clips : entry.images;
      kind[cover[2] || 'both'] = src;
    } else if (work[2]) {
      entry.slides.set(+work[2], {src, long:!!work[3]});
    } else entry.page = path;
  }
  for (const [id, entry] of groups) {
    const {images, clips, slides, page} = entry;
    // Outline replaces the print in place only after all six local images exist.
    if (id === 'outline') {
      const card = main.querySelector('[data-id="reality"], [data-id="outline"]');
      if (!card || ![1,2,3,4,5,6].every(n => slides.has(n))) continue;
      const first = slides.get(1).src;
      const label = 'Outline';
      const img = new Image();
      img.src = first;
      img.alt = label;
      img.loading = 'lazy';
      card.querySelector('picture, img').replaceWith(img);
      card.dataset.id = id;
      card.classList.remove('print');
      card.classList.add('outline');
      card.setAttribute('aria-label', label);
      card.items = [1,2,3,4,5,6].map(n => slides.get(n));
      card.items.push({src:'assets/outline-room.html?v=' + version, scene:true});
      card.dataset.sceneCover = card.items[card.items.length - 1].src;
      card.href = first;
      card.dataset.slides = card.items.length;
      delete card.dataset.project;
      continue;
    }
    const info = projects?.[id] || {};
    let card = main.querySelector('[data-id="' + id + '"]');
    const existing = !!card;
    const cover = images.both || images.wide || images.tall;
    const clip = clips.both || clips.wide || clips.tall;
    if (!existing && !cover && !clip) continue;
    const label = info[ru ? 'ru' : 'en'] || card?.querySelector('img')?.alt || id.replaceAll('-', ' ');
    if (!existing) {
      card = document.createElement('a');
      card.dataset.id = id;
      card.className = 'card';
      card.href = cover || clip;
      main.append(card);
    }
    card.setAttribute('aria-label', label);
    card.setAttribute('aria-haspopup','dialog');
    if (cover) {
      const picture = document.createElement('picture');
      const source = document.createElement('source');
      source.media = '(max-width:620px)';
      source.srcset = images.both || images.tall || cover;
      const img = new Image();
      img.alt = label;
      img.loading = 'lazy';
      img.src = images.both || images.wide || cover;
      picture.append(source, img);
      const old = card.querySelector('picture, img');
      if (old) old.replaceWith(picture);
      else card.prepend(picture);
    } else if (!existing && clip) {
      const poster = document.createElement('video');
      poster.className = 'poster';
      poster.muted = true;
      poster.playsInline = true;
      poster.preload = 'metadata';
      poster.src = (clips.both || (matchMedia('(max-width:620px)').matches ? clips.tall : clips.wide) || clip) + '#t=0.1';
      card.append(poster);
    }
    if (clip) {
      card.dataset.cover = id;
      card.dataset.wide = clips.both || clips.wide || clip;
      card.dataset.tall = clips.both || clips.tall || clip;
    }
    const link = page || (/^https:\/\//.test(info.url) ? info.url : '');
    if (link) {
      card.dataset.project = '';
      card.href = link;
    } else if (slides.size || !existing) {
      const all = new Map((card.items || []).map((item,i) => [i+1,item]));
      for (const [number, item] of slides) all.set(number,item);
      card.items = [...all.entries()].sort((a,b) => a[0]-b[0]).map(([,item]) => item);
      if (!card.items.length) card.items.push({src:cover || clip, video:!cover});
      card.href = card.items[0].src;
      card.dataset.slides = card.items.length;
      delete card.dataset.project;
    }
  }
}
