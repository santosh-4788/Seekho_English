namespace EnglishLearning.Domain.Enums;

/// <summary>Role names used by ASP.NET Core Identity. Kept as constants so attributes can reference them.</summary>
public static class Roles
{
    public const string SuperAdmin = "SuperAdmin";
    public const string Admin = "Admin";
    public const string Adult = "Adult";
    public const string Student = "Student";
    public const string Child = "Child";
    public const string Parent = "Parent";

    public const string AdminOrAbove = SuperAdmin + "," + Admin;

    public static readonly string[] All = [SuperAdmin, Admin, Adult, Student, Child, Parent];
}

public enum LearnerType
{
    NotSet = 0,
    Child = 1,
    SchoolStudent = 2,
    CollegeStudent = 3,
    AdultBeginner = 4,
    WorkingProfessional = 5,
    AdvancedLearner = 6,
}

public enum ExplanationLanguage
{
    Hindi = 0,       // default: Hindi explanations alongside English
    EnglishOnly = 1,
}

/// <summary>CEFR-aligned level. Platform-assessed only, never an official certification.</summary>
public enum CefrLevel
{
    PreA1 = 0, A1 = 1, A2 = 2, B1 = 3, B2 = 4, C1 = 5, C2 = 6,
}

public enum AgeGroup
{
    NotApplicable = 0,
    Age4To7 = 1,
    Age8To12 = 2,
}

public enum ThemePreference { System = 0, Light = 1, Dark = 2 }

public enum ProgressStatus { NotStarted = 0, InProgress = 1, Completed = 2 }

/// <summary>Where a piece of learning content came from.</summary>
public enum ContentSource { Bundled = 0, Admin = 1, FreeDict = 2, CsvImport = 3 }

/// <summary>Question types of the Quiz &amp; Examination Center (spec §14) plus listening/writing/speaking tasks.</summary>
public enum QuestionType
{
    Mcq, TrueFalse, FillBlank, Match, Rearrange, Correction, FindMistake,
    TranslateHiEn, TranslateEnHi, QuestionAnswer, Dictation, Writing, Speaking,
}

public enum Difficulty { Easy = 0, Medium = 1, Hard = 2 }
