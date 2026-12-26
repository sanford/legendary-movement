#pragma once

#include "Components/SynthComponent.h"
#include "LegendarySound.generated.h"

/** Wind that rises with speed, slide hiss, footsteps, and notes for moves and the race. Made as it plays, the way src/audio.js does it. */
UCLASS()
class ULegendarySound : public USynthComponent
{
	GENERATED_BODY()

public:
	ULegendarySound(const FObjectInitializer& Init);
	/** Every frame. Speed in inches a second. */
	void Update(float Volume, float Speed, bool bSliding);
	/** A burst of noise. */
	void Hit(float Tone, float Level, float Length);
	/** Soft synth notes, one after another. */
	void Notes(std::initializer_list<float> Tones, float Gap = 0.07f, float Level = 0.12f, float Length = 0.35f);
	/** One rising swoop, for the mantle boost. */
	void Sweep();

protected:
	virtual bool Init(int32& SampleRate) override;
	virtual int32 OnGenerateAudio(float* Out, int32 Num) override;

private:
	struct FFilter
	{
		double B0 = 0, B1 = 0, B2 = 0, A1 = 0, A2 = 0, X1 = 0, X2 = 0, Y1 = 0, Y2 = 0;
		void Low(double Tone, double PerSecond);
		void Band(double Tone, double PerSecond);
		double Next(double X);
	};
	/** Tone, filter and loudness each slide from one value to the other. Tone 0 is noise. */
	struct FVoice { double Tone = 0, ToneTo = 0, Cut = 0, CutTo = 0, Level = 0, Rise = 0, End = 0, Length = 0, Age = 0, Phase = 0; FFilter Filter; };
	void Play(const FVoice& Voice) { SynthCommand([this, Voice] { Voices.Add(Voice); }); }

	// Only touched while making sound.
	TArray<FVoice> Voices;
	FFilter Wind, Hiss;
	double Rate = 48000, Master = 0, MasterTo = 0, WindLevel = 0, WindTo = 0, WindTone = 250, WindToneTo = 250, HissLevel = 0, HissTo = 0;
	uint32 Seed = 1;
};
