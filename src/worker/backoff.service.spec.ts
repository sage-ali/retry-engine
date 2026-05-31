import { BackoffService } from './backoff.service';

describe('BackoffService', () => {
  let service: BackoffService;

  beforeEach(() => {
    service = new BackoffService();
  });

  describe('calculateWaitMs', () => {
    it('returns backoffMs unchanged at attempt 0', () => {
      expect(service.calculateWaitMs(1000, 0)).toBe(1000);
    });

    it('doubles the wait on each subsequent attempt', () => {
      expect(service.calculateWaitMs(1000, 1)).toBe(2000);
      expect(service.calculateWaitMs(1000, 2)).toBe(4000);
      expect(service.calculateWaitMs(1000, 3)).toBe(8000);
    });

    it('scales with the base backoffMs', () => {
      expect(service.calculateWaitMs(500, 2)).toBe(2000);
      expect(service.calculateWaitMs(200, 3)).toBe(1600);
    });
  });

  describe('applyJitter', () => {
    it('keeps the result within ±20% of the input', () => {
      for (let i = 0; i < 200; i++) {
        const result = service.applyJitter(1000);
        expect(result).toBeGreaterThanOrEqual(800);
        expect(result).toBeLessThanOrEqual(1200);
      }
    });

    it('returns an integer', () => {
      for (let i = 0; i < 50; i++) {
        expect(Number.isInteger(service.applyJitter(1000))).toBe(true);
      }
    });
  });

  describe('nextRetryAt', () => {
    it('returns a Date in the future', () => {
      const before = Date.now();
      const date = service.nextRetryAt(1000, 0);
      expect(date.getTime()).toBeGreaterThan(before);
    });

    it('offsets by a jittered backoff amount', () => {
      const before = Date.now();
      const date = service.nextRetryAt(1000, 0); // base = 1000ms, jittered [800, 1200]
      const after = Date.now();
      expect(date.getTime()).toBeGreaterThanOrEqual(before + 800);
      expect(date.getTime()).toBeLessThanOrEqual(after + 1200);
    });

    it('produces a later date for higher attempt numbers', () => {
      // base at attempt 1 = 2000ms → jittered [1600, 2400]
      // base at attempt 0 = 1000ms → jittered [800,  1200]
      // ranges do not overlap, so attempt 1 is always later
      const date0 = service.nextRetryAt(1000, 0);
      const date1 = service.nextRetryAt(1000, 1);
      expect(date1.getTime()).toBeGreaterThan(date0.getTime());
    });
  });
});
