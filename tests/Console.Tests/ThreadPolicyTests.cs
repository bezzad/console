using System.Text.Json.Nodes;
using Dalan.WebConsole;

namespace Dalan.Console.Tests;

/// <summary>m346: the router, the quota policy, the queue's order and the task graph are pure: each test gives the time
/// (a fake clock) and the accounts' numbers (fake quota).</summary>
public class ThreadPolicyTests
{
    static readonly DateTimeOffset Now = DateTimeOffset.UnixEpoch.AddDays(400);
    static readonly QuotaPolicy Policy = new(Fresh: 600, Low: 20, High: 50, Margin: 5, Unknown: 2, Many: 4, Two: 2, OneHigh: 2);
    static readonly ModelInfo[] Catalog =
    [
        new("cheap", "claude", 1, ["code", "docs", "tests"], ["low", "medium", "high"], 0),
        new("standard", "claude", 2, ["code", "tests", "frontend"], ["low", "medium", "high"], 1),
        new("strong", "codex", 3, ["code", "reasoning", "tests"], ["medium", "high", "xhigh"], 2),
        new("painter", "codex", 0, ["image"], [], 3),
        new("ollama:qwen", "claude", 0, ["code"], [], 4, Free: true),
    ];

    static TaskSpec Spec(string category = "", string complexity = "", string risk = "") =>
        TaskSpec.None with { Category = category, Complexity = complexity, Risk = risk };

    static JsonObject Usage(double fiveUsed, double weekUsed, DateTimeOffset? at = null, double resetHours = 2)
    {
        JsonObject Window(double used, double hours) => new() { ["used"] = used, ["resets_at"] = Now.AddHours(hours).ToString("O") };
        return new() { ["at"] = (at ?? Now).ToString("O"), ["five_hour"] = Window(fiveUsed, resetHours), ["seven_day"] = Window(weekUsed, 48) };
    }

    // ---- CON-442: the model a thread names ------------------------------------------------------------------------------

    static readonly JsonObject Names = new() { ["sonnet"] = "claude-sonnet-5-6" };

    [Theory, Trait("Rule", "CON-442")]
    [InlineData("claude-opus-5-6", "haiku", true, null, "haiku", "claude-opus-5-6")]                 // running: what Claude reports
    [InlineData(null, "sonnet", true, null, "sonnet", "claude-sonnet-5-6")]                          // set, by the alias's reported name
    [InlineData(null, "haiku", true, null, "haiku", "haiku")]                                        // never reported: no version is made up
    [InlineData(null, "sonnet", false, "claude-sonnet-5-5", "sonnet", "claude-sonnet-5-5")]          // ended: its own last answer, not today's name
    [InlineData(null, "haiku", true, "claude-sonnet-5-5", "sonnet", "haiku")]                        // set after the last answer
    [InlineData(null, "gpt-6.2-sol", true, "gpt-5.6-luna", "gpt-6.2-sol", "gpt-6.2-sol")]            // Codex, a new model at work
    [InlineData(null, "default", false, "gpt-6.3-astra", "", "gpt-6.3-astra")]                       // Codex, ended on its own default
    [InlineData(null, null, true, null, "gpt-6.2-sol", "gpt-6.2-sol")]                               // starting: what the router sent
    [InlineData(null, "default", false, "<synthetic>", "default", null)]                             // an old thread with no record
    public void A_thread_names_the_reported_model_then_the_set_one_then_the_routers(string? report, string? set, bool newer, string? said, string sent, string? want) =>
        Assert.Equal(want, ModelNames.Of(report, set, newer, said, sent, Names));

    [Theory, Trait("Rule", "CON-443")]
    [InlineData("sonnet", "claude-sonnet-5-6", true)]
    [InlineData("sonnet", "claude-opus-5-6", false)]
    [InlineData("sonnet", "claude-sonnet-", false)]
    [InlineData("claude-sonnet-5-5", "claude-sonnet-5-5-20260101", false)]
    [InlineData("default", "claude-opus-5-6", false)]
    public void Only_a_full_name_of_the_same_family_names_an_alias(string alias, string full, bool ok) => Assert.Equal(ok, ModelNames.IsAliasOf(alias, full));

    // ---- CON-400: the task spec -----------------------------------------------------------------------------------------

    [Fact, Trait("Rule", "CON-400")]
    public void An_old_hand_has_no_spec_and_its_legacy_fields_are_not_checked()
    {
        var (spec, bad) = TaskSpec.Of(JsonNode.Parse("""{"title":"Fix","task":"x","priority":"urgent","account":"","model":"","effort":""}"""));
        Assert.True(spec.Missing);
        Assert.Empty(bad);
    }

    [Fact, Trait("Rule", "CON-400")]
    public void A_bad_field_is_named_and_only_dependencies_paths_skills_and_engines_are_hard()
    {
        var (spec, bad) = TaskSpec.Of(JsonNode.Parse("""{"category":"edit","complexity":"huge","tdd":"yes"}"""));
        Assert.Equal("", spec.Complexity);
        Assert.Contains(bad, b => b.StartsWith("complexity:", StringComparison.Ordinal));
        Assert.Contains(bad, b => b.StartsWith("tdd:", StringComparison.Ordinal));
        Assert.False(TaskSpec.Hard(bad));
        foreach (var json in new[] { """{"needs":["telepathy"]}""", """{"touches":["../etc"]}""", """{"after":"Title"}""", """{"engine":"gemini"}""" })
            Assert.True(TaskSpec.Hard(TaskSpec.Of(JsonNode.Parse(json)).Bad), json);
    }

