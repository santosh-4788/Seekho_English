using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Practice;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Content;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Practice;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace EnglishLearning.Tests;

public class PracticeTests : IDisposable
{
    private readonly TestHost _host = new();
    public void Dispose() => _host.Dispose();

    private async Task<Device> Learner(string name)
    {
        await _host.CreateUserAsync(name);
        var d = _host.NewDevice();
        await d.LoginAsync(name, "Learner123");
        return d;
    }

    private static object Submit(QuizSetDto set, Func<QuestionDto, string> answer, Func<QuestionDto, bool?>? selfCorrect = null) => new
    {
        operationId = Guid.NewGuid(), type = "quiz.submit", clientTime = DateTime.UtcNow,
        payload = new
        {
            id = Guid.NewGuid(), quizKey = set.QuizKey, mode = set.Mode, title = set.Title, durationSeconds = 60,
            responses = set.Questions.Select(q => new { questionKey = q.Key, response = answer(q), selfCorrect = selfCorrect?.Invoke(q) }).ToList(),
        },
    };

    /// <summary>The right response for an auto-graded question, as the app would send it.</summary>
    private static string Right(QuestionDto q) => q.Type switch
    {
        QuestionType.FindMistake => q.Mistake!.Value.ToString(),
        QuestionType.Match => JsonSerializer.Serialize(Enumerable.Range(0, q.Pairs.Count)),
        _ => q.Answer,
    };
    private static string Wrong(QuestionDto q) => q.Type switch
    {
        QuestionType.Mcq => ((int.Parse(q.Answer) + 1) % q.Options.Count).ToString(),
        QuestionType.TrueFalse => q.Answer == "true" ? "false" : "true",
        QuestionType.FindMistake => ((q.Mistake!.Value + 1) % q.Segments.Count).ToString(),
        QuestionType.Match => JsonSerializer.Serialize(Enumerable.Range(0, q.Pairs.Count).Reverse()),
        _ => "definitely not the answer",
    };

