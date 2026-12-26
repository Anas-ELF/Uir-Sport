/* ==========================================================================
   UIR Sport — static/js/main.js
   Un seul fichier JavaScript pour tout le site.

   1. DONNEES_DEMO : données fictives (remplacées plus tard par la base)
   2. Réglages : horaires de réservation, créneaux, photos
   3. Outils : heure du Maroc, dates, adresse de la page, DOM
   4. Éléments communs : bandeau d'état, boutons « Réserver »
   5. Une fonction par page. Chacune commence par vérifier que son
      élément existe (if (!page) return;), donc rien ne s'exécute
      sur une page qui n'est pas la sienne.
   ========================================================================== */
'use strict';

/* --------------------------------------------------------------------------
   1. DONNÉES DE DÉMONSTRATION
   Toutes les données fictives du site sont dans cet objet, et seulement ici.
   Les noms de champs sont ceux de la base Azure SQL : ne pas les renommer.
   Joueurs : [code_etudiant, nom].
   -------------------------------------------------------------------------- */
// Quand le site tourne avec Flask, donnees.js (généré par le serveur à partir
// d'Azure SQL) définit window.DONNEES_SERVEUR : ce sont alors ces données réelles
// qui sont utilisées. Sinon (fichiers ouverts sans serveur), les données fictives.
const SERVEUR = (typeof window !== 'undefined' && window.DONNEES_SERVEUR) ? window.DONNEES_SERVEUR : null;

const DONNEES_DEMO = SERVEUR || {
  terrains: [
    { terrain_id: 1, nom: 'Foot 1', sport: 'Football', joueurs_min: 14, joueurs_max: 14 },
    { terrain_id: 2, nom: 'Foot 2', sport: 'Football', joueurs_min: 14, joueurs_max: 14 },
    { terrain_id: 3, nom: 'Basket 1', sport: 'Basket', joueurs_min: 10, joueurs_max: 10 },
    { terrain_id: 4, nom: 'Basket 2', sport: 'Basket', joueurs_min: 10, joueurs_max: 10 },
    { terrain_id: 5, nom: 'Tennis 1', sport: 'Tennis', joueurs_min: 2, joueurs_max: 4 },
    { terrain_id: 6, nom: 'Tennis 2', sport: 'Tennis', joueurs_min: 2, joueurs_max: 4 },
    { terrain_id: 7, nom: 'Padel 1', sport: 'Padel', joueurs_min: 2, joueurs_max: 4 },
    { terrain_id: 8, nom: 'Padel 2', sport: 'Padel', joueurs_min: 2, joueurs_max: 4 }
  ],

  // Réservations d'aujourd'hui. cree_a = heure à laquelle la réservation a été faite (heure du Maroc).
  reservations_du_jour: [
    {
      code_reservation: 'UIRS-7KQ2TM', terrain_id: 1, heure_debut: 19, cree_a: '08:04',
      responsable_nom: 'Othmane Tazi', responsable_email: 'othmane.tazi@exemple.ma',
      joueurs: [
        ['2024118', 'Othmane Tazi'], ['2024231', 'Hamza El Idrissi'], ['2025047', 'Mehdi Bennani'],
        ['2023390', 'Ayoub Chraibi'], ['2025112', 'Ilyas Lahlou'], ['2024076', 'Achraf Ouazzani'],
        ['2023215', 'Reda Benjelloun'], ['2025289', 'Soufiane Haddad'], ['2024350', 'Anas Cherkaoui'],
        ['2025064', 'Youssef Naciri'], ['2023178', 'Bilal Kettani'], ['2024402', 'Walid Sqalli'],
        ['2025330', 'Omar Bouzidi'], ['2024167', 'Ismail Tahiri']
      ]
    },
    {
      code_reservation: 'UIRS-B3N8RW', terrain_id: 3, heure_debut: 18, cree_a: '08:11',
      responsable_nom: 'Salma Alaoui', responsable_email: 'salma.alaoui@exemple.ma',
      joueurs: [
        ['2025021', 'Salma Alaoui'], ['2024284', 'Kenza Berrada'], ['2025193', 'Imane Fassi'],
        ['2023347', 'Rania Lamrani'], ['2024059', 'Zineb El Mansouri'], ['2025376', 'Hiba Saidi'],
        ['2024213', 'Ghita Ziani'], ['2023126', 'Malak Rami'], ['2025248', 'Douae El Khatib'],
        ['2024391', 'Aya Benkirane']
      ]
    },
    {
      code_reservation: 'UIRS-H6PX4C', terrain_id: 4, heure_debut: 21, cree_a: '09:26',
      responsable_nom: 'Khalil Amrani', responsable_email: 'khalil.amrani@exemple.ma',
      joueurs: [
        ['2024010', 'Khalil Amrani'], ['2025155', 'Nabil Filali'], ['2023268', 'Karim Bensouda'],
        ['2024333', 'Taha Mernissi'], ['2025399', 'Adam Guessous'], ['2024145', 'Zakaria Lazrak'],
        ['2023071', 'Marouane Belhaj'], ['2025207', 'Hicham Tounsi'], ['2024296', 'Saad Ennaji'],
        ['2025018', 'Elias Kabbaj']
      ]
    },
    {
      code_reservation: 'UIRS-T2LM9A', terrain_id: 5, heure_debut: 16, cree_a: '08:32',
      responsable_nom: 'Lina Bouhaddou', responsable_email: 'lina.bouhaddou@exemple.ma',
      joueurs: [['2025091', 'Lina Bouhaddou'], ['2024372', 'Nour Skalli']]
    },
    {
      code_reservation: 'UIRS-Q8VD3K', terrain_id: 5, heure_debut: 19, cree_a: '10:05',
      responsable_nom: 'Sara Mekouar', responsable_email: 'sara.mekouar@exemple.ma',
      joueurs: [
        ['2023284', 'Sara Mekouar'], ['2025336', 'Amir Sebti'],
        ['2024187', 'Yasmine Chami'], ['2025273', 'Rayane Hilali']
      ]
    },
    {
      code_reservation: 'UIRS-F5ZJ7N', terrain_id: 6, heure_debut: 17, cree_a: '11:48',
      responsable_nom: 'Inès Bekkali', responsable_email: 'ines.bekkali@exemple.ma',
      joueurs: [['2024052', 'Inès Bekkali'], ['2023359', 'Ali Mansouri']]
    },
    {
      code_reservation: 'UIRS-M4CW8E', terrain_id: 7, heure_debut: 20, cree_a: '08:57',
      responsable_nom: 'Fatima-Zahra Kadiri', responsable_email: 'fz.kadiri@exemple.ma',
      joueurs: [
        ['2025140', 'Fatima-Zahra Kadiri'], ['2024265', 'Jad Laraki'],
        ['2025311', 'Selma Dahbi'], ['2024098', 'Noam Alami']
      ]
    },
    {
      code_reservation: 'UIRS-R9GT2P', terrain_id: 8, heure_debut: 18, cree_a: '09:40',
      responsable_nom: 'Mariam Sefrioui', responsable_email: 'mariam.sefrioui@exemple.ma',
      joueurs: [
        ['2023203', 'Mariam Sefrioui'], ['2025384', 'Adnane Benmoussa'],
        ['2024226', 'Ilham Rhazi'], ['2025169', 'Ziad Yacoubi']
      ]
    },
    {
      code_reservation: 'UIRS-W7YK5S', terrain_id: 8, heure_debut: 22, cree_a: '12:20',
      responsable_nom: 'Wiam Zouiten', responsable_email: 'wiam.zouiten@exemple.ma',
      joueurs: [['2024310', 'Wiam Zouiten'], ['2025227', 'Driss Benabdellah']]
    }
  ],

  // Réservations des jours précédents, encore concernées par la règle des 48 h.
  // jour : -1 = hier, -2 = avant-hier.
  reservations_precedentes: [
    {
      code_reservation: 'UIRS-D2XA6H', jour: -1, cree_a: '12:35', terrain_id: 6, heure_debut: 20,
      joueurs: [['2026123', 'Yassine Ait Lahcen'], ['2026140', 'Amine Sahli']]
    },
    {
      code_reservation: 'UIRS-K8EB3V', jour: -1, cree_a: '10:15', terrain_id: 7, heure_debut: 18,
      joueurs: [
        ['2025055', 'Hajar Bouazza'], ['2024122', 'Mounir Chakir'],
        ['2023301', 'Soukaina Fadili'], ['2025260', 'Tarik Jebbari']
      ]
    },
    {
      code_reservation: 'UIRS-N3UF7L', jour: -2, cree_a: '13:20', terrain_id: 5, heure_debut: 17,
      joueurs: [['2024280', 'Anouar Kasmi'], ['2025099', 'Lamia Hamdouchi'], ['2023165', 'Rachid Ouali']]
    }
  ]
};

/* --------------------------------------------------------------------------
   2. RÉGLAGES
   -------------------------------------------------------------------------- */

// Horaires d'ouverture des réservations (heure du Maroc).
// Seul endroit où ces deux heures sont écrites : elles viendront plus tard de la base.
// Elles sont aussi copiées en variables CSS (--heure-ouverture, --heure-fermeture).
// Avec le serveur, ces heures viennent de la table Parametres de la base.
const HEURE_OUVERTURE = SERVEUR ? SERVEUR.parametres.resa_heure_ouverture : 8;   // ouverture à 8h00
const HEURE_FERMETURE = SERVEUR ? SERVEUR.parametres.resa_heure_fermeture : 14;  // fermeture à 14h00 (dernière réservation possible à 13h59)
// mode_demo = 1 dans la base : réservations possibles à toute heure (pour la démo)
const MODE_DEMO_BASE = Boolean(SERVEUR && SERVEUR.parametres.mode_demo);

// Valeurs autorisées pour heure_debut (1 créneau = 1 heure = 1 match)
const HEURES_MATCH = [16, 17, 18, 19, 20, 21, 22];

const DUREE_BLOCAGE_HEURES = 48;
const PHOTO_TAILLE_MAX_MO = 2;
const PHOTO_TYPES = ['image/jpeg', 'image/png'];
const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png'];
const FUSEAU_MAROC = 'Africa/Casablanca';

// MODE_DEMO = true : le formulaire n'est pas envoyé à /reserver, la réponse de la base
// est simulée dans le navigateur. Mettre false une fois le serveur branché.
const MODE_DEMO = !SERVEUR;   // automatique : false dès que le serveur fournit les données

// Présentation des sports (texte d'interface uniquement, pas des données de la base)
const SPORTS = [
  { slug: 'football', nom: 'Football', format: '7 contre 7' },
  { slug: 'basket', nom: 'Basket', format: '5 contre 5' },
  { slug: 'tennis', nom: 'Tennis', format: 'en simple ou en double' },
  { slug: 'padel', nom: 'Padel', format: 'en simple ou en double' }
];

const CLES_STOCKAGE = {
  heureSimulee: 'uirsport.heure_simulee',
  brouillon: 'uirsport.brouillon',
  reservationsDemo: 'uirsport.reservations_demo'
};

/* --------------------------------------------------------------------------
   3. OUTILS
   -------------------------------------------------------------------------- */

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
  'septembre', 'octobre', 'novembre', 'décembre'];
