CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" TEXT NOT NULL CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY,
    "ProductVersion" TEXT NOT NULL
);

BEGIN TRANSACTION;
CREATE TABLE "Roles" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_Roles" PRIMARY KEY,
    "Name" TEXT NULL,
    "NormalizedName" TEXT NULL,
    "ConcurrencyStamp" TEXT NULL
);

CREATE TABLE "SystemSettings" (
    "Key" TEXT NOT NULL CONSTRAINT "PK_SystemSettings" PRIMARY KEY,
    "Value" TEXT NOT NULL,
    "UpdatedAt" TEXT NOT NULL
);

CREATE TABLE "Users" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_Users" PRIMARY KEY,
    "DisplayName" TEXT NOT NULL,
    "IsDisabled" INTEGER NOT NULL,
    "MustChangePassword" INTEGER NOT NULL,
    "CreatedAt" TEXT NOT NULL,
    "UpdatedAt" TEXT NOT NULL,
    "LastLoginAt" TEXT NULL,
    "UserName" TEXT NULL,
    "NormalizedUserName" TEXT NULL,
    "Email" TEXT NULL,
    "NormalizedEmail" TEXT NULL,
    "EmailConfirmed" INTEGER NOT NULL,
    "PasswordHash" TEXT NULL,
    "SecurityStamp" TEXT NULL,
    "ConcurrencyStamp" TEXT NULL,
    "PhoneNumber" TEXT NULL,
    "PhoneNumberConfirmed" INTEGER NOT NULL,
    "TwoFactorEnabled" INTEGER NOT NULL,
    "LockoutEnd" TEXT NULL,
    "LockoutEnabled" INTEGER NOT NULL,
    "AccessFailedCount" INTEGER NOT NULL
);

CREATE TABLE "RoleClaims" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_RoleClaims" PRIMARY KEY AUTOINCREMENT,
    "RoleId" TEXT NOT NULL,
    "ClaimType" TEXT NULL,
    "ClaimValue" TEXT NULL,
    CONSTRAINT "FK_RoleClaims_Roles_RoleId" FOREIGN KEY ("RoleId") REFERENCES "Roles" ("Id") ON DELETE CASCADE
);

CREATE TABLE "AssessmentResults" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_AssessmentResults" PRIMARY KEY,
    "UserId" TEXT NOT NULL,
    "AssessmentType" TEXT NOT NULL,
    "Score" INTEGER NOT NULL,
    "MaxScore" INTEGER NOT NULL,
    "RecommendedLevel" INTEGER NOT NULL,
    "BreakdownJson" TEXT NOT NULL,
    "CreatedAt" TEXT NOT NULL,
    CONSTRAINT "FK_AssessmentResults_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "AuditLogs" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_AuditLogs" PRIMARY KEY AUTOINCREMENT,
    "CreatedAt" TEXT NOT NULL,
    "UserId" TEXT NULL,
    "ActorUserId" TEXT NULL,
    "Action" TEXT NOT NULL,
    "Detail" TEXT NULL,
    "IpAddress" TEXT NULL,
    "UserAgent" TEXT NULL,
    "Success" INTEGER NOT NULL,
    CONSTRAINT "FK_AuditLogs_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE SET NULL
);

