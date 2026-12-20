/*
  app.js : le COMPORTEMENT de la page.
  C'est ici qu'on appelle l'API AniList, qu'on affiche les résultats
  et (plus tard) qu'on enregistrera tes notes.

  Le fichier est rangé en parties :
    1. Parler à AniList
    2. Traductions (formats, statuts, genres)
    3. La page d'accueil : recherche, ton espace, tendances
    4. La fiche d'un animé ou d'un manga
    5. La liste des épisodes (animé)
    6. La liste des tomes et leurs couvertures (manga, via MangaDex)
    7. Le journal : noter et enregistrer dans le navigateur
    8. La page « Mon journal » : liste, modification, suppression, export, import
    9. La liste « À voir / À lire »
   10. Les statistiques du journal
   11. Les amis : profil à partager, comparaison, classement
   12. La navigation entre les pages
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
async function appelerAniList(requete, variables, dejaReessaye) {
  const reponse = await fetch(ANILIST_URL, {
    method: "POST", // on ENVOIE une requête
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    // JSON.stringify transforme un objet JavaScript en texte pour l'envoyer
    body: JSON.stringify({ query: requete, variables: variables }),
  });

  // Le code 429 veut dire « trop de demandes » : AniList n'accepte qu'environ
  // 30 demandes par minute. Plutôt que d'abandonner, on patiente le temps
  // qu'il nous indique (au plus une minute), puis on réessaie UNE fois.
  if (reponse.status === 429 && !dejaReessaye) {
    const reprise = Number(reponse.headers.get("X-RateLimit-Reset")); // heure de reprise, en secondes
    const secondes = reprise ? Math.ceil(reprise - Date.now() / 1000) : 20;
    const attente = Math.min(Math.max(secondes, 2), 60);
    prevenirAttente(attente);
    await new Promise(fini => setTimeout(fini, attente * 1000));
    return appelerAniList(requete, variables, true);
  }

  // Si AniList répond avec une autre erreur, on s'arrête ici.
  if (!reponse.ok) {
    const erreur = new Error("AniList a répondu avec le code " + reponse.status);
    erreur.tropDeDemandes = reponse.status === 429;
    throw erreur;
  }

  // .json() transforme le texte reçu en objet JavaScript
  const donnees = await reponse.json();
  return donnees.data;
}

// Prévient (une seule fois, même si plusieurs demandes attendent) qu'on patiente
let attenteAnnoncee = false;
function prevenirAttente(secondes) {
  if (attenteAnnoncee) return;
  attenteAnnoncee = true;
  notifier("AniList est très demandé : nouvel essai automatique dans " + secondes + " s…");
  setTimeout(() => { attenteAnnoncee = false; }, secondes * 1000);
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
// 3. LA PAGE D'ACCUEIL : RECHERCHE, TON ESPACE, TENDANCES
// ============================================================

// --- Petites briques réutilisées partout ------------------------------------

// Les icônes du site, dessinées en SVG (un dessin décrit par du code).
// Chaque icône est une liste de « tracés » (d) dans un carré de 24 × 24.
const ICONES = {
  signet: ["M6.5 3.5h11v17l-5.5-4-5.5 4z"],
  etoile: ["M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z"],
  lecture: ["M8 5.5v13l10-6.5z"],
  gauche: ["M14.5 6l-6 6 6 6"],
  droite: ["M9.5 6l6 6-6 6"],
  grille: ["M4 4h7v7H4z", "M13 4h7v7h-7z", "M4 13h7v7H4z", "M13 13h7v7h-7z"],
  lignes: ["M4 6h16", "M4 12h16", "M4 18h16"],
  croix: ["M6 6l12 12", "M18 6L6 18"],
};

function creerIcone(nom) {
  // Les éléments SVG doivent être créés avec leur « espace de noms » (createElementNS)
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icone");
  for (const trace of ICONES[nom]) {
    const chemin = document.createElementNS(ns, "path");
    chemin.setAttribute("d", trace);
    svg.appendChild(chemin);
  }
  return svg;
}

// Affiche une petite notification en bas de l'écran pendant quelques secondes.
// « action » (facultatif) : { texte: "Annuler", quandOnClique: function }
function notifier(texte, action) {
  const zone = document.getElementById("notifications");
  const toast = creer("div", "toast");
  toast.appendChild(creer("span", "", texte));
  if (action) {
    const bouton = creer("button", "toast-action", action.texte);
    bouton.type = "button";
    bouton.addEventListener("click", function () {
      action.quandOnClique();
      toast.remove();
    });
    toast.appendChild(bouton);
  }
  zone.appendChild(toast);
  // Pas plus de 2 notifications à la fois : on enlève les plus anciennes
  while (zone.children.length > 2) zone.firstElementChild.remove();
  // Au bout de 5 secondes, la notification s'efface (classe « sortie »), puis disparaît
  setTimeout(() => toast.classList.add("sortie"), 5000);
  setTimeout(() => toast.remove(), 5400);
}

// Des cartes grises qui « brillent » pendant le chargement (squelettes) :
// la page a déjà sa forme finale, on attend moins longtemps… en apparence !
function creerSquelettes(nombre, classeConteneur) {
  const conteneur = creer("div", classeConteneur);
  for (let i = 0; i < nombre; i++) {
    const carte = creer("div", "carte squelette");
    carte.appendChild(creer("div", "squelette-image"));
    carte.appendChild(creer("div", "squelette-ligne"));
    carte.appendChild(creer("div", "squelette-ligne courte"));
    conteneur.appendChild(carte);
  }
  return conteneur;
}

// Ce que TU as fait avec un titre : ta dernière note dans le journal,
// et s'il est dans ta liste. Sert à décorer les cartes.
function etatDuTitre(mediaId) {
  const entrees = lireJournal()
    .filter(e => e.mediaId === mediaId)
    .sort((a, b) => b.date.localeCompare(a.date));
  return {
    dansLeJournal: entrees.length > 0,
    derniereNote: entrees.length ? entrees[0].note : null,
    dansLaListe: estDansLaListe(mediaId),
  };
}

// --- Les cartes ---------------------------------------------------------------
// Une carte = couverture + titre + infos. Sur la couverture :
//   - en haut à gauche, le score AniList (ex. « 86 % ») ;
//   - en bas à gauche, TA note si le titre est dans ton journal (ex. « ★ 4,5 ») ;
//   - en haut à droite, un bouton signet pour l'ajouter à ta liste en un clic.
// « infosPerso » (facultatif) remplace la ligne « 2023 · Série TV ».
function creerCarte(media, infosPerso) {
  const carte = creer("div", "carte");
  carte.dataset.id = media.id;

  const lien = creer("a", "carte-lien");
  lien.href = "#/" + media.type.toLowerCase() + "/" + media.id;

  const cadre = creer("div", "carte-image");
  const image = document.createElement("img");
  image.src = media.coverImage.large;
  image.alt = "";            // le titre juste en dessous dit déjà de quoi il s'agit
  image.loading = "lazy";    // l'image ne se charge que quand elle devient visible
  cadre.appendChild(image);

  if (media.averageScore) {
    const score = creer("span", "carte-score", media.averageScore + " %");
    score.title = "Score AniList";
    cadre.appendChild(score);
  }
  const maNote = creer("span", "carte-ma-note");
  cadre.appendChild(maNote);
  lien.appendChild(cadre);

  lien.appendChild(creer("p", "carte-titre", titreDe(media)));
  let infos = infosPerso;
  if (!infos) {
    const morceaux = [];
    if (media.startDate && media.startDate.year) morceaux.push(media.startDate.year);
    if (media.format) morceaux.push(traduire(FORMATS, media.format));
    infos = morceaux.length ? morceaux.join(" · ") : (media.type === "ANIME" ? "Animé" : "Manga");
  }
  lien.appendChild(creer("p", "carte-infos", infos));
  carte.appendChild(lien);

  // Le bouton signet. Il est À CÔTÉ du lien (et non dedans) : un bouton
  // ne doit jamais être placé à l'intérieur d'un lien.
  const signet = creer("button", "carte-signet");
  signet.type = "button";
  signet.appendChild(creerIcone("signet"));
  signet.addEventListener("click", function () {
    if (estDansLaListe(media.id)) {
      retirerDeLaListe(media.id);
      notifier("Retiré de ta liste", { texte: "Annuler", quandOnClique: function () {
        ajouterALaListe(media);
        rafraichirCartes();
      } });
    } else {
      ajouterALaListe(media);
      notifier("« " + titreDe(media) + " » ajouté à ta liste " + motListe(media.type));
    }
    rafraichirCartes();
  });
  carte.appendChild(signet);

  // Met la carte en accord avec ton journal et ta liste
  carte.mettreAJour = function () {
    const etat = etatDuTitre(media.id);
    signet.classList.toggle("actif", etat.dansLaListe);
    signet.setAttribute("aria-pressed", etat.dansLaListe ? "true" : "false");
    signet.setAttribute("aria-label", (etat.dansLaListe ? "Retirer de ta liste : " : "Ajouter à ta liste : ") + titreDe(media));
    signet.title = etat.dansLaListe ? "Dans ta liste" : "Ajouter à ta liste " + motListe(media.type);
    maNote.hidden = !etat.dansLeJournal;
    maNote.textContent = etat.derniereNote ? "★ " + noteEnChiffres(etat.derniereNote) : "✓ " + (media.type === "ANIME" ? "Vu" : "Lu");
  };
  carte.mettreAJour();
  return carte;
}

// Remet à jour toutes les cartes visibles (après un ajout à la liste, une note…)
function rafraichirCartes() {
  // Sur la page « Ma liste », un titre retiré doit disparaître : on redessine la page
  if (!document.getElementById("page-liste").hidden) afficherPageListe();
  document.querySelectorAll(".carte").forEach(function (carte) {
    if (carte.mettreAJour) carte.mettreAJour();
  });
  mettreAJourPastille();
}

// Une rangée qui défile horizontalement, avec son titre
// et deux flèches pour la faire défiler à la souris.
function creerRangee(titre, medias, sousTitre) {
  const section = creer("section", "bloc-rangee");
  const entete = creer("div", "entete-rangee");
  const blocTitre = creer("div");
  blocTitre.appendChild(creer("h2", "titre-rangee", titre));
  if (sousTitre) blocTitre.appendChild(creer("p", "sous-titre-rangee", sousTitre));
  entete.appendChild(blocTitre);

  const rangee = creer("div", "rangee");
  for (const media of medias) {
    rangee.appendChild(media.nodeType ? media : creerCarte(media)); // carte déjà faite, ou à fabriquer
  }

  const fleches = creer("div", "fleches");
  for (const [sens, nom, etiquette] of [[-1, "gauche", "Défiler vers la gauche"], [1, "droite", "Défiler vers la droite"]]) {
    const bouton = creer("button", "fleche");
    bouton.type = "button";
    bouton.setAttribute("aria-label", etiquette);
    bouton.appendChild(creerIcone(nom));
    // scrollBy fait défiler la rangée de presque une largeur d'écran, en douceur
    bouton.addEventListener("click", function () {
      rangee.scrollBy({ left: sens * rangee.clientWidth * 0.85, behavior: "smooth" });
    });
    fleches.appendChild(bouton);
  }
  entete.appendChild(fleches);

  section.appendChild(entete);
  section.appendChild(rangee);
  return section;
}

// --- La recherche ----------------------------------------------------------------

// isAdult: false écarte les titres pour adultes.
// $search et $type sont des « variables » : on leur donne une valeur au moment de l'envoi.
const CHAMPS_CARTE = "id type title { romaji english } coverImage { large } format status startDate { year month day } averageScore";

// Pour la recherche, on demande aussi les liens « suite / préquelle » de chaque titre :
// ils servent à regrouper les saisons d'un même animé (voir regrouperSaisons).
const CHAMPS_RECHERCHE = CHAMPS_CARTE + " popularity relations { edges { relationType node { id type } } }";

const REQUETE_RECHERCHE = `
  query ($search: String, $type: MediaType) {
    Page(perPage: 30) {
      media(search: $search, type: $type, sort: SEARCH_MATCH, isAdult: false) {
        ${CHAMPS_RECHERCHE}
      }
    }
  }
`;

// Les mêmes informations, mais pour une liste de numéros précis (recherche tolérante)
const REQUETE_PAR_NUMEROS = `
  query ($ids: [Int]) {
    Page(perPage: 50) {
      media(id_in: $ids) { ${CHAMPS_RECHERCHE} }
    }
  }
`;

// --- Regrouper les saisons ------------------------------------------------------
// Sur AniList, chaque saison d'un animé est une fiche à part. Pour la recherche, on
// ne veut voir que l'animé « en général » : on réunit les saisons en familles,
// et on n'affiche qu'une carte par famille (la première saison). Les autres saisons
// se choisissent ensuite sur la fiche (partie 4).

// Les formats qui comptent comme une « saison » (série TV, série courte, série web)
const FORMATS_SERIE = ["TV", "TV_SHORT", "ONA"];

// Pour trier par date de sortie : 2013-04-07 → 20130407 (date inconnue = tout à la fin)
function valeurDate(media) {
  const d = media.startDate || {};
  if (!d.year) return 99999999;
  return d.year * 10000 + (d.month || 12) * 100 + (d.day || 28);
}

// Deux titres sont-ils « suite / préquelle » l'un de l'autre ?
function liensDeSaison(media) {
  if (!media.relations) return [];
  return media.relations.edges.filter(e =>
    (e.relationType === "SEQUEL" || e.relationType === "PREQUEL") && e.node.type === "ANIME");
}

// La saison qui représente toute la famille : la plus ancienne des séries
// (sinon, le plus ancien titre, par exemple un film)
function representant(famille) {
  const series = famille.filter(m => FORMATS_SERIE.includes(m.format));
  const candidats = series.length ? series : famille;
  return [...candidats].sort((a, b) => valeurDate(a) - valeurDate(b))[0];
}

// Les titres d'un média en minuscules, sans accents ni ponctuation :
// « Attack on Titan: Final Season » → « attack on titan final season »
function titresSimples(media) {
  return [media.title.english, media.title.romaji].filter(Boolean)
    .map(t => simplifier(t).replace(/[^a-z0-9]+/g, " ").trim());
}

function regrouperSaisons(medias) {
  // « chef » : pour chaque titre, le numéro du titre qui représente sa famille.
  // Au départ, chacun est seul dans sa famille.
  const chef = new Map(medias.map(m => [m.id, m.id]));
  const trouverChef = function (id) {
    while (chef.get(id) !== id) id = chef.get(id);
    return id;
  };
  const reunir = function (a, b) {
    const chefA = trouverChef(a), chefB = trouverChef(b);
    if (chefA !== chefB) chef.set(chefB, chefA);
  };

  // 1) Deux résultats reliés par « suite / préquelle » sont de la même famille
  for (const media of medias) {
    for (const lien of liensDeSaison(media)) {
      if (chef.has(lien.node.id)) reunir(media.id, lien.node.id);
    }
  }

  // 2) Une suite dont la préquelle n'est pas dans les résultats (ex. « Attack on Titan
  //    Final Season ») rejoint la famille dont elle prolonge le titre.
  for (const media of medias) {
    if (!liensDeSaison(media).some(l => l.relationType === "PREQUEL")) continue;
    for (const autre of medias) {
      if (autre === media) continue;
      const prolonge = titresSimples(autre).some(debut => debut.length >= 4 &&
        titresSimples(media).some(titre => (titre + " ").startsWith(debut + " ")));
      if (prolonge) reunir(autre.id, media.id);
    }
  }

  // 3) On rassemble les familles, dans l'ordre des résultats (le plus pertinent d'abord)
  const familles = new Map();
  for (const media of medias) {
    const id = trouverChef(media.id);
    if (!familles.has(id)) familles.set(id, []);
    familles.get(id).push(media);
  }
  // Les familles les plus populaires d'abord : l'animé principal passe devant
  // les petits bonus (clips, épisodes spéciaux…)
  const popularite = famille => Math.max(...famille.map(m => m.popularity || 0));
  return [...familles.values()]
    .sort((a, b) => popularite(b) - popularite(a))
    .map(famille => ({ media: representant(famille), taille: famille.length }));
}

// --- La recherche tolérante aux fautes de frappe ---------------------------------
// AniList ne trouve que les mots exacts : « narto » ou « one pice » ne donnent rien.
// Quand c'est le cas, on compare ce qui a été tapé aux 2 000 titres les plus
// populaires (notre « dictionnaire ») et on propose les plus ressemblants.

// Le dictionnaire : les 2 000 titres les plus populaires, rangés dans le site lui-même
// (dossier « donnees »). Le lire ne coûte donc AUCUNE demande à AniList.
// On garde la « promesse » de chargement : même si trois recherches en ont besoin
// en même temps, le fichier n'est lu qu'une seule fois.
const dictionnaires = {};
// L'ancienne version gardait le dictionnaire dans le navigateur : on fait le ménage
localStorage.removeItem("oshi-dictionnaire-ANIME");
localStorage.removeItem("oshi-dictionnaire-MANGA");

function chargerDictionnaire(type) {
  if (!dictionnaires[type]) {
    dictionnaires[type] = lireDictionnaire(type).catch(erreur => {
      delete dictionnaires[type]; // en cas d'échec, on pourra réessayer plus tard
      throw erreur;
    });
  }
  return dictionnaires[type];
}

async function lireDictionnaire(type) {
  try {
    const reponse = await fetch("donnees/titres-" + type + ".json");
    if (reponse.ok) return await reponse.json(); // [numéro, titre japonais, titre anglais]
  } catch (erreur) {
    // Site ouvert directement depuis l'ordinateur (index.html) : le navigateur
    // interdit de lire le fichier. On demande alors une liste plus courte à AniList.
  }
  const donnees = await appelerAniList(`query {
    Page(perPage: 50) { media(type: ${type}, sort: POPULARITY_DESC, isAdult: false) { id title { romaji english } } } }`, {});
  return donnees.Page.media.map(m => [m.id, m.title.romaji || "", m.title.english || ""]);
}

// Le nombre minimal de modifications (lettre ajoutée, enlevée, remplacée ou deux lettres
// inversées) pour passer d'un mot à l'autre. « narto » → « naruto » : 1.
function distanceEntre(a, b) {
  const d = [];
  for (let i = 0; i <= a.length; i++) d[i] = [i];
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cout = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cout);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // deux lettres inversées
      }
    }
  }
  return d[a.length][b.length];
}

// À quel point un titre ressemble-t-il à la recherche ? (de 0 à 1)
// On compare la recherche aux groupes de mots qui se suivent dans le titre :
// « demon slayr » est comparé à « demon slayer », « slayer kimetsu »…
function ressemblance(recherche, titre) {
  if ((" " + titre).includes(" " + recherche)) return 0.97; // début d'un mot : « frier » → « frieren »
  const mots = titre.split(" ");
  const nombreDeMots = recherche.split(" ").length;
  let meilleure = 0;
  for (const taille of [nombreDeMots - 1, nombreDeMots, nombreDeMots + 1]) {
    if (taille < 1) continue;
    for (let debut = 0; debut + taille <= mots.length; debut++) {
      const morceau = mots.slice(debut, debut + taille).join(" ");
      const note = 1 - distanceEntre(recherche, morceau) / Math.max(recherche.length, morceau.length);
      meilleure = Math.max(meilleure, note - (debut === 0 ? 0 : 0.03)); // le début du titre compte un peu plus
    }
  }
  return meilleure;
}

// Les numéros AniList des titres les plus proches de la recherche (au plus 24)
function titresProches(texte, dictionnaire) {
  const recherche = simplifier(texte).replace(/[^a-z0-9]+/g, " ").trim();
  if (recherche.length < 3) return [];
  return dictionnaire
    .map(function ([id, romaji, anglais], rang) {
      const notes = [romaji, anglais].filter(Boolean)
        .map(t => ressemblance(recherche, simplifier(t).replace(/[^a-z0-9]+/g, " ").trim()));
      // À ressemblance égale, le plus populaire passe devant
      return { id: id, note: Math.max(...notes) - rang * 0.00005 };
    })
    .filter(r => r.note >= 0.72)
    .sort((a, b) => b.note - a.note)
    .slice(0, 24)
    .map(r => r.id);
}

async function rechercheTolerante(texte, type) {
  const dictionnaire = await chargerDictionnaire(type);
  const ids = titresProches(texte, dictionnaire);
  if (ids.length === 0) return [];
  const donnees = await appelerAniList(REQUETE_PAR_NUMEROS, { ids: ids });
  // AniList renvoie les titres dans le désordre : on remet l'ordre de ressemblance
  return donnees.Page.media.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

// « corrige » : vrai si les résultats viennent de la recherche tolérante
function afficherResultats(resultats, titreRecherche, corrige) {
  const zone = document.getElementById("resultats");
  zone.innerHTML = ""; // on vide la zone (anciens résultats)

  const entete = creer("div", "entete-rangee");
  const blocTitre = creer("div");
  blocTitre.appendChild(creer("h2", "titre-rangee", corrige
    ? "Tu cherchais peut-être…"
    : "Résultats pour « " + titreRecherche + " »"));
  if (corrige) {
    blocTitre.appendChild(creer("p", "sous-titre-rangee",
      "Aucun titre ne s'écrit exactement « " + titreRecherche + " » : voici les plus ressemblants."));
  }
  entete.appendChild(blocTitre);
  const effacer = creer("button", "bouton-texte", "Effacer");
  effacer.type = "button";
  effacer.addEventListener("click", function () {
    champ.value = "";
    zone.innerHTML = "";
    champ.focus();
  });
  entete.appendChild(effacer);
  zone.appendChild(entete);

  if (resultats.length === 0) {
    zone.appendChild(creer("p", "message",
      "Aucun résultat. Vérifie l'orthographe, essaie le titre japonais, ou change Animé ↔ Manga."));
    return;
  }

  const grille = creer("div", "grille");
  // Animés : une seule carte par animé, toutes saisons confondues
  const cartes = resultats[0].type === "ANIME"
    ? regrouperSaisons(resultats)
    : resultats.map(m => ({ media: m, taille: 1 }));
  for (const { media, taille } of cartes.slice(0, 18)) {
    let infos;
    if (taille > 1) {
      infos = (media.startDate.year || "?") + " · toutes les saisons";
    }
    grille.appendChild(creerCarte(media, infos));
  }
  zone.appendChild(grille);
}

// Le message à afficher quand AniList ne répond pas
function messageErreur(erreur) {
  return erreur && erreur.tropDeDemandes
    ? "AniList reçoit trop de demandes en ce moment. Patiente une minute, puis réessaie."
    : "Impossible de contacter AniList. Vérifie ta connexion et réessaie.";
}

// Affiche un message (chargement, erreur…) dans une zone donnée
function afficherMessage(zone, texte) {
  zone.innerHTML = "";
  zone.appendChild(creer("p", "message", texte));
}

// Chaque recherche reçoit un numéro. Si on tape vite, plusieurs recherches partent :
// on n'affiche que la réponse de la DERNIÈRE (les plus anciennes sont ignorées).
let numeroRecherche = 0;
const recherchesFaites = new Map(); // « ANIME|frieren » → résultats déjà reçus

async function lancerRecherche(texte, type) {
  const zone = document.getElementById("resultats");
  const monNumero = ++numeroRecherche;

  zone.innerHTML = "";
  zone.appendChild(creer("h2", "titre-rangee", "Recherche de « " + texte + " »…"));
  zone.appendChild(creerSquelettes(6, "grille"));

  // try / catch : on « essaie » le code, et s'il y a une erreur, on l'« attrape »
  // pour afficher un message clair au lieu de laisser la page planter.
  try {
    // Déjà cherché il y a peu ? On réutilise la réponse (AniList limite le nombre de demandes)
    const cle = type + "|" + simplifier(texte);
    if (!recherchesFaites.has(cle)) {
      const donnees = await appelerAniList(REQUETE_RECHERCHE, { search: texte, type: type });
      let resultats = donnees.Page.media;
      let corrige = false;
      // Entre-temps, la personne a continué à taper ? Inutile d'aller plus loin
      if (monNumero !== numeroRecherche) return;
      // Rien trouvé ? Peut-être une faute de frappe : on tente la recherche tolérante
      if (resultats.length === 0) {
        resultats = await rechercheTolerante(texte, type);
        corrige = resultats.length > 0;
      }
      recherchesFaites.set(cle, { resultats: resultats, corrige: corrige });
    }
    if (monNumero !== numeroRecherche) return; // une recherche plus récente est partie entre-temps
    const { resultats, corrige } = recherchesFaites.get(cle);
    afficherResultats(resultats, texte, corrige);
  } catch (erreur) {
    if (monNumero !== numeroRecherche) return;
    console.error(erreur);
    afficherMessage(zone, messageErreur(erreur));
  }
}

const formulaire = document.getElementById("formulaire-recherche");
const champ = document.getElementById("champ-recherche");

function typeChoisi() {
  // On lit quel bouton radio est coché : "ANIME" ou "MANGA"
  return formulaire.querySelector('input[name="type"]:checked').value;
}

// addEventListener : « quand il se passe tel événement, exécute cette fonction ».
// Ici, l'événement « submit » = le formulaire est envoyé (Entrée ou clic sur le bouton).
formulaire.addEventListener("submit", function (evenement) {
  // Par défaut, envoyer un formulaire recharge la page : on l'en empêche.
  evenement.preventDefault();
  clearTimeout(minuteurRecherche); // pas besoin d'attendre : on cherche tout de suite

  const texte = champ.value.trim(); // .trim() enlève les espaces au début et à la fin
  if (texte === "") {
    champ.focus();
    return;
  }
  lancerRecherche(texte, typeChoisi());
});

// Recherche instantanée : on attend que la personne arrête de taper
// pendant 600 millisecondes, puis on cherche (inutile d'interroger AniList à chaque lettre).
let minuteurRecherche = null;
champ.addEventListener("input", function () {
  clearTimeout(minuteurRecherche);
  const texte = champ.value.trim();
  if (texte.length === 0) {
    numeroRecherche++; // annule une recherche éventuellement en cours
    document.getElementById("resultats").innerHTML = "";
    return;
  }
  if (texte.length < 2) return; // une seule lettre : trop vague
  minuteurRecherche = setTimeout(function () {
    lancerRecherche(texte, typeChoisi());
  }, 600);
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

// Raccourci clavier : « / » place le curseur dans la recherche, depuis n'importe quelle page
// (sauf si on est déjà en train d'écrire quelque part).
document.addEventListener("keydown", function (evenement) {
  const ecrit = evenement.target.closest("input, textarea, select, [contenteditable]");
  if (evenement.key === "/" && !ecrit && !evenement.ctrlKey && !evenement.metaKey) {
    evenement.preventDefault();
    if (location.hash !== "#/" && location.hash !== "") location.hash = "#/";
    champ.focus();
    champ.scrollIntoView({ block: "center" });
  }
  // Échap vide la recherche
  if (evenement.key === "Escape" && evenement.target === champ) {
    champ.value = "";
    champ.dispatchEvent(new Event("input"));
  }
});


// --- Ton espace : ta liste et tes derniers titres -------------------------------
// Seulement si tu as déjà commencé : sinon, on n'affiche rien.
// Les éléments du journal et de la liste ne sont pas des réponses d'AniList :
// on les « déguise » en objets media pour pouvoir réutiliser creerCarte.
function commeUnMedia(element) {
  return {
    id: element.mediaId,
    type: element.type,
    title: { english: element.titre },
    coverImage: { large: element.couverture, extraLarge: element.couverture },
  };
}

function afficherMonEspace() {
  const zone = document.getElementById("mon-espace");
  zone.innerHTML = "";
  const journal = lireJournal();
  const liste = lireListe();
  if (journal.length === 0 && liste.length === 0) return;

  const entete = creer("div", "espace-entete");
  entete.appendChild(creer("h2", "espace-titre", "Ton espace"));
  const chiffres = creer("p", "espace-chiffres");
  const cetteAnnee = journal.filter(e => e.date.startsWith(String(new Date().getFullYear()))).length;
  chiffres.textContent = accorder(journal.length, "entrée", "entrées") + " dans ton journal · " +
    cetteAnnee + " cette année · " + accorder(liste.length, "titre", "titres") + " dans ta liste";
  entete.appendChild(chiffres);
  const lienStats = creer("a", "bouton-texte", "Voir mes stats →");
  lienStats.href = "#/statistiques";
  entete.appendChild(lienStats);
  zone.appendChild(entete);

  // Les deux rangées côte à côte sur un grand écran (l'une sous l'autre sur téléphone)
  const rangees = creer("div", "espace-rangees");
  zone.appendChild(rangees);

  if (liste.length) {
    const elements = [...liste].sort((a, b) => b.ajouteLe.localeCompare(a.ajouteLe)).slice(0, 15);
    rangees.appendChild(creerRangee("Dans ta liste", elements.map(commeUnMedia), "Ce que tu as prévu de regarder ou de lire"));
  }

  if (journal.length) {
    // Les titres de tes dernières entrées, chacun une seule fois
    const vus = new Set();
    const recents = [];
    for (const entree of trierEntrees([...journal])) {
      if (vus.has(entree.mediaId)) continue;
      vus.add(entree.mediaId);
      recents.push(entree);
      if (recents.length === 15) break;
    }
    const cartes = recents.map(e => creerCarte(commeUnMedia(e), dateLisible(e.date)));
    rangees.appendChild(creerRangee("Récemment dans ton journal", cartes));
  }
}


// --- Les rangées de découverte (page d'accueil) ------------------------------
// Une seule requête, mais plusieurs listes : GraphQL permet de donner un « surnom »
// à chaque morceau (animes: … mangas: …) pour en demander plusieurs d'un coup.

// La date de sortie d'un titre à venir : « Sortie le 8 janv. 2027 », « Sortie en avril 2027 »…
function dateDeSortie(media) {
  const d = media.startDate || {};
  if (d.year && d.month && d.day) {
    return "Sortie le " + new Date(d.year, d.month - 1, d.day).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  }
  if (d.year && d.month) return "Sortie en " + NOMS_MOIS[d.month - 1] + " " + d.year;
  if (d.year) return "Sortie en " + d.year;
  return "Date de sortie inconnue";
}

// La saison d'animés en cours (AniList découpe l'année en 4 saisons)
function saisonActuelle() {
  const maintenant = new Date();
  const saisons = [["WINTER", "Hiver"], ["SPRING", "Printemps"], ["SUMMER", "Été"], ["FALL", "Automne"]];
  const [code, nom] = saisons[Math.floor(maintenant.getMonth() / 3)];
  return { code: code, nom: nom, annee: maintenant.getFullYear() };
}

const REQUETE_TENDANCES = `
  query ($saison: MediaSeason, $annee: Int) {
    animes: Page(perPage: 15) {
      media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { ${CHAMPS_CARTE} }
    }
    saison: Page(perPage: 15) {
      media(type: ANIME, season: $saison, seasonYear: $annee, sort: POPULARITY_DESC, isAdult: false) { ${CHAMPS_CARTE} }
    }
    mangas: Page(perPage: 15) {
      media(type: MANGA, sort: TRENDING_DESC, isAdult: false) { ${CHAMPS_CARTE} }
    }
    aVenir: Page(perPage: 15) {
      media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) { ${CHAMPS_CARTE} }
    }
    classiquesAnimes: Page(perPage: 15) {
      media(type: ANIME, sort: SCORE_DESC, isAdult: false, popularity_greater: 150000) { ${CHAMPS_CARTE} }
    }
    classiquesMangas: Page(perPage: 15) {
      media(type: MANGA, sort: SCORE_DESC, isAdult: false, popularity_greater: 40000) { ${CHAMPS_CARTE} }
    }
  }
`;

async function afficherTendances() {
  const zone = document.getElementById("tendances");
  // En attendant la réponse : deux rangées de squelettes
  for (const titre of ["Tendances animés", "Cette saison"]) {
    const bloc = creer("section", "bloc-rangee");
    bloc.appendChild(creer("h2", "titre-rangee", titre));
    bloc.appendChild(creerSquelettes(8, "rangee"));
    zone.appendChild(bloc);
  }

  const saison = saisonActuelle();
  let donnees;
  try {
    donnees = await appelerAniList(REQUETE_TENDANCES, { saison: saison.code, annee: saison.annee });
  } catch (erreur) {
    console.warn("Tendances indisponibles :", erreur);
    zone.innerHTML = "";
    return; // pas grave : l'accueil reste utilisable sans elles
  }
  zone.innerHTML = "";
  const animes = donnees.animes.media;
  const mangas = donnees.mangas.media;

  // 1) La mosaïque décorative derrière le titre : animés et mangas mélangés
  const mosaique = document.getElementById("mosaique");
  for (let i = 0; i < 12; i++) {
    for (const media of [animes[i], mangas[i]]) {
      if (!media) continue;
      const image = document.createElement("img");
      image.src = media.coverImage.large;
      image.alt = "";
      mosaique.appendChild(image);
    }
  }

  // 2) Les rangées de cartes qui défilent horizontalement
  const rangees = [
    ["Tendances animés", animes, "Ce que tout le monde regarde en ce moment"],
    [saison.nom + " " + saison.annee, donnees.saison.media, "Les animés de la saison en cours"],
    ["À venir", donnees.aVenir.media.map(m => creerCarte(m, dateDeSortie(m))), "Les prochains animés les plus attendus"],
    ["Tendances mangas", mangas, "Ce que tout le monde lit en ce moment"],
    ["Incontournables : animés", donnees.classiquesAnimes.media, "Les mieux notés sur AniList"],
    ["Incontournables : mangas", donnees.classiquesMangas.media, "Les mieux notés sur AniList"],
  ];
  for (const [titre, liste, sousTitre] of rangees) {
    if (liste.length) zone.appendChild(creerRangee(titre, liste, sousTitre));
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
      duration
      nextAiringEpisode { episode airingAt }
      streamingEpisodes { title thumbnail url }
      externalLinks { site url type language icon color }
      chapters
      volumes
      averageScore
      genres
      startDate { year month day }
      siteUrl
      studios(isMain: true) { nodes { name } }
      staff(perPage: 10, sort: RELEVANCE) { edges { role node { name { full } } } }
      trailer { id site }
      popularity
      characters(sort: [ROLE, RELEVANCE, ID], perPage: 12) {
        edges { role node { id name { full } image { medium } } }
      }
      relations {
        edges { relationType node { ${CHAMPS_CARTE} isAdult } }
      }
      recommendations(sort: RATING_DESC, perPage: 15) {
        nodes { mediaRecommendation { ${CHAMPS_CARTE} isAdult } }
      }
    }
  }
`;

// Les liens entre deux œuvres (suite, préquelle…), en français, dans l'ordre où on les affiche
const RELATIONS = {
  PREQUEL: "Préquelle", SEQUEL: "Suite", PARENT: "Série principale", SIDE_STORY: "Histoire parallèle",
  SPIN_OFF: "Spin-off", ADAPTATION: "Adaptation", SOURCE: "Œuvre originale", ALTERNATIVE: "Autre version",
  SUMMARY: "Résumé", COMPILATION: "Compilation", CONTAINS: "Contient", CHARACTER: "Mêmes personnages", OTHER: "Autre",
};

const ROLES = { MAIN: "Principal", SUPPORTING: "Secondaire", BACKGROUND: "Figurant" };

// La couleur principale d'une couverture, donnée par AniList (ex. "#e4a15d").
// On vérifie qu'elle a bien la forme d'une couleur avant de s'en servir.
function teinteDe(media) {
  const couleur = media.coverImage.color;
  return /^#[0-9a-f]{6}$/i.test(couleur || "") ? couleur : null;
}

// 1234567 → « 1,2 M » ; 45600 → « 45,6 k » (nombres compacts à la française)
function nombreCompact(nombre) {
  return new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(nombre);
}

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

  // La couleur de la couverture teinte toute la fiche (lueurs, bannière de secours) :
  // chaque titre a ainsi sa propre ambiance. On la range dans une variable CSS.
  const teinte = teinteDe(media);
  if (teinte) page.style.setProperty("--teinte", teinte);
  else page.style.removeProperty("--teinte");

  // --- La bannière (grande image en haut). Si le titre n'en a pas,
  //     on fait un dégradé avec la couleur principale de la couverture.
  const banniere = creer("div", "banniere");
  if (media.bannerImage) {
    banniere.style.backgroundImage = "url(" + JSON.stringify(media.bannerImage) + ")";
  } else {
    banniere.classList.add("sans-image");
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

  // Les chiffres clés en grand : score et nombre de membres AniList
  const chiffres = creer("div", "fiche-chiffres");
  if (media.averageScore) {
    const score = creer("div", "chiffre");
    score.appendChild(creer("span", "chiffre-valeur", media.averageScore + " %"));
    score.appendChild(creer("span", "chiffre-nom", "Score AniList"));
    chiffres.appendChild(score);
  }
  if (media.popularity) {
    const membres = creer("div", "chiffre");
    membres.appendChild(creer("span", "chiffre-valeur", nombreCompact(media.popularity)));
    membres.appendChild(creer("span", "chiffre-nom", "membres l'ont suivi"));
    chiffres.appendChild(membres);
  }
  const etat = etatDuTitre(media.id);
  if (etat.dansLeJournal) {
    const toi = creer("div", "chiffre chiffre-toi");
    toi.appendChild(creer("span", "chiffre-valeur", etat.derniereNote ? "★ " + noteEnChiffres(etat.derniereNote) : "✓"));
    toi.appendChild(creer("span", "chiffre-nom", "ta note"));
    chiffres.appendChild(toi);
  }
  if (chiffres.children.length) colonneDroite.appendChild(chiffres);

  // Les genres, sous forme de petites étiquettes
  const genres = creer("ul", "genres");
  for (const genre of media.genres) {
    genres.appendChild(creer("li", "", traduire(GENRES, genre)));
  }
  colonneDroite.appendChild(genres);

  // Animés : le choix de la saison (rempli un peu plus tard, voir afficherSaisonsEtEpisodes)
  const zoneSaisons = creer("section", "zone-saisons");
  colonneDroite.appendChild(zoneSaisons);

  // --- La barre d'actions : noter, liste, bande-annonce
  const actions = creer("div", "fiche-actions");
  const panneau = creerPanneauJournal(media); // fabriqué maintenant, placé un peu plus bas
  const noter = creer("button", "bouton-principal bouton-icone");
  noter.type = "button";
  noter.appendChild(creerIcone("etoile"));
  noter.append(media.type === "ANIME" ? "Noter / J'ai vu" : "Noter / J'ai lu");
  noter.addEventListener("click", function () {
    // On fait défiler jusqu'au panneau et on place le clavier sur la première étoile
    panneau.scrollIntoView({ behavior: "smooth", block: "center" });
    panneau.classList.remove("eclair");
    void panneau.offsetWidth; // petite astuce pour pouvoir rejouer l'animation
    panneau.classList.add("eclair");
    panneau.querySelector(".moitie").focus({ preventScroll: true });
  });
  actions.appendChild(noter);

  // Le bouton « + À voir » / « + À lire » (partie 9)
  const boutonListe = creerBoutonListe(media);
  panneau.boutonListe = boutonListe; // noter un titre le retire de la liste : le panneau mettra le bouton à jour
  actions.appendChild(boutonListe);

  // Le bouton « Regarder » : la plateforme la plus utile, sinon JustWatch
  if (media.type === "ANIME") {
    const premiere = plateformesDe(media)[0];
    const regarder = creer("a", "bouton-liste bouton-icone bouton-regarder");
    regarder.href = premiere ? premiere.url : lienJustWatch(media);
    regarder.target = "_blank";
    regarder.rel = "noopener";
    regarder.appendChild(creerIcone("lecture"));
    regarder.append(premiere ? "Regarder sur " + premiere.site : "Où regarder ?");
    actions.appendChild(regarder);
  }

  const bandeAnnonce = adresseBandeAnnonce(media);
  if (bandeAnnonce) {
    const lien = creer("a", "bouton-liste bouton-icone");
    lien.href = bandeAnnonce;
    lien.target = "_blank";
    lien.rel = "noopener";
    lien.appendChild(creerIcone("lecture"));
    lien.append("Bande-annonce");
    actions.appendChild(lien);
  }
  colonneDroite.appendChild(actions);

  // Le panneau « Noter et ajouter à mon journal » (partie 7)
  colonneDroite.appendChild(panneau);

  // Animés : les plateformes où le regarder
  if (media.type === "ANIME") colonneDroite.appendChild(creerOuRegarder(media));

  // Le résumé, replié s'il est long (bouton « Lire la suite »)
  colonneDroite.appendChild(creer("h2", "", "Résumé"));
  const resume = creer("p", "resume", nettoyerResume(media.description));
  colonneDroite.appendChild(resume);
  colonneDroite.appendChild(creer("p", "note-langue", "Résumé fourni en anglais par AniList."));

  // Les personnages principaux
  const personnages = media.characters.edges.filter(e => e.node.image && e.node.image.medium);
  if (personnages.length) {
    colonneDroite.appendChild(creer("h2", "", "Personnages"));
    const rangee = creer("div", "personnages");
    for (const lien of personnages) {
      const fig = creer("figure", "personnage");
      const image = document.createElement("img");
      image.src = lien.node.image.medium;
      image.alt = "";
      image.loading = "lazy";
      fig.appendChild(image);
      const legende = creer("figcaption");
      legende.appendChild(creer("span", "personnage-nom", lien.node.name.full));
      legende.appendChild(creer("span", "personnage-role", traduire(ROLES, lien.role)));
      fig.appendChild(legende);
      rangee.appendChild(fig);
    }
    colonneDroite.appendChild(rangee);
  }

  // La zone de la liste des épisodes ou des tomes
  const zoneListe = creer("section", "zone-liste");
  colonneDroite.appendChild(zoneListe);

  corps.appendChild(colonneGauche);
  corps.appendChild(colonneDroite);
  page.appendChild(corps);

  // --- En bas, sur toute la largeur : les œuvres liées et les recommandations
  const liees = media.relations.edges
    .filter(e => !e.node.isAdult && (e.node.type === "ANIME" || e.node.type === "MANGA"))
    .sort((a, b) => Object.keys(RELATIONS).indexOf(a.relationType) - Object.keys(RELATIONS).indexOf(b.relationType));
  if (liees.length) {
    const cartes = liees.map(e => creerCarte(e.node, traduire(RELATIONS, e.relationType) + " · " +
      (e.node.type === "ANIME" ? "Animé" : "Manga")));
    page.appendChild(creerRangee("Dans le même univers", cartes, "Suites, préquelles, adaptations…"));
  }

  const recommandations = media.recommendations.nodes
    .map(n => n.mediaRecommendation)
    .filter(m => m && !m.isAdult);
  if (recommandations.length) {
    page.appendChild(creerRangee("Si tu as aimé, tu aimeras…", recommandations, "Recommandé par les membres d'AniList"));
  }

  if (media.type === "ANIME") {
    afficherSaisonsEtEpisodes(zoneSaisons, zoneListe, media);
  } else {
    afficherTomes(zoneListe, media); // va chercher les couvertures chez MangaDex
  }

  // Le résumé est-il trop long ? On ne le sait qu'une fois affiché (il faut mesurer sa hauteur)
  requestAnimationFrame(function () {
    resume.classList.add("replie");
    if (resume.scrollHeight <= resume.clientHeight + 4) {
      resume.classList.remove("replie"); // assez court : rien à replier
      return;
    }
    const suite = creer("button", "bouton-lien", "Lire la suite");
    suite.type = "button";
    suite.setAttribute("aria-expanded", "false");
    suite.addEventListener("click", function () {
      const replie = resume.classList.toggle("replie");
      suite.textContent = replie ? "Lire la suite" : "Réduire";
      suite.setAttribute("aria-expanded", replie ? "false" : "true");
    });
    resume.after(suite);
  });

  // Le titre de l'onglet du navigateur
  document.title = titreDe(media) + " — Oshi";
}

// L'adresse de la bande-annonce (YouTube ou Dailymotion), ou null s'il n'y en a pas
function adresseBandeAnnonce(media) {
  const bande = media.trailer;
  if (!bande || !/^[\w-]+$/.test(bande.id || "")) return null; // un identifiant simple, sinon on ignore
  if (bande.site === "youtube") return "https://www.youtube.com/watch?v=" + bande.id;
  if (bande.site === "dailymotion") return "https://www.dailymotion.com/video/" + bande.id;
  return null;
}

// --- Les saisons d'un animé ------------------------------------------------------
// Toutes les saisons (et films) reliées par « suite / préquelle » forment une famille.
// AniList ne donne que les voisins directs : on avance donc de proche en proche,
// deux crans à la fois (les voisins, et les voisins des voisins).

const RESUME_SAISON = "id type format status title { romaji english } coverImage { medium } " +
  "startDate { year month day } episodes streamingEpisodes { title }";

const REQUETE_FAMILLE = `
  query ($ids: [Int]) {
    Page(perPage: 50) {
      media(id_in: $ids) {
        ${RESUME_SAISON}
        relations { edges { relationType node {
          ${RESUME_SAISON}
          relations { edges { relationType node { id type } } }
        } } }
      }
    }
  }
`;

// Les familles déjà trouvées, pour ne pas les redemander en changeant de saison
const famillesConnues = new Map(); // numéro d'un titre → sa famille

async function trouverFamille(media) {
  if (famillesConnues.has(media.id)) return famillesConnues.get(media.id);

  const famille = new Map();   // numéro → résumé de la saison
  const complets = new Set();  // titres dont on connaît déjà les voisins
  let aDemander = [media.id];
  let tours = 0;
  while (aDemander.length > 0 && famille.size < 25 && tours < 6) {
    tours++;
    const donnees = await appelerAniList(REQUETE_FAMILLE, { ids: aDemander });
    const suivants = new Set();
    for (const saison of donnees.Page.media) {
      famille.set(saison.id, saison);
      complets.add(saison.id);
      for (const lien of liensDeSaison(saison)) {
        const voisin = lien.node;
        if (voisin.format === "MUSIC") continue; // les clips ne sont pas des saisons
        famille.set(voisin.id, voisin);
        complets.add(voisin.id);
        for (const lien2 of liensDeSaison(voisin)) suivants.add(lien2.node.id);
      }
    }
    aDemander = [...suivants].filter(id => !complets.has(id));
  }

  const liste = [...famille.values()].sort((a, b) => valeurDate(a) - valeurDate(b));
  for (const saison of liste) famillesConnues.set(saison.id, liste);
  return liste;
}

// Le petit nom d'une saison, tiré de son titre :
// « Attack on Titan Season 3 Part 2 » (dans la famille « Attack on Titan ») → « Saison 3 partie 2 »
function nomDeSaison(saison, premiere, rangSerie) {
  // On compare les titres anglais si les deux en ont un, sinon les titres japonais
  const langue = saison.title.english && premiere.title.english ? "english" : "romaji";
  const motsSaison = saison.title[langue].split(/\s+/);
  const motsPremiere = premiere.title[langue].split(/\s+/);
  let communs = 0;
  while (communs < motsPremiere.length && communs < motsSaison.length &&
         simplifier(motsSaison[communs]).replace(/[^a-z0-9]/g, "") === simplifier(motsPremiere[communs]).replace(/[^a-z0-9]/g, "")) {
    communs++;
  }
  let reste = communs > 0 ? motsSaison.slice(communs).join(" ") : saison.title[langue];
  reste = reste.replace(/^[\s:\-–—~]+|[\s~]+$/g, ""); // ponctuation au début ou à la fin

  // Quelques traductions des mots qui reviennent souvent
  reste = reste
    .replace(/\bThe Final Season\b|\bFinal Season\b/i, "Saison finale")
    .replace(/\b(\d+)(?:st|nd|rd|th) Season\b/i, "Saison $1")
    .replace(/\bSeason (\d+)\b/i, "Saison $1")
    .replace(/\bPart (\d+)\b/i, "partie $1")
    .replace(/\bCour (\d+)\b/i, "partie $1")
    .replace(/\bThe Movie\b/i, "le film");

  if (reste) return reste.charAt(0).toUpperCase() + reste.slice(1);
  if (FORMATS_SERIE.includes(saison.format)) return "Saison " + rangSerie;
  return traduire(FORMATS, saison.format) || "Épisode spécial";
}

// Dessine le choix des saisons sur la fiche : une petite carte par saison
function dessinerSaisons(zone, famille, media) {
  zone.innerHTML = "";
  if (famille.length < 2) return;

  zone.appendChild(creer("h2", "", "Saisons et films (" + famille.length + ")"));
  zone.appendChild(creer("p", "message-petit", "Choisis la saison que tu veux voir et noter."));
  const rangee = creer("div", "saisons");
  const premiere = representant(famille);
  let rangSerie = 0;
  for (const saison of famille) {
    if (FORMATS_SERIE.includes(saison.format)) rangSerie++;
    const actuelle = saison.id === media.id;
    const lien = creer("a", "saison" + (actuelle ? " actuelle" : ""));
    lien.href = "#/anime/" + saison.id;
    if (actuelle) lien.setAttribute("aria-current", "page");

    const image = document.createElement("img");
    image.src = saison.coverImage.medium;
    image.alt = "";
    image.loading = "lazy";
    lien.appendChild(image);

    const texte = creer("span", "saison-texte");
    texte.appendChild(creer("span", "saison-format", traduire(FORMATS, saison.format) || "Autre"));
    texte.appendChild(creer("span", "saison-nom", nomDeSaison(saison, premiere, rangSerie)));
    const details = [];
    if (saison.startDate.year) details.push(saison.startDate.year);
    else if (saison.status === "NOT_YET_RELEASED") details.push("À venir");
    if (saison.episodes) details.push(saison.episodes + " ép.");
    texte.appendChild(creer("span", "saison-details", details.join(" · ")));
    lien.appendChild(texte);

    // Ta note pour cette saison, si tu l'as déjà notée
    const etat = etatDuTitre(saison.id);
    if (etat.dansLeJournal) {
      lien.appendChild(creer("span", "saison-note", etat.derniereNote ? "★ " + noteEnChiffres(etat.derniereNote) : "✓"));
    }
    lien.title = saison.title.english || saison.title.romaji;
    rangee.appendChild(lien);
  }
  zone.appendChild(rangee);
  // La saison affichée est centrée dans la rangée (utile quand il y en a beaucoup)
  const actuelle = rangee.querySelector(".actuelle");
  if (actuelle) rangee.scrollLeft = actuelle.offsetLeft - rangee.clientWidth / 2 + actuelle.clientWidth / 2;
}

// Sur AniList, les titres d'épisodes de certaines saisons sont faux : ce sont ceux
// de la saison 1 recopiés. On les repère en les comparant aux saisons précédentes.
function titresEpisodesFiables(media, famille) {
  const miens = media.streamingEpisodes.map(e => e.title);
  if (miens.length === 0) return true;
  for (const autre of famille) {
    if (autre.id === media.id || valeurDate(autre) >= valeurDate(media)) continue;
    const siens = new Set(autre.streamingEpisodes.map(e => e.title));
    const enCommun = miens.filter(t => siens.has(t)).length;
    if (enCommun >= miens.length / 2) return false;
  }
  return true;
}

async function afficherSaisonsEtEpisodes(zoneSaisons, zoneEpisodes, media) {
  zoneEpisodes.appendChild(creer("h2", "", "Épisodes"));
  zoneEpisodes.appendChild(creerSquelettes(4, "grille-episodes"));
  let famille = [media];
  try {
    famille = await trouverFamille(media);
  } catch (erreur) {
    console.warn("Saisons indisponibles :", erreur); // pas grave : on affiche quand même les épisodes
  }
  if (!zoneEpisodes.isConnected) return; // une autre fiche a été ouverte entre-temps
  dessinerSaisons(zoneSaisons, famille, media);
  zoneEpisodes.innerHTML = "";
  afficherEpisodes(zoneEpisodes, media, titresEpisodesFiables(media, famille));
}

async function ouvrirFiche(id) {
  const page = document.getElementById("page-fiche");
  page.innerHTML = "";
  page.style.removeProperty("--teinte");
  // Un squelette de fiche pendant le chargement : bannière, couverture, lignes grises
  page.appendChild(creer("div", "banniere sans-image"));
  const squelette = creer("div", "fiche fiche-squelette");
  squelette.appendChild(creer("div", "squelette-image"));
  const lignes = creer("div", "fiche-droite");
  for (const classe of ["squelette-ligne titre", "squelette-ligne", "squelette-ligne courte"]) {
    lignes.appendChild(creer("div", classe));
  }
  squelette.appendChild(lignes);
  page.appendChild(squelette);
  window.scrollTo(0, 0); // on remonte en haut de la page

  try {
    const donnees = await appelerAniList(REQUETE_FICHE, { id: id });
    // Si l'utilisateur a déjà cliqué ailleurs pendant le chargement,
    // on n'affiche pas cette fiche (elle n'est plus demandée).
    if (!location.hash.endsWith("/" + id)) return;
    afficherFiche(donnees.Media);
  } catch (erreur) {
    console.error(erreur);
    afficherMessage(page, erreur.tropDeDemandes ? messageErreur(erreur) : "Impossible de charger cette fiche. Vérifie ta connexion et réessaie.");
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

// --- Les épisodes que tu as vus -------------------------------------------------
// Gardés dans le navigateur, par titre : { "154587": [1, 2, 3], … }
const CLE_EPISODES = "oshi-episodes";

function lireEpisodesVus() {
  try {
    const donnees = JSON.parse(localStorage.getItem(CLE_EPISODES));
    return donnees && typeof donnees === "object" && !Array.isArray(donnees) ? donnees : {};
  } catch (erreur) {
    return {};
  }
}

function episodesVus(mediaId) {
  return new Set(lireEpisodesVus()[mediaId] || []);
}

function enregistrerEpisodesVus(mediaId, ensemble) {
  const tous = lireEpisodesVus();
  if (ensemble.size === 0) delete tous[mediaId];
  else tous[mediaId] = [...ensemble].sort((a, b) => a - b);
  localStorage.setItem(CLE_EPISODES, JSON.stringify(tous));
}

// 672 minutes → « 11 h 12 min »
function dureeLisible(minutes) {
  if (minutes < 60) return minutes + " min";
  const heures = Math.floor(minutes / 60);
  return heures + " h" + (minutes % 60 ? " " + String(minutes % 60).padStart(2, "0") + " min" : "");
}

// --- Kitsu : une autre base d'animés gratuite, pour les images d'épisodes ---------
// AniList n'a pas toujours les images (ni les titres) des épisodes. Kitsu, si :
// on lui demande ce qui manque. Kitsu a ses propres numéros d'animés, mais il sait
// à quel numéro AniList correspond chacun (c'est la « correspondance » ou mapping).
const KITSU = "https://kitsu.app/api/edge";
const numerosKitsu = new Map();   // numéro AniList → promesse du numéro Kitsu (ou null)
const pagesKitsu = new Map();     // « numéroKitsu|départ » → promesse des épisodes

async function lireKitsu(adresse) {
  const reponse = await fetch(KITSU + adresse, { headers: { Accept: "application/vnd.api+json" } });
  if (!reponse.ok) throw new Error("Kitsu a répondu avec le code " + reponse.status);
  return reponse.json();
}

function numeroKitsu(idAniList) {
  if (!numerosKitsu.has(idAniList)) {
    numerosKitsu.set(idAniList, lireKitsu("/mappings?filter[externalSite]=anilist/anime&filter[externalId]=" + idAniList +
      "&include=item&fields[anime]=episodeCount")
      .then(donnees => donnees.data.length ? donnees.data[0].relationships.item.data.id : null)
      .catch(() => { numerosKitsu.delete(idAniList); return null; }));
  }
  return numerosKitsu.get(idAniList);
}

// Les épisodes « debut » à « fin » chez Kitsu : { 12: { titre, image }, … }
// Kitsu donne 20 épisodes par page : pour un bloc de 100, on demande 5 pages en même temps.
async function episodesKitsu(idAniList, debut, fin) {
  const id = await numeroKitsu(idAniList);
  if (!id) return {};
  const pages = [];
  for (let depart = debut - 1; depart < fin; depart += 20) {
    const cle = id + "|" + depart;
    if (!pagesKitsu.has(cle)) {
      pagesKitsu.set(cle, lireKitsu("/anime/" + id + "/episodes?sort=number&page[limit]=20&page[offset]=" + depart +
        "&fields[episodes]=number,canonicalTitle,titles,thumbnail")
        .then(donnees => donnees.data)
        .catch(() => { pagesKitsu.delete(cle); return []; }));
    }
    pages.push(pagesKitsu.get(cle));
  }
  const resultat = {};
  for (const episode of (await Promise.all(pages)).flat()) {
    const a = episode.attributes;
    const titres = a.titles || {};
    let titre = titres.en_us || titres.en || a.canonicalTitle || "";
    if (/^episode \d+$/i.test(titre.trim())) titre = ""; // « Episode 5 » : ce n'est pas un vrai titre
    const vignette = a.thumbnail || {};
    const image = vignette.medium || vignette.original || null;
    resultat[a.number] = {
      titre: titre,
      image: /^https:\/\//.test(image || "") ? image : null,
    };
  }
  return resultat;
}

// --- Où regarder : les plateformes officielles connues d'AniList ------------------
// Les plateformes les plus utiles en France d'abord ; certaines n'existent
// qu'aux États-Unis : on le signale.
const ORDRE_PLATEFORMES = ["Crunchyroll", "ADN", "Animation Digital Network", "Netflix", "Disney Plus",
  "Amazon Prime Video", "Wakanim", "YouTube", "Bilibili TV"];
const PLATEFORMES_USA = ["Hulu", "Adult Swim", "Hoopla", "HIDIVE", "Funimation", "Tubi TV", "Max", "HBO Max", "VRV", "RetroCrush"];

function plateformesDe(media) {
  const vues = new Set();
  const liens = (media.externalLinks || [])
    .filter(l => l.type === "STREAMING" && /^https?:\/\//.test(l.url || ""))
    .filter(l => !vues.has(l.site) && vues.add(l.site)) // chaque site une seule fois
    .map(l => ({
      site: l.site,
      url: l.url.replace(/^http:/, "https:"),
      icone: /^https:\/\//.test(l.icon || "") ? l.icon : null,
      couleur: /^#[0-9a-f]{3,8}$/i.test(l.color || "") ? l.color : null,
      usa: PLATEFORMES_USA.includes(l.site),
    }));
  const rang = l => {
    const position = ORDRE_PLATEFORMES.indexOf(l.site);
    return (l.usa ? 100 : 0) + (position === -1 ? 50 : position);
  };
  return liens.sort((a, b) => rang(a) - rang(b));
}

// JustWatch indique où un titre est disponible EN FRANCE (AniList ne le sait pas)
function lienJustWatch(media) {
  return "https://www.justwatch.com/fr/recherche?q=" + encodeURIComponent(titreDe(media));
}

// Le petit encadré « Où regarder » de la fiche
function creerOuRegarder(media) {
  const bloc = creer("section", "ou-regarder");
  bloc.appendChild(creer("h2", "", "Où regarder"));
  const plateformes = plateformesDe(media);
  if (plateformes.length) {
    const liste = creer("ul", "plateformes");
    for (const p of plateformes) {
      const element = creer("li");
      const lien = creer("a", "plateforme");
      lien.href = p.url;
      lien.target = "_blank";
      lien.rel = "noopener";
      if (p.couleur) lien.style.setProperty("--couleur-plateforme", p.couleur);
      const pastille = creer("span", "plateforme-icone");
      if (p.icone) {
        const image = document.createElement("img");
        image.src = p.icone;
        image.alt = "";
        image.loading = "lazy";
        pastille.appendChild(image);
      } else {
        pastille.textContent = p.site.charAt(0);
      }
      lien.appendChild(pastille);
      lien.appendChild(creer("span", "plateforme-nom", p.site));
      if (p.usa) lien.appendChild(creer("span", "plateforme-pays", "USA"));
      element.appendChild(lien);
      liste.appendChild(element);
    }
    bloc.appendChild(liste);
  } else {
    bloc.appendChild(creer("p", "message-petit", "Aucune plateforme officielle connue par AniList pour ce titre."));
  }
  const verifier = creer("a", "bouton-texte", "Disponible en France ? Vérifier sur JustWatch ↗");
  verifier.href = lienJustWatch(media);
  verifier.target = "_blank";
  verifier.rel = "noopener";
  bloc.appendChild(verifier);
  return bloc;
}

// Combien d'épisodes par « bloc » quand une série est très longue (One Piece…)
const TAILLE_BLOC = 100;

// « fiables » : faux si les titres d'AniList sont ceux d'une autre saison (on les cache alors)
function afficherEpisodes(zone, media, fiables) {
  // AniList donne les titres de certains épisodes sous la forme « Episode 12 - Titre »,
  // avec une petite image et un lien vers le site où le regarder.
  const infos = {}; // infos[12] = { titre, image, lien }
  let plusGrandNumero = 0;
  if (fiables) {
    for (const episode of media.streamingEpisodes) {
      const morceaux = episode.title.match(/^Episode (\d+)\s*-\s*(.+)$/i);
      if (!morceaux) continue;
      const numero = Number(morceaux[1]);
      infos[numero] = {
        titre: morceaux[2],
        images: /^https:\/\//.test(episode.thumbnail || "") ? [episode.thumbnail] : [],
        // Les liens sont parfois en « http:// » : on les passe en « https:// », plus sûr
        lien: /^https?:\/\//.test(episode.url || "") ? episode.url.replace(/^http:/, "https:") : null,
      };
      plusGrandNumero = Math.max(plusGrandNumero, numero);
    }
  }

  // Le nombre d'épisodes :
  // - s'il est connu (série terminée ou prévue), on le prend ;
  // - sinon (série en cours), c'est le numéro du prochain épisode moins 1 ;
  // - sinon, le plus grand numéro trouvé dans les titres.
  const prochain = media.nextAiringEpisode;
  let total = media.episodes;
  if (!total && prochain) total = prochain.episode - 1;
  if (!total) total = plusGrandNumero;
  // Les épisodes déjà sortis (les suivants ne peuvent pas encore être cochés)
  const sortis = prochain ? prochain.episode - 1 : (media.status === "NOT_YET_RELEASED" ? 0 : total);

  const entete = creer("div", "episodes-entete");
  entete.appendChild(creer("h2", "", "Épisodes"));
  zone.appendChild(entete);

  if (!total) {
    zone.appendChild(creer("p", "message-petit", media.status === "NOT_YET_RELEASED"
      ? "Cet animé n'est pas encore sorti." : "Aucun épisode connu pour l'instant."));
    return;
  }

  // Le résumé : « 28 épisodes · 24 min chacun · 11 h 12 min au total »
  const resume = [accorder(total, "épisode", "épisodes")];
  if (media.duration) {
    resume.push(media.duration + " min" + (total > 1 ? " chacun" : ""));
    if (total > 1) resume.push(dureeLisible(media.duration * total) + " au total");
  }
  entete.appendChild(creer("p", "message-petit", resume.join(" · ")));

  // Le prochain épisode d'une série en cours, avec sa date de sortie
  if (prochain && prochain.airingAt) {
    const quand = new Date(prochain.airingAt * 1000);
    const jours = Math.ceil((quand - Date.now()) / 86400000);
    const encart = creer("p", "prochain-episode");
    encart.appendChild(creer("strong", "", "Prochain épisode : n° " + prochain.episode));
    encart.append(" · " + quand.toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) +
      (jours > 0 ? " (dans " + accorder(jours, "jour", "jours") + ")" : ""));
    zone.appendChild(encart);
  }

  // --- Ta progression : barre + boutons
  let vus = episodesVus(media.id);
  const progression = creer("div", "progression");
  const texteProgression = creer("p", "progression-texte");
  const barre = creer("div", "progression-barre");
  const remplissage = creer("div", "progression-remplie");
  barre.appendChild(remplissage);
  const boutons = creer("div", "progression-boutons");
  const toutVu = creer("button", "bouton-texte", "Tout marquer comme vu");
  toutVu.type = "button";
  const rienVu = creer("button", "bouton-texte", "Tout décocher");
  rienVu.type = "button";
  boutons.appendChild(toutVu);
  boutons.appendChild(rienVu);
  progression.appendChild(texteProgression);
  progression.appendChild(barre);
  progression.appendChild(boutons);
  zone.appendChild(progression);

  // Le message de fin : « Tu as tout vu ! Note cette saison »
  const fin = creer("div", "episodes-fin");
  fin.appendChild(creer("span", "", "🎉 Tu as vu tous les épisodes !"));
  const noter = creer("button", "bouton-principal", "Noter cette saison");
  noter.type = "button";
  noter.addEventListener("click", function () {
    const bouton = document.querySelector(".fiche-actions .bouton-principal");
    if (bouton) bouton.click(); // le même effet que le bouton « Noter » de la fiche
  });
  fin.appendChild(noter);
  zone.appendChild(fin);

  // Titres d'AniList faux pour cette saison : on les cache (Kitsu donnera peut-être les bons)
  const noteTitres = creer("p", "note-langue",
    "Les titres d'épisodes de cette saison sont introuvables pour l'instant : on n'affiche que les numéros.");
  noteTitres.hidden = fiables;
  zone.appendChild(noteTitres);

  // La plateforme principale : le lien « Regarder » des épisodes qui n'ont pas le leur
  const plateforme = plateformesDe(media)[0];

  // --- Les blocs de 100 épisodes pour les très longues séries
  const nombreDeBlocs = Math.ceil(total / TAILLE_BLOC);
  // Au départ, on ouvre le bloc qui contient le premier épisode pas encore vu
  let premierNonVu = 1;
  while (premierNonVu <= total && vus.has(premierNonVu)) premierNonVu++;
  let bloc = Math.min(Math.floor((premierNonVu - 1) / TAILLE_BLOC), nombreDeBlocs - 1);
  if (nombreDeBlocs > 1) {
    const choix = [];
    for (let i = 0; i < nombreDeBlocs; i++) {
      choix.push([String(i), (i * TAILLE_BLOC + 1) + "–" + Math.min((i + 1) * TAILLE_BLOC, total)]);
    }
    const pilules = creerPilules("bloc-episodes", choix, String(bloc), function (valeur) {
      bloc = Number(valeur);
      dessinerGrille();
    }, "choix-blocs");
    zone.appendChild(pilules);
  }

  const grille = creer("ol", "grille-episodes");
  // L'image « de secours » des épisodes sans vignette : la bannière de l'animé
  // (ou sa couverture), assombrie, avec le numéro de l'épisode par-dessus
  const fond = media.bannerImage || (media.coverImage && media.coverImage.extraLarge);
  if (fond) grille.style.setProperty("--fond-episode", "url(" + JSON.stringify(fond) + ")");
  zone.appendChild(grille);

  function mettreAJourProgression() {
    const nombre = [...vus].filter(n => n <= total).length;
    texteProgression.textContent = "Ta progression : " + nombre + " / " + total + (nombre > 1 ? " épisodes vus" : " épisode vu");
    remplissage.style.width = (nombre / total * 100) + "%";
    fin.hidden = !(sortis > 0 && nombre >= sortis);
    rienVu.disabled = nombre === 0;
    toutVu.disabled = nombre >= sortis;
  }

  function changerVus(nouveaux) {
    vus = nouveaux;
    enregistrerEpisodesVus(media.id, vus);
    dessinerGrille();
    mettreAJourProgression();
  }

  function dessinerGrille() {
    grille.innerHTML = "";
    const debut = bloc * TAILLE_BLOC + 1;
    const finBloc = Math.min(debut + TAILLE_BLOC - 1, total);
    grille.start = debut;
    for (let numero = debut; numero <= finBloc; numero++) {
      grille.appendChild(creerEpisode(numero));
    }
    completerAvecKitsu(bloc, debut, finBloc);
  }

  // Va chercher chez Kitsu les images et titres qui manquent pour ce bloc,
  // puis redessine la grille (une seule fois par bloc)
  const blocsCompletes = new Set();
  async function completerAvecKitsu(numeroBloc, debut, finBloc) {
    if (blocsCompletes.has(numeroBloc) || debut > sortis) return;
    blocsCompletes.add(numeroBloc);
    const kitsu = await episodesKitsu(media.id, debut, finBloc);
    let change = false;
    for (const [numero, k] of Object.entries(kitsu)) {
      const info = infos[numero] || (infos[numero] = {});
      // Les images de Kitsu passent en premier (celles d'AniList ne s'affichent pas
      // toujours) ; celle d'AniList reste en réserve si celle de Kitsu échoue
      if (k.image) { info.images = [k.image, ...(info.images || [])]; change = true; }
      if (!info.titre && k.titre) { info.titre = k.titre; change = true; noteTitres.hidden = true; }
    }
    // On redessine seulement si la fiche est encore ouverte sur le même bloc
    if (change && grille.isConnected && bloc === numeroBloc) dessinerGrille();
  }

  function creerEpisode(numero) {
    const info = infos[numero] || {};
    const vu = vus.has(numero);
    const pasSorti = numero > sortis;
    const element = creer("li", "episode" + (vu ? " vu" : "") + (pasSorti ? " pas-sorti" : ""));

    // Le grand bouton : cliquer dessus coche ou décoche l'épisode
    const bouton = creer("button", "episode-bouton");
    bouton.type = "button";
    bouton.disabled = pasSorti;
    bouton.setAttribute("aria-pressed", vu ? "true" : "false");
    bouton.title = pasSorti ? "Pas encore sorti" : (vu ? "Marquer comme pas vu" : "Marquer comme vu");

    const vignette = creer("span", "episode-vignette");
    vignette.appendChild(creer("span", "episode-grand-numero", String(numero)));
    const images = info.images || [];
    if (images.length) {
      const image = document.createElement("img");
      let essai = 0;
      image.src = images[0];
      image.alt = "";
      image.loading = "lazy";
      // Si l'image ne se charge pas, on essaie la suivante ; s'il n'y en a plus,
      // on la retire : l'image de secours (la bannière) reste visible
      image.addEventListener("error", function () {
        essai++;
        if (essai < images.length) image.src = images[essai];
        else image.remove();
      });
      vignette.appendChild(image);
    }
    vignette.appendChild(creer("span", "episode-coche", "✓"));
    bouton.appendChild(vignette);

    // Avec un titre : « ÉPISODE 12 » en petit, puis le titre. Sans titre : « Épisode 12 » seul.
    const texte = creer("span", "episode-texte");
    if (info.titre) texte.appendChild(creer("span", "episode-numero", "Épisode " + numero));
    texte.appendChild(creer("span", "episode-titre", info.titre || "Épisode " + numero));
    if (pasSorti) texte.appendChild(creer("span", "episode-numero", "Pas encore sorti"));
    bouton.appendChild(texte);
    bouton.addEventListener("click", function () {
      const nouveaux = new Set(vus);
      if (vu) nouveaux.delete(numero);
      else nouveaux.add(numero);
      changerVus(nouveaux);
    });
    element.appendChild(bouton);

    // Les petites actions, visibles au survol : « Vu jusqu'ici » et « Regarder »
    if (!pasSorti) {
      const actions = creer("span", "episode-actions");
      if (numero > 1) {
        const jusquIci = creer("button", "episode-action", "Vu jusqu'ici");
        jusquIci.type = "button";
        jusquIci.title = "Marquer les épisodes 1 à " + numero + " comme vus";
        jusquIci.addEventListener("click", function () {
          const nouveaux = new Set(vus);
          for (let n = 1; n <= numero; n++) nouveaux.add(n);
          changerVus(nouveaux);
        });
        actions.appendChild(jusquIci);
      }
      const lien = info.lien || (plateforme && plateforme.url);
      if (lien) {
        const regarder = creer("a", "episode-action", "Regarder ↗");
        regarder.href = lien;
        regarder.title = info.lien ? "Regarder cet épisode" : "Regarder sur " + plateforme.site;
        regarder.target = "_blank";
        regarder.rel = "noopener";
        actions.appendChild(regarder);
      }
      if (actions.children.length) element.appendChild(actions);
    }
    return element;
  }

  toutVu.addEventListener("click", function () {
    const nouveaux = new Set(vus);
    for (let n = 1; n <= sortis; n++) nouveaux.add(n);
    changerVus(nouveaux);
  });
  rienVu.addEventListener("click", function () {
    const anciens = vus;
    changerVus(new Set());
    notifier("Progression remise à zéro", { texte: "Annuler", quandOnClique: function () { changerVus(anciens); } });
  });

  dessinerGrille();
  mettreAJourProgression();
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
// (Le bouton de liste de la fiche est rangé plus tard dans panneau.boutonListe.)
function creerPanneauJournal(media) {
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
    if (panneau.boutonListe) panneau.boutonListe.mettreAJour();
    mettreAJourPastille();

    // On remet le formulaire à zéro et on met à jour l'historique
    note = 0;
    etoiles.remettreAZero();
    texteNote.textContent = "Pas de note";
    champAvis.value = "";
    champDate.value = dateDuJour();
    confirmation.textContent = etaitDansLaListe
      ? "✓ Ajouté à ton journal, et retiré de ta liste " + motListe(media.type)
      : "✓ Ajouté à ton journal";
    notifier("✓ « " + titreDe(media) + " » est dans ton journal");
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
let rechercheJournal = "";  // le texte tapé dans « Chercher dans ton journal »

// La vue choisie : "liste" (lignes détaillées) ou "affiches" (grille de couvertures).
// On s'en souvient d'une visite à l'autre.
function vueJournal() {
  return localStorage.getItem("oshi-vue-journal") || "liste";
}

// Trie : date la plus récente d'abord ; à date égale, la dernière ajoutée d'abord
function trierEntrees(entrees) {
  return entrees.sort(function (a, b) {
    return b.date.localeCompare(a.date) || (b.ajouteLe || "").localeCompare(a.ajouteLe || "");
  });
}

// Pour chercher sans se soucier des majuscules ni des accents : « Frièren » = « frieren »
function simplifier(texte) {
  return texte.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Fabrique des « pilules » (boutons radio) : Tout / Animés / Mangas, Liste / Affiches…
function creerPilules(nom, options, valeurCochee, quandOnChange, classe) {
  const groupe = creer("div", "choix-type " + (classe || ""));
  for (const [valeur, texte, icone] of options) {
    const etiquette = document.createElement("label");
    const bouton = document.createElement("input");
    bouton.type = "radio";
    bouton.name = nom;
    bouton.value = valeur;
    bouton.checked = (valeur === valeurCochee);
    bouton.addEventListener("change", function () { quandOnChange(valeur); });
    etiquette.appendChild(bouton);
    const span = creer("span", icone ? "pilule-icone" : "");
    if (icone) {
      span.appendChild(creerIcone(icone));
      span.appendChild(creer("b", "pilule-texte", texte)); // texte caché sur téléphone (l'icône suffit)
      span.title = texte;
    } else {
      span.append(texte);
    }
    etiquette.appendChild(span);
    groupe.appendChild(etiquette);
  }
  return groupe;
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
    accorder(toutes.length, "entrée", "entrées") + " · " +
    accorder(nbAnimes, "animé", "animés") + " · " +
    accorder(toutes.length - nbAnimes, "manga", "mangas")));
  entete.appendChild(blocTitre);
  const boutonsEntete = creerBoutonsSauvegarde();
  // Lien vers la page des statistiques (partie 10), placé avant Exporter / Importer
  const lienStats = creer("a", "bouton-texte", "Statistiques");
  lienStats.href = "#/statistiques";
  boutonsEntete.prepend(lienStats);
  entete.appendChild(boutonsEntete);
  page.appendChild(entete);

  // Message affiché après un import
  const message = creer("p", "confirmation journal-message");
  message.setAttribute("role", "status");
  page.appendChild(message);

  if (toutes.length === 0) {
    const vide = creer("div", "journal-vide");
    vide.appendChild(creer("p", "vide-grand", "📖"));
    vide.appendChild(creer("p", "", "Ton journal est vide pour l'instant. Ouvre la fiche d'un titre et clique sur « Noter » pour commencer."));
    const lien = creer("a", "bouton-principal", "Découvrir des titres");
    lien.href = "#/";
    vide.appendChild(lien);
    page.appendChild(vide);
    return;
  }

  // --- La barre d'outils : filtre, recherche, choix de la vue
  const outils = creer("div", "barre-outils");
  outils.appendChild(creerPilules("filtre-journal",
    [["TOUT", "Tout"], ["ANIME", "Animés"], ["MANGA", "Mangas"]],
    filtreJournal, function (valeur) { filtreJournal = valeur; dessinerEntrees(); }, "choix-filtre"));

  const chercher = document.createElement("input");
  chercher.type = "search";
  chercher.className = "champ-filtre";
  chercher.placeholder = "Chercher dans ton journal…";
  chercher.setAttribute("aria-label", "Chercher un titre dans ton journal");
  chercher.value = rechercheJournal;
  chercher.addEventListener("input", function () {
    rechercheJournal = chercher.value;
    dessinerEntrees(); // on ne redessine que la liste : le champ garde le curseur
  });
  outils.appendChild(chercher);

  outils.appendChild(creerPilules("vue-journal",
    [["liste", "Liste", "lignes"], ["affiches", "Affiches", "grille"]],
    vueJournal(), function (valeur) { localStorage.setItem("oshi-vue-journal", valeur); dessinerEntrees(); }, "choix-vue"));
  page.appendChild(outils);

  const zoneEntrees = creer("div", "zone-entrees");
  page.appendChild(zoneEntrees);

  // Dessine les entrées qui correspondent au filtre et à la recherche
  function dessinerEntrees() {
    zoneEntrees.innerHTML = "";
    const cherche = simplifier(rechercheJournal.trim());
    const entrees = trierEntrees(lireJournal().filter(e =>
      (filtreJournal === "TOUT" || e.type === filtreJournal) &&
      (cherche === "" || simplifier(e.titre).includes(cherche) || simplifier(e.avis || "").includes(cherche))));

    if (entrees.length === 0) {
      zoneEntrees.appendChild(creer("p", "message", cherche ? "Aucune entrée ne correspond à « " + rechercheJournal.trim() + " »." : "Aucune entrée dans cette catégorie."));
      return;
    }

    const affiches = vueJournal() === "affiches";
    // Un intertitre à chaque nouveau mois
    let moisPrecedent = "";
    let conteneur = null;
    for (const entree of entrees) {
      const mois = entree.date.slice(0, 7); // "2026-12"
      if (mois !== moisPrecedent) {
        moisPrecedent = mois;
        const [annee, numeroMois] = mois.split("-").map(Number);
        const nomMois = new Date(annee, numeroMois - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
        // « décembre 2026 » → « Décembre 2026 »
        zoneEntrees.appendChild(creer("h2", "journal-mois", nomMois.charAt(0).toUpperCase() + nomMois.slice(1)));
        conteneur = creer("ul", affiches ? "journal-affiches" : "journal-liste");
        zoneEntrees.appendChild(conteneur);
      }
      conteneur.appendChild(affiches ? creerAfficheJournal(entree) : creerLigneJournal(entree));
    }
  }
  dessinerEntrees();
}

// Vue « affiches » : la couverture, tes étoiles et le jour, comme le carnet de Letterboxd
function creerAfficheJournal(entree) {
  const element = creer("li", "affiche");
  const lien = creer("a", "affiche-lien");
  lien.href = "#/" + entree.type.toLowerCase() + "/" + entree.mediaId;
  lien.title = entree.titre + " — " + dateLisible(entree.date);
  const cadre = creer("div", "carte-image");
  if (entree.couverture) {
    const image = document.createElement("img");
    image.src = entree.couverture;
    image.alt = entree.titre;
    image.loading = "lazy";
    cadre.appendChild(image);
  } else {
    cadre.appendChild(creer("span", "affiche-sans-image", entree.titre));
  }
  cadre.appendChild(creer("span", "affiche-jour", String(Number(entree.date.slice(8, 10)))));
  lien.appendChild(cadre);
  lien.appendChild(entree.note
    ? creer("span", "historique-etoiles affiche-note", etoilesEnTexte(entree.note))
    : creer("span", "historique-sans-note affiche-note", "Sans note"));
  if (entree.avis) {
    const bulle = creer("span", "affiche-avis", "💬");
    bulle.title = "Avec un avis";
    lien.appendChild(bulle);
  }
  element.appendChild(lien);
  return element;
}

// Une ligne du journal : jour, couverture, titre, étoiles, avis, boutons
function creerLigneJournal(entree) {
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
    // Pas de question « Êtes-vous sûr ? » : on supprime tout de suite,
    // mais la notification propose « Annuler » pendant quelques secondes.
    enregistrerJournal(lireJournal().filter(e => e.id !== entree.id)); // on garde toutes les AUTRES entrées
    afficherPageJournal();
    notifier("Entrée supprimée : « " + entree.titre + " »", {
      texte: "Annuler",
      quandOnClique: function () {
        const entrees = lireJournal();
        if (!entrees.some(e => e.id === entree.id)) entrees.push(entree); // on la remet
        enregistrerJournal(entrees);
        afficherPageJournal();
        notifier("✓ Entrée restaurée");
      },
    });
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
    notifier("✓ Entrée modifiée");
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
  // La sauvegarde contient le journal, la liste « À voir / À lire », les épisodes vus, ton profil et tes amis
  const texte = JSON.stringify({
    application: "Oshi", version: 4,
    entrees: lireJournal(), aVoir: lireListe(), episodesVus: lireEpisodesVus(),
    profil: lireProfil(), amis: lireAmis(),
  }, null, 2);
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

  // Les épisodes vus (sauvegardes version 3) : on additionne avec ceux déjà cochés
  if (donnees && donnees.episodesVus && typeof donnees.episodesVus === "object") {
    const tous = lireEpisodesVus();
    for (const [cle, numeros] of Object.entries(donnees.episodesVus)) {
      if (!/^\d+$/.test(cle) || !Array.isArray(numeros)) continue;
      const valables = numeros.filter(n => Number.isInteger(n) && n >= 1 && n <= 10000);
      tous[cle] = [...new Set([...(tous[cle] || []), ...valables])].sort((a, b) => a - b);
    }
    localStorage.setItem(CLE_EPISODES, JSON.stringify(tous));
  }

  // Le profil et les amis (sauvegardes version 4)
  if (donnees && donnees.profil && !lireProfil()) {
    const pseudo = pseudoValide(donnees.profil.pseudo);
    if (pseudo && typeof donnees.profil.id === "string" && /^[a-z0-9]{4,30}$/.test(donnees.profil.id)) {
      localStorage.setItem(CLE_PROFIL, JSON.stringify({ id: donnees.profil.id, pseudo: pseudo }));
    }
  }
  if (donnees && Array.isArray(donnees.amis)) {
    const amis = lireAmis();
    for (const brut of donnees.amis) {
      const ami = profilValide(brut);
      if (!ami) continue;
      const deja = amis.findIndex(a => a.id === ami.id);
      if (deja === -1) amis.push(ami);
      else if (ami.date > amis[deja].date) amis[deja] = ami; // on garde le profil le plus récent
    }
    enregistrerAmis(amis);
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
    couverture: media.coverImage.extraLarge || media.coverImage.large,
    ajouteLe: new Date().toISOString(),
  });
  enregistrerListe(liste);
}

function retirerDeLaListe(mediaId) {
  enregistrerListe(lireListe().filter(element => element.mediaId !== mediaId));
}

// La pastille du menu « Ma liste » : le nombre de titres qu'elle contient
function mettreAJourPastille() {
  const pastille = document.getElementById("pastille-liste");
  const nombre = lireListe().length;
  pastille.hidden = nombre === 0;
  pastille.textContent = nombre > 99 ? "99+" : String(nombre);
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
  const bouton = creer("button", "bouton-liste bouton-icone");
  bouton.type = "button";

  // Met le texte et l'apparence du bouton en accord avec la liste
  bouton.mettreAJour = function () {
    const dedans = estDansLaListe(media.id);
    bouton.textContent = "";
    bouton.appendChild(creerIcone("signet"));
    bouton.append(dedans ? "Dans ta liste " + motListe(media.type) : motListe(media.type));
    bouton.classList.toggle("actif", dedans);
    // aria-pressed : indique aux lecteurs d'écran que c'est un bouton « enfoncé » ou non
    bouton.setAttribute("aria-pressed", dedans ? "true" : "false");
    bouton.title = dedans ? "Retirer de ta liste" : "Ajouter à ta liste " + motListe(media.type);
  };

  bouton.addEventListener("click", function () {
    if (estDansLaListe(media.id)) {
      retirerDeLaListe(media.id);
      notifier("Retiré de ta liste");
    } else {
      ajouterALaListe(media);
      notifier("Ajouté à ta liste " + motListe(media.type));
    }
    bouton.mettreAJour();
    rafraichirCartes();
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
    vide.appendChild(creer("p", "vide-grand", "🔖"));
    vide.appendChild(creer("p", "", "Ta liste est vide. Clique sur le signet d'une couverture, ou sur « À voir » / « À lire » dans une fiche, pour y ajouter un titre."));
    const lien = creer("a", "bouton-principal", "Découvrir des titres");
    lien.href = "#/";
    vide.appendChild(lien);
    page.appendChild(vide);
    return;
  }

  // Le filtre Tout / Animés / Mangas
  page.appendChild(creerPilules("filtre-liste",
    [["TOUT", "Tout"], ["ANIME", "Animés"], ["MANGA", "Mangas"]],
    filtreListe, function (valeur) { filtreListe = valeur; afficherPageListe(); }, "choix-filtre"));

  // Le plus récemment ajouté en premier
  const elements = toute
    .filter(e => filtreListe === "TOUT" || e.type === filtreListe)
    .sort((a, b) => b.ajouteLe.localeCompare(a.ajouteLe));

  if (elements.length === 0) {
    page.appendChild(creer("p", "message", "Rien dans cette catégorie."));
    return;
  }

  // Les mêmes cartes que sur l'accueil : le signet rose permet de retirer un titre
  page.appendChild(creer("p", "astuce-liste", "Clique sur le signet d'une couverture pour retirer le titre de ta liste."));
  const grille = creer("div", "grille grille-liste");
  for (const element of elements) {
    grille.appendChild(creerCarte(commeUnMedia(element), "Ajouté le " + dateLisible(element.ajouteLe.slice(0, 10))));
  }
  page.appendChild(grille);
}


// ============================================================
// 10. LES STATISTIQUES DU JOURNAL
// ============================================================
// Tout est calculé à partir de ton journal (partie 7). Seuls les genres
// demandent un appel à AniList, car le journal ne les garde pas.
//
// Les graphiques sont faits en simple HTML + CSS : chaque barre est un <div>
// dont la hauteur (ou la largeur) est un pourcentage de la plus grande valeur.
// Couleurs (définies dans style.css) : rose = animés, violet = mangas,
// vert d'eau = les graphiques à une seule série (notes, genres).

const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

// « 1 entrée », « 2 entrées » : accorde un mot avec un nombre
function accorder(nombre, singulier, pluriel) {
  return nombre + " " + (nombre > 1 ? pluriel : singulier);
}

// Choisit une jolie valeur maximale pour l'axe et l'écart entre les graduations.
// Ex. : pour un maximum de 7 → axe de 0 à 8, graduations tous les 2.
function grillePourMaximum(maximum) {
  if (maximum <= 0) return { haut: 1, pas: 1 };
  const brut = maximum / 3;                              // environ 3 graduations
  const puissance = Math.pow(10, Math.floor(Math.log10(brut)));
  const pas = Math.max(1, [1, 2, 5, 10].map(m => m * puissance).find(p => p >= brut));
  return { haut: Math.ceil(maximum / pas) * pas, pas: pas };
}

// --- L'infobulle (une seule pour toute la page) ------------------------------
// Elle apparaît au survol ou quand on arrive sur une barre avec la touche Tab.
// « lignes » : [{ valeur: "3", nom: "Animés", couleur: "var(--serie-anime)" }, …]
let infobulle = null;

function montrerInfobulle(element, titre, lignes, evenement) {
  if (!infobulle) {
    infobulle = creer("div", "infobulle");
    infobulle.setAttribute("role", "tooltip");
    document.body.appendChild(infobulle);
  }
  infobulle.innerHTML = "";
  infobulle.appendChild(creer("p", "infobulle-titre", titre));
  for (const ligne of lignes) {
    const rangee = creer("p", "infobulle-ligne");
    if (ligne.couleur) {
      const trait = creer("span", "infobulle-trait"); // petit trait de la couleur de la série
      trait.style.background = ligne.couleur;
      rangee.appendChild(trait);
    }
    rangee.appendChild(creer("strong", "", ligne.valeur)); // la valeur d'abord, en gras
    rangee.appendChild(creer("span", "infobulle-nom", ligne.nom));
    infobulle.appendChild(rangee);
  }
  infobulle.hidden = false;

  // Position : près de la souris, ou au-dessus de la barre si on navigue au clavier
  const cadre = element.getBoundingClientRect();
  let x = evenement && evenement.clientX !== undefined ? evenement.clientX : cadre.left + cadre.width / 2;
  let y = evenement && evenement.clientY !== undefined ? evenement.clientY : cadre.top;
  const largeur = infobulle.offsetWidth;
  x = Math.min(Math.max(8, x - largeur / 2), window.innerWidth - largeur - 8); // reste dans l'écran
  infobulle.style.left = x + "px";
  infobulle.style.top = Math.max(8, y - infobulle.offsetHeight - 12) + "px";
}

function cacherInfobulle() {
  if (infobulle) infobulle.hidden = true;
}

// Branche l'infobulle sur un élément (souris ET clavier)
function brancherInfobulle(element, titre, lignes) {
  element.tabIndex = 0;
  element.setAttribute("aria-label", titre + " : " + lignes.map(l => l.valeur + " " + l.nom).join(", "));
  element.addEventListener("pointermove", e => montrerInfobulle(element, titre, lignes, e));
  element.addEventListener("pointerleave", cacherInfobulle);
  element.addEventListener("focus", () => montrerInfobulle(element, titre, lignes));
  element.addEventListener("blur", cacherInfobulle);
}

// --- Le tableau « Voir les données » sous chaque graphique -------------------
// <details> est un bloc repliable natif du navigateur : rien à programmer pour l'ouvrir.
function creerTableauDonnees(entetes, rangees) {
  const details = creer("details", "donnees");
  details.appendChild(creer("summary", "", "Voir les données"));
  const tableau = document.createElement("table");
  const ligneEntete = document.createElement("tr");
  for (const entete of entetes) ligneEntete.appendChild(creer("th", "", entete));
  tableau.appendChild(ligneEntete);
  for (const rangee of rangees) {
    const ligne = document.createElement("tr");
    for (const cellule of rangee) ligne.appendChild(creer("td", "", String(cellule)));
    tableau.appendChild(ligne);
  }
  details.appendChild(tableau);
  return details;
}

// --- Graphique en colonnes (une ou plusieurs séries empilées) ----------------
// categories : les étiquettes sous les colonnes, ex. ["½", "1", …]
// series     : [{ nom, couleur, valeurs: [nombre par catégorie] }]
// titres     : le titre complet de chaque colonne pour l'infobulle (facultatif)
function creerColonnes(categories, series, titres) {
  const totaux = categories.map((_, i) => series.reduce((somme, serie) => somme + serie.valeurs[i], 0));
  const { haut, pas } = grillePourMaximum(Math.max(...totaux));
  const plusHaute = totaux.indexOf(Math.max(...totaux));

  const graphique = creer("div", "graphique-colonnes");
  const zone = creer("div", "zone-trace");

  // Les lignes de graduation horizontales, avec leur nombre à gauche
  for (let valeur = 0; valeur <= haut; valeur += pas) {
    const ligne = creer("div", valeur === 0 ? "ligne-grille base" : "ligne-grille");
    ligne.style.bottom = (valeur / haut * 100) + "%";
    ligne.appendChild(creer("span", "graduation", String(valeur)));
    zone.appendChild(ligne);
  }

  const colonnes = creer("div", "colonnes");
  categories.forEach(function (categorie, i) {
    const colonne = creer("div", "colonne");
    const pile = creer("div", "pile");
    pile.style.height = (totaux[i] / haut * 100) + "%";
    // Les morceaux de la pile, de bas en haut (proportionnels à chaque série)
    for (const serie of series) {
      if (!serie.valeurs[i]) continue;
      const morceau = creer("div", "morceau");
      morceau.style.flexGrow = serie.valeurs[i];
      morceau.style.background = serie.couleur;
      pile.appendChild(morceau);
    }
    // On n'écrit le nombre qu'au-dessus de la colonne la plus haute (les autres : infobulle et tableau)
    if (i === plusHaute && totaux[i] > 0) pile.appendChild(creer("span", "valeur-colonne", String(totaux[i])));
    colonne.appendChild(pile);

    const titre = titres ? titres[i] : categorie;
    const lignes = series.map(serie => ({ valeur: String(serie.valeurs[i]), nom: serie.nom, couleur: series.length > 1 ? serie.couleur : null }));
    brancherInfobulle(colonne, titre, lignes);
    colonnes.appendChild(colonne);
  });
  zone.appendChild(colonnes);
  graphique.appendChild(zone);

  // Les étiquettes sous les colonnes
  const axe = creer("div", "axe-categories");
  for (const categorie of categories) axe.appendChild(creer("span", "", categorie));
  graphique.appendChild(axe);
  return graphique;
}

// La légende (seulement quand il y a plusieurs séries) : un carré de couleur + le nom
function creerLegende(series) {
  const legende = creer("div", "legende");
  for (const serie of series) {
    const element = creer("span", "legende-element");
    const carre = creer("span", "legende-carre");
    carre.style.background = serie.couleur;
    element.appendChild(carre);
    element.append(serie.nom);
    legende.appendChild(element);
  }
  return legende;
}

// Une « carte » de graphique : titre, sous-titre, contenu
function creerCarteStats(titre, sousTitre) {
  const carte = creer("section", "carte-stats");
  carte.appendChild(creer("h2", "", titre));
  if (sousTitre) carte.appendChild(creer("p", "sous-titre", sousTitre));
  return carte;
}

// --- La page ------------------------------------------------------------------
function afficherPageStats() {
  const page = document.getElementById("page-stats");
  page.innerHTML = "";
  cacherInfobulle();

  const entrees = lireJournal();

  const entete = creer("div", "journal-entete");
  const blocTitre = creer("div");
  blocTitre.appendChild(creer("h1", "journal-titre", "Mes statistiques"));
  blocTitre.appendChild(creer("p", "journal-stats", "Calculées sur tout ton journal"));
  entete.appendChild(blocTitre);
  const retour = creer("a", "bouton-texte", "← Mon journal");
  retour.href = "#/journal";
  entete.appendChild(retour);
  page.appendChild(entete);

  if (entrees.length === 0) {
    const vide = creer("div", "journal-vide");
    vide.appendChild(creer("p", "", "Pas encore de statistiques : note un premier titre pour commencer ton journal."));
    const lien = creer("a", "bouton-principal", "Rechercher un titre");
    lien.href = "#/";
    vide.appendChild(lien);
    page.appendChild(vide);
    return;
  }

  // ---- 1) Les chiffres clés
  const notees = entrees.filter(e => e.note);
  const titresDifferents = new Set(entrees.map(e => e.mediaId)).size;
  const anneeEnCours = String(new Date().getFullYear());
  const cetteAnnee = entrees.filter(e => e.date.startsWith(anneeEnCours)).length;
  const moyenne = notees.length ? notees.reduce((somme, e) => somme + e.note, 0) / notees.length : null;
  const nbAnimes = entrees.filter(e => e.type === "ANIME").length;
  const nbMangas = entrees.length - nbAnimes;

  const tuiles = creer("div", "tuiles");
  const ajouterTuile = function (etiquette, valeur, detail) {
    const tuile = creer("div", "tuile");
    tuile.appendChild(creer("p", "tuile-etiquette", etiquette));
    tuile.appendChild(creer("p", "tuile-valeur", valeur));
    if (detail) tuile.appendChild(detail);
    tuiles.appendChild(tuile);
    return tuile;
  };
  ajouterTuile("Entrées", String(entrees.length));
  ajouterTuile("Titres différents", String(titresDifferents));
  ajouterTuile("Note moyenne", moyenne ? noteEnChiffres(Math.round(moyenne * 10) / 10) + " / 5" : "—",
    creer("p", "tuile-detail", accorder(notees.length, "entrée notée", "entrées notées")));
  ajouterTuile("En " + anneeEnCours, String(cetteAnnee),
    creer("p", "tuile-detail", cetteAnnee > 1 ? "entrées cette année" : "entrée cette année"));

  // Tuile animés / mangas : une fine barre en deux parties + la légende chiffrée
  const repartition = creer("div", "barre-repartition");
  for (const [nombre, couleur, nom] of [[nbAnimes, "var(--serie-anime)", "Animés"], [nbMangas, "var(--serie-manga)", "Mangas"]]) {
    if (!nombre) continue;
    const part = creer("span", "part");
    part.style.flexGrow = nombre;
    part.style.background = couleur;
    part.title = nom + " : " + nombre;
    repartition.appendChild(part);
  }
  const detailRepartition = creer("div");
  detailRepartition.appendChild(repartition);
  const legendeRepartition = creerLegende([
    { nom: "Animés " + nbAnimes, couleur: "var(--serie-anime)" },
    { nom: "Mangas " + nbMangas, couleur: "var(--serie-manga)" },
  ]);
  detailRepartition.appendChild(legendeRepartition);
  ajouterTuile("Animés / mangas", Math.round(nbAnimes / entrees.length * 100) + " % d'animés", detailRepartition)
    .classList.add("tuile-large");
  page.appendChild(tuiles);

  const grille = creer("div", "grille-stats");
  page.appendChild(grille);

  // ---- 2) Répartition des notes (de ½ à 5)
  const carteNotes = creerCarteStats("Répartition de tes notes",
    notees.length ? "Combien de fois tu as donné chaque note" : null);
  if (notees.length) {
    const valeursNotes = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
    const etiquettes = valeursNotes.map(n => n === 0.5 ? "½" : Math.floor(n) + (n % 1 ? "½" : ""));
    const comptes = valeursNotes.map(n => notees.filter(e => e.note === n).length);
    carteNotes.appendChild(creerColonnes(etiquettes,
      [{ nom: "entrées", couleur: "var(--serie-unique)", valeurs: comptes }],
      valeursNotes.map(n => noteEnChiffres(n) + " / 5")));
    carteNotes.appendChild(creerTableauDonnees(["Note", "Entrées"],
      valeursNotes.map((n, i) => [noteEnChiffres(n) + " / 5", comptes[i]])));
  } else {
    carteNotes.appendChild(creer("p", "message-petit", "Aucune entrée notée pour l'instant."));
  }
  grille.appendChild(carteNotes);

  // ---- 3) Activité des 12 derniers mois, animés et mangas empilés
  const carteActivite = creerCarteStats("Activité sur 12 mois", "Entrées ajoutées à ton journal, par mois");
  const aujourdhui = new Date();
  const mois = [];
  for (let decalage = 11; decalage >= 0; decalage--) {
    const date = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth() - decalage, 1);
    mois.push({ cle: date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0"),
                nom: NOMS_MOIS[date.getMonth()], annee: date.getFullYear() });
  }
  const parMois = type => mois.map(m => entrees.filter(e => e.type === type && e.date.startsWith(m.cle)).length);
  const seriesActivite = [
    { nom: "Animés", couleur: "var(--serie-anime)", valeurs: parMois("ANIME") },
    { nom: "Mangas", couleur: "var(--serie-manga)", valeurs: parMois("MANGA") },
  ];
  carteActivite.appendChild(creerLegende(seriesActivite));
  carteActivite.appendChild(creerColonnes(
    mois.map(m => m.nom.slice(0, 1).toUpperCase()),          // J, F, M… sous les colonnes
    seriesActivite,
    mois.map(m => m.nom.charAt(0).toUpperCase() + m.nom.slice(1) + " " + m.annee)));
  carteActivite.appendChild(creerTableauDonnees(["Mois", "Animés", "Mangas"],
    mois.map((m, i) => [m.nom + " " + m.annee, seriesActivite[0].valeurs[i], seriesActivite[1].valeurs[i]])));
  grille.appendChild(carteActivite);

  // ---- 4) Genres préférés (chargés depuis AniList)
  const carteGenres = creerCarteStats("Tes genres préférés", "Nombre de titres différents de ton journal, par genre");
  const attente = creer("p", "message-petit", "Chargement des genres…");
  carteGenres.appendChild(attente);
  grille.appendChild(carteGenres);
  afficherGenres(carteGenres, attente, entrees);

  // ---- 5) Les mieux notés (la meilleure note de chaque titre)
  const carteTop = creerCarteStats("Tes mieux notés");
  const meilleures = new Map(); // mediaId → l'entrée avec la meilleure note
  for (const entree of notees) {
    const actuelle = meilleures.get(entree.mediaId);
    if (!actuelle || entree.note > actuelle.note || (entree.note === actuelle.note && entree.date > actuelle.date)) {
      meilleures.set(entree.mediaId, entree);
    }
  }
  const top = [...meilleures.values()]
    .sort((a, b) => b.note - a.note || b.date.localeCompare(a.date))
    .slice(0, 5);
  if (top.length) {
    const liste = creer("ol", "liste-top");
    for (const entree of top) {
      const ligne = creer("li");
      const lien = creer("a", "top-lien");
      lien.href = "#/" + entree.type.toLowerCase() + "/" + entree.mediaId;
      if (entree.couverture) {
        const image = document.createElement("img");
        image.src = entree.couverture;
        image.alt = "";
        image.loading = "lazy";
        lien.appendChild(image);
      }
      const texte = creer("span", "top-texte");
      const nom = creer("span", "journal-nom", entree.titre);
      // Le type, pour distinguer l'animé et le manga d'une même série
      nom.appendChild(creer("span", "journal-type", entree.type === "ANIME" ? "Animé" : "Manga"));
      texte.appendChild(nom);
      texte.appendChild(creer("span", "historique-etoiles", etoilesEnTexte(entree.note)));
      lien.appendChild(texte);
      ligne.appendChild(lien);
      liste.appendChild(ligne);
    }
    carteTop.appendChild(liste);
  } else {
    carteTop.appendChild(creer("p", "message-petit", "Note un titre pour le voir apparaître ici."));
  }
  grille.appendChild(carteTop);
}

// Les genres : on demande à AniList les genres de chaque titre du journal
// (50 titres maximum par requête), puis on compte.
const REQUETE_GENRES = `
  query ($ids: [Int]) {
    Page(perPage: 50) {
      media(id_in: $ids) { id genres }
    }
  }
`;

async function afficherGenres(carte, attente, entrees) {
  const ids = [...new Set(entrees.map(e => e.mediaId))];
  const genresParTitre = new Map();
  try {
    for (let debut = 0; debut < ids.length; debut += 50) {
      const donnees = await appelerAniList(REQUETE_GENRES, { ids: ids.slice(debut, debut + 50) });
      for (const media of donnees.Page.media) genresParTitre.set(media.id, media.genres);
    }
  } catch (erreur) {
    console.warn("Genres indisponibles :", erreur);
    if (carte.isConnected) attente.textContent = "Impossible de charger les genres depuis AniList pour l'instant.";
    return;
  }
  if (!carte.isConnected) return; // on a quitté la page entre-temps
  attente.remove();

  // Pour chaque genre : combien de titres différents, et leur note moyenne
  const parGenre = new Map(); // genre → { titres: Set, notes: [] }
  for (const id of ids) {
    for (const genre of genresParTitre.get(id) || []) {
      if (!parGenre.has(genre)) parGenre.set(genre, { titres: new Set(), notes: [] });
      parGenre.get(genre).titres.add(id);
    }
  }
  for (const entree of entrees) {
    if (!entree.note) continue;
    for (const genre of genresParTitre.get(entree.mediaId) || []) parGenre.get(genre).notes.push(entree.note);
  }
  const classement = [...parGenre.entries()]
    .map(([genre, infos]) => ({
      nom: traduire(GENRES, genre),
      titres: infos.titres.size,
      moyenne: infos.notes.length ? infos.notes.reduce((a, b) => a + b, 0) / infos.notes.length : null,
    }))
    .sort((a, b) => b.titres - a.titres || (b.moyenne || 0) - (a.moyenne || 0))
    .slice(0, 8);

  if (classement.length === 0) {
    carte.appendChild(creer("p", "message-petit", "AniList ne donne pas de genre pour ces titres."));
    return;
  }

  // Barres horizontales, de la plus longue à la plus courte, nombre au bout de chaque barre
  const maximum = classement[0].titres;
  const liste = creer("div", "barres");
  for (const genre of classement) {
    const ligne = creer("div", "barre-ligne");
    ligne.appendChild(creer("span", "barre-nom", genre.nom));
    const piste = creer("span", "barre-piste");
    const barre = creer("span", "barre-genre");
    barre.style.width = (genre.titres / maximum * 100) + "%";
    piste.appendChild(barre);
    piste.appendChild(creer("span", "barre-valeur", String(genre.titres)));
    ligne.appendChild(piste);
    const lignesInfobulle = [{ valeur: String(genre.titres), nom: genre.titres > 1 ? "titres" : "titre" }];
    if (genre.moyenne) lignesInfobulle.push({ valeur: noteEnChiffres(Math.round(genre.moyenne * 10) / 10) + " / 5", nom: "note moyenne" });
    brancherInfobulle(ligne, genre.nom, lignesInfobulle);
    liste.appendChild(ligne);
  }
  carte.appendChild(liste);
  carte.appendChild(creerTableauDonnees(["Genre", "Titres", "Note moyenne"],
    classement.map(g => [g.nom, g.titres, g.moyenne ? noteEnChiffres(Math.round(g.moyenne * 10) / 10) : "—"])));
}


// ============================================================
// 11. LES AMIS : PROFIL À PARTAGER, COMPARAISON, CLASSEMENT
// ============================================================
// Il n'y a pas de serveur : pour se comparer, chacun partage un LIEN.
// Ce lien contient un petit résumé de son journal (titres, notes, épisodes vus),
// compressé et écrit dans l'adresse après le « # ». Ouvrir le lien d'un ami
// ajoute ce résumé à TA liste d'amis, dans ton navigateur.
// Le résumé ne contient ni tes avis écrits, ni ta liste « À voir / À lire ».

const CLE_PROFIL = "oshi-profil"; // { id, pseudo }
const CLE_AMIS = "oshi-amis";     // [ { id, pseudo, date, titres: [[numéro, type, note, année]…], episodes } ]

function lireProfil() {
  try {
    const profil = JSON.parse(localStorage.getItem(CLE_PROFIL));
    return profil && typeof profil.pseudo === "string" && typeof profil.id === "string" ? profil : null;
  } catch (erreur) {
    return null;
  }
}

function enregistrerProfil(pseudo) {
  const ancien = lireProfil();
  const profil = { id: ancien ? ancien.id : nouvelIdentifiant(), pseudo: pseudo };
  localStorage.setItem(CLE_PROFIL, JSON.stringify(profil));
  return profil;
}

function lireAmis() {
  try {
    const amis = JSON.parse(localStorage.getItem(CLE_AMIS));
    return Array.isArray(amis) ? amis.map(profilValide).filter(Boolean) : [];
  } catch (erreur) {
    return [];
  }
}

function enregistrerAmis(amis) {
  localStorage.setItem(CLE_AMIS, JSON.stringify(amis));
}

// Un pseudo valable : 2 à 20 caractères, sans espaces au début ni à la fin
function pseudoValide(texte) {
  const pseudo = String(texte || "").trim().replace(/\s+/g, " ");
  return pseudo.length >= 2 && pseudo.length <= 20 ? pseudo : null;
}

// Vérifie un résumé de profil venu d'un lien ou d'un fichier (il a pu être modifié à la main !)
// et n'en garde que les champs connus. Renvoie null s'il n'est pas valable.
function profilValide(brut) {
  if (!brut || typeof brut !== "object") return null;
  const pseudo = pseudoValide(brut.pseudo);
  const id = typeof brut.id === "string" && /^[a-z0-9]{4,30}$/.test(brut.id) ? brut.id : null;
  const date = typeof brut.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(brut.date) ? brut.date : null;
  if (!pseudo || !id || !date || !Array.isArray(brut.titres)) return null;
  const titres = [];
  const vus = new Set();
  for (const t of brut.titres.slice(0, 5000)) {
    if (!Array.isArray(t)) continue;
    const [numero, type, note, annee] = t.map(Number);
    if (!Number.isInteger(numero) || numero <= 0 || vus.has(numero)) continue;
    if (type !== 0 && type !== 1) continue;
    vus.add(numero);
    titres.push([
      numero, type,
      Number.isInteger(note) && note >= 1 && note <= 10 ? note : 0, // la note × 2 (0 = pas de note)
      Number.isInteger(annee) && annee >= 1900 && annee <= 3000 ? annee : 0,
    ]);
  }
  const episodes = Number(brut.episodes);
  return {
    id: id, pseudo: pseudo, date: date, titres: titres,
    episodes: Number.isInteger(episodes) && episodes >= 0 && episodes <= 1000000 ? episodes : 0,
  };
}

// Mon résumé, fabriqué à partir de mon journal : une ligne par titre (la note la plus récente)
function monResume() {
  const profil = lireProfil();
  const titres = [];
  const vus = new Set();
  for (const entree of trierEntrees([...lireJournal()])) { // les plus récentes d'abord
    if (vus.has(entree.mediaId)) continue;
    vus.add(entree.mediaId);
    titres.push([entree.mediaId, entree.type === "ANIME" ? 0 : 1,
      entree.note ? entree.note * 2 : 0, Number(entree.date.slice(0, 4))]);
  }
  const episodes = Object.values(lireEpisodesVus()).reduce((somme, numeros) => somme + numeros.length, 0);
  return {
    id: profil ? profil.id : "moi", pseudo: profil ? profil.pseudo : "Toi",
    date: dateDuJour(), titres: titres, episodes: episodes,
  };
}

// --- Le lien de profil : le résumé compressé, écrit en lettres « sûres » pour une adresse ---
// (CompressionStream rétrécit le texte, comme un fichier .zip ; base64url le rend lisible)
async function transformer(octets, flux) {
  const reponse = new Response(new Blob([octets]).stream().pipeThrough(flux));
  return new Uint8Array(await reponse.arrayBuffer());
}

function versBase64(octets) {
  let texte = "";
  for (const octet of octets) texte += String.fromCharCode(octet);
  return btoa(texte).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function depuisBase64(texte) {
  const brut = atob(texte.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(brut, lettre => lettre.charCodeAt(0));
}

// Pour un lien plus court : les titres sont rangés par numéro, et on n'écrit que
// l'ÉCART avec le numéro précédent (154587, 154600 → 154587, 13), le type et la note
// réunis dans un seul nombre, et l'année moins 1900. Tout est mis à la suite.
function versCompact(resume) {
  const tries = [...resume.titres].sort((a, b) => a[0] - b[0]);
  const suite = [];
  let precedent = 0;
  for (const [numero, type, note, annee] of tries) {
    suite.push(numero - precedent, type * 11 + note, annee ? annee - 1900 : 0);
    precedent = numero;
  }
  return { i: resume.id, p: resume.pseudo, d: resume.date, e: resume.episodes, t: suite };
}

function depuisCompact(compact) {
  const titres = [];
  const suite = Array.isArray(compact.t) ? compact.t.slice(0, 15000) : [];
  let numero = 0;
  for (let k = 0; k + 2 < suite.length; k += 3) {
    numero += Number(suite[k]);
    const typeEtNote = Number(suite[k + 1]);
    const annee = Number(suite[k + 2]);
    titres.push([numero, Math.floor(typeEtNote / 11), typeEtNote % 11, annee ? annee + 1900 : 0]);
  }
  return { id: compact.i, pseudo: compact.p, date: compact.d, episodes: compact.e, titres: titres };
}

async function encoderProfil(resume) {
  const json = new TextEncoder().encode(JSON.stringify(versCompact(resume)));
  if (typeof CompressionStream === "function") {
    return "c" + versBase64(await transformer(json, new CompressionStream("deflate-raw")));
  }
  return "p" + versBase64(json); // vieux navigateur : sans compression
}

async function decoderProfil(code) {
  let octets = depuisBase64(code.slice(1));
  if (code[0] === "c") octets = await transformer(octets, new DecompressionStream("deflate-raw"));
  else if (code[0] !== "p") throw new Error("Lien inconnu");
  return profilValide(depuisCompact(JSON.parse(new TextDecoder().decode(octets))));
}

async function monLien() {
  return location.href.split("#")[0] + "#/ami/" + await encoderProfil(monResume());
}

// Copie un texte (le presse-papiers moderne, sinon l'ancienne méthode)
async function copier(texte) {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch (erreur) {
    const zone = creer("textarea");
    zone.value = texte;
    document.body.appendChild(zone);
    zone.select();
    const reussi = document.execCommand("copy");
    zone.remove();
    return reussi;
  }
}

// --- Les calculs : classement et compatibilité ---------------------------------
const CRITERES = [
  ["titres", "Titres", r => r.titres.length, v => accorder(v, "titre", "titres")],
  ["animes", "Animés", r => r.titres.filter(t => t[1] === 0).length, v => accorder(v, "animé", "animés")],
  ["mangas", "Mangas", r => r.titres.filter(t => t[1] === 1).length, v => accorder(v, "manga", "mangas")],
  ["episodes", "Épisodes vus", r => r.episodes, v => accorder(v, "épisode", "épisodes")],
  ["annee", "Cette année", r => r.titres.filter(t => t[3] === new Date().getFullYear()).length, v => accorder(v, "titre", "titres")],
  ["moyenne", "Note moyenne", r => {
    const notes = r.titres.filter(t => t[2]).map(t => t[2] / 2);
    return notes.length ? notes.reduce((a, b) => a + b, 0) / notes.length : 0;
  }, v => v ? "★ " + noteEnChiffres(Math.round(v * 10) / 10) : "Aucune note"],
];

// La compatibilité : plus vos notes sur les titres en commun sont proches, plus elle est haute.
// 0 étoile d'écart en moyenne = 100 % ; 4 étoiles d'écart = 0 %.
function compatibilite(a, b) {
  const notesA = new Map(a.titres.filter(t => t[2]).map(t => [t[0], t[2] / 2]));
  const ecarts = b.titres.filter(t => t[2] && notesA.has(t[0])).map(t => Math.abs(notesA.get(t[0]) - t[2] / 2));
  if (ecarts.length < 3) return null; // pas assez de titres notés en commun pour se prononcer
  const moyenne = ecarts.reduce((x, y) => x + y, 0) / ecarts.length;
  return Math.max(0, Math.round(100 * (1 - moyenne / 4)));
}

// --- La page « Amis » ---------------------------------------------------------------
let critereClassement = "titres";

function afficherPageAmis() {
  const page = document.getElementById("page-amis");
  page.innerHTML = "";
  const profil = lireProfil();
  const amis = lireAmis();

  const entete = creer("div", "journal-entete");
  const blocTitre = creer("div");
  blocTitre.appendChild(creer("h1", "journal-titre", "Mes amis"));
  blocTitre.appendChild(creer("p", "journal-stats", amis.length
    ? accorder(amis.length, "ami", "amis") + " · compare vos journaux et grimpe dans le classement"
    : "Compare ton journal avec celui de tes amis"));
  entete.appendChild(blocTitre);
  page.appendChild(entete);

  page.appendChild(creerCarteProfil(profil));
  page.appendChild(creerAjoutAmi());

  if (amis.length === 0) {
    const vide = creer("div", "amis-vide");
    vide.appendChild(creer("p", "", "Tu n'as pas encore d'amis ici."));
    vide.appendChild(creer("p", "message-petit",
      "1. Envoie ton lien à un ami. 2. Il l'ouvre, puis t'envoie le sien. 3. Ouvre son lien : vous voilà comparés et classés !"));
    page.appendChild(vide);
    return;
  }

  page.appendChild(creerClassement(amis));

  // La liste des amis
  const moi = monResume();
  page.appendChild(creer("h2", "titre-section-amis", "Tes amis"));
  const liste = creer("ul", "liste-amis");
  for (const ami of [...amis].sort((a, b) => a.pseudo.localeCompare(b.pseudo, "fr"))) {
    const element = creer("li", "ami");
    element.appendChild(creerAvatar(ami.pseudo));
    const texte = creer("div", "ami-texte");
    texte.appendChild(creer("strong", "ami-pseudo", ami.pseudo));
    const compat = compatibilite(moi, ami);
    texte.appendChild(creer("span", "ami-details",
      accorder(ami.titres.length, "titre", "titres") + " · " +
      (compat === null ? "compatibilité à découvrir" : compat + " % compatibles") +
      " · profil du " + dateLisible(ami.date)));
    element.appendChild(texte);
    const comparer = creer("a", "bouton-liste", "Comparer");
    comparer.href = "#/amis/" + ami.id;
    element.appendChild(comparer);
    const retirer = creer("button", "bouton-texte danger", "Retirer");
    retirer.type = "button";
    retirer.addEventListener("click", function () {
      const avant = lireAmis();
      enregistrerAmis(avant.filter(a => a.id !== ami.id));
      afficherPageAmis();
      notifier(ami.pseudo + " retiré de tes amis", {
        texte: "Annuler",
        quandOnClique: function () { enregistrerAmis(avant); afficherPageAmis(); },
      });
    });
    element.appendChild(retirer);
    liste.appendChild(element);
  }
  page.appendChild(liste);
}

// « de Bob », mais « d'Alice » (devant une voyelle, on élide)
function dePseudo(pseudo) {
  return (/^[aeiouyhàâäéèêëîïôöûü]/i.test(pseudo) ? "d'" : "de ") + pseudo;
}

// Un rond de couleur avec l'initiale du pseudo (la couleur dépend du pseudo)
function creerAvatar(pseudo) {
  let teinte = 0;
  for (const lettre of pseudo) teinte = (teinte * 31 + lettre.charCodeAt(0)) % 360;
  const avatar = creer("span", "avatar", pseudo.charAt(0).toUpperCase());
  avatar.style.background = "hsl(" + teinte + " 65% 55%)";
  avatar.setAttribute("aria-hidden", "true");
  return avatar;
}

// L'encadré « Ton profil » : choisir son pseudo, puis copier ou partager son lien
function creerCarteProfil(profil) {
  const carte = creer("section", "carte-amis");
  if (!profil) {
    carte.appendChild(creer("h2", "", "Crée ton profil"));
    carte.appendChild(creer("p", "message-petit", "Choisis un pseudo : c'est le nom que verront tes amis."));
    carte.appendChild(creerFormulairePseudo(""));
    return carte;
  }

  const ligne = creer("div", "profil-ligne");
  ligne.appendChild(creerAvatar(profil.pseudo));
  const texte = creer("div");
  texte.appendChild(creer("h2", "", profil.pseudo));
  const resume = monResume();
  texte.appendChild(creer("p", "message-petit", accorder(resume.titres.length, "titre", "titres") + " dans ton profil"));
  ligne.appendChild(texte);
  const modifier = creer("button", "bouton-texte", "Modifier");
  modifier.title = "Changer de pseudo";
  modifier.type = "button";
  modifier.addEventListener("click", function () {
    carte.replaceChildren(creer("h2", "", "Ton pseudo"), creerFormulairePseudo(profil.pseudo));
    carte.querySelector("input").focus();
  });
  ligne.appendChild(modifier);
  carte.appendChild(ligne);

  const boutons = creer("div", "profil-boutons");
  const copierLien = creer("button", "bouton-principal bouton-icone", "Copier mon lien");
  copierLien.type = "button";
  copierLien.addEventListener("click", async function () {
    const reussi = await copier(await monLien());
    notifier(reussi ? "✓ Lien copié : colle-le dans un message à tes amis" : "Impossible de copier le lien");
  });
  boutons.appendChild(copierLien);
  // Sur téléphone : le menu de partage du système (Messages, WhatsApp, Discord…)
  if (navigator.share) {
    const partager = creer("button", "bouton-liste", "Partager…");
    partager.type = "button";
    partager.addEventListener("click", async function () {
      try {
        await navigator.share({ title: "Mon profil Oshi", text: "Compare tes animés avec les miens sur Oshi !", url: await monLien() });
      } catch (erreur) { /* partage annulé : rien à faire */ }
    });
    boutons.appendChild(partager);
  }
  carte.appendChild(boutons);
  carte.appendChild(creer("p", "note-langue",
    "Ton lien contient tes titres et tes notes (pas tes avis écrits) : toute personne qui l'a peut les voir. " +
    "Tu as noté de nouveaux titres ? Renvoie ton lien pour que tes amis les voient."));
  return carte;
}

