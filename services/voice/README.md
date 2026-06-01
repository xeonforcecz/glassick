# Glassick — local voice & vision services

These run on the **Mac mini** (the always-on "brain"), not on the Pi frame.
Recognition is 100% local; only a short post-wake audio clip and the matched
person *key* are ever sent to the frame's server.

## Install

```bash
cd services/voice
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

Optional env: `GLASSICK_SERVER_URL` (default `http://localhost:8080`),
`GLASSICK_CACHE_DIR`, `GLASSICK_CAMERA`, `GLASSICK_FACE_THRESHOLD` (default `0.42`).

## 1. Enroll the family

Put a few varied photos per person in `secrets/faces/<key>/`, where `<key>`
matches a `key` in `config/people.json` (include the **actual evening lighting**
where the frame hangs):

```
secrets/faces/alex/*.jpg
secrets/faces/sam/*.jpg
```

```bash
python enroll.py          # -> secrets/face-gallery.json
python enroll.py alex      # re-enroll one person
```

## 2. Tag the photo library (nightly, after the import)

```bash
python index_faces.py        # -> cache/photos/faces.json  (incremental)
python index_faces.py --all  # full re-index
```

The frame's server merges `faces.json` at query time, so "fotky Robina" works.

## 3. Camera greeter

```bash
python greeter.py            # POSTs /api/greeting when a known face lingers
```

## 4. Wake word + commands

```bash
python wake.py --simulate              # type Czech commands (no model/mic needed)
python wake.py --model ramecku.onnx    # real, once the model is trained
```

### Training "Rámečku"

Picovoice Porcupine has no Czech, so train a custom **openWakeWord** model:

- Synthesize "Rámečku" with piper-sample-generator + the Czech voice
  `cs_CZ-jirka` (strip diacritics; augment heavily — only one Czech voice exists).
- Train in the openWakeWord Colab; drop the resulting `.onnx`/`.tflite` here and
  pass it with `--model`.
- Add a few real family recordings and tune the threshold for <0.5 false wakes/hr.

## Run at boot

launchd plists on the mini: one for `greeter.py`, one for `wake.py`, plus a
launchd/cron timer running `index_faces.py` right after the nightly importer.
