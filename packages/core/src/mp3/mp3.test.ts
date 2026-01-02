import { describe, it, expect } from 'vitest';
import {
  getMp3Info,
  readId3Tag,
  isValidMp3,
  scanFrames,
  stripId3Tags,
} from './index.js';

describe('MP3 Module', () => {
  // ============================================================================
  // 建立測試用 MP3 幀
  // ============================================================================

  /**
   * 建立一個最小的有效 MP3 幀頭
   * MPEG 1, Layer 3, 128 kbps, 44100 Hz, Stereo
   *
   * Header breakdown (32 bits):
   * - Bits 31-21: Frame sync (11 ones)
   * - Bits 20-19: MPEG version (11 = MPEG 1)
   * - Bits 18-17: Layer (01 = Layer 3)
   * - Bit 16: Protection bit (1 = no CRC)
   * - Bits 15-12: Bitrate index (1001 = 128 kbps for MPEG1 Layer3)
   * - Bits 11-10: Sample rate index (00 = 44100 Hz for MPEG1)
   * - Bit 9: Padding bit (0 = no padding)
   * - Bit 8: Private bit (0)
   * - Bits 7-6: Channel mode (00 = stereo)
   * - Bits 5-4: Mode extension (00)
   * - Bit 3: Copyright (0)
   * - Bit 2: Original (0)
   * - Bits 1-0: Emphasis (00 = none)
   */
  function createMp3FrameHeader(): Uint8Array {
    // 0xFF = 11111111 (sync bits)
    // 0xFB = 11111011 (sync + MPEG1 + Layer3 + no CRC)
    // 0x92 = 10010010 (128kbps index=9, 44100Hz index=0, no padding, private=1)
    // 0x00 = 00000000 (stereo + mode ext + copyright + original + emphasis)
    return new Uint8Array([0xff, 0xfb, 0x92, 0x00]);
  }

  /**
   * 建立測試用 MP3 檔案（含幀資料）
   */
  function createTestMp3(options?: {
    frames?: number;
    withId3v2?: boolean;
  }): Uint8Array {
    const { frames = 1, withId3v2 = false } = options ?? {};

    // MPEG 1 Layer 3 128kbps 44100Hz 的幀大小
    // 幀大小 = floor(1152 * 128000 / (8 * 44100) + 0) = 417 bytes
    const frameSize = 417;
    const parts: Uint8Array[] = [];

    // 可選的 ID3v2 標籤
    if (withId3v2) {
      // ID3v2 header + 簡單的 TIT2 幀
      const id3v2 = new Uint8Array([
        // ID3v2 header (10 bytes)
        0x49, 0x44, 0x33, // 'ID3'
        0x03, 0x00, // version 2.3.0
        0x00, // flags
        0x00, 0x00, 0x00, 0x10, // size (16 bytes, syncsafe)
        // TIT2 frame (title)
        0x54, 0x49, 0x54, 0x32, // 'TIT2'
        0x00, 0x00, 0x00, 0x06, // size (6 bytes)
        0x00, 0x00, // flags
        0x00, // encoding (ISO-8859-1)
        0x54, 0x65, 0x73, 0x74, 0x00, // 'Test' + null
      ]);
      parts.push(id3v2);
    }

    // MP3 幀
    const header = createMp3FrameHeader();
    for (let i = 0; i < frames; i++) {
      const frame = new Uint8Array(frameSize);
      frame.set(header, 0);
      // 填充一些資料（避免產生假的 sync 字）
      for (let j = 4; j < frameSize; j++) {
        frame[j] = ((i + j) % 254) + 1; // 避免 0xFF
      }
      parts.push(frame);
    }

    // 合併
    const totalLength = parts.reduce((sum, p) => sum + p.length, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length;
    }

    return result;
  }

  // ============================================================================
  // getMp3Info
  // ============================================================================

  describe('getMp3Info', () => {
    it('should parse basic MP3 info', () => {
      const mp3 = createTestMp3({ frames: 10 });
      const info = getMp3Info(mp3);

      expect(info.mpegVersion).toBe(1);
      expect(info.layer).toBe(3);
      expect(info.bitrate).toBe(128);
      expect(info.sampleRate).toBe(44100);
      expect(info.channelMode).toBe('stereo');
      expect(info.channels).toBe(2);
    });

    it('should detect CBR', () => {
      const mp3 = createTestMp3({ frames: 5 });
      const info = getMp3Info(mp3);

      expect(info.isVBR).toBe(false);
    });

    it('should handle MP3 with ID3v2 tag', () => {
      const mp3 = createTestMp3({ frames: 5, withId3v2: true });
      const info = getMp3Info(mp3);

      expect(info.mpegVersion).toBe(1);
      expect(info.layer).toBe(3);
    });

    it('should throw for invalid data', () => {
      const invalidData = new Uint8Array([0, 1, 2, 3, 4, 5]);
      expect(() => getMp3Info(invalidData)).toThrow('Invalid MP3 file');
    });

    it('should accept ArrayBuffer', () => {
      const mp3 = createTestMp3({ frames: 3 });
      const arrayBuffer = mp3.buffer.slice(
        mp3.byteOffset,
        mp3.byteOffset + mp3.byteLength
      );
      const info = getMp3Info(arrayBuffer);

      expect(info.mpegVersion).toBe(1);
    });
  });

  // ============================================================================
  // readId3Tag
  // ============================================================================

  describe('readId3Tag', () => {
    it('should return null for MP3 without ID3v2', () => {
      const mp3 = createTestMp3({ frames: 1 });
      const tag = readId3Tag(mp3);

      expect(tag).toBeNull();
    });

    it('should parse ID3v2 tag', () => {
      const mp3 = createTestMp3({ frames: 1, withId3v2: true });
      const tag = readId3Tag(mp3);

      expect(tag).not.toBeNull();
      expect(tag!.version).toBe('2.3.0');
      expect(tag!.title).toBe('Test');
    });

    it('should return null for invalid data', () => {
      const invalidData = new Uint8Array([1, 2, 3, 4]);
      const tag = readId3Tag(invalidData);

      expect(tag).toBeNull();
    });
  });

  // ============================================================================
  // isValidMp3
  // ============================================================================

  describe('isValidMp3', () => {
    it('should return true for valid MP3', () => {
      const mp3 = createTestMp3({ frames: 1 });
      expect(isValidMp3(mp3)).toBe(true);
    });

    it('should return true for MP3 with ID3v2', () => {
      const mp3 = createTestMp3({ frames: 1, withId3v2: true });
      expect(isValidMp3(mp3)).toBe(true);
    });

    it('should return false for invalid data', () => {
      const invalidData = new Uint8Array([0, 1, 2, 3]);
      expect(isValidMp3(invalidData)).toBe(false);
    });

    it('should return false for empty data', () => {
      const emptyData = new Uint8Array([]);
      expect(isValidMp3(emptyData)).toBe(false);
    });
  });

  // ============================================================================
  // scanFrames
  // ============================================================================

  describe('scanFrames', () => {
    it('should scan MP3 frames', () => {
      const mp3 = createTestMp3({ frames: 5 });
      const frames = scanFrames(mp3);

      expect(frames.length).toBeGreaterThan(0);
      expect(frames[0].bitrate).toBe(128);
      expect(frames[0].sampleRate).toBe(44100);
    });

    it('should respect maxFrames limit', () => {
      const mp3 = createTestMp3({ frames: 10 });
      const frames = scanFrames(mp3, 3);

      expect(frames.length).toBeLessThanOrEqual(3);
    });

    it('should handle MP3 with ID3v2', () => {
      const mp3 = createTestMp3({ frames: 3, withId3v2: true });
      const frames = scanFrames(mp3);

      // 應該跳過 ID3v2 標籤
      expect(frames.length).toBeGreaterThan(0);
      expect(frames[0].offset).toBeGreaterThan(10); // ID3v2 header 至少 10 bytes
    });

    it('should return empty array for invalid data', () => {
      const invalidData = new Uint8Array([0, 1, 2, 3]);
      const frames = scanFrames(invalidData);

      expect(frames.length).toBe(0);
    });
  });

  // ============================================================================
  // stripId3Tags
  // ============================================================================

  describe('stripId3Tags', () => {
    it('should remove ID3v2 tag', () => {
      const mp3 = createTestMp3({ frames: 2, withId3v2: true });
      const stripped = stripId3Tags(mp3);

      // 第一個位元組應該是幀同步
      expect(stripped[0]).toBe(0xff);
      expect((stripped[1] & 0xe0)).toBe(0xe0);
    });

    it('should return same data if no ID3 tags', () => {
      const mp3 = createTestMp3({ frames: 2 });
      const stripped = stripId3Tags(mp3);

      expect(stripped[0]).toBe(0xff);
      expect(stripped.length).toBe(mp3.length);
    });

    it('should remove ID3v1 tag at end', () => {
      // 建立有 ID3v1 標籤的 MP3
      const mp3 = createTestMp3({ frames: 2 });
      const withId3v1 = new Uint8Array(mp3.length + 128);
      withId3v1.set(mp3, 0);
      // ID3v1 標籤以 'TAG' 開頭
      withId3v1[mp3.length] = 0x54; // T
      withId3v1[mp3.length + 1] = 0x41; // A
      withId3v1[mp3.length + 2] = 0x47; // G

      const stripped = stripId3Tags(withId3v1);

      expect(stripped.length).toBe(mp3.length);
    });
  });

  // ============================================================================
  // 邊界情況
  // ============================================================================

  describe('edge cases', () => {
    it('should handle minimal valid MP3', () => {
      // 只有一個幀頭
      const minimal = createTestMp3({ frames: 1 });
      const info = getMp3Info(minimal);

      expect(info.mpegVersion).toBe(1);
    });

    it('should handle frame header at various positions', () => {
      // 在資料前加入一些垃圾位元組
      const mp3 = createTestMp3({ frames: 2 });
      const withPadding = new Uint8Array(mp3.length + 100);
      // 填充非同步字元
      for (let i = 0; i < 100; i++) {
        withPadding[i] = 0x00;
      }
      withPadding.set(mp3, 100);

      // 應該找不到有效幀（因為沒有 ID3v2 標籤指向正確位置）
      // 但 findFrameSync 會搜尋
      expect(isValidMp3(withPadding)).toBe(true);
    });

    it('should handle truncated frames gracefully', () => {
      const header = createMp3FrameHeader();
      // 只有幀頭，沒有完整資料
      expect(isValidMp3(header)).toBe(true); // 幀頭本身是有效的
    });
  });
});
