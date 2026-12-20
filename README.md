# 推し Oshi

Un journal d'animés et de mangas façon Letterboxd : recherche un titre, ouvre sa fiche, note-le et garde une trace de tout ce que tu regardes et lis.

**Site en ligne :** https://stacy11177.github.io/Oshi/

## Fonctionnalités

- **Accueil** : recherche instantanée (les résultats arrivent pendant que tu tapes, touche `/` pour y aller), « Ton espace » avec ta liste et tes derniers titres, rangées Tendances, Saison en cours et Incontournables
- **Cartes** : score AniList, ta note si le titre est dans ton journal, et un signet pour l'ajouter à ta liste en un clic
- **Fiche** : bannière et couleurs tirées de la couverture, score et popularité, bande-annonce, résumé repliable, personnages, épisodes ou tomes (couvertures japonaises ou françaises), œuvres du même univers et recommandations
- **Noter** : de ½ à 5 étoiles, date et avis, enregistrés dans le navigateur
- **Mon journal** : entrées par mois, vue Liste ou Affiches, recherche, filtre, modification, suppression annulable
- **Ma liste « À voir / À lire »** : un titre noté en sort tout seul ; le nombre de titres s'affiche dans le menu
- **Statistiques** : chiffres clés, répartition des notes, activité sur 12 mois, genres préférés et titres les mieux notés
- **Sauvegarde** : export et import du journal et de la liste dans un fichier `.json`
- **Sur téléphone** : barre d'onglets en bas de l'écran, comme une application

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