const ESPACE_INSECABLE = ' ';

function $(selecteur, racine) { return (racine || document).querySelector(selecteur); }
function $$(selecteur, racine) { return Array.from((racine || document).querySelectorAll(selecteur)); }

// Crée un élément. Le texte passe toujours par textContent (jamais d'injection HTML),
// sauf l'option « html » réservée aux dessins SVG fixes écrits dans ce fichier.
function el(balise, attributs, ...enfants) {
  const noeud = document.createElement(balise);
  if (attributs) {
    Object.keys(attributs).forEach((cle) => {
      const valeur = attributs[cle];
      if (valeur === null || valeur === undefined || valeur === false) return;
      if (cle === 'class') noeud.className = valeur;
      else if (cle === 'text') noeud.textContent = valeur;
      else if (cle === 'html') noeud.innerHTML = valeur;
      else if (cle.slice(0, 2) === 'on' && typeof valeur === 'function') noeud.addEventListener(cle.slice(2), valeur);
      else if (valeur === true) noeud.setAttribute(cle, '');
      else noeud.setAttribute(cle, String(valeur));
    });
  }
  enfants.flat(Infinity).forEach((enfant) => {
    if (enfant === null || enfant === undefined || enfant === false) return;
    noeud.append(enfant instanceof Node ? enfant : document.createTextNode(String(enfant)));
  });
  return noeud;
}

function parametre(nom) {
  try { return new URLSearchParams(window.location.search).get(nom); } catch (e) { return null; }
}

function entier(valeur) {
  if (valeur === null || valeur === undefined || String(valeur).trim() === '') return null;
  return /^\d+$/.test(String(valeur).trim()) ? parseInt(valeur, 10) : null;
}

function lireStockage(cle) {
  try {
    const texte = window.sessionStorage.getItem(cle);
    return texte ? JSON.parse(texte) : null;
  } catch (e) {
    return null;
  }
}

function ecrireStockage(cle, valeur) {
  try { window.sessionStorage.setItem(cle, JSON.stringify(valeur)); } catch (e) { /* stockage indisponible : on continue sans */ }
}

function effacerStockage(cle) {
  try { window.sessionStorage.removeItem(cle); } catch (e) { /* rien à effacer */ }
}

function normaliserCode(code) {
  return String(code || '').replace(/\s+/g, '').toLowerCase();
}

function prenom(nomComplet) {
  return String(nomComplet || '').trim().split(/\s+/)[0] || '';
}

// [4, 5, 6, 7, 9] → « joueurs 4 à 7 et 9 »
function plagesJoueurs(numeros) {
  const tries = numeros.slice().sort((a, b) => a - b);
  const plages = [];
  tries.forEach((n) => {
    const derniere = plages[plages.length - 1];
    if (derniere && n === derniere[1] + 1) derniere[1] = n;
    else plages.push([n, n]);
  });
  const textes = [];
  plages.forEach(([debut, fin]) => {
    if (fin - debut >= 2) textes.push(`${debut} à ${fin}`);
    else for (let n = debut; n <= fin; n += 1) textes.push(String(n));
  });
  return (tries.length > 1 ? 'joueurs ' : 'joueur ') + listeEnFrancais(textes);
}

function listeEnFrancais(elements) {
  if (elements.length <= 1) return elements.join('');
  return elements.slice(0, -1).join(', ') + ' et ' + elements[elements.length - 1];
}

/* ---- Heure du Maroc ------------------------------------------------------
   Les dates « heure du Maroc » sont rangées dans des objets Date en UTC :
   getUTCHours() donne directement l'heure affichée à Rabat, quel que soit
   le fuseau de l'ordinateur. */

function analyserHeure(texte) {
  if (typeof texte !== 'string') return null;
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(texte.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (h > 23 || min > 59) return null;
  return { h: h, min: min };
}

// Démo seulement : ?heure=15 ou ?heure=10:30 simule l'heure (gardée pendant la visite),
// ?heure=reelle revient à l'heure réelle.
let heureSimuleeLue = false;
let heureSimuleeValeur = null;
function heureSimulee() {
  if (!MODE_DEMO) return null;
  if (heureSimuleeLue) return heureSimuleeValeur;
  heureSimuleeLue = true;
  const demande = parametre('heure');
  if (demande === 'reelle') {
    effacerStockage(CLES_STOCKAGE.heureSimulee);
    heureSimuleeValeur = null;
  } else if (analyserHeure(demande)) {
    ecrireStockage(CLES_STOCKAGE.heureSimulee, demande);
    heureSimuleeValeur = analyserHeure(demande);
  } else {
    heureSimuleeValeur = analyserHeure(lireStockage(CLES_STOCKAGE.heureSimulee));
  }
  return heureSimuleeValeur;
}

function maintenantMaroc() {
  const reel = new Date();
  let date;
  try {
    const morceaux = {};
    new Intl.DateTimeFormat('en-GB', {
      timeZone: FUSEAU_MAROC, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(reel).forEach((p) => { morceaux[p.type] = p.value; });
    date = new Date(Date.UTC(Number(morceaux.year), Number(morceaux.month) - 1, Number(morceaux.day),
      Number(morceaux.hour) % 24, Number(morceaux.minute), Number(morceaux.second)));
  } catch (e) {
    // Navigateur sans fuseaux horaires : on prend l'heure de l'ordinateur
    date = new Date(Date.UTC(reel.getFullYear(), reel.getMonth(), reel.getDate(),
      reel.getHours(), reel.getMinutes(), reel.getSeconds()));
  }
  const simulee = heureSimulee();
  if (simulee) date.setUTCHours(simulee.h, simulee.min, 0, 0);
  return date;
}

// Date d'aujourd'hui (+ décalage en jours) à une heure « HH:MM », heure du Maroc
function dateDuJour(decalageJours, heureTexte) {
  const base = maintenantMaroc();
  const heure = analyserHeure(heureTexte) || { h: 0, min: 0 };
  return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(),
    base.getUTCDate() + (decalageJours || 0), heure.h, heure.min));
}

function cleJour(date) {
  return `${date.getUTCFullYear()}-${deuxChiffres(date.getUTCMonth() + 1)}-${deuxChiffres(date.getUTCDate())}`;
}

// Contrôle d'affichage uniquement : la vraie vérification est faite par la base de données
function reservationsOuvertes(maintenant) {
  if (MODE_DEMO_BASE) return true;
  const h = maintenant.getUTCHours();
  return h >= HEURE_OUVERTURE && h < HEURE_FERMETURE;
}

function plusHeures(date, heures) {
  return new Date(date.getTime() + heures * 3600000);
}

/* ---- Formats d'affichage ---- */

function deuxChiffres(n) { return String(n).padStart(2, '0'); }

function formatHeure(date) {
  return `${deuxChiffres(date.getUTCHours())}:${deuxChiffres(date.getUTCMinutes())}`;
}

function formatCreneau(heure) { return `${heure}:00`; }

function formatJourLong(date) {
  const jour = date.getUTCDate();
  return `${JOURS[date.getUTCDay()]} ${jour === 1 ? '1er' : jour} ${MOIS[date.getUTCMonth()]}`;
}

function formatJourHeure(date) { return `${formatJourLong(date)} à ${formatHeure(date)}`; }

// Format des messages de la base : 18/11/2026 18:00
function formatDateHeureCourte(date) {
  return `${deuxChiffres(date.getUTCDate())}/${deuxChiffres(date.getUTCMonth() + 1)}/${date.getUTCFullYear()} ${formatHeure(date)}`;
}

function formatDuree(ms) {
  const minutes = Math.max(0, Math.ceil(ms / 60000));
  const j = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (j > 0) return `${j}${ESPACE_INSECABLE}j ${h}${ESPACE_INSECABLE}h`;
  if (h > 0) return `${h}${ESPACE_INSECABLE}h ${deuxChiffres(m)}`;
  return `${m}${ESPACE_INSECABLE}min`;
}

function formatTaille(octets) {
  if (octets < 1024 * 1024) return `${Math.max(1, Math.round(octets / 1024))}${ESPACE_INSECABLE}Ko`;
  return `${(octets / (1024 * 1024)).toFixed(1).replace('.', ',')}${ESPACE_INSECABLE}Mo`;
}

/* ---- Accès aux données ---- */

function terrainParId(id) {
  return DONNEES_DEMO.terrains.find((t) => t.terrain_id === id) || null;
}

function sportParSlug(slug) {
  return SPORTS.find((s) => s.slug === slug) || null;
}

function sportParNom(nom) {
  return SPORTS.find((s) => s.nom === nom) || null;
}

function terrainsDuSport(nomSport) {
  return DONNEES_DEMO.terrains.filter((t) => t.sport === nomSport);
}

function regleJoueurs(terrain) {
  return terrain.joueurs_min === terrain.joueurs_max
    ? `${terrain.joueurs_min} joueurs exactement`
    : `de ${terrain.joueurs_min} à ${terrain.joueurs_max} joueurs`;
}

function lienPlanning(terrain) { return `planning.html?terrain_id=${terrain.terrain_id}`; }
function lienReserver(terrain, heure) { return `reserver.html?terrain_id=${terrain.terrain_id}&heure_debut=${heure}`; }
function lienSport(sport) { return `sport.html?sport=${sport.slug}`; }

// Réservations du jour : données de démo + celles faites pendant la visite (mode démo)
function reservationsDuJour() {
  if (SERVEUR) return DONNEES_DEMO.reservations_du_jour;   // données réelles de la base
  const jour = cleJour(maintenantMaroc());
  const ajoutees = (lireStockage(CLES_STOCKAGE.reservationsDemo) || [])
    .filter((r) => r && r.jour === jour && Array.isArray(r.joueurs));
  return DONNEES_DEMO.reservations_du_jour.concat(ajoutees);
}

function reservationDuCreneau(terrainId, heure) {
  return reservationsDuJour().find((r) => r.terrain_id === terrainId && r.heure_debut === heure) || null;
}

// libre / reserve / passe (passé : heure de début ≤ heure actuelle)
function etatCreneau(terrainId, heure, maintenant) {
  if (heure <= maintenant.getUTCHours()) return 'passe';
  if (reservationDuCreneau(terrainId, heure)) return 'reserve';
  return 'libre';
}

function creneauxLibres(terrain, maintenant) {
  return HEURES_MATCH.filter((h) => etatCreneau(terrain.terrain_id, h, maintenant) === 'libre').length;
}

// Toutes les inscriptions de joueurs encore utiles pour la règle des 48 h
function inscriptionsRecentes() {
  const liste = [];
  const ajouter = (reservation, cree) => {
    reservation.joueurs.forEach((joueur) => {
      liste.push({
        code: joueur[0], nom: joueur[1], cree: cree,
        fin: plusHeures(cree, DUREE_BLOCAGE_HEURES),
        terrain_id: reservation.terrain_id, heure_debut: reservation.heure_debut,
        code_reservation: reservation.code_reservation
      });
    });
  };
  reservationsDuJour().forEach((r) => ajouter(r, dateDuJour(0, r.cree_a)));
  DONNEES_DEMO.reservations_precedentes.forEach((r) => ajouter(r, dateDuJour(r.jour, r.cree_a)));
  return liste;
}

// "2026-11-16T18:00" (heure du Maroc envoyée par le serveur) -> Date "heure du Maroc"
function dateMaroc(texte) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(texte || ''));
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : null;
}

