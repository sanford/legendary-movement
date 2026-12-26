#include "LegendaryRunner.h"
#include "Camera/CameraComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "Dom/JsonObject.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "LegendarySound.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "ProceduralMeshComponent.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "UObject/ConstructorHelpers.h"
#if PLATFORM_WASM
#include <emscripten.h>
#endif

static constexpr double Cm = 2.54, StepTime = 1.0 / 60;

bool ALegendaryControls::InputKey(const FInputKeyEventArgs& Args)
{
	const double V = Args.AmountDepressed;
	if (Args.Key == EKeys::Gamepad_LeftX) Left.X = V;
	else if (Args.Key == EKeys::Gamepad_LeftY) Left.Y = V;
	else if (Args.Key == EKeys::Gamepad_RightX) Right.X = V;
	else if (Args.Key == EKeys::Gamepad_RightY) Right.Y = -V; // Unreal's viewport turns this one axis over
	if (!Args.Key.IsGamepadKey()) { if (!Args.Key.IsAnalog()) bPad = false; }
	else if (!Args.Key.IsAnalog() || FMath::Abs(V) > 0.5) bPad = true;
	return Super::InputKey(Args);
}

ALegendaryRunner::ALegendaryRunner()
{
	PrimaryActorTick.bCanEverTick = true;
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Feet")));
	Move = CreateDefaultSubobject<ULegendaryMovementComponent>(TEXT("Move"));
	Move->bAutomatic = false; // stepped in Tick, after the inputs and before the camera, so nothing is a frame late
	Camera = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));
	Camera->SetupAttachment(RootComponent);
	Camera->SetUsingAbsoluteLocation(true);
	Camera->SetUsingAbsoluteRotation(true);
	// The colours are already what the screen should show, so all Unreal adds is the glow.
	FPostProcessSettings& Post = Camera->PostProcessSettings;
	Post.bOverride_ToneCurveAmount = Post.bOverride_ExpandGamut = Post.bOverride_BlueCorrection = true;
	Post.ToneCurveAmount = Post.ExpandGamut = Post.BlueCorrection = 0;
	Post.bOverride_BloomIntensity = Post.bOverride_BloomThreshold = true;
	Post.BloomIntensity = 1.2f; Post.BloomThreshold = -1;

	Glow = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Glow"));
	Glow->SetupAttachment(RootComponent);
	Glow->SetUsingAbsoluteLocation(true); Glow->SetUsingAbsoluteRotation(true); Glow->SetUsingAbsoluteScale(true);
	Glow->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Glow->SetCastShadow(false);
	Sound = CreateDefaultSubobject<ULegendarySound>(TEXT("Sound"));
	Sound->SetupAttachment(RootComponent);
	Sky = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Sky"));
	Sky->SetupAttachment(RootComponent);
	Sky->SetUsingAbsoluteLocation(true); Sky->SetUsingAbsoluteRotation(true); Sky->SetUsingAbsoluteScale(true);
	Sky->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Sky->SetCastShadow(false);
	Sky->SetWorldScale3D(FVector(6000));
	// Found here so they're packaged.
	static ConstructorHelpers::FObjectFinder<UStaticMesh> Ball(TEXT("/Engine/BasicShapes/Sphere.Sphere"));
	static ConstructorHelpers::FObjectFinder<UMaterialInterface> SkyLook(TEXT("/Game/Course/Sky.Sky")), LightLook(TEXT("/Game/Course/Light.Light")), NeonLook(TEXT("/Game/Course/Neon.Neon"));
	Sky->SetStaticMesh(Ball.Object);
	Sky->SetMaterial(0, SkyLook.Object);
	Glow->SetMaterial(0, LightLook.Object);
}

