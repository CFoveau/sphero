/* Sphéro – lecteur de visites 360°.
 * Script classique (pas un module) : il démarre même si la visionneuse 360° ne peut pas se charger,
 * pour toujours afficher un message compréhensible.
 */
(function () {
  'use strict';
  const S = window.Sphero;
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const richText = (s) => esc(s)
    .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\n/g, '<br>');
  const isWeb = (u) => /^https?:\/\//i.test(String(u || '').trim());
  const mo = (n) => (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';
  const IN_IFRAME = (() => { try { return window.self !== window.top; } catch { return true; } })();
  const CAN_FULLSCREEN = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const TOUCH = navigator.maxTouchPoints > 0;

  function fail(msg) {
    const b = $('#errBox');
    b.textContent = '⚠️ ' + msg;
    b.hidden = false;
  }
  window.SpheroFail = fail;

  /* ---------- Téléchargement des photos (avec progression et repli) ---------- */
  const IDLE_MS = 30000;
  const cache = new Map(); // url collée -> Promise<{ok, src, plainUrl?}>

  async function fetchCors(url, onProgress) {
    const ctrl = new AbortController();
    let idle = setTimeout(() => ctrl.abort(), IDLE_MS);
    const kick = () => { clearTimeout(idle); idle = setTimeout(() => ctrl.abort(), IDLE_MS); };
    try {
      const r = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctrl.signal });
      kick();
      if (!r.ok) return null;
      const type = r.headers.get('content-type') || '';
      if (/text\/html/i.test(type)) return null;
      const total = +r.headers.get('content-length') || 0;
      const chunks = []; let loaded = 0;
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); loaded += value.length; kick();
        onProgress?.(loaded, total);
      }
      return new Blob(chunks, { type: /^image\//.test(type) ? type : 'image/jpeg' });
    } catch { return null; } finally { clearTimeout(idle); }
  }

  function plainLoads(url) {
    return new Promise((res) => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      const t = setTimeout(() => { img.src = ''; res(false); }, 30000);
      img.onload = () => { clearTimeout(t); res(true); };
      img.onerror = () => { clearTimeout(t); res(false); };
      img.src = url;
    });
  }

  function loadPhoto(rawUrl, onProgress) {
    if (cache.has(rawUrl)) return cache.get(rawUrl);
    const job = (async () => {
      const d = S.directUrl(rawUrl);
      const candidates = [d.url, ...d.alts];
      for (const url of candidates) {
        const blob = await fetchCors(url, onProgress);
        if (blob) return { ok: true, src: URL.createObjectURL(blob), source: d.source };
      }
      // Pas d'autorisation 360° : l'image s'affiche-t-elle au moins à plat ?
      for (const url of candidates) if (await plainLoads(url)) return { ok: false, plainUrl: url, source: d.source };
      return { ok: false, source: d.source };
    })();
    cache.set(rawUrl, job);
    job.then((r) => { if (!r.ok) cache.delete(rawUrl); });
    return job;
  }

  /* ---------- Visionneuse ---------- */
  let PSV = null; // modules chargés à la demande
  async function loadLibs() {
    if (PSV) return PSV;
    try {
      const [core, markers, fisheye] = await Promise.all([
        import('@photo-sphere-viewer/core'),
        import('@photo-sphere-viewer/markers-plugin'),
        import('@photo-sphere-viewer/dual-fisheye-adapter'),
      ]);
      PSV = { ...core, MarkersPlugin: markers.MarkersPlugin, DualFisheyeAdapter: fisheye.DualFisheyeAdapter };
      return PSV;
    } catch (e) {
      throw new Error(location.protocol === 'file:'
        ? 'Cette page est ouverte depuis l’ordinateur : la vue 360° a besoin de son adresse en ligne.'
        : 'La visionneuse 360° n’a pas pu se charger (fichiers du dossier lib/ manquants ?).');
    }
  }

  const LANG = {
    zoom: 'Zoom', zoomOut: 'Dézoomer', zoomIn: 'Zoomer', moveUp: 'Haut', moveDown: 'Bas', moveLeft: 'Gauche', moveRight: 'Droite',
    fullscreen: 'Plein écran', loading: 'Chargement…', menu: 'Menu', close: 'Fermer',
    twoFingers: 'Utilisez deux doigts pour naviguer', ctrlZoom: 'Ctrl + molette pour zoomer',
    loadError: 'La sphère n’a pas pu être chargée', webglError: 'Ce navigateur ne permet pas l’affichage 360° (WebGL)',
  };

  function panoOptions(scene) {
    if (scene.f !== 'p') return {};
    return {
      panoData: (img) => {
        const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        const fullHeight = Math.round(w / 2), ch = Math.min(h, fullHeight);
        return { isEquirectangular: true, fullWidth: w, fullHeight, croppedWidth: w, croppedHeight: ch, croppedX: 0, croppedY: Math.round((fullHeight - ch) / 2) };
      },
    };
  }

  /* ---------- Application ---------- */
  function startTour(tour, opts) {
    document.body.classList.add('mode-visite');
    if (opts.embed) document.body.classList.add('embed');
    document.title = (tour.t || tour.s[0].n || 'Visite 360°') + ' – Sphéro';
    const root = $('#app');
    root.hidden = false;

    const ui = {
      title: $('.sp-title', root), scene: $('.sp-scene', root), credit: $('.sp-credit', root),
      dialog: $('.sp-dialog', root), body: $('.sp-card-body', root), loading: $('.sp-loading', root),
      btnScenes: $('.sp-btn-scenes', root), btnPoints: $('.sp-btn-points', root), btnInfo: $('.sp-btn-info', root),
      open: $('.sp-open', root), veil: $('.sp-veil', root), flat: $('.sp-flat', root),
    };
    ui.title.textContent = tour.t || '';
    ui.btnScenes.hidden = !(tour.m && tour.s.length > 1);
    ui.btnInfo.hidden = !(tour.d || tour.a || tour.l || tour.t);

    // Intégré dans une page qui interdit le plein écran : on propose d'ouvrir la visite en grand.
    if (IN_IFRAME && !CAN_FULLSCREEN) {
      const u = new URL(location.href);
      u.searchParams.delete('embed');
      ui.open.href = u.href;
      ui.open.hidden = false;
    }
    // Sur écran tactile, dans une page : un voile évite de bloquer le défilement de la page autour.
    if (IN_IFRAME && TOUCH) {
      ui.veil.hidden = false;
      ui.veil.addEventListener('click', () => (ui.veil.hidden = true), { once: true });
    }

    let viewer = null, markers = null, adapterKind = null, current = -1, lastFocus = null, token = 0;

    function setLoading(text) {
      ui.loading.hidden = !text;
      ui.loading.textContent = text || '';
    }

    async function createViewer(scene, src) {
      const L = await loadLibs();
      if (viewer) viewer.destroy();
      adapterKind = scene.f === 'f' ? 'f' : 'e';
      viewer = new L.Viewer({
        container: $('.sp-viewer', root),
        adapter: scene.f === 'f' ? L.DualFisheyeAdapter : L.EquirectangularAdapter,
        panorama: src, ...panoOptions(scene),
        defaultYaw: scene.y, defaultPitch: scene.p, defaultZoomLvl: scene.z,
        navbar: CAN_FULLSCREEN ? ['zoom', 'fullscreen'] : ['zoom'],
        lang: LANG, loadingTxt: 'Chargement…',
        keyboard: 'always', mousewheelCtrlKey: opts.embed, touchmoveTwoFingers: false,
        plugins: [L.MarkersPlugin],
      });
      markers = viewer.getPlugin(L.MarkersPlugin);
      markers.addEventListener('select-marker', ({ marker }) => {
        const k = tour.s[current]?.k[marker.data?.i];
        if (k) activate(k);
      });
      await new Promise((res, rej) => {
        viewer.addEventListener('ready', res, { once: true });
        viewer.addEventListener('panorama-error', () => rej(new Error('image illisible')), { once: true });
      });
    }

    function markerFor(k, i) {
      const icon = k.x === 'g' ? '➜' : 'i';
      const label = k.t || (k.x === 'g' ? 'Aller vers : ' + tour.s[k.g].n : '');
      return {
        id: 'k' + i, position: { yaw: k.y, pitch: k.p },
        html: `<span class="sp-pt sp-pt--${k.x}">${icon}</span>`,
        size: { width: 40, height: 40 }, anchor: 'center center',
        tooltip: label ? { content: esc(label), position: 'top center' } : undefined,
        data: { i },
      };
    }

    async function goTo(i, { first = false } = {}) {
      const scene = tour.s[i];
      if (!scene) return;
      const my = ++token;
      closeDialog();
      ui.flat.hidden = true;
      setLoading('Chargement de « ' + scene.n + ' »…');
      const photo = await loadPhoto(scene.u, (n, t) => my === token && setLoading(`Chargement de « ${scene.n} » : ${mo(n)}${t ? ' sur ' + mo(t) : ''}`));
      if (my !== token) return;
      current = i;
      ui.scene.textContent = tour.s.length > 1 ? scene.n : '';
      ui.credit.textContent = scene.c;
      ui.credit.hidden = !scene.c;
      ui.btnPoints.hidden = !scene.k.length;
      try {
        if (!photo.ok) {
          setLoading('');
          showFlat(scene, photo);
          return;
        }
        const kind = scene.f === 'f' ? 'f' : 'e';
        if (!viewer || kind !== adapterKind) {
          await createViewer(scene, photo.src);
        } else {
          markers.clearMarkers();
          await viewer.setPanorama(photo.src, {
            position: { yaw: scene.y, pitch: scene.p }, zoom: scene.z,
            transition: first ? false : { speed: 800, rotation: false }, showLoader: false, ...panoOptions(scene),
          });
        }
        if (my !== token) return;
        markers.setMarkers(scene.k.map(markerFor));
        setLoading('');
        prefetchNeighbours(scene);
      } catch (e) {
        setLoading('');
        fail(e.message);
      }
    }

    function showFlat(scene, photo) {
      ui.flat.hidden = false;
      const why = photo.plainUrl
        ? `<p>Cette photo est bien en ligne, mais ${esc(photo.source || 'son hébergeur')} n’autorise pas son affichage en 360°.<br>Hébergez-la plutôt sur Dropbox ou Google Drive.</p><img src="${esc(photo.plainUrl)}" referrerpolicy="no-referrer" alt="${esc(scene.n)} (vue à plat)">`
        : '<p>La photo de cette sphère ne se charge pas. Le lien de partage a peut-être expiré, ou le fichier a été déplacé ou supprimé.</p>';
      ui.flat.innerHTML = `<div><h2>${esc(scene.n)}</h2>${why}</div>`;
    }

    // Prépare en arrière-plan les sphères voisines pour des passages fluides
    async function prefetchNeighbours(scene) {
      const targets = [...new Set(scene.k.filter((k) => k.x === 'g').map((k) => k.g))];
      for (const g of targets) await loadPhoto(tour.s[g].u).catch(() => {});
    }

    /* Fenêtres */
    function openDialog(html, label) {
      lastFocus = document.activeElement;
      ui.body.innerHTML = html;
      ui.dialog.setAttribute('aria-label', label || 'Détail');
      ui.dialog.hidden = false;
      ($('[data-autofocus]', ui.body) || $('.sp-card', root)).focus();
    }
    function closeDialog() {
      if (ui.dialog.hidden) return;
      ui.dialog.hidden = true;
      ui.body.innerHTML = '';
      if (lastFocus && root.contains(lastFocus)) lastFocus.focus();
    }
    $('.sp-close', root).addEventListener('click', closeDialog);
    ui.dialog.addEventListener('click', (e) => { if (e.target === ui.dialog) closeDialog(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDialog(); });

    function activate(k) {
      if (k.x === 'g') { goTo(k.g); return; }
      let h = `<h2 data-autofocus tabindex="-1">${esc(k.t || 'Information')}</h2>`;
      if (k.i) h += `<img class="sp-media" src="${esc(S.directUrl(k.i).url)}" referrerpolicy="no-referrer" alt="${esc(k.t)}">`;
      if (k.d) h += `<p>${richText(k.d)}</p>`;
      if (isWeb(k.h)) h += `<p><a class="sp-link" href="${esc(k.h)}" target="_blank" rel="noopener noreferrer">Ouvrir le lien ↗</a></p>`;
      openDialog(h, k.t || 'Information');
    }

    ui.btnPoints.addEventListener('click', () => {
      const s = tour.s[current];
      let h = '<h2 data-autofocus tabindex="-1">Points de cette sphère</h2><ul class="sp-list">';
      s.k.forEach((k, i) => {
        const name = k.t || (k.x === 'g' ? 'Aller vers : ' + tour.s[k.g].n : 'Information');
        h += `<li><button type="button" data-i="${i}"><span class="sp-pt sp-pt--${k.x}" aria-hidden="true">${k.x === 'g' ? '➜' : 'i'}</span> ${esc(name)}</button></li>`;
      });
      openDialog(h + '</ul>', 'Points de cette sphère');
      ui.body.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
        const k = s.k[+b.dataset.i];
        closeDialog();
        if (viewer) viewer.animate({ yaw: k.y, pitch: k.p, speed: '6rpm' }).then(() => activate(k));
        else activate(k);
      }));
    });

    ui.btnScenes.addEventListener('click', () => {
      let h = '<h2 data-autofocus tabindex="-1">Sphères de la visite</h2><ul class="sp-list">';
      tour.s.forEach((s, i) => { h += `<li><button type="button" data-i="${i}" ${i === current ? 'aria-current="true"' : ''}>${i + 1}. ${esc(s.n)}</button></li>`; });
      openDialog(h + '</ul>', 'Sphères de la visite');
      ui.body.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => goTo(+b.dataset.i)));
    });

    ui.btnInfo.addEventListener('click', () => {
      let h = `<h2 data-autofocus tabindex="-1">${esc(tour.t || 'À propos de cette visite')}</h2>`;
      if (tour.d) h += `<p>${richText(tour.d)}</p>`;
      const meta = [tour.a && 'Auteur·e : ' + tour.a, tour.l && 'Licence : ' + tour.l].filter(Boolean);
      if (meta.length) h += `<p class="sp-meta">${meta.map(esc).join('<br>')}</p>`;
      h += `<p class="sp-meta">${tour.s.length} sphère${tour.s.length > 1 ? 's' : ''} · réalisé avec <a href="${esc(location.href.split(/[?#]/)[0])}" target="_blank" rel="noopener">Sphéro</a></p>`;
      openDialog(h, 'À propos');
    });

    const start = Number.isInteger(opts.startScene) && tour.s[opts.startScene] ? opts.startScene : tour.st;
    goTo(start, { first: true });
    window.sphero = { tour, goTo, get viewer() { return viewer; } };
  }

  /* ---------- Page d'accueil (provisoire, en attendant l'éditeur) ---------- */
  function startHome() {
    $('#accueil').hidden = false;
    const out = (box, link) => {
      $(box).innerHTML = `<label>Lien obtenu<input type="text" readonly value="${esc(link)}"></label>
        <div class="row"><a class="btn primary" href="${esc(link)}">Ouvrir</a><button type="button" class="btn" data-copy>Copier le lien</button></div>`;
      $(box + ' [data-copy]').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(link); $(box + ' [data-copy]').textContent = 'Copié ✓'; }
        catch { $(box + ' input').select(); }
      });
    };
    $('#formSphere').addEventListener('submit', (e) => {
      e.preventDefault();
      const u = $('#inSphere').value.trim();
      if (u) out('#outSphere', S.sphereLink(u, $('#inTitre').value.trim() ? { t: $('#inTitre').value.trim() } : {}));
    });
    $('#formJson').addEventListener('submit', (e) => {
      e.preventDefault();
      const u = $('#inJson').value.trim();
      if (u) out('#outJson', S.fileLink(u));
    });
  }

  /* ---------- Démarrage ---------- */
  async function main() {
    let loc;
    try { loc = S.parseLocation(); }
    catch (e) { startHome(); fail('Ce lien de visite est abîmé ou incomplet (' + e.message + '). Vérifiez qu’il a été copié en entier.'); return; }
    if (loc.mode === 'accueil') { startHome(); return; }
    if (loc.mode === 'fichier') {
      document.body.classList.add('mode-visite');
      $('#app').hidden = false;
      $('.sp-loading').hidden = false;
      $('.sp-loading').textContent = 'Chargement de la visite…';
      const d = S.directUrl(loc.jsonUrl);
      let tour = null;
      for (const url of [d.url, ...d.alts.filter((a) => !/preview|thumbnail/.test(a))]) {
        try {
          const r = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
          if (!r.ok) continue;
          tour = S.normalize(JSON.parse(await r.text()));
          break;
        } catch { /* lien suivant */ }
      }
      if (!tour) {
        $('.sp-loading').hidden = true;
        fail('Le fichier de visite ne peut pas être lu. Le lien de partage a peut-être expiré, ou ' + (d.source || 'cet hébergeur') + ' ne permet pas les liens courts (utilisez le lien complet).');
        return;
      }
      startTour(tour, loc);
      return;
    }
    startTour(loc.tour, loc);
  }
  // Un autre lien de visite collé dans la barre d'adresse (seul le # change) : on recharge.
  window.addEventListener('hashchange', () => location.reload());
  main();
})();