// Avec le serveur : la liste des étudiants bloqués vient de la table Blocages
// (posés par la base, levés par l'Azure Function).
function bloquesServeur() {
  return (SERVEUR.bloques || []).map((b) => ({
    code: b.code_etudiant, nom: b.nom, cree: dateMaroc(b.bloque_depuis), fin: dateMaroc(b.bloque_jusqu_a),
    terrain_id: b.terrain_id, heure_debut: b.heure_debut, code_reservation: b.code_reservation
  })).filter((b) => b.cree && b.fin);
}

function statutEtudiant(code) {
  if (SERVEUR) {
    const trouve = bloquesServeur().find((b) => normaliserCode(b.code) === normaliserCode(code)) || null;
    return { bloque: Boolean(trouve), inscription: trouve };
  }
  const cle = normaliserCode(code);
  const maintenant = maintenantMaroc();
  const trouvees = inscriptionsRecentes()
    .filter((x) => normaliserCode(x.code) === cle)
    .sort((a, b) => b.fin - a.fin);
  const derniere = trouvees[0] || null;
  return { bloque: Boolean(derniere && derniere.fin > maintenant), inscription: derniere };
}

function etudiantsBloques() {
  if (SERVEUR) return bloquesServeur().sort((a, b) => a.fin - b.fin);
  const maintenant = maintenantMaroc();
  const parCode = new Map();
  inscriptionsRecentes().forEach((x) => {
    if (x.fin <= maintenant) return;
    const cle = normaliserCode(x.code);
    const deja = parCode.get(cle);
    if (!deja || x.fin > deja.fin) parCode.set(cle, x);
  });
  return Array.from(parCode.values()).sort((a, b) => a.fin - b.fin);
}

/* ---- Dessins des terrains (vue du dessus) ---- */

const DESSINS_TERRAINS = {
  football:
    '<rect width="200" height="130" fill="#0b3f47"/>' +
    '<g fill="#0f4c55"><rect x="8" y="8" width="18.4" height="114"/><rect x="44.8" y="8" width="18.4" height="114"/><rect x="81.6" y="8" width="18.4" height="114"/><rect x="118.4" y="8" width="18.4" height="114"/><rect x="155.2" y="8" width="18.4" height="114"/></g>' +
    '<g fill="#135962"><rect x="26.4" y="8" width="18.4" height="114"/><rect x="63.2" y="8" width="18.4" height="114"/><rect x="100" y="8" width="18.4" height="114"/><rect x="136.8" y="8" width="18.4" height="114"/><rect x="173.6" y="8" width="18.4" height="114"/></g>' +
    '<g fill="none" stroke="#eaf3f3" stroke-width="1.2">' +
    '<rect x="8" y="8" width="184" height="114"/><line x1="100" y1="8" x2="100" y2="122"/><circle cx="100" cy="65" r="16"/>' +
    '<rect x="8" y="31" width="29" height="68"/><rect x="8" y="49.5" width="9.6" height="31"/><path d="M37 52.5 A16 16 0 0 1 37 77.5"/>' +
    '<rect x="163" y="31" width="29" height="68"/><rect x="182.4" y="49.5" width="9.6" height="31"/><path d="M163 52.5 A16 16 0 0 0 163 77.5"/>' +
    '<rect x="3.5" y="58.5" width="4.5" height="13"/><rect x="192" y="58.5" width="4.5" height="13"/>' +
    '<path d="M8 11 A3 3 0 0 0 11 8"/><path d="M189 8 A3 3 0 0 0 192 11"/><path d="M192 119 A3 3 0 0 0 189 122"/><path d="M11 122 A3 3 0 0 0 8 119"/>' +
    '</g><g fill="#eaf3f3"><circle cx="100" cy="65" r="1.4"/><circle cx="27" cy="65" r="1.1"/><circle cx="173" cy="65" r="1.1"/></g>',
  basket:
    '<rect width="200" height="130" fill="#3a7177"/>' +
    '<rect x="8" y="14" width="184" height="102" fill="#4c8e95"/>' +
    '<g fill="#3f7c82"><rect x="8" y="48.5" width="38" height="33"/><rect x="154" y="48.5" width="38" height="33"/><circle cx="100" cy="65" r="12"/></g>' +
    '<g fill="none" stroke="#f2f8f8" stroke-width="1.2">' +
    '<rect x="8" y="14" width="184" height="102"/><line x1="100" y1="14" x2="100" y2="116"/><circle cx="100" cy="65" r="12"/>' +
    '<rect x="8" y="48.5" width="38" height="33"/><rect x="154" y="48.5" width="38" height="33"/>' +
    '<path d="M46 53 A12 12 0 0 1 46 77"/><path d="M154 53 A12 12 0 0 0 154 77"/>' +
    '<path d="M8 21 H28 A45 45 0 0 1 28 109 H8"/><path d="M192 21 H172 A45 45 0 0 0 172 109 H192"/>' +
    '<line x1="14" y1="60" x2="14" y2="70"/><circle cx="17.3" cy="65" r="2.6"/>' +
    '<line x1="186" y1="60" x2="186" y2="70"/><circle cx="182.7" cy="65" r="2.6"/>' +
    '</g><g fill="none" stroke="#f2f8f8" stroke-width="1" stroke-dasharray="2 2.4">' +
    '<path d="M46 53 A12 12 0 0 0 46 77"/><path d="M154 53 A12 12 0 0 1 154 77"/></g>',
  tennis:
    '<rect width="200" height="130" fill="#5b5752"/>' +
    '<rect x="14" y="22" width="172" height="86" fill="#706b65"/>' +
    '<g fill="none" stroke="#f6f4f1" stroke-width="1.2">' +
    '<rect x="14" y="22" width="172" height="86"/>' +
    '<line x1="14" y1="32.7" x2="186" y2="32.7"/><line x1="14" y1="97.3" x2="186" y2="97.3"/>' +
    '<line x1="54" y1="32.7" x2="54" y2="97.3"/><line x1="146" y1="32.7" x2="146" y2="97.3"/>' +
    '<line x1="54" y1="65" x2="146" y2="65"/><line x1="14" y1="65" x2="18" y2="65"/><line x1="182" y1="65" x2="186" y2="65"/>' +
    '</g><line x1="100" y1="16" x2="100" y2="114" stroke="#f6f4f1" stroke-width="2.2"/>' +
    '<g fill="#f6f4f1"><circle cx="100" cy="16" r="1.8"/><circle cx="100" cy="114" r="1.8"/></g>',
  padel:
    '<rect width="200" height="130" fill="#1d565d"/>' +
    '<rect x="20" y="25" width="160" height="80" fill="#2b6e76"/>' +
    '<g fill="none" stroke="#eef6f6" stroke-width="1.2">' +
    '<line x1="44.4" y1="25" x2="44.4" y2="105"/><line x1="155.6" y1="25" x2="155.6" y2="105"/>' +
    '<line x1="44.4" y1="65" x2="155.6" y2="65"/></g>' +
    '<line x1="100" y1="20" x2="100" y2="110" stroke="#eef6f6" stroke-width="2.2"/>' +
    '<g stroke="#bcdcdf" stroke-width="3" stroke-linecap="square">' +
    '<line x1="20" y1="25" x2="20" y2="105"/><line x1="180" y1="25" x2="180" y2="105"/>' +
    '<line x1="20" y1="25" x2="52" y2="25"/><line x1="20" y1="105" x2="52" y2="105"/>' +
    '<line x1="148" y1="25" x2="180" y2="25"/><line x1="148" y1="105" x2="180" y2="105"/></g>' +
    '<g stroke="#bcdcdf" stroke-width="1" stroke-dasharray="1.6 2">' +
    '<line x1="52" y1="25" x2="148" y2="25"/><line x1="52" y1="105" x2="148" y2="105"/></g>'
};