    [Fact]
    public void Grading_matches_the_shared_vectors_used_by_the_app()
    {
        var path = Path.Combine(AppContext.BaseDirectory, "grading-vectors.json");
        var doc = JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(path));
        foreach (var c in doc.GetProperty("cases").EnumerateArray())
        {
            var accept = c.GetProperty("accept").EnumerateArray().Select(x => x.GetString()!).ToList();
            Assert.True(c.GetProperty("expected").GetBoolean() == Grading.TextMatches(c.GetProperty("input").GetString()!, c.GetProperty("answer").GetString()!, accept),
                $"{c.GetProperty("input")} vs {c.GetProperty("answer")}");
        }
    }

    [Fact]
    public void Sm2_schedules_misses_tomorrow_and_spaces_out_successes()
    {
        var today = new DateOnly(2026, 1, 10);
        var s = Sm2.Review(Sm2.New(today), 1, today);
        Assert.Equal(today.AddDays(1), s.DueDate);
        Assert.Equal(1, s.Lapses);
        s = Sm2.Review(s, 4, today); Assert.Equal(1, s.IntervalDays);
        s = Sm2.Review(s, 4, today); Assert.Equal(6, s.IntervalDays);
        s = Sm2.Review(s, 5, today); Assert.True(s.IntervalDays > 6);
        Assert.True(Sm2.Review(s, 0, today).Ease >= 1.3);
    }

    [Fact]
    public async Task Question_bank_is_built_from_all_content_without_problems()
    {
        await _host.AdminAsync();
        using var scope = _host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var types = await db.PracticeQuestions.Where(q => q.IsActive).GroupBy(q => q.Type).Select(g => new { g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.N);
        Assert.True(types.Values.Sum() > 1000, $"bank has {types.Values.Sum()} questions");
        foreach (var t in new[] { QuestionType.Mcq, QuestionType.FillBlank, QuestionType.Correction, QuestionType.TranslateHiEn })
            Assert.True(types.GetValueOrDefault(t) > 20, $"{t}: {types.GetValueOrDefault(t)}");
        var note = await db.ContentImports.Where(i => i.Kind == ContentImporter.BundleKind).OrderByDescending(i => i.Id).Select(i => i.Note).FirstAsync();
        Assert.True(note is null || !note.Contains("question "), note);
        // every derived/authored MCQ has its answer among its options
        Assert.False(await db.PracticeQuestions.AnyAsync(q => q.Type == QuestionType.Mcq && !q.Options.Any(o => o.IsCorrect)));
    }

    [Fact]
    public async Task Quiz_modes_build_and_daily_quiz_is_the_same_on_every_device()
    {
        var phone = await Learner("neha");
        async Task<QuizSetDto> Build(Device d, object req)
        {
            var r = await d.PostAsync("/api/quizzes/build", req);
            Assert.True(r.IsSuccessStatusCode, await r.Content.ReadAsStringAsync());
            return (await r.Content.ReadFromJsonAsync<QuizSetDto>(TestHost.Json))!;
        }
        var daily = await Build(phone, new { mode = "daily" });
        Assert.Equal(10, daily.Questions.Count);
        Assert.StartsWith("quiz/daily/", daily.QuizKey);
        var laptop = _host.NewDevice(); await laptop.LoginAsync("neha", "Learner123");
        Assert.Equal(daily.Questions.Select(q => q.Key), (await Build(laptop, new { mode = "daily" })).Questions.Select(q => q.Key));

        var level = await Build(phone, new { mode = "level", level = "A2" });
        Assert.Equal(20, level.Questions.Count);
        Assert.Equal(900, level.TimeLimitSeconds);
        Assert.False(level.InstantFeedback);
        Assert.All(level.Questions, q => Assert.Contains(q.Type, QuizService.AutoTypes));

        var weekly = await Build(phone, new { mode = "weekly" });
        Assert.Equal(30, weekly.Questions.Count);
        Assert.Equal(weekly.Questions.Count, weekly.Questions.Select(q => q.Key).Distinct().Count());

        var topic = await Build(phone, new { mode = "topic", topic = "grammar/articles" });
        Assert.All(topic.Questions, q => Assert.Equal("grammar/articles", q.Topic));
        var more = await Build(phone, new { mode = "topic", topic = "grammar/articles", exclude = topic.Questions.Select(q => q.Key).ToList() });
        Assert.Empty(more.Questions.Select(q => q.Key).Intersect(topic.Questions.Select(q => q.Key)));   // unlimited practice: no repeats

        var reading = await Build(phone, new { mode = "topic", topic = "reading" });
        Assert.Single(reading.Passages);
        Assert.All(reading.Questions, q => Assert.Equal(reading.Passages[0].Slug, q.Passage));

        Assert.Equal(HttpStatusCode.BadRequest, (await phone.PostAsync("/api/quizzes/build", new { mode = "mistakes" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await phone.PostAsync("/api/quizzes/build", new { mode = "nonsense" })).StatusCode);
    }

    [Fact]
    public async Task Server_regrades_submissions_and_schedules_missed_questions_for_revision()
    {
        var d = await Learner("arjun");
        var set = (await (await d.PostAsync("/api/quizzes/build", new { mode = "random", count = 10 })).Content.ReadFromJsonAsync<QuizSetDto>(TestHost.Json))!;
        var wrongKeys = set.Questions.Take(4).Select(q => q.Key).ToHashSet();
        var res = await d.PushAsync(Submit(set, q => wrongKeys.Contains(q.Key) ? Wrong(q) : Right(q)));
        Assert.Equal("applied", res.Results[0].Outcome.ToString().ToLowerInvariant());

        var history = await d.GetJsonAsync<List<QuizHistoryItemDto>>("/api/quizzes/history");
        var h = Assert.Single(history);
        Assert.Equal(6, h.Score);
        Assert.Equal(10, h.MaxScore);
        var review = await d.GetJsonAsync<QuizReviewDto>($"/api/quizzes/{h.Id}");
        Assert.Equal(4, review.Responses.Count(r => !r.IsCorrect));

        // missed questions are scheduled for tomorrow and offered in "mistakes" mode
        using (var scope = _host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var items = await db.RevisionSchedule.Where(r => r.ItemType == "question").ToListAsync();
            Assert.Equal(wrongKeys, items.Select(i => i.ItemKey).ToHashSet());
            Assert.All(items, i => Assert.True(i.DueDate > DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-14))));
            foreach (var i in items) i.DueDate = i.DueDate.AddDays(-1);   // pretend a day passed
            await db.SaveChangesAsync();
        }
        var mistakes = (await (await d.PostAsync("/api/quizzes/build", new { mode = "mistakes" })).Content.ReadFromJsonAsync<QuizSetDto>(TestHost.Json))!;
        Assert.Equal(wrongKeys, mistakes.Questions.Select(q => q.Key).ToHashSet());

        var revision = await d.GetJsonAsync<RevisionSummaryDto>("/api/revision");
        Assert.Equal(4, revision.Due.Count(x => x.ItemType == "question"));
        Assert.Contains(revision.Recommendations, r => r.Kind == "speaking");   // no speaking practice yet

        // answering them correctly later advances them
        await d.PushAsync(Submit(mistakes, Right));
        var after = await d.GetJsonAsync<RevisionSummaryDto>("/api/revision");
        Assert.Equal(0, after.Due.Count(x => x.ItemType == "question"));
        var stats = await d.GetJsonAsync<QuizStatsDto>("/api/quizzes/stats");
        Assert.Equal(14, stats.Answered);
        Assert.Equal(10, stats.Correct);
    }

    [Fact]
    public async Task Self_checked_answers_are_recorded_as_self_assessed()
    {
        var d = await Learner("sara");
        var r = await d.PostAsync("/api/quizzes/build", new { mode = "custom", level = "B1", types = new[] { "Writing", "TranslateHiEn" }, count = 6 });
        var set = (await r.Content.ReadFromJsonAsync<QuizSetDto>(TestHost.Json))!;
        Assert.Contains(set.Questions, q => q.Type == QuestionType.Writing);
        // typed answers are wrong by exact match, but the learner says theirs is right ("count mine as correct")
        await d.PushAsync(Submit(set, q => q.Type == QuestionType.Writing ? "My own paragraph…" : "a different but valid translation", _ => true));
        var h = Assert.Single(await d.GetJsonAsync<List<QuizHistoryItemDto>>("/api/quizzes/history"));
        Assert.Equal(set.Questions.Count, h.SelfChecked);
        Assert.Equal(0, (await d.GetJsonAsync<QuizStatsDto>("/api/quizzes/stats")).Answered);   // excluded from analysis
    }

    [Fact]
    public async Task Daily_practice_has_every_section_is_stable_and_tracks_completion()
    {
        var d = await Learner("tara");
        var plan = await d.GetJsonAsync<DailyPracticeDto>("/api/practice/daily");
        var sections = plan.Sections.ToDictionary(s => s.Key);
        Assert.Equal(10, sections["vocabulary"].Questions.Count);
        Assert.Equal(10, sections["grammar"].Questions.Count);
        Assert.Equal(10, sections["fill"].Questions.Count);
        Assert.Equal(10, sections["correction"].Questions.Count);
        Assert.Equal(5, sections["hi-en"].Questions.Count);
        Assert.NotNull(sections["reading"].Passage);
        Assert.Equal(plan.Sections.Sum(s => s.Questions.Count), plan.Sections.SelectMany(s => s.Questions).Select(q => q.Key).Distinct().Count());

        var again = await d.GetJsonAsync<DailyPracticeDto>("/api/practice/daily");
        Assert.Equal(plan.Sections.SelectMany(s => s.Questions).Select(q => q.Key), again.Sections.SelectMany(s => s.Questions).Select(q => q.Key));

        var vocab = sections["vocabulary"];
        await d.PushAsync(Submit(new QuizSetDto(vocab.QuizKey, "daily", vocab.Title, null, true, vocab.Questions, []), Right));
        var dash = await d.GetJsonAsync<DashboardDto>("/api/dashboard");
        Assert.Equal(1, dash.DailyPracticeDone);
        Assert.Equal(plan.Sections.Count, dash.DailyPracticeTotal);

        // changing difficulty rebuilds the other sections but keeps the finished one
        var hard = await d.GetJsonAsync<DailyPracticeDto>("/api/practice/daily?difficulty=Hard");
        Assert.Equal(Difficulty.Hard, hard.Difficulty);
        var hv = hard.Sections.Single(s => s.Key == "vocabulary");
        Assert.True(hv.Completed);
        Assert.Equal(vocab.Questions.Select(q => q.Key), hv.Questions.Select(q => q.Key));
        var history = await d.GetJsonAsync<List<DailyDayDto>>("/api/practice/daily/history?days=7");
        Assert.Equal(1, history[^1].Completed);
    }

    [Fact]
    public async Task Notebook_words_enter_revision_and_reviews_reschedule_them()
    {
        var d = await Learner("omkar");
        var id = Guid.NewGuid();
        await d.PushAsync(Device.VocabUpsert(id, "meticulous", 0, DateTime.UtcNow, hindi: "सावधान"));
        using (var scope = _host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var item = await db.RevisionSchedule.SingleAsync(r => r.ItemType == "word");
            Assert.Equal(id.ToString(), item.ItemKey);
            item.DueDate = item.DueDate.AddDays(-2);
            await db.SaveChangesAsync();
        }
        var due = await d.GetJsonAsync<RevisionSummaryDto>("/api/revision");
        Assert.Equal("meticulous", Assert.Single(due.Due).Word!.Term);

        var r = await d.PushAsync(new { operationId = Guid.NewGuid(), type = "revision.review", clientTime = DateTime.UtcNow, payload = new { itemType = "word", itemKey = id.ToString(), quality = 5 } });
        Assert.Equal("applied", r.Results[0].Outcome.ToString().ToLowerInvariant());
        Assert.Empty((await d.GetJsonAsync<RevisionSummaryDto>("/api/revision")).Due);
        Assert.Equal("rejected", (await d.PushAsync(new { operationId = Guid.NewGuid(), type = "revision.review", clientTime = DateTime.UtcNow, payload = new { itemType = "word", itemKey = id.ToString(), quality = 9 } })).Results[0].Outcome.ToString().ToLowerInvariant());

        // another user can't review my word
        var other = await Learner("pia");
        await other.PushAsync(new { operationId = Guid.NewGuid(), type = "revision.review", clientTime = DateTime.UtcNow, payload = new { itemType = "word", itemKey = id.ToString(), quality = 0 } });
        using var s2 = _host.Services.CreateScope();
        Assert.Equal(1, await s2.ServiceProvider.GetRequiredService<AppDbContext>().RevisionSchedule.CountAsync());

        await d.PushAsync(new { operationId = Guid.NewGuid(), type = "vocab.delete", clientTime = DateTime.UtcNow, payload = new { id, baseVersion = 1 } });
        Assert.Equal(0, await s2.ServiceProvider.GetRequiredService<AppDbContext>().RevisionSchedule.CountAsync());
    }

    private static async Task<HttpResponseMessage> Upload(Device d, string fileName, byte[] bytes)
    {
        var form = new MultipartFormDataContent { { new ByteArrayContent(bytes), "file", fileName } };
        return await d.Http.PostAsync("/api/admin/questions/import", form);
    }

    [Fact]
    public async Task Admin_imports_questions_from_csv_and_excel_all_or_nothing()
    {
        var learner = await Learner("raj");
        Assert.Equal(HttpStatusCode.Forbidden, (await learner.GetAsync("/api/admin/questions")).StatusCode);
        var admin = await _host.AdminAsync();

        var template = await (await admin.GetAsync("/api/admin/questions/template")).Content.ReadAsByteArrayAsync();
        var ok = await Upload(admin, "template.csv", template);
        Assert.True(ok.IsSuccessStatusCode, await ok.Content.ReadAsStringAsync());
        Assert.Equal(13, (await ok.Content.ReadFromJsonAsync<ImportResultDto>(TestHost.Json))!.Added);   // every example row of every type

        var bad = Encoding.UTF8.GetBytes("key,type,topic,level,difficulty,prompt,answer\nmy-q-1,Mcq,vocabulary,A1,Easy,Pick one,A\nmy-q-2,TrueFalse,nowhere,A1,Easy,Statement,true\n");
        var r = await Upload(admin, "bad.csv", bad);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, r.StatusCode);
        var page = await admin.GetJsonAsync<PagedResult<AdminQuestionDto>>("/api/admin/questions?q=my-q");
        Assert.Equal(0, page.Total);   // nothing from the bad file was imported

        // built-in keys are protected
        var clash = Encoding.UTF8.GetBytes("key,type,topic,level,difficulty,prompt,answer\nv-happy,TrueFalse,vocabulary,A1,Easy,x,true\n");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Upload(admin, "clash.csv", clash)).StatusCode);

        // Excel
        var xlsx = MakeXlsx([["key", "type", "topic", "level", "difficulty", "prompt", "answer", "explanation"],
                             ["xl-1", "TrueFalse", "vocabulary", "A1", "Easy", "‘Big’ means बड़ा.", "TRUE", "Yes."]]);
        var x = await Upload(admin, "q.xlsx", xlsx);
        Assert.True(x.IsSuccessStatusCode, await x.Content.ReadAsStringAsync());
        var list = await admin.GetJsonAsync<PagedResult<AdminQuestionDto>>("/api/admin/questions?q=xl-1");
        Assert.Equal("‘Big’ means बड़ा.", Assert.Single(list.Items).Prompt);

        (await admin.PutAsync("/api/admin/questions/xl-1/active", new { active = false })).EnsureSuccessStatusCode();
        var csv = await (await admin.GetAsync("/api/admin/questions/export")).Content.ReadAsStringAsync();
        Assert.Contains("xl-1", csv);
    }

    private static byte[] MakeXlsx(string[][] rows)
    {
        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, true))
        {
            var strings = rows.SelectMany(r => r).Distinct().ToList();
            void Add(string name, string xml) { using var w = new StreamWriter(zip.CreateEntry(name).Open(), new UTF8Encoding(false)); w.Write(xml); }
            const string ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
            Add("xl/sharedStrings.xml", $"<sst xmlns=\"{ns}\">" + string.Concat(strings.Select(s => $"<si><t>{System.Security.SecurityElement.Escape(s)}</t></si>")) + "</sst>");
            Add("xl/worksheets/sheet1.xml", $"<worksheet xmlns=\"{ns}\"><sheetData>" + string.Concat(rows.Select((r, ri) =>
                $"<row r=\"{ri + 1}\">" + string.Concat(r.Select((c, ci) => $"<c r=\"{(char)('A' + ci)}{ri + 1}\" t=\"s\"><v>{strings.IndexOf(c)}</v></c>")) + "</row>")) + "</sheetData></worksheet>");
        }
        return ms.ToArray();
    }
}
