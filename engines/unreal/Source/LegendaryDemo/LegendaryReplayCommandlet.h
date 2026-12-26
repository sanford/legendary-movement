#pragma once

#include "Commandlets/Commandlet.h"
#include "LegendaryMovementComponent.h"
#include "LegendaryReplayCommandlet.generated.h"

/** Replays conformance/runs.json through Unreal's collision: UnrealEditor-Cmd LegendaryDemo.uproject -run=LegendaryReplay -nullrhi */
UCLASS()
class ULegendaryReplayCommandlet : public UCommandlet
{
	GENERATED_BODY()

public:
	virtual int32 Main(const FString& Arguments) override;

private:
	UFUNCTION() void Heard(ELegendaryEvent Event, float Speed, float Value);
	TArray<FString> Seen;
};
