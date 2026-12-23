# Sphéro (en construction)

Visites de photos 360° annotées pour la classe, sur le principe de [Comparo](https://github.com/CFoveau/avant-apres) : gratuit, sans compte, sans serveur, tout dans le lien.

## Étape 0 : page de test

`test.html` vérifie, dans le navigateur de chacun :

1. si une photo 360° partagée depuis Nextcloud (apps.education), Dropbox, Google Drive ou un lien direct peut s'afficher en 360° (autorisation CORS nécessaire à WebGL) ;
2. si un fichier `visite.json` rangé à côté des photos peut être lu (liens courts) ;
3. le comportement dans une iframe (Genially, Moodle, ENT) : affichage, plein écran, bouton « Ouvrir en grand » ;
4. les capacités du navigateur (WebGL, taille maximale des images, stockage local).

Un rapport à copier résume les résultats.

## Bibliothèques incluses (dossier `lib/`, sans dépendance à un service extérieur)

- [Photo Sphere Viewer](https://photo-sphere-viewer.js.org) 5.15.1, licence MIT
- [three.js](https://threejs.org) 0.185.1, licence MIT
