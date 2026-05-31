import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RequestEntity, RequestStatus } from './entities/request.entity';
import { AttemptEntity } from './entities/attempt.entity';
import { CreateRequestDto } from './dto/create-request.dto';

@Injectable()
export class RequestsService {
  constructor(
    @InjectRepository(RequestEntity)
    private readonly requestRepo: Repository<RequestEntity>,
    @InjectRepository(AttemptEntity)
    private readonly attemptRepo: Repository<AttemptEntity>,
  ) {}

  async createRequest(dto: CreateRequestDto): Promise<{ id: string; status: RequestStatus }> {
    const request = this.requestRepo.create({
      url: dto.url,
      method: dto.method,
      body: dto.body ?? null,
      status: RequestStatus.PENDING,
      maxRetries: dto.maxRetries ?? 5,
      backoffMs: dto.backoffMs ?? 1000,
      attemptCount: 0,
      nextRetryAt: new Date(),
    });
    const saved = await this.requestRepo.save(request);
    return { id: saved.id, status: saved.status };
  }

  async findById(id: string): Promise<RequestEntity> {
    const request = await this.requestRepo.findOne({
      where: { id },
      relations: { attempts: true },
      order: { attempts: { attemptNumber: 'ASC' } },
    });
    if (!request) {
      throw new NotFoundException(`Request ${id} not found`);
    }
    return request;
  }

  async findByStatus(status?: RequestStatus): Promise<RequestEntity[]> {
    if (status) {
      return this.requestRepo.find({ where: { status } });
    }
    return this.requestRepo.find();
  }
}
