using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Xml;
using EnglishLearning.Application;
using EnglishLearning.Application.Practice;
using EnglishLearning.Domain.Entities;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Content;
using EnglishLearning.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace EnglishLearning.Infrastructure.Practice;

/// <summary>Admin question import (CSV or Excel .xlsx, same columns) and CSV export.</summary>
public class QuestionImporter(AppDbContext db)
{
    public static readonly string[] Columns =
        ["key", "type", "topic", "level", "difficulty", "prompt", "prompt_hindi", "options", "answer", "accept", "pairs", "segments", "mistake", "checklist", "min_words", "explanation", "explanation_hindi"];
    public const int MaxRows = 5000;

    public async Task<ImportResultDto> ImportAsync(string fileName, Stream data, Guid byUserId, CancellationToken ct)
    {
        List<List<string>> rows;
        try
        {
            rows = fileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase) ? Xlsx.ReadFirstSheet(data)
                : Csv.Parse(await new StreamReader(data, Encoding.UTF8, true).ReadToEndAsync(ct));
        }
        catch (Exception ex) when (ex is InvalidDataException or XmlException or KeyNotFoundException)
        {
            return new ImportResultDto("questions", fileName, 0, 0, [$"The file could not be read: {ex.Message}"]);
        }
        if (rows.Count < 2) return new ImportResultDto("questions", fileName, 0, 0, ["The file needs a header row and at least one question."]);
        if (rows.Count - 1 > MaxRows) return new ImportResultDto("questions", fileName, 0, 0, [$"At most {MaxRows} questions per file."]);
        var header = rows[0].Select(h => h.Trim().ToLowerInvariant().Replace(' ', '_')).ToList();
        foreach (var required in new[] { "type", "topic", "level", "prompt", "answer" })
            if (!header.Contains(required)) return new ImportResultDto("questions", fileName, 0, 0, [$"Missing column '{required}'. Download the template for the expected columns."]);

        var grammar = (await db.GrammarTopics.AsNoTracking().Select(g => g.Slug).ToListAsync(ct)).ToHashSet();
        var lessons = (await db.Lessons.AsNoTracking().Select(l => l.Slug).ToListAsync(ct)).ToHashSet();
        bool TopicExists(string t) => (t.StartsWith("grammar/") && grammar.Contains(t[8..])) || (t.StartsWith("lesson/") && lessons.Contains(t[7..]));
        var bundled = (await db.PracticeQuestions.AsNoTracking().Where(q => q.Source == ContentSource.Bundled).Select(q => q.Key).ToListAsync(ct)).ToHashSet();
        var existing = await db.PracticeQuestions.Include(q => q.Options).Where(q => q.Source != ContentSource.Bundled).ToDictionaryAsync(q => q.Key, ct);
        var nextAuto = existing.Count + 1;

        var problems = new List<string>();
        var valid = new List<QuestionItem>();
        var seen = new HashSet<string>();
        for (var i = 1; i < rows.Count; i++)
        {
            var r = rows[i];
            if (r.All(string.IsNullOrWhiteSpace)) continue;
            string? Get(string c) { var idx = header.IndexOf(c); return idx >= 0 && idx < r.Count && !string.IsNullOrWhiteSpace(r[idx]) ? r[idx].Trim() : null; }
            var (item, err) = ParseRow(Get, () => { while (existing.ContainsKey($"adm-{nextAuto:00000}") || seen.Contains($"adm-{nextAuto:00000}")) nextAuto++; return $"adm-{nextAuto++:00000}"; });
            if (item is null) { problems.Add($"row {i + 1}: {err}"); continue; }
            var errs = QuestionValidator.Validate(item, TopicExists);
            if (bundled.Contains(item.Key)) errs.Add($"key '{item.Key}' belongs to built-in content");
            if (!seen.Add(item.Key)) errs.Add($"key '{item.Key}' appears twice in this file");
            if (errs.Count > 0) { problems.Add($"row {i + 1}: {string.Join("; ", errs)}"); continue; }
            valid.Add(item);
        }
        if (problems.Count > 0)   // all-or-nothing, so a half-imported file never needs cleaning up
            return new ImportResultDto("questions", fileName, 0, 0, problems.Take(100).Prepend($"Nothing was imported: {problems.Count} row(s) need fixing.").ToList());

