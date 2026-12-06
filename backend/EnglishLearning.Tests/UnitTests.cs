using EnglishLearning.Application.Learning;
using EnglishLearning.Domain.Enums;
using EnglishLearning.Infrastructure.Services;

namespace EnglishLearning.Tests;

public class StreakCalculatorTests
{
    private static readonly DateOnly D = new(2026, 1, 10);

    [Fact]
    public void Consecutive_days_extend_the_streak_and_same_day_does_not()
    {
        var s = StreakCalculator.Apply(default, D);
        s = StreakCalculator.Apply(s, D);
        s = StreakCalculator.Apply(s, D.AddDays(1));
        s = StreakCalculator.Apply(s, D.AddDays(2));
        Assert.Equal(3, s.Current);
        Assert.Equal(3, s.Longest);
    }

    [Fact]
    public void A_gap_resets_current_but_keeps_longest()
    {
        var s = StreakCalculator.Apply(StreakCalculator.Apply(default, D), D.AddDays(1));
        s = StreakCalculator.Apply(s, D.AddDays(5));
        Assert.Equal(1, s.Current);
        Assert.Equal(2, s.Longest);
    }

    [Fact]
    public void Effective_streak_is_zero_once_a_full_day_is_missed()
    {
        var s = StreakCalculator.Apply(default, D);
        Assert.Equal(1, StreakCalculator.Effective(s, D.AddDays(1)));
        Assert.Equal(0, StreakCalculator.Effective(s, D.AddDays(2)));
    }

    [Fact]
    public void Rebuild_fills_gaps_from_late_offline_activity()
    {
        var s = StreakCalculator.Rebuild([D, D.AddDays(2), D.AddDays(1)]);
        Assert.Equal(3, s.Current);
        Assert.Equal(D.AddDays(2), s.LastActive);
    }
}

public class PlacementTests
{
    private readonly PlacementTest _test = PlacementTest.LoadEmbedded();

    [Fact]
    public void No_answers_recommends_absolute_beginner()
    {
        Assert.Equal(CefrLevel.PreA1, _test.Score(new Dictionary<string, int>()).RecommendedLevel);
    }

    [Fact]
    public void Passing_bands_in_order_moves_the_recommendation_up()
    {
        // Correct answers for the PreA1 and A1 bands only (p1-p8).
        var answers = new Dictionary<string, int> { ["p1"] = 1, ["p2"] = 2, ["p3"] = 1, ["p4"] = 2, ["p5"] = 1, ["p6"] = 1, ["p7"] = 2, ["p8"] = 1 };
        var r = _test.Score(answers);
        Assert.Equal(8, r.Score);
        Assert.Equal(CefrLevel.A2, r.RecommendedLevel);
    }
}

public class AvatarTests
{
    [Fact]
    public void Only_real_image_signatures_are_accepted()
    {
        Assert.Equal("png", AvatarStore.DetectImageType([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0]));
        Assert.Equal("jpg", AvatarStore.DetectImageType([0xFF, 0xD8, 0xFF, 0xE0]));
        Assert.Null(AvatarStore.DetectImageType("<svg onload=alert(1)>"u8.ToArray()));
    }
}
