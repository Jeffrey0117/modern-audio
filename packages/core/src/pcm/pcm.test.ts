import { describe, it, expect } from 'vitest';
import {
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
} from './index.js';

describe('PCM Module', () => {
  // ============================================================================
  // 格式轉換
  // ============================================================================

  describe('format conversion', () => {
    describe('int8ToFloat32', () => {
      it('should convert Int8Array to Float32Array', () => {
        const input = new Int8Array([0, 64, 127, -128, -64]);
        const output = int8ToFloat32(input);

        expect(output[0]).toBeCloseTo(0, 2);
        expect(output[1]).toBeCloseTo(0.5, 2);
        expect(output[2]).toBeCloseTo(0.992, 2); // 127/128
        expect(output[3]).toBeCloseTo(-1, 2);
        expect(output[4]).toBeCloseTo(-0.5, 2);
      });

      it('should convert Uint8Array to Float32Array', () => {
        const input = new Uint8Array([128, 192, 255, 0, 64]);
        const output = int8ToFloat32(input);

        expect(output[0]).toBeCloseTo(0, 2);
        expect(output[1]).toBeCloseTo(0.5, 2);
        expect(output[2]).toBeCloseTo(0.992, 2);
        expect(output[3]).toBeCloseTo(-1, 2);
        expect(output[4]).toBeCloseTo(-0.5, 2);
      });
    });

    describe('int16ToFloat32', () => {
      it('should convert Int16Array to Float32Array', () => {
        const input = new Int16Array([0, 16384, 32767, -32768, -16384]);
        const output = int16ToFloat32(input);

        expect(output[0]).toBeCloseTo(0, 4);
        expect(output[1]).toBeCloseTo(0.5, 4);
        expect(output[2]).toBeCloseTo(1, 4);
        expect(output[3]).toBeCloseTo(-1, 4);
        expect(output[4]).toBeCloseTo(-0.5, 4);
      });
    });

    describe('int32ToFloat32', () => {
      it('should convert Int32Array to Float32Array', () => {
        const input = new Int32Array([0, 1073741824, 2147483647, -2147483648]);
        const output = int32ToFloat32(input);

        expect(output[0]).toBeCloseTo(0, 6);
        expect(output[1]).toBeCloseTo(0.5, 6);
        expect(output[2]).toBeCloseTo(1, 6);
        expect(output[3]).toBeCloseTo(-1, 6);
      });
    });

    describe('float32ToInt16', () => {
      it('should convert Float32Array to Int16Array', () => {
        const input = new Float32Array([0, 0.5, 1, -1, -0.5]);
        const output = float32ToInt16(input);

        expect(output[0]).toBe(0);
        expect(output[1]).toBeCloseTo(16384, -1);
        expect(output[2]).toBe(32767);
        expect(output[3]).toBeCloseTo(-32767, -1);
        expect(output[4]).toBeCloseTo(-16384, -1);
      });

      it('should clamp values outside -1 to 1', () => {
        const input = new Float32Array([2, -2, 1.5]);
        const output = float32ToInt16(input);

        expect(output[0]).toBe(32767);
        expect(output[1]).toBe(-32767);
        expect(output[2]).toBe(32767);
      });
    });

    describe('float32ToUint8', () => {
      it('should convert Float32Array to Uint8Array', () => {
        const input = new Float32Array([0, 0.5, 1, -1, -0.5]);
        const output = float32ToUint8(input);

        expect(output[0]).toBe(128);
        expect(output[1]).toBeCloseTo(192, -1);
        expect(output[2]).toBe(255);
        expect(output[3]).toBe(1);
        expect(output[4]).toBeCloseTo(64, -1);
      });
    });

    describe('float32ToInt32', () => {
      it('should convert Float32Array to Int32Array', () => {
        const input = new Float32Array([0, 0.5, 1, -1]);
        const output = float32ToInt32(input);

        expect(output[0]).toBe(0);
        expect(output[1]).toBeCloseTo(1073741824, -5);
        expect(output[2]).toBe(2147483647);
        expect(output[3]).toBe(-2147483647);
      });
    });
  });

  // ============================================================================
  // 聲道處理
  // ============================================================================

  describe('channel processing', () => {
    describe('deinterleave', () => {
      it('should separate interleaved stereo to planar', () => {
        const interleaved = new Float32Array([
          0.1, 0.2, 0.3, 0.4, 0.5, 0.6,
        ]); // L0, R0, L1, R1, L2, R2
        const [left, right] = deinterleave(interleaved, 2);

        expect(left).toEqual(new Float32Array([0.1, 0.3, 0.5]));
        expect(right).toEqual(new Float32Array([0.2, 0.4, 0.6]));
      });

      it('should handle mono (no-op)', () => {
        const mono = new Float32Array([0.1, 0.2, 0.3]);
        const [channel] = deinterleave(mono, 1);

        expect(channel).toEqual(mono);
      });

      it('should handle multi-channel', () => {
        const interleaved = new Float32Array([
          0.1, 0.2, 0.3, 0.4, 0.5, 0.6,
        ]); // 2 samples, 3 channels
        const channels = deinterleave(interleaved, 3);

        expect(channels.length).toBe(3);
        expect(channels[0]).toEqual(new Float32Array([0.1, 0.4]));
        expect(channels[1]).toEqual(new Float32Array([0.2, 0.5]));
        expect(channels[2]).toEqual(new Float32Array([0.3, 0.6]));
      });
    });

    describe('interleave', () => {
      it('should combine planar to interleaved stereo', () => {
        const left = new Float32Array([0.1, 0.3, 0.5]);
        const right = new Float32Array([0.2, 0.4, 0.6]);
        const interleaved = interleave([left, right]);

        expect(interleaved).toEqual(
          new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
        );
      });

      it('should handle empty array', () => {
        const result = interleave([]);
        expect(result.length).toBe(0);
      });
    });

    describe('toMono', () => {
      it('should convert stereo to mono by averaging', () => {
        const stereo = new Float32Array([0.4, 0.6, 0.2, 0.8]); // L0=0.4, R0=0.6, L1=0.2, R1=0.8
        const mono = toMono(stereo, 2);

        expect(mono.length).toBe(2);
        expect(mono[0]).toBeCloseTo(0.5, 5); // (0.4+0.6)/2
        expect(mono[1]).toBeCloseTo(0.5, 5); // (0.2+0.8)/2
      });

      it('should return same data for mono input', () => {
        const mono = new Float32Array([0.1, 0.2, 0.3]);
        const result = toMono(mono, 1);

        expect(result).toBe(mono);
      });
    });

    describe('toStereo', () => {
      it('should duplicate mono to stereo', () => {
        const mono = new Float32Array([0.1, 0.2, 0.3]);
        const stereo = toStereo(mono);

        expect(stereo.length).toBe(6);
        expect(stereo[0]).toBeCloseTo(0.1, 5); // L0
        expect(stereo[1]).toBeCloseTo(0.1, 5); // R0
        expect(stereo[2]).toBeCloseTo(0.2, 5); // L1
        expect(stereo[3]).toBeCloseTo(0.2, 5); // R1
      });
    });

    describe('mix', () => {
      it('should mix multiple tracks with default gain', () => {
        const track1 = new Float32Array([0.4, 0.4, 0.4]);
        const track2 = new Float32Array([0.2, 0.2, 0.2]);
        const mixed = mix([track1, track2]);

        // 預設 gain = 1/tracks.length = 0.5
        expect(mixed[0]).toBeCloseTo(0.3, 5); // (0.4+0.2)*0.5
      });

      it('should mix with custom gains', () => {
        const track1 = new Float32Array([1, 1]);
        const track2 = new Float32Array([1, 1]);
        const mixed = mix([track1, track2], [0.3, 0.7]);

        expect(mixed[0]).toBeCloseTo(1.0, 5);
      });

      it('should handle tracks of different lengths', () => {
        const track1 = new Float32Array([0.5, 0.5, 0.5]);
        const track2 = new Float32Array([0.5]);
        const mixed = mix([track1, track2], [1, 1]);

        expect(mixed.length).toBe(3);
        expect(mixed[0]).toBeCloseTo(1.0, 5);
        expect(mixed[2]).toBeCloseTo(0.5, 5);
      });

      it('should return empty array for empty input', () => {
        const result = mix([]);
        expect(result.length).toBe(0);
      });
    });
  });

  // ============================================================================
  // 重採樣
  // ============================================================================

  describe('resampling', () => {
    describe('resampleLinear', () => {
      it('should return same data when rates are equal', () => {
        const input = new Float32Array([0, 0.5, 1]);
        const output = resampleLinear(input, 44100, 44100);

        expect(output).toBe(input);
      });

      it('should downsample 2:1', () => {
        const input = new Float32Array([0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25]);
        const output = resampleLinear(input, 44100, 22050);

        expect(output.length).toBe(4);
      });

      it('should upsample 1:2', () => {
        const input = new Float32Array([0, 1, 0]);
        const output = resampleLinear(input, 22050, 44100);

        expect(output.length).toBe(6);
      });
    });

    describe('resample (sinc)', () => {
      it('should use linear for quality <= 2', () => {
        const input = new Float32Array([0, 0.5, 1, 0.5, 0]);
        const output = resample(input, 44100, {
          targetSampleRate: 22050,
          quality: 1,
        });

        expect(output.length).toBe(2);
      });

      it('should use sinc for quality > 2', () => {
        const input = new Float32Array([0, 0.5, 1, 0.5, 0]);
        const output = resample(input, 44100, {
          targetSampleRate: 22050,
          quality: 4,
        });

        expect(output.length).toBe(2);
      });

      it('should return same data when rates are equal', () => {
        const input = new Float32Array([0, 0.5, 1]);
        const output = resample(input, 44100, { targetSampleRate: 44100 });

        expect(output).toBe(input);
      });
    });
  });

  // ============================================================================
  // 音量處理
  // ============================================================================

  describe('volume processing', () => {
    describe('adjustGain', () => {
      it('should multiply all samples by gain', () => {
        const input = new Float32Array([0.5, -0.5, 1, -1]);
        const output = adjustGain(input, 0.5);

        expect(output[0]).toBe(0.25);
        expect(output[1]).toBe(-0.25);
        expect(output[2]).toBe(0.5);
        expect(output[3]).toBe(-0.5);
      });

      it('should not modify original array', () => {
        const input = new Float32Array([0.5, 0.5]);
        adjustGain(input, 2);

        expect(input[0]).toBe(0.5);
      });
    });

    describe('normalize', () => {
      it('should normalize to target peak', () => {
        const input = new Float32Array([0.25, -0.25, 0.5, -0.5]);
        const output = normalize(input, 1.0);

        expect(calculatePeak(output)).toBeCloseTo(1.0, 5);
      });

      it('should handle silence', () => {
        const input = new Float32Array([0, 0, 0]);
        const output = normalize(input);

        expect(output).toBe(input);
      });
    });

    describe('calculateRms', () => {
      it('should calculate RMS correctly', () => {
        // DC signal of 0.5 has RMS of 0.5
        const input = new Float32Array([0.5, 0.5, 0.5, 0.5]);
        expect(calculateRms(input)).toBeCloseTo(0.5, 5);
      });

      it('should return 0 for silence', () => {
        const input = new Float32Array([0, 0, 0]);
        expect(calculateRms(input)).toBe(0);
      });
    });

    describe('calculatePeak', () => {
      it('should find maximum absolute value', () => {
        const input = new Float32Array([0.3, -0.5, 0.2, -0.1]);
        expect(calculatePeak(input)).toBe(0.5);
      });

      it('should return 0 for silence', () => {
        const input = new Float32Array([0, 0, 0]);
        expect(calculatePeak(input)).toBe(0);
      });
    });

    describe('amplitudeToDb', () => {
      it('should convert amplitude to dB', () => {
        expect(amplitudeToDb(1)).toBe(0);
        expect(amplitudeToDb(0.5)).toBeCloseTo(-6.02, 1);
        expect(amplitudeToDb(0.1)).toBeCloseTo(-20, 0);
      });

      it('should return -Infinity for 0', () => {
        expect(amplitudeToDb(0)).toBe(-Infinity);
      });
    });

    describe('dbToAmplitude', () => {
      it('should convert dB to amplitude', () => {
        expect(dbToAmplitude(0)).toBe(1);
        expect(dbToAmplitude(-6)).toBeCloseTo(0.5, 1);
        expect(dbToAmplitude(-20)).toBeCloseTo(0.1, 1);
      });
    });
  });

  // ============================================================================
  // 淡入淡出
  // ============================================================================

  describe('fade effects', () => {
    describe('fadeIn', () => {
      it('should apply linear fade in', () => {
        const input = new Float32Array([1, 1, 1, 1, 1]);
        const output = fadeIn(input, 5, 'linear');

        expect(output[0]).toBe(0);
        expect(output[2]).toBeCloseTo(0.4, 5);
        expect(output[4]).toBeCloseTo(0.8, 5);
      });

      it('should apply exponential fade in', () => {
        const input = new Float32Array([1, 1, 1, 1, 1]);
        const output = fadeIn(input, 5, 'exponential');

        expect(output[0]).toBe(0);
        expect(output[2]).toBeLessThan(0.4); // exponential starts slower
      });

      it('should apply logarithmic fade in', () => {
        const input = new Float32Array([1, 1, 1, 1, 1]);
        const output = fadeIn(input, 5, 'logarithmic');

        expect(output[0]).toBe(0);
        expect(output[2]).toBeGreaterThan(0.4); // logarithmic starts faster
      });

      it('should limit fade to data length', () => {
        const input = new Float32Array([1, 1, 1]);
        const output = fadeIn(input, 10, 'linear');

        expect(output.length).toBe(3);
      });
    });

    describe('fadeOut', () => {
      it('should apply linear fade out', () => {
        const input = new Float32Array([1, 1, 1, 1, 1]);
        const output = fadeOut(input, 5, 'linear');

        // t = 1 - i/fadeLength, so at i=0: t=1, at i=4: t=0.2
        expect(output[0]).toBeCloseTo(1.0, 5); // t=1
        expect(output[2]).toBeCloseTo(0.6, 5); // t=0.6
        expect(output[4]).toBeCloseTo(0.2, 5); // t=0.2
      });
    });
  });

  // ============================================================================
  // 剪輯和串接
  // ============================================================================

  describe('slicing and concatenation', () => {
    describe('slice', () => {
      it('should slice audio segment', () => {
        const input = new Float32Array([0, 1, 2, 3, 4, 5]);
        const output = slice(input, 2, 5);

        expect(output).toEqual(new Float32Array([2, 3, 4]));
      });

      it('should handle missing end parameter', () => {
        const input = new Float32Array([0, 1, 2, 3, 4]);
        const output = slice(input, 2);

        expect(output).toEqual(new Float32Array([2, 3, 4]));
      });

      it('should clamp start and end', () => {
        const input = new Float32Array([0, 1, 2]);
        const output = slice(input, -1, 10);

        expect(output).toEqual(new Float32Array([0, 1, 2]));
      });
    });

    describe('concat', () => {
      it('should concatenate multiple segments', () => {
        const seg1 = new Float32Array([1, 2]);
        const seg2 = new Float32Array([3, 4]);
        const seg3 = new Float32Array([5]);
        const output = concat(seg1, seg2, seg3);

        expect(output).toEqual(new Float32Array([1, 2, 3, 4, 5]));
      });

      it('should handle empty segments', () => {
        const seg1 = new Float32Array([1, 2]);
        const seg2 = new Float32Array([]);
        const output = concat(seg1, seg2);

        expect(output).toEqual(new Float32Array([1, 2]));
      });
    });

    describe('padSilence', () => {
      it('should add silence at start and end', () => {
        const input = new Float32Array([1, 2, 3]);
        const output = padSilence(input, 2, 3);

        expect(output.length).toBe(8);
        expect(output[0]).toBe(0);
        expect(output[1]).toBe(0);
        expect(output[2]).toBe(1);
        expect(output[4]).toBe(3);
        expect(output[5]).toBe(0);
        expect(output[7]).toBe(0);
      });
    });
  });

  // ============================================================================
  // 建立音訊緩衝區
  // ============================================================================

  describe('audio buffer creation', () => {
    describe('createBuffer', () => {
      it('should create empty buffer with correct properties', () => {
        const buffer = createBuffer(2, 44100, 44100);

        expect(buffer.channels).toBe(2);
        expect(buffer.sampleCount).toBe(44100);
        expect(buffer.sampleRate).toBe(44100);
        expect(buffer.data.length).toBe(88200); // 2 channels * 44100 samples
      });
    });

    describe('createBufferFromData', () => {
      it('should create buffer from existing data', () => {
        const data = new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]);
        const buffer = createBufferFromData(data, 2, 44100);

        expect(buffer.channels).toBe(2);
        expect(buffer.sampleCount).toBe(3);
        expect(buffer.data).toBe(data);
      });
    });

    describe('generateSilence', () => {
      it('should generate all zeros', () => {
        const silence = generateSilence(100);

        expect(silence.length).toBe(100);
        for (const sample of silence) {
          expect(sample).toBe(0);
        }
      });
    });

    describe('generateSine', () => {
      it('should generate sine wave', () => {
        const sampleRate = 44100;
        const frequency = 440;
        const duration = 0.1; // 100ms
        const sine = generateSine(frequency, sampleRate, duration);

        expect(sine.length).toBe(Math.floor(sampleRate * duration));

        // 檢查振幅在範圍內
        for (const sample of sine) {
          expect(Math.abs(sample)).toBeLessThanOrEqual(1);
        }
      });

      it('should respect amplitude parameter', () => {
        const sine = generateSine(440, 44100, 0.1, 0.5);

        for (const sample of sine) {
          expect(Math.abs(sample)).toBeLessThanOrEqual(0.5);
        }
      });
    });

    describe('generateWhiteNoise', () => {
      it('should generate random values', () => {
        const noise = generateWhiteNoise(1000);

        expect(noise.length).toBe(1000);

        // 檢查振幅在範圍內
        for (const sample of noise) {
          expect(Math.abs(sample)).toBeLessThanOrEqual(1);
        }

        // 不應該全部相同
        const unique = new Set(noise);
        expect(unique.size).toBeGreaterThan(100);
      });

      it('should respect amplitude parameter', () => {
        const noise = generateWhiteNoise(1000, 0.5);

        for (const sample of noise) {
          expect(Math.abs(sample)).toBeLessThanOrEqual(0.5);
        }
      });
    });
  });
});
