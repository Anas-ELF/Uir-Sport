# Audit de UIR Sport (version du cours → version publique)

Ce document résume l'audit fait sur la version rendue pour le module Cloud Foundations,
les corrections apportées et ce qui reste à faire. Il sert aussi d'aide-mémoire pour expliquer
les choix techniques en entretien.

## 1. Points forts de la version d'origine (conservés)

- Toutes les règles métier dans la base (`sp_Reserver`), dans une transaction sérialisée par `sp_getapplock`.
- Requêtes SQL paramétrées partout ; liste des joueurs passée en JSON et lue avec `OPENJSON`.
- Front-end sans `innerHTML` pour les données utilisateur (`textContent` uniquement).
- Cartes étudiants dans un conteneur privé, liens SAS d'une heure.
- Secrets dans les variables d'environnement, `.env` ignoré par git.
- Architecture serverless par messages programmés (pas de Timer qui réveille la base gratuite).

## 2. Problèmes trouvés et corrections

| Prio | Problème | Référence | Correction | Vérifié par |
|---|---|---|---|---|
| **P1** | `/donnees.js` (public) renvoyait le nom et le code étudiant de **tous** les joueurs du jour et de tous les étudiants bloqués, plus le nom des responsables | OWASP A01, CWE-359 | Données publiques réduites aux créneaux occupés ; détail d'une réservation seulement avec son code ; statut d'un code étudiant sans nom | `test_donnees_publiques_*` |
| **P1** | Le message de refus 50006 contenait le nom de l'étudiant bloqué : retrouver un nom à partir d'un code | CWE-203 | Message sans nom (`schema.sql`, migration 002) | Relecture (SQL non testé ici) |
| **P1** | Si l'appel à la Function échouait, les joueurs restaient bloqués **pour toujours** (et un nouveau blocage provoquait une violation de clé primaire) | Fiabilité | `sp_Reserver` supprime les blocages expirés ; les vues et requêtes ignorent les blocages expirés | Relecture (SQL non testé ici) |
| **P1** | Dans la Function, un échec d'envoi d'email empêchait de programmer la levée du blocage | Fiabilité | Programmation d'abord, email ensuite dans un `try` | `test_echec_email_n_empeche_pas_la_levee_du_blocage` |
| **P1** | Nom du responsable inséré tel quel dans l'email HTML | CWE-79/80 | `html.escape` | `test_email_echappe_le_html` |
| **P1** | Photos des cartes conservées sans limite de durée | Minimisation (RGPD / loi 09-08) | Suppression automatique à la levée du blocage + mention sur le formulaire | `test_lever_blocage_*` |
| **P2** | Type de fichier vérifié seulement par l'extension | CWE-434 | Vérification de la signature JPEG/PNG | `test_reservation_fichier_qui_n_est_pas_une_image` |
| **P2** | Redirection ouverte dans le gestionnaire 413 (chemin pris dans le `Referer`, ex. `//evil.com`) | CWE-601 | Redirection toujours vers `/reserver.html` | `test_redirection_ouverte_impossible_apres_413` (échoue sur l'ancienne version) |
| **P2** | Aucun en-tête de sécurité | OWASP A05 | CSP stricte, X-Frame-Options, nosniff, Referrer-Policy, HSTS | `test_entetes_de_securite` |
| **P2** | Aucune limite de requêtes (réservations, page admin) | OWASP A04, CWE-307 | Flask-Limiter par IP (ProxyFix pour l'IP réelle derrière App Service) | `test_limitation_des_reservations` |
| **P2** | Nom/e-mail du responsable et nom des joueurs validés seulement côté navigateur | Validation | Contrôles de longueur et de format côté serveur | `test_reservation_saisie_invalide` |
| **P2** | Plus de 14 joueurs : les suivants étaient ignorés en silence | Bug | Refus explicite | `test_reservation_trop_de_joueurs` |
| **P2** | Function : corps JSON non vérifié (type du code) | Validation | Code de 6 caractères alphanumériques exigé | `test_confirmation_corps_invalide` |
| **P2** | Email de confirmation renvoyé si la Function est rappelée | Idempotence | Envoi seulement si `email_envoye = 0` | `test_email_pas_renvoye_si_deja_envoye` |
| **P2** | Le site et la Function utilisaient le compte administrateur SQL | Moindre privilège | `sql/utilisateur_app.sql` | Non exécuté ici |
| **P2** | `app.run(debug=True)` : débogueur Werkzeug (exécution de code) si lancé ainsi | CWE-489 | Debug seulement si `FLASK_DEBUG=1` | Relecture |
| **P2** | Dépendances sans version | Reproductibilité | Versions figées + `pip-audit` | `pip-audit` : aucune vulnérabilité connue |
| **P3** | `.env.exemple` contenait le vrai nom du serveur SQL et du compte admin | Fuite d'information | `.env.example` avec des valeurs génériques | Scan de secrets |
| **P3** | Docstring de `sql_azure.py` erronée (« pas de pilote ODBC sur App Service » : la vraie cause était `Driver=` absent de la chaîne) | Documentation | Corrigée | — |
| **P3** | Import inutile, imports dans les fonctions, `test_connexion.py` qui affichait les noms des cartes | Qualité | Nettoyé, script déplacé dans `scripts/` | `ruff check` |

## 3. Tests

- **Exécutés** : 79 tests pytest (site, module SQL, Function) — tous réussis ; `ruff check` (dont règles de sécurité bandit) — aucun problème ; `pip-audit` — aucune vulnérabilité connue ; test de démarrage avec gunicorn (en-têtes, 401 admin, transmission du code).
- **Contre-vérification** : les nouveaux tests ont été lancés sur l'ancienne version : 23 tests du site et 8 tests de la Function échouent, ce qui montre qu'ils détectent bien les problèmes corrigés.
- **Non exécutés ici** : `sp_Reserver` et la migration 002 (il faut SQL Server ; `schema.sql` contient des auto-tests SQL à lancer sur une vraie base) ; `sql/utilisateur_app.sql` ; le JavaScript dans un navigateur ; gitleaks (il tournera dans GitHub Actions).

## 4. Risques restants

Voir README, section *Known limitations* : identité des étudiants non vérifiée, limiteur en mémoire,
données de réservation conservées sans durée limite.