void ALegendaryRunner::BeginPlay()
{
	Super::BeginPlay();
	if (!Course.Load()) { Say(TEXT("Content/Course/course.json is missing")); MessageLeft = 1e9; SetActorTickEnabled(false); return; }
	Course.Build(GetWorld()->SpawnActor<AActor>(), true);
	Move->OnMoved.AddDynamic(this, &ALegendaryRunner::Moved);
	Records = ULegendaryRecords::Open(Course.Version);
	if (Records->Times.Num()) { Course.Best = Records->Times[0]; Course.BestSplits = Records->Splits; Rival = Records->Ghost; }
	Sound->Start();
	SkyPaint = Sky->CreateDynamicMaterialInstance(0);
#if PLATFORM_WASM
	MouseScale = MAIN_THREAD_EM_ASM_DOUBLE({ return Module["canvasScale"] > 0 ? Module["canvasScale"] : 1; });
#endif
	FString Text;
	TSharedPtr<FJsonObject> Data;
	if (FParse::Param(FCommandLine::Get(), TEXT("watch")) && FFileHelper::LoadFileToString(Text, *(FPaths::ProjectContentDir() / TEXT("Course/lap.json"))) && FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Data))
		Watch = Data->GetArrayField(TEXT("inputs"));
	Move->BeforeStep = [this]
	{
		if (Watch.Num()) { Drive(); return; }
		// Wheel up taps forward, every other step so fast scrolling gives separate taps: the usual binding for tap-strafing.
		const bool bTap = bWheel && !bWheelWas;
		bWheel = false; bWheelWas = bTap;
		const double Y = FMath::Clamp(KeyY + TapY + bTap, -1.0, 1.0), X = FMath::Clamp(KeyX + TapX, -1.0, 1.0);
		if (X || Y) { Move->Forward = Y; Move->Right = X; }
		if (bTap) Move->PressMoveKey();
		Move->bCrouch |= bCrouchTap;
		AimGrapple();
	};
	Move->AfterStep = [this]
	{
		Ticks++;
		TapX = TapY = 0; bCrouchTap = false;
		const FVector Feet = FLegendaryCourse::FromUnreal(Move->Feet());
		Trail.Add(Feet + FVector(0, 2, 0));
		if (Trail.Num() > 3600) Trail.RemoveAt(0, 1, EAllowShrinking::No);
		if (!Move->IsGrounded() && Ticks - FlareAt < 66) FlarePath.Add(Feet);
		if (Move->IsGrappling())
		{
			if (RopeFired < 0 || RopeLeft >= 0) { RopeFired = Ticks; RopeLeft = -1; if (RopeBit != Ticks) RopeBit = -1; RopePoint = FLegendaryCourse::FromUnreal(Move->GrapplePoint()); RopeFly = FVector::Dist(RopePoint, Feet) / Move->GetParameter(TEXT("grappleHookSpeed")); }
		}
		else if (RopeFired >= 0 && RopeLeft < 0) RopeLeft = Ticks;
		const FLegendaryCourse::EHappened Happened = Course.AfterStep(Move);
		Tape(Happened);
		if (Course.Rode == TEXT("boost")) Sound->Notes({ 196, 294, 440 }, 0.03f, 0.1f, 0.2f);
		else if (Course.Rode == TEXT("launch")) Sound->Notes({ 147, 220, 330, 494 }, 0.035f, 0.14f, 0.3f);
		else if (Course.Rode == TEXT("ring")) { Sound->Notes({ 587, 880, 1175, 1760 }, 0.045f, 0.12f, 0.5f); Say(TEXT("Through the ring!")); }
		switch (Happened)
		{
			case FLegendaryCourse::EHappened::Start: Sound->Notes({ 330, 660 }); break;
			case FLegendaryCourse::EHappened::Lap: {
				UE_LOG(LogTemp, Display, TEXT("Lap %.3f, %d falls"), Course.Last, Course.LastFalls);
				const FString Won = FLegendaryCourse::Medal(Course.Last);
				FString Text = (Course.WasBest > 0 && Course.Last < Course.WasBest ? TEXT("New best! ") : TEXT("")) + FString::Printf(TEXT("%.3f"), Course.Last);
				if (!Won.IsEmpty()) Text += TEXT("  ") + Won + TEXT(" medal");
				if (Course.WasBest > 0) Text += FString::Printf(TEXT("  %+.2f to your best"), Course.Last - Course.WasBest);
				Say(Text); MessageLeft = 2.6;
				if (Course.WasBest <= 0 || Course.Last < Course.WasBest) Sound->Notes({ 392, 523, 659, 784, 1047 }, 0.09f, 0.14f, 0.6f);
				else Sound->Notes({ 392, 523, 659 }, 0.09f, 0.14f, 0.6f);
				break;
			}
			case FLegendaryCourse::EHappened::Section:
			{
				if (!Course.BestSplits.IsValidIndex(Course.LastSplits.Num() - 1)) { Sound->Notes({ 440, 392 }, 0.06f, 0.08f, 0.25f); break; }
				double Gap = 0; // ahead of your best lap, or behind it
				for (int32 I = 0; I < Course.LastSplits.Num(); I++) Gap += Course.LastSplits[I] - Course.BestSplits[I];
				Say(FString::Printf(TEXT("%+.2f  %s %.2f"), Gap, *Course.Sections[Course.Section - 1].Name, Course.LastSplits.Last())); MessageLeft = 2.6;
				if (Gap < 0) Sound->Notes({ 523, 784 }, 0.06f, 0.08f, 0.25f); else Sound->Notes({ 440, 392 }, 0.06f, 0.08f, 0.25f);
				break;
			}
			case FLegendaryCourse::EHappened::Fall: Sound->Notes({ 220, 165, 110 }, 0.09f, 0.1f, 0.3f); Settle(Course.Section < 0 ? Course.StartYaw : Course.Sections[Course.Section].Yaw); break;
			default: break;
		}
	};
	StartOver();
	if (APlayerController* Player = Cast<APlayerController>(GetController())) { Player->SetInputMode(FInputModeGameOnly()); Player->bShowMouseCursor = false; }
}

