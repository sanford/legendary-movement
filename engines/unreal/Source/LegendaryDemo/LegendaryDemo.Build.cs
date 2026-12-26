using UnrealBuildTool;

public class LegendaryDemo : ModuleRules
{
	public LegendaryDemo(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "InputCore", "PhysicsCore", "Json", "ProceduralMeshComponent", "LegendaryMovement" });
	}
}
