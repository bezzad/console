using System.Text.Json.Nodes;

namespace Dalan.WebConsole;

static class RouteSettings
{
    static readonly Dictionary<string, (int Initial, int Low, int High)> Numbers = new()
    {
        ["quota_fresh"] = (600, 1, 86400), ["quota_low"] = (20, 1, 99), ["quota_high"] = (50, 1, 99),
        ["quota_hysteresis"] = (5, 0, 50), ["quota_unknown_slots"] = (2, 0, 20),
        ["slots_many"] = (4, 1, 20), ["slots_two"] = (2, 1, 20), ["slots_one_high"] = (2, 1, 20),
        ["queue_aging"] = (1800, 1, 604800), ["route_escalate_max"] = (2, 0, 5), ["route_min_samples"] = (5, 2, 1000),
        ["route_history"] = (500, 10, 10000), ["route_cooldown"] = (60, 0, 86400), ["route_nudges"] = (2, 0, 10),
        ["route_fix_tries"] = (2, 0, 10), ["route_start_tries"] = (3, 1, 10), ["route_catalog_cache"] = (60, 0, 3600),
        ["route_plan_short"] = (80, 1, 10000), ["route_plan_long"] = (1200, 2, 100000)
    };

    internal static JsonObject Defaults()
    {
        var o = new JsonObject
        {
            ["route_auto"] = true, ["route_planning"] = true, ["route_missing"] = "standard", ["model_tiers"] = Routing.DefaultTiers(),
            ["model_caps"] = new JsonObject(), ["route_rules"] = Routing.DefaultRules(), ["project_route_rules"] = new JsonObject()
        };
        foreach (var (key, range) in Numbers) o[key] = range.Initial;
        return o;
    }

    internal static JsonObject State(Cfg cfg)
    {
        var o = Defaults();
        foreach (var key in o.Select(x => x.Key).ToArray()) o[key] = cfg.Raw[key]?.DeepClone();
        var effective = new JsonObject();
        foreach (var m in Routing.Catalog(cfg, localModels: false))
            effective[m.Id] = new JsonObject { ["tier"] = Routing.Tiers[m.Tier], ["skills"] = J.Arr(m.Caps) };
        o["effective"] = effective;
        o["thread_max"] = cfg.ThreadMax;
        o["categories"] = J.Arr(Routing.Categories);
        o["skills"] = J.Arr(Routing.Caps);
        o["ranges"] = new JsonObject(Numbers.Select(x => KeyValuePair.Create(x.Key, (JsonNode?)new JsonArray(x.Value.Low, x.Value.High))));
        return o;
    }

    internal static string Read(Cfg cfg, JsonObject data, JsonObject changed)
    {
        foreach (var key in Defaults().Select(x => x.Key).Where(data.ContainsKey))
        {
            var value = data[key];
            string error;
            if (Numbers.TryGetValue(key, out var range))
                error = value is JsonValue v && v.TryGetValue(out long n) && n >= range.Low && n <= range.High ? "" : "outside range";
            else error = key switch
            {
                "route_auto" or "route_planning" => value is JsonValue b && b.TryGetValue(out bool _) ? "" : "expected a switch",
                "route_missing" => Routing.TierOf(value.Text()) != 0 ? "" : "unknown tier",
                "route_rules" => Routing.CheckRules(value),
                "project_route_rules" => value is JsonObject projects && projects.Count <= 200 && projects.All(pair =>
                    pair.Key.Length is > 0 and <= 200 && Routing.CheckRules(pair.Value).Length == 0) ? "" : "invalid project or rule",
                _ => Routing.CheckMap(value, key == "model_caps")
            };
            if (error != "") return $"{key}: {error}";
            changed[key] = value?.DeepClone();
        }
        long Get(string key) => changed.Long(key, cfg.Raw.Long(key));
        if (Get("quota_low") >= Get("quota_high") || Get("quota_high") + Get("quota_hysteresis") >= 100) return "check quota thresholds";
        return Get("route_plan_short") >= Get("route_plan_long") ? "route_plan_short must be below route_plan_long" : "";
    }
}
