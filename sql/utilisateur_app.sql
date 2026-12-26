-- =====================================================================
--  Comptes SQL à privilèges minimaux (recommandé)
--
--  Par défaut, le site et la Function se connectent avec le compte
--  administrateur du serveur : s'il fuit, toute la base est compromise.
--  Ce script crée deux utilisateurs « contenus » dans la base, chacun avec
--  uniquement les droits dont il a besoin.
--
--  À exécuter dans la base uirsportdb (pas dans master), après schema.sql.
--  Remplacer les deux mots de passe, puis mettre à jour SQL_CONN
--  (Uid / Pwd) dans la Web App et dans la Function App.
-- =====================================================================

-- Site web (Flask) : lecture + réservation via la procédure uniquement
CREATE USER uirsport_site WITH PASSWORD = '<MOT_DE_PASSE_FORT_1>';
GRANT SELECT  ON Sports       TO uirsport_site;
GRANT SELECT  ON Terrains     TO uirsport_site;
GRANT SELECT  ON Parametres   TO uirsport_site;
GRANT SELECT  ON Reservations TO uirsport_site;
GRANT SELECT  ON Joueurs      TO uirsport_site;
GRANT SELECT  ON Blocages     TO uirsport_site;
GRANT EXECUTE ON sp_Reserver  TO uirsport_site;   -- les INSERT passent par la procédure

-- Azure Function : lire les réservations, marquer les emails, lever les blocages, journaliser
CREATE USER uirsport_function WITH PASSWORD = '<MOT_DE_PASSE_FORT_2>';
GRANT SELECT ON v_PourFunction   TO uirsport_function;
GRANT UPDATE ON Reservations (email_envoye, rappel_envoye) TO uirsport_function;
GRANT SELECT ON Reservations     TO uirsport_function;  -- nécessaire pour le WHERE de l'UPDATE
GRANT DELETE ON Blocages         TO uirsport_function;
GRANT SELECT ON Blocages         TO uirsport_function;  -- nécessaire pour le WHERE du DELETE
GRANT INSERT ON JournalFunctions TO uirsport_function;