    [Fact, Trait("Rule", "CON-400"), Trait("Rule", "CON-408")]
    public void Paths_stay_inside_the_folder_and_overlap_by_prefix()
    {
        Assert.Equal(["*", "src/a"], TaskSpec.Of(JsonNode.Parse("""{"touches":[".","./src/a/"]}""")).Spec.Touches);
        Assert.Equal("", Routing.CleanPath("/etc/passwd"));
        Assert.Equal("", Routing.CleanPath("C:/x"));
        Assert.True(Routing.Overlap(["src/a"], ["src/"]));
        Assert.True(Routing.Overlap(["src/a.cs"], ["*"]));
        Assert.False(Routing.Overlap(["src/a"], ["src/abc"]));
        Assert.False(Routing.Overlap([], ["src"]));
    }

    // ---- CON-401..CON-403, CON-411: routing ----------------------------------------------------------------------------

    [Fact, Trait("Rule", "CON-401"), Trait("Rule", "CON-121")]
    public void No_spec_runs_the_fixed_policy_never_the_main_chats_model()
    {
        var plan = Routing.Decide(TaskSpec.None, Catalog, []);
        Assert.Equal(new Candidate("standard", "claude", "medium"), plan.Candidates[0]);
        Assert.Contains("no task spec", plan.Reason);
        Assert.Equal("cheap", Routing.Decide(TaskSpec.None, Catalog, [], missing: "cheap").Candidates[0].Model);
        Assert.Equal("standard", Routing.Decide(Spec("architecture", "high", "high"), Catalog, [], auto: false).Candidates[0].Model);
    }

    [Fact, Trait("Rule", "CON-403")]
    public void Size_sets_the_lowest_tier_and_the_effort()
    {
        Assert.Equal(new Candidate("cheap", "claude", "low"), Routing.Decide(Spec("edit", "low", "low"), Catalog, []).Candidates[0]);
        Assert.Equal(new Candidate("standard", "claude", "medium"), Routing.Decide(Spec("bug", "medium"), Catalog, []).Candidates[0]);
        var arch = Routing.Decide(Spec("architecture", "high", "high"), Catalog, []);
        Assert.Equal(new Candidate("strong", "codex", "high"), arch.Candidates[0]);
        Assert.Single(arch.Candidates);  // never a model under the floor, also when the strong one has no room
        Assert.False(Routing.Decide(Spec("architecture", "high", "high"), Catalog[..2], []).Ok);
        Assert.Equal(new Candidate("strong", "codex", "medium"), Routing.Decide(Spec("bug", "medium") with { Scope = "large" }, Catalog, []).Candidates[0]);
    }

    [Fact, Trait("Rule", "CON-403")]
    public void Preferred_orders_and_required_filters()
    {
        var copy = Spec("copy", "low");
        var prefer = new RouteRule("copy", "codex", 0, "", "", false);
        Assert.Equal("strong", Routing.Decide(copy, Catalog, [prefer]).Candidates[0].Model);
        Assert.Contains(Routing.Decide(copy, Catalog, [prefer]).Candidates, c => c.Engine == "claude");
        Assert.All(Routing.Decide(copy, Catalog, [prefer with { Required = true }]).Candidates, c => Assert.Equal("codex", c.Engine));
        Assert.False(Routing.Decide(copy, Catalog[..2], [prefer with { Required = true }]).Ok);
        Assert.True(Routing.Decide(copy, Catalog[..2], [prefer]).Ok);
    }

    [Fact, Trait("Rule", "CON-402"), Trait("Rule", "CON-403")]
    public void A_missing_capability_is_named_and_an_unrated_model_runs_only_when_named()
    {
        var plan = Routing.Decide(Spec("image", "low"), Catalog[..3], []);
        Assert.False(plan.Ok);
        Assert.Contains("capability image", plan.Refused);
        Assert.False(Routing.Decide(Spec("image", "low"), Catalog, []).Ok);  // unrated: never picked by itself
        Assert.Equal("painter", Routing.Decide(Spec("image", "low"), Catalog, [new RouteRule("image", "", 0, "paint*", "", false)]).Candidates[0].Model);
        Assert.Equal("painter", Routing.Decide(Spec("image", "low"), Catalog, [], "painter").Candidates[0].Model);
    }

    [Fact, Trait("Rule", "CON-375"), Trait("Rule", "CON-403")]
    public void A_pinned_model_skips_the_tier_floor_but_not_its_needs_or_effort()
    {
        Assert.Equal(new Candidate("cheap", "claude", "high"), Routing.Decide(Spec("architecture", "high", "high"), Catalog, [], "cheap").Candidates[0]);
        Assert.False(Routing.Decide(Spec("frontend", "low") with { Needs = ["reasoning"] }, Catalog, [], "cheap").Ok);
        Assert.False(Routing.Decide(TaskSpec.None, Catalog, [], "strong", "low").Ok);
        Assert.Equal("low", Routing.Decide(TaskSpec.None, Catalog, [], "standard", "low").Candidates[0].Effort);
        Assert.Contains("not on", Routing.Decide(TaskSpec.None, Catalog, [], "absent").Refused);
        Assert.Equal("default", Routing.Decide(TaskSpec.None, Catalog, [], "ollama:qwen").Candidates[0].Effort);
    }

