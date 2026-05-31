import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttemptEntity } from '../requests/entities/attempt.entity';
import { RequestEntity } from '../requests/entities/request.entity';
import { BackoffService } from './backoff.service';
import { WorkerService } from './worker.service';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    HttpModule,
    TypeOrmModule.forFeature([RequestEntity, AttemptEntity]),
  ],
  providers: [BackoffService, WorkerService],
})
export class WorkerModule {}
