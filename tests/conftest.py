"""Outils communs aux tests : une fausse base SQL et un faux Blob Storage.

Les tests n'ont besoin ni d'Azure ni de SQL Server : on remplace connexion_sql()
et service_blob() par des objets qui répondent comme eux.
"""

import sys
from datetime import date, datetime
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE))

import app as module_app  # noqa: E402

TERRAINS = [(5, "Tennis 1", "Tennis", 2, 4), (7, "Padel 1", "Padel", 2, 4)]
RESERVATIONS = [
    (1, "ABC234", 5, 18, "Responsable Un", "un@exemple.ma", datetime(2026, 11, 29, 9, 30)),
    (2, "XYZ789", 7, 20, "Responsable Deux", "deux@exemple.ma", datetime(2026, 11, 29, 10, 0)),
]
JOUEURS = [
    (1, "111111", "Joueur Un", "ABC234/111111.jpg"),
    (1, "222222", "Joueur Deux", "ABC234/222222.jpg"),
    (2, "333333", "Joueur Trois", "XYZ789/333333.png"),
]
BLOCAGES = [
    ("111111", "Joueur Un", "ABC234", 5, 18, datetime(2026, 11, 29, 9, 30), datetime(2026, 12, 1, 9, 30)),
    ("333333", "Joueur Trois", "XYZ789", 7, 20, datetime(2026, 11, 29, 10, 0), datetime(2026, 12, 1, 10, 0)),
]


class FausseErreurSQL(Exception):
    """Joue le rôle de pyodbc.Error / pymssql.Error."""


class FauxCurseur:
    def __init__(self, base):
        self.base = base
        self._lignes = []
        self.description = []

    def _resultat(self, colonnes, lignes):
        self.description = [(c,) for c in colonnes]
        self._lignes = list(lignes)

    def execute(self, requete, *parametres):
        self.base.requetes.append((requete, parametres))
        if requete.startswith("EXEC sp_Reserver"):
            if self.base.erreur_reservation:
                raise self.base.erreur_reservation
            self._resultat(["reservation_id", "code_reservation"], [(99, parametres[0])])
        elif "FROM Terrains" in requete:
            self._resultat(["terrain_id", "nom", "sport", "joueurs_min", "joueurs_max"], TERRAINS)
        elif "FROM Parametres" in requete:
            self._resultat(["a", "b", "c"], [(8, 14, 0)])
        elif "FROM Reservations r WHERE" in requete:
            self._resultat(
                ["id", "code_reservation", "terrain_id", "heure_debut", "responsable_nom", "responsable_email", "cree"],
                RESERVATIONS,
            )
        elif "FROM Joueurs" in requete:
            self._resultat(["reservation_id", "code_etudiant", "nom", "carte_blob"], JOUEURS)
        elif "FROM Blocages" in requete:
            lignes = BLOCAGES
            if parametres:  # filtre sur un code étudiant
                lignes = [b for b in BLOCAGES if b[0] == parametres[0]]
            self._resultat(
                [
                    "code_etudiant",
                    "nom",
                    "code_reservation",
                    "terrain_id",
                    "heure_debut",
                    "bloque_depuis",
                    "bloque_jusqu_a",
                ],
                lignes,
            )
        else:
            raise AssertionError(f"Requête inattendue : {requete}")
        return self

    def fetchone(self):
        return self._lignes[0] if self._lignes else None

    def fetchall(self):
        return self._lignes


class FausseBase:
    def __init__(self):
        self.requetes = []
        self.erreur_reservation = None
        self.indisponible = False

    def connexion(self, *args, **kwargs):
        if self.indisponible:
            raise FausseErreurSQL("base en pause")
        base = self

        class Connexion:
            def cursor(self):
                return FauxCurseur(base)

            def close(self):
                pass

        return Connexion()


class FauxConteneur:
    def __init__(self):
        self.envois = []

    def upload_blob(self, nom, contenu, overwrite, content_settings):
        self.envois.append((nom, contenu, content_settings.content_type))


class FauxServiceBlob:
    account_name = "compte"
    url = "https://compte.blob.core.windows.net/"

    def __init__(self):
        self.conteneur = FauxConteneur()

    def get_container_client(self, _nom):
        return self.conteneur


@pytest.fixture
def base(monkeypatch):
    b = FausseBase()
    monkeypatch.setattr(module_app, "connexion_sql", b.connexion)
    monkeypatch.setattr(module_app, "ERREURS_SQL", (FausseErreurSQL,))
    monkeypatch.setattr(
        module_app, "maintenant_maroc", lambda: datetime(2026, 11, 29, 10, 0, tzinfo=module_app.FUSEAU_MAROC)
    )
    return b


@pytest.fixture
def blob(monkeypatch):
    service = FauxServiceBlob()
    monkeypatch.setattr(module_app, "service_blob", lambda: service)
    monkeypatch.setattr(
        module_app,
        "lien_temporaire_carte",
        lambda _s, chemin: f"https://compte.blob.core.windows.net/cartes/{chemin}?sas",
    )
    return service


@pytest.fixture
def client(base, blob, monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "mot-de-passe-de-test")
    monkeypatch.delenv("FUNCTION_URL", raising=False)
    module_app.app.config["TESTING"] = True
    if hasattr(module_app, "limiter"):
        module_app.limiter.reset()
    with module_app.app.test_client() as c:
        yield c


JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 100
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 100


def formulaire(nb_joueurs=2, **modifs):
    """Formulaire de réservation valide (Tennis 1 à 18 h), modifiable champ par champ."""
    from io import BytesIO

    donnees = {
        "terrain_id": "5",
        "heure_debut": "18",
        "responsable_nom": "Mohamed Anas",
        "responsable_email": "anas@exemple.ma",
    }
    for i in range(nb_joueurs):
        donnees[f"joueurs-{i}-code_etudiant"] = f"{100000 + i}"
        donnees[f"joueurs-{i}-nom"] = f"Joueur {i}"
        donnees[f"joueurs-{i}-carte"] = (BytesIO(JPEG), f"carte{i}.jpg")
    donnees.update(modifs)
    return donnees


__all__ = ["date", "formulaire", "FausseErreurSQL", "JPEG", "PNG"]
