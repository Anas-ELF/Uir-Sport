"""
UIR Sport - Azure Function App (Python, modèle de programmation v2)

Cette Function App gère tout ce qui dépend du TEMPS ("l'horaire") :

  1. envoyer_confirmation  (déclencheur HTTP)
       Appelée par le site Flask juste après une réservation réussie.
       - envoie l'email de confirmation (Azure Communication Services Email)
       - PROGRAMME la levée du blocage 48 h plus tard
       - PROGRAMME le rappel 1 h avant le match
       La programmation se fait en déposant un message "invisible" dans une
       file d'attente (Queue) : le message ne réapparaît qu'à l'heure voulue.

  2. lever_blocage  (déclencheur Queue "fin-blocage")
       Se réveille AUTOMATIQUEMENT 48 h après la réservation
       -> supprime les joueurs de la table Blocages : ils peuvent rejouer ;
       -> supprime les photos des cartes de cette réservation (elles ne servent
          qu'au contrôle le jour du match : on ne les garde pas plus longtemps).

  3. envoyer_rappel  (déclencheur Queue "rappel")
       Se réveille AUTOMATIQUEMENT 1 h avant le match
       -> envoie un email de rappel.

Pourquoi des messages programmés plutôt qu'un Timer toutes les 5 minutes ?
  La base Azure SQL gratuite (serverless) se met en pause quand personne ne
  l'utilise. Un Timer qui l'interroge toutes les 5 minutes l'empêcherait de
  dormir et épuiserait le quota gratuit (100 000 vCore-secondes) en quelques
  jours. Ici, la Function ne se réveille QUE quand il y a quelque chose à faire.

Variables d'environnement (Function App > Settings > Environment variables) :
  SQL_CONN    Driver={ODBC Driver 18 for SQL Server};Server=tcp:<serveur>.database.windows.net,1433;
              Database=<base>;Uid=<login>;Pwd=<mot de passe>;Encrypt=yes;TrustServerCertificate=no;
              Connection Timeout=60;
  QUEUE_CONN  chaîne de connexion du compte de stockage (files d'attente ET conteneur des cartes)
  ACS_CONN    chaîne de connexion de la ressource Communication Service (> Keys)
  SENDER      adresse d'envoi, ex. DoNotReply@xxxxxxxx.azurecomm.net
"""

import html
import json
import logging
import os
from contextlib import closing
from datetime import datetime, timezone

import azure.functions as func
from azure.communication.email import EmailClient
from azure.core.exceptions import ResourceExistsError
from azure.storage.blob import ContainerClient
from azure.storage.queue import QueueClient, TextBase64EncodePolicy

import sql_azure  # connexion SQL avec ou sans pilote ODBC (Azure Functions n'a pas le pilote)

app = func.FunctionApp()

FILE_FIN_BLOCAGE = "fin-blocage"
FILE_RAPPEL = "rappel"
CONTENEUR_CARTES = "cartes-etudiants"
DELAI_MAX_FILE = 7 * 24 * 3600 - 60  # une file Azure accepte au plus 7 jours de délai


# ---------------------------------------------------------------------------
# Outils communs
# ---------------------------------------------------------------------------
def connexion_sql():
    """Connexion SQL (4 essais espacés de 20 s : la base gratuite peut être en pause)."""
    return sql_azure.connexion_sql(tentatives=4, pause=20)


def lire_reservation(cur, *, code_reservation: str = None, reservation_id: int = None) -> dict | None:
    """Lit une réservation dans la vue v_PourFunction et la renvoie sous forme de dict."""
    if code_reservation is not None:
        cur.execute("SELECT * FROM v_PourFunction WHERE code_reservation = ?", code_reservation)
    else:
        cur.execute("SELECT * FROM v_PourFunction WHERE reservation_id = ?", reservation_id)
    ligne = cur.fetchone()
    if ligne is None:
        return None
    colonnes = [c[0] for c in cur.description]
    return dict(zip(colonnes, ligne, strict=True))


def journaliser(cur, fonction: str, details: str) -> None:
    cur.execute("INSERT INTO JournalFunctions (fonction, details) VALUES (?, ?)", fonction, details[:400])


