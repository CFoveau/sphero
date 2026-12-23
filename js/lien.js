/* Sphéro – format des liens et des fichiers de visite (version 1).
 *
 * CE FORMAT NE DOIT PLUS CHANGER : les liens déjà partagés doivent toujours fonctionner.
 * On peut AJOUTER des clés (les anciennes versions les ignorent), jamais en retirer ni en changer le sens.
 *
 * Trois façons d'ouvrir une visite :
 *   1. Sphère seule, paramètres lisibles (comme Comparo) :
 *        ?s=<lien de la photo>&t=<titre>&d=<description>&c=<crédit>&f=e|p|f&y=<cap>&p=<inclinaison>&z=<zoom>
 *   2. Visite complète, tout dans le lien, après le # (jamais envoyé au serveur) :
 *        #1.<visite JSON compressée (deflate brut) en base64url>
 *   3. Lien court vers un fichier de visite rangé à côté des photos (Dropbox…) :
 *        ?j=<lien de partage du fichier visite.json>
 *   Communs : embed=1 (affichage pour iframe), sc=<n° de sphère de départ, à partir de 0>.
 *
 * Visite (JSON) :
 *   { "v":1, "t":titre, "d":description, "a":auteur, "l":licence, "m":0|1 (menu des sphères, 1 par défaut),
 *     "st":n° de la sphère de départ, "s":[ sphère… ] }
 * Sphère : { "n":nom, "u":lien de la photo (tel que collé), "c":crédit, "f":"e" équirectangulaire | "p" panorama partiel
 *            | "f" double fisheye, "y":cap (radians), "p":inclinaison (radians), "z":zoom 0-100, "k":[ point… ] }
 * Point :  { "x":"i" information | "g" passage, "y":cap, "p":inclinaison, "t":titre, "d":texte,
 *            "i":lien d'une image, "h":lien externe, "g":n° de la sphère de destination (passage) }
 */
