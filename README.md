# Sphéro (en construction)

Visites de photos 360° annotées pour la classe, sur le principe de [Comparo](https://github.com/CFoveau/avant-apres) : gratuit, sans compte, sans serveur, tout dans le lien.

## Ce qui existe

- **`index.html`** : le lecteur de visites (étape 1). Il affiche une sphère seule ou une visite (passages entre sphères, points d'information) à partir d'un lien. Sans paramètre, il ouvre une page d'accueil provisoire.
- **`demo/`** : des liens de démonstration et un fichier `visite-demo.json`.
- **`test.html`** : la page de test de compatibilité (hébergeurs, iframe, navigateur).

## Hébergeurs testés

| Service | Photos 360° | Lien court (fichier .json) |
|---|---|---|
| Dropbox | ✅ | ✅ |
| Google Drive | ✅ | ❌ (lien complet ou fichier exporté) |
| Nextcloud apps.education | à tester | à tester |
| Genially (iframe) | ✅ plein écran disponible | — |

## Le principe : tout est dans le lien

Trois sortes de liens, toutes sans serveur :

1. **Sphère seule** : paramètres lisibles, comme dans Comparo.
   `?s=<lien de la photo>&t=<titre>&d=<description>&c=<crédit>&f=e|p|f&y=<cap>&p=<inclinaison>&z=<zoom>`
2. **Visite complète** : toute la visite est compressée après le `#`, une partie du lien qui n'est jamais envoyée au serveur.
   `#1.<données>`
3. **Lien court** : `?j=<lien de partage d'un fichier visite.json>`, rangé à côté des photos (Dropbox).

Communs aux trois : `embed=1` (affichage pour iframe), `sc=<n°>` (sphère de départ, en partant de 0).

Les liens de partage Dropbox, Google Drive et Nextcloud sont convertis automatiquement en liens directs (même fonction que dans Comparo). Le lien garde le lien de partage d'origine : si un service change ses adresses, il suffira de mettre à jour la conversion.

Le format est décrit en tête de `js/lien.js`. **Il ne doit plus changer** : les liens déjà partagés doivent toujours fonctionner. On peut ajouter des clés, jamais en retirer ni en changer le sens.

## Dans une iframe (Genially, Moodle, ENT)

- Avec `embed=1`, la molette ne zoome qu'avec Ctrl, pour ne pas gêner le défilement de la page.
- Si la plateforme autorise le plein écran, le bouton plein écran est affiché. Sinon, un bouton « Ouvrir en grand » ouvre la visite dans un nouvel onglet.
- Sur écran tactile, un voile « Toucher pour explorer » laisse la page défiler tant qu'on n'a pas touché la sphère.

## Organisation des fichiers

```
index.html        lecteur + accueil provisoire
js/lien.js        format des liens et des fichiers de visite, conversion des liens de partage
js/lecteur.js     affichage de la visite
lib/              bibliothèques incluses (aucun service extérieur)
demo/             liens et fichier de démonstration
test.html         page de test de compatibilité
```

## Bibliothèques incluses (dossier `lib/`)

- [Photo Sphere Viewer](https://photo-sphere-viewer.js.org) 5.15.1, licence MIT
- [three.js](https://threejs.org) 0.185.1, licence MIT
- [fflate](https://github.com/101arrowz/fflate) 0.8.4, licence MIT (compression des liens)