    [Fact, Trait("Rule", "CON-411")]
    public void Escalation_raises_the_effort_then_the_tier_up_to_the_cap()
    {
        var spec = Spec("bug", "low");
        Assert.Equal(new Candidate("cheap", "claude", "medium"), Routing.Decide(spec, Catalog, [], steps: 1).Candidates[0]);
        Assert.Equal(new Candidate("cheap", "claude", "high"), Routing.Decide(spec, Catalog, [], steps: 2).Candidates[0]);
        Assert.Equal("standard", Routing.Decide(spec, Catalog, [], steps: 3).Candidates[0].Model);
        Assert.Contains("escalation 3", Routing.Decide(spec, Catalog, [], steps: 3).Reason);
    }

    [Fact, Trait("Rule", "CON-402")]
    public void Tiers_and_skills_come_only_from_patterns()
    {
        var tiers = new List<(string, string)> { ("*opus*", "strong"), ("claude-opus-5-5", "standard") };
        Assert.Equal(2, Routing.TierOf("claude-opus-5-5", tiers));  // an exact name wins over a pattern
        Assert.Equal(3, Routing.TierOf("opus", tiers));
        Assert.Equal(0, Routing.TierOf("gpt-x", tiers));
        Assert.DoesNotContain("image", Routing.CapsOf("gpt-6", []));
        Assert.Contains("image", Routing.CapsOf("gpt-6-image", [("*image*", ["image"])]));
        Assert.True(Routing.Glob("gpt-*-luna", "gpt-5.6-luna"));
        Assert.False(Routing.Glob("gpt-*-luna", "gpt-5.6-sol"));
        Assert.Equal("", Routing.CheckRules(Routing.DefaultRules()));
        Assert.NotEqual("", Routing.CheckRules(JsonNode.Parse("""[{"category":"edit","mode":"ignore","engine":"claude"}]""")));
        Assert.NotEqual("", Routing.CheckMap(JsonNode.Parse("""{"*x*":["telepathy"]}"""), caps: true));
    }

    [Fact, Trait("Rule", "CON-412")]
    public void History_orders_models_of_one_tier_only_after_enough_runs()
    {
        Assert.Equal(0, RouteStats.Penalty(4, 4, 5));
        Assert.True(RouteStats.Penalty(10, 7, 5) > RouteStats.Penalty(10, 1, 5));
        var twins = new ModelInfo[] { new("a", "claude", 2, ["code"], ["medium"], 0), new("b", "claude", 2, ["code"], ["medium"], 1) };
        Assert.Equal("b", Routing.Decide(Spec("bug", "medium"), twins, [], penalty: (m, _) => m.Id == "a" ? 1 : 0).Candidates[0].Model);
        Assert.Equal("standard", Routing.Decide(Spec("bug", "medium"), Catalog, [], penalty: (m, _) => m.Id == "standard" ? 9 : 0).Candidates[0].Model);
    }

    // ---- CON-421: effort by category -----------------------------------------------------------------------------------

    static readonly ModelInfo Opus = new("opus", "claude", 3, ["code", "tests"], ["low", "medium", "high", "xhigh", "max"], 0);

    [Theory, Trait("Rule", "CON-421")]
    [InlineData("bug", "low", "low", "medium")]          // a strong model never under medium
    [InlineData("bug", "medium", "low", "medium")]
    [InlineData("architecture", "", "", "medium")]       // normal design work
    [InlineData("bug", "medium", "high", "high")]        // the larger category decides
    [InlineData("architecture", "high", "high", "high")] // never xhigh by itself
    public void A_strong_model_runs_medium_and_high_only_for_hard_or_risky_work(string category, string complexity, string risk, string effort) =>
        Assert.Equal(new Candidate("opus", "claude", effort), Routing.Decide(Spec(category, complexity, risk), [Opus], []).Candidates[0]);

    [Fact, Trait("Rule", "CON-421")]
    public void No_size_and_no_category_ever_gives_xhigh_or_max()
    {
        string[] levels = ["", .. Routing.Levels], scopes = ["", .. Routing.Scopes];
        foreach (var category in Routing.Categories.Where(c => c != "image"))
            foreach (var complexity in levels)
                foreach (var risk in levels)
                    foreach (var scope in scopes)
                        Assert.All(Routing.Decide(Spec(category, complexity, risk) with { Scope = scope }, [.. Catalog, Opus], []).Candidates,
                            c => Assert.False(c.Effort is "xhigh" or "max", $"{category} {complexity} {risk} {scope}: {c.Effort}"));
        // a model that knows only levels above high keeps its own default
        Assert.Equal("default", Routing.EffortFor(Opus with { Efforts = ["xhigh", "max"] }, "high"));
        Assert.Equal("medium", Routing.EffortFor(Opus with { Efforts = ["low", "medium"] }, "high"));
        Assert.Equal("high", Routing.EffortFor(Opus with { Efforts = ["low", "high"] }, "xhigh"));
    }