void ALegendaryRunner::StartOver()
{
	Course.Begin(Move);
	Settle(Course.StartYaw);
}

void ALegendaryRunner::Tape(FLegendaryCourse::EHappened Happened)
{
	const bool bLap = Happened == FLegendaryCourse::EHappened::Lap;
	if (bLap)
	{
		if (Course.WasBest <= 0 || Course.Last < Course.WasBest) Rival = Lap;
		// A lap you watched isn't yours. -keep saves it anyway, to test saving.
		if (!Watch.Num() || FParse::Param(FCommandLine::Get(), TEXT("keep"))) Records->Add(Course.Last, Course.LastSplits, Lap);
	}
	if (Course.Section < 0) return;
	if (bLap || Happened == FLegendaryCourse::EHappened::Start) Lap.Begin(Course.Time);
	const double Yaw = -FMath::DegreesToRadians(View.Yaw);
	const ELegendaryState State = Move->State();
	const FVector Wall = FLegendaryCourse::FromUnreal(Move->WallNormal());
	const FLegendaryGhost::EDoing What = State == ELegendaryState::Mantle || State == ELegendaryState::Climb ? FLegendaryGhost::Climb
		: Move->IsGrappling() && RopeBit >= 0 ? FLegendaryGhost::Rope
		: !Wall.IsZero() ? FMath::Cos(Yaw) * Wall.X - FMath::Sin(Yaw) * Wall.Z > 0 ? FLegendaryGhost::WallLeft : FLegendaryGhost::WallRight
		: !Move->IsGrounded() ? FLegendaryGhost::Air : State == ELegendaryState::Slide ? FLegendaryGhost::Slide : FLegendaryGhost::Run;
	Lap.Record(FLegendaryCourse::FromUnreal(Move->Feet()), Yaw, What, RopePoint);
}

void ALegendaryRunner::Settle(double Yaw)
{
	View = FLegendaryCourse::Facing(Yaw);
	bStickCrouch = bGrapple = bCrouchTap = bWheel = bWheelWas = false;
	TapX = TapY = GrappleWait = 0; TurnTime = 0;
	Trail.Reset(); FlarePath.Reset();
	RopeFired = -1; FlareAt = MantleAt = -1000;
	Eye = 60 * Cm; Stairs = Dip = Tilt = 0; Wide = 1;
}

double ALegendaryRunner::Mantling() const
{
	return Move->State() == ELegendaryState::Mantle ? FMath::Min(1.0, (Ticks - MantleAt + Move->BetweenSteps()) * StepTime / Move->GetParameter(TEXT("mantleTime"))) : -1;
}

void ALegendaryRunner::Drive()
{
	const TArray<TSharedPtr<FJsonValue>>& Row = Watch[FMath::Min(Watched, Watch.Num() - 1)]->AsArray();
	const FString Buttons = Row[4]->AsString();
	Move->Forward = Row[0]->AsNumber(); Move->Right = Row[1]->AsNumber();
	Move->View = FRotator(FMath::RadiansToDegrees(Row[3]->AsNumber()), -FMath::RadiansToDegrees(Row[2]->AsNumber()), 0);
	Move->bCrouch = Buttons.Contains(TEXT("c"));
	if (Watched++ < Watch.Num() && Buttons.Contains(TEXT("j"))) Move->PressJump();
	if (Watched <= Watch.Num() && Buttons.Contains(TEXT("g"))) Move->PressGrapple();
	View = FMath::RInterpTo(View, Move->View, 1.f / 60, 8);
}

