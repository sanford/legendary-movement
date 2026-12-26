#include "LegendaryLights.h"
#include "LegendaryCourse.h"
#include "ProceduralMeshComponent.h"

static const FVector Up(0, 1, 0);
static const FLinearColor White(0.9f, 1, 1), Ice(0.25f, 0.75f, 1), Gold(1, 0.78f, 0.2f);
static FLinearColor Metal(const FString& Medal) { return Medal == TEXT("Gold") ? Gold : Medal == TEXT("Silver") ? FLinearColor(0.8f, 0.88f, 0.95f) : Medal == TEXT("Bronze") ? FLinearColor(0.95f, 0.5f, 0.22f) : Ice; }
static FVector Ahead(double Yaw) { return FVector(-FMath::Sin(Yaw), 0, -FMath::Cos(Yaw)); }
static FVector Rightward(double Yaw) { return FVector(FMath::Cos(Yaw), 0, -FMath::Sin(Yaw)); }
static double Wrap(double V, double By) { V = FMath::Fmod(V, By); return V < 0 ? V + By : V; }

void FLegendaryLights::Bar(const FVector& A, const FVector& B, double Width, const FVector& View, const FLinearColor& Colour)
{
	const FVector D = (B - A).GetSafeNormal(), Side = (D ^ View).GetSafeNormal() * Width / 2, A1 = A - D * Width / 2, B1 = B + D * Width / 2; // ends overlap, so corners close
	Quad(A1 + Side, B1 + Side, B1 - Side, A1 - Side, Colour);
}

// Letters as strokes on a grid 4 wide and 6 tall: each pair of digits is a point, spaces lift the pen. The same as src/neon.js.
static const TMap<TCHAR, const TCHAR*>& Font()
{
	static const TMap<TCHAR, const TCHAR*> Letters = {
		{ 'A', TEXT("00064640 0343") }, { 'B', TEXT("00063645443303 3342413000") }, { 'C', TEXT("46060040") }, { 'D', TEXT("00063645413000") }, { 'E', TEXT("46060040 0333") },
		{ 'F', TEXT("460600 0333") }, { 'G', TEXT("460600404323") }, { 'H', TEXT("0006 4046 0343") }, { 'I', TEXT("0040 0646 2026") }, { 'J', TEXT("46400002") }, { 'K', TEXT("0006 460340") },
		{ 'L', TEXT("060040") }, { 'M', TEXT("0006234640") }, { 'N', TEXT("00064046") }, { 'O', TEXT("0006464000") }, { 'P', TEXT("0006464303") }, { 'Q', TEXT("0006464000 2240") },
		{ 'R', TEXT("0006464303 2340") }, { 'S', TEXT("460603434000") }, { 'T', TEXT("0646 2620") }, { 'U', TEXT("06004046") }, { 'V', TEXT("062046") }, { 'W', TEXT("0600234046") },
		{ 'X', TEXT("0046 0640") }, { 'Y', TEXT("0623 4623 2320") }, { 'Z', TEXT("06460040") },
		{ '0', TEXT("0006464000") }, { '1', TEXT("152620 1030") }, { '2', TEXT("064643030040") }, { '3', TEXT("06464000 0343") }, { '4', TEXT("060343 4640") }, { '5', TEXT("460603434000") },
		{ '6', TEXT("460600404303") }, { '7', TEXT("064620") }, { '8', TEXT("0006464000 0343") }, { '9', TEXT("430306464000") }, { '.', TEXT("2021") }, { '-', TEXT("1333") }, { '/', TEXT("0046") } };
	return Letters;
}

void FLegendaryLights::Text(const FString& String, const FVector& At, double Yaw, double Size, const FLinearColor& Colour)
{
	const FVector Right = Rightward(Yaw), View = Ahead(Yaw);
	const double U = Size / 6, First = -(String.Len() * 6 * U - 2 * U) / 2;
	for (int32 I = 0; I < String.Len(); I++)
	{
		const TCHAR* const* Strokes = Font().Find(FChar::ToUpper(String[I]));
		if (!Strokes) continue;
		FVector Last = FVector::ZeroVector;
		bool bDown = false;
		for (const TCHAR* C = *Strokes; *C; C += *C == ' ' ? 1 : 2)
		{
			if (*C == ' ') { bDown = false; continue; }
			const FVector Next = At + Right * (First + (I * 6 + (C[0] - '0')) * U) + Up * ((C[1] - '0' - 3) * U);
			if (bDown) Bar(Last, Next, U * 0.62, View, Colour);
			Last = Next; bDown = true;
		}
	}
}

