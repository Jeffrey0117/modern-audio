/**
 * PCM 工具模組 - TypedArray 操作
 *
 * 提供 PCM 音訊資料的格式轉換、重採樣、聲道處理等功能
 */

// ============================================================================
// 型別定義
// ============================================================================

/** PCM 格式 */
export type PcmFormat = 'int8' | 'int16' | 'int24' | 'int32' | 'float32';

/** 聲道模式 */
export type ChannelMode = 'mono' | 'stereo' | 'interleaved' | 'planar';

/** 音訊緩衝區 */
export interface AudioBuffer {
  /** PCM 資料 (正規化 -1.0 ~ 1.0) */
  data: Float32Array;
  /** 聲道數 */
  channels: number;
  /** 取樣率 */
  sampleRate: number;
  /** 樣本數 (每聲道) */
  sampleCount: number;
}

/** 重採樣選項 */
export interface ResampleOptions {
  /** 目標取樣率 */
  targetSampleRate: number;
  /** 品質 (1-5, 5 最高) */
  quality?: number;
}

// ============================================================================
// 格式轉換
// ============================================================================

/**
 * 將 Int8Array 轉換為 Float32Array
 */
export function int8ToFloat32(input: Int8Array | Uint8Array): Float32Array {
  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    // Uint8 是 unsigned (0-255), Int8 是 signed (-128 ~ 127)
    if (input instanceof Uint8Array) {
      output[i] = (input[i] - 128) / 128;
    } else {
      output[i] = input[i] / 128;
    }
  }
  return output;
}

/**
 * 將 Int16Array 轉換為 Float32Array
 */
export function int16ToFloat32(input: Int16Array): Float32Array {
  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    output[i] = input[i] / 32768;
  }
  return output;
}

/**
 * 將 Int32Array 轉換為 Float32Array
 */
export function int32ToFloat32(input: Int32Array): Float32Array {
  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    output[i] = input[i] / 2147483648;
  }
  return output;
}

/**
 * 將 Float32Array 轉換為 Int16Array
 */
export function float32ToInt16(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    output[i] = Math.round(sample * 32767);
  }
  return output;
}

/**
 * 將 Float32Array 轉換為 Uint8Array (8-bit unsigned)
 */
export function float32ToUint8(input: Float32Array): Uint8Array {
  const output = new Uint8Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    output[i] = Math.round(sample * 127 + 128);
  }
  return output;
}

/**
 * 將 Float32Array 轉換為 Int32Array
 */
export function float32ToInt32(input: Float32Array): Int32Array {
  const output = new Int32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    output[i] = Math.round(sample * 2147483647);
  }
  return output;
}

// ============================================================================
// 聲道處理
// ============================================================================

/**
 * 將交錯格式轉換為平面格式
 *
 * 交錯: [L0, R0, L1, R1, ...]
 * 平面: [[L0, L1, ...], [R0, R1, ...]]
 */
export function deinterleave(
  interleaved: Float32Array,
  channels: number
): Float32Array[] {
  const samplesPerChannel = Math.floor(interleaved.length / channels);
  const result: Float32Array[] = [];

  for (let ch = 0; ch < channels; ch++) {
    const channelData = new Float32Array(samplesPerChannel);
    for (let i = 0; i < samplesPerChannel; i++) {
      channelData[i] = interleaved[i * channels + ch];
    }
    result.push(channelData);
  }

  return result;
}

/**
 * 將平面格式轉換為交錯格式
 */
export function interleave(channelData: Float32Array[]): Float32Array {
  const channels = channelData.length;
  if (channels === 0) return new Float32Array(0);

  const samplesPerChannel = channelData[0].length;
  const result = new Float32Array(samplesPerChannel * channels);

  for (let i = 0; i < samplesPerChannel; i++) {
    for (let ch = 0; ch < channels; ch++) {
      result[i * channels + ch] = channelData[ch][i];
    }
  }

  return result;
}

/**
 * 轉換為單聲道 (混音)
 */
export function toMono(
  data: Float32Array,
  channels: number
): Float32Array {
  if (channels === 1) return data;

  const samplesPerChannel = Math.floor(data.length / channels);
  const result = new Float32Array(samplesPerChannel);

  for (let i = 0; i < samplesPerChannel; i++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      sum += data[i * channels + ch];
    }
    result[i] = sum / channels;
  }

  return result;
}