function dessinTerrain(slug, description) {
  const contenu = DESSINS_TERRAINS[slug];
  if (!contenu) return null;
  const conteneur = el('div', { class: 'dessin-terrain dessin-terrain--' + slug });
  conteneur.innerHTML = '<svg viewBox="0 0 200 130" role="img" focusable="false" aria-label="' +
    description.replace(/"/g, '') + '">' + contenu + '</svg>';
  return conteneur;
}

/* --------------------------------------------------------------------------
   4. ÉLÉMENTS COMMUNS À TOUTES LES PAGES
   -------------------------------------------------------------------------- */

const rafraichisseurs = [];   // fonctions de page à relancer quand l'heure ou l'état change
let derniereCleEtat = '';

function etatReservations() {
  const maintenant = maintenantMaroc();
  return { maintenant: maintenant, ouvert: reservationsOuvertes(maintenant) };
}

function texteOuvert() {
  const finMatchs = HEURES_MATCH[HEURES_MATCH.length - 1] + 1;
  if (MODE_DEMO_BASE) return `Mode démo : réservations ouvertes à toute heure — matchs de ${HEURES_MATCH[0]}h à ${finMatchs}h`;
  return `Réservations ouvertes jusqu'à ${HEURE_FERMETURE}h — matchs de ${HEURES_MATCH[0]}h à ${finMatchs}h`;
}

function texteFerme(maintenant) {
  const quand = maintenant.getUTCHours() < HEURE_OUVERTURE ? 'aujourd’hui' : 'demain';
  return `Réservations fermées — ouverture ${quand} à ${HEURE_OUVERTURE}h`;
}

function initCommun() {
  const racine = document.documentElement;
  racine.style.setProperty('--heure-ouverture', HEURE_OUVERTURE);
  racine.style.setProperty('--heure-fermeture', HEURE_FERMETURE);
  racine.style.setProperty('--premier-match', HEURES_MATCH[0]);
  racine.style.setProperty('--fin-matchs', HEURES_MATCH[HEURES_MATCH.length - 1] + 1);
  racine.classList.add('js');

  const maintenant = maintenantMaroc();
  $$('.js-date-du-jour').forEach((n) => { n.textContent = formatJourLong(maintenant); });
  $$('.js-heure-ouverture').forEach((n) => { n.textContent = HEURE_OUVERTURE; });
  $$('.js-heure-fermeture').forEach((n) => { n.textContent = HEURE_FERMETURE; });
  $$('.js-premier-match').forEach((n) => { n.textContent = HEURES_MATCH[0]; });
  $$('.js-fin-matchs').forEach((n) => { n.textContent = HEURES_MATCH[HEURES_MATCH.length - 1] + 1; });
  $$('.js-derniere-minute').forEach((n) => { n.textContent = `${HEURE_FERMETURE - 1}h59`; });
  $$('.js-blocage').forEach((n) => { n.textContent = DUREE_BLOCAGE_HEURES; });
  $$('.js-photo-max').forEach((n) => { n.textContent = PHOTO_TAILLE_MAX_MO; });

  const noteDemo = document.getElementById('note-demo');
  if (noteDemo) noteDemo.hidden = !MODE_DEMO;

  // Base Azure SQL en train de démarrer (pause automatique de l'offre gratuite)
  if (SERVEUR && SERVEUR.indisponible) {
    const contenu = document.getElementById('contenu');
    if (contenu) {
      contenu.prepend(el('div', { class: 'alerte alerte-erreur', role: 'alert' },
        'La base de données démarre (environ 1 minute). Rechargez la page dans un instant.'));
    }
  }
}

// Contrôle d'affichage uniquement : la vraie vérification est faite par la base de données
function majBandeau(etat) {
  const bandeau = document.getElementById('bandeau-etat');
  if (!bandeau) return;
  const message = document.getElementById('bandeau-message');
  const horloge = document.getElementById('bandeau-horloge');
  bandeau.classList.toggle('bandeau-etat--ouvert', etat.ouvert);
  bandeau.classList.toggle('bandeau-etat--ferme', !etat.ouvert);
  const texte = etat.ouvert ? texteOuvert() : texteFerme(etat.maintenant);
  if (message && message.textContent !== texte) message.textContent = texte;
  if (horloge) {
    const simulee = heureSimulee();
    let lienReel = '?heure=reelle';
    if (simulee) {
      const params = new URLSearchParams(window.location.search);
      params.set('heure', 'reelle');
      params.delete('erreur');
      lienReel = '?' + params.toString();
    }
    horloge.replaceChildren(el('span', null, `Rabat, ${formatHeure(etat.maintenant)}`));
    if (simulee) horloge.append(el('a', { class: 'bandeau-simulation', href: lienReel }, 'heure simulée, revenir à l’heure réelle'));
  }
}

// Désactive tous les boutons « Réserver » (attribut data-bouton-reserver) hors 8h–14h
function majBoutonsReserver(etat) {
  $$('[data-bouton-reserver]').forEach((bouton) => {
    const idExplication = (bouton.id || 'bouton-reserver') + '-explication';
    let explication = document.getElementById(idExplication);
    if (!explication) {
      explication = el('p', { class: 'explication-fermeture', id: idExplication, hidden: true });
      bouton.insertAdjacentElement('afterend', explication);
    }
    if (bouton.dataset.envoi === '1') return;   // envoi en cours : on ne touche à rien
    if (etat.ouvert) {
      bouton.disabled = false;
      explication.hidden = true;
      bouton.removeAttribute('aria-describedby');
    } else {
      bouton.disabled = true;
      explication.textContent = texteFerme(etat.maintenant);
      explication.hidden = false;
      bouton.setAttribute('aria-describedby', idExplication);
    }
  });
}

function tic() {
  const etat = etatReservations();
  majBandeau(etat);
  majBoutonsReserver(etat);
  const cle = `${etat.ouvert}-${etat.maintenant.getUTCHours()}-${cleJour(etat.maintenant)}`;
  if (cle !== derniereCleEtat) {
    derniereCleEtat = cle;
    rafraichisseurs.forEach((fonction) => fonction(etat));
  }
}

/* Petits éléments réutilisés */

const LIBELLES_ETAT = { libre: 'Libre', reserve: 'Réservé', passe: 'Passé' };

function pastille(statut) {
  return el('span', { class: 'pastille pastille--' + statut, 'aria-hidden': 'true' });
}

function filAriane(conteneurId, liens) {
  const conteneur = document.getElementById(conteneurId);
  if (!conteneur) return;
  conteneur.replaceChildren(...liens.map((lien, i) => {
    const dernier = i === liens.length - 1;
    return el('li', null, dernier || !lien.href
      ? el('span', { 'aria-current': dernier ? 'page' : null }, lien.texte)
      : el('a', { href: lien.href }, lien.texte));
  }));
}

/* --------------------------------------------------------------------------
   5. PAGES
   -------------------------------------------------------------------------- */

/* ---- index.html ---------------------------------------------------------- */
function pageAccueil() {
  const page = document.getElementById('page-accueil');
  if (!page) return;

  const entete = document.getElementById('tableau-soir-entete');
  const corps = document.getElementById('tableau-soir-corps');
  const listeSports = document.getElementById('liste-sports');
  const total = document.getElementById('total-libres');
  const totalCreneaux = document.getElementById('total-creneaux');
  const journee = document.getElementById('journee');

  if (entete) {
    entete.replaceChildren(
      el('th', { scope: 'col' }, el('span', { class: 'visuellement-cache' }, 'Terrain')),
      ...HEURES_MATCH.map((h) => el('th', { scope: 'col' }, `${h}h`))
    );
  }

  rafraichisseurs.push((etat) => {
    let libres = 0;

    if (corps) {
      corps.replaceChildren(...DONNEES_DEMO.terrains.map((terrain, ligne) => el('tr', null,
        el('th', { scope: 'row' }, el('a', { href: lienPlanning(terrain) }, terrain.nom)),
        HEURES_MATCH.map((h, colonne) => {
          const statut = etatCreneau(terrain.terrain_id, h, etat.maintenant);
          if (statut === 'libre') libres += 1;
          const libelle = `${terrain.nom}, ${formatCreneau(h)} : ${LIBELLES_ETAT[statut].toLowerCase()}`;
          const contenu = statut === 'libre' && etat.ouvert
            ? el('a', { class: 'case-marque', href: lienReserver(terrain, h), title: libelle },
              el('span', { class: 'visuellement-cache' }, `${libelle}, réserver`))
            : el('span', { class: 'case-marque', title: libelle },
              el('span', { class: 'visuellement-cache' }, libelle));
          return el('td', { class: 'case case--' + statut, style: `--col: ${colonne}; --ligne: ${ligne}` }, contenu);
        })
      )));
    } else {
      DONNEES_DEMO.terrains.forEach((t) => { libres += creneauxLibres(t, etat.maintenant); });
    }

    if (total) total.textContent = libres;
    if (totalCreneaux) totalCreneaux.textContent = DONNEES_DEMO.terrains.length * HEURES_MATCH.length;

    if (listeSports) {
      listeSports.replaceChildren(...SPORTS.map((sport) => {
        const terrains = terrainsDuSport(sport.nom);
        if (!terrains.length) return null;
        const libresSport = terrains.reduce((n, t) => n + creneauxLibres(t, etat.maintenant), 0);
        return el('li', { class: 'carte-sport' },
          dessinTerrain(sport.slug, `Terrain de ${sport.nom.toLowerCase()} vu du dessus`),
          el('div', { class: 'carte-sport-texte' },
            el('h3', null, el('a', { class: 'carte-sport-lien', href: lienSport(sport) }, sport.nom)),
            el('p', null, `${regleJoueurs(terrains[0]).replace(/^./, (c) => c.toUpperCase())}, ${sport.format}.`),
            el('p', { class: 'carte-sport-libres' }, pastille(libresSport ? 'libre' : 'passe'),
              libresSport
                ? `${libresSport} créneau${libresSport > 1 ? 'x' : ''} libre${libresSport > 1 ? 's' : ''} ce soir sur ${terrains.length} terrains`
                : 'Plus de créneau libre ce soir')
          ));
      }));
    }

    if (journee) {
      const heureDecimale = etat.maintenant.getUTCHours() + etat.maintenant.getUTCMinutes() / 60;
      journee.style.setProperty('--maintenant', heureDecimale.toFixed(2));
      const repere = document.getElementById('journee-maintenant');
      if (repere) repere.textContent = `Il est ${formatHeure(etat.maintenant)}`;
    }
  });
}

/* ---- sport.html ---------------------------------------------------------- */
function pageSport() {
  const page = document.getElementById('page-sport');
  if (!page) return;

  const sport = sportParSlug((parametre('sport') || '').toLowerCase());
  const contenu = document.getElementById('sport-contenu');
  const introuvable = document.getElementById('sport-introuvable');
  const autres = document.getElementById('autres-sports');

  if (autres) {
    autres.replaceChildren(...SPORTS.map((s) => el('li', null,
      el('a', { href: lienSport(s), 'aria-current': sport && s.slug === sport.slug ? 'page' : null }, s.nom))));
  }

  if (!sport) {
    if (contenu) contenu.hidden = true;
    if (introuvable) introuvable.hidden = false;
    filAriane('fil-ariane', [{ texte: 'Terrains', href: 'index.html' }, { texte: 'Sport introuvable' }]);
    return;
  }

  const terrains = terrainsDuSport(sport.nom);
  document.title = `${sport.nom} — UIR Sport`;
  filAriane('fil-ariane', [{ texte: 'Terrains', href: 'index.html' }, { texte: sport.nom }]);

  const titre = document.getElementById('sport-titre');
  const regle = document.getElementById('sport-regle');
  const liste = document.getElementById('sport-terrains');
  if (titre) titre.textContent = sport.nom;
  if (regle && terrains.length) {
    regle.textContent = `${regleJoueurs(terrains[0]).replace(/^./, (c) => c.toUpperCase())} par match, ${sport.format}. ` +
      `${terrains.length} terrains, ${HEURES_MATCH.length} créneaux d'une heure chacun ce soir.`;
  }

  rafraichisseurs.push((etat) => {
    if (!liste) return;
    liste.replaceChildren(...terrains.map((terrain) => {
      const libres = creneauxLibres(terrain, etat.maintenant);
      return el('li', { class: 'panneau-terrain' },
        dessinTerrain(sport.slug, `${terrain.nom}, vue du dessus`),
        el('div', { class: 'panneau-terrain-texte' },
          el('h2', null, terrain.nom),
          el('ol', { class: 'mini-creneaux', 'aria-label': `Créneaux de ${terrain.nom} ce soir` },
            HEURES_MATCH.map((h) => {
              const statut = etatCreneau(terrain.terrain_id, h, etat.maintenant);
              return el('li', { class: 'mini-creneau mini-creneau--' + statut, title: `${formatCreneau(h)} : ${LIBELLES_ETAT[statut].toLowerCase()}` },
                el('span', { 'aria-hidden': 'true' }, h),
                el('span', { class: 'visuellement-cache' }, `${formatCreneau(h)} : ${LIBELLES_ETAT[statut].toLowerCase()}`));
            })),
          el('p', { class: 'panneau-terrain-compte' },
            libres ? `${libres} créneau${libres > 1 ? 'x' : ''} libre${libres > 1 ? 's' : ''} ce soir` : 'Complet ou terminé pour ce soir'),
          el('a', { class: 'bouton bouton--principal', href: lienPlanning(terrain) }, `Voir le planning de ${terrain.nom}`)
        ));
    }));
  });
}

/* ---- planning.html ------------------------------------------------------- */
function pagePlanning() {
  const page = document.getElementById('page-planning');
  if (!page) return;

  const terrain = terrainParId(entier(parametre('terrain_id')));
  const contenu = document.getElementById('planning-contenu');
  const introuvable = document.getElementById('planning-introuvable');

  if (!terrain) {
    if (contenu) contenu.hidden = true;
    if (introuvable) introuvable.hidden = false;
    filAriane('fil-ariane', [{ texte: 'Terrains', href: 'index.html' }, { texte: 'Terrain introuvable' }]);
    return;
  }

  const sport = sportParNom(terrain.sport);
  document.title = `Planning ${terrain.nom} — UIR Sport`;
  filAriane('fil-ariane', [
    { texte: 'Terrains', href: 'index.html' },
    { texte: terrain.sport, href: sport ? lienSport(sport) : null },
    { texte: terrain.nom }
  ]);

  const titre = document.getElementById('planning-titre');
  const sousTitre = document.getElementById('planning-terrain');
  const liste = document.getElementById('liste-creneaux');
  const explication = document.getElementById('planning-ferme');
  const autre = document.getElementById('planning-autre-terrain');
  const dessin = document.getElementById('planning-dessin');

  if (sousTitre) sousTitre.textContent = `${terrain.nom} : ${terrain.sport.toLowerCase()}, ${regleJoueurs(terrain)}.`;
  if (dessin && sport) dessin.replaceChildren(dessinTerrain(sport.slug, `${terrain.nom}, vue du dessus`));
  if (autre) {
    const voisins = terrainsDuSport(terrain.sport).filter((t) => t.terrain_id !== terrain.terrain_id);
    autre.replaceChildren(...voisins.map((t) => el('a', { href: lienPlanning(t) }, `Voir le planning de ${t.nom}`)));
    autre.hidden = voisins.length === 0;
  }

  rafraichisseurs.push((etat) => {
    if (titre) titre.textContent = `Planning du ${formatJourLong(etat.maintenant)}`;
    if (explication) {
      explication.hidden = etat.ouvert;
      explication.textContent = etat.ouvert ? '' :
        `${texteFerme(etat.maintenant)}. Les créneaux libres restent visibles mais ne peuvent pas être réservés.`;
    }
    if (!liste) return;
    liste.replaceChildren(...HEURES_MATCH.map((h) => {
      const statut = etatCreneau(terrain.terrain_id, h, etat.maintenant);
      const cliquable = statut === 'libre' && etat.ouvert;
      const morceaux = [
        el('span', { class: 'creneau-heure' }, formatCreneau(h)),
        el('span', { class: 'creneau-plage' }, `jusqu'à ${formatCreneau(h + 1)}`),
        el('span', { class: 'creneau-etat' }, LIBELLES_ETAT[statut]),
        el('span', { class: 'creneau-action' }, cliquable ? 'Réserver' : (statut === 'libre' ? 'Fermé' : ''))
      ];
      const bloc = cliquable
        ? el('a', { class: 'creneau-bloc', href: lienReserver(terrain, h), 'aria-label': `Réserver ${terrain.nom} de ${formatCreneau(h)} à ${formatCreneau(h + 1)}` }, morceaux)
        : el('div', { class: 'creneau-bloc', 'aria-disabled': 'true' }, morceaux);
      const classes = ['creneau', 'creneau--' + statut];
      if (statut === 'libre' && !etat.ouvert) classes.push('creneau--ferme');
      return el('li', { class: classes.join(' ') }, bloc);
    }));
  });
}

/* ---- reserver.html ------------------------------------------------------- */
function pageReserver() {
  const page = document.getElementById('page-reserver');
  if (!page) return;
  const form = document.getElementById('form-reservation');
  if (!form) return;

  const alerte = $('.alerte-erreur', form);
  const notePhotos = document.getElementById('note-photos');
  const corps = document.getElementById('form-corps');
  const indisponible = document.getElementById('creneau-indisponible');
  const liste = document.getElementById('liste-joueurs');
  const modele = document.getElementById('modele-joueur');
  const boutonAjouter = document.getElementById('ajouter-joueur');
  const aideAjouter = document.getElementById('ajouter-joueur-aide');
  const bouton = document.getElementById('bouton-reserver');
  const reprise = document.getElementById('reprise-brouillon');
  const champTerrain = form.elements.namedItem('terrain_id');
  const champHeure = form.elements.namedItem('heure_debut');
  if (!alerte || !liste || !modele || !bouton || !champTerrain || !champHeure) return;

  // Le serveur peut déjà avoir écrit les valeurs ; sinon on les prend dans l'adresse
  const terrain = terrainParId(entier(champTerrain.value) !== null ? entier(champTerrain.value) : entier(parametre('terrain_id')));
  const heure = entier(champHeure.value) !== null ? entier(champHeure.value) : entier(parametre('heure_debut'));
  const sport = terrain ? sportParNom(terrain.sport) : null;
  const erreurServeur = lireErreurServeur();

  if (!terrain || !HEURES_MATCH.includes(heure)) {
    form.hidden = true;
    montrerIndisponible('Ce créneau n’existe pas', 'L’adresse ne correspond à aucun terrain ou à aucune heure de match.', null);
    filAriane('fil-ariane', [{ texte: 'Terrains', href: 'index.html' }, { texte: 'Créneau introuvable' }]);
    return;
  }

  champTerrain.value = terrain.terrain_id;
  champHeure.value = heure;
  if (!form.dataset.min) form.dataset.min = terrain.joueurs_min;
  if (!form.dataset.max) form.dataset.max = terrain.joueurs_max;
  if (!form.dataset.sport) form.dataset.sport = terrain.sport;
  const min = parseInt(form.dataset.min, 10);
  const max = parseInt(form.dataset.max, 10);
  const nomSport = form.dataset.sport;

  document.title = `Réserver ${terrain.nom} à ${formatCreneau(heure)} — UIR Sport`;
  filAriane('fil-ariane', [
    { texte: 'Terrains', href: 'index.html' },
    { texte: terrain.sport, href: sport ? lienSport(sport) : null },
    { texte: terrain.nom, href: lienPlanning(terrain) },
    { texte: 'Réservation' }
  ]);
  remplirRecapitulatif();

  const statut = etatCreneau(terrain.terrain_id, heure, maintenantMaroc());
  if (statut !== 'libre') {
    const titre = statut === 'passe' ? 'Ce créneau est déjà passé' : 'Ce créneau est déjà réservé';
    const texte = 'Choisissez une autre heure ou un autre terrain.' +
      (lireStockage(CLES_STOCKAGE.brouillon) ? ' Les joueurs déjà saisis vous seront proposés sur le prochain formulaire.' : '');
    if (erreurServeur) { if (corps) corps.hidden = true; } else { form.hidden = true; }
    montrerIndisponible(titre, texte, terrain);
    return;
  }

  form.setAttribute('novalidate', '');   // contrôles faits ci-dessous, avec des messages clairs
  const texteBouton = bouton.textContent;
  let envoiEnCours = false;

  /* Lignes de joueurs : numérotées à partir de 0, sans trou */
  function lignes() { return $$('.joueur', liste); }

  function renumeroter() {
    lignes().forEach((ligne, i) => {
      ligne.dataset.index = i;
      const numero = $('.joueur-numero', ligne);
      if (numero) numero.textContent = i + 1;
      ['code_etudiant', 'nom', 'carte'].forEach((champ) => {
        const id = `joueurs-${i}-${champ}`;
        const input = $(`input[data-champ="${champ}"]`, ligne);
        const label = $(`label[data-champ="${champ}"]`, ligne);
        const erreur = $(`.champ-erreur[data-champ="${champ}"]`, ligne);
        const aide = $(`.champ-aide[data-champ="${champ}"]`, ligne);
        if (!input) return;
        input.name = id;
        input.id = id;
        if (label) label.htmlFor = id;
        if (erreur) erreur.id = `${id}-erreur`;
        if (aide) aide.id = `${id}-aide`;
        majDescription(input);
      });
      const retirer = $('.bouton-retirer', ligne);
      if (retirer) {
        retirer.hidden = i < min;
        retirer.setAttribute('aria-label', `Retirer le joueur ${i + 1}`);
      }
    });
    const nombre = lignes().length;
    if (boutonAjouter) {
      boutonAjouter.hidden = max <= min;
      boutonAjouter.disabled = nombre >= max;
    }
    if (aideAjouter) {
      aideAjouter.hidden = max <= min;
      aideAjouter.textContent = nombre >= max
        ? `Maximum atteint : ${max} joueurs.`
        : `${nombre} joueurs sur ${max} possibles.`;
    }
  }

  function majDescription(input) {
    const ids = [];
    const aide = document.getElementById(`${input.id}-aide`);
    const erreur = document.getElementById(`${input.id}-erreur`);
    if (aide) ids.push(aide.id);
    if (erreur && !erreur.hidden) ids.push(erreur.id);
    if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
    else input.removeAttribute('aria-describedby');
  }

  function ajouterLigne() {
    if (lignes().length >= max) return null;
    const fragment = modele.content.cloneNode(true);
    const ligne = $('.joueur', fragment);
    if (!ligne) return null;
    liste.append(ligne);
    brancherLigne(ligne);
    renumeroter();
    majCompteur();
    return ligne;
  }

  function retirerLigne(ligne) {
    if (lignes().length <= min) return;
    const index = lignes().indexOf(ligne);
    const apercu = $('.fichier-apercu', ligne);
    if (apercu && apercu.dataset.url) URL.revokeObjectURL(apercu.dataset.url);
    ligne.remove();
    renumeroter();
    majCompteur();
    const suivante = lignes()[Math.min(index, lignes().length - 1)];
    const cible = suivante ? $('input', suivante) : boutonAjouter;
    if (cible) cible.focus();
  }

  function brancherLigne(ligne) {
    const retirer = $('.bouton-retirer', ligne);
    if (retirer) retirer.addEventListener('click', () => retirerLigne(ligne));
    const code = $('input[data-champ="code_etudiant"]', ligne);
    if (code) code.addEventListener('blur', () => { code.value = code.value.trim(); });
    const carte = $('input[data-champ="carte"]', ligne);
    if (carte) carte.addEventListener('change', () => afficherFichier(carte, ligne));
  }

  function afficherFichier(input, ligne) {
    const info = $('.fichier-info', ligne);
    const apercu = $('.fichier-apercu', ligne);
    if (apercu && apercu.dataset.url) { URL.revokeObjectURL(apercu.dataset.url); delete apercu.dataset.url; }
    if (apercu) apercu.replaceChildren();
    effacerErreurChamp(input);
    const fichier = input.files && input.files[0];
    if (!fichier) { if (info) info.textContent = ''; majCompteur(); return; }
    if (info) info.textContent = `${fichier.name}, ${formatTaille(fichier.size)}`;
    const probleme = problemePhoto(fichier, parseInt(ligne.dataset.index, 10) + 1);
    if (probleme) {
      marquerErreurChamp(input, probleme.court);
    } else if (apercu && window.URL && URL.createObjectURL) {
      const url = URL.createObjectURL(fichier);
      apercu.dataset.url = url;
      apercu.append(el('img', { src: url, alt: '' }));
    }
    majCompteur();
  }

  /* Compteur de joueurs complets (feuille de match) */
  function ligneComplete(ligne) {
    const code = $('input[data-champ="code_etudiant"]', ligne);
    const nom = $('input[data-champ="nom"]', ligne);
    const carte = $('input[data-champ="carte"]', ligne);
    return Boolean(code && code.value.trim() && nom && nom.value.trim() && carte && carte.files && carte.files.length);
  }

  function majCompteur() {
    const compteur = document.getElementById('compteur-joueurs');
    const pions = document.getElementById('compteur-pions');
    let complets = 0;
    lignes().forEach((ligne) => {
      const complete = ligneComplete(ligne);
      ligne.classList.toggle('joueur--complet', complete && !ligne.querySelector('[aria-invalid="true"]'));
      if (complete) complets += 1;
    });
    if (compteur) {
      compteur.textContent = min === max
        ? `${complets} joueur${complets > 1 ? 's' : ''} complet${complets > 1 ? 's' : ''} sur ${min}`
        : `${complets} joueur${complets > 1 ? 's' : ''} complet${complets > 1 ? 's' : ''}, de ${min} à ${max} acceptés`;
    }
    if (pions) {
      pions.replaceChildren(...Array.from({ length: max }, (_, i) => el('span', {
        class: 'pion' + (i < complets ? ' pion--plein' : '') + (i >= min ? ' pion--option' : '')
      })));
    }
  }

  /* Erreurs */
  function marquerErreurChamp(input, message) {
    input.setAttribute('aria-invalid', 'true');
    const erreur = document.getElementById(`${input.id}-erreur`);
    if (erreur) { erreur.textContent = message; erreur.hidden = false; }
    majDescription(input);
  }

  function effacerErreurChamp(input) {
    input.removeAttribute('aria-invalid');
    const erreur = document.getElementById(`${input.id}-erreur`);
    if (erreur) { erreur.textContent = ''; erreur.hidden = true; }
    majDescription(input);
  }

  function problemePhoto(fichier, numero) {
    const extension = (fichier.name.split('.').pop() || '').toLowerCase();
    if (!PHOTO_TYPES.includes(fichier.type) || !PHOTO_EXTENSIONS.includes(extension)) {
      return {
        message: `Joueur ${numero} : la photo de la carte doit être une image JPG ou PNG (fichier choisi : ${fichier.name}).`,
        court: 'Format refusé : JPG ou PNG uniquement.'
      };
    }
    if (fichier.size > PHOTO_TAILLE_MAX_MO * 1024 * 1024) {
      return {
        message: `Joueur ${numero} : la photo pèse ${formatTaille(fichier.size)}, le maximum est ${PHOTO_TAILLE_MAX_MO}${ESPACE_INSECABLE}Mo.`,
        court: `Trop lourde : ${formatTaille(fichier.size)} (maximum ${PHOTO_TAILLE_MAX_MO}${ESPACE_INSECABLE}Mo).`
      };
    }
    return null;
  }

  function messageNombreJoueurs(fournis) {
    const verbe = fournis > 1 ? 'fournis' : 'fourni';
    return min === max
      ? `Le ${nomSport} demande exactement ${min} joueurs (${fournis} ${verbe}).`
      : `Le ${nomSport} demande de ${min} à ${max} joueurs (${fournis} ${verbe}).`;
  }

  function valider() {
    const erreurs = [];
    const vides = [];       // { groupe, champ, input }
    const champsEnErreur = [];
    $$('input[aria-invalid]', form).forEach(effacerErreurChamp);

    // 5. Réservations fermées
    const etat = etatReservations();
    if (!etat.ouvert) {
      erreurs.push({ message: `Les réservations sont fermées : elles sont possibles de ${HEURE_OUVERTURE}h à ${HEURE_FERMETURE}h (heure du Maroc).` });
    }

    // 1. Champs obligatoires et formats
    const nom = form.elements.namedItem('responsable_nom');
    const email = form.elements.namedItem('responsable_email');
    if (nom) {
      const v = nom.value.trim();
      if (!v) vides.push({ groupe: 'responsable', champ: 'nom', input: nom });
      else if (v.length < 2 || v.length > 100) {
        erreurs.push({ message: 'Le nom du responsable doit compter entre 2 et 100 caractères.', input: nom });
        champsEnErreur.push([nom, 'Entre 2 et 100 caractères.']);
      }
    }
    if (email) {
      const v = email.value.trim();
      email.value = v;
      if (!v) vides.push({ groupe: 'responsable', champ: 'e-mail', input: email });
      else if (v.length > 150 || (email.validity && email.validity.typeMismatch)) {
        erreurs.push({ message: 'L’adresse e-mail du responsable n’est pas valide (exemple : prenom.nom@exemple.ma).', input: email });
        champsEnErreur.push([email, 'Adresse e-mail non valide.']);
      }
    }

    const codesVus = new Map();
    lignes().forEach((ligne, i) => {
      const numero = i + 1;
      const code = $('input[data-champ="code_etudiant"]', ligne);
      const nomJoueur = $('input[data-champ="nom"]', ligne);
      const carte = $('input[data-champ="carte"]', ligne);
      const groupe = numero;

      const vCode = code.value.trim();
      code.value = vCode;
      if (!vCode) vides.push({ groupe: groupe, champ: 'code étudiant', input: code });
      else if (/\s/.test(vCode)) {
        erreurs.push({ message: `Joueur ${numero} : le code étudiant ne doit pas contenir d’espace.`, input: code });
        champsEnErreur.push([code, 'Sans espace.']);
      } else if (!/^[0-9]{6}$/.test(vCode)) {
        erreurs.push({ message: `Joueur ${numero} : le code étudiant doit contenir exactement 6 chiffres.`, input: code });
        champsEnErreur.push([code, '6 chiffres.']);
      } else if (vCode.length > 20) {
        erreurs.push({ message: `Joueur ${numero} : le code étudiant fait plus de 20 caractères.`, input: code });
        champsEnErreur.push([code, '20 caractères maximum.']);
      } else {
        const cle = normaliserCode(vCode);
        if (!codesVus.has(cle)) codesVus.set(cle, []);
        codesVus.get(cle).push({ numero: numero, input: code, valeur: vCode });
      }

      const vNom = nomJoueur.value.trim();
      if (!vNom) vides.push({ groupe: groupe, champ: 'nom', input: nomJoueur });
      else if (vNom.length > 100) {
        erreurs.push({ message: `Joueur ${numero} : le nom fait plus de 100 caractères.`, input: nomJoueur });
        champsEnErreur.push([nomJoueur, '100 caractères maximum.']);
      }

      // 4. Photo : JPG/PNG et 2 Mo maximum
      const fichier = carte.files && carte.files[0];
      if (!fichier) vides.push({ groupe: groupe, champ: 'photo de la carte', input: carte });
      else {
        const probleme = problemePhoto(fichier, numero);
        if (probleme) {
          erreurs.push({ message: probleme.message, input: carte });
          champsEnErreur.push([carte, probleme.court]);
        }
      }
    });

    if (vides.length) {
      const groupes = [];
      vides.forEach((v) => {
        let g = groupes.find((x) => x.cle === v.groupe);
        if (!g) { g = { cle: v.groupe, champs: [] }; groupes.push(g); }
        g.champs.push(v.champ);
        champsEnErreur.push([v.input, 'Champ obligatoire.']);
      });
      const nomGroupe = (g) => (typeof g.cle === 'number' ? `joueur ${g.cle}` : g.cle);
      let morceaux;
      if (groupes.length <= 2) {
        morceaux = groupes.map((g) => `${nomGroupe(g)} (${g.champs.join(', ')})`);
      } else {
        morceaux = groupes.filter((g) => typeof g.cle !== 'number').map((g) => `${nomGroupe(g)} (${g.champs.join(', ')})`);
        const numeros = groupes.filter((g) => typeof g.cle === 'number').map((g) => g.cle);
        if (numeros.length) morceaux.push(plagesJoueurs(numeros));
      }
      erreurs.splice(etat.ouvert ? 0 : 1, 0, {
        message: `${vides.length === 1 ? 'Un champ obligatoire est vide' : `${vides.length} champs obligatoires sont vides`} : ${listeEnFrancais(morceaux)}. Ils sont signalés en rouge.`,
        input: vides[0].input
      });
    }

    // 2. Nombre de joueurs
    const complets = lignes().filter(ligneComplete).length;
    if (complets < min || complets > max || lignes().length > max) {
      erreurs.push({ message: messageNombreJoueurs(complets) });
    }

    // 3. Codes étudiants en double (sans tenir compte des majuscules ni des espaces)
    codesVus.forEach((occurrences) => {
      if (occurrences.length < 2) return;
      const numeros = occurrences.map((o) => o.numero);
      erreurs.push({
        message: `Le code étudiant ${occurrences[0].valeur} est saisi pour plusieurs joueurs (joueurs ${listeEnFrancais(numeros.map(String))}). Chaque joueur a son propre code.`,
        input: occurrences[1].input
      });
      occurrences.forEach((o) => champsEnErreur.push([o.input, 'Code déjà saisi pour un autre joueur.']));
    });

    champsEnErreur.forEach(([input, message]) => marquerErreurChamp(input, message));
    return erreurs;
  }

  function afficherErreurs(erreurs) {
    const lien = (erreur) => (erreur.input && erreur.input.id
      ? el('a', {
        href: `#${erreur.input.id}`,
        onclick: (evenement) => { evenement.preventDefault(); erreur.input.focus(); }
      }, erreur.message)
      : erreur.message);
    alerte.replaceChildren();
    if (erreurs.length === 1) {
      alerte.append(el('p', null, lien(erreurs[0])));
    } else {
      alerte.append(
        el('p', { class: 'alerte-titre' }, `La réservation n’est pas envoyée. ${erreurs.length} points à corriger :`),
        el('ul', null, erreurs.map((e) => el('li', null, lien(e))))
      );
    }
    alerte.hidden = false;
    if (notePhotos) notePhotos.hidden = true;
    alerte.setAttribute('tabindex', '-1');
    alerte.scrollIntoView({ block: 'start' });
    alerte.focus({ preventScroll: true });
  }

  /* Erreurs renvoyées par la base : message affiché tel quel */
  function lireErreurServeur() {
    const alerteForm = $('.alerte-erreur', form);
    if (!alerteForm) return null;
    const demande = parametre('erreur');
    if (demande) {
      alerteForm.textContent = demande.slice(0, 500);
      alerteForm.hidden = false;
      try {
        const adresse = new URL(window.location.href);
        adresse.searchParams.delete('erreur');
        window.history.replaceState(null, '', adresse.pathname.split('/').pop() + adresse.search);
      } catch (e) { /* adresse non modifiable (fichier local) : sans conséquence */ }
      return alerteForm.textContent;
    }
    const texte = alerteForm.textContent.trim();   // message écrit par le serveur dans le bloc
    if (texte) { alerteForm.hidden = false; return texte; }
    return null;
  }

  /* Brouillon : garde les champs texte pour les retrouver après une erreur.
     Les photos ne peuvent pas être gardées (limite des navigateurs). */
  function sauverBrouillon() {
    ecrireStockage(CLES_STOCKAGE.brouillon, {
      sport: nomSport,
      responsable_nom: (form.elements.namedItem('responsable_nom') || {}).value || '',
      responsable_email: (form.elements.namedItem('responsable_email') || {}).value || '',
      joueurs: lignes().map((ligne) => ({
        code_etudiant: $('input[data-champ="code_etudiant"]', ligne).value,
        nom: $('input[data-champ="nom"]', ligne).value
      }))
    });
  }

  function brouillonUtilisable() {
    const brouillon = lireStockage(CLES_STOCKAGE.brouillon);
    if (!brouillon || brouillon.sport !== nomSport || !Array.isArray(brouillon.joueurs)) return null;
    const rempli = brouillon.joueurs.some((j) => j && (String(j.code_etudiant || '').trim() || String(j.nom || '').trim()));
    return rempli || brouillon.responsable_nom ? brouillon : null;
  }

  function restaurerBrouillon(brouillon) {
    const remplir = (input, valeur) => { if (input && !input.value && valeur) input.value = String(valeur); };
    remplir(form.elements.namedItem('responsable_nom'), brouillon.responsable_nom);
    remplir(form.elements.namedItem('responsable_email'), brouillon.responsable_email);
    const voulu = Math.max(min, Math.min(max, brouillon.joueurs.length));
    while (lignes().length < voulu) { if (!ajouterLigne()) break; }
    lignes().forEach((ligne, i) => {
      const joueur = brouillon.joueurs[i];
      if (!joueur) return;
      remplir($('input[data-champ="code_etudiant"]', ligne), joueur.code_etudiant);
      remplir($('input[data-champ="nom"]', ligne), joueur.nom);
    });
    majCompteur();
  }

  function remplirRecapitulatif() {
    const maintenant = maintenantMaroc();
    const titre = document.getElementById('reserver-titre');
    const chapeau = document.getElementById('reserver-chapeau');
    if (titre) titre.textContent = `Réserver ${terrain.nom} à ${formatCreneau(heure)}`;
    if (chapeau) chapeau.textContent = `Aujourd’hui, ${formatJourLong(maintenant)}, de ${formatCreneau(heure)} à ${formatCreneau(heure + 1)}.`;
    const valeurs = {
      'recap-terrain': terrain.nom,
      'recap-sport': terrain.sport,
      'recap-date': `Aujourd’hui, ${formatJourLong(maintenant)}`,
      'recap-heure': `${formatCreneau(heure)} – ${formatCreneau(heure + 1)}`,
      'recap-joueurs': regleJoueurs(terrain).replace(/^./, (c) => c.toUpperCase())
    };
    Object.keys(valeurs).forEach((id) => { const n = document.getElementById(id); if (n) n.textContent = valeurs[id]; });
    const dessin = document.getElementById('recap-dessin');
    if (dessin && sport) dessin.replaceChildren(dessinTerrain(sport.slug, `${terrain.nom}, vue du dessus`));
  }

  function montrerIndisponible(titre, texte, terrainLien) {
    if (!indisponible) return;
    const t = $('h2', indisponible);
    const p = $('p', indisponible);
    const a = $('a', indisponible);
    if (t) t.textContent = titre;
    if (p) p.textContent = texte;
    if (a) {
      a.href = terrainLien ? lienPlanning(terrainLien) : 'index.html';
      a.textContent = terrainLien ? `Choisir un autre créneau sur ${terrainLien.nom}` : 'Voir tous les terrains';
    }
    indisponible.hidden = false;
  }

  /* Démo : simule la réponse de la base (mêmes messages) */
  function simulerServeur() {
    const maintenant = maintenantMaroc();
    let erreur = null;
    if (!reservationsOuvertes(maintenant)) {
      erreur = `Les réservations sont ouvertes uniquement de ${HEURE_OUVERTURE}h à ${HEURE_FERMETURE}h.`;
    } else if (heure <= maintenant.getUTCHours()) {
      erreur = 'Ce créneau est déjà passé.';
    } else if (reservationDuCreneau(terrain.terrain_id, heure)) {
      erreur = 'Ce créneau est déjà réservé. Choisissez une autre heure ou un autre terrain.';
    } else {
      lignes().some((ligne) => {
        const code = $('input[data-champ="code_etudiant"]', ligne).value.trim();
        const statutJoueur = statutEtudiant(code);
        if (!statutJoueur.bloque) return false;
        erreur = `Refusé : ${prenom(statutJoueur.inscription.nom)} (${code}) a déjà réservé récemment et reste bloqué(e) jusqu’au ${formatDateHeureCourte(statutJoueur.inscription.fin)} (règle des 48 h).`;
        return true;
      });
    }

    if (erreur) {
      window.location.href = `${lienReserver(terrain, heure)}&erreur=${encodeURIComponent(erreur)}`;
      return;
    }

    const code = genererCodeReservation();
    const ajoutees = lireStockage(CLES_STOCKAGE.reservationsDemo) || [];
    ajoutees.push({
      code_reservation: code, terrain_id: terrain.terrain_id, heure_debut: heure,
      cree_a: formatHeure(maintenant), jour: cleJour(maintenant),
      responsable_nom: form.elements.namedItem('responsable_nom').value.trim(),
      responsable_email: form.elements.namedItem('responsable_email').value.trim(),
      joueurs: lignes().map((ligne) => [
        $('input[data-champ="code_etudiant"]', ligne).value.trim(),
        $('input[data-champ="nom"]', ligne).value.trim()
      ])
    });
    ecrireStockage(CLES_STOCKAGE.reservationsDemo, ajoutees);
    window.location.href = `confirmation.html?code=${encodeURIComponent(code)}`;
  }

  /* Mise en route */
  liste.replaceChildren();
  for (let i = 0; i < min; i += 1) ajouterLigne();
  if (boutonAjouter) boutonAjouter.addEventListener('click', () => {
    const ligne = ajouterLigne();
    if (ligne) { const premier = $('input', ligne); if (premier) premier.focus(); }
  });

  const brouillon = brouillonUtilisable();
  if (erreurServeur) {
    if (brouillon) restaurerBrouillon(brouillon);
    if (notePhotos) notePhotos.hidden = false;
  } else if (brouillon && reprise) {
    const n = brouillon.joueurs.filter((j) => j && String(j.code_etudiant || '').trim()).length;
    const texte = $('.reprise-texte', reprise);
    if (texte) texte.textContent = `Vous avez déjà saisi ${n} joueur${n > 1 ? 's' : ''} pour un match de ${nomSport.toLowerCase()} pendant cette visite.`;
    reprise.hidden = false;
    const oui = $('[data-action="reprendre"]', reprise);
    const non = $('[data-action="ignorer"]', reprise);
    if (oui) oui.addEventListener('click', () => { restaurerBrouillon(brouillon); reprise.hidden = true; const p = $('input', liste); if (p) p.focus(); });
    if (non) non.addEventListener('click', () => { effacerStockage(CLES_STOCKAGE.brouillon); reprise.hidden = true; });
  }

  form.addEventListener('input', (evenement) => {
    const cible = evenement.target;
    if (cible instanceof HTMLInputElement && cible.type !== 'file' && cible.getAttribute('aria-invalid')) effacerErreurChamp(cible);
    majCompteur();
  });

  form.addEventListener('submit', (evenement) => {
    if (envoiEnCours) { evenement.preventDefault(); return; }
    const erreurs = valider();
    if (erreurs.length) {
      evenement.preventDefault();
      afficherErreurs(erreurs);
      return;
    }
    // Évite les doubles envois : le bouton est désactivé dès le premier clic valide
    envoiEnCours = true;
    bouton.dataset.envoi = '1';
    bouton.disabled = true;
    bouton.textContent = 'Envoi en cours…';
    alerte.hidden = true;
    sauverBrouillon();
    if (MODE_DEMO) {
      evenement.preventDefault();
      window.setTimeout(simulerServeur, 900);
    }
  });

  // Retour arrière du navigateur : on remet le bouton dans son état normal
  window.addEventListener('pageshow', (evenement) => {
    if (!evenement.persisted) return;
    envoiEnCours = false;
    delete bouton.dataset.envoi;
    bouton.textContent = texteBouton;
    majBoutonsReserver(etatReservations());
  });

  majCompteur();
}

function genererCodeReservation() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const valeurs = new Uint32Array(6);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(valeurs);
  else for (let i = 0; i < valeurs.length; i += 1) valeurs[i] = Math.floor(Math.random() * 1e9);
  return 'UIRS-' + Array.from(valeurs, (v) => alphabet[v % alphabet.length]).join('');
}

