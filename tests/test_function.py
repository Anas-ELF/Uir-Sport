"""Tests de l'Azure Function (sans Azure : SQL, emails, files et blobs sont simulés)."""

import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import azure.functions as func
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "function"))
import function_app as fa  # noqa: E402

MAINTENANT = datetime.now(timezone.utc).replace(tzinfo=None)

RESERVATION = {
    "reservation_id": 1,
    "code_reservation": "ABC234",
    "terrain": "Tennis 1",
    "sport": "Tennis",
    "date_resa": date(2026, 11, 29),
    "heure_debut": 18,
    "nb_joueurs": 2,
    "responsable_nom": "Anas",
    "responsable_email": "anas@exemple.ma",
    "email_envoye": False,
    "rappel_envoye": False,
    "fin_blocage_utc": MAINTENANT + timedelta(hours=48),
    "rappel_utc": MAINTENANT + timedelta(hours=5),
}


class Curseur:
    def __init__(self, base):
        self.base = base
        self.lignes = []
        self.description = []

    def execute(self, requete, *params):
        self.base.requetes.append((requete, params))
        if "v_PourFunction" in requete:
            r = self.base.reservation
            self.description = [(k,) for k in r] if r else []
            self.lignes = [tuple(r.values())] if r else []
        elif requete.startswith("DELETE FROM Blocages"):
            self.lignes = [("111111",), ("222222",)]
        else:
            self.lignes = []

    def fetchone(self):
        return self.lignes[0] if self.lignes else None

    def fetchall(self):
        return self.lignes


class Base:
    def __init__(self, reservation):
        self.reservation = reservation
        self.requetes = []
        self.commits = 0

    def connexion(self):
        base = self

        class Connexion:
            def cursor(self):
                return Curseur(base)

            def commit(self):
                base.commits += 1

            def close(self):
                pass

        return Connexion()

    def journal(self):
        return [p for q, p in self.requetes if q.startswith("INSERT INTO JournalFunctions")]


@pytest.fixture
def base(monkeypatch):
    b = Base(dict(RESERVATION))
    monkeypatch.setattr(fa, "connexion_sql", b.connexion)
    return b


@pytest.fixture
def envois(monkeypatch):
    emails, messages = [], []
    monkeypatch.setattr(fa, "envoyer_email", lambda a, sujet, corps: emails.append((a, sujet, corps)))
    monkeypatch.setattr(fa, "programmer_message", lambda file, contenu, heure: messages.append((file, contenu)) or 60)
    return emails, messages


def requete_http(corps: bytes) -> func.HttpRequest:
    return func.HttpRequest(method="POST", url="/api/envoyer_confirmation", body=corps, headers={})


def appeler(corps: dict) -> func.HttpResponse:
    return fa.envoyer_confirmation.build().get_user_function()(requete_http(json.dumps(corps).encode()))


# --- Contenu des emails --------------------------------------------------------
def test_email_echappe_le_html():
    r = dict(RESERVATION, responsable_nom='<img src=x onerror="alert(1)">')
    _, corps = fa.email_confirmation(r)
    assert "<img" not in corps and "&lt;img" in corps
    _, corps = fa.email_rappel(r)
    assert "<img" not in corps


def test_creneau_texte():
    assert fa.creneau_texte(RESERVATION) == "Tennis 1 (Tennis) le 29/11/2026 de 18h à 19h"


# --- envoyer_confirmation (HTTP) ------------------------------------------------
@pytest.mark.parametrize(
    "corps",
    [b"", b"pas du json", b"[]", b'{"autre": 1}', b'{"code_reservation": 123456}', b'{"code_reservation": "AB\'; --"}'],
)
def test_confirmation_corps_invalide(base, corps):
    reponse = fa.envoyer_confirmation.build().get_user_function()(requete_http(corps))
    assert reponse.status_code == 400
    assert base.requetes == []


def test_confirmation_reservation_introuvable(base, envois):
    base.reservation = None
    assert appeler({"code_reservation": "ZZZ999"}).status_code == 404


