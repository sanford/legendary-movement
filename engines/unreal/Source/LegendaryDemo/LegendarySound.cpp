#include "LegendarySound.h"

ULegendarySound::ULegendarySound(const FObjectInitializer& Init) : Super(Init)
{
	NumChannels = 2;
	bAllowSpatialization = false;
	bIsUISound = true;
}

bool ULegendarySound::Init(int32& SampleRate)
{
	Rate = SampleRate;
	Hiss.Band(1400, Rate);
	return true;
}

// The browser's own filters, so it sounds like ours.
void ULegendarySound::FFilter::Low(double Tone, double PerSecond)
{
	const double W = 2 * PI * FMath::Min(Tone, PerSecond * 0.45) / PerSecond, C = FMath::Cos(W), Alpha = FMath::Sin(W) / (2 * 1.122), A0 = 1 + Alpha;
	B0 = B2 = (1 - C) / 2 / A0; B1 = (1 - C) / A0; A1 = -2 * C / A0; A2 = (1 - Alpha) / A0;
}

void ULegendarySound::FFilter::Band(double Tone, double PerSecond)
{
	const double W = 2 * PI * Tone / PerSecond, Alpha = FMath::Sin(W) / 2, A0 = 1 + Alpha;
	B0 = Alpha / A0; B1 = 0; B2 = -B0; A1 = -2 * FMath::Cos(W) / A0; A2 = (1 - Alpha) / A0;
}

double ULegendarySound::FFilter::Next(double X)
{
	const double Y = B0 * X + B1 * X1 + B2 * X2 - A1 * Y1 - A2 * Y2;
	X2 = X1; X1 = X; Y2 = Y1; Y1 = Y;
	return Y;
}

void ULegendarySound::Update(float Volume, float Speed, bool bSliding)
{
	const double Rush = FMath::Clamp((Speed - 150) / 900.0, 0.0, 1.0);
	SynthCommand([this, Volume, Rush, bSliding] { MasterTo = Volume; WindTo = Rush * 0.5; WindToneTo = 250 + Rush * 1800; HissTo = bSliding ? 0.12 : 0; });
}

void ULegendarySound::Hit(float Tone, float Level, float Length)
{
	FVoice V;
	V.Cut = V.CutTo = Tone; V.Level = Level; V.End = 0.001; V.Length = Length;
	Play(V);
}

void ULegendarySound::Notes(std::initializer_list<float> Tones, float Gap, float Level, float Length)
{
	double Wait = 0;
	for (const float Tone : Tones)
	{
		FVoice V;
		V.Tone = V.ToneTo = Tone; V.Cut = Tone * 6; V.CutTo = Tone * 1.2; V.Level = Level; V.Rise = 0.01; V.End = 0.0001; V.Length = Length; V.Age = -Wait;
		Play(V);
		Wait += Gap;
	}
}

void ULegendarySound::Sweep()
{
	FVoice V;
	V.Tone = 180; V.ToneTo = 900; V.Cut = 600; V.CutTo = 3200; V.Level = 0.16; V.Rise = 0.03; V.End = 0.0001; V.Length = 0.32;
	Play(V);
}

int32 ULegendarySound::OnGenerateAudio(float* Out, int32 Num)
{
	auto Noise = [this] { Seed ^= Seed << 13; Seed ^= Seed >> 17; Seed ^= Seed << 5; return Seed / 2147483648.0 - 1; };
	auto Slide = [](double From, double To, double K) { return From * FMath::Pow(To / From, FMath::Min(1.0, K)); };
	auto Ease = [this](double& Value, double To, double Time) { Value += (To - Value) * (1 - FMath::Exp(-1 / (Time * Rate))); };
	const double Dt = 1 / Rate;
	for (int32 I = 0; I + 1 < Num; I += 2)
	{
		Ease(Master, MasterTo, 0.05); Ease(WindLevel, WindTo, 0.1); Ease(WindTone, WindToneTo, 0.1); Ease(HissLevel, HissTo, 0.04);
		if (I % 32 == 0) Wind.Low(WindTone, Rate);
		double Sum = Wind.Next(Noise()) * WindLevel + Hiss.Next(Noise()) * HissLevel;
		for (FVoice& V : Voices)
		{
			V.Age += Dt;
			if (V.Age < 0 || V.Age > V.Length) continue;
			const double K = V.Age / V.Length;
			if (I % 32 == 0 || V.Age < Dt * 2) V.Filter.Low(Slide(V.Cut, V.CutTo, K), Rate);
			double Wave;
			if (V.Tone > 0)
			{
				// A sawtooth, with its jump rounded off so high notes don't buzz.
				const double Step = Slide(V.Tone, V.ToneTo, K) * Dt;
				V.Phase = FMath::Frac(V.Phase + Step);
				Wave = 2 * V.Phase - 1;
				if (V.Phase < Step) { const double T = V.Phase / Step; Wave -= T + T - T * T - 1; }
				else if (V.Phase > 1 - Step) { const double T = (V.Phase - 1) / Step; Wave -= T * T + T + T + 1; }
			}
			else Wave = Noise();
			const double Loud = V.Age < V.Rise ? Slide(0.0001, V.Level, V.Age / V.Rise) : Slide(V.Level, V.End, (V.Age - V.Rise) / (V.Length - V.Rise));
			Sum += V.Filter.Next(Wave) * Loud;
		}
		Out[I] = Out[I + 1] = FMath::Clamp(Sum * Master, -1.0, 1.0);
	}
	Voices.RemoveAll([](const FVoice& V) { return V.Age > V.Length; });
	return Num;
}
