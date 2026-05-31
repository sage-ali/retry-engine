import { Injectable } from '@nestjs/common';

@Injectable()
export class BackoffService {
  calculateWaitMs(backoffMs: number, attemptNumber: number): number {
    return backoffMs * 2 ** attemptNumber;
  }
}
