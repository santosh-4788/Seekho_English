using System.Net;
using System.Net.Http.Json;
using System.Text;
using EnglishLearning.Application;
using EnglishLearning.Infrastructure.Phase6;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;

namespace EnglishLearning.Tests;

public class Phase6UnitTests
{
    [Theory]
    [InlineData("8.8.8.8", true)]
    [InlineData("151.101.0.81", true)]
    [InlineData("2606:4700::1111", true)]
    [InlineData("127.0.0.1", false)]
    [InlineData("10.1.2.3", false)]
    [InlineData("172.20.0.1", false)]
    [InlineData("192.168.1.10", false)]
    [InlineData("169.254.169.254", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("0.0.0.0", false)]
    [InlineData("::1", false)]
    [InlineData("fd00::1", false)]
    [InlineData("fe80::1", false)]
    [InlineData("::ffff:192.168.1.1", false)]
    public void News_fetching_only_connects_to_public_addresses(string address, bool allowed)
    {
        Assert.Equal(allowed, NewsService.IsPublicAddress(IPAddress.Parse(address)));
        Assert.Equal(allowed, NewsService.ValidateUrl($"https://{(address.Contains(':') ? $"[{address}]" : address)}/feed.xml") is null);
    }

    [Fact]
    public void Rss_and_atom_are_parsed_and_html_is_stripped()
    {
        var rss = $"""
            <?xml version="1.0"?><rss version="2.0"><channel><title>T</title>
            <item><title>Monsoon reaches Kerala early</title><link>https://example.org/a</link><pubDate>{DateTime.UtcNow.AddHours(-3):R}</pubDate>
              <description><![CDATA[<p>The <b>weather</b> department said the monsoon arrived &amp; farmers are happy.</p>]]></description></item>
            <item><title>No link item</title></item>
            </channel></rss>
            """;
        var items = NewsService.Parse(new MemoryStream(Encoding.UTF8.GetBytes(rss)));
        var a = Assert.Single(items);
        Assert.Equal("The weather department said the monsoon arrived & farmers are happy.", a.Snippet);
        Assert.True(a.Published < DateTime.UtcNow && a.Published > DateTime.UtcNow.AddHours(-4));

        var atom = """<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Tech story</title><link href="https://example.org/b"/><updated>2026-12-01T10:00:00Z</updated><summary>Short.</summary></entry></feed>""";
        Assert.Equal("https://example.org/b", Assert.Single(NewsService.Parse(new MemoryStream(Encoding.UTF8.GetBytes(atom)))).Link);
    }

    [Fact]
    public void Feeds_with_a_dtd_or_private_addresses_are_refused()
    {
        var evil = """<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x SYSTEM "file:///c:/windows/win.ini">]><rss><channel><item><title>&x;</title><link>https://a.b/c</link></item></channel></rss>""";
        Assert.Throws<System.Xml.XmlException>(() => NewsService.Parse(new MemoryStream(Encoding.UTF8.GetBytes(evil))));
        Assert.NotNull(NewsService.ValidateUrl("http://127.0.0.1/feed"));
        Assert.NotNull(NewsService.ValidateUrl("http://192.168.1.5/feed"));
        Assert.NotNull(NewsService.ValidateUrl("file:///c:/x"));
        Assert.Null(NewsService.ValidateUrl("https://feeds.example.org/rss.xml"));
    }

    [Theory]
    [InlineData("मैं स्कूल जा रहा हूँ।", "present continuous")]
    [InlineData("वह रोज़ चाय पीती है।", "present simple")]
    [InlineData("मैंने खाना खा लिया था, मैं खा चुका था।", "past perfect")]
    [InlineData("हम कल दिल्ली जाएँगे।", "future simple")]
    public void Hindi_tense_clues(string text, string tense) => Assert.Equal(tense, TranslationService.HindiTense(text).Item1);

    [Theory]
    [InlineData("I am reading a book.", "present continuous")]
    [InlineData("She has finished her work.", "present perfect")]
    [InlineData("They will call you tomorrow.", "future simple")]
    [InlineData("We were watching TV.", "past continuous")]
    public void English_tense_clues(string text, string tense) => Assert.Equal(tense, TranslationService.EnglishTense(text).Item1);

    [Fact]
    public void Phrasebook_collects_sentence_pairs_from_all_content() => Assert.True(TranslationService.Corpus().Count > 1500, $"{TranslationService.Corpus().Count} pairs");
}

public class Phase6Tests : IDisposable
{
    private TestHost _host = new();
    public void Dispose() => _host.Dispose();

    private async Task<Device> Learner(string name)
    {
        await _host.CreateUserAsync(name);
        var d = _host.NewDevice();
        await d.LoginAsync(name, "Learner123");
        return d;
    }

    private sealed class FeedServer(string body) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/rss+xml") });
    }

