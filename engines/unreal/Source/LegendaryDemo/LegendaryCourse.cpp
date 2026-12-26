#include "LegendaryCourse.h"
#include "Dom/JsonObject.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"
#include "LegendaryMovementComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "ProceduralMeshComponent.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

using FRow = TArray<TSharedPtr<FJsonValue>>;
static FVector Vec(const FRow& A, int32 I = 0) { return FVector(A[I]->AsNumber(), A[I + 1]->AsNumber(), A[I + 2]->AsNumber()); }
static FVector Ahead(double Yaw) { return FVector(-FMath::Sin(Yaw), 0, -FMath::Cos(Yaw)); }
static double Flat(const FVector& A, const FVector& B) { return A.X * B.X + A.Z * B.Z; }

bool FLegendaryCourse::Load()
{
	FString Text;
	if (!FFileHelper::LoadFileToString(Text, *(FPaths::ProjectContentDir() / TEXT("Course/course.json"))) || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Data)) return false;
	for (const TSharedPtr<FJsonValue>& V : Data->GetArrayField(TEXT("sections")))
	{
		const TSharedPtr<FJsonObject> O = V->AsObject();
		Sections.Add({ O->GetStringField(TEXT("name")), O->GetStringField(TEXT("tip")), Vec(O->GetArrayField(TEXT("at"))), Vec(O->GetArrayField(TEXT("spawn"))),
			O->GetNumberField(TEXT("yaw")), O->GetNumberField(TEXT("half")), O->GetNumberField(TEXT("fallY")) });
	}
	for (const TSharedPtr<FJsonValue>& V : Data->GetArrayField(TEXT("pads")))
	{
		const TSharedPtr<FJsonObject> O = V->AsObject();
		const FRow& Half = O->GetArrayField(TEXT("half"));
		Pads.Add({ O->GetStringField(TEXT("type")), Vec(O->GetArrayField(TEXT("at"))), O->GetNumberField(TEXT("yaw")), Half[0]->AsNumber(), Half[1]->AsNumber(),
			O->GetNumberField(TEXT("radius")), O->GetNumberField(TEXT("speed")), O->GetNumberField(TEXT("up")) });
	}
	const TSharedPtr<FJsonObject> S = Data->GetObjectField(TEXT("start"));
	Start = Vec(S->GetArrayField(TEXT("pos"))); StartYaw = S->GetNumberField(TEXT("yaw"));
	return Sections.Num() > 0;
}

