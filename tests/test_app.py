"""Tests du site Flask (pages, données, réservation, sécurité)."""

import base64
import json
from io import BytesIO
from urllib.parse import parse_qs, urlsplit

import pytest
from conftest import JPEG, PNG, FausseErreurSQL, formulaire

import app as module_app


def donnees_js(reponse) -> dict:
    texte = reponse.get_data(as_text=True)
    assert texte.startswith("window.DONNEES_SERVEUR = ")
    return json.loads(texte.removeprefix("window.DONNEES_SERVEUR = ").rstrip().rstrip(";"))


def erreur_affichee(reponse) -> str:
    assert reponse.status_code == 302
    return parse_qs(urlsplit(reponse.headers["Location"]).query)["erreur"][0]


def auth(mot_de_passe="mot-de-passe-de-test", utilisateur="admin"):
    jeton = base64.b64encode(f"{utilisateur}:{mot_de_passe}".encode()).decode()
    return {"Authorization": f"Basic {jeton}"}


# --- Pages ------------------------------------------------------------------
def test_accueil(client):
    assert client.get("/").status_code == 200


@pytest.mark.parametrize("page", ["index", "sport", "planning", "reserver", "confirmation", "eligibilite"])
def test_pages_publiques(client, page):
    assert client.get(f"/{page}.html").status_code == 200


@pytest.mark.parametrize("chemin", ["/inconnue.html", "/app.html", "/..%2fapp.py", "/templates/admin.html"])
def test_pages_non_publiques(client, chemin):
    assert client.get(chemin).status_code == 404


def test_entetes_de_securite(client):
    entetes = client.get("/").headers
    assert "default-src 'self'" in entetes["Content-Security-Policy"]
    assert "frame-ancestors 'none'" in entetes["Content-Security-Policy"]
    assert entetes["X-Content-Type-Options"] == "nosniff"
    assert entetes["X-Frame-Options"] == "DENY"
    assert entetes["Referrer-Policy"] == "same-origin"


# --- Administration -----------------------------------------------------------
@pytest.mark.parametrize("chemin", ["/admin.html", "/admin/donnees.js"])
def test_admin_sans_identifiants(client, chemin):
    reponse = client.get(chemin)
    assert reponse.status_code == 401
    assert "Basic" in reponse.headers["WWW-Authenticate"]


@pytest.mark.parametrize("entetes", [auth("mauvais"), auth(utilisateur="root"), auth("")])
def test_admin_identifiants_incorrects(client, entetes):
    assert client.get("/admin.html", headers=entetes).status_code == 401


def test_admin_sans_mot_de_passe_configure(client, monkeypatch):
    monkeypatch.delenv("ADMIN_PASSWORD")
    assert client.get("/admin.html", headers=auth("")).status_code == 401


def test_admin_donnees_completes(client):
    reponse = client.get("/admin/donnees.js", headers=auth())
    assert reponse.status_code == 200
    d = donnees_js(reponse)
    assert d["reservations_du_jour"][0]["responsable_email"] == "un@exemple.ma"
    assert d["reservations_du_jour"][0]["joueurs"][0][2].endswith("ABC234/111111.jpg?sas")
    assert {b["code_etudiant"] for b in d["bloques"]} == {"111111", "333333"}


# --- Données publiques : minimisation ---------------------------------------
def test_donnees_publiques_sans_donnees_personnelles(client):
    reponse = client.get("/donnees.js")
    texte = reponse.get_data(as_text=True)
    for secret in ("Responsable", "exemple.ma", "Joueur", "111111", "ABC234", "XYZ789"):
        assert secret not in texte
    d = donnees_js(reponse)
    assert [(r["terrain_id"], r["heure_debut"]) for r in d["reservations_du_jour"]] == [(5, 18), (7, 20)]
    assert d["bloques"] == []
    assert reponse.headers["Cache-Control"] == "no-store"


def test_donnees_publiques_avec_code_de_reservation(client):
    d = donnees_js(client.get("/donnees.js?code=ABC234"))
    a, b = d["reservations_du_jour"]
    assert a["code_reservation"] == "ABC234"
    assert a["joueurs"] == [["111111", "Joueur Un"], ["222222", "Joueur Deux"]]
    assert "responsable_email" not in a
    assert "code_reservation" not in b and b["joueurs"] == []


