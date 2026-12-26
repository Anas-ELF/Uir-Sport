"""Tests du module de connexion SQL (sans base réelle)."""

from pathlib import Path

import pymssql
import pyodbc
import pytest

import sql_azure

RACINE = Path(__file__).resolve().parent.parent


def test_copie_identique_dans_la_function():
    # La Function est déployée seule : elle a sa propre copie du module, qui doit rester identique.
    assert (RACINE / "sql_azure.py").read_bytes() == (RACINE / "function" / "sql_azure.py").read_bytes()


def test_lire_chaine():
    v = sql_azure._lire_chaine("Driver={X};Server=tcp:srv.database.windows.net,1433;Database=db;Uid=u;Pwd=a=b;")
    assert v["server"] == "tcp:srv.database.windows.net,1433"
    assert v["pwd"] == "a=b"  # un « = » dans le mot de passe ne coupe pas la valeur


def test_curseur_pymssql_convertit_les_parametres():
    class Brut:
        def execute(self, requete, parametres):
            self.recu = (requete, parametres)

    brut = Brut()
    sql_azure._Curseur(brut).execute("SELECT * FROM T WHERE a = ? AND b = ?", 1, "x")
    assert brut.recu == ("SELECT * FROM T WHERE a = %s AND b = %s", (1, "x"))


def test_message_metier_pyodbc():
    erreur = pyodbc.Error(
        "42000",
        "[42000] [Microsoft][ODBC Driver 18 for SQL Server][SQL Server]"
        "Ce créneau est déjà réservé. (50005) (SQLExecDirectW)",
    )
    assert sql_azure.message_metier(erreur) == "Ce créneau est déjà réservé."


def test_message_metier_pymssql():
    texte = "Refusé : le code 111111 est bloqué.DB-Lib error message 20018".encode()
    erreur = pymssql.OperationalError(50006, texte)
    assert sql_azure.message_metier(erreur) == "Refusé : le code 111111 est bloqué."


@pytest.mark.parametrize(
    "erreur",
    [
        pyodbc.Error("28000", "[28000] Login failed for user 'x'. (18456) (SQLDriverConnect)"),
        pymssql.OperationalError(40613, b"Database is not currently available."),
        pymssql.OperationalError(50099, b"hors plage"),
    ],
)
def test_erreur_technique_pas_de_message_metier(erreur):
    assert sql_azure.message_metier(erreur) is None


def test_reessaie_puis_abandonne(monkeypatch):
    appels = []

    def echoue():
        appels.append(1)
        raise pymssql.OperationalError(40613, b"base en pause")

    monkeypatch.setattr(sql_azure, "_ouvrir", echoue)
    monkeypatch.setattr(sql_azure.time, "sleep", lambda _s: None)
    with pytest.raises(pymssql.OperationalError):
        sql_azure.connexion_sql(tentatives=3, pause=0)
    assert len(appels) == 3
