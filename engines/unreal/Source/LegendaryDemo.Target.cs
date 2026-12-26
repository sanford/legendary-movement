using UnrealBuildTool;

public class LegendaryDemoTarget : TargetRules
{
	public LegendaryDemoTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("LegendaryDemo");
	}
}
