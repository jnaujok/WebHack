"""Makes the ending of the winning achievement: the dungeon's Off Switch is thrown, the announcer runs
down like a record on a stopped turntable, and a plain voice says "System deactivated."

    python tools/announcer/switch_off.py RECORDINGS_DIR

Reads wonWebHack.flac there (record.py) and writes wonWebHack-ending.flac beside it, which finish.mjs
uses as it is. The second voice is deactivated.flac: the stock voice af_bella of Kokoro-82M (Apache 2.0).
Needs ffmpeg, numpy, librosa and soundfile.
"""
import subprocess
import sys
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf

RATE = 24000
PACE = 1.15  # as finish.mjs
SLOWS_FROM = 5.55  # seconds into the recording: "I was going | to let you win"
SPEECH_ENDS = 6.74
GAP = 0.7  # silence before the second voice, in seconds


def level(audio, rms=0.19):
    """Brings speech to the same loudness as the other clips (its RMS while someone is speaking)."""
    loud = audio[np.abs(audio) > 0.02 * np.abs(audio).max()]
    audio = audio * rms / np.sqrt(np.mean(loud**2))
    return np.tanh(audio / 0.84) * 0.84  # rounds off the few highest peaks


def run_down(audio):
    """Plays the audio at a speed that falls steadily from full to nothing: pitch and pace drop together."""
    seconds = 2 * len(audio) / RATE  # a steady fall to a stop takes twice as long
    x = np.arange(int(seconds * RATE)) / (seconds * RATE)
    position = (x - x**2 / 2) * 2 * len(audio)
    slowed = np.interp(position, np.arange(len(audio)), audio)
    return slowed * np.minimum(1, (1 - x) / 0.35)


def main():
    folder = Path(sys.argv[1])
    paced = folder / "wonWebHack-paced.wav"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", folder / "wonWebHack.flac", "-af",
                    f"atrim=end={SPEECH_ENDS},atempo={PACE}", "-ar", str(RATE), "-ac", "1", paced], check=True)
    line, _ = librosa.load(paced, sr=RATE)
    paced.unlink()
    second, _ = librosa.load(Path(__file__).with_name("deactivated.flac"), sr=RATE)
    line = level(line)
    at = int(SLOWS_FROM / PACE * RATE)
    ending = np.concatenate([line[:at], run_down(line[at:]), np.zeros(int(GAP * RATE)),
                             level(second, 0.15), np.zeros(int(0.4 * RATE))])
    sf.write(folder / "wonWebHack-ending.flac", ending, RATE)


if __name__ == "__main__":
    main()
