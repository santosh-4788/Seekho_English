using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using EnglishLearning.Application;
using EnglishLearning.Application.Speaking;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace EnglishLearning.Infrastructure.Speaking;

/// <summary>
/// Optional self-hosted speech/AI services. Every URL comes from server configuration only (never from a request).
/// Leave a URL empty to switch that service off; the app then uses its built-in fallback.
/// </summary>
public class SpeechOptions
{
    public const string Section = "Speech";
    public OllamaOptions Ollama { get; set; } = new();
    public LanguageToolOptions LanguageTool { get; set; } = new();
    public VoskOptions Vosk { get; set; } = new();
    public PiperOptions Piper { get; set; } = new();
    /// <summary>Allow adults to opt in to the browser's own speech recognition (which may send audio to the browser vendor).</summary>
    public bool AllowBrowserRecognition { get; set; } = true;

    public class OllamaOptions { public string? BaseUrl { get; set; } public string Model { get; set; } = "qwen2.5:7b-instruct"; public int TimeoutSeconds { get; set; } = 120; }
    public class LanguageToolOptions { public string? BaseUrl { get; set; } public string Language { get; set; } = "en-GB"; }
    public class VoskOptions { public string? Url { get; set; } public int TimeoutSeconds { get; set; } = 60; }
    public class PiperOptions { public string? BaseUrl { get; set; } public string? Voice { get; set; } public string CachePath { get; set; } = "App_Data/tts-cache"; public int MaxCachedFiles { get; set; } = 2000; }
}

public class SpeechUnavailableException(string message) : Exception(message);

// =========================================================================================================
// Ollama — local language model for the tutor (https://ollama.com, MIT)
// =========================================================================================================
public class OllamaClient(IHttpClientFactory http, IOptions<SpeechOptions> options, IMemoryCache cache, ILogger<OllamaClient> log)
{
    public const string HttpClientName = "ollama";
    private SpeechOptions.OllamaOptions O => options.Value.Ollama;
    public string Model => O.Model;
    public bool Configured => !string.IsNullOrWhiteSpace(O.BaseUrl);

    /// <summary>True when the server answers and the configured model is installed (cached for a minute).</summary>
    public async Task<bool> AvailableAsync(CancellationToken ct) => Configured && await cache.GetOrCreateAsync("speech:ollama", async e =>
    {
        e.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(60);
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(3));
            var tags = await http.CreateClient(HttpClientName).GetFromJsonAsync<JsonElement>(new Uri(new Uri(O.BaseUrl!), "/api/tags"), cts.Token);
            var installed = tags.GetProperty("models").EnumerateArray().Select(m => m.GetProperty("name").GetString() ?? "").ToList();
            var ok = installed.Any(n => n == O.Model || n == O.Model + ":latest" || n.StartsWith(O.Model + ":", StringComparison.Ordinal));
            if (!ok) log.LogWarning("Ollama is running but model {Model} is not installed (run: ollama pull {Model}).", O.Model, O.Model);
            return ok;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return false;
        }
    });

    public record Message(string Role, string Content);

    /// <summary>Chat completion constrained to a JSON schema (Ollama structured outputs). Returns null on any failure.</summary>
    public async Task<JsonElement?> ChatJsonAsync(IReadOnlyList<Message> messages, object schema, CancellationToken ct)
    {
        if (!Configured) return null;
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(O.TimeoutSeconds));
            var body = new
            {
                model = O.Model, stream = false, format = schema, keep_alive = "15m",
                options = new { temperature = 0.4, num_ctx = 4096 },
                messages = messages.Select(m => new { role = m.Role, content = m.Content }),
            };
            using var res = await http.CreateClient(HttpClientName).PostAsJsonAsync(new Uri(new Uri(O.BaseUrl!), "/api/chat"), body, cts.Token);
            if (!res.IsSuccessStatusCode) { log.LogWarning("Ollama returned {Status}", res.StatusCode); return null; }
            var json = await res.Content.ReadFromJsonAsync<JsonElement>(cts.Token);
            var content = json.GetProperty("message").GetProperty("content").GetString();
            return string.IsNullOrWhiteSpace(content) ? null : JsonSerializer.Deserialize<JsonElement>(content);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
        {
            log.LogWarning(ex, "Ollama request failed");
            cache.Remove("speech:ollama");
            return null;
        }
    }
}