void FLegendaryLights::Panel(const FLegendaryCourse& Course, double Time)
{
	const FVector At = Course.Sections[0].At + Up * (260 + 4 * FMath::Sin(Time * 1.4)), Right = Rightward(0), View = Ahead(0);
	const double W = 235, H = 116, CutX = 23.5, CutY = 27.84;
	auto P = [&](double X, double Y, double Back = 0) { return At + Right * X + Up * Y + View * Back; };
	Quad(P(-W, -H, 3), P(W, -H, 3), P(W, H, 3), P(-W, H, 3), FLinearColor(0.012f, 0.02f, 0.05f));
	const FVector Frame[] = { P(-W, -H), P(W - CutX, -H), P(W, -H + CutY), P(W, H), P(-W + CutX, H), P(-W, H - CutY) };
	for (int32 I = 0; I < 6; I++) Bar(Frame[I], Frame[(I + 1) % 6], 4, View, Ice);
	Text(Course.Section < 0 ? TEXT("Ready") : FString::Printf(TEXT("%.2f"), Course.Time), P(0, 63, -2), 0, 62, White);
	Text(Course.Best > 0 ? FString::Printf(TEXT("Best %.2f"), Course.Best) : TEXT("Best --.--"), P(0, 2, -2), 0, 28, Course.Best > 0 ? Metal(FLegendaryCourse::Medal(Course.Best)) : Ice);
	Text(Course.Last > 0 ? FString::Printf(TEXT("Last %.2f"), Course.Last) : TEXT("Cross to start"), P(0, -39, -2), 0, 22, Ice);
	const FString Next = Course.Best <= 0 || Course.Best > 100 ? TEXT("Bronze 100.00") : Course.Best > 80 ? TEXT("Silver 80.00") : Course.Best > 70 ? TEXT("Gold 70.00") : TEXT("Beat yourself");
	Text(Next, P(0, -77, -2), 0, 22, Metal(Next.StartsWith(TEXT("Beat")) ? FString(TEXT("Gold")) : Next.Left(Next.Find(TEXT(" ")))));
}

void FLegendaryLights::Pads(const FLegendaryCourse& Course, double Time)
{
	for (const FLegendaryCourse::FPad& Pad : Course.Pads)
	{
		const FVector F = Ahead(Pad.Yaw), R = Rightward(Pad.Yaw);
		if (Pad.Type == TEXT("ring"))
		{
			auto Spot = [&](double A, double K) { return Pad.At + (R * FMath::Cos(A) + Up * FMath::Sin(A)) * Pad.Radius * K; };
			for (int32 I = 0; I < 40; I++)
			{
				const double A = I * PI / 20, B = (I + 1) * PI / 20, Bright = 0.55 + 0.45 * FMath::Max(0.0, FMath::Sin(A * 3 - Time * 6));
				Quad(Spot(A, 1.12), Spot(B, 1.12), Spot(B, 1), Spot(A, 1), FLinearColor(Bright, 0.85 * Bright, 0.2 * Bright));
				if (I % 2) Quad(Spot(A, 1.22), Spot(B, 1.22), Spot(B, 1.18), Spot(A, 1.18), FLinearColor(0.7f, 0.35f, 0.05f));
			}
			continue;
		}
		const double W = Pad.Across, L = Pad.Along, T = L * 0.2;
		const FLinearColor Tint = Pad.Type == TEXT("boost") ? FLinearColor(0.15f, 1, 0.75f) : FLinearColor(1, 0.8f, 0.15f);
		auto P = [&](double X, double Z) { return Pad.At + R * X + F * Z + Up * (1.5 + Pad.Rise * Z + Pad.Tilt * X); };
		for (int32 I = 0; I < 4; I++) // arrows running the way it sends you
		{
			const double Z = -L + (I + 0.15) * L / 2, K = 0.35 + 0.65 * Wrap(I / 4.0 - Time * 1.8, 1), Tip = Z + L * 0.28;
			Quad(P(-W, Z), P(0, Tip), P(0, Tip + T), P(-W, Z + T), Tint * (1.15 - K));
			Quad(P(W, Z), P(0, Tip), P(0, Tip + T), P(W, Z + T), Tint * (1.15 - K));
		}
		for (const double X : { -W - 8, W + 8 }) Quad(P(X - 3, -L), P(X + 3, -L), P(X + 3, L), P(X - 3, L), Tint);
	}
}