def test_donnees_publiques_avec_code_etudiant_sans_nom(client):
    d = donnees_js(client.get("/donnees.js?code_etudiant=111111"))
    assert len(d["bloques"]) == 1
    bloc = d["bloques"][0]
    assert bloc["code_etudiant"] == "111111" and bloc["bloque_jusqu_a"] == "2026-12-01T09:30"
    assert bloc["nom"] == "Ce code étudiant"
    assert bloc["code_reservation"] is None and bloc["terrain_id"] is None


@pytest.mark.parametrize(
    "requete",
    [
        "?code=abc234",
        "?code=ABC23",
        "?code=ABC2340",
        "?code_etudiant=11111",
        "?code_etudiant=1111111",
        "?code_etudiant=12345a",
    ],
)
def test_donnees_publiques_parametres_invalides_ignores(client, requete):
    texte = client.get("/donnees.js" + requete).get_data(as_text=True)
    assert "Joueur" not in texte and '"bloques": []' in texte


def test_donnees_base_indisponible(client, base):
    base.indisponible = True
    d = donnees_js(client.get("/donnees.js"))
    assert d["indisponible"] is True
    assert len(d["terrains"]) == 8


def test_confirmation_transmet_le_code(client):
    html = client.get("/confirmation.html?code=ABC234").get_data(as_text=True)
    assert 'src="donnees.js?code=ABC234"' in html


def test_eligibilite_transmet_le_code_etudiant(client):
    html = client.get("/eligibilite.html?code_etudiant=111111").get_data(as_text=True)
    assert 'src="donnees.js?code_etudiant=111111"' in html


@pytest.mark.parametrize("valeur", ['ABC234"><script>alert(1)</script>', "../../x", "ABC 34"])
def test_confirmation_injection_refusee(client, valeur):
    html = client.get("/confirmation.html", query_string={"code": valeur}).get_data(as_text=True)
    assert "<script>alert" not in html
    assert 'src="donnees.js"' in html


# --- Réservation -------------------------------------------------------------
def test_reservation_valide(client, base, blob):
    reponse = client.post("/reserver", data=formulaire(), content_type="multipart/form-data")
    assert reponse.status_code == 302
    code = parse_qs(urlsplit(reponse.headers["Location"]).query)["code"][0]
    assert module_app.RE_CODE_RESERVATION.fullmatch(code)

    requete, params = next(r for r in base.requetes if r[0].startswith("EXEC sp_Reserver"))
    assert params[0] == code and params[1] == 5 and params[3] == 18
    assert params[4] == "Mohamed Anas" and params[5] == "anas@exemple.ma"
    joueurs = json.loads(params[6])
    assert [j["code_etudiant"] for j in joueurs] == ["100000", "100001"]
    assert params[7] == 2880

    assert [(nom, type_mime) for nom, _, type_mime in blob.conteneur.envois] == [
        (f"{code}/100000.jpg", "image/jpeg"),
        (f"{code}/100001.jpg", "image/jpeg"),
    ]


def test_reservation_png_detecte_par_le_contenu(client, blob):
    donnees = formulaire()
    donnees["joueurs-0-carte"] = (BytesIO(PNG), "carte.jpg")  # extension trompeuse
    client.post("/reserver", data=donnees, content_type="multipart/form-data")
    assert blob.conteneur.envois[0][0].endswith(".png")
    assert blob.conteneur.envois[0][2] == "image/png"


@pytest.mark.parametrize(
    "modifs, attendu",
    [
        ({"joueurs-0-code_etudiant": "12345"}, "exactement 6 chiffres"),
        ({"joueurs-0-code_etudiant": "12345a"}, "exactement 6 chiffres"),
        ({"joueurs-0-nom": "A"}, "entre 2 et 100"),
        ({"responsable_nom": ""}, "responsable"),
        ({"responsable_email": "pas-un-email"}, "e-mail"),
        ({"responsable_email": "a@b.ma" + "x" * 150}, "e-mail"),
        ({"terrain_id": "cinq"}, "invalide"),
    ],
)
def test_reservation_saisie_invalide(client, base, modifs, attendu):
    reponse = client.post("/reserver", data=formulaire(**modifs), content_type="multipart/form-data")
    assert attendu in erreur_affichee(reponse)
    assert not any(r[0].startswith("EXEC") for r in base.requetes)  # la base n'est pas appelée


