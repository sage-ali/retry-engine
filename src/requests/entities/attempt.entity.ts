import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { RequestEntity } from './request.entity';

@Entity('attempts')
export class AttemptEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'uuid' })
  requestId: string;

  @Column({ type: 'int' })
  attemptNumber: number;

  @CreateDateColumn({ type: 'timestamptz' })
  madeAt: Date;

  @Column({ type: 'int', nullable: true })
  statusCode: number | null;

  @Column({ type: 'text', nullable: true })
  responseBody: string | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ type: 'int' })
  waitedMs: number;

  @ManyToOne(() => RequestEntity, (request) => request.attempts, {
    onDelete: 'CASCADE',
  })
  request: RequestEntity;
}
