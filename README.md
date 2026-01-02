# @modern-audio

Modern TypeScript audio processing library with zero dependencies.

## Packages

- `@modern-audio/core` - Core audio utilities

## Features

### WAV Module
- Read/write WAV files (8/16/24/32 bit PCM, 32-bit IEEE float)
- Parse WAV from buffer or file
- Create WAV from Float32Array
- Mono/Stereo/Multi-channel support

### PCM Module
- Format conversion (int8/int16/int32/float32)
- Channel processing (interleave, deinterleave, mono/stereo conversion)
- Resampling (linear and sinc interpolation)
- Volume processing (gain, normalize, RMS, peak)
- Fade in/out effects
- Audio slicing and concatenation
- Signal generators (silence, sine wave, white noise)

### MP3 Module
- Read MP3 file info (bitrate, sample rate, channels, duration)
- ID3v2 tag parsing (title, artist, album, etc.)
- Frame scanning and analysis
- VBR detection

## Installation

```bash
npm install @modern-audio/core
```

## Usage

### WAV Operations

```typescript
import { readWav, writeWav, createWav, parseWav } from '@modern-audio/core';

// Read WAV file
const wav = await readWav('audio.wav');
console.log(wav.sampleRate, wav.channels, wav.duration);

// Create WAV from samples
const samples = new Float32Array([0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5]);
const wavBuffer = createWav(samples, {
  channels: 1,
  sampleRate: 44100,
  bitDepth: 16
});

// Write WAV file
await writeWav('output.wav', samples, { sampleRate: 48000 });
```

### PCM Processing

```typescript
import {
  int16ToFloat32,
  float32ToInt16,
  toMono,
  toStereo,
  resample,
  normalize,
  fadeIn,
  fadeOut,
  generateSine
} from '@modern-audio/core';

// Convert 16-bit PCM to float
const floatData = int16ToFloat32(int16Data);

// Convert stereo to mono
const mono = toMono(stereoData, 2);

// Resample from 48kHz to 44.1kHz
const resampled = resample(data, 48000, { targetSampleRate: 44100 });

// Normalize audio
const normalized = normalize(data, 1.0);

// Generate 1 second of 440Hz sine wave
const sine = generateSine(440, 44100, 1.0);
```

### MP3 Info

```typescript
import { readMp3Info, readId3TagFromFile } from '@modern-audio/core';

// Get MP3 file info
const info = await readMp3Info('song.mp3');
console.log(info.bitrate, info.sampleRate, info.duration);

// Read ID3 tags
const tags = await readId3TagFromFile('song.mp3');
console.log(tags?.title, tags?.artist, tags?.album);
```

## License

MIT
