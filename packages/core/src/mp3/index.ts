/**
 * MP3 模組 - MP3 解碼器
 *
 * 使用純 JavaScript 實作的 MP3 解碼（基於 minimp3）
 * 或使用 Web Audio API 進行解碼
 *
 * 注意：完整的 MP3 解碼需要使用 WASM 或外部庫
 * 這個模組提供基本的 MP3 檔案資訊讀取和透過 Web Audio API 的解碼
 */

import { readFile, writeFile } from 'node:fs/promises';
import { readFileSync, writeFileSync } from 'node:fs';

// ============================================================================
// 型別定義
// ============================================================================

/** MP3 檔案資訊 */
export interface Mp3Info {
  /** MPEG 版本 (1, 2, 或 2.5) */
  mpegVersion: 1 | 2 | 2.5;
  /** 層級 (1, 2, 或 3) */
  layer: 1 | 2 | 3;
  /** 位元率 (kbps) */
  bitrate: number;
  /** 取樣率 (Hz) */
  sampleRate: number;
  /** 聲道模式 */
  channelMode: 'stereo' | 'joint_stereo' | 'dual_channel' | 'mono';
  /** 聲道數 */
  channels: number;
  /** 估計長度 (秒) */
  duration: number;
  /** 是否為 VBR */
  isVBR: boolean;
  /** 檔案大小 (bytes) */
  fileSize: number;
}

/** MP3 幀資訊 */
export interface Mp3Frame {
  /** 幀偏移量 (bytes) */
  offset: number;
  /** 幀大小 (bytes) */
  size: number;
  /** 位元率 (kbps) */
  bitrate: number;
  /** 取樣率 (Hz) */
  sampleRate: number;
  /** 每幀樣本數 */
  samplesPerFrame: number;
}

/** ID3v2 標籤 */
export interface Id3Tag {
  /** 版本 */
  version: string;
  /** 標題 */
  title?: string;
  /** 藝術家 */
  artist?: string;
  /** 專輯 */
  album?: string;
  /** 年份 */
  year?: string;
  /** 曲目編號 */
  track?: string;
  /** 類型 */
  genre?: string;
  /** 評論 */
  comment?: string;
}

// ============================================================================
// 常數
// ============================================================================

// MPEG Audio 位元率表 (kbps)
// [version][layer][index]
const BITRATE_TABLE: Record<string, number[]> = {
  // MPEG 1
  '1-1': [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 0],
  '1-2': [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 0],
  '1-3': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
  // MPEG 2/2.5
  '2-1': [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256, 0],
  '2-2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
  '2-3': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
};

// 取樣率表 (Hz)
// [version][index]
const SAMPLE_RATE_TABLE: Record<number, number[]> = {
  1: [44100, 48000, 32000, 0], // MPEG 1
  2: [22050, 24000, 16000, 0], // MPEG 2
  2.5: [11025, 12000, 8000, 0], // MPEG 2.5
};

// 每幀樣本數
// [version][layer]
const SAMPLES_PER_FRAME: Record<string, number> = {
  '1-1': 384,
  '1-2': 1152,
  '1-3': 1152,
  '2-1': 384,
  '2-2': 1152,
  '2-3': 576,
};

// 聲道模式
const CHANNEL_MODES = ['stereo', 'joint_stereo', 'dual_channel', 'mono'] as const;

// ============================================================================
// MP3 幀解析
// ============================================================================

/**
 * 尋找 MP3 幀同步字
 */
function findFrameSync(data: Uint8Array, start: number): number {
  for (let i = start; i < data.length - 1; i++) {
    // MP3 幀同步: 11 個 1 bits (0xFF 0xE0 或更高)
    if (data[i] === 0xff && (data[i + 1] & 0xe0) === 0xe0) {
      return i;
    }
  }
  return -1;
}

/**
 * 解析 MP3 幀頭
 */