    [Fact, Trait("Rule", "CON-421"), Trait("Rule", "CON-411")]
    public void Xhigh_comes_only_after_high_or_by_name()
    {
        string After(TaskSpec spec, int steps) => Routing.Decide(spec, [Opus], [], steps: steps).Candidates[0].Effort;
        Assert.Equal(["medium", "high", "xhigh", "max"], Enumerable.Range(0, 4).Select(n => After(Spec("architecture"), n)));
        Assert.Equal("xhigh", After(Spec("bug", "high"), 1));  // it failed on high
        Assert.Equal("xhigh", After(Spec("bug", "medium") with { PreferredEffort = "xhigh" }, 0));
        Assert.Equal("max", Routing.Decide(Spec("bug", "low"), [Opus], [], pinEffort: "max").Candidates[0].Effort);
        Assert.Equal("low", Routing.Decide(Spec("bug", "high"), [Opus], [], "opus", "low").Candidates[0].Effort);  // a named effort is kept
    }

    // ---- CON-419, CON-420: the main session's model and its move ----------------------------------------------------------

    [Fact, Trait("Rule", "CON-419")]
    public void The_strong_model_is_the_first_rated_strong_never_a_local_one()
    {
        var tiers = new List<(string, string)> { ("*opus*", "strong"), ("*sonnet*", "standard"), ("*astra*", "strong") };
        Assert.Equal("opus", Routing.Strong(["default", "ollama:opus", "sonnet", "opus", "claude-opus-5-5"], tiers));
        Assert.Equal("gpt-6.3-astra", Routing.Strong(["default", "gpt-6.2-sol", "gpt-6.3-astra"], tiers));
        Assert.Equal("default", Routing.Strong(["default", "gpt-6.2-sol"], tiers));  // nothing is rated: the engine's own
    }

    static readonly ModelInfo[] Mains =
    [
        new("opus", "claude", 3, ["code"], ["medium", "high"], 0), new("sonnet", "claude", 2, ["code"], ["medium"], 1),
        new("luna", "codex", 1, ["code"], ["medium"], 2), new("sol", "codex", 2, ["code"], ["medium"], 3), new("astra", "codex", 3, ["code"], ["medium"], 4),
    ];

    static (string Account, string Model)? Goes(string engine, string model, params QuotaAccount[] accounts) =>
        MainMove.Target(accounts, Mains, Policy, Now, engine, "a", model, 95) is { } to ? (to.Account.Key, to.Model) : null;

    [Fact, Trait("Rule", "CON-420")]
    public void The_main_session_moves_to_its_engine_first_then_to_the_other_strong_model()
    {
        QuotaAccount Claude(string name, double used) => new("claude", name, Usage(used, 0), []);
        QuotaAccount Codex(string name, double used, params string[] models) => new("codex", name, Usage(used, 0), models);
        // the same model on the roomiest account of its engine, whatever room the other engine has
        Assert.Equal(("claude/c", "opus"), Goes("claude", "opus", Claude("a", 97), Claude("b", 40), Claude("c", 10), Codex("x", 0, "astra")));
        Assert.Equal(("claude/b", "sonnet"), Goes("claude", "sonnet", Claude("a", 97), Claude("b", 40)));  // the owner's own pick stays
        // none has room there: the other engine, strong only
        Assert.Equal(("codex/x", "astra"), Goes("claude", "opus", Claude("a", 97), Claude("b", 96), Codex("x", 20, "sol", "astra")));
        Assert.Equal(("claude/b", "opus"), Goes("codex", "astra", Codex("a", 99, "astra"), Codex("y", 5, "sol", "luna"), Claude("b", 30)));
        // never a weaker one, never an account that is full, unknown or old
        Assert.Null(Goes("claude", "opus", Claude("a", 97), Codex("x", 0, "sol", "luna")));
        Assert.Null(Goes("claude", "opus", Claude("a", 97), Claude("b", 100), Codex("x", 95, "astra")));
        Assert.Null(Goes("claude", "opus", Claude("a", 97), new QuotaAccount("claude", "b", Usage(5, 5, Now.AddHours(-1)), []),
            new QuotaAccount("codex", "x", new JsonObject { ["error"] = "…" }, [])));
    }

    [Fact, Trait("Rule", "CON-420")]
    public void The_used_percent_is_the_fullest_window_that_has_not_reset()
    {
        Assert.Equal(97, MainMove.Used(Usage(20, 97, Now.AddHours(-3)), Now));  // an old number still counts until its reset
        Assert.Equal(30, MainMove.Used(Usage(99, 30, resetHours: -1), Now));
        Assert.Equal(0, MainMove.Used(new JsonObject(), Now));
    }

    // ---- CON-404, CON-405: quota ---------------------------------------------------------------------------------------

