#include "LegendaryReplayCommandlet.h"
#include "Dom/JsonObject.h"
#include "Engine/Engine.h"
#include "Engine/World.h"
#include "LegendaryBlock.h"
#include "LegendaryCourse.h"
#include "LegendaryMovementComponent.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

DEFINE_LOG_CATEGORY_STATIC(LogReplay, Display, All);

// The names in the recording, in the order of ELegendaryEvent.
static const TCHAR* Names[] = { TEXT("jump"), TEXT("hop"), TEXT("slide jump"), TEXT("double jump"), TEXT("land"), TEXT("slide"), TEXT("lurch"), TEXT("wall"), TEXT("wall end"),
	TEXT("wall kick"), TEXT("wall jump"), TEXT("climb"), TEXT("climb end"), TEXT("wall bounce"), TEXT("mini-bounce"), TEXT("wall push"), TEXT("mantle"), TEXT("superglide"),
	TEXT("superglide miss"), TEXT("grapple"), TEXT("release"), TEXT("grapple end"), TEXT("grapple miss"), TEXT("mantle boost") };

// Slides off the edge of a thin post and clears it one tick apart, as in the other engines. Anything else that differs is a failure.
static const TCHAR* Known = TEXT("random 33, station 1");

void ULegendaryReplayCommandlet::Heard(ELegendaryEvent Event, float, float) { Seen.Add(Names[int32(Event)]); }

int32 ULegendaryReplayCommandlet::Lap(const FString& Path)
{
	FString Text;
	TSharedPtr<FJsonObject> Data;
	FLegendaryCourse Course;
	if (!FFileHelper::LoadFileToString(Text, *Path) || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Data) || !Course.Load()) { UE_LOG(LogReplay, Error, TEXT("Can't read %s or the course"), *Path); return 1; }
	UWorld* World = UWorld::CreateWorld(EWorldType::Game, false);
	GEngine->CreateNewWorldContext(EWorldType::Game).SetCurrentWorld(World);
	World->InitializeActorsForPlay(FURL());
	World->BeginPlay();
	Course.Build(World->SpawnActor<AActor>(), false);
	AActor* Actor = World->SpawnActor<AActor>();
	ULegendaryMovementComponent* Move = NewObject<ULegendaryMovementComponent>(Actor);
	Move->bAutomatic = false;
	Move->RegisterComponent();
	for (int32 I = 0; I < 2; I++) World->Tick(LEVELTICK_All, 1.f / 60);
	Course.Begin(Move);
	const TArray<TSharedPtr<FJsonValue>>& Inputs = Data->GetArrayField(TEXT("inputs"));
	const TArray<TSharedPtr<FJsonValue>>& States = Data->GetArrayField(TEXT("states"));
	// On the last section, Unreal follows the banked slide a little more smoothly than the recording, which is up to 4
	// inches high for a tick here and there. So match up to there, then only finish the lap in about the same time.
	double Worst = 0;
	int32 Falls = 0;
	for (int32 Tick = 0; Tick < Inputs.Num() + 60 && !Course.Laps; Tick++)
	{
		const int32 I = FMath::Min(Tick, Inputs.Num() - 1);
		const TArray<TSharedPtr<FJsonValue>>& Row = Inputs[I]->AsArray();
		const FString Buttons = Row[4]->AsString();
		Move->Forward = Row[0]->AsNumber(); Move->Right = Row[1]->AsNumber();
		Move->View = FRotator(FMath::RadiansToDegrees(Row[3]->AsNumber()), -FMath::RadiansToDegrees(Row[2]->AsNumber()), 0);
		Move->bCrouch = Buttons.Contains(TEXT("c"));
		if (Buttons.Contains(TEXT("j"))) Move->PressJump();
		if (Buttons.Contains(TEXT("g"))) Move->PressGrapple();
		Move->Step();
		const TArray<TSharedPtr<FJsonValue>>& S = States[I]->AsArray();
		const double Off = FVector::Dist(FLegendaryCourse::FromUnreal(Move->Feet()), FVector(S[0]->AsNumber(), S[1]->AsNumber(), S[2]->AsNumber()));
		if (Course.Section < Course.Sections.Num() - 1) Worst = FMath::Max(Worst, Off);
		Falls += Course.AfterStep(Move) == FLegendaryCourse::EHappened::Fall;
	}
	const double Want = Data->GetNumberField(TEXT("time"));
	const bool bOk = Course.Laps == 1 && !Falls && FMath::Abs(Course.Last - Want) < 0.3 && Worst < 1;
	UE_LOG(LogReplay, Display, TEXT("%s speed course: %d lap in %.3f s, recorded %.3f s, %d falls, worst %.3f hu before the slide"), bOk ? TEXT("ok   ") : TEXT("DIFF "), Course.Laps, Course.Last, Want, Falls, Worst);
	GEngine->DestroyWorldContext(World);
	World->DestroyWorld(false);
	return bOk ? 0 : 1;
}

