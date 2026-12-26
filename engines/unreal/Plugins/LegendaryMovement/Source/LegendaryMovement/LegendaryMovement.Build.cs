using UnrealBuildTool;

public class LegendaryMovement : ModuleRules
{
	public LegendaryMovement(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine" });
		PrivateDependencyModuleNames.Add("LegendaryMovementLibrary");
	}
}
