# 推し Oshi

Un journal d'animés et de mangas façon Letterboxd : recherche un titre, ouvre sa fiche, note-le et garde une trace de tout ce que tu regardes et lis.

**Site en ligne :** https://stacy11177.github.io/Oshi/

## Fonctionnalités

- **Accueil** : recherche instantanée (les résultats arrivent pendant que tu tapes, touche `/` pour y aller), « Ton espace » avec ta liste et tes derniers titres, rangées Tendances, Saison en cours, À venir (les prochains animés attendus) et Incontournables
- **Recherche** : une seule carte par animé (toutes ses saisons sont regroupées) ; une faute de frappe (« narto », « frier ») propose quand même les titres les plus ressemblants
- **Cartes** : score AniList, ta note si le titre est dans ton journal, et un signet pour l'ajouter à ta liste en un clic
- **Fiche** : bannière et couleurs tirées de la couverture, score et popularité, bande-annonce, résumé repliable, personnages, tomes (couvertures japonaises ou françaises), œuvres du même univers et recommandations
- **Saisons** : sur la fiche d'un animé, toutes ses saisons, films et spéciaux, pour choisir celle à voir et à noter
- **Épisodes** : vignettes (complétées par Kitsu quand AniList n'en a pas), coche « vu », « Vu jusqu'ici », bouton « Regarder », barre de progression, date du prochain épisode, découpage par 100 pour les longues séries
- **Où regarder** : bouton « Regarder sur… » et liste des plateformes officielles sur la fiche d'un animé, avec un lien JustWatch pour vérifier la disponibilité en France
- **Noter** : de ½ à 5 étoiles, date et avis, enregistrés dans le navigateur
- **Mon journal** : entrées par mois, vue Liste ou Affiches, recherche, filtre, modification, suppression annulable
- **Ma liste « À voir / À lire »** : un titre noté en sort tout seul ; le nombre de titres s'affiche dans le menu
- **Amis** : un pseudo et un lien de profil à partager ; ouvrir le lien d'un ami l'ajoute. Comparaison (titres en commun avec vos deux notes, pourcentage de compatibilité, coups de cœur de l'ami, titres à lui conseiller) et classement (titres, animés, mangas, épisodes vus, cette année, note moyenne). Sans compte ni serveur : le lien contient un résumé compressé du journal (sans les avis écrits)
- **Statistiques** : chiffres clés, répartition des notes, activité sur 12 mois, genres préférés et titres les mieux notés
- **Sauvegarde** : export et import du journal, de la liste, des épisodes vus, du profil et des amis dans un fichier `.json`
- **Sur téléphone** : barre d'onglets en bas de l'écran, comme une application

## Lancer le site

Aucune installation : ouvre `index.html` dans ton navigateur.

## Fichiers

- `index.html` : la structure de la page
- `style.css` : l'apparence (les couleurs se règlent en haut, dans `:root`)
- `app.js` : le comportement, en 11 parties numérotées (sommaire en haut du fichier)
- `donnees/` : les 2 000 animés et 2 000 mangas les plus populaires, pour la recherche tolérante aux fautes (sans dépenser de demandes AniList)
- `sw.js` : fait charger au navigateur la dernière version du site après une mise à jour

À chaque mise à jour, on augmente le numéro `?v=` de `style.css` et `app.js` dans `index.html`.

## Données

- Animés et mangas : [AniList](https://anilist.co) (API GraphQL gratuite)
- Couvertures des tomes : [MangaDex](https://mangadex.org)
- Images et titres d'épisodes manquants : [Kitsu](https://kitsu.app)
- Tes notes restent dans ton navigateur (`localStorage`) : pense à exporter ton journal de temps en temps.
