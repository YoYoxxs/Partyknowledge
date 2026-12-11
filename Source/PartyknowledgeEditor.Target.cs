using UnrealBuildTool;
using System.Collections.Generic;

public class PartyknowledgeEditorTarget : TargetRules
{
	public PartyknowledgeEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("Partyknowledge");
	}
}
