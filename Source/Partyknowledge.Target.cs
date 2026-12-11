using UnrealBuildTool;
using System.Collections.Generic;

public class PartyknowledgeTarget : TargetRules
{
	public PartyknowledgeTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("Partyknowledge");
	}
}
