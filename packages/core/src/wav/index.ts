/**
 * WAV 模組 - 純 TypeScript 實作 WAV 讀寫
 *
 * WAV 格式說明：
 * - RIFF header (12 bytes)
 * - fmt chunk (24+ bytes)
 * - data chunk (8+ bytes + PCM data)
 *
 * 支援：
 * - 8/16/24/32 bit PCM
 * - 32 bit IEEE float
 * - Mono/Stereo/Multi-channel
 */

import { readFile, writeFile } from 'node:fs/promises';
import { readFileSync, writeFileSync } from 'node:fs';

// ============================================================================
// 型別定義
// ============================================================================

/** 音訊格式 */
export enum AudioFormat {
  PCM = 1,
  IEEE_FLOAT = 3,
}

/** WAV 檔案資訊 */
export interface WavInfo {
  /** 音訊格式 (1=PCM, 3=IEEE Float) */
  audioFormat: AudioFormat;
  /** 聲道數 */
  channels: number;
  /** 取樣率 (Hz) */
  sampleRate: number;
  /** 位元深度 (bits per sample) */
  bitDepth: number;
  /** 位元組率 (bytes per second) */
  byteRate: number;
  /** 區塊對齊 (bytes per sample frame) */
  blockAlign: number;
  /** 樣本數 */
  sampleCount: number;
  /** 音訊長度 (秒) */
  duration: number;
}

/** WAV 資料 */
export interface WavData extends WavInfo {
  /** PCM 資料 (交錯格式) */
  pcmData: Float32Array;
  /** 原始位元組資料 */
  rawData: Uint8Array;
}

/** WAV 寫入選項 */
export interface WavWriteOptions {
  /** 聲道數，預設 1 */
  channels?: number;
  /** 取樣率，預設 44100 */
  sampleRate?: number;
  /** 位元深度，預設 16 */
  bitDepth?: 8 | 16 | 24 | 32;
  /** 是否使用浮點格式 (32-bit only)，預設 false */
  float?: boolean;
}

// ============================================================================
// 常數
// ============================================================================

const RIFF = 0x46464952; // 'RIFF'
const WAVE = 0x45564157; // 'WAVE'
const FMT_ = 0x20746d66; // 'fmt '
const DATA = 0x61746164; // 'data'

// ============================================================================
// 讀取 WAV
// ============================================================================

/**
 * 解析 WAV 檔案
 *
 * @param buffer - WAV 檔案的二進位資料
 * @returns WAV 資料物件
 */
export function parseWav(buffer: ArrayBuffer | Uint8Array): WavData {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  // 驗證 RIFF header
  if (view.getUint32(0, true) !== RIFF) {
    throw new Error('Invalid WAV file: missing RIFF header');
  }

  if (view.getUint32(8, true) !== WAVE) {
    throw new Error('Invalid WAV file: missing WAVE format');
  }

  // 尋找 fmt 和 data chunk
  let offset = 12;
  let fmtChunk: { offset: number; size: number } | null = null;
  let dataChunk: { offset: number; size: number } | null = null;

  while (offset < data.length - 8) {
    const chunkId = view.getUint32(offset, true);
    const chunkSize = view.getUint32(offset + 4, true);

    if (chunkId === FMT_) {
      fmtChunk = { offset: offset + 8, size: chunkSize };
    } else if (chunkId === DATA) {
      dataChunk = { offset: offset + 8, size: chunkSize };
    }

    offset += 8 + chunkSize;
    // 確保對齊到偶數位元組
    if (chunkSize % 2 !== 0) {
      offset += 1;
    }
  }

  if (!fmtChunk) {
    throw new Error('Invalid WAV file: missing fmt chunk');
  }

  if (!dataChunk) {
    throw new Error('Invalid WAV file: missing data chunk');
  }

  // 解析 fmt chunk
  const audioFormat = view.getUint16(fmtChunk.offset, true);
  const channels = view.getUint16(fmtChunk.offset + 2, true);
  const sampleRate = view.getUint32(fmtChunk.offset + 4, true);
  const byteRate = view.getUint32(fmtChunk.offset + 8, true);
  const blockAlign = view.getUint16(fmtChunk.offset + 12, true);
  const bitDepth = view.getUint16(fmtChunk.offset + 14, true);

  if (audioFormat !== AudioFormat.PCM && audioFormat !== AudioFormat.IEEE_FLOAT) {
    throw new Error(`Unsupported audio format: ${audioFormat}`);
  }

  // 計算樣本數
  const bytesPerSample = bitDepth / 8;
  const sampleCount = dataChunk.size / (bytesPerSample * channels);
  const duration = sampleCount / sampleRate;

  // 提取原始資料
  const rawData = data.slice(dataChunk.offset, dataChunk.offset + dataChunk.size);

  // 轉換為 Float32Array (正規化到 -1.0 ~ 1.0)
  const pcmData = convertToFloat32(rawData, bitDepth, audioFormat === AudioFormat.IEEE_FLOAT);

  return {
    audioFormat,
    channels,
    sampleRate,
    bitDepth,
    byteRate,
    blockAlign,
    sampleCount,
    duration,
    pcmData,
    rawData,
  };
}

