using EnglishLearning.Domain.Enums;

namespace EnglishLearning.Application.Games;

/// <summary>Which engine renders a game and which content feeds it.</summary>
public record GameDef(string Slug, int Number, string Title, string HindiTitle, string Description, string Engine, string Audience, int MaxLevel, string Feeds, int ScoreCap);

/// <summary>The 20 games of spec §21 plus the Kids Zone activities (§20). Order = number.</summary>
public static class GameCatalog
{
    public static readonly GameDef[] All =
    [
        new("word-guessing", 1, "Word Guessing", "शब्द पहचानो", "Guess the word letter by letter from its Hindi meaning.", "guess", "all", 5, "words", 1000),
        new("picture-matching", 2, "Picture Matching", "चित्र मिलाओ", "Match each picture with its word.", "match", "all", 5, "pictures", 1000),
        new("word-scramble", 3, "Word Scramble", "उलझे अक्षर", "Put the jumbled letters in order.", "scramble", "all", 5, "words", 1000),
        new("sentence-formation", 4, "Sentence Formation", "वाक्य बनाओ", "Build the English sentence for the Hindi meaning.", "tiles", "all", 5, "formation", 1000),
        new("spelling-challenge", 5, "Spelling Challenge", "वर्तनी चुनौती", "Listen to the word and spell it.", "spelling", "all", 5, "words", 1000),
        new("grammar-battle", 6, "Grammar Battle", "व्याकरण की जंग", "Answer grammar questions fast — three lives!", "choice", "all", 5, "grammar", 2000),
        new("vocabulary-challenge", 7, "Vocabulary Challenge", "शब्दावली चुनौती", "Pick the right meaning.", "choice", "all", 5, "vocabulary", 1500),
        new("fill-blanks-race", 8, "Fill in the Blanks Race", "रिक्त स्थान दौड़", "Type the missing word before time runs out.", "typed", "all", 5, "fill", 2000),
        new("memory-cards", 9, "Memory Cards", "याददाश्त कार्ड", "Flip the cards and find matching pairs.", "memory", "all", 5, "words", 1500),
        new("synonym-antonym", 10, "Synonym & Antonym", "समानार्थी और विलोम", "Same or opposite? Pick the right word.", "choice", "all", 5, "synant", 1500),
        new("word-search", 11, "Word Search", "शब्द खोजो", "Find the hidden words in the grid.", "wordsearch", "all", 5, "pictures", 1500),
        new("daily-english-challenge", 12, "Daily English Challenge", "रोज़ की अंग्रेज़ी चुनौती", "Ten mixed questions — new every day.", "choice", "all", 5, "daily", 1500),
        new("listening-guess", 13, "Listening Guess", "सुनो और पहचानो", "Listen and choose what you heard.", "choice", "all", 5, "listening", 1500),
        new("complete-the-sentence", 14, "Complete the Sentence", "वाक्य पूरा करो", "Choose the words that complete the sentence.", "choice", "all", 5, "complete", 1500),
        new("cartoon-story-quiz", 15, "Cartoon Story Quiz", "कार्टून कहानी क्विज़", "Read a picture story with Mitthu, then answer.", "story", "all", 2, "stories", 1000),
        new("correct-the-sentence", 16, "Correct the Sentence", "वाक्य सुधारो", "Tap the wrong word in each sentence.", "mistake", "all", 5, "mistake", 1500),
        new("missing-word", 17, "Missing Word Challenge", "छूटा हुआ शब्द", "Which word is missing from the example?", "choice", "all", 5, "missing", 1500),
        new("sentence-rearrangement", 18, "Sentence Rearrangement", "वाक्य क्रम", "Put the words in the right order.", "tiles", "all", 5, "rearrange", 1500),
        new("vocabulary-speed-test", 19, "Vocabulary Speed Test", "शब्दावली स्पीड टेस्ट", "How many meanings can you get in 60 seconds?", "choice", "all", 5, "vocabulary", 3000),
        new("grammar-treasure-hunt", 20, "Grammar Treasure Hunt", "व्याकरण खज़ाना खोज", "Answer at each stop on the map to find the treasure.", "treasure", "all", 5, "grammar", 1500),
        // More word games (built on the device; the "words" feed only keeps the shared data endpoint working)
        new("idioms", 21, "Idioms", "मुहावरे", "Learn everyday English idioms and what they mean.", "device", "all", 3, "words", 1500),
        new("phrasal-verbs", 22, "Phrasal Verbs", "फ़्रेज़ल वर्ब", "Give up, look after, find out: learn the meaning and use.", "device", "all", 3, "words", 1500),
        new("preposition-pop", 23, "Preposition Pop", "सही प्रीपोज़िशन", "In, on or at? Pick the right preposition.", "device", "all", 3, "words", 1500),
        new("article-check", 24, "Article Check", "a, an या the", "Choose a, an or the.", "device", "all", 3, "words", 1500),
        new("confusing-words", 25, "Confusing Words", "उलझन वाले शब्द", "Their or there? Lose or loose? Choose the right word.", "device", "all", 3, "words", 1500),
        new("word-rescue", 26, "Word Rescue", "शब्द बचाओ", "Guess the word letter by letter before your hearts run out.", "device", "all", 3, "words", 1000),
        new("sentence-sprint", 27, "Sentence Sprint", "वाक्य दौड़", "Type everyday sentences quickly and correctly.", "device", "all", 3, "words", 1000),
        // English Practice Arena (built on the device from learning-content/extras/games-2.json)
        new("describe-the-picture", 28, "Describe the Picture", "चित्र का वर्णन", "Pick the sentence that describes the picture.", "device", "all", 3, "words", 1200),
        new("word-association", 29, "Word Association", "शब्दों का संबंध", "Which word goes with which? Find the link.", "device", "all", 3, "words", 1200),
        new("antonym-challenge", 30, "Antonym Challenge", "विलोम शब्द", "Find the opposite word.", "device", "all", 3, "words", 1200),
        new("grammar-detective", 31, "Grammar Detective", "व्याकरण जासूस", "Spot the mistake in each sentence.", "device", "all", 3, "words", 1200),
        new("story-completion", 32, "Story Completion", "कहानी पूरी करो", "Choose the ending that makes sense.", "device", "all", 3, "words", 1200),
        new("sentence-transformation", 33, "Sentence Transformation", "वाक्य बदलो", "Make it negative, a question, past, passive…", "device", "all", 3, "words", 1200),
        new("english-riddles", 34, "English Riddles", "अंग्रेज़ी पहेलियाँ", "Read the riddle and find the answer.", "device", "all", 3, "words", 1200),
        new("translation-challenge", 35, "Translation Challenge", "अनुवाद चुनौती", "Pick the natural English for the Hindi sentence.", "device", "all", 3, "words", 1200),
        new("conversation-completion", 36, "Conversation Completion", "बातचीत पूरी करो", "Choose the best reply in the conversation.", "device", "all", 3, "words", 1200),
        // Kids Zone activities (not part of the 20, but earn stars and count for missions)
        new("kids-cards", 101, "Learn with pictures", "चित्रों से सीखो", "Tap each picture to hear its name.", "kids", "kids", 1, "pictures", 100),
        new("kids-picture-quiz", 102, "Picture Quiz", "चित्र क्विज़", "Hear a word and tap the right picture.", "kids", "kids", 3, "pictures", 1000),
        new("kids-matching", 103, "Matching Game", "जोड़ी मिलाओ", "Match pictures with words.", "kids", "kids", 3, "pictures", 1000),
        new("kids-drag-drop", 104, "Drag and Drop", "खींचो और रखो", "Drag each word onto its picture.", "kids", "kids", 3, "pictures", 1000),
        new("kids-story", 105, "Story Time", "कहानी का समय", "Listen to a story and answer.", "kids", "kids", 1, "stories", 1000),
        new("kids-draw", 106, "Draw and Paint", "चित्र बनाओ", "Draw and paint anything you like.", "kids", "kids", 1, "pictures", 100),
        new("kids-colouring", 107, "Colouring", "रंग भरो", "Fill the pictures with colours.", "kids", "kids", 1, "pictures", 100),
        new("kids-trace", 108, "Trace A B C", "A B C लिखो", "Trace letters and numbers with your finger.", "kids", "kids", 3, "pictures", 100),
        new("kids-bubble-pop", 109, "Bubble Pop", "बुलबुले फोड़ो", "Pop the bubble with the letter you hear.", "kids", "kids", 3, "pictures", 1000),
        new("kids-odd-one-out", 110, "Odd One Out", "अलग कौन है?", "Find the picture that does not belong.", "kids", "kids", 3, "pictures", 1000),
        new("kids-first-letter", 111, "First Letter", "पहला अक्षर", "Which letter does the word start with?", "kids", "kids", 3, "pictures", 1000),
        new("kids-counting", 112, "Count and Tap", "गिनो और चुनो", "Count the pictures and tap the number.", "kids", "kids", 3, "pictures", 1000),
        new("kids-tables", 113, "Tables", "पहाड़े", "Learn and practise multiplication tables 1 to 20.", "kids", "kids", 3, "pictures", 1000),
        new("kids-count-write", 114, "Count and Write", "गिनो और लिखो", "Count the pictures and write the number.", "kids", "kids", 3, "pictures", 1000),
        new("kids-colour-match", 115, "Colour Match", "रंग पहचानो", "Tap the colour you hear.", "kids", "kids", 3, "pictures", 1000),
        new("kids-shape-hunt", 116, "Shape Hunt", "आकार खोजो", "Find the shape you hear.", "kids", "kids", 3, "pictures", 1000),
        new("kids-animal-sounds", 117, "Animal Sounds", "जानवरों की आवाज़", "Which animal makes this sound?", "kids", "kids", 3, "pictures", 1000),
        new("kids-missing-letter", 118, "Missing Letter", "छूटा अक्षर", "Find the letter missing from the word.", "kids", "kids", 3, "pictures", 1000),
        new("kids-spell-it", 119, "Spell It", "शब्द बनाओ", "Tap the letters to spell the picture word.", "kids", "kids", 3, "pictures", 1000),
        new("kids-memory", 120, "Memory Pairs", "जोड़ी याद करो", "Turn the cards and find matching pairs.", "kids", "kids", 3, "pictures", 1000),
        new("kids-what-next", 121, "What Comes Next?", "आगे क्या आएगा?", "Find what comes next: days, months, numbers and letters.", "kids", "kids", 3, "pictures", 1000),
    ];

