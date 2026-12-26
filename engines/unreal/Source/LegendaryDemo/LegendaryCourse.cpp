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
			O->GetNumberField(TEXT("radius")), O->GetNumberField(TEXT("speed")), O->GetNumberField(TEXT("up")), O->GetNumberField(TEXT("rise")), O->GetNumberField(TEXT("tilt")) });
	}
	for (const TSharedPtr<FJsonValue>& V : Data->GetArrayField(TEXT("targets"))) Targets.Add(Vec(V->AsArray()));
	const TSharedPtr<FJsonObject> S = Data->GetObjectField(TEXT("start"));
	Version = Data->GetIntegerField(TEXT("version"));
	Start = Vec(S->GetArrayField(TEXT("pos"))); StartYaw = S->GetNumberField(TEXT("yaw"));
	return Sections.Num() > 0;
}

void FLegendaryCourse::Build(AActor* Stage, bool bDraw) const
{
	// Each kind has a pattern as well as a colour, so colour is never the only clue. The same as in src/render.js.
	struct FLook { FLinearColor Colour; int32 Pattern; };
	static const TMap<FString, FLook> Looks = {
		{ TEXT("floor"), { FLinearColor(0.16f, 0.55f, 1), 0 } }, { TEXT("wall"), { FLinearColor(1, 0.14f, 0.72f), 1 } }, { TEXT("prop"), { FLinearColor(1, 0.22f, 0.12f), 2 } },
		{ TEXT("light"), { FLinearColor(0.5f, 1, 0.2f), 3 } }, { TEXT("ramp"), { FLinearColor(1, 0.62f, 0.08f), 4 } }, { TEXT("finish"), { FLinearColor(0.85f, 1, 1), 5 } },
		{ TEXT("climb"), { FLinearColor(0.52f, 0.3f, 1), 6 } }, { TEXT("chute"), { FLinearColor(1, 0.62f, 0.08f), 7 } } };
	UMaterialInterface* Neon = bDraw ? LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Course/Neon.Neon")) : nullptr;
	for (const auto& Group : Data->GetObjectField(TEXT("groups"))->Values)
	{
		const FString Kind(Group.Key);
		const TSharedPtr<FJsonObject> O = Group.Value->AsObject();
		const FRow &P = O->GetArrayField(TEXT("points")), &N = O->GetArrayField(TEXT("normals")), &E = O->GetArrayField(TEXT("edges")), &S = O->GetArrayField(TEXT("along"));
		TArray<FVector> Points, Normals;
		TArray<FVector2D> EdgeA, EdgeB, Track; // how far each corner is from the sides of its face, and how far along the course, for the lights
		TArray<int32> Triangles;
		for (int32 I = 0; I < S.Num(); I++)
		{
			Points.Add(ToUnreal(Vec(P, I * 3))); Normals.Add(ToUnreal(Vec(N, I * 3)).GetSafeNormal());
			EdgeA.Add(FVector2D(E[I * 4]->AsNumber(), E[I * 4 + 1]->AsNumber())); EdgeB.Add(FVector2D(E[I * 4 + 2]->AsNumber(), E[I * 4 + 3]->AsNumber()));
			const double Whole = FMath::FloorToDouble(S[I]->AsNumber() / 256); // in two parts, because these are stored in 16 bits
			Track.Add(FVector2D(Whole, S[I]->AsNumber() - Whole * 256));
		}
		for (const TSharedPtr<FJsonValue>& T : O->GetArrayField(TEXT("triangles"))) Triangles.Add(int32(T->AsNumber()));

		UProceduralMeshComponent* Mesh = NewObject<UProceduralMeshComponent>(Stage);
		Mesh->bUseComplexAsSimpleCollision = true;
		Mesh->SetCollisionProfileName(TEXT("BlockAll"));
		// A grapple's target stops the rope, which looks along Visibility, but never the player.
		if (Kind == TEXT("light")) Mesh->SetCollisionResponseToChannel(ECC_Pawn, ECR_Ignore);
		Mesh->RegisterComponent();
		if (!Stage->GetRootComponent()) Stage->SetRootComponent(Mesh);
		Mesh->CreateMeshSection_LinearColor(0, Points, Triangles, Normals, EdgeA, EdgeB, Track, {}, {}, {}, true);
		if (const FLook* Look = Looks.Find(Kind); Look && Neon)
		{
			UMaterialInstanceDynamic* Paint = UMaterialInstanceDynamic::Create(Neon, Mesh);
			Paint->SetVectorParameterValue(TEXT("Color"), Look->Colour);
			Paint->SetScalarParameterValue(TEXT("Kind"), Look->Pattern);
			Mesh->SetMaterial(0, Paint);
		}
	}
}

void FLegendaryCourse::Begin(ULegendaryMovementComponent* Move)
{
	Move->RopeChannel = ECC_Visibility;
	for (const auto& Rule : Data->GetObjectField(TEXT("rules"))->Values) Move->SetParameter(FString(Rule.Key), Rule.Value->AsNumber());
	Section = -1; Time = 0; Falls = 0; Was = Start; Splits.Reset();
	Move->Place(ToUnreal(Start));
}

FLegendaryCourse::EHappened FLegendaryCourse::AfterStep(ULegendaryMovementComponent* Move)
{
	const FVector Now = FromUnreal(Move->Feet()), From = Was;
	Was = Now;
	Rode.Reset();
	const FPad* Under = nullptr;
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
			Under = &Pad;
			if (Pad.Type == TEXT("boost"))
			{
				Send(FMath::Min(Pad.Speed, Going + 4500.0 / 60));
				Move->Launch(ToUnreal(Velocity));
				Move->KeepSliding();
				if (On != &Pad) Rode = Pad.Type;
				continue;
			}
		}
		Send(Pad.Speed);
		Velocity.Y = FMath::Max(Velocity.Y, Pad.Up);
		Move->Launch(ToUnreal(Velocity));
		Move->RestoreAir();
		Rode = Pad.Type;
	}
	On = Under;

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
			if (Section >= 0)
			{
				double Before = 0;
				for (const double S : Splits) Before += S;
				Splits.Add(Time - Left - Before);
				Cleared.Add(Section);
			}
			LastSplits = Splits;
			if (Happened == EHappened::Lap) { Last = Time - Left; LastFalls = Falls; Laps++; WasBest = Best; if (Best <= 0 || Last < Best) { Best = Last; BestSplits = Splits; } }
			if (!Next) { Time = Left; Falls = 0; Splits.Reset(); }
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
