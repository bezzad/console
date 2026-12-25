using Dalan.WebConsole;

namespace Dalan.Console.Tests;

/// <summary>CON-67, CON-134, CON-135: when an update may restart the console, and when an unwatched chat may close.</summary>
public class IdleTests
{
    [Theory]
    [Trait("Rule", "CON-67")]
    [InlineData(false, 900, new string[0], true)]
    [InlineData(false, 900, new[] { "idle", "stopped" }, true)]
    [InlineData(false, 60, new string[0], false)]                  // the owner typed a minute ago
    [InlineData(true, 900, new string[0], false)]                  // a chat's Claude answers or waits for the owner
    [InlineData(false, 900, new[] { "idle", "busy" }, false)]      // a Claude session on the PC works
    [InlineData(false, 900, new[] { "waiting" }, false)]
    public void CON67_the_console_is_idle_only_when_nothing_works_and_nobody_uses_it(bool chat, int sinceUse, string[] pc, bool idle)
    {
        var why = Idle.Why(chat, false, TimeSpan.FromSeconds(sinceUse), TimeSpan.FromSeconds(600), () => pc);
        Assert.Equal(idle, why.Length == 0);
    }

    [Fact]
    [Trait("Rule", "CON-134")]
    public void CON134_a_main_session_that_waits_for_its_working_thread_is_not_idle()
    {
        var why = Idle.Why(false, true, TimeSpan.FromSeconds(900), TimeSpan.FromSeconds(600), () => []);
        Assert.Contains("thread", why, StringComparison.Ordinal);
    }

    [Theory]
    [Trait("Rule", "CON-135")]
    [InlineData(false, false, 0, 100, 2000, true)]      // nobody watches, its last turn was long ago
    [InlineData(false, false, 0, 1500, 2000, false)]    // a thread done 500 s ago: still open, the compactor's warm minutes
    [InlineData(true, false, 0, 0, 2000, false)]        // a page watches it
    [InlineData(false, true, 0, 0, 2000, false)]        // it answers or waits for the owner
    [InlineData(false, false, 1900, 0, 2000, false)]    // the page left a moment ago
    public void CON135_an_unwatched_chat_closes_only_long_after_its_last_turn(bool watched, bool working, double seen, double lastTurn, double now, bool close) =>
        Assert.Equal(close, Idle.Unused(watched, working, seen, lastTurn, now, 1800));
}
