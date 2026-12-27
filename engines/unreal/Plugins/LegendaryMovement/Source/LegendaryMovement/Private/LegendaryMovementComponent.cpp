#include "LegendaryMovementComponent.h"
#include "Components/PrimitiveComponent.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"
#include "legendary_movement.h"

namespace
{
	constexpr double Cm = 2.54, StepTime = 1.0 / 60;

	// Theirs is inches, Y up, forward -Z. Unreal is centimetres, Z up, forward X, right Y.
	FVector ToUnreal(const SmVec3& V) { return FVector(-V.z, V.x, V.y) * Cm; }
	SmVec3 FromUnreal(const FVector& V) { return { V.Y / Cm, V.Z / Cm, -V.X / Cm }; }
	FVector Direction(const SmVec3& V) { return FVector(-V.z, V.x, V.y); }
	SmVec3 FromDirection(const FVector& V) { return { V.Y, V.Z, -V.X }; }

	struct FSweep
	{
		const UWorld* World;
		ECollisionChannel Body, Rope;
		FCollisionQueryParams Query;
	};

	FCollisionShape Box(const FVector& Half, double Grow) { return FCollisionShape::MakeBox(Half + FVector(Grow * Cm)); }

	void Trace(void* User, const SmVec3* From, const SmVec3* To, const SmVec3* Min, const SmVec3* Max, SmTrace* Out)
	{
		const FSweep& S = *static_cast<FSweep*>(User);
		const FVector Low = ToUnreal(*Min), High = ToUnreal(*Max), Middle = (Low + High) / 2, Half = ((High - Low) / 2).GetAbs();
		const FVector A = ToUnreal(*From) + Middle, B = ToUnreal(*To) + Middle;
		FHitResult Hit;
		if (Half.IsNearlyZero())
		{
			if (!S.World->LineTraceSingleByChannel(Hit, A, B, S.Rope, S.Query)) return;
			if (Hit.bStartPenetrating) Out->start_solid = 1;
			else sm_trace_contact(From, To, Min, Max, FromUnreal(Hit.ImpactPoint), FromDirection(Hit.ImpactNormal), 1, Out);
			return;
		}

		// Unreal calls a box that rests on something stuck, so ask with one a hair smaller.
		if (S.World->OverlapBlockingTestByChannel(A, FQuat::Identity, S.Body, Box(Half, -SM_GAP), S.Query))
		{
			Out->start_solid = 1;
			if (S.World->OverlapBlockingTestByChannel(B, FQuat::Identity, S.Body, Box(Half, -SM_GAP), S.Query)) { Out->fraction = 0; Out->end = *From; }
			return;
		}
		if (A == B) return;
		const FCollisionShape Small = Box(Half, -SM_GAP);
		auto Touched = [&](const FHitResult& Touch)
		{
			// At an edge, Unreal's direction lies between the two faces. A short ray tells whether there's a real one.
			const FVector N = Touch.bStartPenetrating ? Touch.Normal : Touch.ImpactNormal;
			FHitResult Ray;
			const bool bFace = Touch.GetComponent() && Touch.GetComponent()->LineTraceComponent(Ray, Touch.ImpactPoint + N * 2, Touch.ImpactPoint - N * 2, S.Query) && (Ray.ImpactNormal | N) > 0.999;
			sm_trace_contact(From, To, Min, Max, FromUnreal(bFace ? Ray.ImpactPoint : Touch.ImpactPoint), FromDirection(bFace ? Ray.ImpactNormal : N), bFace, Out);
		};
		FVector At = B;
		if (S.World->SweepSingleByChannel(Hit, A, B, FQuat::Identity, S.Body, Small, S.Query))
		{
			Touched(Hit);
			At = FMath::Lerp(A, B, FMath::Max(0.0, Hit.Time - SM_GAP / 4 * Cm / FVector::Dist(A, B)));
		}
		// One answer hides the other walls of a corner, so from there nudge the box along each axis it was moving on.
		// The library works out where the real box stops.
		for (int32 Axis = 0; Axis < 3; Axis++)
		{
			if (A[Axis] == B[Axis]) continue;
			FVector Nudge = FVector::ZeroVector;
			Nudge[Axis] = (B[Axis] > A[Axis] ? 3 : -3) * SM_GAP * Cm;
			if (S.World->SweepSingleByChannel(Hit, At, At + Nudge, FQuat::Identity, S.Body, Small, S.Query)) Touched(Hit);
		}
	}