void ALegendaryRunner::ReadInputs(const ALegendaryControls* Keys, double DeltaTime)
{
	auto Held = [&](std::initializer_list<FKey> Any) { for (const FKey& K : Any) if (Keys->IsInputKeyDown(K)) return true; return false; };
	auto Went = [&](std::initializer_list<FKey> Any) { for (const FKey& K : Any) if (Keys->WasInputKeyJustPressed(K)) return true; return false; };
	auto Stick = [](const FVector2D& S) // a round dead zone, then scaled so motion starts from nothing
	{
		const double Size = S.Size();
		return Size < 0.15 ? FVector2D::ZeroVector : S / Size * FMath::Min(1.0, (Size - 0.15) / 0.8);
	};
	const FVector2D Look = Stick(Keys->Right), Run = Stick(Keys->Left);

	// The same feel as src/input.js: a squared curve, and extra turning speed that builds up while the stick is right over.
	TurnTime = FMath::Abs(Look.X) > 0.95 ? FMath::Min(0.3, TurnTime + DeltaTime) : 0;
	const double F = TurnTime / 0.3, Ramp = F < 0.3 ? F * 0.5 : F < 0.6 ? 0.15 + (F - 0.3) / 0.3 * 0.25 : 0.4 + (F - 0.6) / 0.4 * 0.6;
	float MouseX = 0, MouseY = 0;
	Keys->GetInputMouseDelta(MouseX, MouseY);
	const double Count = 2.5 * 0.022 / 0.07 / MouseScale; // Unreal scales the mouse by 0.07 first
	View.Yaw += MouseX * Count + (Look.X * Look.Size() * 240 + FMath::Sign(Look.X) * Ramp * 220) * DeltaTime;
	View.Pitch = FMath::Clamp(View.Pitch + MouseY * Count + Look.Y * Look.Size() * 200 * DeltaTime, -89.0, 89.0);

	const double Forward = Held({ EKeys::W, EKeys::Up }) - Held({ EKeys::S, EKeys::Down }), Right = Held({ EKeys::D, EKeys::Right }) - Held({ EKeys::A, EKeys::Left });
	KeyY = Forward; KeyX = Right;
	const bool bKeys = Forward || Right;
	Move->Forward = bKeys ? Forward : Run.Y;
	Move->Right = bKeys ? Right : Run.X;
	// A tap that's already over by now would otherwise be missed. One that's still held counts anyway.
	if (Went({ EKeys::W, EKeys::Up }) && !Held({ EKeys::W, EKeys::Up })) TapY = 1;
	if (Went({ EKeys::S, EKeys::Down }) && !Held({ EKeys::S, EKeys::Down })) TapY = -1;
	if (Went({ EKeys::D, EKeys::Right }) && !Held({ EKeys::D, EKeys::Right })) TapX = 1;
	if (Went({ EKeys::A, EKeys::Left }) && !Held({ EKeys::A, EKeys::Left })) TapX = -1;
	if (Went({ EKeys::MouseScrollUp })) bWheel = true;
	if (Went({ EKeys::Gamepad_FaceButton_Right })) bStickCrouch = !bStickCrouch;
	if (Went({ EKeys::Gamepad_LeftTrigger, EKeys::LeftControl, EKeys::C, EKeys::LeftShift, EKeys::RightShift })) { bCrouchTap = true; bStickCrouch = false; } // so letting go always stands you up
	if (Went({ EKeys::SpaceBar, EKeys::Gamepad_FaceButton_Bottom })) Move->PressJump();
	if (Went({ EKeys::Q, EKeys::E, EKeys::RightMouseButton, EKeys::Gamepad_LeftShoulder })) bGrapple = true;
	if (Went({ EKeys::W, EKeys::A, EKeys::S, EKeys::D, EKeys::Up, EKeys::Left, EKeys::Down, EKeys::Right })) Move->PressMoveKey();
	Move->bCrouch = bStickCrouch || Held({ EKeys::LeftControl, EKeys::C, EKeys::LeftShift, EKeys::RightShift, EKeys::Gamepad_LeftTrigger });
}

