BEGIN TRANSACTION;
CREATE TABLE "ContentImports" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_ContentImports" PRIMARY KEY AUTOINCREMENT,
    "Kind" TEXT NOT NULL,
    "Name" TEXT NOT NULL,
    "Hash" TEXT NOT NULL,
    "Added" INTEGER NOT NULL,
    "Updated" INTEGER NOT NULL,
    "Note" TEXT NULL,
    "ByUserId" TEXT NULL,
    "ImportedAt" TEXT NOT NULL
);

CREATE TABLE "DictionaryEntries" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_DictionaryEntries" PRIMARY KEY AUTOINCREMENT,
    "Headword" TEXT NOT NULL,
    "HeadwordKey" TEXT NOT NULL,
    "Sense" INTEGER NOT NULL,
    "PartOfSpeech" TEXT NULL,
    "Ipa" TEXT NULL,
    "Respelling" TEXT NULL,
    "HindiMeaning" TEXT NULL,
    "Definition" TEXT NULL,
    "HindiExplanation" TEXT NULL,
    "Level" INTEGER NULL,
    "FormalNote" TEXT NULL,
    "InformalNote" TEXT NULL,
    "ExtraJson" TEXT NULL,
    "Source" INTEGER NOT NULL,
    "Rank" INTEGER NOT NULL,
    "UpdatedAt" TEXT NOT NULL
);

CREATE TABLE "DictionaryLookups" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_DictionaryLookups" PRIMARY KEY AUTOINCREMENT,
    "UserId" TEXT NOT NULL,
    "Headword" TEXT NOT NULL,
    "ViewedAt" TEXT NOT NULL,
    CONSTRAINT "FK_DictionaryLookups_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "GrammarTopics" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_GrammarTopics" PRIMARY KEY AUTOINCREMENT,
    "Slug" TEXT NOT NULL,
    "Title" TEXT NOT NULL,
    "HindiTitle" TEXT NOT NULL,
    "Category" TEXT NOT NULL,
    "Level" INTEGER NOT NULL,
    "Order" INTEGER NOT NULL,
    "Summary" TEXT NOT NULL,
    "BodyJson" TEXT NOT NULL,
    "ContentHash" TEXT NOT NULL,
    "IsPublished" INTEGER NOT NULL,
    "Source" INTEGER NOT NULL,
    "UpdatedAt" TEXT NOT NULL
);

CREATE TABLE "LearningLevels" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_LearningLevels" PRIMARY KEY AUTOINCREMENT,
    "Slug" TEXT NOT NULL,
    "Title" TEXT NOT NULL,
    "HindiTitle" TEXT NOT NULL,
    "Cefr" INTEGER NOT NULL,
    "Order" INTEGER NOT NULL,
    "Description" TEXT NOT NULL,
    "HindiDescription" TEXT NOT NULL
);

CREATE TABLE "UserFavourites" (
    "UserId" TEXT NOT NULL,
    "ItemType" TEXT NOT NULL,
    "ItemKey" TEXT NOT NULL,
    "CreatedAt" TEXT NOT NULL,
    "DeletedAt" TEXT NULL,
    "LastClientModifiedAt" TEXT NOT NULL,
    "ChangeSeq" INTEGER NOT NULL,
    CONSTRAINT "PK_UserFavourites" PRIMARY KEY ("UserId", "ItemType", "ItemKey"),
    CONSTRAINT "CK_UserFavourites_Type" CHECK (ItemType IN ('word','grammar','lesson')),
    CONSTRAINT "FK_UserFavourites_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "Antonyms" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Antonyms" PRIMARY KEY AUTOINCREMENT,
    "EntryId" INTEGER NOT NULL,
    "Word" TEXT NOT NULL,
    CONSTRAINT "FK_Antonyms_DictionaryEntries_EntryId" FOREIGN KEY ("EntryId") REFERENCES "DictionaryEntries" ("Id") ON DELETE CASCADE
);

CREATE TABLE "DictionaryTranslations" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_DictionaryTranslations" PRIMARY KEY AUTOINCREMENT,
    "EntryId" INTEGER NOT NULL,
    "Hindi" TEXT NOT NULL,
    "HindiKey" TEXT NOT NULL,
    "Order" INTEGER NOT NULL,
    CONSTRAINT "FK_DictionaryTranslations_DictionaryEntries_EntryId" FOREIGN KEY ("EntryId") REFERENCES "DictionaryEntries" ("Id") ON DELETE CASCADE
);

