using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using EnglishLearning.Application;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Data;
using EnglishLearning.Infrastructure.Practice;
using EnglishLearning.Infrastructure.Speaking;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace EnglishLearning.Infrastructure.Phase6;

/// <summary>
/// Daily News & Current Affairs from free RSS/Atom feeds chosen by the admin. Only headline, a short excerpt, the
/// date and the link are stored — never the full article. Old items are hidden (30 days) and deleted (60 days).
/// </summary>
public partial class NewsService(AppDbContext db, IHttpClientFactory http, OllamaClient ollama, QuizService quizzes, ILogger<NewsService> log)
{
    public const string HttpClientName = "news";
    public const int MaxFeedBytes = 3 * 1024 * 1024;
    public const int VisibleDays = 30, KeepDays = 60, SnippetChars = 400, ExplainPerRefresh = 12;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>Well-known free feeds, added DISABLED: an admin must check each publisher's terms and switch them on.</summary>
    private static readonly (string Url, string Source, string Category)[] Suggestions =
    [
        ("https://feeds.bbci.co.uk/news/world/asia/india/rss.xml", "BBC News – India", "india"),
        ("https://feeds.bbci.co.uk/news/world/rss.xml", "BBC News – World", "world"),
        ("https://feeds.bbci.co.uk/news/business/rss.xml", "BBC News – Business", "business"),
        ("https://feeds.bbci.co.uk/news/technology/rss.xml", "BBC News – Technology", "technology"),
        ("https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", "BBC News – Science & Environment", "science"),
        ("https://feeds.bbci.co.uk/sport/rss.xml", "BBC Sport", "sports"),
        ("https://feeds.bbci.co.uk/news/education/rss.xml", "BBC News – Education", "education"),
    ];

    public async Task SeedSuggestionsAsync(CancellationToken ct)
    {
        if (await db.NewsFeeds.AnyAsync(ct)) return;
        foreach (var (url, source, cat) in Suggestions)
            db.NewsFeeds.Add(new NewsFeed { Url = url, SourceName = source, Category = cat, IsEnabled = false, Note = "Suggested feed — check the publisher's terms (headlines and links for personal, non-commercial use) before enabling." });
        await db.SaveChangesAsync(ct);
    }

    // ---------------------------------------------------------------- reading
    public async Task<IReadOnlyList<NewsListItemDto>> ListAsync(string? category, int page, CancellationToken ct)
    {
        var since = DateTime.UtcNow.AddDays(-VisibleDays);
        var q = db.NewsArticles.AsNoTracking().Where(a => a.PublishedAt >= since && a.Feed!.IsEnabled);
        if (!string.IsNullOrWhiteSpace(category)) q = q.Where(a => a.Category == category);
        var rows = await q.OrderByDescending(a => a.PublishedAt).Skip(Math.Max(0, page - 1) * 30).Take(30).ToListAsync(ct);
        return rows.Select(a => new NewsListItemDto(a.Id, a.Category, a.Title, a.Source, a.PublishedAt, a.Snippet, a.SimpleEnglish != null, Age(a.PublishedAt))).ToList();
    }

