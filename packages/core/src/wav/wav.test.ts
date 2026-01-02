import { describe, it, expect } from 'vitest';
import {
  parseWav,
  createWav,
  getWavInfo,
  isValidWav,
  AudioFormat,
} from './index.js';

describe('WAV Module', () => {
  // ============================================================================
  // createWav - 建立 WAV
  // ============================================================================

  describe('createWav', () => {
    it('should create a valid 16-bit mono WAV', () => {
      const samples = new Float32Array([0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5]);
      const wav = createWav(samples, {
        channels: 1,
        sampleRate: 44100,
        bitDepth: 16,
      });

      expect(wav).toBeInstanceOf(Uint8Array);
      expect(wav.length).toBe(44 + samples.length * 2); // header + data
    });

    it('should create a valid 16-bit stereo WAV', () => {
      const samples = new Float32Array(100);
      const wav = createWav(samples, {
        channels: 2,
        sampleRate: 48000,
        bitDepth: 16,
      });

      expect(wav).toBeInstanceOf(Uint8Array);
      expect(wav.length).toBe(44 + samples.length * 2);
    });

    it('should create a valid 8-bit WAV', () => {
      const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
      const wav = createWav(samples, {
        channels: 1,
        sampleRate: 22050,
        bitDepth: 8,
      });

      expect(wav.length).toBe(44 + samples.length);
    });

    it('should create a valid 24-bit WAV', () => {
      const samples = new Float32Array([0, 0.5, -0.5]);
      const wav = createWav(samples, {
        channels: 1,
        sampleRate: 96000,
        bitDepth: 24,
      });

      expect(wav.length).toBe(44 + samples.length * 3);
    });

    it('should create a valid 32-bit integer WAV', () => {
      const samples = new Float32Array([0, 0.5, -0.5]);
      const wav = createWav(samples, {
        channels: 1,
        sampleRate: 44100,
        bitDepth: 32,
        float: false,
      });

      expect(wav.length).toBe(44 + samples.length * 4);
    });

    it('should create a valid 32-bit float WAV', () => {
      const samples = new Float32Array([0, 0.5, -0.5, 0.123, -0.456]);
      const wav = createWav(samples, {
        channels: 1,
        sampleRate: 44100,
        bitDepth: 32,
        float: true,
      });

      expect(wav.length).toBe(44 + samples.length * 4);
    });

    it('should use default options', () => {
      const samples = new Float32Array([0, 0.5, -0.5]);
      const wav = createWav(samples);

      const info = getWavInfo(wav);
      expect(info.channels).toBe(1);
      expect(info.sampleRate).toBe(44100);
      expect(info.bitDepth).toBe(16);
    });

    it('should accept number array', () => {
      const samples = [0, 0.5, -0.5, 1, -1];
      const wav = createWav(samples);

      expect(wav).toBeInstanceOf(Uint8Array);
    });

    it('should throw error for float format with non-32-bit', () => {
      const samples = new Float32Array([0, 0.5]);
      expect(() =>
        createWav(samples, { bitDepth: 16, float: true })
      ).toThrow('Float format only supports 32-bit');
    });
  });

  // ============================================================================
  // parseWav - 解析 WAV
  // ============================================================================

  describe('parseWav', () => {
    it('should parse 16-bit mono WAV', () => {
      const original = new Float32Array([0, 0.5, -0.5, 0.25, -0.25]);
      const wav = createWav(original, {
        channels: 1,
        sampleRate: 44100,
        bitDepth: 16,
      });

      const parsed = parseWav(wav);

      expect(parsed.channels).toBe(1);
      expect(parsed.sampleRate).toBe(44100);
      expect(parsed.bitDepth).toBe(16);
      expect(parsed.audioFormat).toBe(AudioFormat.PCM);
      expect(parsed.pcmData.length).toBe(original.length);

      // 檢查資料準確性（16-bit 有量化誤差）
      for (let i = 0; i < original.length; i++) {
        expect(parsed.pcmData[i]).toBeCloseTo(original[i], 3);
      }
    });

    it('should parse 8-bit WAV', () => {
      const original = new Float32Array([0, 0.5, -0.5]);
      const wav = createWav(original, { bitDepth: 8 });
      const parsed = parseWav(wav);

      expect(parsed.bitDepth).toBe(8);
      expect(parsed.pcmData.length).toBe(original.length);
    });

    it('should parse 24-bit WAV', () => {
      const original = new Float32Array([0, 0.5, -0.5, 0.123]);
      const wav = createWav(original, { bitDepth: 24 });
      const parsed = parseWav(wav);

      expect(parsed.bitDepth).toBe(24);
      for (let i = 0; i < original.length; i++) {
        expect(parsed.pcmData[i]).toBeCloseTo(original[i], 5);
      }
    });

    it('should parse 32-bit integer WAV', () => {
      const original = new Float32Array([0, 0.5, -0.5, 0.12345]);
      const wav = createWav(original, { bitDepth: 32, float: false });
      const parsed = parseWav(wav);

      expect(parsed.bitDepth).toBe(32);
      expect(parsed.audioFormat).toBe(AudioFormat.PCM);
    });

    it('should parse 32-bit float WAV', () => {
      const original = new Float32Array([0, 0.5, -0.5, 0.123456789]);
      const wav = createWav(original, { bitDepth: 32, float: true });
      const parsed = parseWav(wav);

      expect(parsed.bitDepth).toBe(32);
      expect(parsed.audioFormat).toBe(AudioFormat.IEEE_FLOAT);

      // Float 格式應該完全精確
      for (let i = 0; i < original.length; i++) {
        expect(parsed.pcmData[i]).toBe(original[i]);
      }
    });

    it('should parse stereo WAV', () => {
      const original = new Float32Array([0, 0, 0.5, -0.5, 1, -1]);
      const wav = createWav(original, { channels: 2 });
      const parsed = parseWav(wav);

      expect(parsed.channels).toBe(2);
      expect(parsed.sampleCount).toBe(3); // 3 sample frames
    });

    it('should calculate duration correctly', () => {
      const sampleRate = 44100;
      const samples = new Float32Array(sampleRate); // 1 second
      const wav = createWav(samples, { sampleRate });
      const parsed = parseWav(wav);

      expect(parsed.duration).toBeCloseTo(1.0, 2);
    });

    it('should throw error for invalid WAV', () => {
      const invalidData = new Uint8Array([0, 1, 2, 3, 4]);
      expect(() => parseWav(invalidData)).toThrow('Invalid WAV file');
    });

    it('should accept ArrayBuffer', () => {
      const wav = createWav(new Float32Array([0, 0.5]));
      const arrayBuffer = wav.buffer.slice(
        wav.byteOffset,
        wav.byteOffset + wav.byteLength
      );
      const parsed = parseWav(arrayBuffer);

      expect(parsed.pcmData.length).toBe(2);
    });
  });

  // ============================================================================
  // getWavInfo - 取得資訊
  // ============================================================================

  describe('getWavInfo', () => {
    it('should return WAV info without parsing PCM data', () => {
      const samples = new Float32Array(44100 * 2); // 2 seconds stereo
      const wav = createWav(samples, {
        channels: 2,
        sampleRate: 44100,
        bitDepth: 16,
      });

      const info = getWavInfo(wav);

      expect(info.channels).toBe(2);
      expect(info.sampleRate).toBe(44100);
      expect(info.bitDepth).toBe(16);
      expect(info.sampleCount).toBe(44100); // per channel
      expect(info.duration).toBeCloseTo(1.0, 2);
      expect(info.byteRate).toBe(44100 * 2 * 2);
      expect(info.blockAlign).toBe(4);
    });

    it('should throw error for invalid WAV', () => {
      const invalidData = new Uint8Array([1, 2, 3, 4]);
      expect(() => getWavInfo(invalidData)).toThrow('Invalid WAV file');
    });
  });

  // ============================================================================
  // isValidWav - 驗證
  // ============================================================================

  describe('isValidWav', () => {
    it('should return true for valid WAV', () => {
      const wav = createWav(new Float32Array([0, 0.5, -0.5]));
      expect(isValidWav(wav)).toBe(true);
    });

    it('should return false for invalid data', () => {
      const invalidData = new Uint8Array([0, 1, 2, 3]);
      expect(isValidWav(invalidData)).toBe(false);
    });

    it('should return false for empty data', () => {
      const emptyData = new Uint8Array([]);
      expect(isValidWav(emptyData)).toBe(false);
    });
  });

  // ============================================================================
  // 邊界情況
  // ============================================================================

  describe('edge cases', () => {
    it('should handle very small audio', () => {
      const samples = new Float32Array([0]);
      const wav = createWav(samples);
      const parsed = parseWav(wav);

      expect(parsed.pcmData.length).toBe(1);
    });

    it('should clamp values outside -1 to 1', () => {
      const samples = new Float32Array([2, -2, 1.5, -1.5]);
      const wav = createWav(samples, { bitDepth: 16 });
      const parsed = parseWav(wav);

      // 應該被限制在 -1 到 1
      for (const sample of parsed.pcmData) {
        expect(sample).toBeGreaterThanOrEqual(-1);
        expect(sample).toBeLessThanOrEqual(1);
      }
    });

    it('should preserve silence', () => {
      const samples = new Float32Array(100); // 全部為 0
      const wav = createWav(samples);
      const parsed = parseWav(wav);

      for (const sample of parsed.pcmData) {
        expect(sample).toBe(0);
      }
    });

    it('should handle different sample rates', () => {
      const sampleRates = [8000, 11025, 22050, 44100, 48000, 96000];

      for (const rate of sampleRates) {
        const samples = new Float32Array([0, 0.5, -0.5]);
        const wav = createWav(samples, { sampleRate: rate });
        const info = getWavInfo(wav);

        expect(info.sampleRate).toBe(rate);
      }
    });
  });
});
