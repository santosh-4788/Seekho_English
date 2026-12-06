BEGIN TRANSACTION;
ALTER TABLE "PracticeQuestions" ADD "ListeningId" INTEGER NULL;

CREATE TABLE "ConversationScenarios" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_ConversationScenarios" PRIMARY KEY AUTOINCREMENT,
    "Slug" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "Category" TEXT NOT NULL,
    "Title" TEXT NOT NULL,
    "HindiTitle" TEXT NOT NULL,
    "Level" INTEGER NOT NULL,
    "Audience" TEXT NOT NULL,
    "BodyJson" TEXT NOT NULL,
    "IsActive" INTEGER NOT NULL
);

CREATE TABLE "ListeningExercises" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_ListeningExercises" PRIMARY KEY AUTOINCREMENT,
    "Slug" TEXT NOT NULL,
    "Title" TEXT NOT NULL,
    "Category" TEXT NOT NULL,
    "Level" INTEGER NOT NULL,
    "LinesJson" TEXT NOT NULL,
    "HindiSummary" TEXT NULL,
    "IsActive" INTEGER NOT NULL
);

CREATE TABLE "PronunciationAttempts" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_PronunciationAttempts" PRIMARY KEY AUTOINCREMENT,
    "UserId" TEXT NOT NULL,
    "Expected" TEXT NOT NULL,
    "Recognised" TEXT NOT NULL,
    "ExpectedWords" INTEGER NOT NULL,
    "MatchedWords" INTEGER NOT NULL,
    "Engine" TEXT NOT NULL,
    "CreatedAt" TEXT NOT NULL,
    CONSTRAINT "FK_PronunciationAttempts_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "SpeakingSessions" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_SpeakingSessions" PRIMARY KEY,
    "UserId" TEXT NOT NULL,
    "ScenarioSlug" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "Engine" TEXT NOT NULL,
    "FollowUpIndex" INTEGER NOT NULL,
    "LearnerTurns" INTEGER NOT NULL,
    "StartedAt" TEXT NOT NULL,
    "LastActivityAt" TEXT NOT NULL,
    "EndedAt" TEXT NULL,
    CONSTRAINT "FK_SpeakingSessions_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "SpeakingAssessments" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_SpeakingAssessments" PRIMARY KEY AUTOINCREMENT,
    "SessionId" TEXT NOT NULL,
    "UserId" TEXT NOT NULL,
    "Source" TEXT NOT NULL,
    "MetricsJson" TEXT NOT NULL,
    "FeedbackJson" TEXT NULL,
    "CreatedAt" TEXT NOT NULL,
    CONSTRAINT "FK_SpeakingAssessments_SpeakingSessions_SessionId" FOREIGN KEY ("SessionId") REFERENCES "SpeakingSessions" ("Id") ON DELETE CASCADE
);

CREATE TABLE "SpeakingMessages" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_SpeakingMessages" PRIMARY KEY AUTOINCREMENT,
    "SessionId" TEXT NOT NULL,
    "Role" TEXT NOT NULL,
    "Text" TEXT NOT NULL,
    "InputMode" TEXT NULL,
    "DurationMs" INTEGER NULL,
    "FeedbackJson" TEXT NULL,
    "CreatedAt" TEXT NOT NULL,
    CONSTRAINT "CK_SpeakingMessages_Role" CHECK (Role IN ('tutor','learner')),
    CONSTRAINT "FK_SpeakingMessages_SpeakingSessions_SessionId" FOREIGN KEY ("SessionId") REFERENCES "SpeakingSessions" ("Id") ON DELETE CASCADE
);

CREATE INDEX "IX_PracticeQuestions_ListeningId" ON "PracticeQuestions" ("ListeningId");

CREATE UNIQUE INDEX "IX_ConversationScenarios_Slug" ON "ConversationScenarios" ("Slug");

CREATE UNIQUE INDEX "IX_ListeningExercises_Slug" ON "ListeningExercises" ("Slug");

CREATE INDEX "IX_PronunciationAttempts_UserId_CreatedAt" ON "PronunciationAttempts" ("UserId", "CreatedAt");

CREATE UNIQUE INDEX "IX_SpeakingAssessments_SessionId" ON "SpeakingAssessments" ("SessionId");

CREATE INDEX "IX_SpeakingMessages_SessionId_Id" ON "SpeakingMessages" ("SessionId", "Id");

CREATE INDEX "IX_SpeakingSessions_UserId_StartedAt" ON "SpeakingSessions" ("UserId", "StartedAt");

CREATE TABLE "ef_temp_PracticeQuestions" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_PracticeQuestions" PRIMARY KEY AUTOINCREMENT,
    "AcceptJson" TEXT NULL,
    "Answer" TEXT NOT NULL,
    "DataJson" TEXT NULL,
    "Difficulty" TEXT NOT NULL,
    "Explanation" TEXT NULL,
    "ExplanationHindi" TEXT NULL,
    "IsActive" INTEGER NOT NULL,
    "Key" TEXT NOT NULL,
    "Level" INTEGER NOT NULL,
    "ListeningId" INTEGER NULL,
    "PassageId" INTEGER NULL,
    "Prompt" TEXT NOT NULL,
    "PromptHindi" TEXT NULL,
    "Source" INTEGER NOT NULL,
    "TopicKey" TEXT NOT NULL,
    "Type" TEXT NOT NULL,
    "UpdatedAt" TEXT NOT NULL,
    CONSTRAINT "FK_PracticeQuestions_ListeningExercises_ListeningId" FOREIGN KEY ("ListeningId") REFERENCES "ListeningExercises" ("Id") ON DELETE SET NULL,
    CONSTRAINT "FK_PracticeQuestions_ReadingPassages_PassageId" FOREIGN KEY ("PassageId") REFERENCES "ReadingPassages" ("Id") ON DELETE SET NULL
);

INSERT INTO "ef_temp_PracticeQuestions" ("Id", "AcceptJson", "Answer", "DataJson", "Difficulty", "Explanation", "ExplanationHindi", "IsActive", "Key", "Level", "ListeningId", "PassageId", "Prompt", "PromptHindi", "Source", "TopicKey", "Type", "UpdatedAt")
SELECT "Id", "AcceptJson", "Answer", "DataJson", "Difficulty", "Explanation", "ExplanationHindi", "IsActive", "Key", "Level", "ListeningId", "PassageId", "Prompt", "PromptHindi", "Source", "TopicKey", "Type", "UpdatedAt"
FROM "PracticeQuestions";

COMMIT;

PRAGMA foreign_keys = 0;

BEGIN TRANSACTION;
DROP TABLE "PracticeQuestions";

ALTER TABLE "ef_temp_PracticeQuestions" RENAME TO "PracticeQuestions";

COMMIT;

PRAGMA foreign_keys = 1;

BEGIN TRANSACTION;
CREATE INDEX "IX_PracticeQuestions_IsActive_Type_Level" ON "PracticeQuestions" ("IsActive", "Type", "Level");

CREATE UNIQUE INDEX "IX_PracticeQuestions_Key" ON "PracticeQuestions" ("Key");

CREATE INDEX "IX_PracticeQuestions_ListeningId" ON "PracticeQuestions" ("ListeningId");

CREATE INDEX "IX_PracticeQuestions_PassageId" ON "PracticeQuestions" ("PassageId");

CREATE INDEX "IX_PracticeQuestions_TopicKey" ON "PracticeQuestions" ("TopicKey");

COMMIT;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261205173218_Phase4Speaking', '9.0.23');