        int added = 0, updated = 0;
        foreach (var q in valid)
        {
            if (!existing.TryGetValue(q.Key, out var row)) { row = new PracticeQuestion { Key = q.Key }; db.PracticeQuestions.Add(row); added++; }
            else updated++;
            QuestionBank.Apply(row, q, ContentSource.Admin, null);
        }
        db.ContentImports.Add(new ContentImport { Kind = "questions", Name = fileName.Length > 200 ? fileName[..200] : fileName, Added = added, Updated = updated, ByUserId = byUserId });
        await db.SaveChangesAsync(ct);
        return new ImportResultDto("questions", fileName, added, updated, []);
    }

    private static (QuestionItem?, string?) ParseRow(Func<string, string?> get, Func<string> newKey)
    {
        if (!Enum.TryParse<QuestionType>(get("type"), true, out var type)) return (null, $"type '{get("type")}' is not valid ({string.Join(", ", Enum.GetNames<QuestionType>())})");
        if (!Enum.TryParse<CefrLevel>(get("level"), true, out var level)) return (null, "level must be PreA1, A1, A2, B1, B2, C1 or C2");
        var difficulty = Enum.TryParse<Difficulty>(get("difficulty") ?? "medium", true, out var d) ? d : Difficulty.Medium;
        static List<string>? List(string? s) => s is null ? null : s.Split('|', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).ToList();
        var options = List(get("options"));
        var answer = get("answer") ?? "";
        if (type == QuestionType.Mcq && options is not null)
        {
            // Answer may be a letter (A–E), a 1-based number, or the exact option text.
            if (answer.Length == 1 && char.IsAsciiLetter(answer[0])) answer = (char.ToUpperInvariant(answer[0]) - 'A').ToString();
            else if (int.TryParse(answer, out var n)) answer = (n - 1).ToString();
            else if (options.FindIndex(o => o.Equals(answer, StringComparison.OrdinalIgnoreCase)) is var idx and >= 0) answer = idx.ToString();
        }
        if (type == QuestionType.TrueFalse) answer = answer.ToLowerInvariant();
        var pairs = List(get("pairs"))?.Select(p => p.Split('=', 2, StringSplitOptions.TrimEntries)).ToList();
        var mistake = int.TryParse(get("mistake"), out var m) ? m - 1 : (int?)null;   // 1-based in the sheet
        return (new QuestionItem(
            get("key")?.ToLowerInvariant() ?? newKey(), type, get("topic"), level, difficulty, get("prompt") ?? "", get("prompt_hindi"),
            JsonSerializer.SerializeToElement(answer), options, List(get("accept")), pairs, List(get("segments")), mistake,
            List(get("checklist")), int.TryParse(get("min_words"), out var mw) ? mw : null, get("explanation"), get("explanation_hindi")), null);
    }

    public async Task<string> ExportCsvAsync(bool includeBuiltIn, CancellationToken ct)
    {
        var q = db.PracticeQuestions.AsNoTracking().Include(x => x.Options).Where(x => x.PassageId == null);
        if (!includeBuiltIn) q = q.Where(x => x.Source != ContentSource.Bundled);
        var rows = await q.OrderBy(x => x.Key).ToListAsync(ct);
        var sb = new StringBuilder("﻿").AppendLine(string.Join(",", Columns));
        foreach (var x in rows)
        {
            var dto = QuestionBank.ToDto(x, null);
            var answer = x.Type == QuestionType.Mcq && int.TryParse(x.Answer, out var a) ? ((char)('A' + a)).ToString() : x.Answer;
            sb.AppendLine(string.Join(",", new[]
            {
                x.Key, x.Type.ToString(), x.TopicKey, x.Level.ToString(), x.Difficulty.ToString(), x.Prompt, x.PromptHindi,
                string.Join("|", dto.Options), answer, string.Join("|", dto.Accept), string.Join("|", dto.Pairs.Select(p => $"{p[0]}={p[1]}")),
                string.Join("|", dto.Segments), dto.Mistake is { } mi ? (mi + 1).ToString() : "", string.Join("|", dto.Checklist),
                dto.MinWords?.ToString(), x.Explanation, x.ExplanationHindi,
            }.Select(Esc)));
        }
        return sb.ToString();
    }

    public static string Template()
    {
        var sb = new StringBuilder("﻿").AppendLine(string.Join(",", Columns));
        string[][] examples =
        [
            ["", "Mcq", "grammar/articles", "A1", "Easy", "I saw ___ elephant at the zoo.", "", "a|an|the|no article", "B", "", "", "", "", "", "", "Elephant starts with a vowel sound, so 'an'.", "elephant स्वर ध्वनि से शुरू होता है, इसलिए an।"],
            ["", "TrueFalse", "vocabulary", "A2", "Easy", "'Cheap' is the opposite of 'expensive'.", "", "", "true", "", "", "", "", "", "", "Cheap = कम दाम; expensive = महँगा.", ""],
            ["", "FillBlank", "grammar/present-tenses", "A1", "Medium", "She ___ to office by bus. (go)", "", "", "goes", "", "", "", "", "", "", "He/she/it takes -es with go.", ""],
            ["", "Match", "vocabulary", "A1", "Easy", "Match the opposites.", "", "", "-", "", "hot=cold|big=small|early=late", "", "", "", "", "", ""],
            ["", "Rearrange", "sentence-formation", "A2", "Medium", "Put the words in order.", "", "", "Where do you live?", "", "", "", "", "", "", "", ""],
            ["", "Correction", "grammar/subject-verb-agreement", "B1", "Medium", "He don't like tea.", "", "", "He doesn't like tea.", "He does not like tea.", "", "", "", "", "", "He/she/it takes does.", ""],
            ["", "FindMistake", "grammar/subject-verb-agreement", "A2", "Medium", "Find the mistake.", "", "", "doesn't", "", "", "She|don't|like|coffee.", "2", "", "", "With she/he/it we use doesn't.", ""],
            ["", "TranslateHiEn", "translation", "A1", "Easy", "मुझे चाय पसंद है।", "", "", "I like tea.", "I love tea.", "", "", "", "", "", "पसंद = like.", ""],
            ["", "TranslateEnHi", "translation", "A1", "Easy", "Please sit down.", "", "", "कृपया बैठिए।", "", "", "", "", "", "", "Self-checked.", ""],
            ["", "QuestionAnswer", "conversation", "A2", "Easy", "What do you do on Sundays?", "", "", "On Sundays I usually relax with my family.", "", "", "", "", "Present simple|Two details", "", "", ""],
            ["", "Dictation", "listening", "A2", "Medium", "Listen and type the sentence.", "", "", "The bus is late today.", "", "", "", "", "", "", "", ""],
            ["", "Writing", "writing", "B1", "Medium", "Write a leave request to your manager (60–80 words).", "", "", "Dear Ma'am, …", "", "", "", "", "Greeting|Reason|Dates|Polite closing", "60", "", ""],
            ["", "Speaking", "speaking", "A2", "Medium", "Talk for one minute about your family.", "", "", "There are four people in my family…", "", "", "", "", "Who they are|What they do|One detail", "", "", ""],
        ];
        foreach (var e in examples) sb.AppendLine(string.Join(",", e.Select(Esc)));
        return sb.ToString();
    }

    private static string Esc(string? s) => s is null ? "" : s.IndexOfAny([',', '"', '\n', '\r']) >= 0 ? $"\"{s.Replace("\"", "\"\"")}\"" : s;
}