/**
 * 轉換為立體聲 (複製單聲道到兩個聲道)
 */
export function toStereo(monoData: Float32Array): Float32Array {
  const result = new Float32Array(monoData.length * 2);

  for (let i = 0; i < monoData.length; i++) {
    result[i * 2] = monoData[i];     // Left
    result[i * 2 + 1] = monoData[i]; // Right
  }

  return result;
}

/**
 * 混合多個音訊軌道
 */
export function mix(tracks: Float32Array[], gains?: number[]): Float32Array {
  if (tracks.length === 0) return new Float32Array(0);

  const maxLength = Math.max(...tracks.map((t) => t.length));
  const result = new Float32Array(maxLength);
  const trackGains = gains ?? tracks.map(() => 1 / tracks.length);

  for (let i = 0; i < maxLength; i++) {
    let sum = 0;
    for (let t = 0; t < tracks.length; t++) {
      if (i < tracks[t].length) {
        sum += tracks[t][i] * (trackGains[t] ?? 1);
      }
    }
    result[i] = sum;
  }

  return result;
}

// ============================================================================
// 重採樣
// ============================================================================

/**
 * 線性插值重採樣
 */
export function resampleLinear(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number
): Float32Array {
  if (inputSampleRate === targetSampleRate) {
    return input;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.floor(input.length / ratio);
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const srcIndexFloor = Math.floor(srcIndex);
    const srcIndexCeil = Math.min(srcIndexFloor + 1, input.length - 1);
    const t = srcIndex - srcIndexFloor;

    // 線性插值
    output[i] = input[srcIndexFloor] * (1 - t) + input[srcIndexCeil] * t;
  }

  return output;
}

/**
 * 重採樣 (使用 sinc 插值，較高品質)
 */
export function resample(
  input: Float32Array,
  inputSampleRate: number,
  options: ResampleOptions
): Float32Array {
  const { targetSampleRate, quality = 3 } = options;

  if (inputSampleRate === targetSampleRate) {
    return input;
  }

  // 對於簡單情況使用線性插值
  if (quality <= 2) {
    return resampleLinear(input, inputSampleRate, targetSampleRate);
  }

  // Sinc 插值
  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.floor(input.length / ratio);
  const output = new Float32Array(outputLength);
  const windowSize = quality * 2 + 1;

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const srcIndexFloor = Math.floor(srcIndex);
    let sum = 0;
    let weightSum = 0;

    for (let j = -quality; j <= quality; j++) {
      const idx = srcIndexFloor + j;
      if (idx >= 0 && idx < input.length) {
        const x = srcIndex - idx;
        // Sinc function with Hann window
        const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
        const window = 0.5 * (1 - Math.cos((2 * Math.PI * (j + quality)) / windowSize));
        const weight = sinc * window;
        sum += input[idx] * weight;
        weightSum += weight;
      }
    }

    output[i] = weightSum > 0 ? sum / weightSum : 0;
  }

  return output;
}

// ============================================================================
// 音量處理
// ============================================================================

/**
 * 調整音量
 */
export function adjustGain(data: Float32Array, gain: number): Float32Array {
  const result = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    result[i] = data[i] * gain;
  }
  return result;
}

/**
 * 正規化音量 (峰值正規化)
 */
export function normalize(data: Float32Array, targetPeak = 1.0): Float32Array {
  let maxAbs = 0;
  for (let i = 0; i < data.length; i++) {
    const abs = Math.abs(data[i]);
    if (abs > maxAbs) maxAbs = abs;
  }

  if (maxAbs === 0) return data;

  const gain = targetPeak / maxAbs;
  return adjustGain(data, gain);
}

/**
 * 計算 RMS (Root Mean Square)
 */
export function calculateRms(data: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i] * data[i];
  }
  return Math.sqrt(sum / data.length);
}

/**
 * 計算峰值
 */
export function calculatePeak(data: Float32Array): number {
  let max = 0;
  for (let i = 0; i < data.length; i++) {
    const abs = Math.abs(data[i]);
    if (abs > max) max = abs;
  }
  return max;
}

/**
 * 計算分貝 (dB)
 */