/* ---- confirmation.html --------------------------------------------------- */
function pageConfirmation() {
  const page = document.getElementById('page-confirmation');
  if (!page) return;

  effacerStockage(CLES_STOCKAGE.brouillon);   // réservation faite : plus besoin du brouillon

  const code = (parametre('code') || '').trim().toUpperCase();
  const ticket = document.getElementById('confirmation-ticket');
  const vide = document.getElementById('confirmation-vide');
  if (!/^[A-Z0-9-]{4,40}$/.test(code)) {
    if (ticket) ticket.hidden = true;
    if (vide) vide.hidden = false;
    return;
  }

  const champCode = document.getElementById('confirmation-code');
  if (champCode) champCode.textContent = code;

  const reservation = reservationsDuJour().find((r) => r.code_reservation === code);
  const details = document.getElementById('confirmation-details');
  const rappel = document.getElementById('confirmation-rappel');
  const maintenant = maintenantMaroc();

  if (!reservation) {
    if (details) details.hidden = true;
    const blocJoueurs = document.getElementById('confirmation-joueurs-bloc');
    if (blocJoueurs) blocJoueurs.hidden = true;
    if (rappel) rappel.textContent = `Tous les joueurs de cette réservation sont bloqués pendant ${DUREE_BLOCAGE_HEURES} heures à partir de maintenant, quel que soit le sport.`;
    return;
  }

  const terrain = terrainParId(reservation.terrain_id);
  const cree = dateDuJour(0, reservation.cree_a);
  const fin = plusHeures(cree, DUREE_BLOCAGE_HEURES);
  const n = reservation.joueurs.length;
  const valeurs = {
    'confirmation-terrain': terrain ? `${terrain.nom} (${terrain.sport.toLowerCase()})` : '',
    'confirmation-date': `Aujourd’hui, ${formatJourLong(maintenant)}`,
    'confirmation-heure': `${formatCreneau(reservation.heure_debut)} – ${formatCreneau(reservation.heure_debut + 1)}`,
    'confirmation-joueurs': `${n} joueur${n > 1 ? 's' : ''}`,
    'confirmation-responsable': reservation.responsable_nom || ''
  };
  Object.keys(valeurs).forEach((id) => { const noeud = document.getElementById(id); if (noeud) noeud.textContent = valeurs[id]; });

  if (rappel) {
    rappel.textContent = `Les ${n} joueurs de cette réservation ne pourront pas être inscrits dans une autre réservation avant le ${formatJourHeure(fin)}, quel que soit le sport.`;
  }
  const liste = document.getElementById('confirmation-liste');
  if (liste) {
    liste.replaceChildren(...reservation.joueurs.map((j) => el('li', null,
      el('span', { class: 'liste-joueurs-code' }, j[0]), ' ', j[1])));
  }
}

