import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttemptEntity } from '../requests/entities/attempt.entity';
import { RequestEntity } from '../requests/entities/request.entity';
import { WorkerService } from './worker.service';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    HttpModule,
    TypeOrmModule.forFeature([RequestEntity, AttemptEntity]),
  ],
  providers: [WorkerService],
})
export class WorkerModule {}