export function amplitudeToDb(amplitude: number): number {
  if (amplitude <= 0) return -Infinity;
  return 20 * Math.log10(amplitude);
}

/**
 * 分貝轉振幅
 */
export function dbToAmplitude(db: number): number {
  return Math.pow(10, db / 20);
}

// ============================================================================
// 淡入淡出
// ============================================================================

/**
 * 淡入效果
 */
export function fadeIn(
  data: Float32Array,
  durationSamples: number,
  curve: 'linear' | 'exponential' | 'logarithmic' = 'linear'
): Float32Array {
  const result = new Float32Array(data);
  const fadeLength = Math.min(durationSamples, data.length);

  for (let i = 0; i < fadeLength; i++) {
    let gain: number;
    const t = i / fadeLength;

    switch (curve) {
      case 'exponential':
        gain = t * t;
        break;
      case 'logarithmic':
        gain = Math.sqrt(t);
        break;
      default:
        gain = t;
    }

    result[i] *= gain;
  }

  return result;
}

/**
 * 淡出效果
 */
export function fadeOut(
  data: Float32Array,
  durationSamples: number,
  curve: 'linear' | 'exponential' | 'logarithmic' = 'linear'
): Float32Array {
  const result = new Float32Array(data);
  const fadeLength = Math.min(durationSamples, data.length);
  const startIndex = data.length - fadeLength;

  for (let i = 0; i < fadeLength; i++) {
    let gain: number;
    const t = 1 - i / fadeLength;

    switch (curve) {
      case 'exponential':
        gain = t * t;
        break;
      case 'logarithmic':
        gain = Math.sqrt(t);
        break;
      default:
        gain = t;
    }

    result[startIndex + i] *= gain;
  }

  return result;
}

// ============================================================================
// 剪輯和串接
// ============================================================================

/**
 * 剪輯音訊片段
 */
export function slice(
  data: Float32Array,
  startSample: number,
  endSample?: number
): Float32Array {
  const start = Math.max(0, startSample);
  const end = endSample !== undefined ? Math.min(endSample, data.length) : data.length;
  return data.slice(start, end);
}

/**
 * 串接多個音訊片段
 */
export function concat(...segments: Float32Array[]): Float32Array {
  const totalLength = segments.reduce((sum, seg) => sum + seg.length, 0);
  const result = new Float32Array(totalLength);

  let offset = 0;
  for (const segment of segments) {
    result.set(segment, offset);
    offset += segment.length;
  }

  return result;
}

/**
 * 填充靜音
 */
export function padSilence(
  data: Float32Array,
  startSamples: number,
  endSamples: number
): Float32Array {
  const result = new Float32Array(startSamples + data.length + endSamples);
  result.set(data, startSamples);
  return result;
}

// ============================================================================
// 建立音訊緩衝區
// ============================================================================

/**
 * 建立空的音訊緩衝區
 */
export function createBuffer(
  channels: number,
  sampleCount: number,
  sampleRate: number
): AudioBuffer {
  return {
    data: new Float32Array(sampleCount * channels),
    channels,
    sampleRate,
    sampleCount,
  };
}

/**
 * 從 Float32Array 建立音訊緩衝區
 */
export function createBufferFromData(
  data: Float32Array,
  channels: number,
  sampleRate: number
): AudioBuffer {
  return {
    data,
    channels,
    sampleRate,
    sampleCount: Math.floor(data.length / channels),
  };
}

/**
 * 產生靜音
 */
export function generateSilence(samples: number): Float32Array {
  return new Float32Array(samples);
}

/**
 * 產生正弦波
 */
export function generateSine(
  frequency: number,
  sampleRate: number,
  durationSeconds: number,
  amplitude = 1.0
): Float32Array {
  const samples = Math.floor(sampleRate * durationSeconds);
  const result = new Float32Array(samples);
  const angularFrequency = 2 * Math.PI * frequency;

  for (let i = 0; i < samples; i++) {
    result[i] = amplitude * Math.sin((angularFrequency * i) / sampleRate);
  }

  return result;
}

/**
 * 產生白噪音
 */
export function generateWhiteNoise(samples: number, amplitude = 1.0): Float32Array {
  const result = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    result[i] = (Math.random() * 2 - 1) * amplitude;
  }
  return result;
}
