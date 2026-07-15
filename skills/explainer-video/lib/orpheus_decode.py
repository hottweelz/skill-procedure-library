#!/usr/bin/env python3
"""Generate one Orpheus TTS WAV through Ollama and the SNAC ONNX decoder."""

import argparse
import json
import re
import sys
import urllib.request
import wave

import numpy as np
import onnxruntime
from huggingface_hub import hf_hub_download

CUSTOM_TOKEN_PREFIX = "<custom_token_"
SAMPLE_RATE = 24_000


def token_to_id(token_text, index):
    token_string = token_text.strip()
    if not token_string.startswith(CUSTOM_TOKEN_PREFIX) or not token_string.endswith(">"):
        return None
    try:
        token_id = int(token_string[14:-1]) - 10 - ((index % 7) * 4096)
    except ValueError:
        return None
    return token_id if token_id > 0 else None


def convert_to_audio(snac_session, multiframe):
    num_frames = len(multiframe) // 7
    frame = multiframe[: num_frames * 7]
    codes_0 = np.array([], dtype=np.int32)
    codes_1 = np.array([], dtype=np.int32)
    codes_2 = np.array([], dtype=np.int32)

    for frame_index in range(num_frames):
        token_index = 7 * frame_index
        codes_0 = np.append(codes_0, frame[token_index])
        codes_1 = np.append(codes_1, [frame[token_index + 1], frame[token_index + 4]])
        codes_2 = np.append(
            codes_2,
            [
                frame[token_index + 2],
                frame[token_index + 3],
                frame[token_index + 5],
                frame[token_index + 6],
            ],
        )

    codes_0 = np.expand_dims(codes_0, axis=0)
    codes_1 = np.expand_dims(codes_1, axis=0)
    codes_2 = np.expand_dims(codes_2, axis=0)

    if (
        np.any(codes_0 < 0)
        or np.any(codes_0 > 4096)
        or np.any(codes_1 < 0)
        or np.any(codes_1 > 4096)
        or np.any(codes_2 < 0)
        or np.any(codes_2 > 4096)
    ):
        return None

    input_names = [item.name for item in snac_session.get_inputs()]
    audio_hat = snac_session.run(None, dict(zip(input_names, [codes_0, codes_1, codes_2])))[0]
    return (audio_hat[:, :, 2048:4096] * 32767).astype(np.int16).reshape(-1)


def decode_tokens(snac_session, response_text):
    custom_tokens = re.findall(r"<custom_token_\d+>", response_text)
    if not custom_tokens:
        preview = response_text.strip().replace("\n", " ")[:240]
        raise RuntimeError(
            "Ollama response did not contain Orpheus custom audio tokens."
            + (f" Response preview: {preview}" if preview else "")
        )
    buffer = []
    chunks = []
    count = 0
    for custom_token in custom_tokens:
        token = token_to_id(custom_token, count)
        if token is None:
            continue
        buffer.append(token)
        count += 1
        if count % 7 == 0 and count > 27:
            audio = convert_to_audio(snac_session, buffer[-28:])
            if audio is not None:
                chunks.append(audio)
    if not chunks:
        raise RuntimeError("Ollama returned tokens, but none decoded into audio.")
    return np.concatenate(chunks)


def request_tokens(model, ollama_url, voice, script, options, timeout):
    prompt = f"<|audio|>{voice}: {script}<|eot_id|><custom_token_4>"
    payload = {
        "model": model,
        "prompt": prompt,
        "raw": True,
        "stream": False,
        "options": {
            "num_predict": options["max_tokens"],
            "temperature": options["temperature"],
            "top_p": options["top_p"],
            "top_k": options["top_k"],
        },
    }
    request = urllib.request.Request(
        f"{ollama_url.rstrip('/')}/api/generate",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        data = json.loads(response.read().decode("utf-8"))
    return data.get("response", "")


def load_snac_session():
    model_path = hf_hub_download(
        "onnx-community/snac_24khz-ONNX",
        subfolder="onnx",
        filename="decoder_model.onnx",
    )
    return onnxruntime.InferenceSession(model_path, providers=["CPUExecutionProvider"])


def write_wav(path, samples):
    with wave.open(path, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(SAMPLE_RATE)
        wav_file.writeframes(samples.tobytes())
    return len(samples) / SAMPLE_RATE


def parse_args():
    parser = argparse.ArgumentParser(description="Generate one Orpheus TTS WAV via Ollama.")
    parser.add_argument("--text", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--voice", default="tara")
    parser.add_argument("--ollama-url", default="http://127.0.0.1:11434")
    parser.add_argument("--model", default="orpheus-tts-local")
    parser.add_argument("--max-tokens", type=int, default=256000)
    parser.add_argument("--temperature", type=float, default=0.85)
    parser.add_argument("--top-p", type=float, default=0.90)
    parser.add_argument("--top-k", type=int, default=80)
    parser.add_argument("--timeout", type=int, default=600)
    return parser.parse_args()


def main():
    args = parse_args()
    options = {
        "max_tokens": args.max_tokens,
        "temperature": args.temperature,
        "top_p": args.top_p,
        "top_k": args.top_k,
    }
    try:
        snac_session = load_snac_session()
        response_text = request_tokens(
            args.model, args.ollama_url, args.voice, args.text, options, args.timeout
        )
        samples = decode_tokens(snac_session, response_text)
        duration = write_wav(args.out, samples)
    except Exception as error:
        print(f"orpheus_decode error: {error}", file=sys.stderr)
        return 1
    print(f"{duration:.6f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