bool ALegendaryRunner::Reaches(const FVector& Target, double Extra, FRotator& Aim) const
{
	const FVector From = Move->Feet() + FVector(0, 0, Move->EyeHeight()), To = FLegendaryCourse::ToUnreal(Target) - From;
	const double Range = (Move->GetParameter(TEXT("grappleRange")) + Extra) * Cm;
	if (To.Size() > Range || (To.GetSafeNormal() | View.Vector()) < FMath::Cos(FMath::DegreesToRadians(12.0))) return false;
	Aim = To.Rotation();
	FHitResult Hit;
	return GetWorld()->LineTraceSingleByChannel(Hit, From, From + To.GetSafeNormal() * Range, ECC_Visibility, FCollisionQueryParams(NAME_None, false, this))
		&& FVector::Dist(Hit.ImpactPoint, From + To) < 60 * Cm;
}

void ALegendaryRunner::AimGrapple()
{
	const bool bPressed = bGrapple;
	bGrapple = false;
	Move->View = View;
	if (GrappleWait > 0) GrappleWait--;
	if (Move->IsGrappling() || (Move->IsGrounded() && !bPressed)) { GrappleWait = 0; if (bPressed) Move->PressGrapple(); return; }
	if (!bPressed && !GrappleWait) return;
	FRotator Aim, Best;
	double Near = -1;
	for (const FVector& Target : Course.Targets)
		if (Reaches(Target, 0, Aim) && (Aim.Vector() | View.Vector()) > Near) { Near = Aim.Vector() | View.Vector(); Best = Aim; }
	if (Near > 0) { Move->View = Best; Move->PressGrapple(); GrappleWait = 0; return; } // only for this step
	if (!bPressed) return;
	const FVector From = Move->Feet() + FVector(0, 0, Move->EyeHeight());
	FHitResult Hit;
	const bool bHits = GetWorld()->LineTraceSingleByChannel(Hit, From, From + View.Vector() * Move->GetParameter(TEXT("grappleRange")) * Cm, ECC_Visibility, FCollisionQueryParams(NAME_None, false, this));
	if (!bHits) for (const FVector& Target : Course.Targets) if (Reaches(Target, 150, Aim)) { GrappleWait = 20; return; }
	Move->PressGrapple();
}

void ALegendaryRunner::Tick(float DeltaTime)
{
	Super::Tick(DeltaTime);
	MessageLeft -= DeltaTime;
	FrameTime += DeltaTime; Frames++;
	if (FrameTime >= 10) { UE_LOG(LogTemp, Display, TEXT("Frames a second: %.1f"), Frames / FrameTime); FrameTime = 0; Frames = 0; }
	DeltaTime = FMath::Min(DeltaTime, 0.1f); // a hitch mustn't swing the view
	const ALegendaryControls* Keys = Cast<ALegendaryControls>(GetController());
	if (Keys)
	{
		// Esc only ever pauses: the browser lets go of the mouse by itself then, and takes it back on a click.
		if (Keys->WasInputKeyJustPressed(EKeys::Escape)) bPaused = true;
		else if (Keys->WasInputKeyJustPressed(EKeys::Gamepad_Special_Right)) bPaused = !bPaused;
		else if (bPaused && Keys->WasInputKeyJustPressed(EKeys::LeftMouseButton)) bPaused = false;
		if (Keys->WasInputKeyJustPressed(EKeys::R) || Keys->WasInputKeyJustPressed(EKeys::Gamepad_Special_Left)) { bPaused = false; Watch.Reset(); StartOver(); } // after watching a lap, you race it
		if (Keys->WasInputKeyJustPressed(EKeys::G)) bGhost = !bGhost;
		if (bPaused) { bStickCrouch = bGrapple = false; TurnTime = 0; Sound->Update(0, 0, false); DrawLights(FLegendaryCourse::FromUnreal(Camera->GetComponentLocation())); return; }
		ReadInputs(Keys, DeltaTime);
	}
	const double Turn = Move->FollowWall(DeltaTime);
	if (!Watch.Num()) View.Yaw += Turn;
	Move->View = View;
	Move->Advance(DeltaTime);
	MoveCamera(DeltaTime);
	DrawLights(FLegendaryCourse::FromUnreal(Camera->GetComponentLocation()));
}