def test_confirmation_normale(base, envois):
    emails, messages = envois
    reponse = appeler({"code_reservation": "ABC234"})
    assert reponse.status_code == 200
    assert [m[0] for m in messages] == ["fin-blocage", "rappel"]
    assert emails[0][0] == "anas@exemple.ma"
    assert any("email_envoye = 1" in q for q, _ in base.requetes)
    assert "email envoyé" in base.journal()[0][1]
    assert base.commits == 1


def test_echec_email_n_empeche_pas_la_levee_du_blocage(base, envois, monkeypatch):
    _, messages = envois

    def panne(*_a):
        raise RuntimeError("ACS indisponible")

    monkeypatch.setattr(fa, "envoyer_email", panne)
    assert appeler({"code_reservation": "ABC234"}).status_code == 200
    assert ("fin-blocage", {"reservation_id": 1}) in messages
    assert not any("email_envoye = 1" in q for q, _ in base.requetes)
    assert "ÉCHEC email" in base.journal()[0][1]


def test_email_pas_renvoye_si_deja_envoye(base, envois):
    emails, _ = envois
    base.reservation["email_envoye"] = True
    appeler({"code_reservation": "ABC234"})
    assert emails == []


def test_pas_de_rappel_si_match_passe(base, envois):
    _, messages = envois
    base.reservation["rappel_utc"] = MAINTENANT - timedelta(hours=1)
    appeler({"code_reservation": "ABC234"})
    assert [m[0] for m in messages] == ["fin-blocage"]


# --- lever_blocage (Queue) ------------------------------------------------------
def message_file(contenu: dict) -> func.QueueMessage:
    return func.QueueMessage(body=json.dumps(contenu).encode())


def test_lever_blocage_supprime_blocages_et_cartes(base, monkeypatch):
    supprimees = []
    monkeypatch.setattr(fa, "supprimer_cartes", lambda code: supprimees.append(code) or 2)
    fa.lever_blocage.build().get_user_function()(message_file({"reservation_id": 1}))
    assert any(q.startswith("DELETE FROM Blocages") for q, _ in base.requetes)
    assert supprimees == ["ABC234"]
    assert "2 étudiant(s) débloqué(s), 2 carte(s) supprimée(s)" in base.journal()[0][1]


def test_lever_blocage_meme_si_suppression_des_cartes_echoue(base, monkeypatch):
    def panne(_code):
        raise RuntimeError("Storage indisponible")

    monkeypatch.setattr(fa, "supprimer_cartes", panne)
    fa.lever_blocage.build().get_user_function()(message_file({"reservation_id": 1}))
    assert base.commits == 1  # les blocages sont quand même levés
    assert "ÉCHEC suppression des cartes" in base.journal()[0][1]


# --- envoyer_rappel (Queue) -----------------------------------------------------
def test_rappel_envoye_une_seule_fois(base, envois):
    emails, _ = envois
    rappel = fa.envoyer_rappel.build().get_user_function()
    rappel(message_file({"reservation_id": 1}))
    assert len(emails) == 1 and "1 heure" in emails[0][1]
    base.reservation["rappel_envoye"] = True
    rappel(message_file({"reservation_id": 1}))
    assert len(emails) == 1


# --- programmer_message ---------------------------------------------------------
class FauxClientFile:
    envoyes = []

    @classmethod
    def from_connection_string(cls, *_a, **_k):
        return cls()

    def create_queue(self):
        pass

    def send_message(self, contenu, visibility_timeout, time_to_live):
        self.envoyes.append(visibility_timeout)


def test_programmer_message(monkeypatch):
    monkeypatch.setenv("QUEUE_CONN", "UseDevelopmentStorage=true")
    monkeypatch.setattr(fa, "QueueClient", FauxClientFile)
    FauxClientFile.envoyes = []
    assert fa.programmer_message("f", {}, MAINTENANT + timedelta(days=8)) is None  # au-delà de 7 jours
    assert fa.programmer_message("f", {}, MAINTENANT - timedelta(hours=1)) == 0  # déjà passé : tout de suite
    delai = fa.programmer_message("f", {}, MAINTENANT + timedelta(hours=48))
    assert 48 * 3600 - 5 <= delai <= 48 * 3600
    assert len(FauxClientFile.envoyes) == 2