	SmState Read(const SmPlayer* Player) { SmState S = {}; if (Player) sm_player_state(Player, &S); return S; }
}

ULegendaryMovementComponent::ULegendaryMovementComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PrePhysics;
}

void ULegendaryMovementComponent::BeginDestroy()
{
	sm_player_free(Player); sm_params_free(Params);
	Player = nullptr; Params = nullptr;
	Super::BeginDestroy();
}

void ULegendaryMovementComponent::Ensure()
{
	if (!Params) Params = sm_params_new(Preset.IsEmpty() ? nullptr : TCHAR_TO_UTF8(*Preset));
	if (!Params) { UE_LOG(LogTemp, Error, TEXT("Legendary Movement has no preset called \"%s\""), *Preset); Params = sm_params_new(nullptr); }
	if (!Player) { Previous = GetOwner() ? GetOwner()->GetActorLocation() : FVector::ZeroVector; Player = sm_player_new(FromUnreal(Previous)); }
}

void ULegendaryMovementComponent::Place(FVector Feet, FVector Velocity)
{
	Ensure();
	sm_player_free(Player);
	Player = sm_player_new(FromUnreal(Feet));
	if (!Velocity.IsZero()) sm_player_set(Player, FromUnreal(Feet), FromUnreal(Velocity));
	Previous = Feet; Leftover = 0; Stairs = 0; Bend = {}; bJump = bGrapple = bLurch = false;
	if (GetOwner()) GetOwner()->SetActorLocation(Feet);
}

void ULegendaryMovementComponent::Step()
{
	Ensure();
	Previous = Feet();
	if (BeforeStep) BeforeStep();
	SmInput In = {};
	In.yaw = -FMath::DegreesToRadians(View.Yaw); // theirs grows to the left
	In.pitch = FMath::DegreesToRadians(FRotator::NormalizeAxis(View.Pitch));
	In.forward = Forward; In.side = Right;
	In.crouch = bCrouch; In.sprint = bSprint;
	In.jump_pressed = bJump; In.grapple_pressed = bGrapple; In.lurch = bLurch;
	bJump = bGrapple = bLurch = false;

	FSweep Sweep = { GetWorld(), Channel, RopeChannel, FCollisionQueryParams(SCENE_QUERY_STAT(LegendaryMovement), false, GetOwner()) };
	sm_step(Player, &In, Params, Trace, &Sweep);

	const SmState S = Read(Player);
	Stairs += S.step_offset * Cm;
	if (S.wall_turn != 0)
	{
		Bend.Left -= FMath::RadiansToDegrees(S.wall_turn);
		Bend.Time = FMath::Min(Bend.Since, 0.2) * 1.3;
		Bend.Since = 0;
	}
	if (GetOwner()) GetOwner()->SetActorLocation(ToUnreal(S.pos));
	for (int32 I = 0; I < S.event_count; I++)
	{
		SmEvent E;
		if (sm_player_event(Player, I, &E)) OnMoved.Broadcast(ELegendaryEvent(E.kind), E.speed * Cm, E.value);
	}
	if (AfterStep) AfterStep();
}

void ULegendaryMovementComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
	if (bAutomatic) Advance(DeltaTime);
}

int32 ULegendaryMovementComponent::Advance(float DeltaTime)
{
	int32 Steps = 0;
	Leftover += FMath::Min(DeltaTime, 0.1f);
	while (Leftover >= StepTime) { Leftover -= StepTime; Steps++; Step(); } // taken off first, because a step may put the player elsewhere and start afresh
	return Steps;
}