function parseFrameHeader(
  data: Uint8Array,
  offset: number
): Mp3Frame | null {
  if (offset + 4 > data.length) return null;

  // 使用 >>> 0 確保是無符號 32 位元整數
  const header =
    (((data[offset] << 24) |
      (data[offset + 1] << 16) |
      (data[offset + 2] << 8) |
      data[offset + 3]) >>> 0);

  // 驗證同步字 (使用 >>> 0 確保無符號比較)
  if (((header & 0xffe00000) >>> 0) !== 0xffe00000) return null;

  // MPEG 版本
  const versionBits = (header >> 19) & 0x03;
  let mpegVersion: 1 | 2 | 2.5;
  switch (versionBits) {
    case 3:
      mpegVersion = 1;
      break;
    case 2:
      mpegVersion = 2;
      break;
    case 0:
      mpegVersion = 2.5;
      break;
    default:
      return null; // 保留值
  }

  // 層級
  const layerBits = (header >> 17) & 0x03;
  let layer: 1 | 2 | 3;
  switch (layerBits) {
    case 3:
      layer = 1;
      break;
    case 2:
      layer = 2;
      break;
    case 1:
      layer = 3;
      break;
    default:
      return null; // 保留值
  }

  // 位元率索引
  const bitrateIndex = (header >> 12) & 0x0f;
  if (bitrateIndex === 0 || bitrateIndex === 15) return null;

  const bitrateKey =
    mpegVersion === 1 ? `1-${layer}` : `2-${layer}`;
  const bitrate = BITRATE_TABLE[bitrateKey][bitrateIndex];
  if (bitrate === 0) return null;

  // 取樣率索引
  const sampleRateIndex = (header >> 10) & 0x03;
  if (sampleRateIndex === 3) return null;
  const sampleRate = SAMPLE_RATE_TABLE[mpegVersion][sampleRateIndex];
  if (sampleRate === 0) return null;

  // 填充位元
  const padding = (header >> 9) & 0x01;

  // 計算幀大小
  const samplesKey = `${mpegVersion === 1 ? 1 : 2}-${layer}`;
  const samplesPerFrame = SAMPLES_PER_FRAME[samplesKey];

  let frameSize: number;
  if (layer === 1) {
    frameSize = Math.floor((12 * bitrate * 1000) / sampleRate + padding) * 4;
  } else {
    frameSize = Math.floor(
      (samplesPerFrame * bitrate * 1000) / (8 * sampleRate) + padding
    );
  }

  return {
    offset,
    size: frameSize,
    bitrate,
    sampleRate,
    samplesPerFrame,
  };
}

/**
 * 跳過 ID3v2 標籤
 */
function skipId3v2(data: Uint8Array): number {
  // ID3v2 標籤以 "ID3" 開頭
  if (
    data[0] === 0x49 && // I
    data[1] === 0x44 && // D
    data[2] === 0x33 // 3
  ) {
    // 大小以 syncsafe 格式儲存
    const size =
      ((data[6] & 0x7f) << 21) |
      ((data[7] & 0x7f) << 14) |
      ((data[8] & 0x7f) << 7) |
      (data[9] & 0x7f);
    return 10 + size;
  }
  return 0;
}

// ============================================================================
// 公開 API
// ============================================================================

/**
 * 讀取 MP3 檔案資訊
 *
 * @param buffer - MP3 檔案的二進位資料
 * @returns MP3 檔案資訊
 */
