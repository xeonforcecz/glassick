"""Wake-word mic client. Listens locally for "Rámečku" (openWakeWord), records
the command until silence, and hands it to the frame:
    POST /api/voice/stt  (audio -> Czech text via Scribe)
    POST /api/voice/command  (text -> understood + acted on)
Only the short post-wake clip ever leaves the device.

    python wake.py                        # real (needs a trained model; see README)
    python wake.py --model ramecku.onnx   # explicit model path
    python wake.py --simulate             # no mic/model: type Czech commands

Czech isn't a shipped wake word, so the "Rámečku" openWakeWord model must be
trained separately (see README). Until then, --simulate exercises the whole
server pipeline (STT is skipped; you type the text).
"""
import argparse
import io
import os
import sys
import time
import wave

import requests

from common import SERVER_URL

SAMPLE_RATE = 16000
AUDIO_FRAME_MS = 80
SILENCE_SEC = 1.2
MAX_COMMAND_SEC = 8
SILENCE_RMS = 250  # int16 mean-abs below this counts as silence


def send_command(text, person=None):
    requests.post(
        f"{SERVER_URL}/api/voice/command",
        json={"text": text, "person": person},
        timeout=30,
    )


def send_audio(wav_bytes):
    res = requests.post(
        f"{SERVER_URL}/api/voice/stt",
        data=wav_bytes,
        headers={"content-type": "audio/wav"},
        timeout=30,
    )
    text = (res.json().get("text") or "").strip()
    print(f"heard: {text!r}")
    if text:
        send_command(text)


def to_wav(pcm_bytes):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)
        wav.writeframes(pcm_bytes)
    return buf.getvalue()


def simulate():
    print("simulate mode — type a Czech command per line (Ctrl-D to quit):")
    for line in sys.stdin:
        line = line.strip()
        if line:
            send_command(line)
            print("  sent.")


def listen(model_path):
    import numpy as np
    import sounddevice as sd
    from openwakeword.model import Model

    oww = Model(wakeword_models=[model_path]) if model_path else Model()
    block = int(SAMPLE_RATE * AUDIO_FRAME_MS / 1000)
    print("listening for the wake word… (Ctrl-C to stop)")
    with sd.InputStream(
        samplerate=SAMPLE_RATE, channels=1, dtype="int16", blocksize=block
    ) as stream:
        while True:
            audio, _ = stream.read(block)
            pcm = audio.reshape(-1)
            if max(oww.predict(pcm).values()) > 0.5:
                print("wake!")
                _record_and_send(stream, block, np)


def _record_and_send(stream, block, np):
    frames = []
    silent = 0.0
    start = time.time()
    while time.time() - start < MAX_COMMAND_SEC:
        audio, _ = stream.read(block)
        pcm = audio.reshape(-1)
        frames.append(pcm.tobytes())
        silent = silent + AUDIO_FRAME_MS / 1000 if float(np.abs(pcm).mean()) < SILENCE_RMS else 0.0
        if silent >= SILENCE_SEC:
            break
    send_audio(to_wav(b"".join(frames)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", help="path to the trained 'Rámečku' openWakeWord model")
    ap.add_argument(
        "--simulate", action="store_true", help="no mic/model; type commands instead"
    )
    args = ap.parse_args()
    if args.simulate:
        simulate()
    else:
        listen(args.model or os.environ.get("GLASSICK_WAKE_MODEL"))


if __name__ == "__main__":
    main()