// =========================================================================================================
// Grammar: LanguageTool (self-hosted, LGPL) or the built-in rules
// =========================================================================================================
public class GrammarService(IHttpClientFactory http, IOptions<SpeechOptions> options, IMemoryCache cache, ILogger<GrammarService> log)
{
    public const string HttpClientName = "languagetool";
    private SpeechOptions.LanguageToolOptions O => options.Value.LanguageTool;

    public async Task<bool> LanguageToolAvailableAsync(CancellationToken ct) => !string.IsNullOrWhiteSpace(O.BaseUrl) && await cache.GetOrCreateAsync("speech:lt", async e =>
    {
        e.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(60);
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(3));
            using var res = await http.CreateClient(HttpClientName).GetAsync(new Uri(new Uri(O.BaseUrl!), "/v2/languages"), cts.Token);
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { return false; }
    });

    /// <summary>Checks text with LanguageTool when available, otherwise with the built-in rules.</summary>
    public async Task<GrammarCheckDto> CheckAsync(string text, bool fromSpeech, CancellationToken ct)
    {
        // Speech transcripts have no capitals or punctuation; tidy them so the checker looks at grammar, not typing.
        var input = fromSpeech ? Fluency.TidyTranscript(text) : text.Trim();
        if (input.Length == 0) return new GrammarCheckDto("basic", [], input);
        if (await LanguageToolAvailableAsync(ct))
        {
            try
            {
                var form = new Dictionary<string, string> { ["text"] = input, ["language"] = O.Language };
                if (fromSpeech) form["disabledCategories"] = "CASING,TYPOGRAPHY,PUNCTUATION";
                using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                cts.CancelAfter(TimeSpan.FromSeconds(10));
                using var res = await http.CreateClient(HttpClientName).PostAsync(new Uri(new Uri(O.BaseUrl!), "/v2/check"), new FormUrlEncodedContent(form), cts.Token);
                res.EnsureSuccessStatusCode();
                var json = await res.Content.ReadFromJsonAsync<JsonElement>(cts.Token);
                var issues = json.GetProperty("matches").EnumerateArray().Select(m => new GrammarIssue(
                    m.GetProperty("offset").GetInt32(), m.GetProperty("length").GetInt32(), m.GetProperty("message").GetString() ?? "",
                    null, m.GetProperty("replacements").EnumerateArray().Select(r => r.GetProperty("value").GetString() ?? "").Take(3).ToList(),
                    m.TryGetProperty("rule", out var rule) && rule.TryGetProperty("category", out var cat) ? cat.GetProperty("id").GetString() ?? "" : "",
                    rule.ValueKind == JsonValueKind.Object ? rule.GetProperty("id").GetString() ?? "" : "")).ToList();
                // Add the Hindi explanation from the built-in rules where they found the same mistake.
                var basic = BasicGrammar.Check(input);
                issues = issues.Select(i => basic.FirstOrDefault(b => b.Offset < i.Offset + i.Length && i.Offset < b.Offset + b.Length) is { } b ? i with { MessageHindi = b.MessageHindi } : i).ToList();
                return new GrammarCheckDto("languagetool", issues, BasicGrammar.Apply(input, issues));
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
            {
                log.LogWarning(ex, "LanguageTool failed; using the built-in rules");
                cache.Remove("speech:lt");
            }
        }
        var found = BasicGrammar.Check(input);
        return new GrammarCheckDto("basic", found, BasicGrammar.Apply(input, found));
    }
}