    [Fact]
    public async Task Admin_feeds_bring_dated_headlines_with_vocabulary_and_a_quiz()
    {
        var fresh = DateTime.UtcNow.AddHours(-2).ToString("R");
        var old = DateTime.UtcNow.AddDays(-45).ToString("R");
        var rss = $"""
            <rss version="2.0"><channel>
            <item><title>Students decide to improve their city park</title><link>https://news.example.org/park</link><pubDate>{fresh}</pubDate>
              <description>A group of students made a decision to improve the park. They want a safe and clean place.</description></item>
            <item><title>Very old story</title><link>https://news.example.org/old</link><pubDate>{old}</pubDate><description>Old.</description></item>
            </channel></rss>
            """;
        _host.Dispose();
        _host = new TestHost(b => b.ConfigureServices(s => s.AddHttpClient(NewsService.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => new FeedServer(rss))));

        var learner = await Learner("neha");
        Assert.Empty(await learner.GetJsonAsync<List<NewsListItemDto>>("/api/news"));   // suggested feeds start disabled
        Assert.Equal(HttpStatusCode.Forbidden, (await learner.GetAsync("/api/admin/news/feeds")).StatusCode);

        var admin = await _host.AdminAsync();
        var feeds = await admin.GetJsonAsync<List<NewsFeedDto>>("/api/admin/news/feeds");
        Assert.NotEmpty(feeds);
        Assert.All(feeds, f => Assert.False(f.IsEnabled));
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync("/api/admin/news/feeds", new { url = "http://10.0.0.1/x", sourceName = "x", category = "world", isEnabled = true })).StatusCode);
        (await admin.PostAsync("/api/admin/news/feeds", new { url = "https://news.example.org/rss", sourceName = "Example News", category = "education", isEnabled = true })).EnsureSuccessStatusCode();
        var refresh = await (await admin.PostAsync("/api/admin/news/refresh", new { })).Content.ReadFromJsonAsync<NewsRefreshResultDto>(TestHost.Json);
        Assert.Equal(1, refresh!.Added);   // the 45-day-old item is skipped
        Assert.Equal(0, refresh.Explained); // no AI configured: no invented explanations

        var list = await learner.GetJsonAsync<List<NewsListItemDto>>("/api/news?category=education");
        var item = Assert.Single(list);
        Assert.Equal("Example News", item.Source);
        var article = await learner.GetJsonAsync<NewsArticleDto>($"/api/news/{item.Id}");
        Assert.Null(article.SimpleEnglish);
        Assert.Contains(article.Vocabulary, v => v.Word is "decide" or "improve" or "decision" or "safe");
        Assert.NotEmpty(article.Quiz);
        Assert.All(article.Quiz, q => Assert.StartsWith("v-", q.Key));
        Assert.Equal($"news/{item.Id}", article.QuizKey);
        Assert.Equal("https://news.example.org/park", article.Link);
    }

    [Fact]
    public async Task Translation_uses_the_phrasebook_and_dictionary_without_ai()
    {
        var d = await Learner("ravi");
        var pair = TranslationService.Corpus().First(p => p.Hi.Length < 40 && p.En.Length < 40);
        var exact = await (await d.PostAsync("/api/translate", new { text = pair.Hi })).Content.ReadFromJsonAsync<TranslationDto>(TestHost.Json);
        Assert.Equal("hi-en", exact!.Direction);
        Assert.Equal(pair.En, exact.Translation);
        Assert.Equal("phrasebook", exact.Source);

        var free = await (await d.PostAsync("/api/translate", new { text = "I am happy because my friend will help me tomorrow." })).Content.ReadFromJsonAsync<TranslationDto>(TestHost.Json);
        Assert.Equal("en-hi", free!.Direction);
        Assert.Contains(free.Words, w => w.Word == "happy");
        Assert.NotNull(free.Tense);   // two clauses here: the detector reports the first tense it recognises (future: "will help")
        Assert.Contains("AI service", free.Note);   // honest: no invented full translation
    }

    [Fact]
    public async Task Writing_submissions_get_grammar_feedback_and_stay_private()
    {
        var a = await Learner("asha");
        var r = await (await a.PostAsync("/api/writing", new { taskKey = "wa-email-1", category = "email", text = "Dear Sir, I am agree with the plan. We discussed about it yesterday." })).Content.ReadFromJsonAsync<WritingResultDto>(TestHost.Json);
        Assert.Equal(2, r!.Submission.GrammarIssues);
        Assert.Equal(13, r.Submission.Words);
        var b = await Learner("bina");
        Assert.Empty(await b.GetJsonAsync<List<WritingSubmissionDto>>("/api/writing"));
        Assert.Equal(HttpStatusCode.NotFound, (await b.Http.DeleteAsync($"/api/writing/{r.Submission.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await a.Http.DeleteAsync($"/api/writing/{r.Submission.Id}")).StatusCode);
    }

    [Fact]
    public async Task Mock_interviews_exist_for_every_role_and_run_with_the_basic_tutor()
    {
        var d = await Learner("kabir");
        var list = await d.GetJsonAsync<List<ScenarioSummaryDto>>("/api/speaking/scenarios");
        Assert.Equal(10, list.Count(s => s.Kind == "interview"));
        var s = await (await d.PostAsync("/api/speaking/sessions", new { scenario = "mock-interview-hr-general" })).Content.ReadFromJsonAsync<SpeakingSessionDto>(TestHost.Json);
        Assert.Equal("Tell me about yourself.", s!.Messages[1].Text);
        Assert.NotEmpty(s.Scenario.UsefulPhrases);
    }
}
