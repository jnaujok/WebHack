"""Records the achievements in the announcer's voice.

    node tools/announcer/lines.mjs > lines.json
    python tools/announcer/record.py lines.json OUT_DIR [--device cuda:0|cpu] [--only ID ... [--better]]

The voice is voice.flac, an invented one (audition.py, "unravelling-fast", take 2) that no real
person's recording went into. Each line is read up to TRIES times, until a speech recogniser hears
the right words and the pitch and pace suit the voice; otherwise the best reading is kept.
Writes OUT_DIR/<id>.flac and OUT_DIR/report.json (score, pitch and what was heard, per line).
Lines already in the report are skipped, so a stopped run can simply be started again. --only reads
the named lines again; with --better, in new ways, more fussily, keeping the old one if none beats it.
finish.mjs turns the results into the game's sound files. Needs the same packages as audition.py.
"""
import argparse
import difflib
import json
import re
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
import torch
from faster_whisper import WhisperModel

from audition import AUDITION, load

VOICE = Path(__file__).with_name("voice.flac")
TRIES = 4
GOOD = 0.9
FUSSY = 0.985
# The recogniser writes some numbers as digits.
NUMBERS = {"10": "ten", "10th": "tenth", "11": "eleven", "20": "twenty", "25": "twentyfive", "40": "forty",
           "50": "fifty", "90": "ninety", "100": "onehundred"}


def words(text):
    return [NUMBERS.get(word, word) for word in re.sub(r"[^a-z0-9 ]", "", text.lower().replace("-", " ")).split()]


def pitch(audio, rate):
    found, voiced, _ = librosa.pyin(audio, fmin=60, fmax=600, sr=rate)
    found = found[voiced]
    return float(np.median(found)) if len(found) else 0.0


def judge(line, wav, rate, voice_pitch, listener):
    audio = librosa.resample(np.asarray(wav, dtype=np.float32), orig_sr=rate, target_sr=16000)
    heard = " ".join(s.text.strip() for s in listener.transcribe(audio, language="en")[0])
    same = difflib.SequenceMatcher(None, "".join(words(line)), "".join(words(heard))).ratio()
    hz = pitch(audio, 16000)
    drift = abs(12 * np.log2(hz / voice_pitch)) if hz else 12.0  # semitones from the voice's own pitch
    pace = len(line) / (len(audio) / 16000)  # characters a second; the voice's own is about 16
    # Up to three semitones either way is ordinary acting.
    score = same - 0.05 * max(0.0, drift - 3) - 0.05 * max(0.0, 11 - pace)
    return {"score": round(float(score), 3), "words": round(same, 3), "pitch_hz": round(hz),
            "seconds": round(len(audio) / 16000, 2), "heard": heard}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("lines", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--device", default="cuda:0")
    parser.add_argument("--only", nargs="+")
    parser.add_argument("--better", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    lines = json.loads(args.lines.read_text())
    report_path = args.out / "report.json"
    report = json.loads(report_path.read_text()) if report_path.exists() else {}

    listener = WhisperModel("small.en", device="cpu", compute_type="int8")
    voice, rate = librosa.load(VOICE, sr=16000)
    voice_pitch = pitch(voice, rate)
    model = load("Base", args.device)
    prompt = model.create_voice_clone_prompt(ref_audio=str(VOICE), ref_text=AUDITION)

    for id in args.only or lines:
        line = lines[id]
        if not args.only and report.get(id, {}).get("line") == line:
            continue
        old = report.get(id)
        best = old if args.better and old and old["line"] == line else None
        first = old["seed"] + 1 if args.better and old else 1
        for seed in range(first, first + TRIES):
            torch.manual_seed(seed)
            # The speech model makes 12.5 tokens a second: this stops a reading that runs away.
            wavs, rate = model.generate_voice_clone(
                text=line, language="English", voice_clone_prompt=prompt, max_new_tokens=60 + 2 * len(line))
            result = {"line": line, "seed": seed, **judge(line, wavs[0], rate, voice_pitch, listener)}
            if best is None or result["score"] > best["score"]:
                best = result
                sf.write(args.out / f"{id}.flac", wavs[0], rate)
            if best["score"] >= (FUSSY if args.better else GOOD):
                break
        report[id] = best
        report_path.write_text(json.dumps(report, indent=2))
        print(f"{len(report)}/{len(lines)} {id} score {best['score']} after {seed}", flush=True)


if __name__ == "__main__":
    main()
