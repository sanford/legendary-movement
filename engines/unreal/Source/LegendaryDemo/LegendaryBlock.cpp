#include "LegendaryBlock.h"
#include "Dom/JsonValue.h"
#include "GameFramework/Actor.h"
#include "ProceduralMeshComponent.h"

FBoxSphereBounds ULegendaryBlock::CalcBounds(const FTransform& To) const
{
	return FBoxSphereBounds(FBox(Corners.GetData(), FMath::Max(1, Corners.Num()))).TransformBy(To);
}

void ULegendaryBlock::Shape(const TArray<TSharedPtr<FJsonValue>>& Row, TArray<FVector>& Corners, TArray<int32>& Triangles)
{
	auto N = [&](int32 I) { return Row[I]->AsNumber(); };
	auto At = [](double X, double Y, double Z) { return FVector(-Z, X, Y) * 2.54; }; // inches, Y up, forward -Z
	TArray<TArray<int32>> Faces;
	if (Row[0]->AsString() == TEXT("box"))
	{
		const FVector Middle = At(N(1), N(2) + N(5) / 2, N(3)), Half = FVector(N(6), N(4), N(5)) * 1.27;
		const FRotator Turn(0, -FMath::RadiansToDegrees(N(7)), 0);
		for (int32 I = 0; I < 8; I++) Corners.Add(Middle + Turn.RotateVector(FVector(I & 1 ? 1 : -1, I & 2 ? 1 : -1, I & 4 ? 1 : -1) * Half));
		Faces = { { 0, 1, 3, 2 }, { 4, 5, 7, 6 }, { 0, 1, 5, 4 }, { 2, 3, 7, 6 }, { 0, 2, 6, 4 }, { 1, 3, 7, 5 } };
	}
	else
	{
		// ramp: full height at High, falling to y at Low. hood: its sloped underside rises from y at Low, under a flat top.
		const double X = N(1), Y = N(2), High = N(3), Low = N(4), Half = N(5) / 2, Top = Y + N(6);
		const bool bRamp = Row[0]->AsString() == TEXT("ramp");
		for (const double Side : { X - Half, X + Half }) Corners.Append({ At(Side, Top, High), At(Side, bRamp ? Y : Top, bRamp ? High : Low), At(Side, Y, Low) });
		Faces = { { 0, 1, 2 }, { 3, 4, 5 }, { 0, 1, 4, 3 }, { 1, 2, 5, 4 }, { 2, 0, 3, 5 } };
	}
	FVector Centre = FVector::ZeroVector;
	for (const FVector& C : Corners) Centre += C / Corners.Num();
	for (TArray<int32>& Face : Faces)
	{
		// Unreal's front faces wind clockwise.
		const FVector Out = (Corners[Face[1]] - Corners[Face[0]]) ^ (Corners[Face[2]] - Corners[Face[0]]);
		if ((Out | (Corners[Face[0]] - Centre)) > 0) Algo::Reverse(Face);
		for (int32 I = 2; I < Face.Num(); I++) Triangles.Append({ Face[0], Face[I - 1], Face[I] });
	}
}

ULegendaryBlock* ULegendaryBlock::Add(AActor* Owner, const TArray<TSharedPtr<FJsonValue>>& Row, ULegendaryBlock* Into)
{
	ULegendaryBlock* Block = Into ? Into : NewObject<ULegendaryBlock>(Owner);
	Block->Kind = Row.Last()->AsString();
	if (!Into)
	{
		Block->Body = NewObject<UBodySetup>(Block);
		Block->Body->CollisionTraceFlag = CTF_UseSimpleAsComplex;
	}
	TArray<FVector> Corners;
	TArray<int32> Triangles;
	Shape(Row, Corners, Triangles);
	if (Row[0]->AsString() == TEXT("box"))
	{
		FKBoxElem Box(Row[6]->AsNumber() * 2.54, Row[4]->AsNumber() * 2.54, Row[5]->AsNumber() * 2.54);
		Box.Center = (Corners[0] + Corners[7]) / 2;
		Box.Rotation = FRotator(0, -FMath::RadiansToDegrees(Row[7]->AsNumber()), 0);
		Block->Body->AggGeom.BoxElems.Add(Box);
	}
	else
	{
		FKConvexElem Convex;
		Convex.VertexData = Corners;
		Convex.UpdateElemBox();
		Block->Body->AggGeom.ConvexElems.Add(Convex);
		Block->Body->InvalidatePhysicsData();
		Block->Body->CreatePhysicsMeshes();
	}
	Block->Corners.Append(Corners);
	if (Into) { Block->UpdateBounds(); Block->RecreatePhysicsState(); return Block; }
	Block->SetMobility(EComponentMobility::Static);
	Block->SetCollisionProfileName(TEXT("BlockAll"));
	Block->RegisterComponent();
	return Block;
}

void ULegendaryBlock::AddTriangles(AActor* Owner, const TArray<TSharedPtr<FJsonValue>>& Rows)
{
	TArray<FVector> Points;
	TArray<int32> Triangles;
	for (const TSharedPtr<FJsonValue>& Row : Rows)
	{
		TArray<FVector> Corners;
		TArray<int32> Own;
		Shape(Row->AsArray(), Corners, Own);
		for (const int32 I : Own) Triangles.Add(Points.Num() + I);
		Points.Append(Corners);
	}
	UProceduralMeshComponent* Mesh = NewObject<UProceduralMeshComponent>(Owner);
	Mesh->bUseComplexAsSimpleCollision = true;
	Mesh->SetCollisionProfileName(TEXT("BlockAll"));
	Mesh->RegisterComponent();
	Mesh->CreateMeshSection_LinearColor(0, Points, Triangles, {}, {}, TArray<FLinearColor>(), {}, true);
}