    [Fact, Trait("Rule", "CON-404")]
    public void Bands_come_from_fresh_numbers_of_both_windows()
    {
        Assert.Equal(new QuotaBand("high", 90, Now.AddHours(2)), Policy.Read(Usage(10, 5), Now));
        Assert.Equal("mid", Policy.Read(Usage(10, 50), Now).Band);
        Assert.Equal("low", Policy.Read(Usage(85, 0), Now).Band);
        var full = Policy.Read(Usage(100, 10, resetHours: 3), Now);
        Assert.Equal(("full", Now.AddHours(3)), (full.Band, full.Reset));
        Assert.Equal("full", Policy.Read(Usage(10, 100), Now).Band);  // the weekly window counts too
    }

    [Fact, Trait("Rule", "CON-404")]
    public void Old_stale_failed_or_unresettable_numbers_are_unknown_never_room()
    {
        Assert.Equal("unknown", Policy.Read(Usage(10, 5, at: Now.AddMinutes(-11)), Now).Band);
        Assert.Equal("high", Policy.Read(Usage(10, 5, at: Now.AddMinutes(-9)), Now).Band);
        var stale = Usage(10, 5); stale["stale"] = true;
        Assert.Equal("unknown", Policy.Read(stale, Now).Band);
        Assert.Equal("unknown", Policy.Read(new JsonObject { ["error"] = "x" }, Now).Band);
        Assert.Equal("unknown", Policy.Read(new JsonObject(), Now).Band);
        Assert.Equal("unknown", Policy.Read(Usage(100, 5, resetHours: -1), Now).Band);  // full with a passed reset: read again first
        var idle = Usage(0, 5); idle["five_hour"]!.AsObject().Remove("resets_at");  // an idle window has no reset time: still known
        Assert.Equal("high", Policy.Read(idle, Now).Band);
    }

    [Fact, Trait("Rule", "CON-404")]
    public void Hysteresis_keeps_a_band_until_it_is_passed_by_the_margin()
    {
        Assert.Equal("low", Policy.Read(Usage(78, 0), Now, "low").Band);  // 22% left: still low (needs 25)
        Assert.Equal("mid", Policy.Read(Usage(74, 0), Now, "low").Band);
        Assert.Equal("mid", Policy.Read(Usage(47, 0), Now, "mid").Band);  // 53% left: still mid (needs 55)
        Assert.Equal("high", Policy.Read(Usage(44, 0), Now, "mid").Band);
        Assert.Equal("low", Policy.Read(Usage(81, 0), Now, "high").Band);  // down at once
    }

    [Theory, Trait("Rule", "CON-405")]
    [InlineData(new[] { "full", "full", "full", "low" }, 4, 1)]   // three full, one at 20%: one place
    [InlineData(new[] { "high", "high", "high" }, 4, 4)]
    [InlineData(new[] { "high", "high", "high" }, 2, 2)]           // never above thread_max
    [InlineData(new[] { "mid", "high" }, 4, 2)]
    [InlineData(new[] { "high", "full" }, 4, 2)]
    [InlineData(new[] { "mid", "full" }, 4, 1)]
    [InlineData(new[] { "unknown", "unknown" }, 4, 2)]
    [InlineData(new[] { "full", "full" }, 4, 0)]                  // every account full: nothing paid starts
    public void Places_follow_the_bands(string[] bands, int ceiling, int places) => Assert.Equal(places, Policy.Limit(bands, ceiling));

    static QuotaPool Pool(params (string Name, JsonObject Data)[] accounts)
    {
        var pool = new QuotaPool(Policy, accounts.Select(a => new QuotaAccount("claude", a.Name, a.Data, [])).ToList());
        pool.Begin(Now, 4, []);
        return pool;
    }

    static readonly Candidate Std = new("standard", "claude", "medium");

    [Fact, Trait("Rule", "CON-404"), Trait("Rule", "CON-406")]
    public void One_mid_account_takes_one_task_and_a_reservation_counts_at_once()
    {
        var pool = Pool(("a", Usage(60, 0)));
        var first = pool.Eligible(Std, "", "", false, false, false, false).Single();
        first.Active++;  // reserved under the scheduler's lock
        Assert.Empty(pool.Eligible(Std, "", "", false, false, false, false));
    }

    [Fact, Trait("Rule", "CON-564")]
    public void The_room_is_what_the_accounts_give_whatever_the_maximum_is()
    {
        var pool = new QuotaPool(Policy, [new QuotaAccount("claude", "a", Usage(60, 0), []), new QuotaAccount("claude", "b", Usage(60, 0), [])]);
        pool.Begin(Now, 1, []);
        Assert.Equal((1, 2, false), (pool.Limit, pool.Room, pool.Unknown));
        pool.Begin(Now, 20, []);
        Assert.Equal((2, 2, false), (pool.Limit, pool.Room, pool.Unknown));
        var blind = new QuotaPool(Policy, [new QuotaAccount("claude", "x", new JsonObject { ["error"] = "…" }, [])]);
        blind.Begin(Now, 20, []);
        Assert.Equal((2, true), (blind.Room, blind.Unknown));
    }

