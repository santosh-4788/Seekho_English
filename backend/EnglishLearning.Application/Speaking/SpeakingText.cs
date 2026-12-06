using System.Buffers.Binary;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace EnglishLearning.Application.Speaking;

/// <summary>Word-level comparison of expected vs recognised text (pronunciation trainer). No invented scores.</summary>
public static partial class WordDiff
{
    public record Token(string Word, string Status);   // correct | missing | extra
    public record Result(IReadOnlyList<Token> Tokens, int ExpectedWords, int Matched);

    public static IReadOnlyList<string> Words(string s) =>
        WordPattern().Matches(s.ToLower(CultureInfo.InvariantCulture).Replace('’', '\'')).Select(m => m.Value.Trim('\'')).Where(w => w.Length > 0).ToList();

    /// <summary>Longest-common-subsequence alignment, emitted in reading order.</summary>
    public static Result Compare(string expected, string recognised)
    {
        var a = Words(expected).Take(200).ToArray();
        var b = Words(recognised).Take(400).ToArray();
        var dp = new int[a.Length + 1, b.Length + 1];
        for (var i = a.Length - 1; i >= 0; i--)
            for (var j = b.Length - 1; j >= 0; j--)
                dp[i, j] = a[i] == b[j] ? dp[i + 1, j + 1] + 1 : Math.Max(dp[i + 1, j], dp[i, j + 1]);
        var tokens = new List<Token>();
        int x = 0, y = 0;
        while (x < a.Length && y < b.Length)
        {
            if (a[x] == b[y]) { tokens.Add(new(a[x], "correct")); x++; y++; }
            else if (dp[x + 1, y] >= dp[x, y + 1]) tokens.Add(new(a[x++], "missing"));
            else tokens.Add(new(b[y++], "extra"));
        }
        while (x < a.Length) tokens.Add(new(a[x++], "missing"));
        while (y < b.Length) tokens.Add(new(b[y++], "extra"));
        return new Result(tokens, a.Length, dp[0, 0]);
    }

    [GeneratedRegex(@"[a-z0-9']+")] private static partial Regex WordPattern();
}

/// <summary>Reads 16 kHz, 16-bit, mono PCM WAV (what the app records) and rejects anything else.</summary>
public static class Wav
{
    public const int SampleRate = 16000;
    public const int MaxSeconds = 60;

    public static (byte[]? Pcm, string? Error) ReadPcm16kMono(ReadOnlySpan<byte> wav)
    {
        if (wav.Length < 44 || !wav[..4].SequenceEqual("RIFF"u8) || !wav[8..12].SequenceEqual("WAVE"u8)) return (null, "not a WAV file");
        var pos = 12;
        bool fmtOk = false;
        while (pos + 8 <= wav.Length)
        {
            var id = Encoding.ASCII.GetString(wav[pos..(pos + 4)]);
            var size = (int)BinaryPrimitives.ReadUInt32LittleEndian(wav[(pos + 4)..(pos + 8)]);
            var body = pos + 8;
            if (size < 0 || body + Math.Min(size, wav.Length - body) > wav.Length) return (null, "corrupt WAV");
            if (id == "fmt ")
            {
                if (size < 16) return (null, "corrupt WAV");
                var format = BinaryPrimitives.ReadUInt16LittleEndian(wav[body..]);
                var channels = BinaryPrimitives.ReadUInt16LittleEndian(wav[(body + 2)..]);
                var rate = BinaryPrimitives.ReadUInt32LittleEndian(wav[(body + 4)..]);
                var bits = BinaryPrimitives.ReadUInt16LittleEndian(wav[(body + 14)..]);
                if (format != 1 || channels != 1 || rate != SampleRate || bits != 16) return (null, "audio must be 16 kHz, 16-bit, mono PCM");
                fmtOk = true;
            }
            else if (id == "data")
            {
                if (!fmtOk) return (null, "corrupt WAV");
                var len = Math.Min(size, wav.Length - body) & ~1;
                if (len > SampleRate * 2 * MaxSeconds) return (null, $"recording is longer than {MaxSeconds} seconds");
                return (wav.Slice(body, len).ToArray(), null);
            }
            pos = body + size + (size & 1);
        }
        return (null, "no audio data");
    }

    public static double Seconds(int pcmBytes) => pcmBytes / (double)(SampleRate * 2);
}

/// <summary>Fluency indicators that can be measured from a transcript.</summary>
public static partial class Fluency
{
    private static readonly HashSet<string> Fillers = ["um", "uh", "umm", "uhh", "er", "erm", "hmm", "ah"];
    private static readonly string[] FillerPhrases = ["you know", "i mean", "basically", "actually"];

    public static int FillerCount(string text)
    {
        var lower = text.ToLowerInvariant();
        var words = WordDiff.Words(lower);
        return words.Count(Fillers.Contains) + FillerPhrases.Sum(p => Regex.Matches(lower, $@"\b{p}\b").Count);
    }

    /// <summary>Formats a raw speech transcript ("i am go to office") for grammar checking.</summary>
    public static string TidyTranscript(string text)
    {
        var t = Space().Replace(text.Trim(), " ");
        if (t.Length == 0) return t;
        t = LoneI().Replace(t, "I");
        t = char.ToUpperInvariant(t[0]) + t[1..];
        if (!".?!".Contains(t[^1])) t += ".";
        return t;
    }

    [GeneratedRegex(@"\s+")] private static partial Regex Space();
    [GeneratedRegex(@"\bi\b")] private static partial Regex LoneI();
}
