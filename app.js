/*
  app.js : le COMPORTEMENT de la page.
  C'est ici qu'on appelle l'API AniList, qu'on affiche les résultats
  et (plus tard) qu'on enregistrera tes notes.

  Le fichier est rangé en parties :
    1. Parler à AniList
    2. Traductions (formats, statuts, genres)
    3. La recherche
    4. La fiche d'un animé ou d'un manga
    5. La liste des épisodes (animé)
    6. La liste des tomes et leurs couvertures (manga, via MangaDex)
    7. Le journal : noter et enregistrer dans le navigateur
    8. La page « Mon journal » : liste, modification, suppression, export, import
    9. La liste « À voir / À lire »
   10. La navigation entre les pages
*/


// ============================================================
// 1. PARLER À ANILIST
// ============================================================

// AniList utilise GraphQL : on lui envoie une « requête » qui décrit
// précisément les informations qu'on veut recevoir, et rien de plus.
const ANILIST_URL = "https://graphql.anilist.co";

// Une seule fonction pour envoyer N'IMPORTE QUELLE requête à AniList.
// La recherche et la fiche l'utilisent toutes les deux.
// « async » signifie que la fonction prend du temps (elle attend Internet).
// À l'intérieur, « await » veut dire : attends la réponse avant de continuer.
async function appelerAniList(requete, variables) {
  const reponse = await fetch(ANILIST_URL, {
    method: "POST", // on ENVOIE une requête
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    // JSON.stringify transforme un objet JavaScript en texte pour l'envoyer
    body: JSON.stringify({ query: requete, variables: variables }),
  });

  // Si AniList répond avec une erreur (ex. trop de requêtes), on s'arrête ici
  if (!reponse.ok) {
    throw new Error("AniList a répondu avec le code " + reponse.status);
  }

  // .json() transforme le texte reçu en objet JavaScript
  const donnees = await reponse.json();
  return donnees.data;
}


// ============================================================
// 2. TRADUCTIONS
// ============================================================
// AniList répond en anglais avec des codes (ex. "FINISHED").
// Ces « dictionnaires » associent chaque code à son texte en français.

const FORMATS = {
  TV: "Série TV", TV_SHORT: "Série courte", MOVIE: "Film", SPECIAL: "Spécial",
  OVA: "OVA", ONA: "ONA", MUSIC: "Clip",
  MANGA: "Manga", NOVEL: "Roman", ONE_SHOT: "One shot",
};

const STATUTS = {
  FINISHED: "Terminé", RELEASING: "En cours", NOT_YET_RELEASED: "À venir",
  CANCELLED: "Annulé", HIATUS: "En pause",
};

const GENRES = {
  Action: "Action", Adventure: "Aventure", Comedy: "Comédie", Drama: "Drame",
  Ecchi: "Ecchi", Fantasy: "Fantasy", Horror: "Horreur", "Mahou Shoujo": "Mahou shoujo",
  Mecha: "Mecha", Music: "Musique", Mystery: "Mystère", Psychological: "Psychologique",
  Romance: "Romance", "Sci-Fi": "Science-fiction", "Slice of Life": "Tranche de vie",
  Sports: "Sport", Supernatural: "Surnaturel", Thriller: "Thriller",
};

// Renvoie la traduction si on la connaît, sinon le texte d'origine
function traduire(dictionnaire, code) {
  return dictionnaire[code] || code || "";
}

// Le titre à afficher : anglais s'il existe, sinon japonais en lettres latines
function titreDe(media) {
  return media.title.english || media.title.romaji;
}

// Petit raccourci pour créer un élément HTML avec une classe et un texte.
// Ex. : creer("p", "carte-titre", "One Piece") donne <p class="carte-titre">One Piece</p>
// On utilise textContent (et non innerHTML) : le texte est affiché tel quel,
// sans jamais être interprété comme du code. C'est plus sûr.
function creer(balise, classe, texte) {
  const element = document.createElement(balise);
  if (classe) element.className = classe;
  if (texte !== undefined) element.textContent = texte;
  return element;
}


// ============================================================
// 3. LA RECHERCHE
// ============================================================

// isAdult: false écarte les titres pour adultes.
// $search et $type sont des « variables » : on leur donne une valeur au moment de l'envoi.
const REQUETE_RECHERCHE = `
  query ($search: String, $type: MediaType) {
    Page(perPage: 12) {
      media(search: $search, type: $type, sort: SEARCH_MATCH, isAdult: false) {
        id
        type
        title { romaji english }
        coverImage { large }
        format
        startDate { year }
      }
    }
  }
`;

// Fabrique une « carte » : couverture + titre + année et format.
// La carte est un LIEN : cliquer dessus change l'adresse en #/anime/123 ou #/manga/123,
// et la navigation (dernière partie) affiche alors la fiche correspondante.
function creerCarte(media) {
  const carte = creer("a", "carte");
  carte.href = "#/" + media.type.toLowerCase() + "/" + media.id;

  const image = document.createElement("img");
  image.src = media.coverImage.large;
  image.alt = "Couverture de " + titreDe(media);
  image.loading = "lazy"; // l'image ne se charge que quand elle devient visible

  // Certains titres n'ont pas d'année connue : on affiche « ? » dans ce cas
  const annee = media.startDate.year || "?";

  carte.appendChild(image);
  carte.appendChild(creer("p", "carte-titre", titreDe(media)));
  carte.appendChild(creer("p", "carte-infos", annee + " · " + traduire(FORMATS, media.format)));
  return carte;
}

function afficherResultats(resultats, titreRecherche) {
  const zone = document.getElementById("resultats");
  zone.innerHTML = ""; // on vide la zone (anciens résultats)

  zone.appendChild(creer("h2", "titre-rangee", "Résultats pour « " + titreRecherche + " »"));

  if (resultats.length === 0) {
    zone.appendChild(creer("p", "message",
      "Aucun résultat. Vérifie l'orthographe, ou essaie le titre japonais."));
    return;
  }

  const grille = creer("div", "grille");

  for (const media of resultats) {
    grille.appendChild(creerCarte(media));
  }

  zone.appendChild(grille);
}

// Affiche un message (chargement, erreur…) dans une zone donnée
function afficherMessage(zone, texte) {
  zone.innerHTML = "";
  zone.appendChild(creer("p", "message", texte));
}

async function lancerRecherche(texte, type) {
  const zone = document.getElementById("resultats");
  afficherMessage(zone, "Chargement…");

  // try / catch : on « essaie » le code, et s'il y a une erreur, on l'« attrape »
  // pour afficher un message clair au lieu de laisser la page planter.
  try {
    const donnees = await appelerAniList(REQUETE_RECHERCHE, { search: texte, type: type });
    afficherResultats(donnees.Page.media, texte);
  } catch (erreur) {
    console.error(erreur);
    afficherMessage(zone, "Impossible de contacter AniList. Vérifie ta connexion et réessaie.");
  }
}

const formulaire = document.getElementById("formulaire-recherche");
const champ = document.getElementById("champ-recherche");

// addEventListener : « quand il se passe tel événement, exécute cette fonction ».
// Ici, l'événement « submit » = le formulaire est envoyé (Entrée ou clic sur le bouton).
formulaire.addEventListener("submit", function (evenement) {
  // Par défaut, envoyer un formulaire recharge la page : on l'en empêche.
  evenement.preventDefault();

  const texte = champ.value.trim(); // .trim() enlève les espaces au début et à la fin
  if (texte === "") {
    champ.focus();
    return;
  }

  // On lit quel bouton radio est coché : "ANIME" ou "MANGA"
  const type = formulaire.querySelector('input[name="type"]:checked').value;
  lancerRecherche(texte, type);
});

// Quand on change Animé ↔ Manga alors qu'un titre est déjà tapé,
// on relance directement la recherche.
for (const bouton of formulaire.querySelectorAll('input[name="type"]')) {
  bouton.addEventListener("change", function () {
    if (champ.value.trim() !== "") {
      formulaire.requestSubmit();
    }
  });
}