    [Fact, Trait("Rule", "CON-565"), Trait("Rule", "CON-569")]
    public void Each_account_says_why_it_takes_nothing_and_only_a_full_or_low_one_has_a_reset()
    {
        var pool = Pool(("full", Usage(100, 0)), ("low", Usage(85, 0)), ("busy", Usage(60, 0)));
        pool.Accounts[2].Active++;
        List<AccountBar> Bars(string pin = "", bool finishing = false, string avoid = "") => pool.Bars([Std], pin, finishing, false, false, avoid);
        Assert.Equal(["full", "low", "busy"], Bars().Select(x => x.Why));
        Assert.Equal(new DateTimeOffset?[] { Now.AddHours(2), Now.AddHours(2), null }, Bars().Select(x => x.Reset));
        Assert.Equal(["full", "busy"], Bars(finishing: true).Select(x => x.Why));  // a task that goes on may use the low one
        var pinned = Assert.Single(Bars(pin: "busy"));
        Assert.Equal(("claude/busy", "busy"), (pinned.Key, pinned.Why));
        Assert.Null(pinned.Reset);  // the reset of another account does not help it
        Assert.Contains(Bars(finishing: true, avoid: "claude/low"), x => x is { Name: "low", Why: "avoid", Reset: null });
        Assert.Empty(pool.Bars([new("gpt", "codex", "medium")], "", false, false, false));  // no account of that engine was asked
    }

    [Fact, Trait("Rule", "CON-565")]
    public void A_refused_route_says_what_is_missing_as_a_code_and_a_name()
    {
        Assert.Equal(("skill", "image"), Routing.Decide(Spec("image", "low"), Catalog[..3], []).Lack);
        Assert.Equal(("model", "absent"), Routing.Decide(TaskSpec.None, Catalog, [], "absent").Lack);
        Assert.Equal(("none", ""), Routing.Decide(TaskSpec.None, [], []).Lack);
        Assert.Equal(("effort", "low"), Routing.Decide(TaskSpec.None, Catalog, [], "strong", "low").Lack);
        Assert.Null(Routing.Decide(TaskSpec.None, Catalog, []).Lack.Code);
    }

    [Fact, Trait("Rule", "CON-557")]
    public void The_hidden_sign_in_takes_work_only_from_a_pin_or_its_own_main_session()
    {
        var pool = new QuotaPool(Policy, [new QuotaAccount("claude", "a", Usage(90, 0), []), new QuotaAccount("claude", "pc", Usage(0, 0), []) { Auto = false }]);
        pool.Begin(Now, 4, []);
        Assert.Equal("a", pool.Eligible(Std, "", "pc", true, false, false, false).Single().Name);
        Assert.Equal("pc", pool.Eligible(Std, "pc", "", false, false, false, false).Single().Name);
        Assert.Equal("pc", pool.Eligible(Std, "", "pc", false, false, false, false, lead: "pc").First().Name);
        Assert.Equal(1, pool.Limit);  // it gives no place
        Assert.DoesNotContain("pc", pool.Describe());
        Assert.Equal("a", MainMove.Target(pool.Accounts, Catalog, Policy, Now, "claude", "other", "standard", 95)?.Account.Name);
    }

    [Fact, Trait("Rule", "CON-404"), Trait("Rule", "CON-224")]
    public void The_main_chats_account_comes_first_then_the_most_room_and_a_pin_is_kept()
    {
        var pool = Pool(("a", Usage(40, 0)), ("b", Usage(10, 0)), ("c", Usage(100, 0)));
        Assert.Equal("a", pool.Eligible(Std, "", "a", false, false, false, false).First().Name);
        Assert.Equal("b", pool.Eligible(Std, "", "", false, false, false, false).First().Name);
        Assert.Empty(pool.Eligible(Std, "c", "", false, false, false, false));  // pinned to a full account: it waits
        Assert.Equal(Now.AddHours(2), pool.NextReset());
    }

    [Fact, Trait("Rule", "CON-406")]
    public void An_account_in_the_low_band_only_finishes_work()
    {
        var pool = Pool(("a", Usage(85, 0)));
        Assert.Empty(pool.Eligible(Std, "", "", finishing: false, false, false, false));
        Assert.Single(pool.Eligible(Std, "", "", finishing: true, false, false, false));
    }

    [Fact, Trait("Rule", "CON-571")]
    public void Gateway_prefers_known_room_even_when_the_default_has_an_unknown_slot()
    {
        var pool = Pool(("old", Usage(100, 0, at: Now.AddHours(-1))), ("ready", Usage(25, 0)));
        Assert.Equal("ready", pool.Eligible(Std, "", "old", false, false, false, false, gatewayMin: 2).First().Name);
        Assert.Equal("old", pool.Eligible(Std, "", "old", false, false, false, false).First().Name);
    }

    [Fact, Trait("Rule", "CON-570")]
    public void Gateway_uses_the_smaller_remaining_window_and_keeps_shared_places()
    {
        var pool = Pool(("review", Usage(10, 98)));
        IEnumerable<QuotaAccount> Gateway(int min) => pool.Eligible(Std, "", "", false, false, false, false, gatewayMin: min);
        Assert.Equal(1, pool.Limit);
        Assert.Empty(Gateway(3));
        var account = Assert.Single(Gateway(2));
        account.Active++;
        Assert.Empty(Gateway(2));
        Assert.Empty(pool.Eligible(Std, "", "", true, false, false, false));
        account.Data["seven_day"]!["used"] = 78d;
        pool.Begin(Now, 4, []);
        Assert.Equal("low", account.Quota.Band);
        Assert.Empty(pool.Eligible(Std, "", "", false, false, false, false));
        Assert.Single(Gateway(22));
        Assert.Empty(Gateway(23));
        account.Data["seven_day"]!["used"] = 30d;
        pool.Begin(Now, 4, []);
        Assert.Equal("high", account.Quota.Band);
        Assert.Empty(Gateway(71));
    }

