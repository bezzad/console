using System.Diagnostics;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Dalan.WebConsole;

/// <summary>The supported Claude Code version and a check that says plainly when the CLI's version or its stream-json
/// output breaks the console.</summary>
static partial class Health
{
    public const string Supported = "2.1.332";  // the Claude Code version the console was tested with
    static readonly HashSet<string> Known = ["system", "assistant", "user", "result", "stream_event", "control_request", "control_response",
        "control_cancel_request", "rate_limit_event", "active_goal", "autocompact_state", "keep_alive", "tool_progress", "auth_status"];
    static readonly object Gate = new();
    static long events;
    static double lastOk;
    static readonly Dictionary<string, int> Unknown = new();
    static readonly List<JsonObject> Errors = new();

    [GeneratedRegex(@"(\d+)\.(\d+)\.(\d+)")]
    private static partial Regex Ver();

    static int[]? Parse(string? s) => Ver().Match(s ?? "") is { Success: true } m ? [int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value), int.Parse(m.Groups[3].Value)] : null;

    /// <summary>{status: ok|warn|error, installed, supported, message}</summary>
    public static JsonObject VersionCheck(Cfg cfg)
    {
        var raw = (Proc.Run([cfg.Claude, "--version"]) ?? "error: cannot run " + cfg.Claude).Trim();
        var (have, want) = (Parse(raw), Parse(Supported));
        JsonObject R(string st, string installed, string msg) => new() { ["status"] = st, ["installed"] = installed, ["supported"] = Supported, ["message"] = msg };
        if (have == null) return R("error", raw, $"Claude Code CLI not found or unreadable: {raw}");
        var v = string.Join('.', have);
        if (have[0] != want![0] || have[1] != want[1])
            return R("warn", v, $"Claude Code {v} differs from the tested {Supported} (major.minor): check `dalan console health --live`");
        return R("ok", v, have[2] != want[2] ? $"Claude Code {v} (tested {Supported}, same minor)" : $"Claude Code {v}");
    }

    public static void Seen(string kind)
    {
        lock (Gate)
        {
            events++;
            if (!Known.Contains(kind)) Unknown[kind] = Unknown.GetValueOrDefault(kind) + 1;
        }
    }

    public static void Error(string what)
    {
        lock (Gate)
        {
            Errors.Add(new JsonObject { ["t"] = Sessions.Now, ["what"] = what.Length > 300 ? what[..300] : what });
            if (Errors.Count > 20) Errors.RemoveAt(0);
        }
    }

    public static void Ok() { lock (Gate) lastOk = Sessions.Now; }

    static JsonObject Runtime()
    {
        lock (Gate)
            return new JsonObject
            {
                ["events"] = events, ["last_ok"] = lastOk,
                ["unknown"] = new JsonObject(Unknown.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value))),
                ["errors"] = new JsonArray(Errors.Select(e => (JsonNode?)e.DeepClone()).ToArray()),
            };
    }

    /// <summary>The whole report; live also runs one tiny real turn (a few tokens) through the chat's protocol.</summary>
    public static JsonObject Check(Cfg cfg, bool live = false)
    {
        var res = new JsonObject { ["version"] = VersionCheck(cfg), ["runtime"] = Runtime() };
        var bad = new List<string> { res["version"].Str("status") };
        if (live)
        {
            res["live"] = LiveProbe(cfg);
            bad.Add(res["live"].Str("status"));
        }
        if (res["runtime"].O("unknown").Count > 0) bad.Add("warn");
        res["status"] = bad.Contains("error") ? "error" : bad.Contains("warn") ? "warn" : "ok";
        return res;
    }

    static JsonObject LiveProbe(Cfg cfg, string account = Accounts.PC, int timeoutSec = 90)
    {
        var settings = Accounts.SettingsFile(new JsonObject { ["env"] = new JsonObject { ["CLAUDE_CODE_OAUTH_TOKEN"] = Accounts.Token(account) } });
        var psi = new ProcessStartInfo(cfg.Claude) { RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, WorkingDirectory = Paths.Dir(Paths.Home) };
        foreach (var a in new[] { "--settings", settings, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--permission-prompt-tool", "stdio", "--max-turns", "1" })
            psi.ArgumentList.Add(a);
        Accounts.ChildEnv(psi.Environment, account, cfg);
        var got = new HashSet<string>();
        var problems = new List<string>();
        string err;
        try
        {
            using var p = Process.Start(psi)!;
            var errTask = p.StandardError.ReadToEndAsync();
            p.StandardInput.WriteLine(J.Dump(new JsonObject { ["type"] = "control_request", ["request_id"] = "health-init", ["request"] = new JsonObject { ["subtype"] = "initialize" } }));
            p.StandardInput.WriteLine(J.Dump(new JsonObject { ["type"] = "user", ["message"] = new JsonObject { ["role"] = "user", ["content"] = "Reply with the single word: pong" } }));
            p.StandardInput.Flush();
            using var killer = new Timer(_ => { try { p.Kill(true); } catch (InvalidOperationException) { } }, null, timeoutSec * 1000, Timeout.Infinite);
            var t0 = Sessions.Now;
            string? line;
            while ((line = p.StandardOutput.ReadLine()) != null)
            {
                if (J.Obj(line) is not { } o) { problems.Add("not JSON: " + (line.Length > 80 ? line[..80] : line)); continue; }
                var t = o.Str("type");
                got.Add(t == "system" ? $"system/{o.Str("subtype")}" : t);
                if (t == "control_response" && o.O("response").Str("request_id") != "health-init") problems.Add("control_response without our request_id");
                if (t == "system" && o.Str("subtype") == "init" && o.Str("session_id").Length == 0) problems.Add("init without session_id");
                if (t == "control_request")  // the probe allows nothing
                {
                    p.StandardInput.WriteLine(J.Dump(new JsonObject
                    {
                        ["type"] = "control_response",
                        ["response"] = new JsonObject { ["subtype"] = "success", ["request_id"] = o.Str("request_id"), ["response"] = new JsonObject { ["behavior"] = "deny", ["message"] = "health check" } },
                    }));
                    p.StandardInput.Flush();
                }
                if (t == "result")
                {
                    if (o["session_id"] == null || o["subtype"] == null) problems.Add("result without session_id/subtype");
                    break;
                }
            }
            if (Sessions.Now - t0 >= timeoutSec) problems.Add("timeout");
            try { p.Kill(true); } catch (InvalidOperationException) { }
            err = errTask.Wait(2000) ? errTask.Result.Trim() : "";
        }
        catch (System.ComponentModel.Win32Exception e) { return new JsonObject { ["status"] = "error", ["message"] = e.Message }; }
        finally { Accounts.Delete(settings); }
        foreach (var need in new[] { "control_response", "system/init", "assistant", "result" })
            if (!got.Contains(need)) problems.Add($"no {need} message");
        var unknown = got.Where(t => !Known.Contains(t.Split('/')[0])).Order().ToList();
        var status = problems.Count > 0 ? "error" : unknown.Count > 0 ? "warn" : "ok";
        var msg = problems.Count > 0 ? string.Join("; ", problems) : unknown.Count > 0 ? "unknown message types: " + string.Join(", ", unknown) : "stream-json protocol OK";
        if (problems.Count > 0 && err.Length > 0) msg += $" (stderr: {(err.Length > 300 ? err[^300..] : err)})";
        return new JsonObject { ["status"] = status, ["message"] = msg, ["seen"] = J.Arr(got.Order()) };
    }
}