export function getMp3Info(buffer: ArrayBuffer | Uint8Array): Mp3Info {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const fileSize = data.length;

  // 跳過 ID3v2 標籤
  let offset = skipId3v2(data);

  // 尋找第一個有效幀
  offset = findFrameSync(data, offset);
  if (offset === -1) {
    throw new Error('Invalid MP3 file: no valid frame found');
  }

  const firstFrame = parseFrameHeader(data, offset);
  if (!firstFrame) {
    throw new Error('Invalid MP3 file: cannot parse frame header');
  }

  // 解析幀頭以獲取基本資訊
  const header =
    (data[offset] << 24) |
    (data[offset + 1] << 16) |
    (data[offset + 2] << 8) |
    data[offset + 3];

  // MPEG 版本
  const versionBits = (header >> 19) & 0x03;
  const mpegVersion: 1 | 2 | 2.5 =
    versionBits === 3 ? 1 : versionBits === 2 ? 2 : 2.5;

  // 層級
  const layerBits = (header >> 17) & 0x03;
  const layer: 1 | 2 | 3 = layerBits === 3 ? 1 : layerBits === 2 ? 2 : 3;

  // 聲道模式
  const channelModeBits = (header >> 6) & 0x03;
  const channelMode = CHANNEL_MODES[channelModeBits];
  const channels = channelMode === 'mono' ? 1 : 2;

  // 掃描幀以檢測 VBR 並計算長度
  let totalFrames = 0;
  let totalBitrate = 0;
  let isVBR = false;
  let firstBitrate = firstFrame.bitrate;
  let currentOffset = offset;
  const maxScan = Math.min(data.length, 500000); // 限制掃描範圍

  while (currentOffset < maxScan) {
    const frame = parseFrameHeader(data, currentOffset);
    if (!frame) {
      currentOffset = findFrameSync(data, currentOffset + 1);
      if (currentOffset === -1) break;
      continue;
    }

    totalFrames++;
    totalBitrate += frame.bitrate;

    if (frame.bitrate !== firstBitrate) {
      isVBR = true;
    }

    currentOffset += frame.size;
  }

  // 計算平均位元率和長度
  const avgBitrate = totalFrames > 0 ? Math.round(totalBitrate / totalFrames) : firstFrame.bitrate;

  // 估計總幀數（基於檔案大小）
  const audioDataSize = fileSize - offset;
  let duration: number;

  if (isVBR) {
    // VBR: 使用掃描的幀數估計
    const samplesPerFrame = firstFrame.samplesPerFrame;
    const estimatedTotalFrames = Math.floor(
      audioDataSize / (totalBitrate / totalFrames / 8 * samplesPerFrame / firstFrame.sampleRate)
    );
    duration = (estimatedTotalFrames * samplesPerFrame) / firstFrame.sampleRate;
  } else {
    // CBR: 使用位元率計算
    duration = (audioDataSize * 8) / (firstFrame.bitrate * 1000);
  }

  return {
    mpegVersion,
    layer,
    bitrate: isVBR ? avgBitrate : firstFrame.bitrate,
    sampleRate: firstFrame.sampleRate,
    channelMode,
    channels,
    duration,
    isVBR,
    fileSize,
  };
}

/**
 * 從檔案讀取 MP3 資訊
 */
export async function readMp3Info(filePath: string): Promise<Mp3Info> {
  const buffer = await readFile(filePath);
  return getMp3Info(buffer);
}

/**
 * 從檔案讀取 MP3 資訊（同步）
 */
export function readMp3InfoSync(filePath: string): Mp3Info {
  const buffer = readFileSync(filePath);
  return getMp3Info(buffer);
}

/**
 * 讀取 ID3v2 標籤
 */
export function readId3Tag(buffer: ArrayBuffer | Uint8Array): Id3Tag | null {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  // 檢查 ID3v2 標籤
  if (
    data[0] !== 0x49 || // I
    data[1] !== 0x44 || // D
    data[2] !== 0x33 // 3
  ) {
    return null;
  }

  const majorVersion = data[3];
  const minorVersion = data[4];

  // 計算標籤大小
  const tagSize =
    ((data[6] & 0x7f) << 21) |
    ((data[7] & 0x7f) << 14) |
    ((data[8] & 0x7f) << 7) |
    (data[9] & 0x7f);

  const tag: Id3Tag = {
    version: `2.${majorVersion}.${minorVersion}`,
  };

  // 解析幀
  let offset = 10;
  const endOffset = 10 + tagSize;

  while (offset < endOffset && offset + 10 < data.length) {
    // 幀 ID (4 bytes for v2.3+, 3 bytes for v2.2)
    let frameId: string;
    let frameSize: number;
    let headerSize: number;

    if (majorVersion >= 3) {
      frameId = String.fromCharCode(
        data[offset],
        data[offset + 1],
        data[offset + 2],
        data[offset + 3]
      );

      if (frameId.charCodeAt(0) === 0) break; // 結束

      if (majorVersion === 4) {
        // ID3v2.4 使用 syncsafe 大小
        frameSize =
          ((data[offset + 4] & 0x7f) << 21) |
          ((data[offset + 5] & 0x7f) << 14) |
          ((data[offset + 6] & 0x7f) << 7) |
          (data[offset + 7] & 0x7f);
      } else {
        // ID3v2.3 使用普通大小
        frameSize =
          (data[offset + 4] << 24) |
          (data[offset + 5] << 16) |
          (data[offset + 6] << 8) |
          data[offset + 7];
      }
      headerSize = 10;
    } else {
      // ID3v2.2
      frameId = String.fromCharCode(
        data[offset],
        data[offset + 1],
        data[offset + 2]
      );

      if (frameId.charCodeAt(0) === 0) break;

      frameSize =
        (data[offset + 3] << 16) |
        (data[offset + 4] << 8) |
        data[offset + 5];
      headerSize = 6;
    }

    // 讀取幀內容
    const contentStart = offset + headerSize;
    const contentEnd = contentStart + frameSize;

    if (contentEnd > data.length) break;

    // 解析文字幀
    const frameContent = data.slice(contentStart, contentEnd);
    const text = decodeTextFrame(frameContent);

    // 映射幀 ID 到標籤欄位
    const v23Map: Record<string, keyof Id3Tag> = {
      TIT2: 'title',
      TPE1: 'artist',
      TALB: 'album',
      TYER: 'year',
      TDRC: 'year', // ID3v2.4
      TRCK: 'track',
      TCON: 'genre',
      COMM: 'comment',
    };

    const v22Map: Record<string, keyof Id3Tag> = {
      TT2: 'title',
      TP1: 'artist',
      TAL: 'album',
      TYE: 'year',
      TRK: 'track',
      TCO: 'genre',
      COM: 'comment',
    };

    const map = majorVersion >= 3 ? v23Map : v22Map;
    const field = map[frameId];

    if (field && text) {
      (tag as unknown as Record<string, string>)[field] = text;
    }

    offset = contentEnd;
  }

  return tag;
}