(function () {
  'use strict';

  const VERSION = 1;

  /* ---------- Liens de partage -> liens directs (repris de Comparo) ---------- */
  // Retourne { url, source, alts } : alts = autres formes à essayer si la première échoue.
  function directUrl(raw) {
    const s = String(raw || '').trim().replace(/&amp;/g, '&');
    let u;
    try { u = new URL(s); } catch { return { url: s, source: '', alts: [] }; }
    if (!/^https?:$/.test(u.protocol)) return { url: s, source: '', alts: [] };
    const host = u.hostname.toLowerCase();

    // Dropbox : www.dropbox.com/s/... ou /scl/fi/...  ->  dl.dropboxusercontent.com (garde rlkey)
    if (/(^|\.)dropbox\.com$/.test(host) && !/^dl\.dropboxusercontent\.com$/.test(host)) {
      if (/^\/(s|scl\/fi|sh)\//.test(u.pathname)) {
        u.searchParams.delete('dl'); u.searchParams.delete('raw');
        const direct = new URL(u.href); direct.hostname = 'dl.dropboxusercontent.com';
        const raw2 = new URL(u.href); raw2.hostname = 'www.dropbox.com'; raw2.searchParams.set('raw', '1');
        return { url: direct.href, source: 'Dropbox', alts: [raw2.href] };
      }
    }
    if (host === 'dl.dropboxusercontent.com') return { url: u.href, source: 'Dropbox', alts: [] };

    // Google Drive : /file/d/ID/view ou open?id=ID  ->  lh3.googleusercontent.com (seul à autoriser le 360°)
    const lh = host === 'lh3.googleusercontent.com' && u.pathname.match(/^\/d\/([^/=]+)/);
    if (lh || host === 'drive.google.com' || host === 'docs.google.com') {
      const m = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = lh ? lh[1] : m ? m[1] : u.searchParams.get('id');
      if (id) {
        const e = encodeURIComponent(id);
        return { url: 'https://lh3.googleusercontent.com/d/' + e + '=w8000', source: 'Google Drive',
          alts: ['https://drive.google.com/thumbnail?id=' + e + '&sz=w8000', 'https://drive.google.com/uc?export=view&id=' + e] };
      }
    }

    // Nextcloud / ownCloud : https://serveur/(index.php/)s/TOKEN  ->  .../s/TOKEN/download
    const nc = u.pathname.match(/^(.*?)(\/index\.php)?\/s\/([A-Za-z0-9]{6,})(\/download|\/preview)?\/?$/);
    if (nc) {
      const root = u.origin + nc[1] + (nc[2] || ''), token = nc[3];
      const share = root + '/s/' + token;
      const files = u.searchParams.get('files');
      const qs = files ? '?' + new URLSearchParams({ path: u.searchParams.get('path') || '/', files }).toString() : '';
      const alts = [
        share + '/download' + qs,
        share + '/preview',
        root + '/apps/files_sharing/publicpreview/' + token + '?x=8000&y=8000&a=1' + (files ? '&file=' + encodeURIComponent(((u.searchParams.get('path') || '/').replace(/\/$/, '')) + '/' + files) : ''),
      ];
      return { url: alts[0], source: 'Nextcloud', alts: alts.slice(1) };
    }
    return { url: u.href, source: '', alts: [] };
  }

  /* ---------- Normalisation (tolère les fichiers incomplets ou plus récents) ---------- */
  const str = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '');
  const num = (v, d = 0) => (Number.isFinite(+v) && v !== '' && v !== null ? +v : d);
  const FORMATS = { e: 1, p: 1, f: 1 };

  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.s) || !raw.s.length) throw new Error('Cette visite ne contient aucune sphère.');
    const scenes = raw.s.slice(0, 200).map((s, i) => ({
      n: str(s?.n, 200) || 'Sphère ' + (i + 1),
      u: str(s?.u, 3000),
      c: str(s?.c, 500),
      f: FORMATS[s?.f] ? s.f : 'e',
      y: num(s?.y), p: num(s?.p), z: Math.min(100, Math.max(0, num(s?.z, 50))),
      k: (Array.isArray(s?.k) ? s.k : []).slice(0, 300).map((k) => ({
        x: k?.x === 'g' ? 'g' : 'i',
        y: num(k?.y), p: num(k?.p),
        t: str(k?.t, 300), d: str(k?.d), i: str(k?.i, 3000), h: str(k?.h, 3000),
        g: Number.isInteger(k?.g) ? k.g : -1,
      })),
    }));
    // Passages vers une sphère inexistante : ignorés
    scenes.forEach((s) => (s.k = s.k.filter((k) => k.x !== 'g' || (k.g >= 0 && k.g < scenes.length))));
    const st = Number.isInteger(raw.st) && raw.st >= 0 && raw.st < scenes.length ? raw.st : 0;
    return { v: VERSION, t: str(raw.t, 300), d: str(raw.d), a: str(raw.a, 300), l: str(raw.l, 200), m: raw.m === 0 ? 0 : 1, st, s: scenes };
  }

  /* ---------- Compression pour le lien complet ---------- */
  function b64url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64url(s) {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Supprime les valeurs par défaut pour raccourcir le lien
  function compact(tour) {
    const t = normalize(tour);
    const o = { v: VERSION };
    for (const k of ['t', 'd', 'a', 'l']) if (t[k]) o[k] = t[k];
    if (t.m === 0) o.m = 0;
    if (t.st) o.st = t.st;
    const r = (x) => Math.round(x * 1000) / 1000;
    o.s = t.s.map((s) => {
      const c = { n: s.n, u: s.u };
      if (s.c) c.c = s.c;
      if (s.f !== 'e') c.f = s.f;
      if (s.y) c.y = r(s.y);
      if (s.p) c.p = r(s.p);
      if (s.z !== 50) c.z = Math.round(s.z);
      if (s.k.length) c.k = s.k.map((k) => {
        const q = { x: k.x, y: r(k.y), p: r(k.p) };
        for (const key of ['t', 'd', 'i', 'h']) if (k[key]) q[key] = k[key];
        if (k.x === 'g') q.g = k.g;
        return q;
      });
      return c;
    });
    return o;
  }
  function encodeTour(tour) {
    const json = JSON.stringify(compact(tour));
    return VERSION + '.' + b64url(fflate.deflateSync(fflate.strToU8(json), { level: 9 }));
  }
  function decodeTour(hash) {
    const m = String(hash || '').replace(/^#/, '').match(/^(\d+)\.([A-Za-z0-9_-]+)$/);
    if (!m) return null;
    if (+m[1] !== 1) throw new Error('Ce lien a été créé par une version plus récente de Sphéro.');
    return normalize(JSON.parse(fflate.strFromU8(fflate.inflateSync(unb64url(m[2])))));
  }

  /* ---------- Lecture de l'adresse de la page ---------- */
  // Retourne { mode: 'accueil'|'sphere'|'visite'|'fichier', tour?, jsonUrl?, embed, startScene }
  function parseLocation(loc = location) {
    const p = new URLSearchParams(loc.search);
    const base = { embed: p.get('embed') === '1', startScene: p.has('sc') ? parseInt(p.get('sc'), 10) : null };
    if (loc.hash && loc.hash.length > 3) {
      const tour = decodeTour(loc.hash);
      if (tour) return { ...base, mode: 'visite', tour };
    }
    if (p.get('j')) return { ...base, mode: 'fichier', jsonUrl: p.get('j') };
    if (p.get('s')) {
      const tour = normalize({
        t: p.get('t') || '', d: p.get('d') || '',
        s: [{ n: p.get('t') || 'Sphère', u: p.get('s'), c: p.get('c') || '', f: p.get('f') || 'e', y: p.get('y'), p: p.get('p'), z: p.has('z') ? p.get('z') : 50 }],
      });
      return { ...base, mode: 'sphere', tour };
    }
    return { ...base, mode: 'accueil' };
  }

  function pageBase() { return location.href.split(/[?#]/)[0]; }
  function sphereLink(url, extra = {}) {
    const q = new URLSearchParams({ s: url, ...extra });
    return pageBase() + '?' + q.toString();
  }
  function fileLink(jsonUrl) { return pageBase() + '?j=' + encodeURIComponent(jsonUrl); }
  function fullLink(tour) { return pageBase() + '#' + encodeTour(tour); }
  function withEmbed(link) {
    const [a, h] = link.split('#');
    return a + (a.includes('?') ? '&' : '?') + 'embed=1' + (h ? '#' + h : '');
  }

  window.Sphero = Object.assign(window.Sphero || {}, {
    VERSION, directUrl, normalize, compact, encodeTour, decodeTour, parseLocation, sphereLink, fileLink, fullLink, withEmbed,
  });
})();
