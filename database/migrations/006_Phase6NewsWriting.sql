BEGIN TRANSACTION;
CREATE TABLE "NewsFeeds" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_NewsFeeds" PRIMARY KEY AUTOINCREMENT,
    "Url" TEXT NOT NULL,
    "SourceName" TEXT NOT NULL,
    "Category" TEXT NOT NULL,
    "IsEnabled" INTEGER NOT NULL,
    "Note" TEXT NULL,
    "LastFetchedAt" TEXT NULL,
    "LastError" TEXT NULL
);

CREATE TABLE "WritingSubmissions" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_WritingSubmissions" PRIMARY KEY,
    "UserId" TEXT NOT NULL,
    "TaskKey" TEXT NULL,
    "Category" TEXT NOT NULL,
    "Text" TEXT NOT NULL,
    "Words" INTEGER NOT NULL,
    "GrammarIssues" INTEGER NOT NULL,
    "GrammarSource" TEXT NOT NULL,
    "CreatedAt" TEXT NOT NULL,
    CONSTRAINT "FK_WritingSubmissions_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "NewsArticles" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_NewsArticles" PRIMARY KEY AUTOINCREMENT,
    "FeedId" INTEGER NOT NULL,
    "Category" TEXT NOT NULL,
    "Title" TEXT NOT NULL,
    "Link" TEXT NOT NULL,
    "Source" TEXT NOT NULL,
    "PublishedAt" TEXT NOT NULL,
    "Snippet" TEXT NULL,
    "VocabularyJson" TEXT NULL,
    "SimpleEnglish" TEXT NULL,
    "HindiExplanation" TEXT NULL,
    "AiModel" TEXT NULL,
    "FetchedAt" TEXT NOT NULL,
    CONSTRAINT "FK_NewsArticles_NewsFeeds_FeedId" FOREIGN KEY ("FeedId") REFERENCES "NewsFeeds" ("Id") ON DELETE CASCADE
);

CREATE INDEX "IX_NewsArticles_Category_PublishedAt" ON "NewsArticles" ("Category", "PublishedAt");

CREATE INDEX "IX_NewsArticles_FeedId" ON "NewsArticles" ("FeedId");

CREATE UNIQUE INDEX "IX_NewsArticles_Link" ON "NewsArticles" ("Link");

CREATE UNIQUE INDEX "IX_NewsFeeds_Url" ON "NewsFeeds" ("Url");

CREATE INDEX "IX_WritingSubmissions_UserId_CreatedAt" ON "WritingSubmissions" ("UserId", "CreatedAt");

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261206034111_Phase6NewsWriting', '9.0.23');

COMMIT;

