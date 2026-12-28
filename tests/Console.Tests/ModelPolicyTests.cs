using System.Text.Json.Nodes;
using Dalan.WebConsole;

namespace Dalan.Console.Tests;

/// <summary>c23: when the model lists are read again and what an answer changes, with a given time and made-up lists.</summary>
public class ModelPolicyTests
{
    const long Hour = 3600, Day = 24 * Hour, Now = 1000 * Day;

    static JsonArray Rows(params string[] ids) => new(ids.Select(id => (JsonNode?)new JsonObject { ["id"] = id }).ToArray());
    static string[] Ids(JsonArray rows) => rows.Select(x => x!["id"]!.ToString()).ToArray();

    [Theory, Trait("Rule", "CON-552")]
    [InlineData(0, 0, true)]                          // never read
    [InlineData(Now - 30 * Hour, Now - 30 * Hour, true)]  // the console was off for a day
    [InlineData(Now - Hour, Now - Hour, false)]       // read today
    [InlineData(Now - Day, Now - Day, true)]
    [InlineData(Now - 2 * Day, Now - 60, false)]      // the last try failed a minute ago
    [InlineData(Now - 2 * Day, Now - Hour, true)]     // and an hour ago
    [InlineData(0, Now - 60, false)]                  // never good, tried now
    [InlineData(Now + 5 * Day, Now + 5 * Day, true)]  // the PC's clock was wrong
    public void A_list_is_due_once_a_day_and_after_a_failure_later(long at, long tried, bool due) =>
        Assert.Equal(due, ModelPolicy.Due(at, tried, Now, Day, Hour));

    [Fact, Trait("Rule", "CON-552")]
    public void Zero_hours_is_never() => Assert.False(ModelPolicy.Due(0, 0, Now, 0, Hour));

    [Fact, Trait("Rule", "CON-554")]
    public void A_missing_model_goes_only_after_enough_answers_in_a_row()
    {
        var one = ModelPolicy.Merge(Rows("a", "b"), Rows("c", "a"), 2);
        Assert.Equal(["c", "a", "b"], Ids(one));  // the program's own order, then what may be gone
        Assert.Equal(["c", "a"], Ids(ModelPolicy.Merge(one, Rows("c", "a"), 2)));
        var back = ModelPolicy.Merge(one, Rows("a", "b"), 2);  // it was there again: counted from the start
        Assert.Equal(["a", "b", "c"], Ids(back));
        Assert.Equal(["a", "b", "c"], Ids(ModelPolicy.Merge(ModelPolicy.Merge(back, Rows("a", "b", "c"), 2), Rows("a", "b"), 2)));
        Assert.Equal(["a"], Ids(ModelPolicy.Merge(Rows("a", "b"), Rows("a"), 1)));  // Codex: at once
    }

    [Fact, Trait("Rule", "CON-555")]
    public void An_account_never_gets_a_task_on_a_model_it_has_not()
    {
        var small = new QuotaAccount("claude", "small", new JsonObject(), []) { Lacks = ["claude-nova-7"] };
        Assert.False(small.Offers(new Candidate("claude-nova-7", "claude", "high")));
        Assert.True(small.Offers(new Candidate("claude-mine-1", "claude", "high")));  // added by hand: nobody says it is missing
        Assert.False(small.Offers(new Candidate("gpt-a", "codex", "high")));
    }
}