    public async Task<NewsArticleDto?> GetAsync(int id, CancellationToken ct)
    {
        var a = await db.NewsArticles.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id && x.Feed!.IsEnabled, ct);
        if (a is null) return null;
        var vocab = a.VocabularyJson is null ? [] : JsonSerializer.Deserialize<List<NewsVocabularyDto>>(a.VocabularyJson, Json) ?? [];
        // The quiz uses the dictionary's own meaning questions for the article's words, so it is graded like any quiz.
        var keys = vocab.Select(v => "v-" + Slug(v.Word)).ToList();
        var questions = (await quizzes.LoadAsync(keys, ct)).Where(q => q.IsActive).Select(q => QuestionBank.ToDto(q, null)).ToList();
        return new NewsArticleDto(a.Id, a.Category, a.Title, a.Link, a.Source, a.PublishedAt, a.Snippet, a.SimpleEnglish, a.HindiExplanation, a.AiModel,
            vocab, questions, $"news/{a.Id}", Age(a.PublishedAt));
    }

    private static int Age(DateTime published) => Math.Max(0, (int)(DateTime.UtcNow - published).TotalDays);

    // ---------------------------------------------------------------- admin
    public async Task<IReadOnlyList<NewsFeedDto>> FeedsAsync(CancellationToken ct)
    {
        var counts = await db.NewsArticles.AsNoTracking().GroupBy(a => a.FeedId).Select(g => new { g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.N, ct);
        return (await db.NewsFeeds.AsNoTracking().OrderBy(f => f.Category).ThenBy(f => f.SourceName).ToListAsync(ct))
            .Select(f => new NewsFeedDto(f.Id, f.Url, f.SourceName, f.Category, f.IsEnabled, f.Note, f.LastFetchedAt, f.LastError, counts.GetValueOrDefault(f.Id))).ToList();
    }

    public static string? ValidateUrl(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var u) && (u.Scheme == Uri.UriSchemeHttps || u.Scheme == Uri.UriSchemeHttp) && !u.IsLoopback && !IsPrivateHost(u.Host)
            ? null : "Use a public http(s) feed address.";

    private static bool IsPrivateHost(string host) =>
        host.Equals("localhost", StringComparison.OrdinalIgnoreCase) || (IPAddress.TryParse(host.Trim('[', ']'), out var ip) && !IsPublicAddress(ip));

    /// <summary>
    /// True only for globally routable addresses. Used both for the typed URL and — at connect time — for every address a
    /// host name resolves to, so DNS tricks and redirects to the home network or the server itself are refused.
    /// </summary>
    public static bool IsPublicAddress(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip) || ip.Equals(IPAddress.Any) || ip.Equals(IPAddress.IPv6Any) || ip.Equals(IPAddress.Broadcast)) return false;
        if (ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6)
            return !(ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6Multicast || (ip.GetAddressBytes()[0] & 0xFE) == 0xFC);   // fc00::/7 unique-local
        var b = ip.GetAddressBytes();
        return !(b[0] == 0 || b[0] == 10 || b[0] == 127 || b[0] >= 224                     // this-network, private, loopback, multicast/reserved
            || (b[0] == 100 && b[1] >= 64 && b[1] <= 127)                                  // carrier-grade NAT
            || (b[0] == 169 && b[1] == 254)                                                // link-local (cloud metadata)
            || (b[0] == 172 && b[1] >= 16 && b[1] <= 31)
            || (b[0] == 192 && b[1] == 168)
            || (b[0] == 192 && b[1] == 0 && b[2] == 0)
            || (b[0] == 198 && (b[1] == 18 || b[1] == 19)));
    }

    /// <summary>HTTP handler for feed fetching: connects only to public addresses (checked after DNS), at most 3 redirects.</summary>
    public static SocketsHttpHandler CreatePublicOnlyHandler() => new()
    {
        AllowAutoRedirect = true,
        MaxAutomaticRedirections = 3,
        PooledConnectionLifetime = TimeSpan.FromMinutes(5),
        ConnectCallback = async (ctx, ct) =>
        {
            var addresses = await Dns.GetHostAddressesAsync(ctx.DnsEndPoint.Host, ct);
            var allowed = addresses.Where(IsPublicAddress).ToArray();
            if (allowed.Length == 0) throw new HttpRequestException($"{ctx.DnsEndPoint.Host} is not a public internet address.");
            var socket = new System.Net.Sockets.Socket(System.Net.Sockets.SocketType.Stream, System.Net.Sockets.ProtocolType.Tcp) { NoDelay = true };
            try { await socket.ConnectAsync(allowed, ctx.DnsEndPoint.Port, ct); return new System.Net.Sockets.NetworkStream(socket, ownsSocket: true); }
            catch { socket.Dispose(); throw; }
        },
    };

    // ---------------------------------------------------------------- fetching
    public async Task<NewsRefreshResultDto> RefreshAsync(CancellationToken ct)
    {
        var feeds = await db.NewsFeeds.Where(f => f.IsEnabled).ToListAsync(ct);
        var errors = new List<string>();
        var added = 0;
        var curated = await db.DictionaryEntries.AsNoTracking().Where(e => e.Source == ContentSource.Bundled && e.Sense == 1 && e.Level >= CefrLevel.A2)
            .Select(e => new { e.HeadwordKey, e.Headword, e.HindiMeaning, Example = e.Examples.OrderBy(x => x.Order).Select(x => x.English).FirstOrDefault() })
            .ToListAsync(ct);
        var dictionary = curated.GroupBy(e => e.HeadwordKey).ToDictionary(g => g.Key, g => g.First());

        foreach (var feed in feeds)
        {
            try
            {
                var items = await FetchAsync(feed.Url, ct);
                var cutoff = DateTime.UtcNow.AddDays(-VisibleDays);
                foreach (var it in items.Where(i => i.Published >= cutoff).Take(40))
                {
                    if (await db.NewsArticles.AnyAsync(a => a.Link == it.Link, ct)) continue;
                    var words = Tokens().Matches($"{it.Title} {it.Snippet}".ToLowerInvariant()).Select(m => m.Value).Distinct()
                        .Where(dictionary.ContainsKey).Take(6).Select(w => dictionary[w]).Select(d => new NewsVocabularyDto(d.Headword, d.HindiMeaning, d.Example)).ToList();
                    db.NewsArticles.Add(new NewsArticle
                    {
                        FeedId = feed.Id, Category = feed.Category, Title = Trunc(it.Title, 400), Link = it.Link, Source = feed.SourceName,
                        PublishedAt = it.Published, Snippet = it.Snippet, VocabularyJson = words.Count == 0 ? null : JsonSerializer.Serialize(words, Json),
                    });
                    added++;
                }
                feed.LastFetchedAt = DateTime.UtcNow;
                feed.LastError = null;
            }
            catch (Exception ex) when (ex is HttpRequestException or XmlException or TaskCanceledException or InvalidDataException)
            {
                feed.LastError = Trunc(ex.Message, 500);
                errors.Add($"{feed.SourceName}: {ex.Message}");
                log.LogWarning("News feed {Feed} failed: {Error}", feed.Url, ex.Message);
            }
            await db.SaveChangesAsync(ct);
        }
        await db.NewsArticles.Where(a => a.PublishedAt < DateTime.UtcNow.AddDays(-KeepDays)).ExecuteDeleteAsync(ct);
        var explained = await ExplainAsync(ct);
        return new NewsRefreshResultDto(feeds.Count, added, explained, errors);
    }

    public record FeedItem(string Title, string Link, DateTime Published, string? Snippet);

    public async Task<IReadOnlyList<FeedItem>> FetchAsync(string url, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(20));
        using var res = await http.CreateClient(HttpClientName).GetAsync(url, HttpCompletionOption.ResponseHeadersRead, cts.Token);
        res.EnsureSuccessStatusCode();
        if (res.Content.Headers.ContentLength > MaxFeedBytes) throw new InvalidDataException("feed is too large");
        await using var stream = await res.Content.ReadAsStreamAsync(cts.Token);
        using var limited = new MemoryStream();
        var buffer = new byte[81920];
        int n;
        while ((n = await stream.ReadAsync(buffer, cts.Token)) > 0)
        {
            limited.Write(buffer, 0, n);
            if (limited.Length > MaxFeedBytes) throw new InvalidDataException("feed is too large");
        }
        limited.Position = 0;
        return Parse(limited);
    }

    /// <summary>RSS 2.0 and Atom. DTDs/external entities are refused.</summary>
    public static IReadOnlyList<FeedItem> Parse(Stream xml)
    {
        var doc = new XmlDocument { XmlResolver = null };
        using (var r = XmlReader.Create(xml, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null })) doc.Load(r);
        var items = new List<FeedItem>();
        foreach (XmlNode n in doc.SelectNodes("//*[local-name()='item' or local-name()='entry']")!)
        {
            string? Child(params string[] names) => names.Select(name => n.SelectSingleNode($"*[local-name()='{name}']")).FirstOrDefault(x => x is not null)?.InnerText?.Trim();
            var title = Clean(Child("title"));
            var link = n.SelectSingleNode("*[local-name()='link']") is { } l ? (l.Attributes?["href"]?.Value ?? l.InnerText).Trim() : null;
            if (string.IsNullOrWhiteSpace(title) || link is null || !Uri.TryCreate(link, UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https")) continue;
            var dateText = Child("pubDate", "published", "updated", "date");
            var published = ParseDate(dateText) ?? DateTime.UtcNow;
            if (published > DateTime.UtcNow.AddHours(1)) published = DateTime.UtcNow;
            var snippet = Clean(Child("description", "summary", "content"));
            items.Add(new FeedItem(title, Trunc(link, 1000), published, string.IsNullOrWhiteSpace(snippet) ? null : TruncWords(snippet, SnippetChars)));
        }
        return items;
    }

    private static DateTime? ParseDate(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        // RFC 822 dates may use zone names; trim a trailing "GMT"/"UTC" that DateTimeOffset can't read in some forms.
        var t = Regex.Replace(s.Trim(), @"\s+(GMT|UTC|UT)$", " +0000");
        return DateTimeOffset.TryParse(t, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var d) ? d.UtcDateTime : null;
    }

    private static string Clean(string? html)
    {
        if (string.IsNullOrWhiteSpace(html)) return "";
        var text = WebUtility.HtmlDecode(Tags().Replace(html, " "));
        return Space().Replace(text, " ").Trim();
    }

    private static string TruncWords(string s, int max)
    {
        if (s.Length <= max) return s;
        var cut = s[..max];
        var space = cut.LastIndexOf(' ');
        return (space > max / 2 ? cut[..space] : cut) + "…";
    }

    // ---------------------------------------------------------------- AI explanations (optional)
    private static readonly object ExplainSchema = new
    {
        type = "object",
        properties = new { simpleEnglish = new { type = "string" }, hindiExplanation = new { type = "string" } },
        required = new[] { "simpleEnglish", "hindiExplanation" },
    };

    /// <summary>Writes simple-English and Hindi explanations for new headlines, using only the headline and excerpt.</summary>
    public async Task<int> ExplainAsync(CancellationToken ct)
    {
        if (!await ollama.AvailableAsync(ct)) return 0;
        var pending = await db.NewsArticles.Where(a => a.SimpleEnglish == null && a.PublishedAt >= DateTime.UtcNow.AddDays(-7)).OrderByDescending(a => a.PublishedAt).Take(ExplainPerRefresh).ToListAsync(ct);
        var done = 0;
        foreach (var a in pending)
        {
            var prompt = $"""
                You help Indian learners of English understand news headlines.
                Using ONLY the headline and excerpt below (do not add any facts, names or numbers that are not in them), write:
                - "simpleEnglish": 2–4 short sentences in simple English (A2–B1) explaining what the headline says.
                - "hindiExplanation": the same explanation in simple Hindi (Devanagari).
                If the excerpt is too short to explain, say only what the headline says.
                Headline: {a.Title}
                Excerpt: {a.Snippet ?? "(none)"}
                """;
            if (await ollama.ChatJsonAsync([new("user", prompt)], ExplainSchema, ct) is not { } r) break;
            try
            {
                a.SimpleEnglish = Trunc(r.GetProperty("simpleEnglish").GetString()?.Trim() ?? "", 2000);
                a.HindiExplanation = Trunc(r.GetProperty("hindiExplanation").GetString()?.Trim() ?? "", 3000);
                a.AiModel = ollama.Model;
                if (a.SimpleEnglish.Length == 0) { a.SimpleEnglish = null; continue; }
                done++;
            }
            catch (Exception ex) when (ex is KeyNotFoundException or InvalidOperationException) { }
        }
        await db.SaveChangesAsync(ct);
        return done;
    }

    private static string Slug(string s) => new string(s.ToLowerInvariant().Select(c => char.IsAsciiLetterOrDigit(c) ? c : '-').ToArray()).Trim('-');
    private static string Trunc(string s, int n) => s.Length > n ? s[..n] : s;
    [GeneratedRegex("<[^>]+>")] private static partial Regex Tags();
    [GeneratedRegex(@"\s+")] private static partial Regex Space();
    [GeneratedRegex(@"[a-z]+")] private static partial Regex Tokens();
}

/// <summary>Refreshes enabled feeds every few hours (off when no feed is enabled; set News:AutoRefresh=false to disable).</summary>
public class NewsRefresher(IServiceScopeFactory scopes, Microsoft.Extensions.Configuration.IConfiguration config, ILogger<NewsRefresher> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!config.GetValue("News:AutoRefresh", true)) return;
        var every = TimeSpan.FromHours(Math.Clamp(config.GetValue("News:RefreshHours", 3), 1, 48));
        try { await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken); } catch (OperationCanceledException) { return; }
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                if (await db.NewsFeeds.AnyAsync(f => f.IsEnabled, stoppingToken))
                {
                    var r = await scope.ServiceProvider.GetRequiredService<NewsService>().RefreshAsync(stoppingToken);
                    log.LogInformation("News refresh: {Added} new headlines from {Feeds} feeds", r.Added, r.Feeds);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning(ex, "News refresh failed"); }
            try { await Task.Delay(every, stoppingToken); } catch (OperationCanceledException) { return; }
        }
    }
}
