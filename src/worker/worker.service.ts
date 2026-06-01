import { HttpService } from '@nestjs/axios';
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { firstValueFrom } from 'rxjs';
import { DataSource, Repository } from 'typeorm';
import { AttemptEntity } from '../requests/entities/attempt.entity';
import { RequestEntity, RequestStatus } from '../requests/entities/request.entity';
import { BackoffService } from './backoff.service';

const POLL_BATCH_SIZE = 10;
const HTTP_TIMEOUT_MS = 10_000;

@Injectable()
export class WorkerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(WorkerService.name);
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(
    @InjectRepository(RequestEntity)
    private readonly requestRepo: Repository<RequestEntity>,
    private readonly httpService: HttpService,
    private readonly dataSource: DataSource,
    private readonly backoffService: BackoffService,
  ) {}

  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.tick(), 500);
    this.logger.log('Worker started');
  }

  onApplicationShutdown() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.logger.log('Worker stopped');
  }

  private async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const requests = await this.pollDueRequests();
      if (requests.length > 0) {
        this.logger.debug(`Processing ${requests.length} due request(s)`);
        await Promise.all(requests.map((r) => this.processRequest(r)));
      }
    } finally {
      this.busy = false;
    }
  }

  private async pollDueRequests(): Promise<RequestEntity[]> {
    return this.requestRepo
      .createQueryBuilder('r')
      .where('r.status IN (:...statuses)', {
        statuses: [RequestStatus.PENDING, RequestStatus.RETRYING],
      })
      .andWhere('r.nextRetryAt <= NOW()')
      .orderBy('r.nextRetryAt', 'ASC')
      .limit(POLL_BATCH_SIZE)
      .getMany();
  }

  private async dispatchRequest(request: RequestEntity): Promise<{ statusCode: number; body: string }> {
    const response = await firstValueFrom(
      this.httpService.request({
        method: request.method,
        url: request.url,
        data: request.body ?? undefined,
        timeout: HTTP_TIMEOUT_MS,
        validateStatus: () => true,
      }),
    );
    return { statusCode: response.status, body: JSON.stringify(response.data) };
  }

  private async processRequest(request: RequestEntity): Promise<void> {
    const dueAt = request.nextRetryAt.getTime();
    let statusCode: number | null = null;
    let responseBody: string | null = null;
    let networkError: string | null = null;

    try {
      const result = await this.dispatchRequest(request);
      statusCode = result.statusCode;
      responseBody = result.body;
    } catch (err) {
      networkError = (err as Error).message ?? 'Unknown network error';
    }

    const attemptNumber = request.attemptCount + 1;
    const waitedMs = Date.now() - dueAt;

    let newStatus: RequestStatus;
    let nextRetryAt = request.nextRetryAt;
    let result: object | null = null;
    let lastError: string | null = null;

    if (networkError !== null) {
      lastError = networkError;
      if (attemptNumber >= request.maxRetries) {
        newStatus = RequestStatus.FAILED;
      } else {
        newStatus = RequestStatus.RETRYING;
        nextRetryAt = this.backoffService.nextRetryAt(request.backoffMs, attemptNumber);
      }
    } else if (statusCode >= 200 && statusCode < 300) {
      newStatus = RequestStatus.COMPLETED;
      result = JSON.parse(responseBody);
    } else if (statusCode >= 400 && statusCode < 500) {
      newStatus = RequestStatus.FAILED;
      lastError = `HTTP ${statusCode}`;
    } else {
      lastError = `HTTP ${statusCode}`;
      if (attemptNumber >= request.maxRetries) {
        newStatus = RequestStatus.FAILED;
      } else {
        newStatus = RequestStatus.RETRYING;
        nextRetryAt = this.backoffService.nextRetryAt(request.backoffMs, attemptNumber);
      }
    }

    if (newStatus === RequestStatus.RETRYING) {
      const retryInMs = Math.round(nextRetryAt.getTime() - Date.now());
      this.logger.log(
        `[${request.id.slice(0, 8)}] attempt ${attemptNumber} → HTTP ${statusCode ?? 'ERR'} | retrying in ~${retryInMs}ms`,
      );
    } else {
      this.logger.log(
        `[${request.id.slice(0, 8)}] attempt ${attemptNumber} → ${newStatus.toUpperCase()}${statusCode ? ` (HTTP ${statusCode})` : ''}`,
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(AttemptEntity).insert({
        requestId: request.id,
        attemptNumber,
        statusCode,
        responseBody,
        error: networkError,
        waitedMs,
      });

      await manager.getRepository(RequestEntity).update(request.id, {
        status: newStatus,
        attemptCount: attemptNumber,
        nextRetryAt,
        lastError,
        result,
      });
    });
  }
}
