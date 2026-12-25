using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

public static class RouteStats
{
    public static double Penalty(int runs, int failures, int minimum) =>
        runs < minimum ? 0 : 2d * failures / (runs + minimum);

    internal static void Record(JsonObject store, JsonObject task, string state)
    {
        // CON-412: only a task a model really worked on; a start that never ran is the infrastructure, not the model
        if (task.Str("model") == "" || task.Long("turns") == 0 || task.Long("recorded") == task.Long("dispatch")) return;
        task["recorded"] = task.Long("dispatch");
        if (store["route_stats"] is not JsonArray history) store["route_stats"] = history = [];
        var spec = task.O("spec");
        history.Add((JsonNode)new JsonObject
        {
            ["category"] = spec.Str("category", "legacy"), ["complexity"] = spec.Str("complexity", "medium"),
            ["model"] = task.Str("model"), ["tier"] = task.Long("tier"), ["effort"] = task.Str("effort"),
            ["seconds"] = task.Long("elapsed") + Math.Max(0, (long)Sessions.Now - task.Long("started")),
            ["tokens"] = task["tokens"]?.DeepClone(), ["retries"] = task.Long("dispatch") - 1,
            ["escalations"] = task.Long("escalations"), ["outcome"] = state
        });
        while (history.Count > Math.Max(1, store.O("config").Long("route_history", 500))) history.RemoveAt(0);
    }

    internal static IEnumerable<(string Category, string Size, string Model, string Effort, int Runs, int Failures, long Seconds)> Estimates(Cfg cfg)
    {
        foreach (var group in Store.Doc.A("route_stats").OfType<JsonObject>().Where(k => k.Str("outcome") != "cancelled")
            .GroupBy(k => (k.Str("category"), k.Str("complexity"), k.Str("model"), k.Str("effort"))))
        {
            var runs = group.Count();
            if (runs < cfg.Raw.Long("route_min_samples")) continue;
            var (category, size, model, effort) = group.Key;
            yield return (category, size, model, effort, runs, group.Count(k => k.Str("outcome") == "failed"),
                group.Select(k => k.Long("seconds")).Order().ElementAt(runs / 2));
        }
    }
}
