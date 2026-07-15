const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const VOICES = {
  tara: 'tara',
  leah: 'leah',
  jess: 'jess',
  leo: 'leo',
  dan: 'dan',
  mia: 'mia',
  zac: 'zac',
  zoe: 'zoe',
};

const DEFAULTS = {
  maxTokens: 256000,
  temperature: 0.85,
  topP: 0.90,
  topK: 80,
  timeout: 600,
};

function resolvePython() {
  if (process.env.ORPHEUS_PYTHON) return process.env.ORPHEUS_PYTHON;
  const cyberFmVenv = path.join(
    os.homedir(), 'Projects', 'CyberFM AI DJ', '.venv-orpheus-cpp', 'bin', 'python'
  );
  return fs.existsSync(cyberFmVenv) ? cyberFmVenv : 'python3';
}

async function generateVoice({ text, voice = 'tara', outputPath, opts = {} }) {
  if (!text || !outputPath) throw new Error('Orpheus TTS requires text and outputPath');

  const voiceId = VOICES[String(voice).toLowerCase()] || voice;
  const python = resolvePython();
  const decoder = path.join(__dirname, 'orpheus_decode.py');
  const ollamaUrl = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
  const model = process.env.ORPHEUS_MODEL || 'orpheus-tts-local';
  const wavPath = outputPath.replace(/\.mp3$/i, '') + '.orpheus.wav';

  const r = spawnSync(python, [
    decoder,
    '--text', text,
    '--out', wavPath,
    '--voice', voiceId,
    '--ollama-url', ollamaUrl,
    '--model', model,
    '--max-tokens', String(opts.maxTokens ?? DEFAULTS.maxTokens),
    '--temperature', String(opts.temperature ?? DEFAULTS.temperature),
    '--top-p', String(opts.topP ?? DEFAULTS.topP),
    '--top-k', String(opts.topK ?? DEFAULTS.topK),
    '--timeout', String(opts.timeout ?? DEFAULTS.timeout),
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

  if (r.status !== 0) {
    throw new Error('Orpheus decode failed: ' + (r.stderr || r.error || 'unknown error'));
  }
  if (!fs.existsSync(wavPath) || fs.statSync(wavPath).size === 0) {
    throw new Error('Orpheus decode did not create a readable WAV file' + (r.stderr ? ': ' + r.stderr : ''));
  }

  const enc = spawnSync('ffmpeg', [
    '-y', '-i', wavPath, '-c:a', 'libmp3lame', '-q:a', '4', outputPath,
  ], { stdio: 'pipe' });
  try { fs.unlinkSync(wavPath); } catch (_) {}
  if (enc.status !== 0) {
    throw new Error('ffmpeg WAV to MP3 failed: ' + enc.stderr.toString());
  }
  return outputPath;
}

module.exports = { generateVoice, VOICES };
