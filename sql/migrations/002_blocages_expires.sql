-- =====================================================================
--  Migration 002 : durcissement de la règle des 48 h
--  À exécuter sur une base créée avec une version précédente de schema.sql.
--  (Une nouvelle base créée avec schema.sql contient déjà ces changements.)
--
--  1. sp_Reserver supprime les blocages expirés avant de vérifier la règle R5 :
--     les joueurs ne restent plus bloqués si l'Azure Function n'a pas pu passer.
--  2. Le message de refus (50006) ne contient plus le nom de l'étudiant bloqué.
--  3. La vue v_Blocages n'affiche que les blocages encore en cours.
--
--  Query editor du portail : exécuter les deux blocs l'un après l'autre
--  (sélectionner le bloc, puis Run). Avec sqlcmd / Azure Data Studio : tel quel.
-- =====================================================================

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
