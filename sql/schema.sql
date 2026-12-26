-- =====================================================================
--  Projet Cloud Azure - UIR Sport : réservation des terrains de l'UIR
--  Réservation GRATUITE, réservée aux étudiants de l'université
--  8 terrains : 2 foot, 2 basket, 2 tennis, 2 padel
--
--  Règles métier (toutes vérifiées dans sp_Reserver) :
--   R1. Matchs de 16h à 23h : 7 créneaux d'1 h (1 h = 1 match) : 16h, 17h ... 22h.
--       Un créneau (terrain + date + heure) ne peut être réservé qu'une fois.
--   R2. Chaque joueur fournit : code étudiant (EXACTEMENT 6 chiffres) + nom + photo de la carte.
--   R3. Nombre de joueurs : Football 14 | Basket 10 | Tennis 2-4 | Padel 2-4
--   R4. On réserve UNIQUEMENT pour le jour même (aujourd'hui).
--   R5. Tous les joueurs d'une réservation sont BLOQUÉS 48 h (tous sports) :
--         - POSÉ par sp_Reserver (table Blocages)
--         - LEVÉ par l'Azure Function "lever_blocage" 48 h plus tard
--           (et ignoré dès son expiration, même si la Function n'est pas passée)
--   R6. On ne peut réserver qu'entre 8h et 14h (heure du Maroc).
--   Pas d'annulation.
--
--  Table Parametres : horaires de réservation + "mode_demo".
--   mode_demo = 1 -> R4 et R6 désactivées (pour tester / faire la démo à
--   n'importe quelle heure). TOUJOURS remettre mode_demo = 0 ensuite.
--
--  Fuseaux horaires (Azure SQL fonctionne en UTC) :
--   - Blocages : en UTC ; créneaux (date_resa + heure_debut) : heure du Maroc
--
--  Query editor : exécuter les blocs UN PAR UN (séparés par "GO").
-- =====================================================================

-- ===================== BLOC 0 : remise à zéro =========================
DROP VIEW IF EXISTS v_PourFunction, v_Blocages, v_Planning;
DROP PROCEDURE IF EXISTS sp_Reserver, sp_Annuler;
DROP TABLE IF EXISTS Parametres, JournalFunctions, Blocages, Joueurs, Reservations, Terrains, Sports;
GO

-- ===================== BLOC 1 : les tables ============================
CREATE TABLE Sports (
    id           INT IDENTITY(1,1) PRIMARY KEY,
    nom          NVARCHAR(50) NOT NULL UNIQUE,
    joueurs_min  TINYINT      NOT NULL,
    joueurs_max  TINYINT      NOT NULL,
    CONSTRAINT CK_Sports_Joueurs CHECK (joueurs_min >= 1 AND joueurs_min <= joueurs_max)
);

CREATE TABLE Terrains (
    id           INT IDENTITY(1,1) PRIMARY KEY,
    nom          NVARCHAR(50)  NOT NULL UNIQUE,
    sport_id     INT           NOT NULL REFERENCES Sports(id),
    description  NVARCHAR(255) NULL,
    photo_url    NVARCHAR(500) NULL,
    actif        BIT           NOT NULL DEFAULT 1
);

CREATE TABLE Reservations (
    id                 INT IDENTITY(1,1) PRIMARY KEY,
    code_reservation   CHAR(6)       NOT NULL UNIQUE,
    terrain_id         INT           NOT NULL REFERENCES Terrains(id),
    date_resa          DATE          NOT NULL,
    heure_debut        TINYINT       NOT NULL CHECK (heure_debut BETWEEN 16 AND 22), -- 22 = 22h-23h
    debut              AS DATEADD(HOUR, heure_debut, CAST(date_resa AS DATETIME2(0))), -- heure du Maroc
    responsable_nom    NVARCHAR(100) NOT NULL,
    responsable_email  NVARCHAR(150) NOT NULL,
    email_envoye       BIT           NOT NULL DEFAULT 0,
    rappel_envoye      BIT           NOT NULL DEFAULT 0,
    date_creation      DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_Reservation_Creneau UNIQUE (terrain_id, date_resa, heure_debut)  -- R1
);

CREATE TABLE Joueurs (
    id              INT IDENTITY(1,1) PRIMARY KEY,
    reservation_id  INT           NOT NULL REFERENCES Reservations(id) ON DELETE CASCADE,
    code_etudiant   VARCHAR(20)   NOT NULL,   -- chiffres uniquement (texte pour garder les 0 du début)
    nom             NVARCHAR(100) NOT NULL,
    carte_blob      NVARCHAR(200) NOT NULL,   -- ex. 'K7P2QX/2026123.jpg' (conteneur privé)
    CONSTRAINT UQ_Joueur_Reservation UNIQUE (reservation_id, code_etudiant),
    CONSTRAINT CK_Joueurs_CodeChiffres CHECK (code_etudiant LIKE '[0-9][0-9][0-9][0-9][0-9][0-9]')
);
CREATE INDEX IX_Joueurs_CodeEtudiant ON Joueurs (code_etudiant);

CREATE TABLE Blocages (
    code_etudiant   VARCHAR(20)   NOT NULL PRIMARY KEY,
    nom             NVARCHAR(100) NOT NULL,
    reservation_id  INT           NOT NULL REFERENCES Reservations(id) ON DELETE CASCADE,
    bloque_depuis   DATETIME2(0)  NOT NULL DEFAULT SYSUTCDATETIME(),  -- UTC
    bloque_jusqu_a  DATETIME2(0)  NOT NULL,                           -- UTC
    CONSTRAINT CK_Blocages_CodeChiffres CHECK (code_etudiant LIKE '[0-9][0-9][0-9][0-9][0-9][0-9]')
);

CREATE TABLE JournalFunctions (
    id         INT IDENTITY(1,1) PRIMARY KEY,
    date_utc   DATETIME2(0)  NOT NULL DEFAULT SYSUTCDATETIME(),
    fonction   NVARCHAR(50)  NOT NULL,
    details    NVARCHAR(400) NULL
);

CREATE TABLE Parametres (
    id                   INT     NOT NULL PRIMARY KEY CHECK (id = 1),  -- une seule ligne
    resa_heure_ouverture TINYINT NOT NULL,   -- 8  -> réservations à partir de 8h00
    resa_heure_fermeture TINYINT NOT NULL,   -- 14 -> jusqu'à 13h59
    mode_demo            BIT     NOT NULL DEFAULT 0,
    CONSTRAINT CK_Parametres_Heures CHECK (resa_heure_ouverture < resa_heure_fermeture
                                           AND resa_heure_fermeture <= 24)
);
GO

-- ===================== BLOC 2 : procédure de réservation ==============
-- @joueurs = JSON : [{"code_etudiant":"2026123","nom":"Aya","carte_blob":"K7P2QX/2026123.jpg"}, ...]
-- @duree_blocage_min = 2880 (48 h). Pour la démo : 3.
-- Codes d'erreur renvoyés (le site affiche le message tel quel) :
--   50001 terrain | 50002 nb joueurs | 50003 champs manquants | 50004 doublon
--   50005 créneau pris | 50006 joueur bloqué 48 h | 50007 créneau passé
--   50009 heure hors 16h-23h | 50011 hors 8h-14h | 50012 pas aujourd'hui | 50013 données invalides
--   50014 code étudiant avec autre chose que des chiffres
CREATE OR ALTER PROCEDURE sp_Reserver
    @code_reservation   CHAR(6),
    @terrain_id         INT,
    @date_resa          DATE,
    @heure_debut        TINYINT,
    @responsable_nom    NVARCHAR(100),
    @responsable_email  NVARCHAR(150),
    @joueurs            NVARCHAR(MAX),
    @duree_blocage_min  INT = 2880
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @msg NVARCHAR(400);

    -- 0) Données de base présentes et JSON valide
    IF ISNULL(LTRIM(RTRIM(@responsable_nom)), '') = '' OR ISNULL(LTRIM(RTRIM(@responsable_email)), '') = ''
       OR ISJSON(@joueurs) = 0
        THROW 50013, N'Formulaire incomplet ou invalide.', 1;

    -- Liste des joueurs
    DECLARE @liste TABLE (code_etudiant VARCHAR(20), nom NVARCHAR(100), carte_blob NVARCHAR(200));
    INSERT INTO @liste (code_etudiant, nom, carte_blob)
    SELECT LTRIM(RTRIM(code_etudiant)), LTRIM(RTRIM(nom)), carte_blob
    FROM OPENJSON(@joueurs)
         WITH (code_etudiant VARCHAR(20)   '$.code_etudiant',
               nom           NVARCHAR(100) '$.nom',
               carte_blob    NVARCHAR(200) '$.carte_blob');
    DECLARE @nb INT = (SELECT COUNT(*) FROM @liste);

    -- Terrain valide
    DECLARE @sport NVARCHAR(50), @min TINYINT, @max TINYINT;
    SELECT @sport = s.nom, @min = s.joueurs_min, @max = s.joueurs_max
    FROM Terrains t JOIN Sports s ON s.id = t.sport_id
    WHERE t.id = @terrain_id AND t.actif = 1;
    IF @sport IS NULL
        THROW 50001, N'Terrain introuvable ou en maintenance.', 1;

    -- Heure actuelle au Maroc + paramètres
    DECLARE @maintenant_maroc DATETIME2(0) =
        CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Morocco Standard Time' AS DATETIME2(0));
    DECLARE @ouv TINYINT, @ferm TINYINT, @demo BIT;
    SELECT @ouv = resa_heure_ouverture, @ferm = resa_heure_fermeture, @demo = mode_demo
    FROM Parametres WHERE id = 1;

    IF @demo = 0
    BEGIN
        -- R6 : réservations seulement entre 8h et 14h
        IF DATEPART(HOUR, @maintenant_maroc) < @ouv OR DATEPART(HOUR, @maintenant_maroc) >= @ferm
        BEGIN
            SET @msg = CONCAT(N'Les réservations sont ouvertes uniquement de ', @ouv, N'h à ', @ferm, N'h.');
            THROW 50011, @msg, 1;
        END
        -- R4 : uniquement pour aujourd'hui
        IF @date_resa <> CAST(@maintenant_maroc AS DATE)
            THROW 50012, N'On ne peut réserver que pour aujourd''hui.', 1;
    END

    -- R1 : matchs de 16h à 23h
    IF @heure_debut NOT BETWEEN 16 AND 22
        THROW 50009, N'Les matchs ont lieu de 16h à 23h (créneaux d''1 heure).', 1;

    -- Créneau pas déjà passé
    DECLARE @debut DATETIME2(0) = DATEADD(HOUR, @heure_debut, CAST(@date_resa AS DATETIME2(0)));
    IF @debut <= @maintenant_maroc
        THROW 50007, N'Ce créneau est déjà passé.', 1;

    -- R3 : nombre de joueurs
    IF @nb < @min OR @nb > @max
    BEGIN
        SET @msg = CONCAT(N'Le ', @sport, N' demande ',
                          CASE WHEN @min = @max THEN CONCAT(N'exactement ', @min)
                               ELSE CONCAT(N'entre ', @min, N' et ', @max) END,
                          N' joueurs (', @nb, N' fournis).');
        THROW 50002, @msg, 1;
    END

    -- R2 : code étudiant + nom + carte pour chaque joueur
    IF EXISTS (SELECT 1 FROM @liste
               WHERE ISNULL(code_etudiant, '') = '' OR ISNULL(nom, '') = '' OR ISNULL(carte_blob, '') = '')
        THROW 50003, N'Chaque joueur doit fournir son code étudiant, son nom et la photo de sa carte étudiant.', 1;

    -- R2 : le code étudiant contient exactement 6 chiffres
    IF EXISTS (SELECT 1 FROM @liste WHERE code_etudiant NOT LIKE '[0-9][0-9][0-9][0-9][0-9][0-9]')
        THROW 50014, N'Le code étudiant doit contenir exactement 6 chiffres.', 1;

    -- Pas deux fois le même étudiant
    IF (SELECT COUNT(DISTINCT code_etudiant) FROM @liste) < @nb
        THROW 50004, N'Un même étudiant apparaît deux fois dans la liste des joueurs.', 1;

    BEGIN TRANSACTION;
        EXEC sp_getapplock @Resource = 'reservation', @LockMode = 'Exclusive', @LockOwner = 'Transaction';

        -- Blocages expirés : normalement supprimés par l'Azure Function, mais on ne dépend
        -- pas d'elle (si son appel échoue, les joueurs ne doivent pas rester bloqués).
        DELETE FROM Blocages WHERE bloque_jusqu_a <= SYSUTCDATETIME();

        -- R1 : créneau libre
        IF EXISTS (SELECT 1 FROM Reservations
                   WHERE terrain_id = @terrain_id AND date_resa = @date_resa AND heure_debut = @heure_debut)
            THROW 50005, N'Ce créneau est déjà réservé. Choisissez une autre heure ou un autre terrain.', 1;

        -- R5 : un des joueurs est-il bloqué ?
        DECLARE @b_code VARCHAR(20), @b_fin DATETIME2(0);
        SELECT TOP 1 @b_code = b.code_etudiant,
                     @b_fin = CAST(b.bloque_jusqu_a AT TIME ZONE 'UTC'
                                   AT TIME ZONE 'Morocco Standard Time' AS DATETIME2(0))
        FROM @liste l JOIN Blocages b ON b.code_etudiant = l.code_etudiant
        ORDER BY b.bloque_jusqu_a DESC;

        IF @b_code IS NOT NULL
        BEGIN
            -- Le message ne contient pas le nom : sinon n'importe qui pourrait retrouver
            -- le nom d'un étudiant à partir de son code.
            SET @msg = CONCAT(N'Refusé : le code étudiant ', @b_code,
                              N' a déjà réservé récemment et reste bloqué(e) jusqu''au ',
                              FORMAT(@b_fin, N'dd/MM/yyyy HH:mm'), N' (règle des 48 h).');
            THROW 50006, @msg, 1;
        END

        -- Enregistrement
        INSERT INTO Reservations (code_reservation, terrain_id, date_resa, heure_debut, responsable_nom, responsable_email)
        VALUES (@code_reservation, @terrain_id, @date_resa, @heure_debut,
                LTRIM(RTRIM(@responsable_nom)), LTRIM(RTRIM(@responsable_email)));
        DECLARE @reservation_id INT = SCOPE_IDENTITY();

        INSERT INTO Joueurs (reservation_id, code_etudiant, nom, carte_blob)
        SELECT @reservation_id, code_etudiant, nom, carte_blob FROM @liste;

        -- R5 : blocage 48 h de tous les joueurs (UTC)
        INSERT INTO Blocages (code_etudiant, nom, reservation_id, bloque_depuis, bloque_jusqu_a)
        SELECT code_etudiant, nom, @reservation_id, SYSUTCDATETIME(),
               DATEADD(MINUTE, @duree_blocage_min, SYSUTCDATETIME())
        FROM @liste;
    COMMIT;

    SELECT @reservation_id AS reservation_id, @code_reservation AS code_reservation;
END
GO

-- ===================== BLOC 3 : vue Planning ==========================
CREATE OR ALTER VIEW v_Planning AS
SELECT  r.id AS reservation_id, r.code_reservation, r.date_resa, r.heure_debut, r.debut,
        t.id AS terrain_id, t.nom AS terrain, s.nom AS sport,
        r.responsable_nom, r.responsable_email,
        r.email_envoye, r.rappel_envoye,
        (SELECT COUNT(*) FROM Joueurs j WHERE j.reservation_id = r.id) AS nb_joueurs
FROM    Reservations r
JOIN    Terrains t ON t.id = r.terrain_id
JOIN    Sports   s ON s.id = t.sport_id;
GO

-- ===================== BLOC 4 : vue des blocages (heure du Maroc) =====
CREATE OR ALTER VIEW v_Blocages AS
SELECT  b.code_etudiant, b.nom, r.code_reservation, s.nom AS sport, t.nom AS terrain,
        CAST(b.bloque_depuis  AT TIME ZONE 'UTC' AT TIME ZONE 'Morocco Standard Time' AS DATETIME2(0)) AS bloque_depuis,
        CAST(b.bloque_jusqu_a AT TIME ZONE 'UTC' AT TIME ZONE 'Morocco Standard Time' AS DATETIME2(0)) AS bloque_jusqu_a
FROM    Blocages b
JOIN    Reservations r ON r.id = b.reservation_id
JOIN    Terrains t     ON t.id = r.terrain_id
JOIN    Sports s       ON s.id = t.sport_id
WHERE   b.bloque_jusqu_a > SYSUTCDATETIME();
GO

-- ===================== BLOC 5 : vue pour la Function ==================
CREATE OR ALTER VIEW v_PourFunction AS
SELECT  r.id AS reservation_id, r.code_reservation,
        r.responsable_nom, r.responsable_email,
        t.nom AS terrain, s.nom AS sport, r.date_resa, r.heure_debut,
        r.email_envoye, r.rappel_envoye,
        (SELECT MAX(b.bloque_jusqu_a) FROM Blocages b WHERE b.reservation_id = r.id) AS fin_blocage_utc,
        CAST(DATEADD(HOUR, -1, r.debut) AT TIME ZONE 'Morocco Standard Time'
             AT TIME ZONE 'UTC' AS DATETIME2(0)) AS rappel_utc,
        (SELECT COUNT(*) FROM Joueurs j WHERE j.reservation_id = r.id) AS nb_joueurs
FROM    Reservations r
JOIN    Terrains t ON t.id = r.terrain_id
JOIN    Sports   s ON s.id = t.sport_id;
GO

-- ===================== BLOC 6 : données de départ =====================
INSERT INTO Sports (nom, joueurs_min, joueurs_max) VALUES
    (N'Football', 14, 14),
    (N'Basket',   10, 10),
    (N'Tennis',    2,  4),
    (N'Padel',     2,  4);

-- <STORAGE> sera remplacé par le nom du compte de stockage (étape 7)
INSERT INTO Terrains (nom, sport_id, description, photo_url) VALUES
    (N'Foot 1',   1, N'Gazon synthétique, éclairé',        N'https://<STORAGE>.blob.core.windows.net/terrains/foot1.jpg'),
    (N'Foot 2',   1, N'Gazon synthétique, éclairé',        N'https://<STORAGE>.blob.core.windows.net/terrains/foot2.jpg'),
    (N'Basket 1', 2, N'Extérieur, paniers réglementaires', N'https://<STORAGE>.blob.core.windows.net/terrains/basket1.jpg'),
    (N'Basket 2', 2, N'Extérieur',                         N'https://<STORAGE>.blob.core.windows.net/terrains/basket2.jpg'),
    (N'Tennis 1', 3, N'Surface dure',                      N'https://<STORAGE>.blob.core.windows.net/terrains/tennis1.jpg'),
    (N'Tennis 2', 3, N'Surface dure',                      N'https://<STORAGE>.blob.core.windows.net/terrains/tennis2.jpg'),
    (N'Padel 1',  4, N'Court vitré, extérieur',            N'https://<STORAGE>.blob.core.windows.net/terrains/padel1.jpg'),
    (N'Padel 2',  4, N'Court vitré, couvert',              N'https://<STORAGE>.blob.core.windows.net/terrains/padel2.jpg');

-- R6 : réservations de 8h à 14h, mode démo désactivé
INSERT INTO Parametres (id, resa_heure_ouverture, resa_heure_fermeture, mode_demo) VALUES (1, 8, 14, 0);
GO

-- ===================== BLOC 7 : deux réservations de test =============
-- Mode démo activé le temps des tests (sinon ils échouent hors 8h-14h)
UPDATE Parametres SET mode_demo = 1 WHERE id = 1;

DECLARE @demain DATE = DATEADD(DAY, 1, CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Morocco Standard Time' AS DATE));

EXEC sp_Reserver 'TEST01', 5, @demain, 17, N'Étudiant A', N'test.a@example.com',
     N'[{"code_etudiant":"900001","nom":"Étudiant A","carte_blob":"TEST01/900001.jpg"},
        {"code_etudiant":"900002","nom":"Étudiant B","carte_blob":"TEST01/900002.jpg"}]';

EXEC sp_Reserver 'TEST02', 7, @demain, 19, N'Étudiant C', N'test.c@example.com',
     N'[{"code_etudiant":"900003","nom":"Étudiant C","carte_blob":"TEST02/900003.jpg"},
        {"code_etudiant":"900004","nom":"Étudiant D","carte_blob":"TEST02/900004.jpg"},
        {"code_etudiant":"900005","nom":"Étudiant E","carte_blob":"TEST02/900005.jpg"},
        {"code_etudiant":"900006","nom":"Étudiant F","carte_blob":"TEST02/900006.jpg"}]';
GO

-- ===================== BLOC 8 : vérification ==========================
-- Attendu : 4 | 8 | 2 | 6 | 6
SELECT (SELECT COUNT(*) FROM Sports)       AS sports,
       (SELECT COUNT(*) FROM Terrains)     AS terrains,
       (SELECT COUNT(*) FROM Reservations) AS reservations,
       (SELECT COUNT(*) FROM Joueurs)      AS joueurs,
       (SELECT COUNT(*) FROM Blocages)     AS blocages;
GO

-- ===================== BLOC 9 : test R5 (doit être REFUSÉ) ============
DECLARE @d DATE = DATEADD(DAY, 1, CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Morocco Standard Time' AS DATE));
EXEC sp_Reserver 'TEST03', 8, @d, 20, N'Étudiant A', N'test.a@example.com',
     N'[{"code_etudiant":"900001","nom":"Étudiant A","carte_blob":"TEST03/900001.jpg"},
        {"code_etudiant":"900009","nom":"Étudiant Z","carte_blob":"TEST03/900009.jpg"}]';
GO

-- ===================== BLOC 10 : nettoyage + retour au mode normal ====
DELETE FROM Reservations WHERE code_reservation LIKE 'TEST%';  -- supprime aussi joueurs et blocages
UPDATE Parametres SET mode_demo = 0 WHERE id = 1;
SELECT * FROM Parametres;   -- attendu : 8 | 14 | 0
GO

-- =====================================================================
--  REQUÊTES UTILISÉES PAR LE SITE (Flask)
-- =====================================================================
-- Paramètres (bandeau "réservations ouvertes de 8h à 14h") :
--   SELECT resa_heure_ouverture, resa_heure_fermeture, mode_demo FROM Parametres WHERE id = 1;
-- Planning d'aujourd'hui : créneaux pris pour un terrain
--   SELECT heure_debut FROM Reservations WHERE terrain_id = ? AND date_resa = ?;
-- Réserver : EXEC sp_Reserver ?, ?, ?, ?, ?, ?, ?, ?
--   puis appeler la Function envoyer_confirmation avec {"code_reservation": "..."}
-- "Puis-je jouer ?" (aucune ligne = peut réserver) :
--   SELECT sport, terrain, bloque_depuis, bloque_jusqu_a FROM v_Blocages WHERE code_etudiant = ?;
-- Admin : SELECT * FROM v_Blocages ORDER BY bloque_jusqu_a;
-- Admin : réservations du jour :
--   SELECT * FROM v_Planning
--   WHERE date_resa = CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Morocco Standard Time' AS DATE)
--   ORDER BY terrain, heure_debut;
-- Admin : SELECT code_etudiant, nom, carte_blob FROM Joueurs WHERE reservation_id = ?;
-- Admin : SELECT TOP 50 * FROM JournalFunctions ORDER BY id DESC;
-- Mode démo : UPDATE Parametres SET mode_demo = 1 WHERE id = 1;   (puis remettre 0)
