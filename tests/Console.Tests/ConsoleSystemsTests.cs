using Dalan.WebConsole;

namespace Dalan.Console.Tests;

/// <summary>CON-84, CON-85: the console on Linux, macOS and Windows. The Windows rules are pure, so they run here too.</summary>
public class ConsoleSystemsTests
{
    [Fact]
    [Trait("Rule", "CON-84")]
    public void CON81_windows_finds_a_program_with_its_own_extensions()
    {
        var files = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { @"C:\npm\claude", @"C:\npm\claude.cmd", @"C:\bin\codex.exe" };
        const string path = @"C:\Windows;C:\npm;""C:\bin""";

        Assert.Equal(@"C:\npm\claude.cmd", Programs.Find("claude", path, ".COM;.EXE;.BAT;.CMD", true, files.Contains), ignoreCase: true);
        Assert.Equal(@"C:\bin\codex.exe", Programs.Find("codex", path, null, true, files.Contains), ignoreCase: true);
        Assert.Equal(@"C:\bin\codex.exe", Programs.Find(@"C:\bin\codex", path, null, true, files.Contains), ignoreCase: true);
        Assert.Null(Programs.Find("node", path, null, true, files.Contains));
        // Linux and macOS: the name as it is, on PATH split by ':'.
        Assert.Equal("/usr/bin/claude", Programs.Find("claude", "/opt:/usr/bin", null, false, p => p == "/usr/bin/claude"));
        Assert.Null(Programs.Find("claude", "/opt", null, false, _ => false));
    }

    [Fact]
    [Trait("Rule", "CON-84")]
    public void CON81_an_npm_launcher_runs_its_program_with_no_cmd_between()
    {
        const string node = "@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\n" +
            "IF EXIST \"%dp0%\\node.exe\" (\r\n  SET \"_prog=%dp0%\\node.exe\"\r\n) ELSE (\r\n  SET \"_prog=node\"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\n" +
            "endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & \"%_prog%\"  \"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\cli.js\" %*\r\n";
        const string exe = "@ECHO off\r\n\"%dp0%\\node_modules\\@openai\\codex\\bin\\codex.exe\"   %*\r\n";

        Assert.Equal([@"C:\Program Files\nodejs\node.exe", @"C:\npm\node_modules\@anthropic-ai\claude-code\cli.js"],
            Programs.Shim(node, @"C:\npm", _ => false, _ => @"C:\Program Files\nodejs\node.exe"));
        Assert.Equal([@"C:\npm\node.exe", @"C:\npm\node_modules\@anthropic-ai\claude-code\cli.js"],
            Programs.Shim(node, @"C:\npm\", p => p == @"C:\npm\node.exe", _ => null));
        Assert.Equal([@"C:\npm\node_modules\@openai\codex\bin\codex.exe"], Programs.Shim(exe, @"C:\npm", _ => false, _ => null));
        Assert.Null(Programs.Shim("@echo off\r\necho hi\r\n", @"C:\npm", _ => false, _ => null));
    }

    [Fact]
    [Trait("Rule", "CON-84")]
    public void CON81_a_windows_command_line_keeps_every_argument_whole()
    {
        Assert.Equal(@"C:\x\claude.exe -p", Programs.CommandLine([@"C:\x\claude.exe", "-p"]));
        Assert.Equal(@"""C:\Program Files\a.exe"" """" ""two words""", Programs.CommandLine([@"C:\Program Files\a.exe", "", "two words"]));
        Assert.Equal("\"line one\nline two\"", Programs.CommandLine(["line one\nline two"]));
        Assert.Equal(@"""say \""hi\"""" C:\dir\", Programs.CommandLine(["say \"hi\"", @"C:\dir\"]));
        Assert.Equal(@"""C:\my dir\\""", Programs.CommandLine([@"C:\my dir\"]));
        Assert.Equal(@"a\\b ""a\\\""b""", Programs.CommandLine([@"a\\b", @"a\""b"]));
    }

    [Fact]
    [Trait("Rule", "CON-84")]
    public void CON81_windows_folders_use_either_slash_and_any_case()
    {
        Assert.True(Programs.Under(@"c:\work\app\src\a.cs", @"C:\Work\App", true));
        Assert.True(Programs.Under(@"C:/Work/App", @"C:\Work\App\", true));
        Assert.False(Programs.Under(@"C:\Work\Apple", @"C:\Work\App", true));
        Assert.False(Programs.Under(@"D:\Work\App", @"C:\Work\App", true));
        Assert.True(Programs.Under("/home/u/app/x", "/home/u/app", false));
        Assert.False(Programs.Under("/home/u/App/x", "/home/u/app", false));
        Assert.False(Programs.Under("/home/u/apple", "/home/u/app", false));
    }

    [Fact]
    [Trait("Rule", "CON-84")]
    public void CON81_the_shell_is_powershell_with_no_banner_on_windows_and_a_login_shell_elsewhere()
    {
        Assert.Equal(["pwsh", "-NoLogo"], Programs.ShellArgv("pwsh", true));
        Assert.Equal([@"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe", "-NoLogo"],
            Programs.ShellArgv(@"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe", true));
        Assert.Equal(["cmd"], Programs.ShellArgv("cmd", true));
        Assert.Equal(["/bin/zsh", "-l"], Programs.ShellArgv("/bin/zsh", false));
    }

    [Fact]
    [Trait("Rule", "CON-85")]
    public void CON85_only_the_proof_that_dalan_gave_holds_and_a_console_with_none_refuses_all()
    {
        Assert.False(AgentProof.Holds(""));  // `dalan console serve` by hand
        Assert.False(AgentProof.Holds(new string('0', 64)));
        try
        {
            AgentProof.Secret = new string('a', 64);
            Assert.True(AgentProof.Holds(new string('a', 64)));
            Assert.False(AgentProof.Holds("guess"));
            Assert.False(AgentProof.Holds(""));
            Assert.False(AgentProof.Holds(new string('0', 64)));
        }
        finally
        {
            AgentProof.Secret = "";
        }

        Assert.Equal("X-Tunnel-Proof", AgentProof.Header);  // docs/CONSOLE-CONTRACT.md
    }

    [Fact]
    [Trait("Rule", "CON-463")]
    public void CON463_behind_dalan_a_reset_needs_the_agents_proof()
    {
        try
        {
            AgentProof.Secret = new string('a', 64);
            Assert.True(AgentProof.FromPage("dalan", AgentProof.Secret));
        }
        finally
        {
            AgentProof.Secret = "";
        }

        Assert.False(AgentProof.FromPage("dalan", ""));  // another program of this computer, with a cookie it made itself
        Assert.False(AgentProof.FromPage("dalan", new string('0', 64)));
        Assert.True(AgentProof.FromPage("proxy", ""));  // the gateway's own secret was checked already
    }
}
