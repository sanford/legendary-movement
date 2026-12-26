#pragma once

#include "CoreMinimal.h"

class AActor;
class ULegendaryMovementComponent;

/** The speed course from src/course.js, and the rules of src/race.js. Everything in here is in inches, Y up, like the file. */
struct FLegendaryCourse
{
	struct FSection { FString Name, Tip; FVector At, Spawn; double Yaw, Half, FallY; };
	struct FPad { FString Type; FVector At; double Yaw, Across, Along, Radius, Speed, Up; };
	enum class EHappened { Nothing, Start, Section, Lap, Fall };

	bool Load();
	/** Adds the course to an actor. bDraw also gives it materials. */
	void Build(AActor* Stage, bool bDraw) const;
	/** Applies the course's rules and puts the player at the start. */
	void Begin(ULegendaryMovementComponent* Move);
	/** Call after every step. On a fall, the player has been put back. */
	EHappened AfterStep(ULegendaryMovementComponent* Move);

	static FVector ToUnreal(const FVector& V) { return FVector(-V.Z, V.X, V.Y) * 2.54; }
	static FVector FromUnreal(const FVector& V) { return FVector(V.Y, V.Z, -V.X) / 2.54; }
	static FRotator Facing(double Yaw) { return FRotator(0, -FMath::RadiansToDegrees(Yaw), 0); }

	TArray<FSection> Sections;
	TArray<FPad> Pads;
	FVector Start = FVector::ZeroVector;
	double StartYaw = 0;
	int32 Section = -1, Laps = 0, Falls = 0;
	double Time = 0, Last = 0, Best = 0;

private:
	TSharedPtr<class FJsonObject> Data;
	FVector Was = FVector::ZeroVector;
};