def envoyer_email(destinataire: str, sujet: str, html: str) -> None:
    client = EmailClient.from_connection_string(os.environ["ACS_CONN"])
    message = {
        "senderAddress": os.environ["SENDER"],
        "recipients": {"to": [{"address": destinataire}]},
        "content": {"subject": sujet, "html": html},
    }
    client.begin_send(message).result()


def programmer_message(nom_file: str, contenu: dict, heure_utc: datetime) -> int | None:
    """Dépose un message qui restera invisible jusqu'à heure_utc.
    Renvoie le délai en secondes, ou None si l'heure est à plus de 7 jours
    (limite d'une file Azure) : dans ce cas rien n'est programmé."""
    maintenant = datetime.now(timezone.utc)
    delai = int((heure_utc.replace(tzinfo=timezone.utc) - maintenant).total_seconds())
    if delai > DELAI_MAX_FILE:
        return None
    delai = max(0, delai)

    file = QueueClient.from_connection_string(
        os.environ["QUEUE_CONN"], nom_file, message_encode_policy=TextBase64EncodePolicy()
    )
    try:
        file.create_queue()  # crée la file la première fois
    except ResourceExistsError:
        pass

    file.send_message(json.dumps(contenu), visibility_timeout=delai, time_to_live=-1)
    return delai


def creneau_texte(r: dict) -> str:
    debut = r["heure_debut"]
    return f"{r['terrain']} ({r['sport']}) le {r['date_resa']:%d/%m/%Y} de {debut}h à {debut + 1}h"


def echapper(valeur) -> str:
    """Les noms viennent du formulaire : on les échappe avant de les mettre dans un email HTML."""
    return html.escape(str(valeur))


def email_confirmation(r: dict) -> tuple[str, str]:
    sujet = f"UIR Sport - Réservation confirmée ({r['code_reservation']})"
    corps = f"""<p>Bonjour {echapper(r["responsable_nom"])},</p>
<p>Votre réservation est confirmée : <b>{echapper(creneau_texte(r))}</b>, pour {int(r["nb_joueurs"])} joueurs.</p>
<p>Code de réservation : <b>{echapper(r["code_reservation"])}</b>.</p>
<p>Rappel : tous les joueurs inscrits sont bloqués 48 h (aucune réservation possible, tous sports confondus).</p>"""
    return sujet, corps


def email_rappel(r: dict) -> tuple[str, str]:
    sujet = f"UIR Sport - Votre match commence dans 1 heure ({r['code_reservation']})"
    corps = f"""<p>Bonjour {echapper(r["responsable_nom"])},</p>
<p>Rappel : <b>{echapper(creneau_texte(r))}</b>.</p>
<p>N'oubliez pas les cartes étudiants des {int(r["nb_joueurs"])} joueurs. Bon match !</p>"""
    return sujet, corps


def supprimer_cartes(code_reservation: str) -> int:
    """Supprime les photos de cartes d'une réservation (dossier CODE/ du conteneur privé)."""
    conteneur = ContainerClient.from_connection_string(os.environ["QUEUE_CONN"], CONTENEUR_CARTES)
    noms = [b.name for b in conteneur.list_blobs(name_starts_with=f"{code_reservation}/")]
    for nom in noms:
        conteneur.delete_blob(nom)
    return len(noms)


