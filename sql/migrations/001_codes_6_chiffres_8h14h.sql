ALTER TABLE Joueurs DROP CONSTRAINT IF EXISTS CK_Joueurs_CodeChiffres;
ALTER TABLE Joueurs WITH NOCHECK ADD CONSTRAINT CK_Joueurs_CodeChiffres CHECK (code_etudiant LIKE '[0-9][0-9][0-9][0-9][0-9][0-9]');
ALTER TABLE Blocages DROP CONSTRAINT IF EXISTS CK_Blocages_CodeChiffres;
ALTER TABLE Blocages WITH NOCHECK ADD CONSTRAINT CK_Blocages_CodeChiffres CHECK (code_etudiant LIKE '[0-9][0-9][0-9][0-9][0-9][0-9]');

EXEC(N'CREATE OR ALTER PROCEDURE sp_Reserver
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
    IF ISNULL(LTRIM(RTRIM(@responsable_nom)), '''') = '''' OR ISNULL(LTRIM(RTRIM(@responsable_email)), '''') = ''''
       OR ISJSON(@joueurs) = 0
        THROW 50013, N''Formulaire incomplet ou invalide.'', 1;
    DECLARE @liste TABLE (code_etudiant VARCHAR(20), nom NVARCHAR(100), carte_blob NVARCHAR(200));
    INSERT INTO @liste (code_etudiant, nom, carte_blob)
    SELECT LTRIM(RTRIM(code_etudiant)), LTRIM(RTRIM(nom)), carte_blob
    FROM OPENJSON(@joueurs)
         WITH (code_etudiant VARCHAR(20)   ''$.code_etudiant'',
               nom           NVARCHAR(100) ''$.nom'',
               carte_blob    NVARCHAR(200) ''$.carte_blob'');
    DECLARE @nb INT = (SELECT COUNT(*) FROM @liste);
    DECLARE @sport NVARCHAR(50), @min TINYINT, @max TINYINT;
    SELECT @sport = s.nom, @min = s.joueurs_min, @max = s.joueurs_max
    FROM Terrains t JOIN Sports s ON s.id = t.sport_id
    WHERE t.id = @terrain_id AND t.actif = 1;
    IF @sport IS NULL
        THROW 50001, N''Terrain introuvable ou en maintenance.'', 1;
    DECLARE @maintenant_maroc DATETIME2(0) =
        CAST(SYSDATETIMEOFFSET() AT TIME ZONE ''Morocco Standard Time'' AS DATETIME2(0));
    DECLARE @ouv TINYINT, @ferm TINYINT, @demo BIT;
    SELECT @ouv = resa_heure_ouverture, @ferm = resa_heure_fermeture, @demo = mode_demo
    FROM Parametres WHERE id = 1;
    IF @demo = 0
    BEGIN
        IF DATEPART(HOUR, @maintenant_maroc) < @ouv OR DATEPART(HOUR, @maintenant_maroc) >= @ferm
        BEGIN
            SET @msg = CONCAT(N''Les réservations sont ouvertes uniquement de '', @ouv, N''h à '', @ferm, N''h.'');
            THROW 50011, @msg, 1;
        END
        IF @date_resa <> CAST(@maintenant_maroc AS DATE)
            THROW 50012, N''On ne peut réserver que pour aujourd''''hui.'', 1;
    END
    IF @heure_debut NOT BETWEEN 16 AND 22
        THROW 50009, N''Les matchs ont lieu de 16h à 23h (créneaux d''''1 heure).'', 1;
    DECLARE @debut DATETIME2(0) = DATEADD(HOUR, @heure_debut, CAST(@date_resa AS DATETIME2(0)));
    IF @debut <= @maintenant_maroc
        THROW 50007, N''Ce créneau est déjà passé.'', 1;
    IF @nb < @min OR @nb > @max
    BEGIN
        SET @msg = CONCAT(N''Le '', @sport, N'' demande '',
                          CASE WHEN @min = @max THEN CONCAT(N''exactement '', @min)
                               ELSE CONCAT(N''entre '', @min, N'' et '', @max) END,
                          N'' joueurs ('', @nb, N'' fournis).'');
        THROW 50002, @msg, 1;
    END
    IF EXISTS (SELECT 1 FROM @liste
               WHERE ISNULL(code_etudiant, '''') = '''' OR ISNULL(nom, '''') = '''' OR ISNULL(carte_blob, '''') = '''')
        THROW 50003, N''Chaque joueur doit fournir son code étudiant, son nom et la photo de sa carte étudiant.'', 1;
    IF EXISTS (SELECT 1 FROM @liste WHERE code_etudiant NOT LIKE ''[0-9][0-9][0-9][0-9][0-9][0-9]'')
        THROW 50014, N''Le code étudiant doit contenir exactement 6 chiffres.'', 1;
    IF (SELECT COUNT(DISTINCT code_etudiant) FROM @liste) < @nb
        THROW 50004, N''Un même étudiant apparaît deux fois dans la liste des joueurs.'', 1;
    BEGIN TRANSACTION;
        EXEC sp_getapplock @Resource = ''reservation'', @LockMode = ''Exclusive'', @LockOwner = ''Transaction'';
        IF EXISTS (SELECT 1 FROM Reservations
                   WHERE terrain_id = @terrain_id AND date_resa = @date_resa AND heure_debut = @heure_debut)
            THROW 50005, N''Ce créneau est déjà réservé. Choisissez une autre heure ou un autre terrain.'', 1;
        DECLARE @b_code VARCHAR(20), @b_nom NVARCHAR(100), @b_fin DATETIME2(0);
        SELECT TOP 1 @b_code = b.code_etudiant, @b_nom = b.nom,
                     @b_fin = CAST(b.bloque_jusqu_a AT TIME ZONE ''UTC''
                                   AT TIME ZONE ''Morocco Standard Time'' AS DATETIME2(0))
        FROM @liste l JOIN Blocages b ON b.code_etudiant = l.code_etudiant
        ORDER BY b.bloque_jusqu_a DESC;
        IF @b_code IS NOT NULL
        BEGIN
            SET @msg = CONCAT(N''Refusé : '', @b_nom, N'' ('', @b_code,
                              N'') a déjà réservé récemment et reste bloqué(e) jusqu''''au '',
                              FORMAT(@b_fin, N''dd/MM/yyyy HH:mm''), N'' (règle des 48 h).'');
            THROW 50006, @msg, 1;
        END
        INSERT INTO Reservations (code_reservation, terrain_id, date_resa, heure_debut, responsable_nom, responsable_email)
        VALUES (@code_reservation, @terrain_id, @date_resa, @heure_debut,
                LTRIM(RTRIM(@responsable_nom)), LTRIM(RTRIM(@responsable_email)));
        DECLARE @reservation_id INT = SCOPE_IDENTITY();
        INSERT INTO Joueurs (reservation_id, code_etudiant, nom, carte_blob)
        SELECT @reservation_id, code_etudiant, nom, carte_blob FROM @liste;
        INSERT INTO Blocages (code_etudiant, nom, reservation_id, bloque_depuis, bloque_jusqu_a)
        SELECT code_etudiant, nom, @reservation_id, SYSUTCDATETIME(),
               DATEADD(MINUTE, @duree_blocage_min, SYSUTCDATETIME())
        FROM @liste;
    COMMIT;
    SELECT @reservation_id AS reservation_id, @code_reservation AS code_reservation;
END');

UPDATE Parametres SET resa_heure_ouverture = 8, resa_heure_fermeture = 14, mode_demo = 0 WHERE id = 1;
SELECT * FROM Parametres;
