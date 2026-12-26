#pragma once

#include "CoreMinimal.h"

class AActor;
class ULegendaryMovementComponent;

/** The speed course from src/course.js, and the rules of src/race.js. Everything in here is in inches, Y up, like the file. */
struct FLegendaryCourse
{
	struct FSection { FString Name, Tip; FVector At, Spawn; double Yaw, Half, FallY; };
	struct FPad { FString Type; FVector At; double Yaw, Across, Along, Radius, Speed, Up, Rise, Tilt; };
	enum class EHappened { Nothing, Start, Section, Lap, Fall };

	bool Load();
	/** Adds the course to an actor. bDraw also gives it materials. */
	void Build(AActor* Stage, bool bDraw) const;
	/** Applies the course's rules and puts the player at the start. */
	void Begin(ULegendaryMovementComponent* Move);
	/** Call after every step. On a fall, the player has been put back. */
	EHappened AfterStep(ULegendaryMovementComponent* Move);

	/** Gold, Silver, Bronze or nothing, as in src/records.js. */
	static FString Medal(double Lap) { return Lap <= 0 ? TEXT("") : Lap <= 70 ? TEXT("Gold") : Lap <= 80 ? TEXT("Silver") : Lap <= 100 ? TEXT("Bronze") : TEXT(""); }

	static FVector ToUnreal(const FVector& V) { return FVector(-V.Z, V.X, V.Y) * 2.54; }
	static FVector FromUnreal(const FVector& V) { return FVector(V.Y, V.Z, -V.X) / 2.54; }
	static FRotator Facing(double Yaw) { return FRotator(0, -FMath::RadiansToDegrees(Yaw), 0); }

	TArray<FSection> Sections;
	TArray<FPad> Pads;
	TArray<FVector> Targets; // what the grapple is for, to aim at
	FVector Start = FVector::ZeroVector;
	double StartYaw = 0;
	FString Rode; // the kind of pad, strip or ring that caught you on the last step
	int32 Version = 0, Section = -1, Laps = 0, Falls = 0;
	double Time = 0, Last = 0, Best = 0;
	double WasBest = 0; // before the last lap
	int32 LastFalls = 0;
	TArray<double> Splits, BestSplits, LastSplits; // how long each section took: this lap's so far, and the best lap's
	TSet<int32> Cleared;               // sections you've got past since you arrived: no more tips there

private:
	TSharedPtr<class FJsonObject> Data;
	FVector Was = FVector::ZeroVector;
	const FPad* On = nullptr;
};
