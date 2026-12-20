/*
  app.js : le COMPORTEMENT de la page.
  C'est ici qu'on appelle l'API AniList, qu'on affiche les résultats
  et (plus tard) qu'on enregistrera tes notes.

  Étape 2 : premier appel à AniList, avec une recherche écrite « en dur ».
*/

// ------------------------------------------------------------
// 1. L'adresse de l'API AniList
// ------------------------------------------------------------
// AniList utilise GraphQL : on lui envoie une « requête » qui décrit
// précisément les informations qu'on veut recevoir, et rien de plus.
const ANILIST_URL = "https://graphql.anilist.co";

// La requête GraphQL de recherche.
// $search et $type sont des « variables » : on leur donnera une valeur au moment de l'envoi.
const REQUETE_RECHERCHE = `
  query ($search: String, $type: MediaType) {
    Page(perPage: 12) {
      media(search: $search, type: $type, sort: SEARCH_MATCH) {
        id
        title { romaji english }
        coverImage { large }
        format
        startDate { year }
      }
    }
  }
`;

// ------------------------------------------------------------
// 2. Une fonction qui interroge AniList
// ------------------------------------------------------------
// « async » signifie que la fonction prend du temps (elle attend Internet).
// À l'intérieur, « await » veut dire : attends la réponse avant de continuer.
async function rechercherSurAniList(texte, type) {
  const reponse = await fetch(ANILIST_URL, {
    method: "POST", // on ENVOIE une requête
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    // JSON.stringify transforme un objet JavaScript en texte pour l'envoyer
    body: JSON.stringify({
      query: REQUETE_RECHERCHE,
      variables: { search: texte, type: type }, // type vaut "ANIME" ou "MANGA"
    }),
  });

  // Si AniList répond avec une erreur (ex. trop de requêtes), on s'arrête ici
  if (!reponse.ok) {
    throw new Error("AniList a répondu avec le code " + reponse.status);
  }

  // .json() transforme le texte reçu en objet JavaScript
  const donnees = await reponse.json();

  // La liste des résultats se trouve dans donnees.data.Page.media
  return donnees.data.Page.media;
}

// ------------------------------------------------------------
// 3. Une fonction qui affiche les résultats sur la page
// ------------------------------------------------------------
function afficherResultats(resultats, titreRecherche) {
  // On récupère la zone <main id="app"> du fichier index.html
  const app = document.getElementById("app");
  app.innerHTML = ""; // on vide la zone

  // Le titre de la section
  const titre = document.createElement("h2");
  titre.textContent = "Résultats pour « " + titreRecherche + " »";
  app.appendChild(titre);

  // Aucun résultat ?
  if (resultats.length === 0) {
    const vide = document.createElement("p");
    vide.textContent = "Aucun résultat.";
    app.appendChild(vide);
    return;
  }

  // La grille qui contiendra les cartes
  const grille = document.createElement("div");
  grille.className = "grille";

  // Pour chaque résultat, on fabrique une « carte » : couverture + titre + année
  for (const media of resultats) {
    const carte = document.createElement("div");
    carte.className = "carte";

    const image = document.createElement("img");
    image.src = media.coverImage.large;
    // On préfère le titre anglais ; s'il n'existe pas, on prend le titre japonais en lettres latines
    const nom = media.title.english || media.title.romaji;
    image.alt = "Couverture de " + nom;
    image.loading = "lazy"; // l'image ne se charge que quand elle devient visible

    const nomCarte = document.createElement("p");
    nomCarte.className = "carte-titre";
    nomCarte.textContent = nom;

    const infos = document.createElement("p");
    infos.className = "carte-infos";
    // Certains titres n'ont pas d'année connue : on affiche « ? » dans ce cas
    const annee = media.startDate.year || "?";
    infos.textContent = annee + " · " + (media.format || "");

    carte.appendChild(image);
    carte.appendChild(nomCarte);
    carte.appendChild(infos);
    grille.appendChild(carte);
  }

  app.appendChild(grille);
}

// Affiche un message (chargement, erreur…) à la place du contenu
function afficherMessage(texte) {
  const app = document.getElementById("app");
  app.innerHTML = "";
  const p = document.createElement("p");
  p.className = "message";
  p.textContent = texte;
  app.appendChild(p);
}

// ------------------------------------------------------------
// 4. On lance une recherche de test au chargement de la page
// ------------------------------------------------------------
async function demarrer() {
  const recherche = "Frieren"; // recherche écrite en dur (on ajoutera une vraie barre à l'étape 3)

  afficherMessage("Chargement…");

  // try / catch : on « essaie » le code, et s'il y a une erreur, on l'« attrape »
  // pour afficher un message clair au lieu de laisser la page planter.
  try {
    const resultats = await rechercherSurAniList(recherche, "ANIME");
    console.log("Réponse d'AniList :", resultats); // visible dans la console
    afficherResultats(resultats, recherche);
  } catch (erreur) {
    console.error(erreur);
    afficherMessage("Impossible de contacter AniList. Vérifie ta connexion et recharge la page.");
  }
}

demarrer();
