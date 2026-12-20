/*
  sw.js : le « service worker » d'Oshi.

  C'est un petit programme que le navigateur installe à côté du site.
  Il voit passer chaque fichier que le site demande (index.html, style.css, app.js…).

  Son seul rôle ici : toujours demander la DERNIÈRE version de nos fichiers.
  Sans lui, le navigateur peut garder une ancienne copie pendant quelques minutes
  après une mise à jour (c'est le « cache »), et il fallait faire Ctrl + F5.

  « no-cache » ne veut pas dire « ne rien garder » : le navigateur demande au
  serveur « ma copie est-elle encore la bonne ? ». Si oui, le serveur répond
  « pas de changement » en quelques octets : c'est presque aussi rapide.
*/

// Une nouvelle version de ce fichier s'active tout de suite, sans attendre
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", evenement => evenement.waitUntil(self.clients.claim()));

self.addEventListener("fetch", evenement => {
  const demande = evenement.request;
  // On ne touche qu'aux fichiers de NOTRE site (pas AniList, ni les images),
  // et seulement aux lectures (GET)
  if (demande.method !== "GET" || new URL(demande.url).origin !== self.location.origin) return;

  evenement.respondWith(
    // (on redonne seulement l'adresse : c'est la forme acceptée pour tous les fichiers, page comprise)
    fetch(demande.url, { cache: "no-cache" })
      // Si ça échoue (ex. pas d'Internet), on laisse le navigateur faire comme d'habitude
      .catch(() => fetch(demande))
  );
});
