"""
UIR Sport - application Flask (le site web)

Relie les pages HTML/CSS/JS aux services Azure :
  - Azure SQL Database : terrains, réservations, joueurs, blocages (procédure sp_Reserver)
  - Blob Storage       : photos des cartes étudiants (conteneur privé "cartes-etudiants")
  - Azure Function     : email de confirmation + levée du blocage (appelée après une réservation)

Routes :
  /                  -> index.html
  /<page>.html       -> les pages publiques du dossier templates/
  /donnees.js        -> données publiques pour le JavaScript (window.DONNEES_SERVEUR)
  /admin.html        -> page admin (authentification HTTP Basic)
  /admin/donnees.js  -> données admin : emails + liens temporaires (SAS) vers les cartes
  POST /reserver     -> enregistre une réservation

Variables d'environnement : voir .env.example
"""

import json
import logging
import os
import re
import secrets
import threading
from contextlib import closing
from datetime import datetime, timedelta, timezone
from functools import wraps
from urllib.parse import parse_qsl, urlencode, urlsplit
from zoneinfo import ZoneInfo

import requests
from azure.storage.blob import BlobSasPermissions, BlobServiceClient, ContentSettings, generate_blob_sas
from dotenv import load_dotenv
from flask import Flask, Response, abort, redirect, request, send_from_directory
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from werkzeug.middleware.proxy_fix import ProxyFix

from sql_azure import ERREURS_SQL, connexion_sql, message_metier

load_dotenv()  # lit le fichier .env en local (sans effet sur Azure)

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.config["MAX_CONTENT_LENGTH"] = 40 * 1024 * 1024  # 14 photos x 2 Mo + marge
# App Service place un proxy devant l'application : l'IP du client arrive dans X-Forwarded-For.
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("uir-sport")

# Limites par adresse IP. Stockage en mémoire : chaque worker gunicorn a son propre
# compteur (suffisant pour ce projet ; Redis serait nécessaire avec plusieurs instances).
limiter = Limiter(
    get_remote_address, app=app, default_limits=[], storage_uri=os.environ.get("RATELIMIT_STORAGE_URI", "memory://")
)

DOSSIER_PAGES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "templates")
# Nom de page dans l'URL -> fichier servi. Le nom du fichier vient de ce dictionnaire,
# jamais de l'URL : aucun chemin choisi par l'utilisateur n'arrive jusqu'au disque.
PAGES_PUBLIQUES = {
    page: f"{page}.html" for page in ("index", "sport", "planning", "reserver", "confirmation", "eligibilite")
}
CONTENEUR_CARTES = "cartes-etudiants"
FUSEAU_MAROC = ZoneInfo("Africa/Casablanca")
PHOTO_MAX_OCTETS = 2 * 1024 * 1024
MAX_JOUEURS = 14
ALPHABET_CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # sans 0/O ni 1/I

RE_CODE_ETUDIANT = re.compile(r"[0-9]{6}")
RE_CODE_RESERVATION = re.compile(f"[{ALPHABET_CODE}]{{6}}")
# Les points sont exclus des classes de caractères : pas de retour arrière quadratique (ReDoS).
RE_EMAIL = re.compile(r"[^@\s.]+(?:\.[^@\s.]+)*@[^@\s.]+(?:\.[^@\s.]+)+")

# Signatures de fichier : on vérifie le contenu réel, pas seulement l'extension
SIGNATURES_PHOTO = {
    b"\xff\xd8\xff": ("jpg", "image/jpeg"),
    b"\x89PNG\r\n\x1a\n": ("png", "image/png"),
}