/* ---- eligibilite.html ---------------------------------------------------- */
function pageEligibilite() {
  const page = document.getElementById('page-eligibilite');
  if (!page) return;

  const form = document.getElementById('form-eligibilite');
  const champ = document.getElementById('code_etudiant');
  const resultat = document.getElementById('resultat-eligibilite');
  const demo = document.getElementById('eligibilite-demo');
  if (!form || !champ || !resultat) return;

  if (demo) {
    demo.hidden = !MODE_DEMO;
    if (MODE_DEMO) {
      const exemples = [
        ['2026123', 'bloqué depuis hier'],
        ['2024118', 'inscrit ce soir'],
        ['2026999', 'libre']
      ];
      const liste = $('ul', demo);
      if (liste) {
        liste.replaceChildren(...exemples.map(([code, texte]) => el('li', null,
          el('a', { href: `eligibilite.html?code_etudiant=${code}` }, code), ` : ${texte}`)));
      }
    }
  }

  const erreurChamp = document.getElementById('code_etudiant-erreur');
  form.setAttribute('novalidate', '');
  form.addEventListener('submit', (evenement) => {
    const valeur = champ.value.replace(/\s+/g, '');
    champ.value = valeur;
    let message = '';
    if (!valeur) message = 'Entrez votre code étudiant.';
    else if (!/^[0-9]{6}$/.test(valeur)) message = 'Le code étudiant contient exactement 6 chiffres.';
    else if (valeur.length > 20) message = 'Un code étudiant fait 20 caractères au maximum.';
    if (message) {
      evenement.preventDefault();
      champ.setAttribute('aria-invalid', 'true');
      if (erreurChamp) { erreurChamp.textContent = message; erreurChamp.hidden = false; }
      champ.focus();
    }
  });
  champ.addEventListener('input', () => {
    champ.removeAttribute('aria-invalid');
    if (erreurChamp) erreurChamp.hidden = true;
  });

  const code = (parametre('code_etudiant') || '').replace(/\s+/g, '').slice(0, 20);
  if (!code) return;
  champ.value = code;

  const statut = statutEtudiant(code);
  const etat = etatReservations();
  resultat.className = 'resultat ' + (statut.bloque ? 'resultat--bloque' : 'resultat--libre');
  const contenu = [];

  if (statut.bloque) {
    const x = statut.inscription;
    const terrain = terrainParId(x.terrain_id);
    contenu.push(
      el('p', { class: 'resultat-verdict' }, 'Bloqué'),
      el('h2', null, `Jusqu’au ${formatJourHeure(x.fin)}`),
      el('p', null, `${x.nom} (${x.code}) figure dans une réservation faite le ${formatJourHeure(x.cree)}` +
        `${terrain ? ` pour ${terrain.nom}` : ''}. La règle des ${DUREE_BLOCAGE_HEURES} heures s’applique à tous les sports.`),
      el('p', { class: 'resultat-compte' }, `Encore ${formatDuree(x.fin - etat.maintenant)}.`)
    );
  } else {
    contenu.push(
      el('p', { class: 'resultat-verdict' }, 'Peut réserver'),
      el('h2', null, `Le code ${code} peut être inscrit dans une réservation`),
      el('p', null, statut.inscription
        ? `Sa dernière réservation date du ${formatJourHeure(statut.inscription.cree)} : le blocage de ${DUREE_BLOCAGE_HEURES} heures est terminé depuis le ${formatJourHeure(statut.inscription.fin)}.`
        : `Ce code n’apparaît dans aucune réservation des ${DUREE_BLOCAGE_HEURES} dernières heures.`),
      el('p', { class: 'resultat-compte' }, etat.ouvert
        ? `Réservations ouvertes jusqu’à ${HEURE_FERMETURE}h.`
        : `${texteFerme(etat.maintenant)}.`)
    );
  }
  resultat.replaceChildren(...contenu);
  resultat.hidden = false;
}

