#pragma once

#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/PlayerController.h"
#include "LegendaryCourse.h"
#include "LegendaryGhost.h"
#include "LegendaryLights.h"
#include "LegendaryMovementComponent.h"
#include "LegendaryRunner.generated.h"

class UCameraComponent;
class UProceduralMeshComponent;
class UStaticMeshComponent;

/**
 * Keeps the sticks as they are. By the time a key's value can be asked for, Unreal has cut a quarter off each axis, which bends
 * a diagonal push toward the nearest axis, and added up any readings that arrived in the same frame.
 */
UCLASS()
class ALegendaryControls : public APlayerController
{
	GENERATED_BODY()

public:
	virtual bool InputKey(const FInputKeyEventArgs& Args) override;
	FVector2D Left = FVector2D::ZeroVector, Right = FVector2D::ZeroVector; // up and right are positive
	bool bPad = false; // whether a controller was used last
	bool bPlayStation = false;

	virtual void BeginPlay() override;
	/** Looks at which controller is there, a few times a second. True if the one you were playing on has just gone. */
	bool LostPad(double DeltaTime);

private:
	bool bGone = false;
	double Checked = 0;
};

/** What the buttons do. The same three layouts as src/input.js. */
struct FPadLayout
{
	const TCHAR* Name;
	FKey Jump, Crouch, Grapple;

	static const TArray<FPadLayout>& All();
	/** What's printed on a button. */
	static FString Label(const FKey& Key, bool bPlayStation);
};

/** A first-person player on the speed course. WASD, mouse, Space, Ctrl or C, Q or right click, R to restart. A gamepad works too. */
UCLASS()
class ALegendaryRunner : public APawn
{
	GENERATED_BODY()

public:
	ALegendaryRunner();
	virtual void BeginPlay() override;
	virtual void Tick(float DeltaTime) override;

	UPROPERTY() TObjectPtr<ULegendaryMovementComponent> Move;
	FLegendaryCourse Course;
	FString Message;
	double MessageLeft = 0;
	bool bPaused = false, bInReach = false;
	FString PauseNote; // why it paused, if you didn't ask it to
	UPROPERTY() TObjectPtr<ULegendaryChoices> Choices;
	const FPadLayout& Pad() const { return FPadLayout::All()[Choices ? FMath::Clamp(Choices->PadLayout, 0, FPadLayout::All().Num() - 1) : 0]; }
	/** The last eight seconds, for the graph: speed in inches a second, and the colour of a move if there was one. */
	struct FMoment { float Speed; FColor Mark; };
	TArray<FMoment> History;
	static constexpr int32 HistoryLength = 480;
	float Peak = 0;
	UPROPERTY() TObjectPtr<ULegendaryRecords> Records;
	/** How far through pulling up a ledge, 0 to 1, or -1. The boost comes from jumping late in it. */
	double Mantling() const;

private:
	UFUNCTION() void Moved(ELegendaryEvent Event, float Speed, float Value);
	void Say(const FString& Text) { Message = Text; MessageLeft = 1.5; }
	void StartOver();
	/** Forget what was pressed, level the view and let the camera settle, after starting or falling. */
	void Settle(double Yaw);
	/** With -watch on the command line, a recorded lap drives instead of you. */
	void Drive();
	TArray<TSharedPtr<class FJsonValue>> Watch;
	int32 Watched = 0;

	void ReadInputs(const ALegendaryControls* Keys, double DeltaTime);
	/** Fires at a target you nearly aimed at, and a little later if it's just out of reach. As src/aim.js does. */
	void AimGrapple();
	bool Reaches(const FVector& Target, double Extra, FRotator& Aim) const;
	void MoveCamera(double DeltaTime);
	void DrawLights(const FVector& Eye);
	/** Keeps the lap you're on, to race against if it's your best. */
	void Tape(FLegendaryCourse::EHappened Happened);
	FLegendaryGhost Lap, Rival;
	bool bGhost = true;

	UPROPERTY() TObjectPtr<UCameraComponent> Camera;
	UPROPERTY() TObjectPtr<class ULegendarySound> Sound;
	UPROPERTY() TObjectPtr<UProceduralMeshComponent> Glow;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> Sky;
	UPROPERTY() TObjectPtr<class UMaterialInstanceDynamic> SkyPaint;
	FLegendaryLights Lights;
	FRotator View = FRotator::ZeroRotator;
	bool bStickCrouch = false, bGrapple = false, bCrouchTap = false, bWheel = false, bWheelWas = false;
	int32 TapX = 0, TapY = 0; // keys tapped since the last step, so a press shorter than a step still counts
	double KeyX = 0, KeyY = 0;
	FColor Mark = FColor(0, 0, 0, 0); // of the step being taken
	int64 MantleAt = -1000;
	double TurnTime = 0;    // how long the stick has been held right over
	double MouseScale = 1;  // screen pixels in each of the browser's
	int32 GrappleWait = 0;  // steps an early press stays good for
	double Eye = 152, Stairs = 0, Dip = 0, Stride = 0, Bob = 0, Wide = 1, Tilt = 0; // the camera's motion, eased
	FVector Leaning = FVector::ZeroVector;
	int64 Ticks = 0;
	TArray<FVector> Trail, FlarePath; // in inches, like the course
	FVector FlareVelocity = FVector::ZeroVector;
	int64 FlareAt = -1000, RopeFired = -1, RopeBit = -1, RopeLeft = -1;
	FVector RopePoint = FVector::ZeroVector;
	double RopeFly = 0;
	double FrameTime = 0; int32 Frames = 0;
};

/** Speed, time, the section's name and its tip. */
UCLASS()
class ALegendaryHUD : public AHUD
{
	GENERATED_BODY()

public:
	virtual void DrawHUD() override;
};

/** The player builds the course, so any empty level will do. */
UCLASS()
class ALegendaryGame : public AGameModeBase
{
	GENERATED_BODY()

public:
	ALegendaryGame();
};