# ---------------------------------------------------------------------------
# 1) HTTP : confirmation + programmation de l'horaire
# ---------------------------------------------------------------------------
@app.route(route="envoyer_confirmation", methods=["POST"], auth_level=func.AuthLevel.FUNCTION)
def envoyer_confirmation(req: func.HttpRequest) -> func.HttpResponse:
    try:
        code = req.get_json()["code_reservation"]
    except (ValueError, KeyError, TypeError):
        code = None
    if not isinstance(code, str) or len(code) != 6 or not code.isalnum():
        return func.HttpResponse('Corps attendu : {"code_reservation": "XXXXXX"}', status_code=400)

    with closing(connexion_sql()) as conn:  # closing() ferme la connexion à la fin
        cur = conn.cursor()
        r = lire_reservation(cur, code_reservation=code)
        if r is None:
            return func.HttpResponse("Réservation introuvable", status_code=404)

        # a) D'abord programmer la levée du blocage : même si l'email échoue,
        #    les joueurs seront débloqués à l'heure prévue.
        delai_blocage = None
        if r["fin_blocage_utc"] is not None:
            delai_blocage = programmer_message(
                FILE_FIN_BLOCAGE, {"reservation_id": r["reservation_id"]}, r["fin_blocage_utc"]
            )

        # b) Programmer le rappel (1 h avant le match), seulement si c'est encore dans le futur
        #    (si le match est dans plus de 7 jours, programmer_message renvoie None : pas de rappel)
        delai_rappel = None
        if r["rappel_utc"].replace(tzinfo=timezone.utc) > datetime.now(timezone.utc):
            delai_rappel = programmer_message(FILE_RAPPEL, {"reservation_id": r["reservation_id"]}, r["rappel_utc"])

        # c) Email de confirmation (une seule fois, même si la Function est rappelée)
        etat_email = "déjà envoyé"
        if not r["email_envoye"]:
            try:
                envoyer_email(r["responsable_email"], *email_confirmation(r))
                cur.execute("UPDATE Reservations SET email_envoye = 1 WHERE id = ?", r["reservation_id"])
                etat_email = "email envoyé"
            except Exception as erreur:
                logging.exception("Email de confirmation impossible pour %s", code)
                etat_email = f"ÉCHEC email ({type(erreur).__name__})"

        journaliser(
            cur,
            "envoyer_confirmation",
            f"{code} : {etat_email}, levée du blocage dans {delai_blocage} s, rappel dans {delai_rappel} s",
        )
        conn.commit()

    return func.HttpResponse(
        json.dumps({"code_reservation": code, "levee_blocage_dans_s": delai_blocage, "rappel_dans_s": delai_rappel}),
        mimetype="application/json",
    )


# ---------------------------------------------------------------------------
# 2) Queue : levée du blocage 48 h après la réservation
# ---------------------------------------------------------------------------
@app.queue_trigger(arg_name="msg", queue_name=FILE_FIN_BLOCAGE, connection="QUEUE_CONN")
def lever_blocage(msg: func.QueueMessage) -> None:
    reservation_id = json.loads(msg.get_body().decode("utf-8"))["reservation_id"]

    with closing(connexion_sql()) as conn:  # closing() ferme la connexion à la fin
        cur = conn.cursor()
        cur.execute("DELETE FROM Blocages OUTPUT deleted.code_etudiant WHERE reservation_id = ?", reservation_id)
        liberes = [ligne[0] for ligne in cur.fetchall()]

        r = lire_reservation(cur, reservation_id=reservation_id)
        cartes = "réservation introuvable"
        if r is not None:
            try:
                cartes = f"{supprimer_cartes(r['code_reservation'])} carte(s) supprimée(s)"
            except Exception as erreur:
                logging.exception("Suppression des cartes impossible (réservation %s)", reservation_id)
                cartes = f"ÉCHEC suppression des cartes ({type(erreur).__name__})"

        journaliser(
            cur,
            "lever_blocage",
            f"Réservation {reservation_id} : {len(liberes)} étudiant(s) débloqué(s), {cartes}",
        )
        conn.commit()

    logging.info("Réservation %s : %s étudiant(s) débloqué(s)", reservation_id, len(liberes))


# ---------------------------------------------------------------------------
# 3) Queue : rappel 1 h avant le match
# ---------------------------------------------------------------------------
@app.queue_trigger(arg_name="msg", queue_name=FILE_RAPPEL, connection="QUEUE_CONN")
def envoyer_rappel(msg: func.QueueMessage) -> None:
    reservation_id = json.loads(msg.get_body().decode("utf-8"))["reservation_id"]

    with closing(connexion_sql()) as conn:  # closing() ferme la connexion à la fin
        cur = conn.cursor()
        r = lire_reservation(cur, reservation_id=reservation_id)

        if r is None or r["rappel_envoye"]:
            journaliser(
                cur,
                "envoyer_rappel",
                f"Réservation {reservation_id} : rappel ignoré (déjà envoyé ou réservation supprimée)",
            )
            conn.commit()
            return

        envoyer_email(r["responsable_email"], *email_rappel(r))
        cur.execute("UPDATE Reservations SET rappel_envoye = 1 WHERE id = ?", reservation_id)
        journaliser(cur, "envoyer_rappel", f"{r['code_reservation']} : rappel envoyé")
        conn.commit()
