using Dalan.WebConsole;
using Facts = Dalan.WebConsole.OwnerTaskRules.Facts;

namespace Dalan.Console.Tests;

/// <summary>c29, c30: the parts of the owner's tasks that need no store and no engine.</summary>
public class OwnerTaskRulesTests
{
    [Theory, Trait("Rule", "CON-597")]
    [InlineData("Fix it", "and test it", "Fix it", "and test it")]
    [InlineData("\n Fix it \r\n\r\nmore", "", "Fix it", "more")]
    [InlineData("Fix it all", "x", "Fix it", "Fix it all\n\nx")]  // a title that was cut does not hold the line
    [InlineData("a\tb", "x", "a b", "a\tb\n\nx")]
    [InlineData("  ", "one", "", "one")]
    [InlineData("Fix it", "", "", "Fix it")]  // the owner's own title: the text stays as it is
    [InlineData("Fix it", " ", "Fix it", "")]
    public void The_notes_of_an_older_task_are_one_description(string first, string second, string title, string text) =>
        Assert.Equal(text, OwnerTaskRules.Description([first, second], title));

    [Fact, Trait("Rule", "CON-588")]
    public void The_line_about_a_run_is_read_and_taken_out()
    {
        var (text, words) = OwnerTaskRules.Take("Ready.\n[[console:task]] {\"run\": \"r1\", \"state\": \"done\", \"text\": \"all\"}\nBye");
        Assert.Equal("Ready.\nBye", text);
        Assert.Equal(new OwnerTaskRules.Word("r1", "done", "all"), Assert.Single(words));
        // another state or a line that cannot be read says nothing, and does not show either
        (text, words) = OwnerTaskRules.Take("One\n[[console:task]] {\"run\": \"r1\", \"state\": \"archived\"}\n[[console:task]] done");
        Assert.Equal("One", text);
        Assert.Empty(words);
        Assert.Equal("a [[console:task]] inside a line", OwnerTaskRules.Take("a [[console:task]] inside a line").Text);
    }

    [Fact, Trait("Rule", "CON-588")]
    public void Only_a_word_and_done_threads_are_done()
    {
        var all = new Facts(Said: "done", Linked: 1, AllDone: true);
        Assert.Equal(("done", ""), OwnerTaskRules.Verdict(all));
        Assert.Equal(("running", ""), OwnerTaskRules.Verdict(all with { Handing = true }));
        Assert.Equal(("ask", ""), OwnerTaskRules.Verdict(all with { Linked = 0 }));
        Assert.Equal(("ask", ""), OwnerTaskRules.Verdict(all with { AllDone = false }));
        Assert.Equal(("failed", "unclear"), OwnerTaskRules.Verdict(all with { AllDone = false, AskedEnd = true }));
        Assert.Equal(("ask", ""), OwnerTaskRules.Verdict(all with { Said = "", Quiet = true }));
        Assert.Equal(("failed", "unclear"), OwnerTaskRules.Verdict(all with { Said = "", Quiet = true, AskedEnd = true }));
    }

    [Fact, Trait("Rule", "CON-587"), Trait("Rule", "CON-589")]
    public void What_is_at_work_goes_on_and_what_ended_says_why()
    {
        var cut = new Facts(Linked: 1, Quiet: true);
        Assert.Equal(("question", ""), OwnerTaskRules.Verdict(cut with { Asks = true, Works = true, Busy = true }));
        Assert.Equal(("running", ""), OwnerTaskRules.Verdict(cut with { Works = true, Restarted = true, Stopped = true, Error = true }));
        Assert.Equal(("running", ""), OwnerTaskRules.Verdict(cut with { Paused = true, Restarted = true }));
        Assert.Equal(("running", ""), OwnerTaskRules.Verdict(cut with { Busy = true, Error = true }));
        Assert.Equal(("running", ""), OwnerTaskRules.Verdict(cut with { Quiet = false, AllCancelled = true }));
        Assert.Equal(("failed", "interrupted"), OwnerTaskRules.Verdict(cut with { Restarted = true, Busy = true }));  // the report of the restart is no work
        Assert.Equal(("failed", "reported"), OwnerTaskRules.Verdict(cut with { Said = "failed", Works = true }));
        Assert.Equal(("failed", "stopped"), OwnerTaskRules.Verdict(cut with { Stopped = true }));
        Assert.Equal(("failed", "error"), OwnerTaskRules.Verdict(cut with { Error = true }));
        Assert.Equal(("failed", "stopped"), OwnerTaskRules.Verdict(cut with { Gone = true }));
        Assert.Equal(("failed", "cancelled"), OwnerTaskRules.Verdict(cut with { AllCancelled = true }));
    }
}
