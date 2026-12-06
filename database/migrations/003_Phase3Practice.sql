BEGIN TRANSACTION;
ALTER TABLE "QuizAttempts" ADD "DurationSeconds" INTEGER NULL;

ALTER TABLE "QuizAttempts" ADD "Mode" TEXT NULL;

ALTER TABLE "QuizAttempts" ADD "SelfCheckedCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "QuizAttempts" ADD "Title" TEXT NULL;

CREATE TABLE "DailyPractice" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_DailyPractice" PRIMARY KEY AUTOINCREMENT,
    "UserId" TEXT NOT NULL,
    "LocalDate" TEXT NOT NULL,
    "Difficulty" TEXT NOT NULL,
    "PlanJson" TEXT NOT NULL,
    "CreatedAt" TEXT NOT NULL,
    "UpdatedAt" TEXT NOT NULL,
    CONSTRAINT "FK_DailyPractice_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "QuizResponses" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_QuizResponses" PRIMARY KEY AUTOINCREMENT,
    "AttemptId" TEXT NOT NULL,
    "UserId" TEXT NOT NULL,
    "QuestionKey" TEXT NOT NULL,
    "TopicKey" TEXT NOT NULL,
    "Type" TEXT NOT NULL,
    "Response" TEXT NULL,
    "IsCorrect" INTEGER NOT NULL,
    "SelfAssessed" INTEGER NOT NULL,
    "AnsweredAt" TEXT NOT NULL,
    CONSTRAINT "FK_QuizResponses_QuizAttempts_AttemptId" FOREIGN KEY ("AttemptId") REFERENCES "QuizAttempts" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_QuizResponses_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "ReadingPassages" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_ReadingPassages" PRIMARY KEY AUTOINCREMENT,
    "Slug" TEXT NOT NULL,
    "Title" TEXT NOT NULL,
    "Level" INTEGER NOT NULL,
    "Text" TEXT NOT NULL,
    "HindiSummary" TEXT NULL,
    "Source" INTEGER NOT NULL,
    "IsActive" INTEGER NOT NULL
);

CREATE TABLE "RevisionSchedule" (
    "UserId" TEXT NOT NULL,
    "ItemType" TEXT NOT NULL,
    "ItemKey" TEXT NOT NULL,
    "TopicKey" TEXT NULL,
    "Ease" REAL NOT NULL,
    "IntervalDays" INTEGER NOT NULL,
    "Repetitions" INTEGER NOT NULL,
    "Lapses" INTEGER NOT NULL,
    "DueDate" TEXT NOT NULL,
    "LastQuality" INTEGER NULL,
    "LastReviewedAt" TEXT NULL,
    "CreatedAt" TEXT NOT NULL,
    CONSTRAINT "PK_RevisionSchedule" PRIMARY KEY ("UserId", "ItemType", "ItemKey"),
    CONSTRAINT "CK_RevisionSchedule_Type" CHECK (ItemType IN ('question','word')),
    CONSTRAINT "FK_RevisionSchedule_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "PracticeQuestions" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_PracticeQuestions" PRIMARY KEY AUTOINCREMENT,
    "Key" TEXT NOT NULL,
    "Type" TEXT NOT NULL,
    "TopicKey" TEXT NOT NULL,
    "Level" INTEGER NOT NULL,
    "Difficulty" TEXT NOT NULL,
    "Prompt" TEXT NOT NULL,
    "PromptHindi" TEXT NULL,
    "Answer" TEXT NOT NULL,
    "AcceptJson" TEXT NULL,
    "DataJson" TEXT NULL,
    "Explanation" TEXT NULL,
    "ExplanationHindi" TEXT NULL,
    "PassageId" INTEGER NULL,
    "Source" INTEGER NOT NULL,
    "IsActive" INTEGER NOT NULL,
    "UpdatedAt" TEXT NOT NULL,
    CONSTRAINT "FK_PracticeQuestions_ReadingPassages_PassageId" FOREIGN KEY ("PassageId") REFERENCES "ReadingPassages" ("Id") ON DELETE SET NULL
);

CREATE TABLE "QuestionOptions" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_QuestionOptions" PRIMARY KEY AUTOINCREMENT,
    "QuestionId" INTEGER NOT NULL,
    "Text" TEXT NOT NULL,
    "IsCorrect" INTEGER NOT NULL,
    "Order" INTEGER NOT NULL,
    CONSTRAINT "FK_QuestionOptions_PracticeQuestions_QuestionId" FOREIGN KEY ("QuestionId") REFERENCES "PracticeQuestions" ("Id") ON DELETE CASCADE
);

CREATE INDEX "IX_QuizAttempts_UserId_QuizKey" ON "QuizAttempts" ("UserId", "QuizKey");

CREATE UNIQUE INDEX "IX_DailyPractice_UserId_LocalDate" ON "DailyPractice" ("UserId", "LocalDate");

CREATE INDEX "IX_PracticeQuestions_IsActive_Type_Level" ON "PracticeQuestions" ("IsActive", "Type", "Level");

CREATE UNIQUE INDEX "IX_PracticeQuestions_Key" ON "PracticeQuestions" ("Key");

CREATE INDEX "IX_PracticeQuestions_PassageId" ON "PracticeQuestions" ("PassageId");

CREATE INDEX "IX_PracticeQuestions_TopicKey" ON "PracticeQuestions" ("TopicKey");

CREATE INDEX "IX_QuestionOptions_QuestionId" ON "QuestionOptions" ("QuestionId");

CREATE INDEX "IX_QuizResponses_AttemptId" ON "QuizResponses" ("AttemptId");

CREATE INDEX "IX_QuizResponses_UserId_QuestionKey" ON "QuizResponses" ("UserId", "QuestionKey");

CREATE INDEX "IX_QuizResponses_UserId_TopicKey_AnsweredAt" ON "QuizResponses" ("UserId", "TopicKey", "AnsweredAt");

CREATE UNIQUE INDEX "IX_ReadingPassages_Slug" ON "ReadingPassages" ("Slug");

CREATE INDEX "IX_RevisionSchedule_UserId_DueDate" ON "RevisionSchedule" ("UserId", "DueDate");

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261205170506_Phase3Practice', '9.0.23');

COMMIT;