    [Fact, Trait("Rule", "CON-570")]
    public void Gateway_keeps_unknown_slots_and_respects_pins_and_model_lists()
    {
        var pool = Pool(("old", Usage(100, 0, at: Now.AddHours(-1))), ("full", Usage(0, 100)), ("ready", Usage(0, 0)));
        IEnumerable<QuotaAccount> Gateway(string name) => pool.Eligible(Std, name, "", false, false, false, false, gatewayMin: 2);
        Assert.Empty(Gateway("full"));
        var old = Assert.Single(Gateway("old"));
        old.Active = Policy.Unknown;
        Assert.Empty(Gateway("old"));
        Assert.Equal("ready", Assert.Single(Gateway("")).Name);
        var other = new QuotaPool(Policy, [new QuotaAccount("claude", "other", Usage(83, 0), ["another"])]);
        other.Begin(Now, 4, []);
        Assert.Empty(other.Eligible(Std, "other", "", false, false, false, false, gatewayMin: 2));
    }

    [Fact, Trait("Rule", "CON-404"), Trait("Rule", "CON-410")]
    public void Unknown_room_is_bounded_and_never_used_for_a_failover()
    {
        var pool = Pool(("a", Usage(10, 0, at: Now.AddHours(-1))));
        Assert.Single(pool.Eligible(Std, "", "", false, false, false, false));
        Assert.Empty(pool.Eligible(Std, "", "", false, confirmed: true, false, false));
        pool.Accounts[0].Active = 2;
        Assert.Empty(pool.Eligible(Std, "", "", false, false, false, false));
        Assert.Single(pool.Eligible(Std, "", "", false, false, false, free: true));  // a free model needs no room
    }

    [Fact, Trait("Rule", "CON-410")]
    public void A_failover_avoids_the_account_the_limit_stopped()
    {
        var pool = Pool(("a", Usage(100, 0)), ("b", Usage(10, 0)));
        Assert.Equal("b", pool.Eligible(Std, "", "a", true, true, false, false, avoid: "claude/a").Single().Name);
        Assert.Empty(pool.Eligible(Std, "", "", true, true, false, false, avoid: "claude/b"));
    }

    [Fact, Trait("Rule", "CON-404")]
    public void Many_passes_at_once_share_the_hysteresis_safely()
    {
        Parallel.For(0, 200, i =>
        {
            var pool = new QuotaPool(Policy, [new QuotaAccount("claude", "s" + (i % 7), Usage(i % 100, 0), [])]);
            pool.Begin(Now.AddSeconds(i % 30), 4, ["claude/s" + (i % 7)]);
            Assert.InRange(pool.Limit, 0, 4);
        });
    }

    // ---- CON-406, CON-407, CON-144: the queue and the graph ------------------------------------------------------------

    [Fact, Trait("Rule", "CON-406")]
    public void Completion_first_and_aging_prevents_starvation()
    {
        var items = new[]
        {
            new QueueItem("new", "normal", 10, false, 0, 1),
            new QueueItem("goes-on", "normal", 5, true, 0, 2),
            new QueueItem("needed", "normal", 5, false, 3, 3),
            new QueueItem("old-low", "low", 4000, false, 0, 0),
            new QueueItem("urgent", "high", 0, false, 0, 4),
        };
        // aging: the low task waited 2 periods and now ranks with the high one; the older goes first
        Assert.Equal(["old-low", "urgent", "goes-on", "needed", "new"], TaskGraph.Order(items, 1800).Select(x => x.Key));
        Assert.Equal("urgent", TaskGraph.Order(items, 100000).First().Key);
        Assert.Equal("old-low", TaskGraph.Order(items, 1000).First().Key);  // 4 periods: it ranks above a new high task
    }

    [Fact, Trait("Rule", "CON-407")]
    public void Only_done_frees_a_task_and_failed_cancelled_or_unknown_block_it()
    {
        var k = JsonNode.Parse("""{"after":["a","b"]}""")!.AsObject();
        var states = new Dictionary<string, string> { ["a"] = "done", ["b"] = "running" };
        Assert.Equal("waiting", TaskGraph.Status(k, states).State);
        states["b"] = "stopped";
        Assert.Equal("waiting", TaskGraph.Status(k, states).State);  // it may go on
        foreach (var state in new[] { "failed", "cancelled", "invalid" })
        {
            states["b"] = state;
            Assert.Equal(("blocked", "b"), (TaskGraph.Status(k, states).State, TaskGraph.Status(k, states).Blockers.Single()));
        }
        states["b"] = "done";
        Assert.True(TaskGraph.Ready(k, states));
        states.Remove("a");
        Assert.Equal("blocked", TaskGraph.Status(k, states).State);  // a missing prerequisite never counts as done
        Assert.Equal("blocked", TaskGraph.Status(JsonNode.Parse("""{"after":"a"}""")!.AsObject(), states).State);
        Assert.True(TaskGraph.Ready(new JsonObject(), states));
    }

