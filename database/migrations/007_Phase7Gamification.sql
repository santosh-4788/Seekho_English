BEGIN TRANSACTION;
ALTER TABLE "UserProfiles" ADD "LeaderboardOptIn" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "LearningGoals" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_LearningGoals" PRIMARY KEY AUTOINCREMENT,
    "UserId" TEXT NOT NULL,
    "ProgramSlug" TEXT NOT NULL,
    "StartedOn" TEXT NOT NULL,
    "CompletedOn" TEXT NULL,
    "Abandoned" INTEGER NOT NULL,
    "RewardedDays" TEXT NOT NULL,
    CONSTRAINT "FK_LearningGoals_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE INDEX "IX_LearningGoals_UserId_ProgramSlug" ON "LearningGoals" ("UserId", "ProgramSlug");

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261206035028_Phase7Gamification', '9.0.23');

COMMIT;