CSP = (
    "default-src 'self'; img-src 'self' data: blob: https://*.blob.core.windows.net; "
    "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)


# ---------------------------------------------------------------------------
# Outils
# ---------------------------------------------------------------------------
def maintenant_maroc() -> datetime:
    return datetime.now(FUSEAU_MAROC)


def lignes_en_dicts(cur) -> list[dict]:
    colonnes = [c[0] for c in cur.description]
    return [dict(zip(colonnes, ligne, strict=True)) for ligne in cur.fetchall()]


def service_blob() -> BlobServiceClient:
    return BlobServiceClient.from_connection_string(os.environ["STORAGE_CONN"])


def lien_temporaire_carte(service: BlobServiceClient, chemin_blob: str) -> str:
    """Lien de lecture valable 1 h vers une carte du conteneur PRIVÉ (SAS)."""
    sas = generate_blob_sas(
        account_name=service.account_name,
        container_name=CONTENEUR_CARTES,
        blob_name=chemin_blob,
        account_key=service.credential.account_key,
        permission=BlobSasPermissions(read=True),
        expiry=datetime.now(timezone.utc) + timedelta(hours=1),
    )
    return f"{service.url}{CONTENEUR_CARTES}/{chemin_blob}?{sas}"


def generer_code_reservation() -> str:
    return "".join(secrets.choice(ALPHABET_CODE) for _ in range(6))


def type_photo(contenu: bytes) -> tuple[str, str] | None:
    """('jpg', 'image/jpeg') ou ('png', 'image/png') d'après les premiers octets, sinon None."""
    for signature, resultat in SIGNATURES_PHOTO.items():
        if contenu.startswith(signature):
            return resultat
    return None


# ---------------------------------------------------------------------------
# En-têtes de sécurité (toutes les réponses)
# ---------------------------------------------------------------------------
@app.after_request
def entetes_securite(reponse: Response) -> Response:
    reponse.headers["Content-Security-Policy"] = CSP
    reponse.headers["X-Content-Type-Options"] = "nosniff"
    reponse.headers["X-Frame-Options"] = "DENY"
    # Les URL contiennent des codes de réservation et des liens SAS : on ne les transmet pas à d'autres sites.
    reponse.headers["Referrer-Policy"] = "same-origin"
    reponse.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    reponse.headers["Strict-Transport-Security"] = "max-age=31536000"
    return reponse


# ---------------------------------------------------------------------------
# Protection de la page admin
# ---------------------------------------------------------------------------
def admin_requis(vue):
    @wraps(vue)
    def verifier(*args, **kwargs):
        attendu = os.environ.get("ADMIN_PASSWORD")
        auth = request.authorization
        if (
            not attendu
            or not auth
            or auth.username != "admin"
            or not secrets.compare_digest(auth.password or "", attendu)
        ):
            return Response(
                "Accès réservé au service des sports.",
                401,
                {"WWW-Authenticate": 'Basic realm="UIR Sport admin", charset="UTF-8"'},
            )
        return vue(*args, **kwargs)

    return verifier


# ---------------------------------------------------------------------------
# Lecture des données pour le JavaScript
# ---------------------------------------------------------------------------
TERRAINS_SECOURS = [  # utilisés seulement si la base ne répond pas
    {"terrain_id": 1, "nom": "Foot 1", "sport": "Football", "joueurs_min": 14, "joueurs_max": 14},
    {"terrain_id": 2, "nom": "Foot 2", "sport": "Football", "joueurs_min": 14, "joueurs_max": 14},
    {"terrain_id": 3, "nom": "Basket 1", "sport": "Basket", "joueurs_min": 10, "joueurs_max": 10},
    {"terrain_id": 4, "nom": "Basket 2", "sport": "Basket", "joueurs_min": 10, "joueurs_max": 10},
    {"terrain_id": 5, "nom": "Tennis 1", "sport": "Tennis", "joueurs_min": 2, "joueurs_max": 4},
    {"terrain_id": 6, "nom": "Tennis 2", "sport": "Tennis", "joueurs_min": 2, "joueurs_max": 4},
    {"terrain_id": 7, "nom": "Padel 1", "sport": "Padel", "joueurs_min": 2, "joueurs_max": 4},
    {"terrain_id": 8, "nom": "Padel 2", "sport": "Padel", "joueurs_min": 2, "joueurs_max": 4},
]
PARAMETRES_DEFAUT = {"resa_heure_ouverture": 8, "resa_heure_fermeture": 14, "mode_demo": False}

SQL_BLOCAGES = """SELECT b.code_etudiant, b.nom, r.code_reservation, r.terrain_id, r.heure_debut,
       CAST(b.bloque_depuis  AT TIME ZONE 'UTC' AT TIME ZONE 'Morocco Standard Time' AS DATETIME2(0)) AS bloque_depuis,
       CAST(b.bloque_jusqu_a AT TIME ZONE 'UTC' AT TIME ZONE 'Morocco Standard Time' AS DATETIME2(0)) AS bloque_jusqu_a
FROM Blocages b JOIN Reservations r ON r.id = b.reservation_id
WHERE b.bloque_jusqu_a > SYSUTCDATETIME()"""


def lire_donnees(admin: bool, code_reservation: str | None = None, code_etudiant: str | None = None) -> dict:
    """Données de la journée.

    Version publique (admin=False) : uniquement les créneaux occupés, sans nom ni code.
    Deux exceptions, demandées explicitement par l'URL :
      - code_reservation : le détail de CETTE réservation (page de confirmation) ;
      - code_etudiant    : le blocage de CET étudiant, sans son nom (page « Puis-je jouer ? »).
    Version admin : tout, avec les emails et des liens SAS vers les cartes.
    """
    aujourd_hui = maintenant_maroc().date()
    with closing(connexion_sql()) as conn:
        cur = conn.cursor()

        cur.execute("""SELECT t.id AS terrain_id, t.nom, s.nom AS sport, s.joueurs_min, s.joueurs_max
                       FROM Terrains t JOIN Sports s ON s.id = t.sport_id
                       WHERE t.actif = 1 ORDER BY t.id""")
        terrains = lignes_en_dicts(cur)

        cur.execute("SELECT resa_heure_ouverture, resa_heure_fermeture, mode_demo FROM Parametres WHERE id = 1")
        p = cur.fetchone()
        parametres = (
            {"resa_heure_ouverture": int(p[0]), "resa_heure_fermeture": int(p[1]), "mode_demo": bool(p[2])}
            if p
            else dict(PARAMETRES_DEFAUT)
        )

        cur.execute(
            """SELECT r.id, r.code_reservation, r.terrain_id, r.heure_debut,
                              r.responsable_nom, r.responsable_email,
                              CAST(r.date_creation AT TIME ZONE 'UTC'
                                   AT TIME ZONE 'Morocco Standard Time' AS DATETIME2(0)) AS cree
                       FROM Reservations r WHERE r.date_resa = ?
                       ORDER BY r.heure_debut, r.terrain_id""",
            aujourd_hui,
        )
        reservations = lignes_en_dicts(cur)

        joueurs = []
        if admin or code_reservation:
            cur.execute(
                """SELECT j.reservation_id, j.code_etudiant, j.nom, j.carte_blob
                           FROM Joueurs j JOIN Reservations r ON r.id = j.reservation_id
                           WHERE r.date_resa = ? ORDER BY j.id""",
                aujourd_hui,
            )
            joueurs = lignes_en_dicts(cur)

        bloques = []
        if admin:
            cur.execute(SQL_BLOCAGES)
            bloques = lignes_en_dicts(cur)
        elif code_etudiant:
            cur.execute(SQL_BLOCAGES + " AND b.code_etudiant = ?", code_etudiant)
            bloques = lignes_en_dicts(cur)

    service = service_blob() if admin else None
    par_reservation: dict[int, list] = {}
    for j in joueurs:
        entree = [j["code_etudiant"], j["nom"]]
        if admin:
            entree.append(lien_temporaire_carte(service, j["carte_blob"]))
        par_reservation.setdefault(j["reservation_id"], []).append(entree)

    reservations_du_jour = []
    for r in reservations:
        resa = {
            "terrain_id": r["terrain_id"],
            "heure_debut": int(r["heure_debut"]),
            "cree_a": r["cree"].strftime("%H:%M"),
            "joueurs": [],
        }
        if admin or r["code_reservation"] == code_reservation:
            resa.update(
                code_reservation=r["code_reservation"],
                responsable_nom=r["responsable_nom"],
                joueurs=par_reservation.get(r["id"], []),
            )
        if admin:
            resa["responsable_email"] = r["responsable_email"]
        reservations_du_jour.append(resa)

    for b in bloques:
        b["heure_debut"] = int(b["heure_debut"])
        b["bloque_depuis"] = b["bloque_depuis"].strftime("%Y-%m-%dT%H:%M")
        b["bloque_jusqu_a"] = b["bloque_jusqu_a"].strftime("%Y-%m-%dT%H:%M")
        if not admin:  # le public n'apprend ni le nom, ni la réservation, ni le terrain
            b.update(nom="Ce code étudiant", code_reservation=None, terrain_id=None)

    return {
        "terrains": terrains,
        "parametres": parametres,
        "reservations_du_jour": reservations_du_jour,
        "reservations_precedentes": [],
        "bloques": bloques,
    }


def reponse_js(donnees: dict) -> Response:
    corps = "window.DONNEES_SERVEUR = " + json.dumps(donnees, ensure_ascii=False) + ";\n"
    return Response(corps, mimetype="application/javascript", headers={"Cache-Control": "no-store"})


def donnees_ou_secours(admin: bool, **filtres) -> Response:
    try:
        return reponse_js(lire_donnees(admin, **filtres))
    except Exception:
        log.exception("Lecture des données impossible")
        return reponse_js(
            {
                "terrains": TERRAINS_SECOURS,
                "parametres": dict(PARAMETRES_DEFAUT),
                "reservations_du_jour": [],
                "reservations_precedentes": [],
                "bloques": [],
                "indisponible": True,
            }
        )


def parametre_valide(nom: str, motif: re.Pattern) -> str | None:
    valeur = request.args.get(nom, "")
    return valeur if motif.fullmatch(valeur) else None


# ---------------------------------------------------------------------------
# Routes : pages et données
# ---------------------------------------------------------------------------
@app.route("/")
def accueil():
    return send_from_directory(DOSSIER_PAGES, "index.html")


@app.route("/<page>.html")
def page_html(page):
    nom = PAGES_PUBLIQUES.get(page)
    if nom is None:
        abort(404)

    # Ces deux pages ont besoin d'une donnée précise : on la transmet au script donnees.js
    # (valeur vérifiée par une expression régulière avant d'être réécrite dans la page).
    filtre = None
    if nom == "confirmation.html":
        code = parametre_valide("code", RE_CODE_RESERVATION)
        filtre = {"code": code} if code else None
    elif nom == "eligibilite.html":
        code = parametre_valide("code_etudiant", RE_CODE_ETUDIANT)
        filtre = {"code_etudiant": code} if code else None

    if not filtre:
        return send_from_directory(DOSSIER_PAGES, nom)
    with open(os.path.join(DOSSIER_PAGES, nom), encoding="utf-8") as fichier:
        html = fichier.read().replace('src="donnees.js"', f'src="donnees.js?{urlencode(filtre)}"', 1)
    return Response(html, mimetype="text/html")


@app.route("/admin.html")
@limiter.limit("30 per minute")
@admin_requis
def page_admin():
    return send_from_directory(DOSSIER_PAGES, "admin.html")


@app.route("/donnees.js")
@limiter.limit("300 per minute")
def donnees_publiques():
    return donnees_ou_secours(
        admin=False,
        code_reservation=parametre_valide("code", RE_CODE_RESERVATION),
        code_etudiant=parametre_valide("code_etudiant", RE_CODE_ETUDIANT),
    )


@app.route("/admin/donnees.js")
@limiter.limit("30 per minute")
@admin_requis
def donnees_admin():
    return donnees_ou_secours(admin=True)


# ---------------------------------------------------------------------------
# Route : réservation
# ---------------------------------------------------------------------------
class FormulaireInvalide(Exception):
    """Erreur de saisie : le message est affiché tel quel à l'étudiant."""


def retour_erreur(terrain_id: str, heure_debut: str, message: str):
    return redirect(
        "/reserver.html?"
        + urlencode({"terrain_id": terrain_id or "", "heure_debut": heure_debut or "", "erreur": message})
    )


def lire_joueurs(formulaire, fichiers, code: str) -> tuple[list[dict], list[tuple]]:
    """Lit les champs joueurs-0-..., joueurs-1-... et vérifie chaque joueur.
    Renvoie (joueurs pour sp_Reserver, photos à envoyer dans Blob Storage)."""
    joueurs, photos = [], []
    for i in range(MAX_JOUEURS + 1):
        code_etudiant = formulaire.get(f"joueurs-{i}-code_etudiant")
        if code_etudiant is None:
            break
        if i == MAX_JOUEURS:
            raise FormulaireInvalide(f"{MAX_JOUEURS} joueurs au maximum par réservation.")

        numero = i + 1
        code_etudiant = re.sub(r"\s+", "", code_etudiant)
        nom = formulaire.get(f"joueurs-{i}-nom", "").strip()
        fichier = fichiers.get(f"joueurs-{i}-carte")

        if not RE_CODE_ETUDIANT.fullmatch(code_etudiant):
            raise FormulaireInvalide("Le code étudiant doit contenir exactement 6 chiffres.")
        if not 2 <= len(nom) <= 100:
            raise FormulaireInvalide(f"Joueur {numero} : le nom doit compter entre 2 et 100 caractères.")
        if not fichier or not fichier.filename:
            raise FormulaireInvalide(
                "Chaque joueur doit fournir son code étudiant, son nom et la photo de sa carte étudiant."
            )

        contenu = fichier.read(PHOTO_MAX_OCTETS + 1)
        if len(contenu) > PHOTO_MAX_OCTETS:
            raise FormulaireInvalide(f"Joueur {numero} : la photo dépasse 2 Mo.")
        detecte = type_photo(contenu)
        if detecte is None:
            raise FormulaireInvalide(f"Joueur {numero} : la photo doit être une image JPG ou PNG.")

        extension, type_mime = detecte
        chemin = f"{code}/{code_etudiant}.{extension}"
        joueurs.append({"code_etudiant": code_etudiant, "nom": nom, "carte_blob": chemin})
        photos.append((chemin, contenu, type_mime))
    return joueurs, photos


def appeler_function(code: str) -> None:
    """Prévient l'Azure Function (email + programmation de la levée du blocage).
    Exécuté en arrière-plan pour ne pas faire attendre l'étudiant."""
    url = os.environ.get("FUNCTION_URL")
    if not url:
        log.info("FUNCTION_URL non définie : pas d'appel à la Function pour %s", code)
        return
    try:
        r = requests.post(url, json={"code_reservation": code}, timeout=60)
        log.info("Function appelée pour %s : HTTP %s", code, r.status_code)
    except requests.RequestException as erreur:
        log.error("Appel de la Function impossible pour %s : %s", code, type(erreur).__name__)


@app.route("/reserver", methods=["POST"])
@limiter.limit("60 per hour")  # large : tout le campus peut sortir par la même IP (NAT)
def reserver():
    f = request.form
    terrain_id = f.get("terrain_id", "").strip()
    heure_debut = f.get("heure_debut", "").strip()
    responsable_nom = f.get("responsable_nom", "").strip()
    responsable_email = f.get("responsable_email", "").strip()
    code = generer_code_reservation()

    try:
        if not terrain_id.isdigit() or not heure_debut.isdigit():
            raise FormulaireInvalide("Formulaire incomplet ou invalide.")
        if not 2 <= len(responsable_nom) <= 100:
            raise FormulaireInvalide("Le nom du responsable doit compter entre 2 et 100 caractères.")
        if len(responsable_email) > 150 or not RE_EMAIL.fullmatch(responsable_email):
            raise FormulaireInvalide("L'adresse e-mail du responsable n'est pas valide.")
        joueurs, photos = lire_joueurs(f, request.files, code)
    except FormulaireInvalide as erreur:
        return retour_erreur(terrain_id, heure_debut, str(erreur))

    # 1) La base vérifie TOUTES les règles métier et enregistre (ou refuse avec un message clair)
    try:
        with closing(connexion_sql()) as conn:
            cur = conn.cursor()
            cur.execute(
                "EXEC sp_Reserver ?, ?, ?, ?, ?, ?, ?, ?",
                code,
                int(terrain_id),
                maintenant_maroc().date(),
                int(heure_debut),
                responsable_nom,
                responsable_email,
                json.dumps(joueurs, ensure_ascii=False),
                int(os.environ.get("DUREE_BLOCAGE_MIN", "2880")),
            )
            cur.fetchall()  # lit le résultat (reservation_id, code_reservation)
    except ERREURS_SQL as erreur:
        message = message_metier(erreur)
        if message is None:
            log.exception("Erreur technique pendant la réservation")
            message = "Erreur technique (la base démarre peut-être). Réessayez dans une minute."
        return retour_erreur(terrain_id, heure_debut, message)

    # 2) Réservation acceptée : envoi des cartes dans le conteneur privé
    try:
        conteneur = service_blob().get_container_client(CONTENEUR_CARTES)
        for chemin, contenu, type_mime in photos:
            conteneur.upload_blob(
                chemin, contenu, overwrite=True, content_settings=ContentSettings(content_type=type_mime)
            )
    except Exception:
        log.exception("Envoi des cartes impossible pour %s (réservation enregistrée)", code)

    # 3) Email + programmation de la levée du blocage (Azure Function), en arrière-plan
    threading.Thread(target=appeler_function, args=(code,), daemon=True).start()

    return redirect(f"/confirmation.html?code={code}")


@app.errorhandler(413)
def trop_gros(_erreur):
    # Envoi trop volumineux : retour au formulaire, en ne gardant que terrain et heure.
    # On ne redirige jamais vers le chemin du Referer (sinon : redirection ouverte, CWE-601).
    params = dict(parse_qsl(urlsplit(request.referrer or "").query))
    return retour_erreur(
        params.get("terrain_id", ""),
        params.get("heure_debut", ""),
        "Les photos sont trop lourdes (2 Mo maximum par carte).",
    )


@app.errorhandler(429)
def trop_de_requetes(_erreur):
    return Response(
        "Trop de requêtes. Réessayez dans quelques minutes.", 429, {"Retry-After": "600"}, mimetype="text/plain"
    )


if __name__ == "__main__":
    # Serveur de développement uniquement (en production : gunicorn).
    app.run(debug=os.environ.get("FLASK_DEBUG") == "1")
