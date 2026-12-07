using System.Text.RegularExpressions;

namespace EnglishLearning.Application.Speaking;

public record GrammarIssue(int Offset, int Length, string Message, string? MessageHindi, IReadOnlyList<string> Replacements, string Category, string RuleId);

/// <summary>
/// Built-in grammar checker used when LanguageTool is not installed. It only knows a fixed list of very common
/// mistakes made by Hindi speakers, and says so in the app; it is deliberately conservative (few false alarms).
/// </summary>
public static partial class BasicGrammar
{
    private sealed record Rule(string Id, Regex Pattern, Func<Match, string> Fix, string Message, string Hindi, string Category = "GRAMMAR");

    private static readonly Dictionary<string, string> Ing = new(StringComparer.OrdinalIgnoreCase)
    {
        ["go"] = "going", ["come"] = "coming", ["eat"] = "eating", ["work"] = "working", ["play"] = "playing", ["read"] = "reading",
        ["write"] = "writing", ["do"] = "doing", ["make"] = "making", ["take"] = "taking", ["study"] = "studying", ["live"] = "living",
        ["watch"] = "watching", ["run"] = "running", ["sleep"] = "sleeping", ["sit"] = "sitting", ["wait"] = "waiting", ["talk"] = "talking",
        ["speak"] = "speaking", ["learn"] = "learning", ["teach"] = "teaching", ["drive"] = "driving", ["cook"] = "cooking", ["help"] = "helping",
        ["try"] = "trying", ["leave"] = "leaving", ["walk"] = "walking", ["sing"] = "singing", ["dance"] = "dancing", ["call"] = "calling",
        ["visit"] = "visiting", ["travel"] = "travelling", ["buy"] = "buying", ["send"] = "sending", ["look"] = "looking", ["think"] = "thinking",
    };
    private static readonly Dictionary<string, string> ThirdPerson = new(StringComparer.OrdinalIgnoreCase)
    {
        ["go"] = "goes", ["do"] = "does", ["have"] = "has", ["want"] = "wants", ["like"] = "likes", ["need"] = "needs", ["know"] = "knows",
        ["work"] = "works", ["live"] = "lives", ["come"] = "comes", ["play"] = "plays", ["eat"] = "eats", ["watch"] = "watches",
        ["study"] = "studies", ["teach"] = "teaches", ["say"] = "says", ["make"] = "makes", ["take"] = "takes", ["get"] = "gets", ["think"] = "thinks",
    };
    private static readonly Dictionary<string, string> PastToBase = new(StringComparer.OrdinalIgnoreCase)
    {
        ["went"] = "go", ["ate"] = "eat", ["came"] = "come", ["saw"] = "see", ["wrote"] = "write", ["took"] = "take", ["gave"] = "give",
        ["made"] = "make", ["bought"] = "buy", ["told"] = "tell", ["said"] = "say", ["got"] = "get", ["did"] = "do", ["had"] = "have",
        ["knew"] = "know", ["thought"] = "think", ["brought"] = "bring", ["sent"] = "send", ["left"] = "leave", ["met"] = "meet",
    };
    private static readonly Dictionary<string, string> PastOf = new(StringComparer.OrdinalIgnoreCase)
    {
        ["go"] = "went", ["goes"] = "went", ["come"] = "came", ["comes"] = "came", ["eat"] = "ate", ["eats"] = "ate", ["see"] = "saw", ["sees"] = "saw",
        ["buy"] = "bought", ["buys"] = "bought", ["meet"] = "met", ["meets"] = "met", ["have"] = "had", ["has"] = "had", ["do"] = "did", ["does"] = "did",
        ["make"] = "made", ["makes"] = "made", ["take"] = "took", ["takes"] = "took", ["get"] = "got", ["gets"] = "got", ["write"] = "wrote", ["writes"] = "wrote",
        ["tell"] = "told", ["tells"] = "told", ["give"] = "gave", ["gives"] = "gave", ["leave"] = "left", ["leaves"] = "left", ["play"] = "played", ["plays"] = "played",
        ["watch"] = "watched", ["watches"] = "watched", ["visit"] = "visited", ["visits"] = "visited", ["call"] = "called", ["calls"] = "called",
        ["work"] = "worked", ["works"] = "worked", ["study"] = "studied", ["studies"] = "studied",
    };
    private static readonly Dictionary<string, string> Uncountable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["informations"] = "information", ["advices"] = "advice", ["furnitures"] = "furniture", ["luggages"] = "luggage",
        ["equipments"] = "equipment", ["knowledges"] = "knowledge", ["feedbacks"] = "feedback", ["homeworks"] = "homework", ["sceneries"] = "scenery",
    };
    private static readonly Dictionary<string, string> Comparative = new(StringComparer.OrdinalIgnoreCase)
    {
        ["better"] = "better", ["easier"] = "easier", ["bigger"] = "bigger", ["smaller"] = "smaller", ["faster"] = "faster",
        ["cheaper"] = "cheaper", ["happier"] = "happier", ["worse"] = "worse", ["older"] = "older", ["younger"] = "younger",
    };

    private static string Keep(Match m, string original, string replacement) =>
        char.IsUpper(original[0]) ? char.ToUpperInvariant(replacement[0]) + replacement[1..] : replacement;

    private static readonly Rule[] Rules =
    [
        new("BE_BASE_VERB", BeBase(), m => $"{m.Groups[1].Value} {m.Groups[2].Value} {Ing[m.Groups[3].Value]}",
            "After am/is/are, use the -ing form (I am going) — or drop am/is/are for a habit (I go).",
            "am/is/are के बाद क्रिया में -ing लगाइए (I am going); रोज़ की आदत के लिए am/is/are हटा दीजिए (I go)।"),
        new("DONT_3RD", DontThird(), m => $"{m.Groups[1].Value} {(m.Groups[2].Value.Equals("don't", StringComparison.OrdinalIgnoreCase) ? "doesn't" : "does not")}",
            "With he, she and it use doesn't (does not).", "he, she, it के साथ doesn't (does not) आता है, don't नहीं।"),
        new("PAST_TIME_BASE", PastTime(), m => $"{m.Groups[1].Value} {PastOf[m.Groups[2].Value]}",
            "This happened in the past (yesterday, last week, … ago), so use the past tense (I went).", "बीते समय (yesterday, last week, … ago) की बात के लिए क्रिया का past रूप लगाइए (I went)।"),
        new("THIRD_PERSON_S", ThirdS(), m => $"{m.Groups[1].Value} {ThirdPerson[m.Groups[2].Value]}",
            "In the present simple, he/she/it takes -s or -es (he goes, she has).", "Present simple में he/she/it के साथ क्रिया में -s/-es लगता है (he goes, she has)।"),
        new("DID_PAST", DidPast(), m => $"{m.Groups[1].Value} {PastToBase[m.Groups[2].Value]}",
            "After did / didn't, use the base verb (did go, didn't eat).", "did / didn't के बाद क्रिया का पहला रूप आता है (did go, didn't eat)।"),
        new("AM_AGREE", AmAgree(), m => Keep(m, m.Value, "I agree"), "Agree is a verb: say “I agree”, not “I am agree”.", "agree खुद क्रिया है — “I agree” कहिए, “I am agree” नहीं।"),
        new("DISCUSS_ABOUT", DiscussAbout(), m => m.Groups[1].Value, "Discuss already means “talk about” — no “about” after it.", "discuss का मतलब ही “के बारे में बात करना” है, इसके बाद about नहीं लगता।", "STYLE"),
        new("REDUNDANT_BACK", ReturnBack(), m => m.Groups[1].Value, "“Return/revert/repeat” already include “back/again”.", "return, revert, repeat में back/again का अर्थ पहले से है, इसे दोबारा मत जोड़िए।", "STYLE"),
        new("COUSIN_BROTHER", CousinBrother(), m => Keep(m, m.Value, "cousin"), "In English a cousin is just “cousin” (no brother/sister).", "अंग्रेज़ी में cousin brother/sister नहीं, सिर्फ़ cousin कहते हैं।", "STYLE"),
        new("MORE_COMPARATIVE", MoreComparative(), m => m.Groups[1].Value, "Don't use “more” with a comparative (better, easier).", "better, easier जैसे शब्दों के साथ more नहीं लगता।"),
        new("ONE_OF_PLURAL", OneOf(), m => $"{m.Groups[1].Value}s", "After “one of my…”, use a plural noun (one of my friends).", "“one of my…” के बाद संज्ञा बहुवचन में आती है (one of my friends)।"),
        new("SINCE_DURATION", SinceDuration(), m => $"for {m.Groups[1].Value} {m.Groups[2].Value}", "Use “for” with a length of time (for two years); “since” with a starting point (since 2020).", "समय की अवधि के लिए for (for two years), शुरुआत के समय के लिए since (since 2020)।"),
        new("UNCOUNTABLE_PLURAL", UncountablePlural(), m => Keep(m, m.Value, Uncountable[m.Value]), "This noun is uncountable — it has no plural.", "यह संज्ञा गिनी नहीं जाती, इसका बहुवचन नहीं बनता।"),
        new("A_AN_VOWEL", AVowel(), m => $"{(char.IsUpper(m.Value[0]) ? "An" : "an")} {m.Groups[1].Value}", "Use “an” before a vowel sound (an apple, an hour).", "स्वर ध्वनि से पहले an आता है (an apple, an hour)।"),
        new("AN_CONSONANT", AnConsonant(), m => $"{(char.IsUpper(m.Value[0]) ? "A" : "a")} {m.Groups[1].Value}", "Use “a” before a “you” or “w” sound (a university, a one-day trip).", "जिन शब्दों की शुरुआत “यू” या “व” ध्वनि से हो, उनसे पहले a आता है (a university)।"),
        new("EXPLAIN_ME", ExplainMe(), m => $"{m.Groups[1].Value} to {m.Groups[2].Value}", "Say “explain to me” (or “explain it to me”).", "“explain me” नहीं, “explain to me” कहिए।"),
        new("MARRIED_WITH", MarriedWith(), m => $"{m.Groups[1].Value} to", "We say “married to” someone.", "किसी से शादी के लिए “married to” कहते हैं, “married with” नहीं।"),
        new("MYSELF_NAME", MyselfName(), m => $"My name is {m.Groups[1].Value}", "Introduce yourself with “My name is…” or “I am…”, not “Myself…”.", "परिचय में “Myself Rahul” नहीं, “My name is Rahul” या “I am Rahul” कहिए।", "STYLE"),
        new("GOOD_NAME", GoodName(), m => Keep(m, m.Value, "What is your name"), "“Good name” is not used in English; just ask “What is your name?”", "अंग्रेज़ी में “good name” नहीं कहते; “What is your name?” पूछिए।", "STYLE"),
        new("OUT_OF_STATION", OutOfStation(), m => "out of town", "Outside India, people say “out of town”.", "अंतरराष्ट्रीय अंग्रेज़ी में “out of station” की जगह “out of town” कहते हैं।", "STYLE"),
        new("HAVING_POSSESSION", HavingPossession(), m => $"{m.Groups[1].Value} {(m.Groups[2].Value.Equals("am", StringComparison.OrdinalIgnoreCase) ? "have" : m.Groups[2].Value.Equals("is", StringComparison.OrdinalIgnoreCase) ? "has" : "have")} {m.Groups[3].Value} ",
            "For owning something, use “have”, not “am having” (I have a car).", "किसी चीज़ के मालिक होने के लिए “have” लगता है, “am having” नहीं (I have a car)।"),
    ];

    public static IReadOnlyList<GrammarIssue> Check(string text)
    {
        var issues = new List<GrammarIssue>();
        foreach (var r in Rules)
            foreach (Match m in r.Pattern.Matches(text))
            {
                if (issues.Any(i => m.Index < i.Offset + i.Length && i.Offset < m.Index + m.Length)) continue;   // first rule wins
                issues.Add(new GrammarIssue(m.Index, m.Length, r.Message, r.Hindi, [r.Fix(m)], r.Category, r.Id));
            }
        return issues.OrderBy(i => i.Offset).ToList();
    }

    /// <summary>Applies the first replacement of each (non-overlapping) issue.</summary>
    public static string Apply(string text, IEnumerable<GrammarIssue> issues)
    {
        var result = text;
        foreach (var i in issues.Where(i => i.Replacements.Count > 0).OrderByDescending(i => i.Offset))
            if (i.Offset >= 0 && i.Offset + i.Length <= result.Length)
                result = result[..i.Offset] + i.Replacements[0] + result[(i.Offset + i.Length)..];
        return result;
    }

    private const RegexOptions O = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
    [GeneratedRegex(@"\b(I|you|we|they|he|she|it)\s+(am|is|are)\s+(go|come|eat|work|play|read|write|do|make|take|study|live|watch|run|sleep|sit|wait|talk|speak|learn|teach|drive|cook|help|try|leave|walk|sing|dance|call|visit|travel|buy|send|look|think)\b", O)] private static partial Regex BeBase();
    [GeneratedRegex(@"\b(he|she|it)\s+(don't|do not)\b", O)] private static partial Regex DontThird();
    [GeneratedRegex(@"\b((?:yesterday|last\s+(?:night|week|month|year|sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(?:a|one|two|three|four|five|six|seven|few|many|\d+)\s+(?:days?|weeks?|months?|years?)\s+ago),?\s+(?:I|you|we|they|he|she|it))\s+(go|goes|come|comes|eat|eats|see|sees|buy|buys|meet|meets|have|has|do|does|make|makes|take|takes|get|gets|write|writes|tell|tells|give|gives|leave|leaves|play|plays|watch|watches|visit|visits|call|calls|work|works|study|studies)\b", O)] private static partial Regex PastTime();
    [GeneratedRegex(@"(?<!\b(?:can|will|shall|should|must|may|might|could|would|did|does|didn't|doesn't|to|let|make|help|why|how|when|where|what)\s+)\b(he|she|it)\s+(go|do|have|want|like|need|know|work|live|come|play|eat|watch|study|teach|say|make|take|get|think)\b", O)] private static partial Regex ThirdS();
    [GeneratedRegex(@"\b(did(?:n't|\s+not)?(?:\s+(?:I|you|he|she|it|we|they))?)\s+(went|ate|came|saw|wrote|took|gave|made|bought|told|said|got|did|had|knew|thought|brought|sent|left|met)\b", O)] private static partial Regex DidPast();
    [GeneratedRegex(@"\bI\s+am\s+agree\b", O)] private static partial Regex AmAgree();
    [GeneratedRegex(@"\b(discuss(?:ed|es|ing)?)\s+about\b", O)] private static partial Regex DiscussAbout();
    [GeneratedRegex(@"\b((?:return|revert|repeat)(?:ed|s|ing)?)\s+(?:back|again)\b", O)] private static partial Regex ReturnBack();
    [GeneratedRegex(@"\bcousin\s+(brother|sister)\b", O)] private static partial Regex CousinBrother();
    [GeneratedRegex(@"\bmore\s+(better|easier|bigger|smaller|faster|cheaper|happier|worse|older|younger)\b", O)] private static partial Regex MoreComparative();
    [GeneratedRegex(@"\b(one\s+of\s+(?:my|the|our|his|her|their|your)\s+(?:friend|brother|sister|colleague|student|teacher|cousin|neighbour|relative|customer|manager))\b(?!s)", O)] private static partial Regex OneOf();
    [GeneratedRegex(@"\bsince\s+(\d+|two|three|four|five|six|seven|eight|nine|ten|many|several)\s+(years|months|weeks|days|hours)\b", O)] private static partial Regex SinceDuration();
    [GeneratedRegex(@"\b(informations|advices|furnitures|luggages|equipments|knowledges|feedbacks|homeworks|sceneries)\b", O)] private static partial Regex UncountablePlural();
    [GeneratedRegex(@"\ba\s+(apple|orange|hour|honest|egg|elephant|umbrella|idea|office|engineer|interview|answer|email|exam|example|uncle|aunt|ice|old|easy|important|interesting|hour's)\b", O)] private static partial Regex AVowel();
    [GeneratedRegex(@"\ban\s+(university|european|one|user|uniform|unique|useful|union|euro)\b", O)] private static partial Regex AnConsonant();
    [GeneratedRegex(@"\b(explain(?:ed|s)?)\s+(me|him|her|us|them)\b", O)] private static partial Regex ExplainMe();
    [GeneratedRegex(@"\b(married)\s+with\b", O)] private static partial Regex MarriedWith();
    [GeneratedRegex(@"^\s*(?i:myself)\s+([A-Z][a-z]+)", RegexOptions.CultureInvariant)] private static partial Regex MyselfName();
    [GeneratedRegex(@"\bwhat\s+is\s+your\s+good\s+name\b", O)] private static partial Regex GoodName();
    [GeneratedRegex(@"\bout\s+of\s+station\b", O)] private static partial Regex OutOfStation();
    [GeneratedRegex(@"\b(I|he|she|we|they|you)\s+(am|is|are)\s+having\s+(a|an|two|three|one)\s+(?=(car|house|bike|phone|laptop|brother|sister|son|daughter|flat|shop|dog|cat)\b)", O)] private static partial Regex HavingPossession();
}
