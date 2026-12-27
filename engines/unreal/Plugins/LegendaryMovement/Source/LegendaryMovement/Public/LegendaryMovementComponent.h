#pragma once

#include "Components/ActorComponent.h"
#include "CollisionQueryParams.h"
#include "LegendaryMovementComponent.generated.h"

struct SmPlayer;
struct SmParams;

/** What the player is doing. The same order as SmStateKind. */
UENUM(BlueprintType)
enum class ELegendaryState : uint8 { Ground, Crouch, Slide, Air, WallRun, Climb, Mantle, Grapple };

/** Something that happened this tick. The same order as SmEventKind, which says what Value means. */
UENUM(BlueprintType)
enum class ELegendaryEvent : uint8
{
	Jump, Hop, SlideJump, DoubleJump, Land, Slide, Lurch, WallStart, WallEnd, WallKick, WallJump, ClimbStart, ClimbEnd, WallBounce,
	MiniBounce, WallPush, Mantle, Superglide, SuperglideMiss, GrappleStart, GrappleRelease, GrappleEnd, GrappleMiss, MantleBoost
};

DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FLegendaryMoved, ELegendaryEvent, Event, float, Speed, float, Value);

/**
 * Moves its actor with Legendary Movement. The actor's location is the player's feet. Set the inputs each frame, call Press...
 * when a key goes down, and read EyeHeight(), FollowWall(), PredictWall() and TakeStairs() for the camera. Everything here is in Unreal's units and axes.
 */
UCLASS(ClassGroup = Movement, meta = (BlueprintSpawnableComponent))
class LEGENDARYMOVEMENT_API ULegendaryMovementComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	ULegendaryMovementComponent();
	virtual void BeginDestroy() override;

	/** "All moves", "Titanfall-inspired, multiplayer", "Titanfall-inspired, campaign", "Apex-inspired" or "Forgiving". Empty is the defaults. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Legendary Movement") FString Preset;
	/** What the player bumps into. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Legendary Movement") TEnumAsByte<ECollisionChannel> Channel = ECC_Pawn;
	/** What a grapple catches. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Legendary Movement") TEnumAsByte<ECollisionChannel> RopeChannel = ECC_Pawn;
	/** Step by itself, 60 times a second. Turn off to call Step yourself. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Legendary Movement") bool bAutomatic = true;

	UPROPERTY(BlueprintReadWrite, Category = "Legendary Movement") float Forward = 0;
	UPROPERTY(BlueprintReadWrite, Category = "Legendary Movement") float Right = 0;
	/** Degrees, as in a control rotation. */
	UPROPERTY(BlueprintReadWrite, Category = "Legendary Movement") FRotator View = FRotator::ZeroRotator;
	UPROPERTY(BlueprintReadWrite, Category = "Legendary Movement") bool bCrouch = false;
	UPROPERTY(BlueprintReadWrite, Category = "Legendary Movement") bool bSprint = false;

	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") void PressJump() { bJump = true; }
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") void PressGrapple() { bGrapple = true; }
	/** A movement key went down. Not for sticks. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") void PressMoveKey() { bLurch = true; }

	UPROPERTY(BlueprintAssignable, Category = "Legendary Movement") FLegendaryMoved OnMoved;

	/** Put the player somewhere, going this fast. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") void Place(FVector Feet, FVector Velocity = FVector::ZeroVector);
	/** Set the velocity: launch pads, knockback, explosions. Lets go of walls. Fast enough upwards, it leaves the ground. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") void Launch(FVector Velocity);
	/** Give back a double jump and the lift of a wall run, as landing does. For launch pads. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") void RestoreAir();
	/** Crouched on the ground, slide again without a boost. For boost strips. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") void KeepSliding();
	/** Step as many times as this much time needs, and say how many. TickComponent does this when bAutomatic is on. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") int32 Advance(float DeltaTime);
	/** Exactly one sixtieth of a second. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") void Step();
	/** Any of the names in params.json, such as "sprintSpeed". In inches, as they are there. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") bool SetParameter(FString Name, double Value);
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") double GetParameter(FString Name) const;

	UFUNCTION(BlueprintPure, Category = "Legendary Movement") ELegendaryState State() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") FVector Feet() const;
	/** Between the last two steps, for drawing at any frame rate. */
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") FVector SmoothFeet() const;
	/** How far this frame is from the last step to the next, 0 to 1. */
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") float BetweenSteps() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") FVector Velocity() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") float EyeHeight() const;
	/** Points out of the wall you're running on. Zero when you aren't. */
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") FVector WallNormal() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") bool IsGrounded() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") bool IsGrappling() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") FVector GrapplePoint() const;
	/** Degrees to turn the view this frame to follow a curved wall, smoothed. Call once per frame and add it to your yaw. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") float FollowWall(float DeltaTime);

	/** The wall you're about to touch, and how close it is from 0 to 1, to lean the camera before contact. False if there is none. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") bool PredictWall(FVector& Normal, float& Closeness, float Seconds = 0.25f) const;
	/** For showing wall bounces: true while climbing or about to reach a wall. Height is the feet's, in inches above the last footing. bGreen means a jump now is a wall bounce. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") bool ClimbGauge(double& Height, bool& bGreen) const;
	/** Seconds until a slide boosts again. */
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") float SlideCooldown() const;
	/** How far stairs have lifted you since you last asked. Take it off the camera's height and ease it back, for smooth stairs. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") float TakeStairs() { const float Out = Stairs; Stairs = 0; return Out; }

	/** Called around every step, for things that have to run at the same rate, such as replays and launch pads. */
	TFunction<void()> BeforeStep, AfterStep;

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

private:
	void Ensure();
	SmPlayer* Player = nullptr;
	SmParams* Params = nullptr;
	FVector Previous = FVector::ZeroVector;
	double Leftover = 0;
	float Stairs = 0;
	struct { double Left = 0, Time = 0, Since = 0.2, Held = 0; } Bend; // how far the view still has to turn with a wall
	bool bJump = false, bGrapple = false, bLurch = false;
};