void ALegendaryRunner::MoveCamera(double DeltaTime)
{
	auto Ease = [&](double& Value, double To, double Rate) { Value += (To - Value) * (1 - FMath::Exp(-Rate * DeltaTime)); };
	const FVector Velocity = Move->Velocity();
	const ELegendaryState State = Move->State();
	const bool bOnWall = !Move->WallNormal().IsZero(); // a rope can be pulling you along it too
	Ease(Eye, Move->EyeHeight(), 16);
	Stairs -= Move->TakeStairs(); Ease(Stairs, 0, 14);
	Ease(Dip, 0, 9);
	// One footstep every 95 inches, on floors and walls.
	const double Pace = Move->IsGrounded() && State != ELegendaryState::Slide ? Velocity.Size2D() / Cm : 0, WallPace = bOnWall ? Velocity.Size2D() / Cm : 0;
	const int32 Steps = FMath::FloorToInt32(Stride);
	Stride += (Pace + WallPace) * DeltaTime / 95;
	if (FMath::FloorToInt32(Stride) != Steps) Sound->Hit(bOnWall ? 900 : 500, 0.35f, 0.08f);
	Sound->Update(0.5f, Velocity.Size() / Cm, State == ELegendaryState::Slide);
	Ease(Bob, FMath::Min(1.0, Pace / 260), 8);
	Ease(Wide, State == ELegendaryState::Slide ? 1.1 : 1, 10);

	// Lean away from a wall, starting just before contact.
	FVector Normal = Move->WallNormal();
	float Lean = bOnWall ? 1 : 0;
	if (Lean || Move->PredictWall(Normal, Lean)) Leaning = Normal;
	Ease(Tilt, Lean * 15, 8);

	const FVector At = Move->SmoothFeet() + FVector(0, 0, Eye + Stairs - Dip - FMath::Abs(FMath::Cos(Stride * PI)) * 1.6 * Cm * Bob);
	Camera->SetWorldLocationAndRotation(At, FRotator(View.Pitch, View.Yaw, Tilt * (Leaning | FRotationMatrix(FRotator(0, View.Yaw, 0)).GetScaledAxis(EAxis::Y))));
	// 108 degrees across a 4:3 screen, as in ours. Wider screens see more to the sides: about 123 at 16:9.
	int32 X = 16, Y = 9;
	if (const APlayerController* Player = Cast<APlayerController>(GetController())) Player->GetViewportSize(X, Y);
	Camera->SetFieldOfView(2 * FMath::RadiansToDegrees(FMath::Atan(FMath::Tan(FMath::DegreesToRadians(108 * Wide / 2)) * 0.75 * X / FMath::Max(1, Y))));
	Sky->SetWorldLocation(At);
	if (SkyPaint) SkyPaint->SetScalarParameterValue(TEXT("Speed"), FMath::Min(1.0, Velocity.Size2D() / Cm / 900));
}

void ALegendaryRunner::DrawLights(const FVector& From)
{
	const double Time = GetWorld()->GetTimeSeconds(), Now = Ticks + Move->BetweenSteps();
	auto Since = [&](int64 Tick) { return (Now - Tick) * StepTime; };
	Lights.Clear();
	Lights.Trail(Trail, Ticks);
	Lights.Panel(Course, Time);
	Lights.Pads(Course, Time);
	for (int32 I = 1; I < Course.Sections.Num(); I++)
	{
		const FLegendaryCourse::FSection& S = Course.Sections[I];
		const FVector D = S.At - From, F(-FMath::Sin(S.Yaw), 0, -FMath::Cos(S.Yaw));
		if ((D | F) > 0 && D.Size() < 1800) Lights.Text(FString::Printf(TEXT("%d/%d %s"), I + 1, Course.Sections.Num(), *S.Name), S.At + FVector(0, 250, 0), S.Yaw, 30, FLinearColor(0.25f, 0.75f, 1));
	}
	FRotator Aim;
	FHitResult Hit;
	const FVector Look = Move->Feet() + FVector(0, 0, Move->EyeHeight());
	bInReach = !Move->IsGrappling() && GetWorld()->LineTraceSingleByChannel(Hit, Look, Look + View.Vector() * Move->GetParameter(TEXT("grappleRange")) * Cm, ECC_Visibility, FCollisionQueryParams(NAME_None, false, this));
	if (!Move->IsGrappling()) for (const FVector& Target : Course.Targets) Lights.Target(Target, From, Reaches(Target, 0, Aim), Time);
	if (bGhost && Course.Section >= 0) Rival.Draw(Lights, Course.Time - (1 - Move->BetweenSteps()) * StepTime, From);
	Lights.Flare(FlarePath, FlareVelocity, Since(FlareAt));
	if (RopeFired >= 0 && RopeLeft >= 0 && Since(RopeLeft) > 0.28) RopeFired = -1;
	if (RopeFired >= 0)
	{
		const FRotationMatrix Axes(Camera->GetComponentRotation());
		auto Out = [&](EAxis::Type Axis) { return FLegendaryCourse::FromUnreal(Axes.GetScaledAxis(Axis)) * Cm; };
		FLegendaryLights::FRope R;
		R.Hand = From - Out(EAxis::Y) * 13 - Out(EAxis::Z) * 15 + Out(EAxis::X) * 12;
		R.Point = RopePoint; R.Age = Since(RopeFired); R.Fly = RopeFly;
		if (RopeLeft >= 0) { R.Back = Since(RopeLeft); R.Reach = RopeBit >= 0 ? 1 : FMath::Min(1.0, (RopeLeft - RopeFired) * StepTime / FMath::Max(StepTime, RopeFly)); }
		else if (RopeBit >= 0) { R.Held = Since(RopeBit); R.Pull = FMath::Min(1.0, R.Held / Move->GetParameter(TEXT("grappleRampTime"))); }
		Lights.Rope(R, From);
	}
	Lights.Draw(Glow);
}