void FLegendaryLights::Target(const FVector& Point, const FVector& Eye, bool bInReach, double Time)
{
	const FVector At = Point + (Eye - Point).GetSafeNormal() * 40, Gap = At - Eye; // clear of the beam
	const double Size = FMath::Max(22.0, Gap.Size() * 0.045) * (bInReach ? 0.8 : 1 + 0.12 * FMath::Sin(Time * 5));
	const FVector Side = FVector(-Gap.Z, 0, Gap.X).GetSafeNormal(), Rise = (Side ^ Gap).GetSafeNormal();
	const FLinearColor Colour = bInReach ? FLinearColor::White : FLinearColor(1, 0.62f, 0.12f);
	auto Spot = [&](double A, double K) { return At + (Side * FMath::Cos(A) + Rise * FMath::Sin(A)) * Size * K; };
	for (int32 I = 0; I < 28; I++)
	{
		const double A = I * PI / 14, B = (I + 1) * PI / 14;
		Quad(Spot(A, 1), Spot(B, 1), Spot(B, 0.8), Spot(A, 0.8), Colour);
		Tri(At, Spot(A, 0.25), Spot(B, 0.25), Colour);
	}
}

void FLegendaryLights::Rope(const FRope& R, const FVector& Eye)
{
	constexpr double FlyCoils = 26, Twist = 15, Whip = 0.28;
	const FLinearColor Strands[] = { FLinearColor(1, 0.55f, 0.1f), FLinearColor(0.95f, 0.9f, 0.8f) }, Claw(1, 0.78f, 0.45f), Light(1, 1, 0.85f);
	const FVector Whole = R.Point - R.Hand, D = Whole.GetSafeNormal();
	const bool bHeld = R.Held >= 0, bBack = R.Back >= 0;
	const double Out = bBack ? R.Reach * FMath::Pow(FMath::Max(0.0, 1 - R.Back / Whip), 1.6) : bHeld ? 1 : FMath::Min(1.0, R.Age / FMath::Max(R.Fly, 1.0 / 60));
	const FVector Tip = R.Hand + Whole * Out;
	const double Length = Whole.Size() * Out;
	if (Length < 4) return;
	const FVector U = (D ^ (FMath::Abs(D.Y) > 0.95 ? FVector(1, 0, 0) : Up)).GetSafeNormal(), V = U ^ D;

	// Loose while it flies, a quick hum when it bites, slack again on the way back.
	const double Coil = bBack ? 0.5 * FlyCoils * FMath::Min(1.0, R.Back / 0.08) : bHeld ? FlyCoils * 0.55 * FMath::Exp(-R.Held * 22) : FlyCoils * (1 - 0.45 * Out);
	const double Hum = bHeld && !bBack ? 7 * FMath::Exp(-R.Held * 7) * FMath::Cos(R.Held * 75) : 0, Sag = bBack ? Length * 0.1 : 0;
	auto At = [&](double T) // 0 at the hand, 1 at the claw
	{
		const double Loose = FMath::Sin(PI * FMath::Min(1.0, T * 1.02)), Turn = T * Length / 85 * 2 * PI - R.Age * 26;
		return FMath::Lerp(R.Hand, Tip, T) + (U * FMath::Cos(Turn) + V * FMath::Sin(Turn)) * Coil * Loose + U * Hum * FMath::Sin(PI * 3 * T) - Up * Sag * Loose;
	};
	// Two twisted strands, with more and thinner pieces near your hand. The twist is fixed to the claw, so it visibly reels in.
	const int32 N = FMath::Clamp(FMath::CeilToInt(Length / 4), 24, 200);
	FVector LastA[2], LastB[2];
	for (int32 I = 0; I <= N; I++)
	{
		const double T = FMath::Pow(double(I) / N, 1.5);
		const FVector P = At(T), View = Eye - P, Along = (At(FMath::Min(1.0, T + 0.002)) - At(FMath::Max(0.0, T - 0.002))).GetSafeNormal(), Side = (Along ^ View).GetSafeNormal(), Near = View.GetSafeNormal();
		const double Far = View.Size(), Thick = FMath::Max(FMath::Min(1.3, 0.12 + Far * 0.008), Far * 0.0021), Phase = (1 - T) * Length / Twist * 2 * PI;
		// Lights run from the claw to your hand while it pulls.
		const double Bead = bHeld && !bBack ? FMath::Max(0.0, 1 - FMath::Abs(Wrap((1 - T) * Length - R.Held * (500 + 700 * R.Pull), 130) - 12) / 12) : 0;
		for (int32 K = 0; K < 2; K++)
		{
			const double Q = Phase + K * PI, Wide = Thick * (0.7 + Bead * 0.9);
			const FVector C = P + Side * FMath::Sin(Q) * Thick * 0.75 + Near * FMath::Cos(Q) * Thick * 0.6, A = C + Side * Wide, B = C - Side * Wide;
			if (I) Quad(LastA[K], LastB[K], B, A, Strands[K] * ((0.62 + 0.38 * FMath::Cos(Q)) * (1 - Bead)) + Light * Bead);
			LastA[K] = A; LastB[K] = B;
		}
	}

	// The claw: three hooked fingers, open in flight, dug in once it bites.
	const double Size = FMath::Max(1.0, (Eye - Tip).Size() / 230), Bite = bHeld ? FMath::Min(1.0, R.Held / 0.07) : 0, Spin = (bHeld ? R.Fly : R.Age) * 14;
	const FVector Seat = Tip - D * (bHeld ? 9 * Size : 0);
	for (int32 I = 0; I < 3; I++)
	{
		const double A = Spin + I * 2 * PI / 3, Wide = 9 + 3 * Bite;
		const FVector Radial = U * FMath::Cos(A) + V * FMath::Sin(A), S = D ^ Radial;
		auto P = [&](double Forward, double Outward, double Across) { return Seat + (D * Forward + Radial * Outward + S * Across) * Size; };
		const FVector Joint[] = { P(-6, 0.5, 1.8), P(-6, 0.5, -1.8) }, Elbow[] = { P(1, Wide, 1.8), P(1, Wide, -1.8) }, Nail = P(12, Wide - 5 + 4 * Bite, 0), Inner = P(0, Wide - 4, 0);
		Quad(Joint[0], Joint[1], Elbow[1], Elbow[0], Claw);
		Tri(Elbow[0], Elbow[1], Nail, Claw);
		for (const FVector& E : Elbow) { Tri(E, Nail, Inner, Claw * 0.6f); Tri(E, Inner, P(-6, 0.5, 0), Claw * 0.6f); }
	}

	// The bite: a ring that opens on the surface, and sparks thrown back toward you.
	if (!bHeld || bBack || R.Held > 0.35) return;
	const double K = R.Held / 0.35, Fade = FMath::Pow(1 - K, 1.5), Ring = (8 + 46 * FMath::Sqrt(K)) * Size;
	const FLinearColor Colour = Light * (0.25 + 0.75 * Fade);
	const FVector Base = R.Point - D * 9 * Size;
	auto Spot = [&](double A, double Radius) { return Base + (U * FMath::Cos(A) + V * FMath::Sin(A)) * Radius; };
	for (int32 I = 0; I < 24; I++) { const double A = I * PI / 12, B = (I + 1) * PI / 12, In = Ring - 5 * Size * Fade; Quad(Spot(A, Ring), Spot(B, Ring), Spot(B, In), Spot(A, In), Colour); }
	for (int32 I = 0; I < 11; I++)
	{
		const FVector Go = (U * FMath::Cos(I * 2.4) + V * FMath::Sin(I * 2.4) - D * (0.35 + 0.5 * FMath::Frac(I * 0.37))).GetSafeNormal();
		const FVector Head = Base + Go * (90 + 25 * (I % 4)) * Size * K - Up * 60 * K * K * Size, Tail = Head - Go * 24 * Size * Fade, W = (Go ^ D) * 2.4 * Size * Fade;
		Tri(Tail - W, Tail + W, Head, Colour);
	}
}