/**
 * 從檔案讀取 WAV
 */
export async function readWav(filePath: string): Promise<WavData> {
  const buffer = await readFile(filePath);
  return parseWav(buffer);
}

/**
 * 從檔案讀取 WAV（同步）
 */
export function readWavSync(filePath: string): WavData {
  const buffer = readFileSync(filePath);
  return parseWav(buffer);
}

// ============================================================================
// 寫入 WAV
// ============================================================================

/**
 * 建立 WAV 檔案
 *
 * @param pcmData - PCM 資料 (Float32Array, -1.0 ~ 1.0)
 * @param options - 寫入選項
 * @returns WAV 檔案的二進位資料
 */
export function createWav(
  pcmData: Float32Array | number[],
  options?: WavWriteOptions
): Uint8Array {
  const channels = options?.channels ?? 1;
  const sampleRate = options?.sampleRate ?? 44100;
  const bitDepth = options?.bitDepth ?? 16;
  const isFloat = options?.float ?? false;

  if (isFloat && bitDepth !== 32) {
    throw new Error('Float format only supports 32-bit');
  }

  const samples = pcmData instanceof Float32Array ? pcmData : new Float32Array(pcmData);
  const bytesPerSample = bitDepth / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const audioFormat = isFloat ? AudioFormat.IEEE_FLOAT : AudioFormat.PCM;

  // WAV 檔案大小: 44 bytes header + data
  const fileSize = 44 + dataSize;
  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // RIFF header
  view.setUint32(0, RIFF, true);
  view.setUint32(4, fileSize - 8, true);
  view.setUint32(8, WAVE, true);

  // fmt chunk
  view.setUint32(12, FMT_, true);
  view.setUint32(16, 16, true); // chunk size
  view.setUint16(20, audioFormat, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);

  // data chunk header
  view.setUint32(36, DATA, true);
  view.setUint32(40, dataSize, true);

  // PCM data
  const dataOffset = 44;
  convertFromFloat32(samples, bytes, dataOffset, bitDepth, isFloat);

  return bytes;
}

/**
 * 寫入 WAV 檔案
 */
export async function writeWav(
  filePath: string,
  pcmData: Float32Array | number[],
  options?: WavWriteOptions
): Promise<void> {
  const buffer = createWav(pcmData, options);
  await writeFile(filePath, buffer);
}

/**
 * 寫入 WAV 檔案（同步）
 */
export function writeWavSync(
  filePath: string,
  pcmData: Float32Array | number[],
  options?: WavWriteOptions
): void {
  const buffer = createWav(pcmData, options);
  writeFileSync(filePath, buffer);
}

// ============================================================================
// 格式轉換
// ============================================================================

/**
 * 將原始位元組轉換為 Float32Array
 */
