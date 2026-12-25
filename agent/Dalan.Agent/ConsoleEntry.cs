using Dalan.WebConsole;

namespace Dalan.Agent;

/// <summary>ARC-07: the one place where <c>dalan</c> names the code of the console inside it. Everything else between the two
/// goes through the contract (docs/CONSOLE-CONTRACT.md).</summary>
public static class ConsoleEntry
{
    /// <summary>CON-01: runs "dalan console ..." in this same file; the console reads its own arguments. Null when this start is
    /// not the console's: the agent runs "setup" (CON-28) and "proof" (AGT-35) itself, they need its config and Dalan.</summary>
    public static int? Start(string[] args)
    {
        if (NetworkSsh.AskPass() is { } answered) return answered;
        if (args is not ["console", .. var rest] || rest is ["setup", ..] or ["proof", ..]) return null;
        ConsoleCommand.UpdateFrom = (server, proxy) =>  // CON-53
        {
            var work = ConsoleUpdate.From(server, proxy, Updates.BeforeExit);
            return async report => Step(await work(step => report(Step(step))));
        };
        return ConsoleCommand.Start(rest);
    }

    private static UpdateStep Step(UpdateProgress step) => new(step.State, step.From, step.To, step.Percent, step.Error);
}