// --- Les tendances du moment (page d'accueil) -------------------------------
// Une seule requête, mais deux listes : GraphQL permet de donner un « surnom »
// à chaque morceau (animes: … et mangas: …) pour en demander plusieurs d'un coup.
const REQUETE_TENDANCES = `
  query {
    animes: Page(perPage: 12) {
      media(type: ANIME, sort: TRENDING_DESC, isAdult: false) {
        id type title { romaji english } coverImage { large } format startDate { year }
      }
    }
    mangas: Page(perPage: 12) {
      media(type: MANGA, sort: TRENDING_DESC, isAdult: false) {
        id type title { romaji english } coverImage { large } format startDate { year }
      }
    }
  }
`;

async function afficherTendances() {
  let donnees;
  try {
    donnees = await appelerAniList(REQUETE_TENDANCES, {});
  } catch (erreur) {
    console.warn("Tendances indisponibles :", erreur);
    return; // pas grave : l'accueil reste utilisable sans elles
  }
  const animes = donnees.animes.media;
  const mangas = donnees.mangas.media;

  // 1) La mosaïque décorative derrière le titre : animés et mangas mélangés
  const mosaique = document.getElementById("mosaique");
  const melange = [];
  for (let i = 0; i < 12; i++) {
    if (animes[i]) melange.push(animes[i]);
    if (mangas[i]) melange.push(mangas[i]);
  }
  for (const media of melange) {
    const image = document.createElement("img");
    image.src = media.coverImage.large;
    image.alt = "";
    mosaique.appendChild(image);
  }

  // 2) Deux rangées de cartes qui défilent horizontalement
  const zone = document.getElementById("tendances");
  for (const [titre, liste] of [["Animés du moment", animes], ["Mangas du moment", mangas]]) {
    zone.appendChild(creer("h2", "titre-rangee", titre));
    const rangee = creer("div", "rangee");
    for (const media of liste) rangee.appendChild(creerCarte(media));
    zone.appendChild(rangee);
  }
}

afficherTendances();


// ============================================================
// 4. LA FICHE D'UN ANIMÉ OU D'UN MANGA
// ============================================================

// On demande cette fois beaucoup plus d'informations, pour UN SEUL titre ($id).
// - studios(isMain: true) : le studio principal (pour les animés)
// - staff : les personnes qui ont travaillé dessus, avec leur rôle (pour trouver l'auteur d'un manga)
// - nextAiringEpisode : le prochain épisode à sortir (utile pour une série en cours)
// - streamingEpisodes : les titres d'épisodes connus (pas toujours complets)
const REQUETE_FICHE = `
  query ($id: Int) {
    Media(id: $id) {
      id
      type
      title { romaji english native }
      coverImage { extraLarge color }
      bannerImage
      description
      format
      status
      episodes
      nextAiringEpisode { episode }
      streamingEpisodes { title }
      chapters
      volumes
      averageScore
      genres
      startDate { year }
      siteUrl
      studios(isMain: true) { nodes { name } }
      staff(perPage: 10, sort: RELEVANCE) { edges { role node { name { full } } } }
    }
  }
`;

// AniList écrit le résumé avec quelques balises HTML (<br>, <i>…).
// On les transforme en texte simple : les <br> deviennent des retours à la ligne,
// puis DOMParser lit le reste et on ne garde que le texte (textContent).
function nettoyerResume(html) {
  if (!html) return "Pas de résumé disponible.";
  const avecRetours = html.replace(/<br\s*\/?>/gi, "\n");
  const documentTemporaire = new DOMParser().parseFromString(avecRetours, "text/html");
  return documentTemporaire.body.textContent.replace(/\n{3,}/g, "\n\n").trim();
}

// Les auteurs d'un manga : on garde les personnes dont le rôle parle d'histoire ou de dessin
function auteursDe(media) {
  const noms = [];
  for (const lien of media.staff.edges) {
    const role = lien.role.toLowerCase();
    // Sur AniList, les rôles s'écrivent « Story », « Art » ou « Story & Art »
    if ((role.startsWith("story") || role.startsWith("art")) && !noms.includes(lien.node.name.full)) {
      noms.push(lien.node.name.full);
    }
  }
  return noms.join(", ");
}

// Construit la liste « Format : Série TV », « Épisodes : 28 »… en sautant les infos inconnues
function infosDe(media) {
  const infos = [];
  const ajouter = function (nom, valeur) {
    if (valeur) infos.push([nom, valeur]);
  };

  ajouter("Format", traduire(FORMATS, media.format));
  ajouter("Statut", traduire(STATUTS, media.status));
  ajouter("Année", media.startDate.year);

  if (media.type === "ANIME") {
    ajouter("Studio", media.studios.nodes.map(s => s.name).join(", "));
    ajouter("Épisodes", media.episodes);
  } else {
    ajouter("Auteur", auteursDe(media));
    ajouter("Tomes", media.volumes);
    ajouter("Chapitres", media.chapters);
  }

  if (media.averageScore) ajouter("Score AniList", media.averageScore + " / 100");
  return infos;
}

function afficherFiche(media) {
  const page = document.getElementById("page-fiche");
  page.innerHTML = "";

  // --- La bannière (grande image en haut). Si le titre n'en a pas,
  //     on fait un dégradé avec la couleur principale de la couverture.
  const banniere = creer("div", "banniere");
  if (media.bannerImage) {
    banniere.style.backgroundImage = "url(" + JSON.stringify(media.bannerImage) + ")";
  } else {
    banniere.style.background = "linear-gradient(135deg, " + (media.coverImage.color || "#2a323b") + ", var(--fond))";
  }
  page.appendChild(banniere);

  // --- Le corps de la fiche : couverture à gauche, textes à droite
  const corps = creer("div", "fiche");

  const colonneGauche = creer("div", "fiche-gauche");
  const couverture = document.createElement("img");
  couverture.className = "fiche-couverture";
  couverture.src = media.coverImage.extraLarge;
  couverture.alt = "Couverture de " + titreDe(media);
  colonneGauche.appendChild(couverture);

  // Le petit tableau d'infos (format, statut, studio/auteur…)
  const liste = creer("dl", "fiche-infos");
  for (const [nom, valeur] of infosDe(media)) {
    liste.appendChild(creer("dt", "", nom));
    liste.appendChild(creer("dd", "", String(valeur)));
  }
  colonneGauche.appendChild(liste);

  const lienAniList = creer("a", "lien-discret", "Voir sur AniList ↗");
  lienAniList.href = media.siteUrl;
  lienAniList.target = "_blank";
  lienAniList.rel = "noopener";
  colonneGauche.appendChild(lienAniList);

  const colonneDroite = creer("div", "fiche-droite");
  colonneDroite.appendChild(creer("p", "fiche-type", media.type === "ANIME" ? "Animé" : "Manga"));
  colonneDroite.appendChild(creer("h1", "fiche-titre", titreDe(media)));

  // Titre japonais d'origine, s'il est différent
  if (media.title.native) {
    colonneDroite.appendChild(creer("p", "fiche-titre-original", media.title.native));
  }

  // Les genres, sous forme de petites étiquettes
  const genres = creer("ul", "genres");
  for (const genre of media.genres) {
    genres.appendChild(creer("li", "", traduire(GENRES, genre)));
  }
  colonneDroite.appendChild(genres);

  // Le bouton « + À voir » / « + À lire » (partie 9)
  const boutonListe = creerBoutonListe(media);
  colonneDroite.appendChild(boutonListe);

  // Le panneau « Noter et ajouter à mon journal » (partie 7).
  // On lui passe le bouton : noter un titre le retire de la liste, il faudra alors le mettre à jour.
  colonneDroite.appendChild(creerPanneauJournal(media, boutonListe));

  colonneDroite.appendChild(creer("h2", "", "Résumé"));
  colonneDroite.appendChild(creer("p", "resume", nettoyerResume(media.description)));
  colonneDroite.appendChild(creer("p", "note-langue", "Résumé fourni en anglais par AniList."));

  // La zone de la liste des épisodes ou des tomes, sous le résumé
  const zoneListe = creer("section", "zone-liste");
  colonneDroite.appendChild(zoneListe);

  corps.appendChild(colonneGauche);
  corps.appendChild(colonneDroite);
  page.appendChild(corps);

  if (media.type === "ANIME") {
    afficherEpisodes(zoneListe, media);
  } else {
    afficherTomes(zoneListe, media); // va chercher les couvertures chez MangaDex
  }

  // Le titre de l'onglet du navigateur
  document.title = titreDe(media) + " — Oshi";
}

