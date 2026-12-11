using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Reflection;
using FluentAssertions;
using HexoraITApi.Domain.Dtos;

namespace HexoraIT.Tests.Application;

public sealed class MonetaryValidationTests
{
    [Theory]
    [InlineData(typeof(CreateLicenseDto), "Cost")]
    [InlineData(typeof(UpdateLicenseDto), "Cost")]
    [InlineData(typeof(CreateContractDto), "Value")]
    [InlineData(typeof(UpdateContractDto), "Value")]
    [InlineData(typeof(CreatePlanDto), "EstimatedCost")]
    [InlineData(typeof(UpdatePlanDto), "EstimatedCost")]
    public void MonetaryBounds_AreValidInPolishCulture(Type dto, string field)
    {
        var original = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("pl-PL");
            var parameter = dto.GetConstructors().Single().GetParameters().Single(parameter => parameter.Name == field);
            var range = parameter.GetCustomAttribute<RangeAttribute>()!;
            range.IsValid(123.45m).Should().BeTrue();
            range.IsValid(9_999_999_999_999_999.99m).Should().BeTrue();
            range.IsValid(10_000_000_000_000_000m).Should().BeFalse();
        }
        finally
        {
            CultureInfo.CurrentCulture = original;
        }
    }
}
