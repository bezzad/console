using System.Text.Json.Nodes;
using Dalan.WebConsole;

namespace Dalan.Console.Tests;

/// <summary>CON-505: the same Idempotency-Key with another body is 409. The sealed record keeps a hash of the body, so it must not depend
/// on the process: the value is fixed here.</summary>
public class GatewayBodyTests
{
    static string Hash(string json) => GatewayBody.Hash((JsonObject)JsonNode.Parse(json)!);

    [Fact]
    [Trait("Rule", "CON-505")]
    public void TheHashStaysTheSameAfterARestart() =>
        Assert.Equal("03d14f3e23ff9633dd4ca40ce8216ddd48676bdea950cc0fa8bdab77c496b2d0", Hash("""{"source":"bot","prompt":"A","timeout_seconds":60}"""));

    [Fact]
    [Trait("Rule", "CON-505")]
    public void OrderSpacesAndEscapesDoNotMakeAnotherBody() =>
        Assert.Equal(Hash("""{"source":"bot","prompt":"A"}"""), Hash("""{ "prompt" : "\u0041", "source" : "bot" }"""));

    [Theory]
    [Trait("Rule", "CON-505")]
    [InlineData("""{"source":"bot","prompt":"B"}""")]
    [InlineData("""{"source":"bot","prompt":"A "}""")]
    [InlineData("""{"source":"bot","prompt":"A","effort":"medium"}""")]  // a field with its default is a field that was sent
    public void AnotherBodyHasAnotherHash(string other) => Assert.NotEqual(Hash("""{"source":"bot","prompt":"A"}"""), Hash(other));
}
