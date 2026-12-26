using System.IO;
using UnrealBuildTool;

// The Rust library, built by setup.sh into lib/<platform>.
public class LegendaryMovementLibrary : ModuleRules
{
	public LegendaryMovementLibrary(ReadOnlyTargetRules Target) : base(Target)
	{
		Type = ModuleType.External;
		PublicSystemIncludePaths.Add(Path.Combine(ModuleDirectory, "include"));
		bool bWindows = Target.Platform == UnrealTargetPlatform.Win64;
		string Library = Path.Combine(ModuleDirectory, "lib", Target.Platform.ToString(), bWindows ? "legendary_movement.lib" : "liblegendary_movement.a");
		if (!File.Exists(Library)) throw new BuildException("Run engines/unreal/setup.sh first: " + Library + " is missing");
		PublicAdditionalLibraries.Add(Library);
		if (bWindows) PublicSystemLibraries.AddRange(new[] { "ntdll.lib", "userenv.lib", "ws2_32.lib" });
	}
}