void FLegendaryCourse::Build(AActor* Stage, bool bDraw) const
{
	static const TMap<FString, FLinearColor> Colours = {
		{ TEXT("floor"), FLinearColor(0.05f, 0.35f, 0.9f) }, { TEXT("ramp"), FLinearColor(0.1f, 0.7f, 0.9f) }, { TEXT("chute"), FLinearColor(0.1f, 0.8f, 0.65f) },
		{ TEXT("wall"), FLinearColor(0.75f, 0.08f, 0.9f) }, { TEXT("climb"), FLinearColor(1, 0.4f, 0.05f) }, { TEXT("prop"), FLinearColor(1, 0.08f, 0.25f) },
		{ TEXT("light"), FLinearColor(0.2f, 1, 0.45f) }, { TEXT("finish"), FLinearColor::White }, { TEXT("pad"), FLinearColor(1, 0.8f, 0.15f) } };
	UMaterialInterface* Neon = bDraw ? LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Course/Neon.Neon")) : nullptr;
	auto Add = [&](const FString& Kind, const TArray<FVector>& Points, const TArray<FVector>& Normals, const TArray<int32>& Triangles)
	{
		UProceduralMeshComponent* Mesh = NewObject<UProceduralMeshComponent>(Stage);
		Mesh->bUseComplexAsSimpleCollision = true;
		Mesh->SetCollisionProfileName(TEXT("BlockAll"));
		// A grapple's target stops the rope, which looks along Visibility, but never the player.
		if (Kind == TEXT("light")) Mesh->SetCollisionResponseToChannel(ECC_Pawn, ECR_Ignore);
		Mesh->RegisterComponent();
		if (!Stage->GetRootComponent()) Stage->SetRootComponent(Mesh);
		Mesh->CreateMeshSection_LinearColor(0, Points, Triangles, Normals, {}, TArray<FLinearColor>(), {}, Kind != TEXT("pad"));
		if (const FLinearColor* Colour = Colours.Find(Kind); Colour && Neon)
		{
			UMaterialInstanceDynamic* Paint = UMaterialInstanceDynamic::Create(Neon, Mesh);
			Paint->SetVectorParameterValue(TEXT("Color"), *Colour);
			Paint->SetScalarParameterValue(TEXT("Glow"), Kind == TEXT("light") || Kind == TEXT("pad") || Kind == TEXT("finish") ? 1 : 0);
			Mesh->SetMaterial(0, Paint);
		}
	};
	for (const auto& Group : Data->GetObjectField(TEXT("groups"))->Values)
	{
		const TSharedPtr<FJsonObject> O = Group.Value->AsObject();
		const FRow &P = O->GetArrayField(TEXT("points")), &N = O->GetArrayField(TEXT("normals"));
		TArray<FVector> Points, Normals;
		TArray<int32> Triangles;
		for (int32 I = 0; I < P.Num(); I += 3) { Points.Add(ToUnreal(Vec(P, I))); Normals.Add(ToUnreal(Vec(N, I)).GetSafeNormal()); }
		for (const TSharedPtr<FJsonValue>& T : O->GetArrayField(TEXT("triangles"))) Triangles.Add(int32(T->AsNumber()));
		Add(FString(Group.Key), Points, Normals, Triangles);
	}
	if (!bDraw) return;
	TArray<FVector> Points, Normals;
	TArray<int32> Triangles;
	for (const TSharedPtr<FJsonValue>& V : Data->GetArrayField(TEXT("pads")))
	{
		const TSharedPtr<FJsonObject> O = V->AsObject();
		const FVector At = Vec(O->GetArrayField(TEXT("at")));
		const FVector F = Ahead(O->GetNumberField(TEXT("yaw"))), R(-F.Z, 0, F.X);
		if (O->GetStringField(TEXT("type")) == TEXT("ring"))
		{
			const double Radius = O->GetNumberField(TEXT("radius"));
			for (int32 I = 0; I < 32; I++)
			{
				const int32 First = Points.Num();
				for (const int32 J : { I, I + 1 }) for (const double Size : { Radius, Radius + 10 })
				{
					const double Turn = J * PI / 16;
					Points.Add(ToUnreal(At + (R * FMath::Cos(Turn) + FVector(0, 1, 0) * FMath::Sin(Turn)) * Size)); Normals.Add(ToUnreal(-F).GetSafeNormal());
				}
				Triangles.Append({ First, First + 1, First + 2, First + 1, First + 3, First + 2, First, First + 2, First + 1, First + 1, First + 2, First + 3 });
			}
			continue;
		}
		const FRow& Half = O->GetArrayField(TEXT("half"));
		const double W = Half[0]->AsNumber(), L = Half[1]->AsNumber(), Rise = O->GetNumberField(TEXT("rise")), Tilt = O->GetNumberField(TEXT("tilt"));
		// Three arrows pointing the way it sends you, lying just above the floor.
		for (int32 I = 0; I < 3; I++)
		{
			const int32 First = Points.Num();
			for (const FVector2D& C : { FVector2D(-1, -1), FVector2D(0, -0.4), FVector2D(1, -1), FVector2D(1, -0.6), FVector2D(0, 0), FVector2D(-1, -0.6) })
			{
				const double Across = C.X * W * 0.8, Along = (C.Y + 0.5) * L * 0.9 + (I - 1) * L * 0.6;
				Points.Add(ToUnreal(At + R * Across + F * Along + FVector(0, 2.5 + Rise * Along + Tilt * Across, 0))); Normals.Add(FVector::UpVector);
			}
			for (const auto& T : { FIntVector(0, 1, 4), FIntVector(0, 4, 5), FIntVector(1, 2, 3), FIntVector(1, 3, 4) })
				Triangles.Append({ First + T.X, First + T.Y, First + T.Z, First + T.X, First + T.Z, First + T.Y });
		}
	}
	Add(TEXT("pad"), Points, Normals, Triangles);
}

