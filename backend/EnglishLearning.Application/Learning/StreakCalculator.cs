namespace EnglishLearning.Application.Learning;

/// <summary>
/// Pure streak rules, kept free of persistence so they can be unit-tested.
/// A streak counts consecutive local calendar days with at least one learning activity.
/// </summary>
public static class StreakCalculator
{
    public readonly record struct State(int Current, int Longest, DateOnly? LastActive);

    /// <summary>Apply one activity day. Activities synced late for an older day do not break or extend the chain.</summary>
    public static State Apply(State s, DateOnly activityDay)
    {
        if (s.LastActive is null)
            return new State(1, Math.Max(1, s.Longest), activityDay);

        var last = s.LastActive.Value;
        if (activityDay <= last) return s;                      // same day or late-arriving older activity
        var current = activityDay == last.AddDays(1) ? s.Current + 1 : 1;
        return new State(current, Math.Max(s.Longest, current), activityDay);
    }

    /// <summary>The streak to display today: it is broken if neither today nor yesterday had activity.</summary>
    public static int Effective(State s, DateOnly today)
    {
        if (s.LastActive is null) return 0;
        return s.LastActive.Value >= today.AddDays(-1) ? s.Current : 0;
    }

    /// <summary>Rebuild from a full set of active days (used to repair state after late, out-of-order syncs).</summary>
    public static State Rebuild(IEnumerable<DateOnly> days)
    {
        var state = new State(0, 0, null);
        foreach (var d in days.Distinct().Order())
        {
            if (state.LastActive is { } last && d != last.AddDays(1))
                state = state with { Current = 0 };
            var current = state.Current + 1;
            state = new State(current, Math.Max(state.Longest, current), d);
        }
        return state;
    }
}

public static class XpRules
{
    /// <summary>Server-side XP table. Clients never choose their own XP.</summary>
    public static int For(string activityType, int? scorePercent = null) => activityType switch
    {
        "vocabulary.add" => 2,
        "assessment.placement" => 20,
        "lesson.complete" => 10,
        "quiz.complete" => 5 + (scorePercent ?? 0) / 10,   // 5..15
        "speaking.session" => 10,                           // a conversation with at least 3 replies
        "pronunciation.practice" => 1,
        "assessment.fluency" => 20,                          // at most once a week (enforced by the caller)
        "challenge.day" => 10,                              // one challenge-programme day completed
        "game.play" => 2 + (scorePercent ?? 0),             // 2 + stars (0–3); capped per day by the caller
        _ => 0,
    };
}
