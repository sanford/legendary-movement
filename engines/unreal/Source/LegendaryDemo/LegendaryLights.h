#pragma once

#include "CoreMinimal.h"

class UProceduralMeshComponent;
struct FLegendaryCourse;

/**
 * Everything on the course that's made of light: signs, pads, rings, the rope, trails. Rebuilt every frame as coloured triangles,
 * the way src/neon.js, rope.js and boost.js do it. In inches with Y up, like them.
 */
struct FLegendaryLights
{
	TArray<FVector> Points;
	TArray<FLinearColor> Colours;

	void Clear() { Points.Reset(); Colours.Reset(); }
	void Tri(const FVector& A, const FVector& B, const FVector& C, const FLinearColor& Colour) { Points.Append({ A, B, C }); Colours.Append({ Colour, Colour, Colour }); }
	void Quad(const FVector& A, const FVector& B, const FVector& C, const FVector& D, const FLinearColor& Colour) { Tri(A, B, C, Colour); Tri(A, C, D, Colour); }
	void Bar(const FVector& A, const FVector& B, double Width, const FVector& View, const FLinearColor& Colour);
	/** Letters Size tall, centred on At, read by someone looking the way Yaw points. */
	void Text(const FString& String, const FVector& At, double Yaw, double Size, const FLinearColor& Colour);
	/** The clock over the start line. */
	void Panel(const FLegendaryCourse& Course, double Time);
	void Pads(const FLegendaryCourse& Course, double Time);
	/** What a grapple can catch: closes up and turns white when one would. */
	void Target(const FVector& At, const FVector& Eye, bool bInReach, double Time);
	/** Age: seconds since firing. Fly: seconds the claw takes. Held: since it bit, Back: since letting go, or -1. Reach: how far out it was then. */
	struct FRope { FVector Hand, Point; double Age = 0, Fly = 0, Held = -1, Back = -1, Reach = 1, Pull = 0; };
	void Rope(const FRope& R, const FVector& Eye);
	/** The light a mantle boost leaves. Path: feet positions, one a tick since the launch. */
	void Flare(const TArray<FVector>& Path, const FVector& Velocity, double Age);
	/** Where you've been, one position a tick, oldest first. */
	void Trail(const TArray<FVector>& Path, int64 Tick);

	void Draw(UProceduralMeshComponent* Mesh);
};
