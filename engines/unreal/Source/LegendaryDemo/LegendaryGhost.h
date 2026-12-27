#pragma once

#include "GameFramework/SaveGame.h"
#include "LegendaryGhost.generated.h"

struct FLegendaryLights;

/** A lap to race against: where you were, which way you looked, what you were doing and what your rope held, every third tick. As in src/records.js. */
USTRUCT()
struct FLegendaryGhost
{
	GENERATED_BODY()

	enum EDoing : uint8 { Run, Air, Slide, WallLeft, WallRight, Climb, Rope, Count };

	UPROPERTY() double First = 0;
	UPROPERTY() TArray<FVector> At;
	UPROPERTY() TArray<float> Yaw;
	UPROPERTY() TArray<uint8> Doing;
	UPROPERTY() TArray<FVector> Hooks; // where the rope held, or nothing (zero)

	void Begin(double Time) { *this = FLegendaryGhost(); First = Time; }
	/** Call every tick of a lap. */
	void Record(const FVector& Feet, double Facing, EDoing What, const FVector& Hook);
	/** A runner made of light, this far into the lap. It thins out near you, so it's never in the way. As in src/ghost.js. */
	void Draw(FLegendaryLights& Lights, double Time, const FVector& Eye);

private:
	int32 Ticks = 0;
	TArray<double> Far; // how far it had gone by each position, so its legs keep pace
};

/** Choices that outlive the course. */
UCLASS()
class ULegendaryChoices : public USaveGame
{
	GENERATED_BODY()

public:
	UPROPERTY() int32 PadLayout = 0;

	static ULegendaryChoices* Open();
	void Save();
};

/** Your best laps on one version of the course. */
UCLASS()
class ULegendaryRecords : public USaveGame
{
	GENERATED_BODY()

public:
	UPROPERTY() TArray<double> Times;  // best first
	UPROPERTY() TArray<double> Splits; // of the best
	UPROPERTY() FLegendaryGhost Ghost; // of the best

	static ULegendaryRecords* Open(int32 Version);
	void Add(double Time, const TArray<double>& Sections, const FLegendaryGhost& Lap);

private:
	FString Slot;
};
