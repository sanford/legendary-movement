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
 * when a key goes down, and read EyeHeight() and TakeWallTurn() for the camera. Everything here is in Unreal's units and axes.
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
	/** Exactly one sixtieth of a second. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") void Step();
	/** Any of the names in params.json, such as "sprintSpeed". In inches, as they are there. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") bool SetParameter(FString Name, double Value);
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") double GetParameter(FString Name) const;

	UFUNCTION(BlueprintPure, Category = "Legendary Movement") ELegendaryState State() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") FVector Feet() const;
	/** Between the last two steps, for drawing at any frame rate. */
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") FVector SmoothFeet() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") FVector Velocity() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") float EyeHeight() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") bool IsGrappling() const;
	UFUNCTION(BlueprintPure, Category = "Legendary Movement") FVector GrapplePoint() const;
	/** Degrees the wall you're running on has bent since you last asked. Add it to your yaw. */
	UFUNCTION(BlueprintCallable, Category = "Legendary Movement") float TakeWallTurn();

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

private:
	void Ensure();
	SmPlayer* Player = nullptr;
	SmParams* Params = nullptr;
	FVector Previous = FVector::ZeroVector;
	double Leftover = 0;
	double WallTurn = 0;
	bool bJump = false, bGrapple = false, bLurch = false;
};
