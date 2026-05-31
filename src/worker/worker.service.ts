import { HttpService } from '@nestjs/axios';
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { firstValueFrom } from 'rxjs';
import { Repository } from 'typeorm';
import { RequestEntity, RequestStatus } from '../requests/entities/request.entity';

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

  private async processRequest(_request: RequestEntity): Promise<void> {
    // retry logic and attempt recording added in subsequent commits
  }
}
