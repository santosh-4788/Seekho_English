BEGIN TRANSACTION;
CREATE TABLE "GameScores" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_GameScores" PRIMARY KEY,
    "UserId" TEXT NOT NULL,
    "GameSlug" TEXT NOT NULL,
    "Level" INTEGER NOT NULL,
    "Score" INTEGER NOT NULL,
    "MaxScore" INTEGER NOT NULL,
    "Correct" INTEGER NOT NULL,
    "Total" INTEGER NOT NULL,
    "Stars" INTEGER NOT NULL,
    "DurationSeconds" INTEGER NULL,
    "Context" TEXT NULL,
    "PlayedAt" TEXT NOT NULL,
    "LocalDate" TEXT NOT NULL,
    "RecordedAt" TEXT NOT NULL,
    CONSTRAINT "CK_GameScores_Range" CHECK (Score >= 0 AND Score <= MaxScore AND Correct >= 0 AND Correct <= Total AND Stars BETWEEN 0 AND 3),
    CONSTRAINT "FK_GameScores_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "LearningGames" (
    "Slug" TEXT NOT NULL CONSTRAINT "PK_LearningGames" PRIMARY KEY,
    "Number" INTEGER NOT NULL,
    "Title" TEXT NOT NULL,
    "HindiTitle" TEXT NOT NULL,
    "Audience" TEXT NOT NULL,
    "MaxLevel" INTEGER NOT NULL,
    "IsActive" INTEGER NOT NULL
);

CREATE TABLE "UserAchievements" (
    "UserId" TEXT NOT NULL,
    "AchievementKey" TEXT NOT NULL,
    "EarnedAt" TEXT NOT NULL,
    CONSTRAINT "PK_UserAchievements" PRIMARY KEY ("UserId", "AchievementKey"),
    CONSTRAINT "FK_UserAchievements_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE INDEX "IX_GameScores_UserId_GameSlug_Level" ON "GameScores" ("UserId", "GameSlug", "Level");

CREATE INDEX "IX_GameScores_UserId_LocalDate" ON "GameScores" ("UserId", "LocalDate");

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261206030246_Phase5Games', '9.0.23');

COMMIT;

