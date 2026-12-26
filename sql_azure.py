"""
Connexion à Azure SQL, avec ou sans pilote ODBC.

- Si le pilote "ODBC Driver 18 (ou 17) for SQL Server" est installé (PC Windows,
  image Linux d'App Service) : on utilise pyodbc.
- Sinon (environnement sans pilote ODBC) : on utilise pymssql, qui embarque tout
  ce qu'il faut.

Le reste du code ne voit pas la différence : mêmes requêtes avec des "?",
mêmes curseurs (execute / fetchone / fetchall / description).

Variable utilisée : SQL_CONN (chaîne au format ODBC, la même partout) :
  Driver={ODBC Driver 18 for SQL Server};Server=tcp:SERVEUR.database.windows.net,1433;
  Database=BASE;Uid=LOGIN;Pwd=MOT_DE_PASSE;Encrypt=yes;...
"""

import logging
import os
import re
import time

log = logging.getLogger("uir-sport")

try:
    import pyodbc
except ImportError:  # pyodbc absent : on utilisera pymssql
    pyodbc = None

try:
    import pymssql
except ImportError:  # pymssql absent (ex. sur le PC) : on utilisera pyodbc
    pymssql = None

# Toutes les erreurs SQL possibles, quelle que soit la bibliothèque utilisée
ERREURS_SQL = tuple(m.Error for m in (pyodbc, pymssql) if m is not None)

PILOTES_ODBC = ("ODBC Driver 18 for SQL Server", "ODBC Driver 17 for SQL Server")


def _pilote_odbc_disponible() -> str | None:
    if pyodbc is None:
        return None
    try:
        installes = pyodbc.drivers()
    except Exception:
        return None
    return next((p for p in PILOTES_ODBC if p in installes), None)


def _lire_chaine(chaine: str) -> dict:
    """'Server=tcp:x,1433;Database=y;...' -> {'server': 'tcp:x,1433', 'database': 'y', ...}"""
    valeurs = {}
    for morceau in chaine.split(";"):
        if "=" in morceau:
            cle, valeur = morceau.split("=", 1)
            valeurs[cle.strip().lower()] = valeur.strip()
    return valeurs


class _Curseur:
    """Curseur pymssql qui accepte les requêtes écrites avec des '?' (style pyodbc)."""

    def __init__(self, curseur):
        self._c = curseur

    def execute(self, requete: str, *parametres):
        self._c.execute(requete.replace("?", "%s"), tuple(parametres) if parametres else None)
        return self

    def fetchone(self):
        return self._c.fetchone()

    def fetchall(self):
        try:
            return self._c.fetchall()
        except pymssql.OperationalError as erreur:
            # requête sans résultat (UPDATE, INSERT...) : pas de lignes à lire
            if "Statement not executed or executed statement has no resultset" in str(erreur):
                return []
            raise

    @property
    def description(self):
        return self._c.description


class _Connexion:
    def __init__(self, connexion):
        self._c = connexion

    def cursor(self):
        return _Curseur(self._c.cursor())

    def commit(self):
        self._c.commit()

    def close(self):
        self._c.close()


def _ouvrir():
    chaine = os.environ["SQL_CONN"]
    pilote = _pilote_odbc_disponible()

    if pilote:
        if pilote not in chaine:
            chaine = re.sub(r"Driver=\{[^}]*\}", f"Driver={{{pilote}}}", chaine, flags=re.I)
        return pyodbc.connect(chaine, timeout=30, autocommit=True)

    if pymssql is None:
        raise RuntimeError("Aucun moyen de se connecter à SQL : ni pilote ODBC, ni pymssql installé.")

    # Pas de pilote ODBC : pymssql
    v = _lire_chaine(chaine)
    serveur = v.get("server", "").removeprefix("tcp:")
    hote, _, port = serveur.partition(",")
    connexion = pymssql.connect(
        server=hote,
        port=port or "1433",
        user=v.get("uid") or v.get("user id"),
        password=v.get("pwd") or v.get("password"),
        database=v.get("database") or v.get("initial catalog"),
        login_timeout=30,
        timeout=60,
        tds_version="7.4",
        encryption="require",  # Azure SQL exige une connexion chiffrée
        charset="UTF-8",
        autocommit=True,  # sp_Reserver gère elle-même sa transaction
    )
    return _Connexion(connexion)


def connexion_sql(tentatives: int = 3, pause: int = 10):
    """Ouvre une connexion. La base gratuite se met en pause : le premier essai
    peut échouer pendant son réveil (~1 min), on réessaie donc."""
    for essai in range(1, tentatives + 1):
        try:
            return _ouvrir()
        except ERREURS_SQL as erreur:
            log.warning("SQL indisponible (essai %s/%s) : %s", essai, tentatives, erreur)
            if essai == tentatives:
                raise
            time.sleep(pause)


def message_metier(erreur: Exception) -> str | None:
    """Message d'un THROW 50001..50014 de la base (ex. « Ce créneau est déjà réservé »),
    sinon None (erreur technique)."""
    # pymssql : erreur.args = (numero, b"message ... DB-Lib error message ...")
    if pymssql is not None and isinstance(erreur, pymssql.Error) and erreur.args:
        args = erreur.args
        if len(args) == 1 and isinstance(args[0], tuple):  # forme ((numero, message),)
            args = args[0]
        numero = args[0] if args and isinstance(args[0], int) else None
        if numero is None or not 50001 <= numero <= 50014:
            return None
        texte = args[1] if len(args) > 1 else b""
        if isinstance(texte, bytes):
            texte = texte.decode("utf-8", errors="replace")
        texte = texte.split("DB-Lib error message")[0]
        return texte.strip() or None

    # pyodbc : "...[SQL Server]Message (50006) (SQLExecDirectW)"
    texte = " ".join(str(a) for a in erreur.args)
    if not re.search(r"\((500(0[1-9]|1[0-4]))\)", texte):
        return None
    morceau = texte.split("[SQL Server]")[-1]
    morceau = re.sub(r"\s*\(\d+\)\s*\(SQL\w+\)\s*$", "", morceau)
    return morceau.strip() or None
