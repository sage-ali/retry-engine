import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AttemptEntity } from './attempt.entity';

export enum RequestStatus {
  PENDING = 'pending',
  RETRYING = 'retrying',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

@Index('idx_requests_worker_query', ['status', 'nextRetryAt'])
@Entity('requests')
export class RequestEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  url: string;

  @Column({ type: 'text' })
  method: string;

  @Column({ type: 'text', nullable: true })
  body: string | null;

  @Column({ type: 'text', default: RequestStatus.PENDING })
  status: RequestStatus;

  @Column({ type: 'int', default: 5 })
  maxRetries: number;

  @Column({ type: 'int', default: 1000 })
  backoffMs: number;

  @Column({ type: 'int', default: 0 })
  attemptCount: number;

  @Column({ type: 'timestamptz' })
  nextRetryAt: Date;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @Column({ type: 'jsonb', nullable: true })
  result: object | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => AttemptEntity, (attempt) => attempt.request)
  attempts: AttemptEntity[];
}