/**
 * 解碼文字幀
 */
function decodeTextFrame(content: Uint8Array): string {
  if (content.length === 0) return '';

  const encoding = content[0];
  const textData = content.slice(1);

  switch (encoding) {
    case 0: // ISO-8859-1
    case 3: // UTF-8
      return new TextDecoder('utf-8').decode(textData).replace(/\0+$/, '');
    case 1: // UTF-16 with BOM
    case 2: // UTF-16BE
      return new TextDecoder('utf-16le').decode(textData).replace(/\0+$/, '');
    default:
      return new TextDecoder('utf-8').decode(textData).replace(/\0+$/, '');
  }
}

/**
 * 從檔案讀取 ID3 標籤
 */
export async function readId3TagFromFile(filePath: string): Promise<Id3Tag | null> {
  const buffer = await readFile(filePath);
  return readId3Tag(buffer);
}

/**
 * 從檔案讀取 ID3 標籤（同步）
 */
export function readId3TagFromFileSync(filePath: string): Id3Tag | null {
  const buffer = readFileSync(filePath);
  return readId3Tag(buffer);
}

/**
 * 驗證是否為有效的 MP3 檔案
 */
export function isValidMp3(buffer: ArrayBuffer | Uint8Array): boolean {
  try {
    getMp3Info(buffer);
    return true;
  } catch {
    return false;
  }
}

/**
 * 掃描所有 MP3 幀
 *
 * @param buffer - MP3 檔案的二進位資料
 * @param maxFrames - 最大掃描幀數（預設 1000）
 * @returns 幀陣列
 */
export function scanFrames(
  buffer: ArrayBuffer | Uint8Array,
  maxFrames = 1000
): Mp3Frame[] {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const frames: Mp3Frame[] = [];

  // 跳過 ID3v2 標籤
  let offset = skipId3v2(data);

  // 尋找第一個有效幀
  offset = findFrameSync(data, offset);

  while (offset !== -1 && frames.length < maxFrames) {
    const frame = parseFrameHeader(data, offset);
    if (!frame) {
      offset = findFrameSync(data, offset + 1);
      continue;
    }

    frames.push(frame);
    offset += frame.size;

    // 尋找下一個幀
    if (offset < data.length - 4) {
      // 檢查是否連續
      const nextFrame = parseFrameHeader(data, offset);
      if (!nextFrame) {
        offset = findFrameSync(data, offset);
      }
    } else {
      break;
    }
  }

  return frames;
}

/**
 * 移除 ID3 標籤（返回純音訊資料）
 */
export function stripId3Tags(buffer: ArrayBuffer | Uint8Array): Uint8Array {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  // 跳過 ID3v2 標籤
  const startOffset = skipId3v2(data);

  // 檢查結尾的 ID3v1 標籤
  let endOffset = data.length;
  if (data.length >= 128) {
    const tagStart = data.length - 128;
    if (
      data[tagStart] === 0x54 && // T
      data[tagStart + 1] === 0x41 && // A
      data[tagStart + 2] === 0x47 // G
    ) {
      endOffset = tagStart;
    }
  }

  return data.slice(startOffset, endOffset);
}
