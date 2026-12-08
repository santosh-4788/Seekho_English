using System.Text.Json;
using System.Text.Json.Nodes;
using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Services;

/// <summary>
/// My Learning Journey: sessions in number order, each opening when the one before is completed (lesson read, practice
/// done unless the admin switched that off, test passed at the admin's pass mark, default 80 %). Same rules and JSON as
/// frontend/src/local/journey.ts. Grading always happens here, from the stored answer key.
/// </summary>
public class JourneyService(AppDbContext db, ActivityService activity, AuditService audit)
{
    public const string SettingsKey = "journey.settings";
    public const int SessionXp = 15;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private async Task<JourneyContentSet> ContentAsync(CancellationToken ct) =>
        JourneyContent.Build(await db.JourneyLevelOverrides.AsNoTracking().ToDictionaryAsync(o => o.Level, o => o.Json, ct));

    public async Task<JourneySettingsDto> SettingsAsync(CancellationToken ct)
    {
        var content = await ContentAsync(ct);
        var row = await db.SystemSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == SettingsKey, ct);
        var saved = row is null ? null : JsonSerializer.Deserialize<JourneySettingsDto>(row.Value, Web);
        return saved ?? new JourneySettingsDto(content.PassMark, true, false);
    }

    private async Task<(List<JourneyCardDto> Cards, JourneyContentSet Content, JourneySettingsDto Settings)> CardsAsync(Guid userId, CancellationToken ct)
    {
        var content = await ContentAsync(ct);
        var st = await SettingsAsync(ct);
        var rows = await db.JourneyProgress.AsNoTracking().Where(p => p.UserId == userId).ToDictionaryAsync(p => p.SessionId, ct);
        var cards = new List<JourneyCardDto>();
        bool prevDone = true, currentGiven = false;
        foreach (var e in content.Entries)
        {
            rows.TryGetValue(e.Session.Id, out var r);
            var done = r?.PassedAt is not null;
            var ready = e.Full is not null;
            var status = done ? "completed" : !ready ? "coming-soon" : st.UnlockAll ? (currentGiven ? "available" : "current") : prevDone ? "current" : "locked";
            if (status == "current") currentGiven = true;
            prevDone = done;
            cards.Add(new JourneyCardDto(e.Session.Id, e.Session.Number, e.Session.Title, e.Session.HindiTitle,
                e.Full?["kind"]?.GetValue<string>() ?? e.Session.Kind ?? "session", e.Full?["minutes"]?.GetValue<int>(), ready, status,
                r?.BestScore, r?.Attempts ?? 0, r?.Bookmarked ?? false, r?.MarkedRevision ?? false, e.Level.Level, e.Chapter.Id));
        }
        return (cards, content, st);
    }

    public async Task<JourneyOverviewDto> OverviewAsync(Guid userId, CancellationToken ct)
    {
        var (cards, content, st) = await CardsAsync(userId, ct);
        var byId = cards.ToDictionary(c => c.Id);
        var levels = content.Levels.Select(l =>
        {
            var chapters = l.Chapters.Select(c => new JourneyChapterDto(c.Id, c.Title, c.HindiTitle, c.Sessions.Where(s => byId.ContainsKey(s.Id)).Select(s => byId[s.Id]).ToList())).ToList();
            var all = chapters.SelectMany(c => c.Sessions).ToList();
            return new JourneyLevelDto(l.Level, l.Slug, l.Title, l.HindiTitle, l.Cefr, l.Description, l.HindiDescription, chapters,
                all.Count(s => s.Status == "completed"), all.Count, all.Count(s => s.Ready));
        }).ToList();
        var completed = cards.Count(c => c.Status == "completed");
        var recent = await db.JourneyAttempts.AsNoTracking().Where(a => a.UserId == userId).OrderByDescending(a => a.At).Take(10).ToListAsync(ct);
        return new JourneyOverviewDto(st.PassMark, st.RequirePractice, st.UnlockAll, levels, cards.FirstOrDefault(c => c.Status == "current"),
            completed, cards.Count(c => c.Ready), cards.Count, cards.Count == 0 ? 0 : (int)Math.Round(100.0 * completed / cards.Count),
            cards.Count(c => c.Status is "current" or "available"), cards.Count(c => c.Status is "locked" or "coming-soon"),
            recent.Select(a => new JourneyScoreDto(a.SessionId, byId.GetValueOrDefault(a.SessionId)?.Number ?? 0, byId.GetValueOrDefault(a.SessionId)?.Title ?? a.SessionId, a.Percent, a.Passed, a.At)).ToList());
    }

    private async Task<(JourneyCardDto Card, JourneyCardDto? Prev, JourneyCardDto? Next, JourneyEntry Entry, JourneySettingsDto Settings, List<JourneyCardDto> Cards)> OpenableAsync(Guid userId, string id, CancellationToken ct)
    {
        var (cards, content, st) = await CardsAsync(userId, ct);
        var i = cards.FindIndex(c => c.Id == id);
        if (i < 0) throw new JourneyException(404, "There is no such session.");
        var card = cards[i];
        if (card.Status == "coming-soon") throw new JourneyException(403, "This session is coming soon.");
        if (card.Status == "locked") throw new JourneyException(403, $"This session is locked. Finish session {(i > 0 ? cards[i - 1].Number : 0)} first.");
        return (card, i > 0 ? cards[i - 1] : null, i + 1 < cards.Count ? cards[i + 1] : null, content.Find(id)!, st, cards);
    }

    private async Task<JourneyProgress> RowAsync(Guid userId, string sessionId, CancellationToken ct)
    {
        var r = await db.JourneyProgress.FirstOrDefaultAsync(p => p.UserId == userId && p.SessionId == sessionId, ct);
        if (r is null) { r = new JourneyProgress { UserId = userId, SessionId = sessionId }; db.JourneyProgress.Add(r); }
        r.UpdatedAt = DateTime.UtcNow;
        return r;
    }

    private static JourneyAttemptDto ToDto(JourneyAttempt a) => new(a.Id.ToString(), a.SessionId, a.Score, a.MaxScore, a.Percent, a.Passed, a.At,
        JsonSerializer.Deserialize<List<JourneyWrongDto>>(a.WrongJson, Web) ?? []);

    public async Task<JourneySessionViewDto> SessionAsync(Guid userId, string id, CancellationToken ct)
    {
        var (card, prev, next, entry, st, _) = await OpenableAsync(userId, id, ct);
        var content = await ContentAsync(ct);
        var r = await db.JourneyProgress.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == userId && p.SessionId == id, ct);
        var attempts = await db.JourneyAttempts.AsNoTracking().Where(a => a.UserId == userId && a.SessionId == id).OrderByDescending(a => a.At).ToListAsync(ct);
        var session = entry.Full!.DeepClone().AsObject();
        session["kind"] ??= "session";
        return new JourneySessionViewDto(session, card,
            new JourneyProgressDto(r?.LearnedAt, r?.PracticeDoneAt, r?.PracticeCorrect, r?.PracticeTotal, r?.BestScore, r?.PassedAt, attempts.Select(ToDto).ToList()),
            st.PassMark, st.RequirePractice, new JourneyLevelRefDto(entry.Level.Level, entry.Level.Title, entry.Level.HindiTitle),
            new JourneyChapterRefDto(entry.Chapter.Id, entry.Chapter.Title, entry.Chapter.HindiTitle), prev, next,
            prev is not null && content.Find(prev.Id)?.Full is { } pf && pf["summary"] is JsonArray { Count: > 0 } sum ? new JourneyRecapDto(prev.Number, prev.Title, sum.DeepClone()) : null);
    }

    public async Task LearnedAsync(Guid userId, string id, CancellationToken ct)
    {
        await OpenableAsync(userId, id, ct);
        var r = await RowAsync(userId, id, ct);
        r.LearnedAt ??= DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
    }

    public async Task PracticeAsync(Guid userId, string id, JourneyPracticeRequest req, CancellationToken ct)
    {
        await OpenableAsync(userId, id, ct);
        if (req.Correct is not { } correct || req.Total is not { } total || total < 0 || correct < 0 || correct > total) throw new JourneyException(400, "Practice result is not valid.");
        var r = await RowAsync(userId, id, ct);
        r.PracticeDoneAt = DateTime.UtcNow; r.PracticeCorrect = correct; r.PracticeTotal = total;
        await db.SaveChangesAsync(ct);
    }

    public async Task FlagsAsync(Guid userId, string id, JourneyFlagsRequest req, CancellationToken ct)
    {
        await OpenableAsync(userId, id, ct);
        var r = await RowAsync(userId, id, ct);
        if (req.Bookmarked is { } b) r.Bookmarked = b;
        if (req.MarkedRevision is { } m) r.MarkedRevision = m;
        await db.SaveChangesAsync(ct);
    }

    public async Task<JourneyAttemptResultDto> AttemptAsync(Guid userId, string id, JourneyAttemptRequest req, CancellationToken ct)
    {
        var (_, _, _, entry, st, _) = await OpenableAsync(userId, id, ct);
        var s = entry.Full!;
        var kind = s["kind"]?.GetValue<string>() ?? "session";
        var existing = await db.JourneyProgress.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == userId && p.SessionId == id, ct);
        if (kind != "assessment" && existing?.PassedAt is null)
        {
            if (existing?.LearnedAt is null) throw new JourneyException(409, "Read the lesson first, then take the test.");
            if (st.RequirePractice && existing.PracticeDoneAt is null) throw new JourneyException(409, "Finish the practice first, then take the test.");
        }
        var test = s["test"]!.AsArray();
        if (req.Answers is null) throw new JourneyException(400, "Answers are missing.");
        if (req.Answers.Count != test.Count) throw new JourneyException(400, "Answer every question.");
        var results = test.Select((q, i) =>
        {
            var options = q!["options"]!.AsArray();
            var a = req.Answers[i];
            int? picked = a is { } v && v >= 0 && v < options.Count ? v : null;
            return new JourneyResultItemDto(q["id"]!.GetValue<string>(), picked, picked == q["answer"]!.GetValue<int>());
        }).ToList();
        var score = results.Count(x => x.Correct);
        var percent = (int)Math.Round(100.0 * score / test.Count, MidpointRounding.AwayFromZero);
        var passed = percent >= st.PassMark;
        var wrong = results.Where(x => !x.Correct).Select(x =>
        {
            var q = test.First(t => t!["id"]!.GetValue<string>() == x.Id)!;
            var options = q["options"]!.AsArray();
            return new JourneyWrongDto(x.Id, q["question"]!.GetValue<string>(), x.Picked is { } p ? options[p]!.GetValue<string>() : null, options[q["answer"]!.GetValue<int>()]!.GetValue<string>());
        }).ToList();
        var attempt = new JourneyAttempt { Id = Guid.NewGuid(), UserId = userId, SessionId = id, Score = score, MaxScore = test.Count, Percent = percent, Passed = passed, At = DateTime.UtcNow, WrongJson = JsonSerializer.Serialize(wrong, Web) };
        db.JourneyAttempts.Add(attempt);
        var r = await RowAsync(userId, id, ct);
        var firstPass = passed && r.PassedAt is null;
        r.Attempts += 1;
        r.LastScore = percent;
        r.BestScore = Math.Max(r.BestScore ?? 0, percent);
        if (firstPass) { r.PassedAt = attempt.At; r.MarkedRevision = false; }
        else if (!passed && r.PassedAt is null) r.MarkedRevision = true;
        if (firstPass) await activity.RecordAsync(userId, Guid.NewGuid(), "journey.session", id, SessionXp, DateTime.UtcNow, ct);
        await db.SaveChangesAsync(ct);
        var (cards, _, _) = await CardsAsync(userId, ct);
        var i2 = cards.FindIndex(c => c.Id == id);
        return new JourneyAttemptResultDto(ToDto(attempt), passed, r.PassedAt is not null, st.PassMark, results, i2 + 1 < cards.Count ? cards[i2 + 1] : null);
    }

    public async Task<JourneyDashboardDto> DashboardAsync(Guid userId, CancellationToken ct)
    {
        var o = await OverviewAsync(userId, ct);
        var lv = o.Current is { } c ? o.Levels.FirstOrDefault(l => l.Level == c.Level) : null;
        return new JourneyDashboardDto(o.Current, lv?.Title, lv?.Chapters.FirstOrDefault(ch => ch.Id == o.Current?.ChapterId)?.Title,
            o.Completed, o.TotalReady, o.TotalAll, o.Percent, o.RecentScores.FirstOrDefault()?.Percent);
    }

    // ---------------------------------------------------------------- admin
    public async Task SaveSettingsAsync(Guid actorId, JourneySettingsRequest req, CancellationToken ct)
    {
        if (req.PassMark is not { } pm || pm < 40 || pm > 100) throw new JourneyException(400, "Pass mark must be a whole number from 40 to 100.");
        var v = new JourneySettingsDto(pm, req.RequirePractice != false, req.UnlockAll == true);
        var json = JsonSerializer.Serialize(v, Web);
        var row = await db.SystemSettings.FindAsync([SettingsKey], ct);
        if (row is null) db.SystemSettings.Add(new SystemSetting { Key = SettingsKey, Value = json });
        else { row.Value = json; row.UpdatedAt = DateTime.UtcNow; }
        audit.Add("journey.settings", null, actorId, null, json);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<JourneyUserProgressDto>> ProgressReportAsync(CancellationToken ct)
    {
        var roles = await (from ur in db.UserRoles join r in db.Roles on ur.RoleId equals r.Id select new { ur.UserId, r.Name }).ToListAsync(ct);
        var users = await db.Users.AsNoTracking().Select(u => new { u.Id, u.DisplayName }).ToListAsync(ct);
        var all = await db.JourneyProgress.AsNoTracking().ToListAsync(ct);
        var outList = new List<JourneyUserProgressDto>();
        foreach (var u in users)
        {
            var (cards, _, _) = await CardsAsync(u.Id, ct);
            var rows = all.Where(p => p.UserId == u.Id).ToList();
            var best = rows.Where(p => p.BestScore is not null).Select(p => p.BestScore!.Value).ToList();
            var cur = cards.FirstOrDefault(c => c.Status == "current");
            outList.Add(new JourneyUserProgressDto(u.Id, u.DisplayName, roles.FirstOrDefault(r => r.UserId == u.Id)?.Name ?? "", cards.Count(c => c.Status == "completed"),
                cur is null ? null : new JourneyCurrentDto(cur.Number, cur.Title), rows.Count == 0 ? null : rows.Max(p => p.UpdatedAt),
                best.Count == 0 ? null : (int)Math.Round(best.Average()), rows.Sum(p => p.Attempts)));
        }
        return outList.OrderBy(x => x.DisplayName, StringComparer.CurrentCulture).ToList();
    }

    public async Task<IReadOnlyList<JourneyLevelInfoDto>> ContentListAsync(CancellationToken ct)
    {
        var content = await ContentAsync(ct);
        var edited = await db.JourneyLevelOverrides.AsNoTracking().Select(o => o.Level).ToListAsync(ct);
        return content.Levels.Select(l =>
        {
            var s = content.Entries.Where(e => e.Level.Level == l.Level).ToList();
            return new JourneyLevelInfoDto(l.Level, l.Title, s.Count, s.Count(e => e.Full is not null), edited.Contains(l.Level) ? "device" : "bundled");
        }).ToList();
    }

    public async Task<JsonObject> LevelDocumentAsync(int level, CancellationToken ct)
    {
        var content = await ContentAsync(ct);
        var l = content.Levels.FirstOrDefault(x => x.Level == level) ?? throw new JourneyException(404, "There is no such level.");
        return new JsonObject
        {
            ["level"] = l.Level, ["slug"] = l.Slug, ["title"] = l.Title, ["hindiTitle"] = l.HindiTitle, ["cefr"] = l.Cefr,
            ["description"] = l.Description, ["hindiDescription"] = l.HindiDescription,
            ["chapters"] = new JsonArray(l.Chapters.Select(c => (JsonNode)new JsonObject
            {
                ["id"] = c.Id, ["title"] = c.Title, ["hindiTitle"] = c.HindiTitle,
                ["sessions"] = new JsonArray(c.Sessions.Select(s => content.Find(s.Id)?.Full?.DeepClone()
                    ?? new JsonObject { ["id"] = s.Id, ["number"] = s.Number, ["title"] = s.Title, ["hindiTitle"] = s.HindiTitle, ["kind"] = s.Kind ?? "session" }).ToArray()),
            }).ToArray()),
        };
    }

    public async Task SaveLevelAsync(Guid actorId, int level, JsonObject doc, CancellationToken ct)
    {
        var problems = JourneyContent.EditableLevelProblems(doc, level);
        if (problems.Count > 0) throw new JourneyException(400, string.Join("\n", problems.Take(20)), problems);
        var row = await db.JourneyLevelOverrides.FindAsync([level], ct);
        if (row is null) db.JourneyLevelOverrides.Add(new JourneyLevelOverride { Level = level, Json = doc.ToJsonString(), SavedBy = actorId });
        else { row.Json = doc.ToJsonString(); row.SavedAt = DateTime.UtcNow; row.SavedBy = actorId; }
        audit.Add("journey.content.save", null, actorId, null, $"Level {level}");
        await db.SaveChangesAsync(ct);
    }

    public async Task ResetLevelAsync(Guid actorId, int level, CancellationToken ct)
    {
        await db.JourneyLevelOverrides.Where(o => o.Level == level).ExecuteDeleteAsync(ct);
        audit.Add("journey.content.reset", null, actorId, null, $"Level {level}");
        await db.SaveChangesAsync(ct);
    }
}