/* ---- admin.html ---------------------------------------------------------- */
function pageAdmin() {
  const page = document.getElementById('page-admin');
  if (!page) return;

  const filtreSport = document.getElementById('filtre-sport');
  const recherche = document.getElementById('recherche-bloque');
  const corpsReservations = document.getElementById('admin-reservations');
  const corpsBloques = document.getElementById('admin-bloques');
  const videReservations = document.getElementById('admin-reservations-vide');
  const videBloques = document.getElementById('admin-bloques-vide');

  if (filtreSport) {
    filtreSport.replaceChildren(el('option', { value: '' }, 'Tous les sports'),
      ...SPORTS.map((s) => el('option', { value: s.nom }, s.nom)));
  }

  function statistiques(etat) {
    const reservations = reservationsDuJour();
    const totalCreneaux = DONNEES_DEMO.terrains.length * HEURES_MATCH.length;
    const joueurs = reservations.reduce((n, r) => n + r.joueurs.length, 0);
    const bloques = etudiantsBloques().length;
    const valeurs = {
      'stat-reservations': reservations.length,
      'stat-creneaux': `${reservations.length} sur ${totalCreneaux}`,
      'stat-taux': `${Math.round((reservations.length / totalCreneaux) * 100)}${ESPACE_INSECABLE}% d’occupation`,
      'stat-joueurs': joueurs,
      'stat-bloques': bloques
    };
    Object.keys(valeurs).forEach((id) => { const n = document.getElementById(id); if (n) n.textContent = valeurs[id]; });

    const parSport = document.getElementById('stat-par-sport');
    if (parSport) {
      parSport.replaceChildren(...SPORTS.map((sport) => {
        const terrains = terrainsDuSport(sport.nom);
        const capacite = terrains.length * HEURES_MATCH.length;
        const pris = reservations.filter((r) => terrains.some((t) => t.terrain_id === r.terrain_id)).length;
        const part = capacite ? Math.round((pris / capacite) * 100) : 0;
        const barre = el('span', { class: 'barre-remplie' });
        barre.style.setProperty('--part', `${part}%`);
        return el('li', null,
          el('span', { class: 'barre-nom' }, sport.nom),
          el('span', { class: 'barre', 'aria-hidden': 'true' }, barre),
          el('span', { class: 'barre-valeur' }, `${pris} sur ${capacite}`));
      }));
    }
    const maj = document.getElementById('admin-maj');
    if (maj) maj.textContent = formatHeure(etat.maintenant);
  }

  function tableauReservations(etat) {
    if (!corpsReservations) return;
    const sportChoisi = filtreSport ? filtreSport.value : '';
    const reservations = reservationsDuJour()
      .filter((r) => { const t = terrainParId(r.terrain_id); return t && (!sportChoisi || t.sport === sportChoisi); })
      .sort((a, b) => a.heure_debut - b.heure_debut || a.terrain_id - b.terrain_id);

    corpsReservations.replaceChildren();
    reservations.forEach((r, index) => {
      const terrain = terrainParId(r.terrain_id);
      const idPanneau = `cartes-${index}`;
      const statut = etatCreneau(r.terrain_id, r.heure_debut, etat.maintenant);
      const boutonCartes = el('button', {
        type: 'button', class: 'bouton bouton--discret', 'aria-expanded': 'false', 'aria-controls': idPanneau
      }, 'Voir les cartes');
      const ligne = el('tr', null,
        el('td', { 'data-libelle': 'Heure' }, el('strong', null, formatCreneau(r.heure_debut)),
          statut === 'passe' ? el('span', { class: 'etiquette' }, 'joué') : null),
        el('td', { 'data-libelle': 'Terrain' }, terrain.nom),
        el('td', { 'data-libelle': 'Code' }, el('span', { class: 'code' }, r.code_reservation)),
        el('td', { 'data-libelle': 'Responsable' }, r.responsable_nom, el('br'),
          el('a', { href: `mailto:${r.responsable_email}`, class: 'lien-discret' }, r.responsable_email)),
        el('td', { 'data-libelle': 'Joueurs' }, `${r.joueurs.length}`),
        el('td', { 'data-libelle': 'Réservé à' }, r.cree_a),
        el('td', { class: 'cellule-action' }, boutonCartes)
      );
      const panneau = el('tr', { class: 'ligne-cartes', id: idPanneau, hidden: true },
        el('td', { colspan: '7' },
          el('p', { class: 'cartes-titre' }, `Cartes étudiant, ${terrain.nom} à ${formatCreneau(r.heure_debut)}`),
          el('ul', { class: 'cartes-joueurs' }, r.joueurs.map((j) => el('li', null,
            el('figure', { class: 'carte-joueur' },
              j[2] ? el('a', { class: 'carte-joueur-image', href: j[2], target: '_blank', rel: 'noopener' },
                el('img', { src: j[2], alt: `Carte étudiant de ${j[1]}`, loading: 'lazy', style: 'width:100%;height:auto;display:block' })) :
              el('div', { class: 'carte-joueur-image', html: '<svg viewBox="0 0 86 54" aria-hidden="true" focusable="false"><rect x="1" y="1" width="84" height="52" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="20" cy="22" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M9 42c2-7 7-10 11-10s9 3 11 10" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M40 18h34M40 27h26M40 36h30" stroke="currentColor" stroke-width="1.5"/></svg>' },
                el('span', null, MODE_DEMO ? 'Photo de démonstration' : 'Photo de la carte')),
              el('figcaption', null, el('strong', null, j[1]), el('span', { class: 'code' }, j[0]))
            ))))
        ));
      boutonCartes.addEventListener('click', () => {
        const ouvert = boutonCartes.getAttribute('aria-expanded') === 'true';
        boutonCartes.setAttribute('aria-expanded', String(!ouvert));
        boutonCartes.textContent = ouvert ? 'Voir les cartes' : 'Masquer les cartes';
        panneau.hidden = ouvert;
      });
      corpsReservations.append(ligne, panneau);
    });
    if (videReservations) videReservations.hidden = reservations.length > 0;
  }

  function tableauBloques(etat) {
    if (!corpsBloques) return;
    const filtre = recherche ? normaliserCode(recherche.value) : '';
    const bloques = etudiantsBloques().filter((x) => !filtre ||
      normaliserCode(x.code).includes(filtre) || normaliserCode(x.nom).includes(filtre));
    corpsBloques.replaceChildren(...bloques.map((x) => {
      const terrain = terrainParId(x.terrain_id);
      return el('tr', null,
        el('td', { 'data-libelle': 'Code' }, el('span', { class: 'code' }, x.code)),
        el('td', { 'data-libelle': 'Nom' }, x.nom),
        el('td', { 'data-libelle': 'Bloqué jusqu’au' }, formatJourHeure(x.fin)),
        el('td', { 'data-libelle': 'Reste' }, formatDuree(x.fin - etat.maintenant)),
        el('td', { 'data-libelle': 'Réservation' }, terrain ? `${terrain.nom}, ${formatJourLong(x.cree)}` : x.code_reservation)
      );
    }));
    if (videBloques) videBloques.hidden = bloques.length > 0;
  }

  if (filtreSport) filtreSport.addEventListener('change', () => tableauReservations(etatReservations()));
  if (recherche) recherche.addEventListener('input', () => tableauBloques(etatReservations()));

  rafraichisseurs.push((etat) => {
    statistiques(etat);
    tableauReservations(etat);
    tableauBloques(etat);
  });
}

/* --------------------------------------------------------------------------
   DÉMARRAGE
   -------------------------------------------------------------------------- */
function demarrer() {
  initCommun();
  pageAccueil();
  pageSport();
  pagePlanning();
  pageReserver();
  pageConfirmation();
  pageEligibilite();
  pageAdmin();
  tic();
  window.setInterval(tic, 30000);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer);
else demarrer();