    [Fact, Trait("Rule", "CON-144")]
    public void Cycles_and_tasks_after_a_refused_one_are_refused()
    {
        var edges = new Dictionary<string, List<string>> { ["a"] = ["b"], ["b"] = ["a"], ["c"] = [], ["d"] = ["c"], ["e"] = ["x"] };
        Assert.Equal(["a", "b", "e"], TaskGraph.Invalid(edges, ["x"]).Order());
        Assert.Empty(TaskGraph.Invalid(new() { ["a"] = [], ["b"] = ["a"] }, []));
    }

    [Fact, Trait("Rule", "CON-144")]
    public void A_large_graph_is_checked_fast()
    {
        var edges = Enumerable.Range(0, 2000).ToDictionary(i => "t" + i, i => i == 0 ? new List<string>() : ["t" + (i - 1), "t" + (i / 2)]);
        var watch = System.Diagnostics.Stopwatch.StartNew();
        Assert.Empty(TaskGraph.Invalid(edges, []));
        edges["t0"].Add("t1999");
        Assert.Equal(2000, TaskGraph.Invalid(edges, []).Count);
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(20), watch.Elapsed.ToString());
    }

    // ---- CON-409: test-first -------------------------------------------------------------------------------------------

    [Fact, Trait("Rule", "CON-409")]
    public void Only_an_assertion_red_with_evidence_then_green_counts()
    {
        const string green = """[[console:tdd]] {"phase":"green","evidence":"login test passed"}""";
        Assert.Equal("", TaskGraph.Phase("", green));
        Assert.Equal("", TaskGraph.Phase("", """[[console:tdd]] {"phase":"red","kind":"build","evidence":"missing SDK"}"""));
        Assert.Equal("", TaskGraph.Phase("", """[[console:tdd]] {"phase":"red","kind":"assertion","evidence":"<the test and its expected and actual result>"}"""));
        var red = TaskGraph.Phase("", """[[console:tdd]] {"phase":"red","kind":"assertion","evidence":"login expected 200 got 401"}""");
        Assert.Equal("red", red);
        Assert.Equal("green", TaskGraph.Phase(red, green));
        Assert.Equal("green", TaskGraph.Phase("", "[[console:tdd]] {\"phase\":\"red\",\"kind\":\"assertion\",\"evidence\":\"a fails\"}\nwork\n" + green));
    }

    // ---- CON-478..CON-481: the real end of a task ----------------------------------------------------------------------

    [Theory, Trait("Rule", "CON-478"), Trait("Rule", "CON-479")]
    [InlineData("Merged.", "Merged.", false, "")]
    [InlineData("Released.\n[[console:done]]", "Released.", true, "")]
    [InlineData("Merged.\n  [[console:waiting]] for the release.\r\n", "Merged.", false, "the release")]
    [InlineData("[[console:waiting]]", "", false, "work outside")]
    [InlineData("Half.\n[[console:done]]\n[[console:waiting]] the deploy", "Half.", false, "the deploy")]
    [InlineData("I will write [[console:done]] later", "I will write [[console:done]] later", false, "")]
    public void A_reply_says_its_end_on_a_line_of_its_own(string reply, string text, bool done, string waits)
    {
        var (left, end) = TaskEnd.Take(reply);
        Assert.Equal((text, done, waits), (left, end.Done, end.Waits));
    }

    [Fact, Trait("Rule", "CON-481")]
    public void The_newest_run_of_each_workflow_counts_and_a_missing_answer_is_unknown()
    {
        static JsonObject Pr(string runs) => new() { ["repo"] = "o/r", ["state"] = "merged", ["runs"] = TaskEnd.RunsOf(runs) };
        static string Run(int id, string name, string status, string conclusion, string kind = "push") =>
            $$"""{"databaseId":{{id}},"attempt":1,"workflowName":"{{name}}","event":"{{kind}}","status":"{{status}}","conclusion":"{{conclusion}}","url":"u{{id}}"}""";
        Assert.Null(TaskEnd.RunsOf(null));
        Assert.Null(TaskEnd.RunsOf("HTTP 502"));
        Assert.Empty(TaskEnd.RunsOf("[]")!);
        Assert.Equal("none", TaskEnd.Verdict([Pr($"[{Run(1, "night", "completed", "failure", "schedule")}]")]));
        Assert.Equal("failure", TaskEnd.Verdict([Pr($"[{Run(2, "release", "completed", "cancelled")},{Run(3, "site", "in_progress", "")}]")]));
        Assert.Equal("pending", TaskEnd.Verdict([Pr($"[{Run(2, "release", "completed", "failure")},{Run(4, "release", "queued", "")}]")]));
        // the merge that fixed it replaces the failed run of the one before
        Assert.Equal("success", TaskEnd.Verdict([Pr($"[{Run(2, "release", "completed", "failure")}]"), Pr($"[{Run(5, "release", "completed", "success")}]")]));
    }
}
