#pragma once

#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "GameFramework/Pawn.h"
#include "LegendaryCourse.h"
#include "LegendaryMovementComponent.h"
#include "LegendaryRunner.generated.h"

class UCameraComponent;
class UStaticMeshComponent;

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

private:
	UFUNCTION() void Moved(ELegendaryEvent Event, float Speed, float Value);
	void Say(const FString& Text) { Message = Text; MessageLeft = 1.5; }
	void StartOver();
	/** With -watch on the command line, a recorded lap drives instead of you. */
	void Drive();
	TArray<TSharedPtr<class FJsonValue>> Watch;
	int32 Watched = 0;

	UPROPERTY() TObjectPtr<UCameraComponent> Camera;
	UPROPERTY() TObjectPtr<UStaticMeshComponent> Rope;
	FRotator View = FRotator::ZeroRotator;
	double Eye = 152, Lean = 0, Wide = 0;
	bool bStickCrouch = false;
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
