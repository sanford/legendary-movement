using UnrealBuildTool;

public class LegendaryDemoEditorTarget : TargetRules
{
	public LegendaryDemoEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("LegendaryDemo");
	}
}