async function ouvrirFiche(id) {
  const page = document.getElementById("page-fiche");
  afficherMessage(page, "Chargement de la fiche…");
  window.scrollTo(0, 0); // on remonte en haut de la page

  try {
    const donnees = await appelerAniList(REQUETE_FICHE, { id: id });
    // Si l'utilisateur a déjà cliqué ailleurs pendant le chargement,
    // on n'affiche pas cette fiche (elle n'est plus demandée).
    if (!location.hash.endsWith("/" + id)) return;
    afficherFiche(donnees.Media);
  } catch (erreur) {
    console.error(erreur);
    afficherMessage(page, "Impossible de charger cette fiche. Vérifie ta connexion et réessaie.");
  }
}


// ============================================================
// 5. LA LISTE DES ÉPISODES (ANIMÉ)
// ============================================================

// Combien d'éléments on montre avant le bouton « Tout afficher »
// (One Piece a plus de 1 000 épisodes : inutile de tout afficher d'un coup).
const NOMBRE_AVANT_BOUTON = 48;

// Ajoute à « zone » un titre de section, ex. « Épisodes (28) »
function ajouterTitreSection(zone, texte) {
  zone.appendChild(creer("h2", "", texte));
}

// Remplit « conteneur » (déjà placé dans la page) avec les éléments fabriqués
// par « fabriquer(numero) », de 1 à « total ». Au-delà de NOMBRE_AVANT_BOUTON,
// on ajoute juste après un bouton « Tout afficher » qui fabrique le reste.
function remplirListe(conteneur, total, fabriquer) {
  const premiers = Math.min(total, NOMBRE_AVANT_BOUTON);
  for (let numero = 1; numero <= premiers; numero++) {
    conteneur.appendChild(fabriquer(numero));
  }

  if (total > premiers) {
    const bouton = creer("button", "bouton-plus", "Tout afficher (" + total + ")");
    bouton.type = "button";
    bouton.addEventListener("click", function () {
      for (let numero = premiers + 1; numero <= total; numero++) {
        conteneur.appendChild(fabriquer(numero));
      }
      bouton.remove(); // le bouton ne sert plus à rien
    });
    conteneur.after(bouton); // .after() place le bouton juste après la liste
  }
}

function afficherEpisodes(zone, media) {
  // AniList donne quelques titres d'épisodes, sous la forme « Episode 12 - Titre ».
  // On les range dans un objet : titres[12] = "Titre".
  const titres = {};
  let plusGrandNumero = 0;
  for (const episode of media.streamingEpisodes) {
    const morceaux = episode.title.match(/^Episode (\d+)\s*-\s*(.+)$/i);
    if (morceaux) {
      const numero = Number(morceaux[1]);
      titres[numero] = morceaux[2];
      plusGrandNumero = Math.max(plusGrandNumero, numero);
    }
  }

  // Le nombre d'épisodes :
  // - s'il est connu (série terminée), on le prend ;
  // - sinon (série en cours), c'est le numéro du prochain épisode moins 1 ;
  // - sinon, le plus grand numéro trouvé dans les titres.
  let total = media.episodes;
  if (!total && media.nextAiringEpisode) total = media.nextAiringEpisode.episode - 1;
  if (!total) total = plusGrandNumero;

  if (!total) {
    ajouterTitreSection(zone, "Épisodes");
    zone.appendChild(creer("p", "message-petit", "Aucun épisode connu pour l'instant."));
    return;
  }

  ajouterTitreSection(zone, "Épisodes (" + total + ")");
  if (media.nextAiringEpisode) {
    zone.appendChild(creer("p", "message-petit",
      "Série en cours : l'épisode " + media.nextAiringEpisode.episode + " n'est pas encore sorti."));
  }

  const liste = creer("ol", "liste-episodes");
  zone.appendChild(liste);
  remplirListe(liste, total, function (numero) {
    const ligne = creer("li");
    ligne.appendChild(creer("span", "episode-numero", String(numero)));
    // Si on ne connaît pas le titre, on écrit simplement « Épisode 12 »
    ligne.appendChild(creer("span", "episode-titre", titres[numero] || "Épisode " + numero));
    return ligne;
  });
}


// ============================================================
// 6. LA LISTE DES TOMES ET LEURS COUVERTURES (MANGA, VIA MANGADEX)
// ============================================================
// AniList ne donne qu'une image par manga. Les couvertures de chaque tome
// viennent donc d'un deuxième site : MangaDex (gratuit, sans compte).
// Étapes : 1) retrouver le manga chez MangaDex grâce à son numéro AniList,
//          2) récupérer toutes ses couvertures, 3) en garder une par tome.

const MANGADEX_API = "https://api.mangadex.org";
const MANGADEX_IMAGES = "https://uploads.mangadex.org/covers";

// L'édition choisie ("ja" = japonaise, "fr" = française) est gardée
// dans le navigateur (localStorage) pour s'en souvenir à la prochaine visite.
function editionChoisie() {
  return localStorage.getItem("oshi-edition") || "ja";
}

// Un appel simple à MangaDex (une adresse → un objet JavaScript)
async function appelerMangaDex(chemin) {
  const reponse = await fetch(MANGADEX_API + chemin);
  if (!reponse.ok) throw new Error("MangaDex a répondu avec le code " + reponse.status);
  return reponse.json();
}

// 1) Retrouver le manga chez MangaDex.
// On cherche par titre, puis on garde le résultat dont le lien AniList
// (links.al) correspond exactement : pas de risque de confondre deux séries.
async function trouverSurMangaDex(media) {
  const titresAEssayer = [media.title.romaji, media.title.english].filter(Boolean);
  for (const titre of titresAEssayer) {
    // encodeURIComponent protège les espaces et caractères spéciaux dans l'adresse
    const resultat = await appelerMangaDex("/manga?limit=20&title=" + encodeURIComponent(titre));
    for (const manga of resultat.data) {
      const liens = manga.attributes.links || {};
      if (String(liens.al) === String(media.id)) return manga.id;
    }
  }
  return null; // pas trouvé
}

// 2) Récupérer toutes les couvertures japonaises et françaises.
// MangaDex en donne 100 au maximum par appel : on demande « la page suivante »
// (offset) tant qu'il en reste.
async function recupererCouvertures(idMangaDex) {
  const couvertures = [];
  let decalage = 0;
  while (true) {
    const resultat = await appelerMangaDex(
      "/cover?manga[]=" + idMangaDex + "&locales[]=ja&locales[]=fr" +
      "&limit=100&offset=" + decalage + "&order[volume]=asc"
    );
    couvertures.push(...resultat.data);
    decalage += resultat.data.length;
    if (decalage >= resultat.total || resultat.data.length === 0) break;
  }
  return couvertures;
}

// 3) Garder UNE couverture par tome et par langue.
// Résultat : { ja: { 1: "adresse de l'image", 2: … }, fr: { 1: …, … } }
// On ignore les volumes spéciaux comme « 5.1 » et les doublons.
function rangerCouvertures(idMangaDex, couvertures) {
  const parLangue = { ja: {}, fr: {} };
  for (const couverture of couvertures) {
    const infos = couverture.attributes;
    if (!/^\d+$/.test(infos.volume || "")) continue; // pas un numéro de tome simple
    const langue = parLangue[infos.locale];
    const numero = Number(infos.volume);
    if (langue && !langue[numero]) {
      // « .256.jpg » : MangaDex fournit une version réduite (256 pixels de large), plus légère
      langue[numero] = MANGADEX_IMAGES + "/" + idMangaDex + "/" + infos.fileName + ".256.jpg";
    }
  }
  return parLangue;
}