void FLegendaryCourse::Begin(ULegendaryMovementComponent* Move)
{
	Move->RopeChannel = ECC_Visibility;
	for (const auto& Rule : Data->GetObjectField(TEXT("rules"))->Values) Move->SetParameter(FString(Rule.Key), Rule.Value->AsNumber());
	Section = -1; Time = 0; Falls = 0; Was = Start;
	Move->Place(ToUnreal(Start));
}

FLegendaryCourse::EHappened FLegendaryCourse::AfterStep(ULegendaryMovementComponent* Move)
{
	const FVector Now = FromUnreal(Move->Feet()), From = Was;
	Was = Now;
	for (const FPad& Pad : Pads)
	{
		const FVector F = Ahead(Pad.Yaw), D = Now - Pad.At;
		const double Along = Flat(D, F), Across = D.Z * F.X - D.X * F.Z;
		FVector Velocity = FromUnreal(Move->Velocity());
		const double Going = Flat(Velocity, F);
		auto Send = [&](double Speed) { Velocity += F * FMath::Max(0.0, Speed - Going); };
		if (Pad.Type == TEXT("ring"))
		{
			if (!(Flat(From - Pad.At, F) < 0 && Along >= 0) || FMath::Sqrt(FMath::Square(Across) + FMath::Square(D.Y + 36)) > Pad.Radius) continue;
		}
		else
		{
			if (!Move->IsGrounded() || FMath::Abs(Across) > Pad.Across || FMath::Abs(Along) > Pad.Along || FMath::Abs(D.Y) > 40) continue;
			if (Pad.Type == TEXT("boost"))
			{
				Send(FMath::Min(Pad.Speed, Going + 4500.0 / 60));
				Move->Launch(ToUnreal(Velocity));
				Move->KeepSliding();
				continue;
			}
		}
		Send(Pad.Speed);
		Velocity.Y = FMath::Max(Velocity.Y, Pad.Up);
		Move->Launch(ToUnreal(Velocity));
		Move->RestoreAir();
	}

	EHappened Happened = EHappened::Nothing;
	if (Section >= 0) Time += 1.0 / 60;
	const int32 Next = (Section + 1) % Sections.Num();
	const FSection& Gate = Sections[Next];
	const FVector F = Ahead(Gate.Yaw), Side(-F.Z, 0, F.X);
	const double A = Flat(From - Gate.At, F), B = Flat(Now - Gate.At, F);
	if (A < 0 && B >= 0)
	{
		const double K = A / (A - B), Left = (1 - K) / 60;
		const FVector Hit = FMath::Lerp(From, Now, K);
		if (Hit.Y >= Gate.At.Y - 60 && FMath::Abs(Flat(Hit - Gate.At, Side)) <= Gate.Half)
		{
			Happened = Next ? EHappened::Section : Section < 0 ? EHappened::Start : EHappened::Lap;
			if (Happened == EHappened::Lap) { Last = Time - Left; Laps++; Best = Best > 0 ? FMath::Min(Best, Last) : Last; }
			if (!Next) { Time = Left; Falls = 0; }
			Section = Next;
		}
	}
	const FSection& Here = Sections[FMath::Max(0, Section)];
	if (Now.Y < Here.FallY)
	{
		Falls++;
		Was = Section < 0 ? Start : Here.Spawn;
		Move->Place(ToUnreal(Was));
		return EHappened::Fall;
	}
	return Happened;
}