CREATE TABLE "ExampleSentences" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_ExampleSentences" PRIMARY KEY AUTOINCREMENT,
    "EntryId" INTEGER NOT NULL,
    "English" TEXT NOT NULL,
    "Hindi" TEXT NULL,
    "Order" INTEGER NOT NULL,
    CONSTRAINT "FK_ExampleSentences_DictionaryEntries_EntryId" FOREIGN KEY ("EntryId") REFERENCES "DictionaryEntries" ("Id") ON DELETE CASCADE
);

CREATE TABLE "Synonyms" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Synonyms" PRIMARY KEY AUTOINCREMENT,
    "EntryId" INTEGER NOT NULL,
    "Word" TEXT NOT NULL,
    CONSTRAINT "FK_Synonyms_DictionaryEntries_EntryId" FOREIGN KEY ("EntryId") REFERENCES "DictionaryEntries" ("Id") ON DELETE CASCADE
);

CREATE TABLE "Courses" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Courses" PRIMARY KEY AUTOINCREMENT,
    "LevelId" INTEGER NOT NULL,
    "Slug" TEXT NOT NULL,
    "Title" TEXT NOT NULL,
    "HindiTitle" TEXT NOT NULL,
    "Order" INTEGER NOT NULL,
    CONSTRAINT "FK_Courses_LearningLevels_LevelId" FOREIGN KEY ("LevelId") REFERENCES "LearningLevels" ("Id") ON DELETE CASCADE
);

CREATE TABLE "Lessons" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_Lessons" PRIMARY KEY AUTOINCREMENT,
    "CourseId" INTEGER NULL,
    "Slug" TEXT NOT NULL,
    "Title" TEXT NOT NULL,
    "HindiTitle" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "GrammarTopicSlug" TEXT NULL,
    "Minutes" INTEGER NOT NULL,
    "Order" INTEGER NOT NULL,
    "BodyJson" TEXT NOT NULL,
    "ContentHash" TEXT NOT NULL,
    "IsPublished" INTEGER NOT NULL,
    "Source" INTEGER NOT NULL,
    "UpdatedAt" TEXT NOT NULL,
    CONSTRAINT "CK_Lessons_Kind" CHECK (Kind IN ('lesson','grammar')),
    CONSTRAINT "FK_Lessons_Courses_CourseId" FOREIGN KEY ("CourseId") REFERENCES "Courses" ("Id") ON DELETE SET NULL
);

CREATE INDEX "IX_Antonyms_EntryId" ON "Antonyms" ("EntryId");

CREATE INDEX "IX_ContentImports_Kind_ImportedAt" ON "ContentImports" ("Kind", "ImportedAt");

CREATE INDEX "IX_Courses_LevelId" ON "Courses" ("LevelId");

CREATE UNIQUE INDEX "IX_Courses_Slug" ON "Courses" ("Slug");

CREATE INDEX "IX_DictionaryEntries_HeadwordKey_Rank" ON "DictionaryEntries" ("HeadwordKey", "Rank");

CREATE INDEX "IX_DictionaryEntries_Source" ON "DictionaryEntries" ("Source");

CREATE INDEX "IX_DictionaryLookups_UserId_ViewedAt" ON "DictionaryLookups" ("UserId", "ViewedAt");

CREATE INDEX "IX_DictionaryTranslations_EntryId" ON "DictionaryTranslations" ("EntryId");

CREATE INDEX "IX_DictionaryTranslations_HindiKey" ON "DictionaryTranslations" ("HindiKey");

CREATE INDEX "IX_ExampleSentences_EntryId" ON "ExampleSentences" ("EntryId");

CREATE UNIQUE INDEX "IX_GrammarTopics_Slug" ON "GrammarTopics" ("Slug");

CREATE UNIQUE INDEX "IX_LearningLevels_Slug" ON "LearningLevels" ("Slug");

CREATE INDEX "IX_Lessons_CourseId_Order" ON "Lessons" ("CourseId", "Order");

CREATE UNIQUE INDEX "IX_Lessons_Slug" ON "Lessons" ("Slug");

CREATE INDEX "IX_Synonyms_EntryId" ON "Synonyms" ("EntryId");

CREATE INDEX "IX_UserFavourites_UserId_ChangeSeq" ON "UserFavourites" ("UserId", "ChangeSeq");

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261205162418_Phase2Content', '9.0.23');

COMMIT;