async function afficherTomes(zone, media) {
  ajouterTitreSection(zone, "Tomes");
  const attente = creer("p", "message-petit", "Recherche des couvertures…");
  zone.appendChild(attente);

  let couvertures = null; // restera null si MangaDex ne répond pas
  try {
    const idMangaDex = await trouverSurMangaDex(media);
    if (idMangaDex) {
      couvertures = rangerCouvertures(idMangaDex, await recupererCouvertures(idMangaDex));
    }
  } catch (erreur) {
    // MangaDex peut refuser la demande (protection anti-robots, panne…).
    // Ce n'est pas grave : on affichera les tomes sans couverture.
    console.warn("Couvertures MangaDex indisponibles :", erreur);
  }

  // Entre-temps, l'utilisateur a peut-être ouvert une autre fiche : on s'arrête.
  if (!zone.isConnected) return;
  attente.remove();

  // Le nombre de tomes : le plus grand entre celui d'AniList et le dernier tome connu de MangaDex
  const numerosMangaDex = couvertures ? Object.keys(couvertures.ja).concat(Object.keys(couvertures.fr)).map(Number) : [];
  const total = Math.max(media.volumes || 0, ...numerosMangaDex, 0);

  zone.querySelector("h2").textContent = total ? "Tomes (" + total + ")" : "Tomes";

  if (!total) {
    let texte = "Nombre de tomes inconnu";
    // Si MangaDex n'a pas répondu, on le dit : ce n'est peut-être que temporaire
    texte += couvertures ? "." : " : les couvertures n'ont pas pu être chargées depuis MangaDex.";
    if (media.chapters) texte += " " + media.chapters + " chapitres parus.";
    zone.appendChild(creer("p", "message-petit", texte));
    return;
  }

  if (couvertures) {
    // Le choix de l'édition, avec les mêmes « pilules » que la recherche
    zone.appendChild(creerChoixEdition(function () {
      dessinerTomes(grille, total, couvertures); // redessine quand on change d'édition
    }));
  } else {
    zone.appendChild(creer("p", "message-petit", "Couvertures des tomes indisponibles : MangaDex n'a pas répondu, ou ne connaît pas ce manga."));
  }

  const grille = creer("div", "grille-tomes");
  zone.appendChild(grille);
  dessinerTomes(grille, total, couvertures);

  if (couvertures) {
    const credit = creer("p", "note-langue");
    credit.append("Couvertures des tomes : ");
    const lien = creer("a", "lien-discret", "MangaDex");
    lien.href = "https://mangadex.org";
    lien.target = "_blank";
    lien.rel = "noopener";
    credit.appendChild(lien);
    zone.appendChild(credit);
  }
}

// Fabrique les deux pilules « Édition japonaise / Édition française »
function creerChoixEdition(quandOnChange) {
  const choix = creer("div", "choix-type choix-edition");
  for (const [valeur, texte] of [["ja", "Édition japonaise"], ["fr", "Édition française"]]) {
    const etiquette = document.createElement("label");
    const bouton = document.createElement("input");
    bouton.type = "radio";
    bouton.name = "edition";
    bouton.value = valeur;
    bouton.checked = (valeur === editionChoisie());
    bouton.addEventListener("change", function () {
      localStorage.setItem("oshi-edition", valeur); // on retient le choix
      quandOnChange();
    });
    etiquette.appendChild(bouton);
    etiquette.appendChild(creer("span", "", texte));
    choix.appendChild(etiquette);
  }
  return choix;
}

// Dessine la grille des tomes dans l'édition choisie.
// Si un tome n'a pas de couverture française, on montre la japonaise avec un badge « JP ».
function dessinerTomes(grille, total, couvertures) {
  grille.innerHTML = "";
  // Le bouton « Tout afficher » éventuel d'un dessin précédent : on l'enlève
  const ancienBouton = grille.nextElementSibling;
  if (ancienBouton && ancienBouton.classList.contains("bouton-plus")) ancienBouton.remove();

  const edition = editionChoisie();

  remplirListe(grille, total, function (numero) {
    const tome = creer("div", "tome");
    let image = null;
    let badge = "";
    if (couvertures) {
      image = couvertures[edition][numero];
      if (!image && edition === "fr" && couvertures.ja[numero]) {
        image = couvertures.ja[numero];
        badge = "JP";
      }
    }

    if (image) {
      const img = document.createElement("img");
      img.src = image;
      img.alt = "Couverture du tome " + numero;
      img.loading = "lazy";
      tome.appendChild(img);
    } else {
      // Pas de couverture : un cadre vide avec le numéro
      tome.appendChild(creer("div", "tome-vide", String(numero)));
    }
    if (badge) tome.appendChild(creer("span", "tome-badge", badge));
    tome.appendChild(creer("p", "tome-numero", "Tome " + numero));
    return tome;
  });
}


// ============================================================
// 7. LE JOURNAL : NOTER ET ENREGISTRER DANS LE NAVIGATEUR
// ============================================================
// Chaque fois que tu notes un titre, on crée une « entrée » de journal, par ex. :
//   { id: "k3x9…", mediaId: 154587, type: "ANIME", titre: "Frieren…",
//     couverture: "https://…", note: 4.5, date: "2026-12-20", avis: "Magnifique !" }
// Comme sur Letterboxd, tu peux avoir plusieurs entrées pour un même titre
// (si tu le revois ou le relis).
//
// Toutes les entrées sont gardées dans le localStorage du navigateur :
// une petite mémoire propre à chaque site, qui reste après fermeture.
// Elle ne sait garder que du TEXTE : on transforme donc la liste
// en texte avec JSON.stringify, et inversement avec JSON.parse.

const CLE_JOURNAL = "oshi-journal";

// Lit le journal. Renvoie toujours une liste (vide s'il n'y a rien).
function lireJournal() {
  try {
    const texte = localStorage.getItem(CLE_JOURNAL);
    return texte ? JSON.parse(texte) : [];
  } catch (erreur) {
    // Texte abîmé (rare) : on repart d'une liste vide plutôt que de planter
    console.error("Journal illisible :", erreur);
    return [];
  }
}

function enregistrerJournal(entrees) {
  localStorage.setItem(CLE_JOURNAL, JSON.stringify(entrees));
}

function ajouterAuJournal(entree) {
  const entrees = lireJournal();
  entrees.push(entree);
  enregistrerJournal(entrees);
}

// Un identifiant unique pour chaque entrée (l'heure actuelle + des lettres au hasard)
function nouvelIdentifiant() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// La date du jour au format "2026-12-20" (celui qu'attend un champ <input type="date">)
function dateDuJour() {
  const maintenant = new Date();
  const mois = String(maintenant.getMonth() + 1).padStart(2, "0"); // les mois commencent à 0 !
  const jour = String(maintenant.getDate()).padStart(2, "0");
  return maintenant.getFullYear() + "-" + mois + "-" + jour;
}

// "2026-12-20" → "20 déc. 2026"
function dateLisible(date) {
  const [annee, mois, jour] = date.split("-").map(Number);
  return new Date(annee, mois - 1, jour).toLocaleDateString("fr-FR", {
    day: "numeric", month: "short", year: "numeric",
  });
}

// 3.5 → "★★★½" (pour afficher une note en texte)
function etoilesEnTexte(note) {
  if (!note) return "";
  return "★".repeat(Math.floor(note)) + (note % 1 ? "½" : "");
}

// 3.5 → "3,5" (virgule à la française)
function noteEnChiffres(note) {
  return String(note).replace(".", ",");
}

