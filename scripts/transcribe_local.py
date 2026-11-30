#!/usr/bin/env python3
"""
Transcrição local com faster-whisper (https://github.com/SYSTRAN/faster-whisper — licença MIT).

Uso: transcribe_local.py SEG_000.wav [SEG_001.wav ...] --segment-sec 600 --model base [--language pt]
Entrada: WAVs PCM 16-bit, mono, 16 kHz (gerados pelo FFmpeg do servidor; assim não dependemos de outro decodificador).
Stdout: JSON {language, language_probability, duration, segments:[{start,end,text,no_speech_prob,avg_logprob}]}
Stderr: linhas "PROGRESS <0..1>".
"""
import argparse, json, sys, wave
import numpy as np


def load_wav(path):
    with wave.open(path, "rb") as w:
        if (w.getnchannels(), w.getsampwidth(), w.getframerate()) != (1, 2, 16000):
            raise SystemExit(f"{path}: esperado WAV mono 16-bit 16 kHz")
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio", nargs="*")
    ap.add_argument("--download-only", action="store_true", help="só baixa/carrega o modelo (pré-aquecimento) e sai")
    ap.add_argument("--segment-sec", type=float, default=600)
    ap.add_argument("--model", default="base")
    ap.add_argument("--language", default=None)
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--compute-type", default="int8")
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--model-dir", default=None)
    a = ap.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print("faster-whisper não instalado (pip install faster-whisper)", file=sys.stderr)
        return 3

    model = WhisperModel(a.model, device=a.device, compute_type=a.compute_type, cpu_threads=a.threads, download_root=a.model_dir)
    if a.download_only:
        print(f"modelo '{a.model}' pronto", file=sys.stderr)
        return 0
    if not a.audio:
        print("informe ao menos um WAV", file=sys.stderr)
        return 2
    language = None if (not a.language or a.language == "auto") else a.language
    out, total, done, detected, prob = [], 0.0, 0.0, None, 0.0
    audios = [load_wav(p) for p in a.audio] if len(a.audio) == 1 else None  # 1 arquivo: já em memória
    for idx, path in enumerate(a.audio):
        audio = audios[0] if audios else load_wav(path)
        seg_len = len(audio) / 16000.0
        total += seg_len
        # o idioma é detectado no 1º trecho e reaproveitado nos demais (mais rápido e consistente)
        segments, info = model.transcribe(
            audio, language=language or detected, vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 500}, beam_size=5, condition_on_previous_text=False,
        )
        if detected is None:
            detected, prob = info.language, info.language_probability
        offset = idx * a.segment_sec
        for s in segments:
            text = s.text.strip()
            if text:
                out.append({"start": round(s.start + offset, 2), "end": round(s.end + offset, 2), "text": text,
                            "no_speech_prob": round(s.no_speech_prob, 3), "avg_logprob": round(s.avg_logprob, 3)})
            print(f"PROGRESS {min(1.0, (done + s.end) / max(1e-3, seg_len * len(a.audio))):.3f}", file=sys.stderr, flush=True)
        done += seg_len
    json.dump({"language": detected, "language_probability": round(prob, 3), "duration": round(total, 2), "segments": out}, sys.stdout, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