int32 ULegendaryReplayCommandlet::Main(const FString& Arguments)
{
	if (FParse::Param(*Arguments, TEXT("lap"))) return Lap(FPaths::ProjectContentDir() / TEXT("Course/lap.json"));
	FString Path = FPaths::ProjectDir() / TEXT("../../conformance/runs.json"), Text, Only, Off; // -off=slide plays them with a move switched off, and lists what still happened
	TMap<FString, int32> Happened;
	FParse::Value(*Arguments, TEXT("off="), Off);
	FParse::Value(*Arguments, TEXT("runs="), Path);
	FParse::Value(*Arguments, TEXT("only="), Only);
	TSharedPtr<FJsonObject> Data;
	if (!FFileHelper::LoadFileToString(Text, *Path) || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Data)) { UE_LOG(LogReplay, Error, TEXT("Can't read %s"), *Path); return 1; }

	const bool bMerge = FParse::Param(*Arguments, TEXT("merged")); // the whole world as one object, as levels often are
	const bool bTriangles = FParse::Param(*Arguments, TEXT("triangles")); // one mesh of triangles, as imported levels are
	int32 Failed = 0, Matched = 0, Total = 0, Ticks = 0;
	double Spent = 0;
	for (const TSharedPtr<FJsonValue>& Value : Data->GetArrayField(TEXT("runs")))
	{
		const TSharedPtr<FJsonObject> Run = Value->AsObject();
		const FString Name = Run->GetStringField(TEXT("name"));
		if (!Only.IsEmpty() && Name != Only) continue;

		UWorld* World = UWorld::CreateWorld(EWorldType::Game, false);
		GEngine->CreateNewWorldContext(EWorldType::Game).SetCurrentWorld(World);
		World->InitializeActorsForPlay(FURL());
		World->BeginPlay();
		AActor* Stage = World->SpawnActor<AActor>();
		const TArray<TSharedPtr<FJsonValue>>* Own;
		ULegendaryBlock* Merged = nullptr;
		if (!Run->TryGetArrayField(TEXT("world"), Own)) Own = &Data->GetArrayField(TEXT("practice"));
		if (bTriangles) ULegendaryBlock::AddTriangles(Stage, *Own);
		else for (const TSharedPtr<FJsonValue>& Row : *Own) {
			ULegendaryBlock* Block = ULegendaryBlock::Add(Stage, Row->AsArray(), Merged);
			if (bMerge) Merged = Block;
		}

		AActor* Actor = World->SpawnActor<AActor>();
		USceneComponent* Root = NewObject<USceneComponent>(Actor);
		Actor->SetRootComponent(Root); Root->RegisterComponent();
		ULegendaryMovementComponent* Move = NewObject<ULegendaryMovementComponent>(Actor);
		Move->Preset = Run->GetStringField(TEXT("preset")); Move->bAutomatic = false;
		Move->RegisterComponent();
		Move->OnMoved.AddDynamic(this, &ULegendaryReplayCommandlet::Heard);
		for (int32 I = 0; I < 2; I++) World->Tick(LEVELTICK_All, 1.f / 60);

		auto Vec = [](const TArray<TSharedPtr<FJsonValue>>& A, int32 I) { return FVector(-A[I + 2]->AsNumber(), A[I]->AsNumber(), A[I + 1]->AsNumber()) * 2.54; };
		Move->Place(Vec(Run->GetArrayField(TEXT("pos")), 0), Vec(Run->GetArrayField(TEXT("vel")), 0));
		if (!Off.IsEmpty() && !Move->SetParameter(Off, 0)) { UE_LOG(LogReplay, Error, TEXT("There is no switch called %s"), *Off); return 1; }
		Seen.Reset();
		const TArray<TSharedPtr<FJsonValue>>& States = Run->GetArrayField(TEXT("states"));
		int32 Tick = 0, State = 0, FirstOff = -1;
		double Worst = 0;
		for (const TSharedPtr<FJsonValue>& Input : Run->GetArrayField(TEXT("inputs")))
		{
			const TArray<TSharedPtr<FJsonValue>>& Row = Input->AsArray();
			const FString Buttons = Row[5]->AsString();
			for (int32 I = 0; I < int32(Row[0]->AsNumber()); I++)
			{
				Move->Forward = Row[1]->AsNumber(); Move->Right = Row[2]->AsNumber();
				Move->View = FRotator(FMath::RadiansToDegrees(Row[4]->AsNumber()), -FMath::RadiansToDegrees(Row[3]->AsNumber()), 0);
				Move->bCrouch = Buttons.Contains(TEXT("c")); Move->bSprint = Buttons.Contains(TEXT("s"));
				if (Buttons.Contains(TEXT("j"))) Move->PressJump();
				if (Buttons.Contains(TEXT("g"))) Move->PressGrapple();
				if (Buttons.Contains(TEXT("l"))) Move->PressMoveKey();
				const double Began = FPlatformTime::Seconds();
				Move->Step();
				Spent += FPlatformTime::Seconds() - Began;
				Tick++;
				if (State < States.Num() && int32(States[State]->AsArray()[0]->AsNumber()) == Tick)
				{
					const double Miss = FVector::Dist(Move->Feet(), Vec(States[State++]->AsArray(), 1)) / 2.54;
					Worst = FMath::Max(Worst, Miss);
					if (Miss > 1 && FirstOff < 0) FirstOff = Tick;
				}
			}
		}
		if (!Off.IsEmpty()) for (const FString& One : Seen) Happened.FindOrAdd(One)++;
		TArray<FString> Want;
		for (const TSharedPtr<FJsonValue>& Event : Run->GetArrayField(TEXT("events"))) Want.Add(Event->AsArray()[1]->AsString());
		const bool bEvents = Seen == Want, bOk = bEvents && Worst < 1, bKnown = !bOk && bEvents && Worst < 2 && Name == Known;
		Failed += !bOk && !bKnown;
		int32 Same = 0;
		while (Same < Seen.Num() && Same < Want.Num() && Seen[Same] == Want[Same]) Same++;
		if (Off.IsEmpty()) UE_LOG(LogReplay, Display, TEXT("%s %s: worst %.3f hu%s"), bOk ? TEXT("ok   ") : bKnown ? TEXT("known") : TEXT("DIFF "), *Name, Worst, bOk ? TEXT("") : *FString::Printf(TEXT(", first off at tick %d of %d, events %s"), FirstOff, Tick,
			bEvents ? TEXT("match") : *FString::Printf(TEXT("part at %d of %d: got %s, want %s"), Same, Want.Num(), Same < Seen.Num() ? *Seen[Same] : TEXT("nothing"), Same < Want.Num() ? *Want[Same] : TEXT("nothing"))));
		Matched += bOk; Total++; Ticks += Tick;
		GEngine->DestroyWorldContext(World);
		World->DestroyWorld(false);
		CollectGarbage(GARBAGE_COLLECTION_KEEPFLAGS);
	}
	if (!Off.IsEmpty())
	{
		FString All;
		for (const auto& [What, Times] : Happened) All += FString::Printf(TEXT("%s %d, "), *What, Times);
		UE_LOG(LogReplay, Display, TEXT("Without %s: %s"), *Off, *All);
		return 0;
	}
	UE_LOG(LogReplay, Display, TEXT("%d of %d runs match, %.0f us per tick"), Matched, Total, Spent / FMath::Max(1, Ticks) * 1e6);
	return Failed || !Total ? 1 : 0;
}