void ALegendaryRunner::Moved(ELegendaryEvent Event, float Speed, float Value)
{
	switch (Event)
	{
		case ELegendaryEvent::Jump: case ELegendaryEvent::Hop: case ELegendaryEvent::SlideJump: case ELegendaryEvent::DoubleJump: case ELegendaryEvent::WallKick:
		case ELegendaryEvent::WallJump: case ELegendaryEvent::WallBounce: case ELegendaryEvent::MiniBounce: case ELegendaryEvent::WallPush: Sound->Hit(1300, 0.35f, 0.12f); break;
		case ELegendaryEvent::Land: Sound->Hit(260, FMath::Min(1.f, 0.2f + Value / 900), 0.18f); break;
		case ELegendaryEvent::Superglide: Sound->Hit(3000, 0.6f, 0.35f); break;
		case ELegendaryEvent::GrappleStart: Sound->Hit(4000, 0.4f, 0.06f); break;
		case ELegendaryEvent::MantleBoost: Sound->Sweep(); Sound->Hit(1800, 0.45f, 0.25f); break;
		default: break;
	}
	switch (Event)
	{
		case ELegendaryEvent::Superglide: Say(TEXT("Superglide!")); break;
		case ELegendaryEvent::MantleBoost: Say(TEXT("Mantle boost!")); FlareAt = Ticks + 1; FlarePath.Reset(); FlareVelocity = FLegendaryCourse::FromUnreal(Move->Velocity()); break;
		case ELegendaryEvent::GrappleStart: RopeBit = Ticks + 1; break; // events come before the step is counted
		case ELegendaryEvent::Mantle: MantleAt = Ticks + 1; break;
		case ELegendaryEvent::Land: Dip = FMath::Min(10.0, Value / 90) * Cm; break;
		case ELegendaryEvent::WallKick: Say(TEXT("Wall kick")); break;
		case ELegendaryEvent::WallBounce: Say(TEXT("Wall bounce")); break;
		case ELegendaryEvent::Slide: if (Value > 0.5f) Say(TEXT("Slide boost")); break;
		default: break;
	}
}