/// <summary>
/// Minimal reader for the first worksheet of an .xlsx file (shared and inline strings, numbers), so admins can use
/// Excel without adding a third-party library. External entities/DTDs are refused.
/// </summary>
public static class Xlsx
{
    private const string Ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static readonly XmlReaderSettings Safe = new() { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null };

    public static List<List<string>> ReadFirstSheet(Stream xlsx)
    {
        using var zip = new ZipArchive(xlsx, ZipArchiveMode.Read);
        var shared = new List<string>();
        if (zip.GetEntry("xl/sharedStrings.xml") is { } ss)
        {
            var doc = Load(ss);
            foreach (XmlNode si in doc.GetElementsByTagName("si", Ns)) shared.Add(string.Concat(si.SelectNodes(".//*[local-name()='t']")!.Cast<XmlNode>().Select(t => t.InnerText)));
        }
        var sheet = zip.GetEntry("xl/worksheets/sheet1.xml") ?? zip.Entries.FirstOrDefault(e => e.FullName.StartsWith("xl/worksheets/sheet", StringComparison.Ordinal))
            ?? throw new InvalidDataException("no worksheet found");
        var rows = new List<List<string>>();
        foreach (XmlNode row in Load(sheet).GetElementsByTagName("row", Ns))
        {
            var cells = new List<string>();
            foreach (XmlNode c in row.ChildNodes)
            {
                if (c.LocalName != "c") continue;
                var col = ColumnIndex(c.Attributes?["r"]?.Value);
                while (cells.Count < col) cells.Add("");
                var t = c.Attributes?["t"]?.Value;
                var v = c.SelectSingleNode("*[local-name()='v']")?.InnerText ?? "";
                cells.Add(t switch
                {
                    "s" => int.TryParse(v, out var i) && i < shared.Count ? shared[i] : "",
                    "inlineStr" => string.Concat(c.SelectNodes(".//*[local-name()='t']")!.Cast<XmlNode>().Select(x => x.InnerText)),
                    _ => v,
                });
            }
            rows.Add(cells);
        }
        return rows;
    }

    private const long MaxXmlBytes = 50L * 1024 * 1024;

    /// <summary>Reads one XML part, refusing anything that inflates past 50 MB (a "zip bomb" upload).</summary>
    private static XmlDocument Load(ZipArchiveEntry e)
    {
        if (e.Length > MaxXmlBytes) throw new InvalidDataException("the spreadsheet is too large");
        var buffer = new MemoryStream();
        using (var z = e.Open())
        {
            var chunk = new byte[81920];
            int n;
            while ((n = z.Read(chunk, 0, chunk.Length)) > 0)
            {
                if (buffer.Length + n > MaxXmlBytes) throw new InvalidDataException("the spreadsheet is too large");
                buffer.Write(chunk, 0, n);
            }
        }
        buffer.Position = 0;
        using var s = buffer;
        using var r = XmlReader.Create(s, Safe);
        var doc = new XmlDocument { XmlResolver = null };
        doc.Load(r);
        return doc;
    }

    private static int ColumnIndex(string? cellRef)
    {
        if (string.IsNullOrEmpty(cellRef)) return 0;
        var n = 0;
        foreach (var ch in cellRef.TakeWhile(char.IsAsciiLetter)) n = n * 26 + (char.ToUpperInvariant(ch) - 'A' + 1);
        return Math.Max(0, n - 1);
    }
}