CREATE TABLE "DailyStreaks" (
    "UserId" TEXT NOT NULL CONSTRAINT "PK_DailyStreaks" PRIMARY KEY,
    "CurrentStreak" INTEGER NOT NULL,
    "LongestStreak" INTEGER NOT NULL,
    "LastActiveDate" TEXT NULL,
    "UpdatedAt" TEXT NOT NULL,
    CONSTRAINT "FK_DailyStreaks_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "ParentChildAccounts" (
    "ParentUserId" TEXT NOT NULL,
    "ChildUserId" TEXT NOT NULL,
    "CreatedAt" TEXT NOT NULL,
    CONSTRAINT "PK_ParentChildAccounts" PRIMARY KEY ("ParentUserId", "ChildUserId"),
    CONSTRAINT "CK_ParentChild_NotSelf" CHECK (ParentUserId <> ChildUserId),
    CONSTRAINT "FK_ParentChildAccounts_Users_ChildUserId" FOREIGN KEY ("ChildUserId") REFERENCES "Users" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_ParentChildAccounts_Users_ParentUserId" FOREIGN KEY ("ParentUserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "PasswordResetRequests" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_PasswordResetRequests" PRIMARY KEY AUTOINCREMENT,
    "UserId" TEXT NOT NULL,
    "RequestedAt" TEXT NOT NULL,
    "ResolvedAt" TEXT NULL,
    "ResolvedByUserId" TEXT NULL,
    CONSTRAINT "FK_PasswordResetRequests_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "QuizAttempts" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_QuizAttempts" PRIMARY KEY,
    "UserId" TEXT NOT NULL,
    "QuizKey" TEXT NOT NULL,
    "TopicKey" TEXT NOT NULL,
    "Score" INTEGER NOT NULL,
    "MaxScore" INTEGER NOT NULL,
    "CompletedAt" TEXT NOT NULL,
    "RecordedAt" TEXT NOT NULL,
    "ChangeSeq" INTEGER NOT NULL,
    CONSTRAINT "CK_QuizAttempts_Score" CHECK (Score >= 0 AND MaxScore > 0 AND Score <= MaxScore),
    CONSTRAINT "FK_QuizAttempts_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "SyncOperations" (
    "UserId" TEXT NOT NULL,
    "OperationId" TEXT NOT NULL,
    "OperationType" TEXT NOT NULL,
    "Outcome" TEXT NOT NULL,
    "ProcessedAt" TEXT NOT NULL,
    CONSTRAINT "PK_SyncOperations" PRIMARY KEY ("UserId", "OperationId"),
    CONSTRAINT "FK_SyncOperations_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserActivity" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_UserActivity" PRIMARY KEY,
    "UserId" TEXT NOT NULL,
    "ActivityType" TEXT NOT NULL,
    "Reference" TEXT NULL,
    "XpEarned" INTEGER NOT NULL,
    "OccurredAt" TEXT NOT NULL,
    "RecordedAt" TEXT NOT NULL,
    "LocalDate" TEXT NOT NULL,
    CONSTRAINT "FK_UserActivity_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserClaims" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_UserClaims" PRIMARY KEY AUTOINCREMENT,
    "UserId" TEXT NOT NULL,
    "ClaimType" TEXT NULL,
    "ClaimValue" TEXT NULL,
    CONSTRAINT "FK_UserClaims_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserLogins" (
    "LoginProvider" TEXT NOT NULL,
    "ProviderKey" TEXT NOT NULL,
    "ProviderDisplayName" TEXT NULL,
    "UserId" TEXT NOT NULL,
    CONSTRAINT "PK_UserLogins" PRIMARY KEY ("LoginProvider", "ProviderKey"),
    CONSTRAINT "FK_UserLogins_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserProfiles" (
    "UserId" TEXT NOT NULL CONSTRAINT "PK_UserProfiles" PRIMARY KEY,
    "LearnerType" INTEGER NOT NULL,
    "ExplanationLanguage" INTEGER NOT NULL,
    "CurrentLevel" INTEGER NOT NULL,
    "AgeGroup" INTEGER NOT NULL,
    "DailyGoalXp" INTEGER NOT NULL,
    "TimeZone" TEXT NOT NULL,
    "Theme" INTEGER NOT NULL,
    "OnboardingCompleted" INTEGER NOT NULL,
    "AvatarFile" TEXT NULL,
    "UpdatedAt" TEXT NOT NULL,
    CONSTRAINT "CK_UserProfiles_DailyGoal" CHECK (DailyGoalXp BETWEEN 10 AND 500),
    CONSTRAINT "FK_UserProfiles_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserProgress" (
    "Id" INTEGER NOT NULL CONSTRAINT "PK_UserProgress" PRIMARY KEY AUTOINCREMENT,
    "UserId" TEXT NOT NULL,
    "ContentKey" TEXT NOT NULL,
    "Status" INTEGER NOT NULL,
    "BestScorePercent" INTEGER NULL,
    "CompletedAt" TEXT NULL,
    "UpdatedAt" TEXT NOT NULL,
    "ChangeSeq" INTEGER NOT NULL,
    CONSTRAINT "FK_UserProgress_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserRoles" (
    "UserId" TEXT NOT NULL,
    "RoleId" TEXT NOT NULL,
    CONSTRAINT "PK_UserRoles" PRIMARY KEY ("UserId", "RoleId"),
    CONSTRAINT "FK_UserRoles_Roles_RoleId" FOREIGN KEY ("RoleId") REFERENCES "Roles" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_UserRoles_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserSessions" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_UserSessions" PRIMARY KEY,
    "UserId" TEXT NOT NULL,
    "TokenHash" TEXT NOT NULL,
    "FamilyId" TEXT NOT NULL,
    "CreatedAt" TEXT NOT NULL,
    "LastUsedAt" TEXT NOT NULL,
    "ExpiresAt" TEXT NOT NULL,
    "RevokedAt" TEXT NULL,
    "RevokedReason" TEXT NULL,
    "ReplacedBySessionId" TEXT NULL,
    "UserAgent" TEXT NULL,
    "IpAddress" TEXT NULL,
    CONSTRAINT "FK_UserSessions_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserSyncStates" (
    "UserId" TEXT NOT NULL CONSTRAINT "PK_UserSyncStates" PRIMARY KEY,
    "LastChangeSeq" INTEGER NOT NULL,
    CONSTRAINT "FK_UserSyncStates_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserTokens" (
    "UserId" TEXT NOT NULL,
    "LoginProvider" TEXT NOT NULL,
    "Name" TEXT NOT NULL,
    "Value" TEXT NULL,
    CONSTRAINT "PK_UserTokens" PRIMARY KEY ("UserId", "LoginProvider", "Name"),
    CONSTRAINT "FK_UserTokens_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE TABLE "UserVocabulary" (
    "Id" TEXT NOT NULL CONSTRAINT "PK_UserVocabulary" PRIMARY KEY,
    "UserId" TEXT NOT NULL,
    "Term" TEXT NOT NULL,
    "HindiMeaning" TEXT NULL,
    "EnglishMeaning" TEXT NULL,
    "Example" TEXT NULL,
    "Notes" TEXT NULL,
    "Collection" TEXT NOT NULL,
    "Kind" TEXT NOT NULL,
    "IsFavourite" INTEGER NOT NULL,
    "CreatedAt" TEXT NOT NULL,
    "UpdatedAt" TEXT NOT NULL,
    "LastClientModifiedAt" TEXT NOT NULL,
    "DeletedAt" TEXT NULL,
    "Version" INTEGER NOT NULL,
    "ChangeSeq" INTEGER NOT NULL,
    CONSTRAINT "CK_UserVocabulary_Kind" CHECK (Kind IN ('word','phrase','sentence')),
    CONSTRAINT "FK_UserVocabulary_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);

CREATE INDEX "IX_AssessmentResults_UserId_CreatedAt" ON "AssessmentResults" ("UserId", "CreatedAt");

CREATE INDEX "IX_AuditLogs_CreatedAt" ON "AuditLogs" ("CreatedAt");

CREATE INDEX "IX_AuditLogs_UserId_Action" ON "AuditLogs" ("UserId", "Action");

CREATE INDEX "IX_ParentChildAccounts_ChildUserId" ON "ParentChildAccounts" ("ChildUserId");

CREATE INDEX "IX_PasswordResetRequests_UserId_ResolvedAt" ON "PasswordResetRequests" ("UserId", "ResolvedAt");

CREATE INDEX "IX_QuizAttempts_UserId_ChangeSeq" ON "QuizAttempts" ("UserId", "ChangeSeq");

CREATE INDEX "IX_QuizAttempts_UserId_TopicKey" ON "QuizAttempts" ("UserId", "TopicKey");

CREATE INDEX "IX_RoleClaims_RoleId" ON "RoleClaims" ("RoleId");

CREATE UNIQUE INDEX "RoleNameIndex" ON "Roles" ("NormalizedName");

CREATE INDEX "IX_UserActivity_UserId_LocalDate" ON "UserActivity" ("UserId", "LocalDate");

CREATE INDEX "IX_UserActivity_UserId_RecordedAt" ON "UserActivity" ("UserId", "RecordedAt");

CREATE INDEX "IX_UserClaims_UserId" ON "UserClaims" ("UserId");

CREATE INDEX "IX_UserLogins_UserId" ON "UserLogins" ("UserId");

CREATE INDEX "IX_UserProgress_UserId_ChangeSeq" ON "UserProgress" ("UserId", "ChangeSeq");

CREATE UNIQUE INDEX "IX_UserProgress_UserId_ContentKey" ON "UserProgress" ("UserId", "ContentKey");

CREATE INDEX "IX_UserRoles_RoleId" ON "UserRoles" ("RoleId");

CREATE INDEX "EmailIndex" ON "Users" ("NormalizedEmail");

CREATE UNIQUE INDEX "UserNameIndex" ON "Users" ("NormalizedUserName");

CREATE INDEX "IX_UserSessions_FamilyId" ON "UserSessions" ("FamilyId");

CREATE UNIQUE INDEX "IX_UserSessions_TokenHash" ON "UserSessions" ("TokenHash");

CREATE INDEX "IX_UserSessions_UserId_RevokedAt" ON "UserSessions" ("UserId", "RevokedAt");

CREATE INDEX "IX_UserVocabulary_UserId_ChangeSeq" ON "UserVocabulary" ("UserId", "ChangeSeq");

CREATE INDEX "IX_UserVocabulary_UserId_Collection" ON "UserVocabulary" ("UserId", "Collection");

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261205152705_InitialCreate', '9.0.23');

COMMIT;