void FLegendaryLights::Flare(const TArray<FVector>& Path, const FVector& Velocity, double Age)
{
	if (Age < 0 || Age > 1.1 || !Path.Num()) return;
	const FVector Dir = Velocity.GetSafeNormal(), Side = FVector(-Dir.Z, 0, Dir.X).GetSafeNormal(), Rise = Side ^ Dir, From = Path[0] + Up * 36;
	const FLinearColor Hot(0.85f, 1, 0.55f), Cool(0.2f, 0.9f, 0.45f);
	auto Glow = [&](double K, double Heat) { return (Cool + (Hot - Cool) * Heat) * K; };
	const int32 Now = Path.Num() - 1;
	for (int32 I = 2; I <= Now; I += 2)
	{
		const double K = 1 - ((Now - I) / 60.0 + FMath::Max(0.0, Age - Now / 60.0)) / 0.8;
		if (K > 0) for (const double S : { -11.0, 11.0 })
		{
			const FVector A = Path[I - 2] + Side * S + Up * 14, B = Path[I] + Side * S + Up * 14;
			Quad(A, B, B + Up * 10 * K, A + Up * 10 * K, Glow(K, K * K));
		}
	}
	if (const double Ring = 1 - Age / 0.4; Ring > 0)
	{
		auto Spot = [&](int32 I, double W) { const double A = I * PI / 12, R = 20 + 75 * (1 - Ring * Ring) - W; return From + (Side * FMath::Cos(A) + Rise * FMath::Sin(A)) * R; };
		for (int32 I = 0; I < 24; I++) Quad(Spot(I, 0), Spot(I + 1, 0), Spot(I + 1, 7 * Ring), Spot(I, 7 * Ring), Glow(Ring, Ring));
	}
	if (const double Rush = 1 - Age / 0.55; Rush > 0) for (int32 I = 0; I < 14; I++)
	{
		const FVector Round = Side * FMath::Cos(I * 2.4) + Rise * FMath::Sin(I * 2.4), At = From + Dir * (150 + I * 26) + Round * (70 + 14 * (I % 3)), W = (Dir ^ Round).GetSafeNormal() * 0.8 * Rush;
		Quad(At - W, At + W, At + Dir * 70 + W, At + Dir * 70 - W, Glow(0.7 * Rush, 0.5));
	}
}

