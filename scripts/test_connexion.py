"""Vérifie la connexion à Azure SQL et à Blob Storage avec les valeurs du fichier .env.

Lancer depuis la racine du dépôt :  python scripts/test_connexion.py
"""

import os
import sys
from contextlib import closing
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from azure.storage.blob import BlobServiceClient  # noqa: E402
from dotenv import load_dotenv  # noqa: E402

from sql_azure import ERREURS_SQL, connexion_sql  # noqa: E402

load_dotenv()

print("1) Azure SQL...")
try:
    with closing(connexion_sql()) as conn:
        cur = conn.cursor()
        cur.execute("SELECT nom FROM Terrains ORDER BY id")
        terrains = [ligne[0] for ligne in cur.fetchall()]
    print(f"   OK - {len(terrains)} terrains : {', '.join(terrains)}")
except (KeyError, RuntimeError, *ERREURS_SQL) as erreur:
    print(f"   ERREUR : {erreur}")

print("2) Blob Storage...")
try:
    service = BlobServiceClient.from_connection_string(os.environ["STORAGE_CONN"])
    for nom in ("terrains", "cartes-etudiants"):
        nombre = sum(1 for _ in service.get_container_client(nom).list_blobs())
        print(f"   OK - conteneur '{nom}' : {nombre} fichier(s)")
except Exception as erreur:  # noqa: BLE001 - script de diagnostic
    print(f"   ERREUR : {type(erreur).__name__} : {erreur}")
