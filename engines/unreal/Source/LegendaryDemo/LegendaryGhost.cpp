#include "LegendaryGhost.h"
#include "Kismet/GameplayStatics.h"
#include "LegendaryLights.h"

using V = FVector;
static constexpr int32 Every = 3;
static constexpr double Tick = 1.0 / 60;

void FLegendaryGhost::Record(const FVector& Feet, double Facing, EDoing What, const FVector& Hook)
{
	if (Ticks++ % Every) return;
	At.Add(Feet); Yaw.Add(FMath::UnwindRadians(Facing)); Doing.Add(What); Hooks.Add(What == Rope ? Hook : V::ZeroVector);
}

// Joints as (right, up, forward), from the feet, for someone 72 tall.
enum EJoint { Hips, Neck, Head, ElbowL, HandL, ElbowR, HandR, KneeL, FootL, KneeR, FootR, Joints };
using FPose = TStaticArray<V, Joints>;

static FPose Pose(uint8 What, double Phase)
{
	const double K = FMath::Sin(Phase), Up = FMath::Cos(Phase);
	auto Of = [](std::initializer_list<V> All) { FPose P; int32 I = 0; for (const V& A : All) P[I++] = A; return P; };
	auto Knee = [](double X, double S) { return V(X, 21 + 5 * FMath::Max(0.0, S), 4 + 13 * S); };
	auto Foot = [](double X, double S, double Lift) { return V(X, 4 + 13 * FMath::Max(0.0, Lift), -5 + 20 * S - 9 * FMath::Max(0.0, Lift)); };
	auto Elbow = [](double X, double S) { return V(X * 1.25, 43, -3 + 10 * S); };
	auto Hand = [](double X, double S) { return V(X, 42 + 9 * FMath::Max(0.0, S), 8 + 15 * S); };
	FPose Running = Of({ V(0, 38, 0), V(0, 58, 8), V(0, 68, 12), Elbow(-12, -K), Hand(-12, -K), Elbow(12, K), Hand(12, K), Knee(-5, K), Foot(-5, K, Up), Knee(5, -K), Foot(5, -K, -Up) });
	switch (What)
	{
		case FLegendaryGhost::Air: return Of({ V(0, 42, 0), V(0, 61, 6), V(0, 71, 10), V(-19, 60, 0), V(-27, 69, 8), V(19, 58, -4), V(27, 64, -12), V(-6, 36, 17), V(-6, 18, 12), V(6, 26, -8), V(6, 17, -24) });
		case FLegendaryGhost::Slide: return Of({ V(0, 11, -4), V(0, 29, -19), V(0, 40, -20), V(-14, 21, -28), V(-17, 5, -33), V(13, 30, -6), V(12, 34, 8), V(-5, 19, 14), V(-5, 5, 32), V(6, 10, 15), V(6, 4, 42) });
		case FLegendaryGhost::Climb: return Of({ V(0, 36, 0), V(0, 56, 3), V(0, 66, 4), V(-12, 62 + 8 * K, 10), V(-10, 74 + 14 * K, 15), V(12, 62 - 8 * K, 10), V(10, 74 - 14 * K, 15), V(-6, 26 + 8 * K, 13), V(-6, 10 + 10 * K, 12), V(6, 26 - 8 * K, 13), V(6, 10 - 10 * K, 12) });
		case FLegendaryGhost::Rope: return Of({ V(0, 38, -8), V(2, 58, 2), V(0, 68, 5), V(-15, 50, -4), V(-20, 40, -14), V(9, 70, 10), V(10, 84, 19), V(-5, 26, -14), V(-5, 14, -27), V(5, 32, 4), V(5, 15, -8) });
		case FLegendaryGhost::WallLeft: case FLegendaryGhost::WallRight: // feet to the wall, body away from it, a hand along it
		{
			const double Side = What == FLegendaryGhost::WallLeft ? -1 : 1;
			for (V& P : Running) P = V(P.X - Side * (P.Y - 20) * 0.42 + Side * 6, P.Y * 0.95, P.Z);
			const int32 Touch = Side < 0 ? ElbowL : ElbowR;
			Running[Touch] = V(Side * 4, 52, 6); Running[Touch + 1] = V(Side * 15, 58, 12);
			return Running;
		}
		default: return Running;
	}
}

/** A tapered four-sided bar, lit differently on each side so it has a shape. */
static void Limb(FLegendaryLights& Lights, const V& A, const V& B, double From, double To, const FLinearColor& One, const FLinearColor& Two)
{
	const V D = (B - A).GetSafeNormal(), S = (D ^ (FMath::Abs(D.Y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0))).GetSafeNormal(), T = S ^ D;
	const V Out[] = { S, T, -S, -T };
	for (int32 I = 0; I < 4; I++) Lights.Quad(A + Out[I] * From, A + Out[(I + 1) % 4] * From, B + Out[(I + 1) % 4] * To, B + Out[I] * To, I % 2 ? Two : One);
}