void FLegendaryLights::Trail(const TArray<FVector>& Path, int64 Tick)
{
	// A low wall of light, fading with age. Counted from a fixed tick, so the pieces don't crawl as old ones drop off.
	for (int32 I = 8 - int32(Tick % 4); I < Path.Num() - 10; I += 4)
	{
		if (FVector::DistSquared(Path[I - 4], Path[I]) > FMath::Square(200)) continue; // put back after a fall
		const double K = 0.25 + 0.75 * I / Path.Num();
		Quad(Path[I - 4], Path[I], Path[I] + Up * 9, Path[I - 4] + Up * 9, FLinearColor(0.1 + 0.2 * K, 0.75 * K + 0.1, 0.9 * K + 0.1));
	}
}

void FLegendaryLights::Draw(UProceduralMeshComponent* Mesh)
{
	const FProcMeshSection* Section = Mesh->GetProcMeshSection(0);
	const int32 Had = Section ? Section->ProcVertexBuffer.Num() : 0, Used = Points.Num();
	// Keep the same size from frame to frame, because only then can Unreal reuse the buffers. The spare points draw nothing.
	const int32 Room = Used > Had ? FMath::DivideAndRoundUp(Used * 5 / 4, 3000) * 3000 : Had;
	const FVector Spare = Used ? Points.Last() : FVector::ZeroVector;
	while (Points.Num() < Room) { Points.Add(Spare); Colours.Add(FLinearColor::Black); }
	for (FVector& P : Points) P = FLegendaryCourse::ToUnreal(P);
	if (Room == Had) { Mesh->UpdateMeshSection_LinearColor(0, Points, {}, {}, {}, {}, {}, Colours, {}, false); return; }
	TArray<int32> Triangles;
	for (int32 I = 0; I < Room; I++) Triangles.Add(I);
	Mesh->CreateMeshSection_LinearColor(0, Points, Triangles, {}, {}, {}, {}, {}, Colours, {}, false, false);
}