void ULegendaryMovementComponent::Launch(FVector Velocity)
{
	Ensure();
	const FVector Here = Feet();
	sm_player_set(Player, FromUnreal(Here), FromUnreal(Velocity));
}

void ULegendaryMovementComponent::RestoreAir() { Ensure(); sm_player_restore_air(Player); }
void ULegendaryMovementComponent::KeepSliding() { Ensure(); sm_player_keep_sliding(Player); }

// A curved wall made of flat panels bends in steps. Spread each one over a bit more than the last panel took, so the view turns evenly.
float ULegendaryMovementComponent::FollowWall(float DeltaTime)
{
	Bend.Since += DeltaTime;
	const double Out = Bend.Time > DeltaTime ? Bend.Left * DeltaTime / Bend.Time : Bend.Left;
	Bend.Left -= Out; Bend.Time -= DeltaTime; Bend.Held += Out;
	const double Turn = Bend.Held * (1 - FMath::Exp(-20.0 * DeltaTime));
	Bend.Held -= Turn;
	return Turn;
}

bool ULegendaryMovementComponent::PredictWall(FVector& Normal, float& Closeness, float Seconds) const
{
	FSweep Sweep = { GetWorld(), Channel, RopeChannel, FCollisionQueryParams(SCENE_QUERY_STAT(LegendaryMovement), false, GetOwner()) };
	SmVec3 N = {};
	double Close = 0;
	if (!sm_player_predict_wall(Player, Params, Seconds, Trace, &Sweep, &N, &Close)) return false;
	Normal = Direction(N); Closeness = Close;
	return true;
}

bool ULegendaryMovementComponent::ClimbGauge(double& Height, bool& bGreen) const
{
	FSweep Sweep = { GetWorld(), Channel, RopeChannel, FCollisionQueryParams(SCENE_QUERY_STAT(LegendaryMovement), false, GetOwner()) };
	int32_t Zone = 0;
	Height = 0;
	const bool bShow = sm_player_climb_gauge(Player, Params, Trace, &Sweep, &Height, &Zone) == 1;
	bGreen = bShow && Zone == 1 && State() == ELegendaryState::Climb;
	return bShow;
}

float ULegendaryMovementComponent::SlideCooldown() const { return Read(Player).slide_cooldown; }
bool ULegendaryMovementComponent::SetParameter(FString Name, double Value) { Ensure(); return sm_params_set(Params, TCHAR_TO_UTF8(*Name), Value) == 1; }
double ULegendaryMovementComponent::GetParameter(FString Name) const { return Params ? sm_params_get(Params, TCHAR_TO_UTF8(*Name)) : NAN; }
ELegendaryState ULegendaryMovementComponent::State() const { return ELegendaryState(Read(Player).state); }
FVector ULegendaryMovementComponent::Feet() const { return Player ? ToUnreal(Read(Player).pos) : Previous; }
float ULegendaryMovementComponent::BetweenSteps() const { return FMath::Clamp(Leftover / StepTime, 0.0, 1.0); }
FVector ULegendaryMovementComponent::SmoothFeet() const { return FMath::Lerp(Previous, Feet(), BetweenSteps()); }
FVector ULegendaryMovementComponent::Velocity() const { return ToUnreal(Read(Player).vel); }
float ULegendaryMovementComponent::EyeHeight() const { return Read(Player).eye_height * Cm; }
bool ULegendaryMovementComponent::IsGrappling() const { return Read(Player).grappling != 0; }
FVector ULegendaryMovementComponent::GrapplePoint() const { return ToUnreal(Read(Player).grapple_point); }
bool ULegendaryMovementComponent::IsGrounded() const { return Read(Player).grounded != 0; }
FVector ULegendaryMovementComponent::WallNormal() const { const SmState S = Read(Player); return S.on_wall ? Direction(S.wall_normal) : FVector::ZeroVector; }