// =========================================================================================================
// Vosk — offline speech recognition on this server (vosk-server WebSocket protocol, Apache-2.0)
// =========================================================================================================
public class VoskClient(IOptions<SpeechOptions> options, IMemoryCache cache, ILogger<VoskClient> log)
{
    private SpeechOptions.VoskOptions O => options.Value.Vosk;
    public bool Configured => !string.IsNullOrWhiteSpace(O.Url);

    public async Task<bool> AvailableAsync(CancellationToken ct) => Configured && await cache.GetOrCreateAsync("speech:vosk", async e =>
    {
        e.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(60);
        try
        {
            using var ws = new ClientWebSocket();
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(3));
            await ws.ConnectAsync(new Uri(O.Url!), cts.Token);
            await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "probe", cts.Token);
            return true;
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or UriFormatException) { return false; }
    });

    /// <summary>Streams 16 kHz mono PCM to vosk-server and collects the final results. Audio is never stored.</summary>
    public async Task<TranscriptionDto> TranscribeAsync(byte[] pcm, CancellationToken ct)
    {
        if (!Configured) throw new SpeechUnavailableException("Speech recognition is not set up on this server.");
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(O.TimeoutSeconds));
        using var ws = new ClientWebSocket();
        try
        {
            await ws.ConnectAsync(new Uri(O.Url!), cts.Token);
            await SendTextAsync(ws, "{\"config\":{\"sample_rate\":16000,\"words\":1}}", cts.Token);
            var texts = new List<string>();
            var words = new List<RecognisedWordDto>();
            // vosk-server answers every message with exactly one result (partial or final); EOF gets the final one.
            for (var i = 0; i < pcm.Length; i += 8000)
            {
                await ws.SendAsync(pcm.AsMemory(i, Math.Min(8000, pcm.Length - i)), WebSocketMessageType.Binary, true, cts.Token);
                Collect(await ReceiveAsync(ws, cts.Token), texts, words);
            }
            await SendTextAsync(ws, "{\"eof\" : 1}", cts.Token);   // the server matches this exact text
            Collect(await ReceiveAsync(ws, cts.Token), texts, words);
            if (ws.State == WebSocketState.Open) await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "done", CancellationToken.None);
            return new TranscriptionDto(string.Join(" ", texts.Where(t => t.Length > 0)), words, Wav.Seconds(pcm.Length), "vosk");
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or JsonException)
        {
            log.LogWarning(ex, "Vosk transcription failed");
            cache.Remove("speech:vosk");
            throw new SpeechUnavailableException("The speech recogniser did not respond. Please try again, or type your answer.");
        }
    }

    private static Task SendTextAsync(ClientWebSocket ws, string text, CancellationToken ct) =>
        ws.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(text)), WebSocketMessageType.Text, true, ct);

    private static async Task<JsonElement?> ReceiveAsync(ClientWebSocket ws, CancellationToken ct)
    {
        var buffer = new byte[16 * 1024];
        using var ms = new MemoryStream();
        while (true)
        {
            var r = await ws.ReceiveAsync(buffer, ct);
            if (r.MessageType == WebSocketMessageType.Close) return null;
            ms.Write(buffer, 0, r.Count);
            if (r.EndOfMessage) return JsonSerializer.Deserialize<JsonElement>(ms.ToArray());
        }
    }

    /// <summary>Keeps final results ("text" + word list); partial results are ignored.</summary>
    private static void Collect(JsonElement? message, List<string> texts, List<RecognisedWordDto> words)
    {
        if (message is not { } msg || !msg.TryGetProperty("text", out var text)) return;
        texts.Add(text.GetString() ?? "");
        if (msg.TryGetProperty("result", out var result))
            foreach (var w in result.EnumerateArray())
                words.Add(new RecognisedWordDto(w.GetProperty("word").GetString() ?? "", w.TryGetProperty("conf", out var c) ? c.GetDouble() : 1,
                    w.TryGetProperty("start", out var s) ? s.GetDouble() : 0, w.TryGetProperty("end", out var e) ? e.GetDouble() : 0));
    }
}

