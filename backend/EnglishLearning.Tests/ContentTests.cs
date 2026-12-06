using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Content;
using EnglishLearning.Infrastructure.Content;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace EnglishLearning.Tests;

public class ContentTests : IDisposable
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

    private static async Task<HttpResponseMessage> Upload(Device d, string url, string fileName, string content)
    {
        var form = new MultipartFormDataContent { { new ByteArrayContent(Encoding.UTF8.GetBytes(content)), "file", fileName } };
        return await d.Http.PostAsync(url, form);
    }

    [Fact]
    public async Task Bundled_curriculum_and_grammar_are_imported_and_served()
    {
        var d = await Learner("meena");
        var bundle = BundledContent.Load();
        var grammarFiles = bundle.Count(f => f.Name.StartsWith("content/grammar/"));

        var cur = await d.GetJsonAsync<CurriculumDto>("/api/curriculum");
        Assert.Equal(["absolute-beginner", "beginner", "elementary", "intermediate", "advanced", "expert"], cur.Levels.Select(l => l.Slug));
        Assert.Contains(cur.Levels[0].Courses.SelectMany(c => c.Lessons), l => l.Slug == "colours" && l.Hash.Length == 16);

        var grammar = await d.GetJsonAsync<List<GrammarSummaryDto>>("/api/grammar");
        Assert.Equal(grammarFiles, grammar.Count);
        Assert.Equal(grammar.OrderBy(g => g.Order).Select(g => g.Slug), grammar.Select(g => g.Slug));

        var colours = await d.GetJsonAsync<LessonDto>("/api/lessons/colours");
        Assert.Equal("lesson", colours.Kind);
        Assert.True(colours.Body.GetProperty("quiz").GetArrayLength() >= 5);
        Assert.Equal("absolute-beginner", colours.LevelSlug);

        var nouns = await d.GetJsonAsync<LessonDto>("/api/lessons/beginner-nouns");
        Assert.Equal("grammar", nouns.Kind);
        Assert.NotNull(nouns.Grammar);
        Assert.True(nouns.Grammar!.Body.GetProperty("exercises").GetProperty("mcq").GetArrayLength() >= 5);
        Assert.NotNull(nouns.PreviousSlug);

        Assert.Equal(HttpStatusCode.NotFound, (await d.GetAsync("/api/lessons/does-not-exist")).StatusCode);
    }

    [Fact]
    public async Task Every_bundled_file_passes_server_validation()
    {
        foreach (var f in BundledContent.Load())
        {
            var el = JsonSerializer.Deserialize<JsonElement>(f.Text);
            if (f.Name.StartsWith("content/grammar/")) Assert.True(ContentValidator.Grammar(el) is [], $"{f.Name}: {string.Join("; ", ContentValidator.Grammar(el))}");
            if (f.Name.StartsWith("content/lessons/")) Assert.True(ContentValidator.Lesson(el) is [], $"{f.Name}: {string.Join("; ", ContentValidator.Lesson(el))}");
        }
        using var scope = _host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var log = await db.ContentImports.Where(i => i.Kind == ContentImporter.BundleKind).OrderByDescending(i => i.Id).FirstAsync();
        Assert.True(log.Note is null || !log.Note.Contains("invalid", StringComparison.OrdinalIgnoreCase), log.Note);
    }

    [Fact]
    public async Task Bundled_import_is_skipped_when_unchanged_and_idempotent_when_forced()
    {
        await _host.AdminAsync();   // ensures the host has started (start-up import done)
        using var scope = _host.Services.CreateScope();
        var importer = scope.ServiceProvider.GetRequiredService<ContentImporter>();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Null(await importer.ImportBundledAsync(force: false));
        var lessons = await db.Lessons.CountAsync();
        var forced = await importer.ImportBundledAsync(force: true);
        Assert.NotNull(forced);
        Assert.Equal(lessons, await db.Lessons.CountAsync());
        Assert.Equal(0, forced!.Updated);   // nothing changed
    }

    [Fact]
    public async Task Admin_content_endpoints_need_an_admin_and_reject_bad_packs()
    {
        var learner = await Learner("ravi");
        Assert.Equal(HttpStatusCode.Forbidden, (await learner.GetAsync("/api/admin/content")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Upload(learner, "/api/admin/content/upload", "x.json", "{}")).StatusCode);

        var admin = await _host.AdminAsync();
        var status = await admin.GetJsonAsync<ContentStatusDto>("/api/admin/content");
        Assert.Equal(6, status.Levels);

        // invalid lesson: quiz answer out of range
        var bad = """{"slug":"my-lesson","kind":"lesson","course":"first-words","title":"T","hindiTitle":"टी","minutes":5,"intro":{"en":"a","hi":"ए"},"sections":[{"heading":"h","en":"e","hi":"हि","rules":[{"en":"r","hi":"र"}]}],"practice":[{"id":"p1","type":"answer","prompt":"p","answer":"a","explanation":"x"}],"quiz":[{"id":"q1","question":"q","options":["a","b"],"answer":5,"explanation":"x"}]}""";
        var res = await Upload(admin, "/api/admin/content/upload", "my-lesson.json", bad);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, res.StatusCode);

        // built-in slugs can't be overwritten from an upload
        var clash = bad.Replace("my-lesson", "colours").Replace("\"answer\":5", "\"answer\":1");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Upload(admin, "/api/admin/content/upload", "c.json", clash)).StatusCode);

        // valid admin lesson appears in its course; hiding it removes it
        var good = bad.Replace("\"answer\":5", "\"answer\":1");
        (await Upload(admin, "/api/admin/content/upload", "my-lesson.json", good)).EnsureSuccessStatusCode();
        var cur = await learner.GetJsonAsync<CurriculumDto>("/api/curriculum");
        Assert.Contains(cur.Levels.SelectMany(l => l.Courses).Single(c => c.Slug == "first-words").Lessons, l => l.Slug == "my-lesson");
        (await admin.PutAsync("/api/admin/content/lessons/my-lesson/published", new { published = false })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.NotFound, (await learner.GetAsync("/api/lessons/my-lesson")).StatusCode);
    }

    [Fact]
    public async Task Dictionary_searches_both_ways_and_keeps_private_history()
    {
        var admin = await _host.AdminAsync();
        var csv = "word,pos,hindi,definition,example,example_hindi,synonyms,antonyms,level\n" +
                  "zebrafish,noun,ज़ेब्राफ़िश मछली,a small striped fish,\"I saw a zebrafish, finally.\",मैंने ज़ेब्राफ़िश देखी।,,,B1\n" +
                  "zealous,adjective,उत्साही;जोशीला,very enthusiastic,She is zealous.,,eager;keen,apathetic,C1\n";
        var r = await Upload(admin, "/api/admin/content/dictionary-csv", "words.csv", csv);
        r.EnsureSuccessStatusCode();

        var a = await Learner("asha");
        var en = await a.GetJsonAsync<DictionarySearchDto>("/api/dictionary/search?q=ZEA");
        Assert.Equal("en", en.Direction);
        Assert.Equal("zealous", en.Results[0].Headword);

        // Hindi → English, including nukta-insensitive matching (जोशीला typed, ज़ेब्रा typed without nukta)
        var hi = await a.GetJsonAsync<DictionarySearchDto>("/api/dictionary/search?q=" + Uri.EscapeDataString("जोशीला"));
        Assert.Equal("hi", hi.Direction);
        Assert.Contains(hi.Results, h => h.Headword == "zealous");
        var nukta = await a.GetJsonAsync<DictionarySearchDto>("/api/dictionary/search?q=" + Uri.EscapeDataString("जेब्राफिश"));
        Assert.Contains(nukta.Results, h => h.Headword == "zebrafish");

        // LIKE wildcards in the query are treated literally
        Assert.Empty((await a.GetJsonAsync<DictionarySearchDto>("/api/dictionary/search?q=%25")).Results);

        var word = await a.GetJsonAsync<DictionaryWordDto>("/api/dictionary/words/zealous");
        var e = Assert.Single(word.Entries);
        Assert.Equal(["eager", "keen"], e.Synonyms);
        Assert.Contains("जोशीला", e.HindiAlt);
        var zf = await a.GetJsonAsync<DictionaryWordDto>("/api/dictionary/words/zebrafish");
        Assert.Equal("I saw a zebrafish, finally.", zf.Entries[0].Examples[0].En);   // quoted CSV field with a comma

        var history = await a.GetJsonAsync<List<DictionaryHistoryItemDto>>("/api/dictionary/history");
        Assert.Equal(["zebrafish", "zealous"], history.Select(h => h.Headword));

        var b = await Learner("bina");
        Assert.Empty(await b.GetJsonAsync<List<DictionaryHistoryItemDto>>("/api/dictionary/history"));   // history is per user

        Assert.Equal(HttpStatusCode.NoContent, (await a.Http.DeleteAsync("/api/dictionary/history")).StatusCode);
        Assert.Empty(await a.GetJsonAsync<List<DictionaryHistoryItemDto>>("/api/dictionary/history"));
        Assert.Equal(HttpStatusCode.NotFound, (await a.GetAsync("/api/dictionary/words/nosuchword")).StatusCode);
    }

    [Fact]
    public async Task FreeDict_tei_import_maps_entries_and_is_replaceable()
    {
        const string tei = """
            <?xml version="1.0" encoding="UTF-8"?>
            <TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body>
              <entry><form><orth>abandon</orth></form><gramGrp><pos>VT</pos></gramGrp>
                <sense n="1"><cit type="trans"><quote>त्यागना</quote></cit><cit type="example"><quote>They abandoned the car.</quote></cit></sense>
                <sense n="2"><cit type="trans"><quote>छोड़ देना</quote></cit><cit type="example"><quote>वह "abandon" हो गया</quote></cit></sense></entry>
              <entry><form><orth>abandon</orth></form><gramGrp><pos>N</pos></gramGrp>
                <sense n="1"><cit type="trans"><quote>बेफ़िक्री</quote></cit><cit type="trans"><quote>पूरी~छूट</quote></cit></sense></entry>
              <entry><form><orth>emptyword</orth></form><gramGrp><pos>N</pos></gramGrp></entry>
            </body></text></TEI>
            """;
        using var scope = _host.Services.CreateScope();
        var importer = scope.ServiceProvider.GetRequiredService<ContentImporter>();
        var r = await importer.ImportFreeDictAsync("sample.tei", new MemoryStream(Encoding.UTF8.GetBytes(tei)), null, default);
        Assert.Equal(2, r.Added);   // entry without a translation skipped
        r = await importer.ImportFreeDictAsync("sample.tei", new MemoryStream(Encoding.UTF8.GetBytes(tei)), null, default);
        Assert.Equal(2, r.Added);   // re-import replaces, never duplicates

        var dict = scope.ServiceProvider.GetRequiredService<DictionaryService>();
        var w = (await dict.WordAsync("abandon", null, default))!;
        Assert.Equal(2, w.Entries.Count);
        var verb = w.Entries.Single(e => e.PartOfSpeech == "verb");
        Assert.Equal("त्यागना", verb.HindiMeaning);
        Assert.Equal(["छोड़ देना"], verb.HindiAlt);
        Assert.Equal(["They abandoned the car."], verb.Examples.Select(x => x.En));   // Hindi-mixed example dropped
        Assert.False(verb.Curated);
        Assert.Contains("पूरी छूट", w.Entries.Single(e => e.PartOfSpeech == "noun").HindiAlt);   // ~ means a space in FreeDict
        var sources = await dict.SourcesAsync(default);
        Assert.Contains(sources, s => s.Licence.Contains("GPL"));
    }

    [Fact]
    public async Task Tei_with_a_dtd_is_refused()
    {
        const string evil = """<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///c:/windows/win.ini">]><TEI><entry><form><orth>&e;</orth></form></entry></TEI>""";
        using var scope = _host.Services.CreateScope();
        var importer = scope.ServiceProvider.GetRequiredService<ContentImporter>();
        await Assert.ThrowsAsync<System.Xml.XmlException>(() => importer.ImportFreeDictAsync("x.tei", new MemoryStream(Encoding.UTF8.GetBytes(evil)), null, default));
    }

    [Fact]
    public async Task Favourites_sync_across_devices_including_removal()
    {
        var phone = await Learner("kiran");
        object Fav(string type, string key, bool on, DateTime t) => new { operationId = Guid.NewGuid(), type = "favourite.set", clientTime = t, payload = new { itemType = type, itemKey = key, on } };
        var t0 = DateTime.UtcNow.AddMinutes(-5);
        var res = await phone.PushAsync(Fav("word", "Happy", true, t0), Fav("grammar", "nouns", true, t0), Fav("lesson", "BAD KEY", true, t0), Fav("note", "x", true, t0));
        Assert.Equal(["applied", "applied", "rejected", "rejected"], res.Results.Select(r => r.Outcome));

        var laptop = _host.NewDevice();
        await laptop.LoginAsync("kiran", "Learner123");
        var pull = await laptop.GetJsonAsync<SyncPullResponse>("/api/sync/pull?since=0");
        Assert.Contains(pull.Favourites, f => f.ItemType == "word" && f.ItemKey == "happy" && !f.Deleted);

        // an older un-bookmark (device clock earlier) loses; a newer one wins and arrives as a tombstone
        Assert.Equal("stale", (await laptop.PushAsync(Fav("grammar", "nouns", false, t0.AddMinutes(-1)))).Results[0].Outcome);
        await laptop.PushAsync(Fav("grammar", "nouns", false, t0.AddMinutes(1)));
        var again = await phone.GetJsonAsync<SyncPullResponse>($"/api/sync/pull?since={pull.ServerSeq}");
        Assert.Contains(again.Favourites, f => f.ItemKey == "nouns" && f.Deleted);
    }

    [Fact]
    public void Hindi_search_keys_fold_nukta_and_chandrabindu()
    {
        Assert.Equal(HindiText.Key("ज़रूरी"), HindiText.Key("जरूरी"));
        Assert.Equal(HindiText.Key("हँसना"), HindiText.Key("हंसना"));
        Assert.Equal("नमस्ते", HindiText.Key("  नमस्ते। "));
        Assert.True(HindiText.IsHindi("खुश"));
        Assert.False(HindiText.IsHindi("happy"));
    }
}
