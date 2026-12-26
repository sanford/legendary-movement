#pragma once

#include "Components/PrimitiveComponent.h"
#include "PhysicsEngine/BodySetup.h"
#include "LegendaryBlock.generated.h"

class FJsonValue;

/** One block of the practice world, as the engine's own collision. Made from a row of conformance/runs.json. */
UCLASS()
class ULegendaryBlock : public UPrimitiveComponent
{
	GENERATED_BODY()

public:
	virtual UBodySetup* GetBodySetup() override { return Body; }
	virtual FBoxSphereBounds CalcBounds(const FTransform& To) const override;
	/** Adds a block to an actor, or to a block that's already there. */
	static ULegendaryBlock* Add(AActor* Owner, const TArray<TSharedPtr<FJsonValue>>& Row, ULegendaryBlock* Into = nullptr);

	/** The same blocks as one mesh of triangles, which is how an imported level collides. */
	static void AddTriangles(AActor* Owner, const TArray<TSharedPtr<FJsonValue>>& Rows);
	/** The corners and triangles of one block. */
	static void Shape(const TArray<TSharedPtr<FJsonValue>>& Row, TArray<FVector>& Corners, TArray<int32>& Triangles);

	UPROPERTY() TObjectPtr<UBodySetup> Body;
	/** Its corners, for drawing. */
	TArray<FVector> Corners;
	FString Kind;
};
