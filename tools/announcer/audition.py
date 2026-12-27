"""Auditions announcer voices: each is invented from a written description, with no recording of
anyone as a reference, and reads the same real achievements (src/achievements.js).

    python tools/announcer/audition.py OUT_DIR [--device cuda:0|cpu] [--takes 4] [--voices unravelling-fast ...]

Writes OUT_DIR/<voice>-<take>.wav (the audition) and <voice>-<take>-again.wav (one more line, read
by copying that audition's voice: how every line would be recorded in one steady voice), and
report.json with what a speech recogniser heard in each.
Needs: qwen-tts, soundfile, librosa, faster-whisper. Models: Qwen3-TTS 1.7B VoiceDesign and Base (Apache 2.0).
"""
import argparse
import gc
import json
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
import torch
from faster_whisper import WhisperModel
from qwen_tts import Qwen3TTSModel

HOST = (
    " Slick, crowd-working host charm that keeps slipping into unpredictable menace: silky and "
    "chummy, then suddenly loud, then almost a whisper. Odd pauses in the middle of a thought, "
    "abrupt swings in pitch and volume, and chuckles in the wrong places. Clear diction."
)
VOICES = {
    "showman": "A middle-aged male American TV game show host with a warm, polished baritone and a "
               "grin you can hear, thoroughly enjoying other people's misfortune." + HOST,
    "unravelling": "A male game show host in his thirties with a wiry, elastic tenor voice, coming "
                   "apart live on air, giggling, breath catching, dangerously cheerful." + HOST,
    "unravelling-fast": "A male game show host in his thirties with a wiry, elastic tenor voice, talking "
                        "very fast, rattling the words out at breakneck speed as if the show is running "
                        "out of time. He is coming apart live on air, giggling, dangerously cheerful. "
                        "Slick, crowd-working charm that keeps slipping into menace, abrupt swings in "
                        "pitch and volume, chuckles in the wrong places, hardly a pause for breath. "
                        "Clear diction.",
    "hostess": "A glamorous middle-aged female game show host with a rich, velvety mezzo voice, "
               "purring at the audience one moment and shrieking with delight the next." + HOST,
    "quizmaster": "An elderly male quiz show host with a plummy, theatrical, gravelly voice, savouring "
                  "every syllable like a mad uncle with a secret." + HOST,
    "big-voice": "A male arena announcer with a very deep, booming, resonant bass voice, rolling his "
                 "words as if every disaster were the grand prize." + HOST,
}

AUDITION = (
    "Participation Trophy! You died. Here is an achievement. It is worth exactly what you think it is worth. "
    "Clinging To Life Like A Wet Sock! You won a fight with two health or less. The bookmakers are furious. "
    "The audience is delighted. "
    "Trust Issues! The treasure chest had teeth. From now on you will hit every chest first. "
    "This is healthy. This is fine."
)
AGAIN = "Hydration Is Important! You tried to drink a healing draught at full health. That is just juice with extra steps."


def load(name, device):
    return Qwen3TTSModel.from_pretrained(
        f"Qwen/Qwen3-TTS-12Hz-1.7B-{name}",
        device_map=device,
        dtype=torch.float32 if device == "cpu" else torch.bfloat16,
        attn_implementation="sdpa",
    )


def measure(path, listener):
    audio, rate = librosa.load(path, sr=16000)
    pitch, voiced, _ = librosa.pyin(audio, fmin=60, fmax=600, sr=rate)
    pitch = pitch[voiced]
    heard = " ".join(s.text.strip() for s in listener.transcribe(audio, language="en")[0])
    return {
        "seconds": round(len(audio) / rate, 2),
        "pitch_hz": round(float(np.median(pitch))),
        # Spread of the pitch in semitones: near 2 is a flat read, 5 and up is a lively one.
        "pitch_spread": round(float(np.std(12 * np.log2(pitch / np.median(pitch)))), 2),
        "heard": heard,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    parser.add_argument("--device", default="cuda:0")
    parser.add_argument("--takes", type=int, default=4)
    parser.add_argument("--voices", nargs="+", choices=VOICES, default=list(VOICES))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    clips = []
    model = load("VoiceDesign", args.device)
    for voice in args.voices:
        for take in range(1, args.takes + 1):
            path = args.out / f"{voice}-{take}.wav"
            clips.append(path)
            if path.exists():
                continue
            torch.manual_seed(take)
            wavs, rate = model.generate_voice_design(text=AUDITION, language="English", instruct=VOICES[voice])
            sf.write(path, wavs[0], rate)
            print(path, flush=True)
    del model
    gc.collect()
    torch.cuda.empty_cache()

    model = load("Base", args.device)
    for audition in list(clips):
        path = audition.with_name(f"{audition.stem}-again.wav")
        clips.append(path)
        if path.exists():
            continue
        torch.manual_seed(1)
        wavs, rate = model.generate_voice_clone(
            text=AGAIN, language="English", ref_audio=str(audition), ref_text=AUDITION)
        sf.write(path, wavs[0], rate)
        print(path, flush=True)
    del model

    listener = WhisperModel("small.en", device="cpu", compute_type="int8")
    report = {path.stem: measure(path, listener) for path in clips}
    (args.out / "report.json").write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
