/**
 * @modern-audio/core
 *
 * 現代化音訊處理庫 - 純 TypeScript 實作
 *
 * 功能：
 * - WAV 讀寫（8/16/24/32 bit PCM, IEEE float）
 * - PCM 處理（格式轉換、重採樣、聲道處理）
 * - MP3 資訊讀取（ID3 標籤解析）
 */

// WAV 模組
export {
  // 類型
  type AudioFormat,
  type WavInfo,
  type WavData,
  type WavWriteOptions,
  // 函數
  parseWav,
  readWav,
  readWavSync,
  createWav,
  writeWav,
  writeWavSync,
  getWavInfo,
  isValidWav,
} from './wav/index.js';

// PCM 模組
export {
  // 類型
  type PcmFormat,
  type ChannelMode,
  type AudioBuffer,
  type ResampleOptions,
  // 格式轉換
  int8ToFloat32,
  int16ToFloat32,
  int32ToFloat32,
  float32ToInt16,
  float32ToUint8,
  float32ToInt32,
  // 聲道處理
  deinterleave,
  interleave,
  toMono,
  toStereo,
  mix,
  // 重採樣
  resampleLinear,
  resample,
  // 音量處理
  adjustGain,
  normalize,
  calculateRms,
  calculatePeak,
  amplitudeToDb,
  dbToAmplitude,
  // 淡入淡出
  fadeIn,
  fadeOut,
  // 剪輯和串接
  slice,
  concat,
  padSilence,
  // 建立音訊緩衝區
  createBuffer,
  createBufferFromData,
  generateSilence,
  generateSine,
  generateWhiteNoise,
} from './pcm/index.js';

// MP3 模組
export {
  // 類型
  type Mp3Info,
  type Mp3Frame,
  type Id3Tag,
  // 函數
  getMp3Info,
  readMp3Info,
  readMp3InfoSync,
  readId3Tag,
  readId3TagFromFile,
  readId3TagFromFileSync,
  isValidMp3,
  scanFrames,
  stripId3Tags,
} from './mp3/index.js';