def test_reservation_fichier_qui_n_est_pas_une_image(client, base):
    donnees = formulaire()
    donnees["joueurs-1-carte"] = (BytesIO(b"<html><script>alert(1)</script></html>"), "carte.png")
    message = erreur_affichee(client.post("/reserver", data=donnees, content_type="multipart/form-data"))
    assert "Joueur 2" in message and "JPG ou PNG" in message


def test_reservation_photo_sans_fichier(client):
    donnees = formulaire()
    donnees["joueurs-0-carte"] = (BytesIO(b""), "")
    assert "photo de sa carte" in erreur_affichee(
        client.post("/reserver", data=donnees, content_type="multipart/form-data")
    )


def test_reservation_photo_trop_lourde(client):
    donnees = formulaire()
    donnees["joueurs-0-carte"] = (BytesIO(JPEG + b"\x00" * (2 * 1024 * 1024)), "carte.jpg")
    assert "dépasse 2 Mo" in erreur_affichee(client.post("/reserver", data=donnees, content_type="multipart/form-data"))


def test_reservation_trop_de_joueurs(client):
    reponse = client.post("/reserver", data=formulaire(nb_joueurs=15), content_type="multipart/form-data")
    assert "14 joueurs au maximum" in erreur_affichee(reponse)


def test_reservation_refusee_par_la_base(client, base, blob, monkeypatch):
    base.erreur_reservation = FausseErreurSQL("50005")
    monkeypatch.setattr(module_app, "message_metier", lambda _e: "Ce créneau est déjà réservé.")
    reponse = client.post("/reserver", data=formulaire(), content_type="multipart/form-data")
    assert erreur_affichee(reponse) == "Ce créneau est déjà réservé."
    assert blob.conteneur.envois == []  # aucune carte envoyée si la réservation est refusée


def test_reservation_erreur_technique_message_generique(client, base, monkeypatch):
    base.erreur_reservation = FausseErreurSQL("Login failed for user 'admin' (18456)")
    monkeypatch.setattr(module_app, "message_metier", lambda _e: None)
    message = erreur_affichee(client.post("/reserver", data=formulaire(), content_type="multipart/form-data"))
    assert message.startswith("Erreur technique")
    assert "Login" not in message  # aucun détail technique renvoyé à l'utilisateur


def test_redirection_ouverte_impossible_apres_413(client):
    client.application.config["MAX_CONTENT_LENGTH"] = 10
    try:
        reponse = client.post(
            "/reserver",
            data={"x": "y" * 100},
            headers={"Referer": "https://evil.example//evil.example/?terrain_id=5&heure_debut=18"},
        )
    finally:
        client.application.config["MAX_CONTENT_LENGTH"] = 40 * 1024 * 1024
    location = reponse.headers["Location"]
    assert location.startswith("/reserver.html?")
    assert "terrain_id=5" in location and "evil" not in location


def test_limitation_des_reservations(client):
    for _ in range(60):
        assert client.post("/reserver", data={}).status_code == 302
    assert client.post("/reserver", data={}).status_code == 429


def test_appel_function_sans_url(monkeypatch):
    monkeypatch.delenv("FUNCTION_URL", raising=False)
    module_app.appeler_function("ABC234")  # ne doit rien faire ni lever d'exception


def test_type_photo():
    assert module_app.type_photo(JPEG) == ("jpg", "image/jpeg")
    assert module_app.type_photo(PNG) == ("png", "image/png")
    assert module_app.type_photo(b"GIF89a") is None
    assert module_app.type_photo(b"") is None


@pytest.mark.parametrize("email", ["anas@exemple.ma", "mohamed-anas.elfajri@uir.ac.ma", "a.b.c@d.e.f"])
def test_email_valide(email):
    assert module_app.RE_EMAIL.fullmatch(email)


@pytest.mark.parametrize("email", ["pas-un-email", "a@b", "a@@b.ma", "a b@c.ma", "a@b..ma", ".a@b.ma", "a@b.ma."])
def test_email_invalide(email):
    assert not module_app.RE_EMAIL.fullmatch(email)


def test_email_pas_de_redos():
    # Entrée piège : l'ancienne expression mettait environ 0,9 s sur ces 16 000 caractères.
    import time

    piege = "a@" + ".b" * 8000 + "@"
    debut = time.perf_counter()
    module_app.RE_EMAIL.fullmatch(piege)
    assert time.perf_counter() - debut < 0.1