// =========================================================================================================
// Piper — natural text-to-speech on this server (piper1-gpl HTTP server, GPL-3.0)
// =========================================================================================================
public class PiperClient(IHttpClientFactory http, IOptions<SpeechOptions> options, IMemoryCache cache, ILogger<PiperClient> log, Microsoft.Extensions.Hosting.IHostEnvironment env)
{
    public const string HttpClientName = "piper";
    public const int MaxChars = 600;
    private SpeechOptions.PiperOptions O => options.Value.Piper;
    public bool Configured => !string.IsNullOrWhiteSpace(O.BaseUrl);

    public async Task<bool> AvailableAsync(CancellationToken ct) => Configured && await cache.GetOrCreateAsync("speech:piper", async e =>
    {
        e.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(60);
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(3));
            using var res = await http.CreateClient(HttpClientName).GetAsync(new Uri(O.BaseUrl!), cts.Token);
            return true;   // any HTTP answer means the server is up (GET / may be 405)
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { return false; }
    });

    /// <summary>WAV for the text; cached on disk by content hash so repeated lines cost nothing.</summary>
    public async Task<byte[]> SynthesizeAsync(string text, CancellationToken ct)
    {
        if (!Configured) throw new SpeechUnavailableException("Server voices are not set up; the browser voice is used instead.");
        text = text.Trim();
        var dir = Path.GetFullPath(Path.IsPathRooted(O.CachePath) ? O.CachePath : Path.Combine(env.ContentRootPath, O.CachePath));
        Directory.CreateDirectory(dir);
        var file = Path.Combine(dir, Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{O.Voice}|{text}")))[..32] + ".wav");
        if (File.Exists(file)) return await File.ReadAllBytesAsync(file, ct);
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(60));
            object body = string.IsNullOrWhiteSpace(O.Voice) ? new { text } : new { text, voice = O.Voice };
            using var res = await http.CreateClient(HttpClientName).PostAsJsonAsync(new Uri(O.BaseUrl!), body, cts.Token);
            res.EnsureSuccessStatusCode();
            var wav = await res.Content.ReadAsByteArrayAsync(cts.Token);
            if (wav.Length < 44 || !wav.AsSpan(0, 4).SequenceEqual("RIFF"u8)) throw new HttpRequestException("Piper did not return WAV audio");
            await File.WriteAllBytesAsync(file, wav, ct);
            Trim(dir);
            return wav;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            log.LogWarning(ex, "Piper synthesis failed");
            cache.Remove("speech:piper");
            throw new SpeechUnavailableException("The server voice is not responding; using the browser voice.");
        }
    }

    private void Trim(string dir)
    {
        var files = new DirectoryInfo(dir).GetFiles("*.wav");
        if (files.Length <= O.MaxCachedFiles) return;
        foreach (var f in files.OrderBy(f => f.LastAccessTimeUtc).Take(files.Length - O.MaxCachedFiles)) try { f.Delete(); } catch (IOException) { }
    }
}

public class SpeechCapabilities(OllamaClient ollama, GrammarService grammar, VoskClient vosk, PiperClient piper, IOptions<SpeechOptions> options)
{
    public async Task<SpeechCapabilitiesDto> GetAsync(bool isChild, CancellationToken ct)
    {
        var ai = ollama.AvailableAsync(ct);
        var lt = grammar.LanguageToolAvailableAsync(ct);
        var stt = vosk.AvailableAsync(ct);
        var tts = piper.AvailableAsync(ct);
        await Task.WhenAll(ai, lt, stt, tts);
        // Children never get the browser recogniser (it may send audio to the browser vendor's servers).
        return new SpeechCapabilitiesDto(ai.Result, ai.Result ? ollama.Model : null, lt.Result ? "languagetool" : "basic",
            stt.Result, tts.Result, options.Value.AllowBrowserRecognition && !isChild);
    }
}