function creerFormulairePseudo(valeur) {
  const formulaire = creer("form", "formulaire-pseudo");
  const champ = creer("input", "champ-filtre");
  champ.type = "text";
  champ.maxLength = 20;
  champ.value = valeur;
  champ.placeholder = "Ton pseudo";
  champ.setAttribute("aria-label", "Ton pseudo");
  champ.autocomplete = "nickname";
  const valider = creer("button", "bouton-principal", "Enregistrer");
  valider.type = "submit";
  formulaire.appendChild(champ);
  formulaire.appendChild(valider);
  formulaire.addEventListener("submit", function (evenement) {
    evenement.preventDefault();
    const pseudo = pseudoValide(champ.value);
    if (!pseudo) {
      notifier("Ton pseudo doit faire entre 2 et 20 caractères");
      champ.focus();
      return;
    }
    enregistrerProfil(pseudo);
    afficherPageAmis();
  });
  return formulaire;
}

// « Ajouter un ami » : coller le lien reçu (si on ne peut pas simplement cliquer dessus)
function creerAjoutAmi() {
  const carte = creer("section", "carte-amis");
  carte.appendChild(creer("h2", "", "Ajouter un ami"));
  carte.appendChild(creer("p", "message-petit", "Ouvre le lien que ton ami t'a envoyé, ou colle-le ici."));
  const formulaire = creer("form", "formulaire-pseudo");
  const champ = creer("input", "champ-filtre");
  champ.type = "url";
  champ.placeholder = "https://…#/ami/…";
  champ.setAttribute("aria-label", "Lien de profil de ton ami");
  const valider = creer("button", "bouton-liste", "Ajouter");
  valider.type = "submit";
  formulaire.appendChild(champ);
  formulaire.appendChild(valider);
  formulaire.addEventListener("submit", function (evenement) {
    evenement.preventDefault();
    const morceau = champ.value.match(/#\/ami\/([A-Za-z0-9_-]+)/);
    if (!morceau) {
      notifier("Ce n'est pas un lien de profil Oshi");
      return;
    }
    location.hash = "#/ami/" + morceau[1];
  });
  carte.appendChild(formulaire);
  return carte;
}

// Le classement : toi et tes amis, selon le critère choisi
function creerClassement(amis) {
  const section = creer("section", "classement");
  const entete = creer("div", "entete-rangee");
  entete.appendChild(creer("h2", "titre-rangee", "🏆 Classement"));
  section.appendChild(entete);

  const zone = creer("ol", "classement-liste");
  const pilules = creerPilules("critere-classement", CRITERES.map(c => [c[0], c[1]]), critereClassement, function (valeur) {
    critereClassement = valeur;
    dessiner();
  }, "choix-critere");
  section.appendChild(pilules);
  section.appendChild(zone);

  function dessiner() {
    const [, , calcul, affichage] = CRITERES.find(c => c[0] === critereClassement);
    const moi = monResume();
    const tous = [{ ...moi, moi: true }, ...amis].map(r => ({ resume: r, valeur: calcul(r) }));
    tous.sort((a, b) => b.valeur - a.valeur || (a.resume.moi ? -1 : 1));
    const maximum = Math.max(...tous.map(t => t.valeur), 0.0001);
    zone.innerHTML = "";
    let rang = 0, precedente = null;
    tous.forEach(function (ligne, index) {
      if (ligne.valeur !== precedente) rang = index + 1; // ex aequo : même rang
      precedente = ligne.valeur;
      const element = creer("li", "classement-ligne" + (ligne.resume.moi ? " moi" : ""));
      element.appendChild(creer("span", "classement-rang", ["🥇", "🥈", "🥉"][rang - 1] || String(rang)));
      element.appendChild(creerAvatar(ligne.resume.pseudo));
      const nom = ligne.resume.moi ? creer("span", "classement-nom", ligne.resume.pseudo + " (toi)")
        : creer("a", "classement-nom", ligne.resume.pseudo);
      if (!ligne.resume.moi) nom.href = "#/amis/" + ligne.resume.id;
      element.appendChild(nom);
      const barre = creer("span", "classement-barre");
      const remplie = creer("span", "classement-remplie");
      remplie.style.width = (ligne.valeur / maximum * 100) + "%";
      barre.appendChild(remplie);
      element.appendChild(barre);
      element.appendChild(creer("span", "classement-valeur", affichage(ligne.valeur)));
      zone.appendChild(element);
    });
  }
  dessiner();
  return section;
}

// --- Ouvrir le lien d'un ami : #/ami/… --------------------------------------------
async function afficherInvitation(code) {
  const page = document.getElementById("page-amis");
  page.innerHTML = "";
  let ami = null;
  try {
    ami = await decoderProfil(code);
  } catch (erreur) {
    console.warn(erreur);
  }
  if (!ami) {
    afficherMessage(page, "Ce lien de profil est abîmé ou incomplet. Demande à ton ami de te le renvoyer.");
    return;
  }
  const profil = lireProfil();
  const carte = creer("section", "carte-amis invitation");
  carte.appendChild(creerAvatar(ami.pseudo));
  if (profil && profil.id === ami.id) {
    carte.appendChild(creer("h1", "", "C'est ton propre lien !"));
    carte.appendChild(creer("p", "message-petit", "Envoie-le à tes amis : en l'ouvrant, ils pourront se comparer à toi."));
    const retour = creer("a", "bouton-principal", "Retour à mes amis");
    retour.href = "#/amis";
    carte.appendChild(retour);
    page.appendChild(carte);
    return;
  }
  const deja = lireAmis().find(a => a.id === ami.id);
  carte.appendChild(creer("h1", "", deja ? "Nouvelles " + dePseudo(ami.pseudo) : ami.pseudo + " t'invite à comparer vos journaux"));
  const animes = ami.titres.filter(t => t[1] === 0).length;
  carte.appendChild(creer("p", "message-petit",
    accorder(animes, "animé", "animés") + " · " + accorder(ami.titres.length - animes, "manga", "mangas") +
    " · " + accorder(ami.episodes, "épisode vu", "épisodes vus") + " · profil du " + dateLisible(ami.date)));
  const ajouter = creer("button", "bouton-principal", deja ? "Mettre à jour " + ami.pseudo : "Ajouter à mes amis");
  ajouter.type = "button";
  ajouter.addEventListener("click", function () {
    const amis = lireAmis().filter(a => a.id !== ami.id);
    amis.push(ami);
    enregistrerAmis(amis);
    notifier(deja ? "✓ Profil " + dePseudo(ami.pseudo) + " mis à jour" : "✓ " + ami.pseudo + " fait partie de tes amis");
    location.hash = "#/amis/" + ami.id;
  });
  carte.appendChild(ajouter);
  if (!profil) {
    carte.appendChild(creer("p", "note-langue",
      "Pour qu'il puisse aussi se comparer à toi, crée ton profil dans l'onglet Amis et envoie-lui ton lien."));
  }
  page.appendChild(carte);
}

// --- La comparaison avec un ami : #/amis/<id> ------------------------------------
async function afficherComparaison(id) {
  const page = document.getElementById("page-amis");
  page.innerHTML = "";
  const ami = lireAmis().find(a => a.id === id);
  if (!ami) {
    afficherMessage(page, "Cet ami n'est plus dans ta liste.");
    return;
  }
  const moi = monResume();
  const miens = new Map(moi.titres.map(t => [t[0], t]));
  const siens = new Map(ami.titres.map(t => [t[0], t]));
  const enCommun = ami.titres.filter(t => miens.has(t[0]));
  const seulementLui = ami.titres.filter(t => !miens.has(t[0]));
  const seulementMoi = moi.titres.filter(t => !siens.has(t[0]));
  const compat = compatibilite(moi, ami);

  // L'en-tête : toi ♥ ton ami, et votre compatibilité
  const retour = creer("a", "bouton-texte", "← Mes amis");
  retour.href = "#/amis";
  page.appendChild(retour);
  const entete = creer("section", "comparaison-entete");
  const duo = creer("div", "duo");
  duo.appendChild(creerAvatar(moi.pseudo));
  duo.appendChild(creer("span", "duo-coeur", "♥"));
  duo.appendChild(creerAvatar(ami.pseudo));
  entete.appendChild(duo);
  entete.appendChild(creer("h1", "journal-titre", "Toi et " + ami.pseudo));
  entete.appendChild(creer("p", "compatibilite", compat === null ? "?" : compat + " %"));
  entete.appendChild(creer("p", "message-petit", compat === null
    ? "Notez au moins 3 titres en commun pour connaître votre compatibilité."
    : compat >= 80 ? "Vous avez vraiment les mêmes goûts !"
      : compat >= 60 ? "Vos goûts se ressemblent beaucoup."
        : compat >= 40 ? "Quelques désaccords… de quoi débattre !" : "Vous ne voyez pas les choses pareil !"));
  const chiffres = creer("p", "message-petit");
  chiffres.textContent = accorder(enCommun.length, "titre en commun", "titres en commun") +
    " · profil " + dePseudo(ami.pseudo) + " du " + dateLisible(ami.date);
  entete.appendChild(chiffres);
  page.appendChild(entete);

  // Les titres de mon journal : je les connais déjà (titre et couverture)
  const monJournal = new Map();
  for (const entree of lireJournal()) monJournal.set(entree.mediaId, entree);

  // 1) Les titres en commun : vos deux notes côte à côte
  if (enCommun.length) {
    const section = creer("section", "bloc-commun");
    section.appendChild(creer("h2", "titre-rangee", "Vus tous les deux"));
    const liste = creer("ol", "liste-commun");
    const tries = [...enCommun].sort((a, b) => (b[2] + miens.get(b[0])[2]) - (a[2] + miens.get(a[0])[2]));
    for (const t of tries.slice(0, 60)) {
      const entree = monJournal.get(t[0]);
      const element = creer("li", "commun");
      const lien = creer("a", "commun-lien");
      lien.href = "#/" + (t[1] === 0 ? "anime" : "manga") + "/" + t[0];
      const image = document.createElement("img");
      image.src = entree.couverture;
      image.alt = "";
      image.loading = "lazy";
      lien.appendChild(image);
      lien.appendChild(creer("span", "commun-titre", entree.titre));
      element.appendChild(lien);
      const maNote = miens.get(t[0])[2] / 2, saNote = t[2] / 2;
      element.appendChild(creer("span", "commun-note", maNote ? "★ " + noteEnChiffres(maNote) : "—"));
      element.appendChild(creer("span", "commun-note autre", saNote ? "★ " + noteEnChiffres(saNote) : "—"));
      liste.appendChild(element);
    }
    const legende = creer("div", "commun-legende");
    legende.appendChild(creer("span", "", "Titre"));
    legende.appendChild(creer("span", "", "Toi"));
    legende.appendChild(creer("span", "", ami.pseudo));
    section.appendChild(legende);
    section.appendChild(liste);
    page.appendChild(section);
  }

  // 2) Ce que ton ami a vu et pas toi (ses mieux notés d'abord) : des idées !
  const zoneLui = creer("div");
  page.appendChild(zoneLui);
  // 3) Ce que tu as vu et pas lui : à lui conseiller
  if (seulementMoi.length) {
    const tries = [...seulementMoi].sort((a, b) => b[2] - a[2]).slice(0, 15);
    const cartes = tries.map(t => creerCarte(commeUnMedia(monJournal.get(t[0])),
      t[2] ? "★ " + noteEnChiffres(t[2] / 2) + " pour toi" : "Pas noté"));
    page.appendChild(creerRangee("À conseiller à " + ami.pseudo, cartes, "Tu les as vus, pas encore " + ami.pseudo));
  }

  if (seulementLui.length) {
    const tries = [...seulementLui].sort((a, b) => b[2] - a[2]).slice(0, 15);
    zoneLui.appendChild(creer("h2", "titre-rangee chargement-rangee", "Les coups de cœur " + dePseudo(ami.pseudo) + "…"));
    zoneLui.appendChild(creerSquelettes(6, "rangee"));
    try {
      const donnees = await appelerAniList(REQUETE_PAR_NUMEROS, { ids: tries.map(t => t[0]) });
      if (!zoneLui.isConnected) return;
      const medias = new Map(donnees.Page.media.map(m => [m.id, m]));
      const cartes = tries.filter(t => medias.has(t[0])).map(t => creerCarte(medias.get(t[0]),
        t[2] ? "★ " + noteEnChiffres(t[2] / 2) + " pour " + ami.pseudo : "Vu par " + ami.pseudo));
      zoneLui.replaceChildren(creerRangee("Les coups de cœur " + dePseudo(ami.pseudo), cartes, "Vus par " + ami.pseudo + ", pas encore par toi"));
    } catch (erreur) {
      if (zoneLui.isConnected) afficherMessage(zoneLui, messageErreur(erreur));
    }
  }
}

// ============================================================
// 12. LA NAVIGATION ENTRE LES PAGES
// ============================================================
// L'adresse après le « # » dit quelle page afficher :
//   #/             → la recherche
//   #/anime/123    → la fiche de l'animé n°123 (numéro AniList)
//   #/manga/123    → la fiche du manga n°123
//   #/journal      → le journal
//   #/liste        → la liste « À voir / À lire »
//   #/statistiques → les statistiques du journal
//   #/amis         → les amis et le classement
//   #/amis/abc     → la comparaison avec l'ami « abc »
//   #/ami/…        → le lien de profil d'un ami (pour l'ajouter)
// Avantages : les boutons Précédent/Suivant du navigateur marchent,
// et on peut copier l'adresse d'une fiche pour la partager.

const pages = {
  recherche: document.getElementById("page-recherche"),
  fiche: document.getElementById("page-fiche"),
  journal: document.getElementById("page-journal"),
  liste: document.getElementById("page-liste"),
  stats: document.getElementById("page-stats"),
  amis: document.getElementById("page-amis"),
};

// La position de défilement de l'accueil, retenue quand on le quitte :
// en revenant d'une fiche, on retrouve ses résultats là où on les avait laissés.
let defilementAccueil = 0;
let pageActuelle = null;

// Montre une page et cache les autres
function montrerPage(nom) {
  if (pageActuelle === "recherche" && nom !== "recherche") defilementAccueil = window.scrollY;
  const memePage = (nom === pageActuelle);
  pageActuelle = nom;

  for (const cle in pages) {
    pages[cle].hidden = (cle !== nom);
  }

  // L'onglet du menu correspondant est mis en valeur (aria-current dit « tu es ici »)
  const onglet = nom === "fiche" ? null : nom;
  for (const lien of document.querySelectorAll(".menu a")) {
    if (lien.dataset.page === onglet) lien.setAttribute("aria-current", "page");
    else lien.removeAttribute("aria-current");
  }

  if (memePage) return;
  // Petite animation d'arrivée de la page (on la « rejoue » à chaque changement)
  pages[nom].classList.remove("page-entree");
  void pages[nom].offsetWidth;
  pages[nom].classList.add("page-entree");
  window.scrollTo(0, nom === "recherche" ? defilementAccueil : 0);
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
  } else if (adresse === "#/amis") {
    montrerPage("amis");
    afficherPageAmis();
    document.title = "Mes amis — Oshi";
  } else if (adresse.startsWith("#/amis/")) {
    montrerPage("amis");
    afficherComparaison(adresse.slice("#/amis/".length));
    document.title = "Comparaison — Oshi";
  } else if (adresse.startsWith("#/ami/")) {
    montrerPage("amis");
    afficherInvitation(adresse.slice("#/ami/".length));
    document.title = "Invitation d'un ami — Oshi";
  } else if (adresse === "#/statistiques") {
    montrerPage("stats");
    afficherPageStats();
    document.title = "Mes statistiques — Oshi";
  } else {
    // Toute autre adresse : la recherche. Les résultats précédents sont
    // toujours là, puisque la page était seulement cachée.
    montrerPage("recherche");
    afficherMonEspace();   // ta liste et ton journal ont pu changer
    rafraichirCartes();    // les signets et tes notes sur les cartes aussi
    document.title = "Oshi — ton journal d'animés et de mangas";
  }
}

// « hashchange » : l'adresse après le # vient de changer (clic sur un lien, bouton Précédent…)
window.addEventListener("hashchange", naviguer);

// Et on affiche la bonne page dès l'ouverture du site
mettreAJourPastille();
naviguer();

// Installe le « service worker » (fichier sw.js) : il fait en sorte que le
// navigateur charge toujours la dernière version du site après une mise à jour.
// Il ne fonctionne que sur un vrai site (https), pas en ouvrant index.html à la main.
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {
    // Pas grave s'il ne s'installe pas : le site marche quand même
  });
}