// --- Les étoiles cliquables -------------------------------------------------
// 5 étoiles, chacune coupée en deux moitiés invisibles :
// la moitié gauche de la 4e étoile donne 3,5 ; sa moitié droite donne 4.
// Recliquer sur la note déjà choisie l'efface (comme sur Letterboxd).
// « quandOnChange(note) » est appelée à chaque nouveau choix.
// « noteDeDepart » (facultatif) : la note à afficher au départ.
function creerEtoiles(quandOnChange, noteDeDepart) {
  let noteChoisie = noteDeDepart || 0; // la note déjà choisie (quand on modifie une entrée)
  const conteneur = creer("div", "etoiles");

  // Colore les étoiles jusqu'à « note » (pleine, moitié ou vide)
  function colorier(note) {
    conteneur.querySelectorAll(".etoile").forEach(function (etoile, position) {
      const numero = position + 1; // 1re étoile, 2e étoile…
      etoile.classList.toggle("pleine", note >= numero);
      etoile.classList.toggle("demi", note === numero - 0.5);
    });
  }

  for (let numero = 1; numero <= 5; numero++) {
    const etoile = creer("span", "etoile");
    for (const valeur of [numero - 0.5, numero]) {
      const moitie = creer("button", valeur % 1 ? "moitie gauche" : "moitie droite");
      moitie.type = "button";
      moitie.setAttribute("aria-label", noteEnChiffres(valeur) + " sur 5");
      // Survol : aperçu de la note
      moitie.addEventListener("mouseenter", function () { colorier(valeur); });
      // Clic : on choisit la note (ou on l'efface si c'était déjà celle-là)
      moitie.addEventListener("click", function () {
        noteChoisie = (noteChoisie === valeur) ? 0 : valeur;
        colorier(noteChoisie);
        quandOnChange(noteChoisie);
      });
      etoile.appendChild(moitie);
    }
    conteneur.appendChild(etoile);
  }

  // Quand la souris quitte les étoiles, on réaffiche la vraie note choisie
  conteneur.addEventListener("mouseleave", function () { colorier(noteChoisie); });

  colorier(noteChoisie); // affiche la note de départ

  // Permet de remettre les étoiles à zéro depuis l'extérieur
  conteneur.remettreAZero = function () {
    noteChoisie = 0;
    colorier(0);
  };
  return conteneur;
}

// --- Le panneau de la fiche -------------------------------------------------
function creerPanneauJournal(media, boutonListe) {
  const panneau = creer("section", "panneau-journal");
  panneau.appendChild(creer("h2", "", "Noter et ajouter à mon journal"));

  const formulaireJournal = creer("form", "formulaire-journal");
  let note = 0;

  // Ligne 1 : les étoiles + la note en chiffres
  const ligneNote = creer("div", "ligne-note");
  const texteNote = creer("span", "texte-note", "Pas de note");
  const etoiles = creerEtoiles(function (nouvelleNote) {
    note = nouvelleNote;
    texteNote.textContent = note ? noteEnChiffres(note) + " / 5" : "Pas de note";
  });
  ligneNote.appendChild(etoiles);
  ligneNote.appendChild(texteNote);
  formulaireJournal.appendChild(ligneNote);

  // Ligne 2 : la date (aujourd'hui par défaut, pas de date dans le futur)
  const etiquetteDate = creer("label", "champ-journal");
  etiquetteDate.appendChild(creer("span", "", media.type === "ANIME" ? "Vu le" : "Lu le"));
  const champDate = document.createElement("input");
  champDate.type = "date";
  champDate.required = true;
  champDate.value = dateDuJour();
  champDate.max = dateDuJour();
  etiquetteDate.appendChild(champDate);
  formulaireJournal.appendChild(etiquetteDate);

  // Ligne 3 : l'avis (facultatif)
  const etiquetteAvis = creer("label", "champ-journal");
  etiquetteAvis.appendChild(creer("span", "", "Ton avis (facultatif)"));
  const champAvis = document.createElement("textarea");
  champAvis.rows = 3;
  champAvis.maxLength = 2000;
  champAvis.placeholder = "Qu'en as-tu pensé ?";
  etiquetteAvis.appendChild(champAvis);
  formulaireJournal.appendChild(etiquetteAvis);

  const bouton = creer("button", "bouton-principal", "Ajouter à mon journal");
  bouton.type = "submit";
  formulaireJournal.appendChild(bouton);

  const confirmation = creer("p", "confirmation");
  confirmation.setAttribute("role", "status"); // lu à voix haute par les lecteurs d'écran
  formulaireJournal.appendChild(confirmation);

  panneau.appendChild(formulaireJournal);

  // L'historique : tes entrées déjà enregistrées pour ce titre
  const historique = creer("div", "historique");
  panneau.appendChild(historique);
  afficherHistorique(historique, media.id);

  // Dès qu'on modifie le formulaire, on efface le message « Ajouté »
  formulaireJournal.addEventListener("input", function () { confirmation.textContent = ""; });
  etoiles.addEventListener("click", function () { confirmation.textContent = ""; });

  formulaireJournal.addEventListener("submit", function (evenement) {
    evenement.preventDefault(); // pas de rechargement de la page

    ajouterAuJournal({
      id: nouvelIdentifiant(),
      mediaId: media.id,
      type: media.type,
      titre: titreDe(media),
      couverture: media.coverImage.extraLarge,
      note: note || null,          // null = pas de note
      date: champDate.value,
      avis: champAvis.value.trim(),
      ajouteLe: new Date().toISOString(),
    });

    // Comme sur Letterboxd : un titre noté quitte la liste « À voir / À lire »
    const etaitDansLaListe = estDansLaListe(media.id);
    retirerDeLaListe(media.id);
    boutonListe.mettreAJour();

    // On remet le formulaire à zéro et on met à jour l'historique
    note = 0;
    etoiles.remettreAZero();
    texteNote.textContent = "Pas de note";
    champAvis.value = "";
    champDate.value = dateDuJour();
    confirmation.textContent = etaitDansLaListe
      ? "✓ Ajouté à ton journal, et retiré de ta liste " + motListe(media.type)
      : "✓ Ajouté à ton journal";
    afficherHistorique(historique, media.id);
  });

  return panneau;
}

// Affiche les entrées du journal qui concernent ce titre (la plus récente en haut)
function afficherHistorique(zone, mediaId) {
  zone.innerHTML = "";
  const entrees = lireJournal()
    .filter(entree => entree.mediaId === mediaId)
    .sort((a, b) => b.date.localeCompare(a.date)); // tri par date, de la plus récente à la plus ancienne

  if (entrees.length === 0) return;

  zone.appendChild(creer("h3", "", entrees.length === 1 ? "Dans ton journal" : "Dans ton journal (" + entrees.length + " fois)"));
  const liste = creer("ul", "liste-historique");
  for (const entree of entrees) {
    const ligne = creer("li");
    ligne.appendChild(creer("span", "historique-date", dateLisible(entree.date)));
    if (entree.note) {
      ligne.appendChild(creer("span", "historique-etoiles", etoilesEnTexte(entree.note)));
    } else {
      ligne.appendChild(creer("span", "historique-sans-note", "Sans note"));
    }
    if (entree.avis) ligne.appendChild(creer("p", "historique-avis", entree.avis));
    liste.appendChild(ligne);
  }
  zone.appendChild(liste);

  const lien = creer("a", "lien-discret", "Modifier dans mon journal →");
  lien.href = "#/journal";
  zone.appendChild(lien);
}


// ============================================================
// 8. LA PAGE « MON JOURNAL »
// ============================================================
// Toutes tes entrées, de la plus récente à la plus ancienne, rangées par mois
// (comme le « diary » de Letterboxd). Chaque ligne peut être modifiée ou supprimée.
// En haut : un filtre Tout / Animés / Mangas, et les boutons Exporter / Importer.

let filtreJournal = "TOUT"; // "TOUT", "ANIME" ou "MANGA"

// Trie : date la plus récente d'abord ; à date égale, la dernière ajoutée d'abord
function trierEntrees(entrees) {
  return entrees.sort(function (a, b) {
    return b.date.localeCompare(a.date) || (b.ajouteLe || "").localeCompare(a.ajouteLe || "");
  });
}