void ALegendaryHUD::DrawHUD()
{
	Super::DrawHUD();
	const ALegendaryRunner* Runner = Cast<ALegendaryRunner>(GetOwningPawn());
	if (!Runner || !Canvas) return;
	const FLegendaryCourse& Course = Runner->Course;
	UFont* Font = GEngine->GetLargeFont();
	const float W = Canvas->ClipX, H = Canvas->ClipY, Size = FMath::Max(1.f, H / 720);
	auto Centre = [&](const FString& Text, float Y, float Scale, const FLinearColor& Colour)
	{
		float TW = 0, TH = 0;
		GetTextSize(Text, TW, TH, Font, Scale * Size);
		DrawText(Text, Colour, (W - TW) / 2, Y, Font, Scale * Size);
	};
	const FLinearColor White(1, 1, 1), Soft(0.75f, 0.85f, 0.9f);
	const ALegendaryControls* Keys = Cast<ALegendaryControls>(PlayerOwner);
	const bool bPad = Keys && Keys->bPad;
	const bool bRunning = Course.Sections.IsValidIndex(Course.Section);
	Centre(bRunning ? FString::Printf(TEXT("%.2f"), Course.Time) : TEXT("Speed course: the clock starts at the line"), 20 * Size, bRunning ? 2.2f : 1.2f, White);
	if (bRunning)
	{
		Centre(FString::Printf(TEXT("%d/%d  %s"), Course.Section + 1, Course.Sections.Num(), *Course.Sections[Course.Section].Name), 70 * Size, 1.1f, Soft);
		if (!Course.Cleared.Contains(Course.Section)) Centre(bPad ? Course.Sections[Course.Section].Tip.Replace(TEXT("(Q)"), TEXT("(LB)")) : Course.Sections[Course.Section].Tip, H - 90 * Size, 1, Soft);
	}
	if (Course.Best > 0) DrawText(FString::Printf(TEXT("Best %.2f  %s"), Course.Best, *FLegendaryCourse::Medal(Course.Best)), White, 20 * Size, 20 * Size, Font, 1.2f * Size);
	Centre(FString::Printf(TEXT("%.0f km/h"), Runner->Move->Velocity().Size2D() * 0.036), H - 60 * Size, 1.5f, White);
	DrawText(bPad ? TEXT("A jump  LT slide  B crouch on, off  LB grapple  Menu pause  View restart") : TEXT("WASD  Space jump  Ctrl or C slide  Q grapple  G ghost  Esc pause  R restart"), Soft, 20 * Size, H - 30 * Size, Font, 0.8f * Size);
	if (Runner->bPaused)
	{
		DrawRect(FLinearColor(0.004f, 0.006f, 0.02f, 0.75f), 0, 0, W, H);
		Centre(TEXT("Paused"), H * 0.38f, 2.4f, White);
		Centre(bPad ? TEXT("Menu to keep going, View to start over") : TEXT("Click to keep going, R to start over"), H * 0.5f, 1.2f, Soft);
		for (int32 I = 0; I < FMath::Min(5, Runner->Records->Times.Num()); I++)
			Centre(FString::Printf(TEXT("%d.  %.3f  %s"), I + 1, Runner->Records->Times[I], *FLegendaryCourse::Medal(Runner->Records->Times[I])), H * 0.6f + I * 28 * Size, 1.1f, White);
	}
	else if (Runner->MessageLeft > 0) Centre(Runner->Message, H * 0.62f, 1.4f, FLinearColor(1, 0.85f, 0.3f));
	const float Dot = Runner->bInReach ? 2.5f : 1.5f; // bigger and orange when a grapple would catch
	DrawRect(Runner->bInReach ? FLinearColor(1, 0.62f, 0.12f) : White, W / 2 - Dot * Size, H / 2 - Dot * Size, 2 * Dot * Size, 2 * Dot * Size);
	// A bar that fills as you come over a ledge. Jump while the marker is in the green for a mantle boost.
	if (const double At = Runner->Mantling(); At >= 0)
	{
		const double From = FMath::Max(0.5, 1 - Runner->Move->GetParameter(TEXT("glideWindow")) / Runner->Move->GetParameter(TEXT("mantleTime")));
		const float BW = 220 * Size, X = (W - BW) / 2, Y = H * 0.56f;
		DrawRect(FLinearColor(0.01f, 0.02f, 0.05f, 0.8f), X, Y, BW, 12 * Size);
		DrawRect(At >= From ? FLinearColor(0.3f, 1, 0.45f) : FLinearColor(0.1f, 0.45f, 0.2f), X + BW * From, Y, BW * (1 - From), 12 * Size);
		DrawRect(White, X + BW * At - 2 * Size, Y - 4 * Size, 4 * Size, 20 * Size);
		Centre(bPad ? TEXT("A: boost") : TEXT("Space: boost"), Y + 18 * Size, 0.9f, Soft);
	}
}

ALegendaryGame::ALegendaryGame()
{
	PlayerControllerClass = ALegendaryControls::StaticClass();
	DefaultPawnClass = ALegendaryRunner::StaticClass();
	HUDClass = ALegendaryHUD::StaticClass();
}