    public static GameDef? Find(string slug) => All.FirstOrDefault(g => g.Slug == slug);
    public static bool IsKids(string slug) => slug.StartsWith("kids-", StringComparison.Ordinal);

    /// <summary>Game level → CEFR band of the content used.</summary>
    public static (CefrLevel From, CefrLevel To) Band(int level) => level switch
    {
        1 => (CefrLevel.PreA1, CefrLevel.A1),
        2 => (CefrLevel.A1, CefrLevel.A2),
        3 => (CefrLevel.A2, CefrLevel.B1),
        4 => (CefrLevel.B1, CefrLevel.B2),
        _ => (CefrLevel.B2, CefrLevel.C2),
    };

    /// <summary>Stars from the share of correct answers (never from the client).</summary>
    public static int Stars(int correct, int total) => total <= 0 ? 0 : (100 * correct / total) switch { >= 90 => 3, >= 70 => 2, >= 40 => 1, _ => 0 };

    /// <summary>A level unlocks when the previous level was finished with at least two stars.</summary>
    public const int StarsToUnlock = 2;
    public const int DailyGameXpCap = 40;
}

public record AchievementDef(string Key, string Emoji, string Title, string HindiTitle, string Description);

public static class AchievementCatalog
{
    public static readonly AchievementDef[] All =
    [
        new("first-game", "🎮", "First game", "पहला खेल", "Finish your first game."),
        new("ten-games", "🔟", "Ten games", "दस खेल", "Finish 10 games."),
        new("fifty-games", "🏅", "Game champion", "खेल चैंपियन", "Finish 50 games."),
        new("perfect-round", "🌟", "Perfect round", "शानदार राउंड", "Get three stars in a game."),
        new("five-perfect", "✨", "Star collector", "सितारे जमा करने वाले", "Get three stars five times."),
        new("game-explorer", "🧭", "Game explorer", "खेलों के खोजी", "Play 10 different games."),
        new("all-twenty", "🏆", "All twenty", "सभी बीस", "Play all 20 games."),
        new("level-five", "🚀", "Top level", "सबसे ऊँचा स्तर", "Finish a level-5 game with two stars or more."),
        new("speedster", "⚡", "Speedster", "तेज़ रफ़्तार", "Get 20 or more right in the Vocabulary Speed Test."),
        new("treasure-hunter", "🗝️", "Treasure hunter", "खज़ाने का खोजी", "Find the treasure in the Grammar Treasure Hunt."),
        new("daily-three", "📅", "Three days in a row", "लगातार तीन दिन", "Play the Daily English Challenge three days in a row."),
        new("daily-seven", "🔥", "Seven-day streak", "सात दिन लगातार", "Play the Daily English Challenge seven days in a row."),
        new("first-star", "⭐", "First star", "पहला सितारा", "Earn your first star in the Kids Zone."),
        new("stars-50", "🌈", "50 stars", "50 सितारे", "Earn 50 stars in the Kids Zone."),
        new("stars-200", "👑", "200 stars", "200 सितारे", "Earn 200 stars in the Kids Zone."),
        new("story-lover", "📚", "Story lover", "कहानी प्रेमी", "Finish 5 stories."),
        new("all-themes", "🎨", "Picture explorer", "चित्रों के खोजी", "Learn every picture theme in the Kids Zone."),
        new("program-7", "🥉", "7-day challenge", "7 दिन की चुनौती", "Finish the 7-day kick-start."),
        new("program-15", "🥈", "15-day challenge", "15 दिन की चुनौती", "Finish the 15-day booster."),
        new("program-30", "🥇", "30-day challenge", "30 दिन की चुनौती", "Finish the 30-day English challenge."),
        new("program-90", "💎", "90-day journey", "90 दिन का सफ़र", "Finish the 90-day journey."),
    ];
}