void FLegendaryGhost::Draw(FLegendaryLights& Lights, double Time, const FVector& Eye)
{
	const double K = FMath::Max(0.0, (Time - First) / (Every * Tick));
	const int32 I = FMath::FloorToInt32(K), N = At.Num();
	if (I + 1 >= N || Yaw.Num() != N || Doing.Num() != N || Hooks.Num() != N) return;
	if (Far.Num() != N)
	{
		Far = { 0 };
		for (int32 J = 1; J < N; J++) { const double D = V::Dist(At[J - 1], At[J]); Far.Add(Far.Last() + (D < 200 ? D : 0)); }
	}
	const double F = V::Dist(At[I], At[I + 1]) > 200 ? 0 : K - I; // it fell, and was put back
	const V Pos = FMath::Lerp(At[I], At[I + 1], F);
	const double Show = FMath::Clamp((V::Dist(Pos + V(0, 36, 0), Eye) - 60) / 180, 0.0, 1.0);
	if (Show <= 0) return;
	const double Turn = Yaw[I] + FMath::UnwindRadians(double(Yaw[I + 1]) - Yaw[I]) * F, Stride = FMath::Lerp(Far[I], Far[I + 1], F) / 95 * PI;
	const V Ahead(-FMath::Sin(Turn), 0, -FMath::Cos(Turn)), Right(FMath::Cos(Turn), 0, -FMath::Sin(Turn));
	// Blended over a few moments, so it moves from one pose to the next.
	double All = 0;
	FPose P;
	for (V& Joint : P) Joint = V::ZeroVector;
	for (int32 J = I - 1; J <= I + 2; J++)
	{
		const double Share = FMath::Max(0.0, 2 - FMath::Abs(J - K));
		const FPose One = Pose(Doing[FMath::Clamp(J, 0, N - 1)], Stride);
		for (int32 X = 0; X < Joints; X++) P[X] += One[X] * Share;
		All += Share;
	}
	for (V& Joint : P) { Joint /= All; Joint = Pos + Right * Joint.X + V(0, Joint.Y, 0) + Ahead * Joint.Z; }

	const FLinearColor Core(0.9f, 0.82f, 1), Edge(0.5f, 0.22f, 1), Line(0.75f, 0.5f, 1);
	const double Thin = 0.25 + 0.75 * Show, Dim = 0.35 + 0.65 * Show;
	const FLinearColor One = (Edge + (Core - Edge) * 0.75f) * Dim, Two = Edge * Dim;
	struct FLimb { EJoint A, B; double From, To; };
	static const FLimb Limbs[] = { { Hips, Neck, 7, 10 }, { Neck, ElbowL, 4, 3 }, { ElbowL, HandL, 3, 2 }, { Neck, ElbowR, 4, 3 }, { ElbowR, HandR, 3, 2 },
		{ Hips, KneeL, 5.5, 4 }, { KneeL, FootL, 4, 2 }, { Hips, KneeR, 5.5, 4 }, { KneeR, FootR, 4, 2 } };
	for (const FLimb& L : Limbs) Limb(Lights, P[L.A], P[L.B], L.From * Thin / 2, L.To * Thin / 2, One, Two);
	Limb(Lights, P[Head] - V(0, 6 * Thin, 0), P[Head], 1.5 * Thin, 5 * Thin, One, Two);
	Limb(Lights, P[Head], P[Head] + V(0, 5 * Thin, 0), 5 * Thin, 2 * Thin, One, Two);
	if (!Hooks[I].IsZero()) Limb(Lights, P[HandR], Hooks[I], 0.8 * Thin, 1.6, Line, Line * 0.6f);
	// Two streaks of light, from the shoulders and the heels, that narrow to nothing.
	const int32 Long = FMath::Min(I + 1, 14);
	for (const double Height : { 56.0, 6.0 }) for (int32 J = 0; J < Long; J++)
	{
		const V B = At[I - J], A = J ? At[I - J + 1] : Pos, Lift(0, Height, 0);
		if (V::Dist(A, B) > 200 || V::Dist(A, B) < 0.5 || V::Dist(B + Lift, Eye) < 60) continue;
		Limb(Lights, A + Lift, B + Lift, 2 * Thin * (1 - double(J) / Long), 2 * Thin * (1 - double(J + 1) / Long), Edge * 0.9f, Edge * 0.5f);
	}
}

ULegendaryRecords* ULegendaryRecords::Open(int32 Version)
{
	const FString Slot = FString::Printf(TEXT("course-%d"), Version);
	ULegendaryRecords* Records = Cast<ULegendaryRecords>(UGameplayStatics::LoadGameFromSlot(Slot, 0));
	if (!Records) Records = NewObject<ULegendaryRecords>();
	Records->Slot = Slot;
	return Records;
}

void ULegendaryRecords::Add(double Time, const TArray<double>& Sections, const FLegendaryGhost& Lap)
{
	if (!Times.Num() || Time < Times[0]) { Splits = Sections; Ghost = Lap; }
	Times.Add(Time);
	Times.Sort();
	Times.SetNum(FMath::Min(10, Times.Num()));
	if (!UGameplayStatics::SaveGameToSlot(this, Slot, 0)) UE_LOG(LogTemp, Warning, TEXT("Couldn't save the lap"));
}

ULegendaryChoices* ULegendaryChoices::Open()
{
	ULegendaryChoices* Choices = Cast<ULegendaryChoices>(UGameplayStatics::LoadGameFromSlot(TEXT("choices"), 0));
	return Choices ? Choices : NewObject<ULegendaryChoices>();
}

void ULegendaryChoices::Save()
{
	if (!UGameplayStatics::SaveGameToSlot(this, TEXT("choices"), 0)) UE_LOG(LogTemp, Warning, TEXT("Couldn't save the controller layout"));
}