function afficherPageJournal() {
  const page = document.getElementById("page-journal");
  page.innerHTML = "";

  const toutes = lireJournal();

  // --- En-tête : titre + petits chiffres
  const entete = creer("div", "journal-entete");
  const blocTitre = creer("div");
  blocTitre.appendChild(creer("h1", "journal-titre", "Mon journal"));
  const nbAnimes = toutes.filter(e => e.type === "ANIME").length;
  blocTitre.appendChild(creer("p", "journal-stats",
    toutes.length + (toutes.length > 1 ? " entrées" : " entrée") +
    " · " + nbAnimes + " animé" + (nbAnimes > 1 ? "s" : "") +
    " · " + (toutes.length - nbAnimes) + " manga" + (toutes.length - nbAnimes > 1 ? "s" : "")));
  entete.appendChild(blocTitre);
  entete.appendChild(creerBoutonsSauvegarde());
  page.appendChild(entete);

  // Message affiché après un import ou une suppression
  const message = creer("p", "confirmation journal-message");
  message.setAttribute("role", "status");
  page.appendChild(message);

  if (toutes.length === 0) {
    const vide = creer("div", "journal-vide");
    vide.appendChild(creer("p", "", "Ton journal est vide pour l'instant."));
    const lien = creer("a", "bouton-principal", "Rechercher un titre");
    lien.href = "#/";
    vide.appendChild(lien);
    page.appendChild(vide);
    return;
  }

  // --- Le filtre Tout / Animés / Mangas (mêmes « pilules » que la recherche)
  const filtre = creer("div", "choix-type choix-filtre");
  for (const [valeur, texte] of [["TOUT", "Tout"], ["ANIME", "Animés"], ["MANGA", "Mangas"]]) {
    const etiquette = document.createElement("label");
    const bouton = document.createElement("input");
    bouton.type = "radio";
    bouton.name = "filtre-journal";
    bouton.value = valeur;
    bouton.checked = (valeur === filtreJournal);
    bouton.addEventListener("change", function () {
      filtreJournal = valeur;
      afficherPageJournal();
    });
    etiquette.appendChild(bouton);
    etiquette.appendChild(creer("span", "", texte));
    filtre.appendChild(etiquette);
  }
  page.appendChild(filtre);

  const entrees = trierEntrees(toutes.filter(e => filtreJournal === "TOUT" || e.type === filtreJournal));
  if (entrees.length === 0) {
    page.appendChild(creer("p", "message", "Aucune entrée dans cette catégorie."));
    return;
  }

  // --- La liste, avec un intertitre à chaque nouveau mois
  let moisPrecedent = "";
  let liste = null;
  for (const entree of entrees) {
    const mois = entree.date.slice(0, 7); // "2026-12"
    if (mois !== moisPrecedent) {
      moisPrecedent = mois;
      const [annee, numeroMois] = mois.split("-").map(Number);
      const nomMois = new Date(annee, numeroMois - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
      // « décembre 2026 » → « Décembre 2026 »
      page.appendChild(creer("h2", "journal-mois", nomMois.charAt(0).toUpperCase() + nomMois.slice(1)));
      liste = creer("ul", "journal-liste");
      page.appendChild(liste);
    }
    liste.appendChild(creerLigneJournal(entree, message));
  }
}

// Une ligne du journal : jour, couverture, titre, étoiles, avis, boutons
function creerLigneJournal(entree, message) {
  const ligne = creer("li", "journal-ligne");
  const adresseFiche = "#/" + entree.type.toLowerCase() + "/" + entree.mediaId;

  // Le jour du mois, en gros (ex. « 20 »)
  ligne.appendChild(creer("span", "journal-jour", String(Number(entree.date.slice(8, 10)))));

  // La couverture, qui mène à la fiche
  const lienCouverture = creer("a", "journal-couverture");
  lienCouverture.href = adresseFiche;
  if (entree.couverture) {
    const image = document.createElement("img");
    image.src = entree.couverture;
    image.alt = "";        // décorative : le titre juste à côté dit déjà de quoi il s'agit
    image.loading = "lazy";
    lienCouverture.appendChild(image);
  }
  ligne.appendChild(lienCouverture);

  // Le contenu : titre, type, étoiles, avis
  const contenu = creer("div", "journal-contenu");
  const lienTitre = creer("a", "journal-nom", entree.titre);
  lienTitre.href = adresseFiche;
  contenu.appendChild(lienTitre);
  contenu.appendChild(creer("span", "journal-type", entree.type === "ANIME" ? "Animé" : "Manga"));

  const ligneNote = creer("p", "journal-note");
  if (entree.note) {
    ligneNote.appendChild(creer("span", "historique-etoiles", etoilesEnTexte(entree.note)));
  } else {
    ligneNote.appendChild(creer("span", "historique-sans-note", "Sans note"));
  }
  contenu.appendChild(ligneNote);
  if (entree.avis) contenu.appendChild(creer("p", "historique-avis", entree.avis));
  ligne.appendChild(contenu);

  // Les boutons Modifier / Supprimer
  const actions = creer("div", "journal-actions");
  const boutonModifier = creer("button", "bouton-texte", "Modifier");
  boutonModifier.type = "button";
  boutonModifier.addEventListener("click", function () {
    ligne.replaceWith(creerFormulaireModification(entree)); // la ligne devient un formulaire
  });
  const boutonSupprimer = creer("button", "bouton-texte danger", "Supprimer");
  boutonSupprimer.type = "button";
  boutonSupprimer.addEventListener("click", function () {
    // confirm() affiche une boîte « OK / Annuler » du navigateur
    if (!confirm("Supprimer cette entrée du " + dateLisible(entree.date) + " pour « " + entree.titre + " » ?")) return;
    enregistrerJournal(lireJournal().filter(e => e.id !== entree.id)); // on garde toutes les AUTRES entrées
    afficherPageJournal();
    document.querySelector(".journal-message").textContent = "Entrée supprimée.";
  });
  actions.appendChild(boutonModifier);
  actions.appendChild(boutonSupprimer);
  ligne.appendChild(actions);

  return ligne;
}

// Le formulaire qui remplace une ligne quand on clique sur « Modifier »
function creerFormulaireModification(entree) {
  // Une liste <ul> ne peut contenir que des <li> : on met le formulaire dans un <li>
  const ligne = creer("li", "journal-modif");
  const formulaireModif = creer("form");
  ligne.appendChild(formulaireModif);
  formulaireModif.appendChild(creer("p", "journal-nom", entree.titre));

  let note = entree.note || 0;
  const ligneNote = creer("div", "ligne-note");
  const texteNote = creer("span", "texte-note", note ? noteEnChiffres(note) + " / 5" : "Pas de note");
  ligneNote.appendChild(creerEtoiles(function (nouvelleNote) {
    note = nouvelleNote;
    texteNote.textContent = note ? noteEnChiffres(note) + " / 5" : "Pas de note";
  }, note));
  ligneNote.appendChild(texteNote);
  formulaireModif.appendChild(ligneNote);

  const etiquetteDate = creer("label", "champ-journal");
  etiquetteDate.appendChild(creer("span", "", "Date"));
  const champDate = document.createElement("input");
  champDate.type = "date";
  champDate.required = true;
  champDate.max = dateDuJour();
  champDate.value = entree.date;
  etiquetteDate.appendChild(champDate);
  formulaireModif.appendChild(etiquetteDate);

  const etiquetteAvis = creer("label", "champ-journal");
  etiquetteAvis.appendChild(creer("span", "", "Ton avis"));
  const champAvis = document.createElement("textarea");
  champAvis.rows = 3;
  champAvis.maxLength = 2000;
  champAvis.value = entree.avis || "";
  etiquetteAvis.appendChild(champAvis);
  formulaireModif.appendChild(etiquetteAvis);

  const boutons = creer("div", "journal-actions");
  const enregistrer = creer("button", "bouton-principal", "Enregistrer");
  enregistrer.type = "submit";
  const annuler = creer("button", "bouton-texte", "Annuler");
  annuler.type = "button";
  annuler.addEventListener("click", afficherPageJournal); // on redessine sans rien changer
  boutons.appendChild(enregistrer);
  boutons.appendChild(annuler);
  formulaireModif.appendChild(boutons);

  formulaireModif.addEventListener("submit", function (evenement) {
    evenement.preventDefault();
    // On retrouve l'entrée dans le journal et on remplace ses valeurs
    const entrees = lireJournal();
    const aModifier = entrees.find(e => e.id === entree.id);
    if (aModifier) {
      aModifier.note = note || null;
      aModifier.date = champDate.value;
      aModifier.avis = champAvis.value.trim();
      enregistrerJournal(entrees);
    }
    afficherPageJournal();
    document.querySelector(".journal-message").textContent = "✓ Entrée modifiée.";
  });

  setTimeout(() => champAvis.focus(), 0); // place le curseur dans l'avis
  return ligne;
}

// --- Exporter / importer ----------------------------------------------------
// Exporter : on télécharge le journal dans un fichier .json (du texte).
// Garde ce fichier précieusement : c'est ta sauvegarde !
// Importer : on relit un tel fichier, par exemple sur un autre appareil.

function creerBoutonsSauvegarde() {
  const zone = creer("div", "journal-sauvegarde");

  const exporter = creer("button", "bouton-texte", "Exporter");
  exporter.type = "button";
  exporter.title = "Télécharger une sauvegarde de ton journal";
  exporter.addEventListener("click", exporterJournal);

  // Un vrai champ « fichier » est moche : on le cache, et notre bouton clique dessus
  const champFichier = document.createElement("input");
  champFichier.type = "file";
  champFichier.accept = ".json,application/json";
  champFichier.hidden = true;
  champFichier.addEventListener("change", function () {
    if (champFichier.files.length > 0) importerJournal(champFichier.files[0]);
  });

  const importer = creer("button", "bouton-texte", "Importer");
  importer.type = "button";
  importer.title = "Ajouter les entrées d'une sauvegarde";
  importer.addEventListener("click", function () { champFichier.click(); });

  zone.appendChild(exporter);
  zone.appendChild(importer);
  zone.appendChild(champFichier);
  return zone;
}

function exporterJournal() {
  // JSON.stringify(…, null, 2) : texte bien indenté, lisible par un humain
  // La sauvegarde contient le journal ET la liste « À voir / À lire »
  const texte = JSON.stringify({ application: "Oshi", version: 2, entrees: lireJournal(), aVoir: lireListe() }, null, 2);
  // Un « Blob » est un fichier fabriqué en mémoire ; on crée un lien vers lui et on « clique » dessus
  const fichier = new Blob([texte], { type: "application/json" });
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(fichier);
  lien.download = "oshi-journal-" + dateDuJour() + ".json"; // nom du fichier téléchargé
  lien.click();
  URL.revokeObjectURL(lien.href); // on libère la mémoire
}

// Vérifie une entrée venue d'un fichier, et n'en garde que les champs connus.
// Renvoie null si elle n'est pas valable. (Un fichier peut avoir été modifié à la main !)
function entreeValide(brute) {
  if (!brute || typeof brute !== "object") return null;
  const note = Number(brute.note);
  const entree = {
    id: typeof brute.id === "string" && brute.id ? brute.id : nouvelIdentifiant(),
    mediaId: Number(brute.mediaId),
    type: brute.type,
    titre: String(brute.titre || "").slice(0, 300),
    // On n'accepte que des adresses d'images en https
    couverture: typeof brute.couverture === "string" && brute.couverture.startsWith("https://") ? brute.couverture : "",
    // Une note valable : de 0,5 à 5, par demi-points. Sinon : pas de note.
    note: note >= 0.5 && note <= 5 && note * 2 === Math.round(note * 2) ? note : null,
    date: String(brute.date || ""),
    avis: String(brute.avis || "").slice(0, 2000),
    ajouteLe: typeof brute.ajouteLe === "string" ? brute.ajouteLe : new Date().toISOString(),
  };
  const valable = Number.isInteger(entree.mediaId) && entree.mediaId > 0 &&
    (entree.type === "ANIME" || entree.type === "MANGA") &&
    entree.titre !== "" && /^\d{4}-\d{2}-\d{2}$/.test(entree.date);
  return valable ? entree : null;
}

async function importerJournal(fichier) {
  const message = () => document.querySelector(".journal-message");
  let donnees;
  try {
    donnees = JSON.parse(await fichier.text()); // .text() lit le contenu du fichier
  } catch (erreur) {
    message().textContent = "Ce fichier n'est pas une sauvegarde Oshi valable.";
    return;
  }

  // On accepte le format d'export ({ entrees: [...] }) ou directement une liste
  const brutes = Array.isArray(donnees) ? donnees : donnees && donnees.entrees;
  if (!Array.isArray(brutes)) {
    message().textContent = "Ce fichier n'est pas une sauvegarde Oshi valable.";
    return;
  }

  // On AJOUTE les entrées au journal actuel, sans créer de doublons
  // (une entrée déjà présente, reconnue à son identifiant, est ignorée).
  const journal = lireJournal();
  const dejaLa = new Set(journal.map(e => e.id)); // un Set = une liste sans doublons, rapide à consulter
  let ajoutees = 0, ignorees = 0, invalides = 0;
  for (const brute of brutes) {
    const entree = entreeValide(brute);
    if (!entree) { invalides++; continue; }
    if (dejaLa.has(entree.id)) { ignorees++; continue; }
    journal.push(entree);
    dejaLa.add(entree.id);
    ajoutees++;
  }
  enregistrerJournal(journal);

  // La liste « À voir / À lire » (seulement dans les sauvegardes récentes, version 2)
  let ajoutesListe = 0;
  if (donnees && Array.isArray(donnees.aVoir)) {
    const liste = lireListe();
    const dansLaListe = new Set(liste.map(e => e.mediaId));
    for (const brut of donnees.aVoir) {
      const element = elementListeValide(brut);
      if (element && !dansLaListe.has(element.mediaId)) {
        liste.push(element);
        dansLaListe.add(element.mediaId);
        ajoutesListe++;
      }
    }
    enregistrerListe(liste);
  }

  afficherPageJournal();

  let texte = "✓ " + ajoutees + " entrée" + (ajoutees > 1 ? "s importées" : " importée");
  if (ignorees) texte += ", " + ignorees + " déjà présente" + (ignorees > 1 ? "s" : "");
  if (invalides) texte += ", " + invalides + " illisible" + (invalides > 1 ? "s" : "");
  if (ajoutesListe) texte += ", " + ajoutesListe + " titre" + (ajoutesListe > 1 ? "s ajoutés" : " ajouté") + " à ta liste";
  message().textContent = texte + ".";
}


// ============================================================
// 9. LA LISTE « À VOIR / À LIRE »
// ============================================================
// Les titres que tu veux regarder ou lire plus tard (la « watchlist » de Letterboxd).
// Même principe que le journal : une liste gardée dans le localStorage.
// Chaque élément : { mediaId, type, titre, couverture, ajouteLe }.
// Un titre n'y apparaît qu'une fois, et il en sort quand tu le notes dans ton journal.

const CLE_LISTE = "oshi-a-voir";

function lireListe() {
  try {
    const texte = localStorage.getItem(CLE_LISTE);
    return texte ? JSON.parse(texte) : [];
  } catch (erreur) {
    console.error("Liste illisible :", erreur);
    return [];
  }
}

function enregistrerListe(liste) {
  localStorage.setItem(CLE_LISTE, JSON.stringify(liste));
}

function estDansLaListe(mediaId) {
  return lireListe().some(element => element.mediaId === mediaId);
}

function ajouterALaListe(media) {
  if (estDansLaListe(media.id)) return; // déjà dedans : rien à faire
  const liste = lireListe();
  liste.push({
    mediaId: media.id,
    type: media.type,
    titre: titreDe(media),
    couverture: media.coverImage.extraLarge,
    ajouteLe: new Date().toISOString(),
  });
  enregistrerListe(liste);
}

function retirerDeLaListe(mediaId) {
  enregistrerListe(lireListe().filter(element => element.mediaId !== mediaId));
}

// « À voir » pour un animé, « À lire » pour un manga
function motListe(type) {
  return type === "ANIME" ? "À voir" : "À lire";
}

// Vérifie un élément venu d'un fichier importé (même idée que entreeValide)
function elementListeValide(brut) {
  if (!brut || typeof brut !== "object") return null;
  const element = {
    mediaId: Number(brut.mediaId),
    type: brut.type,
    titre: String(brut.titre || "").slice(0, 300),
    couverture: typeof brut.couverture === "string" && brut.couverture.startsWith("https://") ? brut.couverture : "",
    ajouteLe: typeof brut.ajouteLe === "string" ? brut.ajouteLe : new Date().toISOString(),
  };
  const valable = Number.isInteger(element.mediaId) && element.mediaId > 0 &&
    (element.type === "ANIME" || element.type === "MANGA") && element.titre !== "";
  return valable ? element : null;
}

// --- Le bouton de la fiche ---------------------------------------------------
// Un seul bouton qui bascule : « + À voir » ↔ « ✓ Dans ta liste À voir ».
function creerBoutonListe(media) {
  const bouton = creer("button", "bouton-liste");
  bouton.type = "button";

  // Met le texte et l'apparence du bouton en accord avec la liste
  bouton.mettreAJour = function () {
    const dedans = estDansLaListe(media.id);
    bouton.textContent = dedans ? "✓ Dans ta liste " + motListe(media.type) : "+ " + motListe(media.type);
    bouton.classList.toggle("actif", dedans);
    // aria-pressed : indique aux lecteurs d'écran que c'est un bouton « enfoncé » ou non
    bouton.setAttribute("aria-pressed", dedans ? "true" : "false");
    bouton.title = dedans ? "Retirer de ta liste" : "Ajouter à ta liste " + motListe(media.type);
  };

  bouton.addEventListener("click", function () {
    if (estDansLaListe(media.id)) {
      retirerDeLaListe(media.id);
    } else {
      ajouterALaListe(media);
    }
    bouton.mettreAJour();
  });

  bouton.mettreAJour();
  return bouton;
}

// --- La page « Ma liste » ----------------------------------------------------
let filtreListe = "TOUT"; // "TOUT", "ANIME" ou "MANGA"

function afficherPageListe() {
  const page = document.getElementById("page-liste");
  page.innerHTML = "";

  const toute = lireListe();
  const nbAnimes = toute.filter(e => e.type === "ANIME").length;

  const entete = creer("div", "journal-entete");
  const blocTitre = creer("div");
  blocTitre.appendChild(creer("h1", "journal-titre", "À voir / À lire"));
  blocTitre.appendChild(creer("p", "journal-stats",
    nbAnimes + " animé" + (nbAnimes > 1 ? "s" : "") + " à voir · " +
    (toute.length - nbAnimes) + " manga" + (toute.length - nbAnimes > 1 ? "s" : "") + " à lire"));
  entete.appendChild(blocTitre);
  page.appendChild(entete);

  if (toute.length === 0) {
    const vide = creer("div", "journal-vide");
    vide.appendChild(creer("p", "", "Ta liste est vide. Sur la fiche d'un titre, clique sur « + À voir » ou « + À lire » pour l'y ajouter."));
    const lien = creer("a", "bouton-principal", "Rechercher un titre");
    lien.href = "#/";
    vide.appendChild(lien);
    page.appendChild(vide);
    return;
  }

  // Le filtre Tout / Animés / Mangas
  const filtre = creer("div", "choix-type choix-filtre");
  for (const [valeur, texte] of [["TOUT", "Tout"], ["ANIME", "Animés"], ["MANGA", "Mangas"]]) {
    const etiquette = document.createElement("label");
    const bouton = document.createElement("input");
    bouton.type = "radio";
    bouton.name = "filtre-liste";
    bouton.value = valeur;
    bouton.checked = (valeur === filtreListe);
    bouton.addEventListener("change", function () {
      filtreListe = valeur;
      afficherPageListe();
    });
    etiquette.appendChild(bouton);
    etiquette.appendChild(creer("span", "", texte));
    filtre.appendChild(etiquette);
  }
  page.appendChild(filtre);

  // Le plus récemment ajouté en premier
  const elements = toute
    .filter(e => filtreListe === "TOUT" || e.type === filtreListe)
    .sort((a, b) => b.ajouteLe.localeCompare(a.ajouteLe));

  if (elements.length === 0) {
    page.appendChild(creer("p", "message", "Rien dans cette catégorie."));
    return;
  }

  const grille = creer("div", "grille grille-liste");
  for (const element of elements) {
    const bloc = creer("div", "element-liste");

    // La couverture et le titre mènent à la fiche
    const carte = creer("a", "carte");
    carte.href = "#/" + element.type.toLowerCase() + "/" + element.mediaId;
    const image = document.createElement("img");
    image.src = element.couverture;
    image.alt = "Couverture de " + element.titre;
    image.loading = "lazy";
    carte.appendChild(image);
    carte.appendChild(creer("p", "carte-titre", element.titre));
    carte.appendChild(creer("p", "carte-infos", element.type === "ANIME" ? "Animé" : "Manga"));
    bloc.appendChild(carte);

    const retirer = creer("button", "bouton-texte bouton-retirer", "Retirer");
    retirer.type = "button";
    retirer.setAttribute("aria-label", "Retirer « " + element.titre + " » de ta liste");
    retirer.addEventListener("click", function () {
      retirerDeLaListe(element.mediaId);
      afficherPageListe();
    });
    bloc.appendChild(retirer);

    grille.appendChild(bloc);
  }
  page.appendChild(grille);
}


// ============================================================
// 10. LA NAVIGATION ENTRE LES PAGES
// ============================================================
// L'adresse après le « # » dit quelle page afficher :
//   #/             → la recherche
//   #/anime/123    → la fiche de l'animé n°123 (numéro AniList)
//   #/manga/123    → la fiche du manga n°123
//   #/journal      → le journal
//   #/liste        → la liste « À voir / À lire »
// Avantages : les boutons Précédent/Suivant du navigateur marchent,
// et on peut copier l'adresse d'une fiche pour la partager.

const pages = {
  recherche: document.getElementById("page-recherche"),
  fiche: document.getElementById("page-fiche"),
  journal: document.getElementById("page-journal"),
  liste: document.getElementById("page-liste"),
};

// Montre une page et cache les autres
function montrerPage(nom) {
  for (const cle in pages) {
    pages[cle].hidden = (cle !== nom);
  }
}

function naviguer() {
  const adresse = location.hash; // ex. "#/manga/30013"

  // On découpe l'adresse avec une « expression régulière » :
  // elle reconnaît #/anime/ ou #/manga/ suivi d'un nombre.
  const fiche = adresse.match(/^#\/(anime|manga)\/(\d+)$/);

  if (fiche) {
    montrerPage("fiche");
    ouvrirFiche(Number(fiche[2]));
  } else if (adresse === "#/journal") {
    montrerPage("journal");
    afficherPageJournal(); // on redessine : le journal a pu changer depuis la dernière visite
    document.title = "Mon journal — Oshi";
  } else if (adresse === "#/liste") {
    montrerPage("liste");
    afficherPageListe(); // on redessine : la liste a pu changer
    document.title = "À voir / À lire — Oshi";
  } else {
    // Toute autre adresse : la recherche. Les résultats précédents sont
    // toujours là, puisque la page était seulement cachée.
    montrerPage("recherche");
    document.title = "Oshi — ton journal d'animés et de mangas";
  }
}

// « hashchange » : l'adresse après le # vient de changer (clic sur un lien, bouton Précédent…)
window.addEventListener("hashchange", naviguer);

// Et on affiche la bonne page dès l'ouverture du site
naviguer();