function convertToFloat32(
  rawData: Uint8Array,
  bitDepth: number,
  isFloat: boolean
): Float32Array {
  const view = new DataView(rawData.buffer, rawData.byteOffset, rawData.byteLength);
  const bytesPerSample = bitDepth / 8;
  const sampleCount = rawData.length / bytesPerSample;
  const result = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    const offset = i * bytesPerSample;

    if (isFloat && bitDepth === 32) {
      // 32-bit IEEE float
      result[i] = view.getFloat32(offset, true);
    } else if (bitDepth === 8) {
      // 8-bit unsigned
      result[i] = (rawData[offset] - 128) / 128;
    } else if (bitDepth === 16) {
      // 16-bit signed
      result[i] = view.getInt16(offset, true) / 32768;
    } else if (bitDepth === 24) {
      // 24-bit signed (little-endian)
      let sample =
        rawData[offset] | (rawData[offset + 1] << 8) | (rawData[offset + 2] << 16);
      if (sample >= 0x800000) {
        sample -= 0x1000000;
      }
      result[i] = sample / 8388608;
    } else if (bitDepth === 32) {
      // 32-bit signed
      result[i] = view.getInt32(offset, true) / 2147483648;
    }
  }

  return result;
}

/**
 * 將 Float32Array 轉換為原始位元組
 */
function convertFromFloat32(
  samples: Float32Array,
  output: Uint8Array,
  offset: number,
  bitDepth: number,
  isFloat: boolean
): void {
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);
  const bytesPerSample = bitDepth / 8;

  for (let i = 0; i < samples.length; i++) {
    const pos = offset + i * bytesPerSample;
    const sample = Math.max(-1, Math.min(1, samples[i]));

    if (isFloat && bitDepth === 32) {
      // 32-bit IEEE float
      view.setFloat32(pos, sample, true);
    } else if (bitDepth === 8) {
      // 8-bit unsigned
      output[pos] = Math.round(sample * 127 + 128);
    } else if (bitDepth === 16) {
      // 16-bit signed
      view.setInt16(pos, Math.round(sample * 32767), true);
    } else if (bitDepth === 24) {
      // 24-bit signed
      const value = Math.round(sample * 8388607);
      output[pos] = value & 0xff;
      output[pos + 1] = (value >> 8) & 0xff;
      output[pos + 2] = (value >> 16) & 0xff;
    } else if (bitDepth === 32) {
      // 32-bit signed
      view.setInt32(pos, Math.round(sample * 2147483647), true);
    }
  }
}

// ============================================================================
// 工具函數
// ============================================================================

/**
 * 取得 WAV 檔案資訊（不讀取 PCM 資料）
 */
export function getWavInfo(buffer: ArrayBuffer | Uint8Array): WavInfo {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  if (view.getUint32(0, true) !== RIFF || view.getUint32(8, true) !== WAVE) {
    throw new Error('Invalid WAV file');
  }

  let offset = 12;
  let fmtChunk: { offset: number; size: number } | null = null;
  let dataSize = 0;

  while (offset < data.length - 8) {
    const chunkId = view.getUint32(offset, true);
    const chunkSize = view.getUint32(offset + 4, true);

    if (chunkId === FMT_) {
      fmtChunk = { offset: offset + 8, size: chunkSize };
    } else if (chunkId === DATA) {
      dataSize = chunkSize;
    }

    offset += 8 + chunkSize;
    if (chunkSize % 2 !== 0) offset += 1;
  }

  if (!fmtChunk) {
    throw new Error('Invalid WAV file: missing fmt chunk');
  }

  const audioFormat = view.getUint16(fmtChunk.offset, true);
  const channels = view.getUint16(fmtChunk.offset + 2, true);
  const sampleRate = view.getUint32(fmtChunk.offset + 4, true);
  const byteRate = view.getUint32(fmtChunk.offset + 8, true);
  const blockAlign = view.getUint16(fmtChunk.offset + 12, true);
  const bitDepth = view.getUint16(fmtChunk.offset + 14, true);

  const bytesPerSample = bitDepth / 8;
  const sampleCount = dataSize / (bytesPerSample * channels);
  const duration = sampleCount / sampleRate;

  return {
    audioFormat,
    channels,
    sampleRate,
    bitDepth,
    byteRate,
    blockAlign,
    sampleCount,
    duration,
  };
}

/**
 * 驗證是否為有效的 WAV 檔案
 */
export function isValidWav(buffer: ArrayBuffer | Uint8Array): boolean {
  try {
    getWavInfo(buffer);
    return true;
  } catch {
    return false;
  }
}
