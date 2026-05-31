import { Injectable } from '@nestjs/common';

@Injectable()
export class BackoffService {
  calculateWaitMs(backoffMs: number, attemptNumber: number): number {
    return backoffMs * 2 ** attemptNumber;
  }

  applyJitter(waitMs: number): number {
    const jitter = Math.random() * 0.4 + 0.8; // [0.8, 1.2)
    return Math.round(waitMs * jitter);
  }

  nextRetryAt(backoffMs: number, attemptNumber: number): Date {
    const waitMs = this.applyJitter(this.calculateWaitMs(backoffMs, attemptNumber));
    return new Date(Date.now() + waitMs);
  }
}
