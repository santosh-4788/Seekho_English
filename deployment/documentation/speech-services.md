# Optional speech & AI services (Phase 4)

Everything in Speaking, Pronunciation and Listening works **without** these — the app uses its built-in fallbacks
and tells learners which mode is active. Each service is free, runs on **your** server, and is switched on by
putting its URL in the API configuration (`appsettings.Production.json` or environment variables such as
`Speech__Ollama__BaseUrl`). Restart the API after changing configuration; the Speaking page shows what is detected.

| Service | What it adds | Fallback without it | Licence | Hardware |
|---|---|---|---|---|
| **Ollama** + a local model | Free conversation, role-play in character, natural corrections with Hindi explanations, AI end-of-session evaluation | Basic tutor: follows each scenario's questions, corrects common mistakes | Ollama MIT; model licences vary | 8 GB RAM for a 7B model (16 GB comfortable); a GPU makes replies much faster. On CPU a reply can take 10–60 s |
| **LanguageTool** server | Full grammar & style checking (tutor, pronunciation, writing tasks) | Built-in checker for ~20 common mistakes made by Hindi speakers | LGPL-2.1 | Java 17+, 1–2 GB RAM |
| **Vosk** server | Speaking with the microphone; audio is recognised on your server and never stored; per-word confidence for pronunciation | Typing (adults may opt in to the browser's own recogniser, which may send audio to Google/Apple/Microsoft — never offered to child accounts) | Apache-2.0 | ~300 MB RAM with a small model |
| **Piper** TTS | Natural server voices (cached on disk) | The device's built-in voice | piper1-gpl GPL-3.0; voice licences vary | CPU is enough |

**Security:** bind every service to `127.0.0.1` (or a private network) — the API talks to them; browsers never do.
The URLs come only from server configuration, never from requests. Recordings are processed in memory and
discarded. Requests to recognition, voices, grammar and the tutor are rate-limited per user (30/minute).

## Ollama (local language model)
1. Install from <https://ollama.com/download> (Windows installer, or `curl -fsSL https://ollama.com/install.sh | sh` on Linux).
   It listens on `http://127.0.0.1:11434`.
2. Pull a model, e.g. `ollama pull qwen2.5:7b-instruct` (~4.7 GB, Apache-2.0). On a low-memory machine try a 3B model
   such as `llama3.2:3b` (Llama 3.2 Community Licence). Check each model's licence page before use.
3. Configure:
   ```json
   "Speech": { "Ollama": { "BaseUrl": "http://127.0.0.1:11434", "Model": "qwen2.5:7b-instruct", "TimeoutSeconds": 120 } }
   ```
The API asks the model for JSON that follows a fixed schema (Ollama "structured outputs", Ollama 0.5+). If a reply is
missing or malformed, that turn is answered by the basic tutor and the learner sees a note. Child accounts get extra
safety instructions in the prompt and only child-suitable scenarios. Hindi written by small local models is
sometimes imperfect — prefer a 7B+ model if Hindi explanations matter.

## LanguageTool
1. Install Java 17+ (e.g. Eclipse Temurin) and download the LanguageTool desktop/server ZIP from
   <https://languagetool.org/download/>; unzip it.
2. Start the HTTP server from the unzipped folder, on localhost only:
   `java -cp languagetool-server.jar org.languagetool.server.HTTPServer --port 8081`
   (run it as a service with NSSM on Windows or a systemd unit on Linux).
3. Configure `"Speech": { "LanguageTool": { "BaseUrl": "http://127.0.0.1:8081", "Language": "en-GB" } }`.
For speech transcripts the API disables LanguageTool's casing/punctuation categories (recognisers don't produce them).

## Vosk (speech recognition)
1. Python 3.9+: `python -m venv vosk && vosk/bin/pip install vosk "websockets<14"` (Windows: `vosk\Scripts\pip`).
   The official server script uses the older `websockets` handler signature, hence the version pin
   (or change `async def recognize(websocket, path)` to `async def recognize(websocket, path=None)`).
2. Download `asr_server.py` from <https://github.com/alphacep/vosk-server/tree/master/websocket> and a model from
   <https://alphacephei.com/vosk/models> — `vosk-model-small-en-in-0.4` (Indian English, ~36 MB) works well for learners.
3. Run on localhost with 16 kHz audio (the app always sends 16 kHz mono):
   `VOSK_SERVER_INTERFACE=127.0.0.1 VOSK_SERVER_PORT=2700 VOSK_SAMPLE_RATE=16000 python asr_server.py vosk-model-small-en-in-0.4`
   (Docker alternative: `docker run -d -p 127.0.0.1:2700:2700 alphacep/kaldi-en:latest` — US English model.)
4. Configure `"Speech": { "Vosk": { "Url": "ws://127.0.0.1:2700" } }`.

## Piper (natural voices)
1. `python -m venv piper && piper/bin/pip install "piper-tts[http]"`, then download a voice, e.g.
   `piper/bin/python -m piper.download_voices en_GB-alba-medium` (voice licences are listed on each voice's model card).
2. Run: `piper/bin/python -m piper.http_server -m en_GB-alba-medium --host 127.0.0.1 --port 5000`
   (see the piper1-gpl README for the current options).
3. Configure `"Speech": { "Piper": { "BaseUrl": "http://127.0.0.1:5000/" } }`. Generated audio is cached under
   `App_Data/tts-cache` (oldest files removed beyond `MaxCachedFiles`).

## Checking it works
Open Speaking in the app: the panel at the top shows each service as on/off. Then: start a conversation (the badge
says "AI tutor" or "Basic tutor"), tap the microphone with "Speak (private)" selected, and press Listen on a tutor
message. `GET /api/speech/capabilities` returns the same information.

**Verification status of this release:** the API's clients for all four services are tested against fakes that follow
each service's documented protocol (including the exact vosk-server message sequence). They have not yet been run
against real installations — please run the checks above after installing, and report anything unexpected.
