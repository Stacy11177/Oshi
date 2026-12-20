# 推し Oshi

Un journal d'animés et de mangas façon Letterboxd : recherche un titre, ouvre sa fiche, note-le et garde une trace de tout ce que tu regardes et lis.

**Site en ligne :** https://stacy11177.github.io/Oshi/ (une fois GitHub Pages activé)

## Fonctionnalités

- Recherche d'animés et de mangas, et tendances du moment sur l'accueil
- Fiche détaillée : couverture, bannière, résumé, genres, studio ou auteur
- Liste des épisodes (animés) et des tomes avec leurs couvertures, en édition japonaise ou française (mangas)
- Note de ½ à 5 étoiles, date et avis, enregistrés dans le navigateur
- Page « Mon journal » : entrées par mois, filtre, modification, suppression
- Liste « À voir / À lire » : un bouton sur chaque fiche, une page « Ma liste », et un titre noté en sort tout seul
- Page « Statistiques » : chiffres clés, répartition des notes, activité sur 12 mois, genres préférés et titres les mieux notés
- Export et import du journal et de la liste dans un fichier `.json` (sauvegarde, changement d'appareil)

## Lancer le site

Aucune installation : ouvre `index.html` dans ton navigateur.

## Fichiers

- `index.html` : la structure de la page
- `style.css` : l'apparence (les couleurs se règlent en haut, dans `:root`)
- `app.js` : le comportement, en 11 parties numérotées (sommaire en haut du fichier)

## Données

- Animés et mangas : [AniList](https://anilist.co) (API GraphQL gratuite)
- Couvertures des tomes : [MangaDex](https://mangadex.org)
- Tes notes restent dans ton navigateur (`localStorage`) : pense à exporter ton journal de temps en temps.
