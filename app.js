/*
  app.js : le COMPORTEMENT de la page.
  C'est ici qu'on appelle l'API AniList, qu'on affiche les résultats
  et (plus tard) qu'on enregistrera tes notes.

  Le fichier est rangé en parties :
    1. Parler à AniList
    2. Traductions (formats, statuts, genres)
    3. La recherche
    4. La fiche d'un animé ou d'un manga
    5. La navigation entre les pages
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

function afficherResultats(resultats, titreRecherche) {
  const zone = document.getElementById("resultats");
  zone.innerHTML = ""; // on vide la zone (anciens résultats)

  zone.appendChild(creer("h2", "", "Résultats pour « " + titreRecherche + " »"));

  if (resultats.length === 0) {
    zone.appendChild(creer("p", "message",
      "Aucun résultat. Vérifie l'orthographe, ou essaie le titre japonais."));
    return;
  }

  const grille = creer("div", "grille");

  for (const media of resultats) {
    // La carte est un LIEN : cliquer dessus change l'adresse en #/anime/123 ou #/manga/123,
    // et la partie 5 (navigation) affiche alors la fiche correspondante.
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
    grille.appendChild(carte);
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


// ============================================================
// 4. LA FICHE D'UN ANIMÉ OU D'UN MANGA
// ============================================================

// On demande cette fois beaucoup plus d'informations, pour UN SEUL titre ($id).
// - studios(isMain: true) : le studio principal (pour les animés)
// - staff : les personnes qui ont travaillé dessus, avec leur rôle (pour trouver l'auteur d'un manga)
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

  colonneDroite.appendChild(creer("h2", "", "Résumé"));
  colonneDroite.appendChild(creer("p", "resume", nettoyerResume(media.description)));
  colonneDroite.appendChild(creer("p", "note-langue", "Résumé fourni en anglais par AniList."));

  corps.appendChild(colonneGauche);
  corps.appendChild(colonneDroite);
  page.appendChild(corps);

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
// 5. LA NAVIGATION ENTRE LES PAGES
// ============================================================
// L'adresse après le « # » dit quelle page afficher :
//   #/             → la recherche
//   #/anime/123    → la fiche de l'animé n°123 (numéro AniList)
//   #/manga/123    → la fiche du manga n°123
//   #/journal      → le journal
// Avantages : les boutons Précédent/Suivant du navigateur marchent,
// et on peut copier l'adresse d'une fiche pour la partager.

const pages = {
  recherche: document.getElementById("page-recherche"),
  fiche: document.getElementById("page-fiche"),
  journal: document.getElementById("page-journal"),
};

// Montre une page et cache les deux autres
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
    document.title = "Mon journal — Oshi";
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
