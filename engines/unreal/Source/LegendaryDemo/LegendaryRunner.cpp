#include "LegendaryRunner.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Canvas.h"
#include "Engine/DirectionalLight.h"
#include "Engine/Engine.h"
#include "Engine/SkyLight.h"
#include "Engine/StaticMesh.h"
#include "Engine/TextureCube.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "UObject/ConstructorHelpers.h"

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
	Rope = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Rope"));
	Rope->SetupAttachment(RootComponent);
	Rope->SetUsingAbsoluteLocation(true); Rope->SetUsingAbsoluteRotation(true); Rope->SetUsingAbsoluteScale(true);
	Rope->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Rope->SetCastShadow(false);
	static ConstructorHelpers::FObjectFinder<UStaticMesh> Cylinder(TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
	Rope->SetStaticMesh(Cylinder.Object);
	// Found here so they're packaged: the course is painted with them.
	static ConstructorHelpers::FObjectFinder<UMaterialInterface> Plain(TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial")), Grid(TEXT("/Engine/EngineMaterials/WorldGridMaterial.WorldGridMaterial"));
	Rope->SetMaterial(0, Plain.Object);
}

void ALegendaryRunner::BeginPlay()
{
	Super::BeginPlay();
	if (!Course.Load()) { Say(TEXT("Content/Course/course.json is missing")); MessageLeft = 1e9; SetActorTickEnabled(false); return; }
	Course.Build(GetWorld()->SpawnActor<AActor>(), true);
	Move->OnMoved.AddDynamic(this, &ALegendaryRunner::Moved);
	Move->AfterStep = [this]
	{
		switch (Course.AfterStep(Move))
		{
			case FLegendaryCourse::EHappened::Lap: Say(FString::Printf(TEXT("Lap %.2f"), Course.Last)); break;
			case FLegendaryCourse::EHappened::Fall: View = FLegendaryCourse::Facing(Course.Section < 0 ? Course.StartYaw : Course.Sections[Course.Section].Yaw); Say(TEXT("Fell")); break;
			default: break;
		}
	};
	StartOver();
	if (APlayerController* Player = Cast<APlayerController>(GetController())) { Player->SetInputMode(FInputModeGameOnly()); Player->bShowMouseCursor = false; }
}

void ALegendaryRunner::StartOver()
{
	Course.Begin(Move);
	View = FLegendaryCourse::Facing(Course.StartYaw);
	bStickCrouch = false;
}

void ALegendaryRunner::Tick(float DeltaTime)
{
	Super::Tick(DeltaTime);
	MessageLeft -= DeltaTime;
	if (const APlayerController* Keys = Cast<APlayerController>(GetController()))
	{
		auto Held = [&](std::initializer_list<FKey> Any) { for (const FKey& K : Any) if (Keys->IsInputKeyDown(K)) return true; return false; };
		auto Went = [&](std::initializer_list<FKey> Any) { for (const FKey& K : Any) if (Keys->WasInputKeyJustPressed(K)) return true; return false; };
		auto Stick = [&](const FKey& X, const FKey& Y)
		{
			const FVector2D S(Keys->GetInputAnalogKeyState(X), Keys->GetInputAnalogKeyState(Y));
			const double Size = S.Size();
			return Size < 0.15 ? FVector2D::ZeroVector : S / Size * FMath::Min(1.0, (Size - 0.15) / 0.8);
		};
		float MouseX = 0, MouseY = 0;
		Keys->GetInputMouseDelta(MouseX, MouseY);
		const FVector2D Look = Stick(EKeys::Gamepad_RightX, EKeys::Gamepad_RightY), Run = Stick(EKeys::Gamepad_LeftX, EKeys::Gamepad_LeftY);
		View.Yaw += MouseX * 1.6 + Look.X * Look.Size() * 220 * DeltaTime;
		View.Pitch = FMath::Clamp(View.Pitch + MouseY * 1.6 + Look.Y * Look.Size() * 150 * DeltaTime, -86.0, 86.0);
		Move->Forward = FMath::Clamp(Held({ EKeys::W, EKeys::Up }) - Held({ EKeys::S, EKeys::Down }) + Run.Y, -1.0, 1.0);
		Move->Right = FMath::Clamp(Held({ EKeys::D, EKeys::Right }) - Held({ EKeys::A, EKeys::Left }) + Run.X, -1.0, 1.0);
		if (Went({ EKeys::Gamepad_FaceButton_Right })) bStickCrouch = !bStickCrouch;
		if (Went({ EKeys::SpaceBar, EKeys::Gamepad_FaceButton_Bottom, EKeys::Gamepad_LeftShoulder })) { Move->PressJump(); bStickCrouch = false; }
		if (Went({ EKeys::Q, EKeys::RightMouseButton, EKeys::Gamepad_RightShoulder })) Move->PressGrapple();
		if (Went({ EKeys::W, EKeys::A, EKeys::S, EKeys::D })) Move->PressMoveKey();
		Move->bCrouch = bStickCrouch || Held({ EKeys::LeftControl, EKeys::C, EKeys::Gamepad_RightTrigger });
		if (Went({ EKeys::R, EKeys::Gamepad_Special_Left })) StartOver();
	}
	View.Yaw += Move->FollowWall(DeltaTime);
	Move->View = View;
	Move->Advance(DeltaTime);

	const FVector Feet = Move->SmoothFeet(), Velocity = Move->Velocity();
	const ELegendaryState State = Move->State();
	auto Ease = [&](double& Value, double To, double Rate) { Value += (To - Value) * (1 - FMath::Exp(-Rate * DeltaTime)); };
	Ease(Eye, Move->EyeHeight(), 16);
	double Tilt = 0;
	if (State == ELegendaryState::WallRun) Tilt = (Move->WallNormal() | FRotationMatrix(View).GetScaledAxis(EAxis::Y)) * 12; // lean away from the wall
	Ease(Lean, Tilt, 10);
	Ease(Wide, State == ELegendaryState::Slide ? 8 : 0, 10);
	const FVector At = Feet + FVector(0, 0, Eye);
	Camera->SetWorldLocationAndRotation(At, FRotator(View.Pitch, View.Yaw, Lean));
	Camera->SetFieldOfView(100 + Wide);

	const bool bRope = Move->IsGrappling();
	Rope->SetVisibility(bRope);
	if (bRope)
	{
		const FVector Hand = At + View.RotateVector(FVector(40, 33, -38)), Hook = Move->GrapplePoint(), Along = Hook - Hand;
		Rope->SetWorldLocationAndRotation((Hand + Hook) / 2, FRotationMatrix::MakeFromZ(Along).ToQuat());
		Rope->SetWorldScale3D(FVector(0.03, 0.03, Along.Size() / 100));
	}
}

void ALegendaryRunner::Moved(ELegendaryEvent Event, float Speed, float Value)
{
	switch (Event)
	{
		case ELegendaryEvent::Superglide: Say(TEXT("Superglide!")); break;
		case ELegendaryEvent::MantleBoost: Say(TEXT("Mantle boost!")); break;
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
	const bool bRunning = Course.Sections.IsValidIndex(Course.Section);
	Centre(bRunning ? FString::Printf(TEXT("%.2f"), Course.Time) : TEXT("Speed course: the clock starts at the line"), 20 * Size, bRunning ? 2.2f : 1.2f, White);
	if (bRunning)
	{
		Centre(FString::Printf(TEXT("%d/%d  %s"), Course.Section + 1, Course.Sections.Num(), *Course.Sections[Course.Section].Name), 70 * Size, 1.1f, Soft);
		Centre(Course.Sections[Course.Section].Tip, H - 90 * Size, 1, Soft);
	}
	if (Course.Best > 0) DrawText(FString::Printf(TEXT("Best %.2f"), Course.Best), White, 20 * Size, 20 * Size, Font, 1.2f * Size);
	Centre(FString::Printf(TEXT("%.0f km/h"), Runner->Move->Velocity().Size2D() * 0.036), H - 60 * Size, 1.5f, White);
	DrawText(TEXT("WASD  Space jump  Ctrl or C slide  Q grapple  R restart"), Soft, 20 * Size, H - 30 * Size, Font, 0.8f * Size);
	if (Runner->MessageLeft > 0) Centre(Runner->Message, H * 0.62f, 1.4f, FLinearColor(1, 0.85f, 0.3f));
	DrawRect(White, W / 2 - 1.5f * Size, H / 2 - 1.5f * Size, 3 * Size, 3 * Size);
}

ALegendaryGame::ALegendaryGame()
{
	DefaultPawnClass = ALegendaryRunner::StaticClass();
	HUDClass = ALegendaryHUD::StaticClass();
	static ConstructorHelpers::FObjectFinder<UTextureCube> Cube(TEXT("/Engine/MapTemplates/Sky/DaylightAmbientCubemap.DaylightAmbientCubemap"));
	Sky = Cube.Object;
}

void ALegendaryGame::StartPlay()
{
	ADirectionalLight* Sun = GetWorld()->SpawnActorDeferred<ADirectionalLight>(ADirectionalLight::StaticClass(), FTransform::Identity);
	Sun->GetLightComponent()->SetMobility(EComponentMobility::Movable);
	Sun->GetLightComponent()->SetIntensity(6);
	Cast<UDirectionalLightComponent>(Sun->GetLightComponent())->SetAtmosphereSunLight(true);
	Sun->FinishSpawning(FTransform(FRotator(-48, 35, 0)));
	ASkyLight* Glow = GetWorld()->SpawnActorDeferred<ASkyLight>(ASkyLight::StaticClass(), FTransform::Identity);
	Glow->GetLightComponent()->SetMobility(EComponentMobility::Movable);
	Glow->GetLightComponent()->SourceType = SLS_SpecifiedCubemap;
	Glow->GetLightComponent()->Cubemap = Sky;
	Glow->GetLightComponent()->bLowerHemisphereIsBlack = false;
	Glow->FinishSpawning(FTransform::Identity);
	AActor* Air = GetWorld()->SpawnActor<AActor>();
	USkyAtmosphereComponent* Atmosphere = NewObject<USkyAtmosphereComponent>(Air);
	Air->SetRootComponent(Atmosphere);
	Atmosphere->RegisterComponent();
	Super::StartPlay();
}
