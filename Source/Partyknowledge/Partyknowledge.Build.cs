using UnrealBuildTool;

public class Partyknowledge : ModuleRules
{
	public Partyknowledge(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core",
			"CoreUObject",
			"Engine",
			"InputCore"
		});

		// Phone controllers: WebSocket link to the relay server.
		PrivateDependencyModuleNames.AddRange(new string[]
		{
			"WebSockets",
			"Json"
		});
	}
}
