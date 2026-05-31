import { IsIn, IsOptional } from 'class-validator';
import { RequestStatus } from '../entities/request.entity';

export class FilterRequestsDto {
  @IsOptional()
  @IsIn(['pending', 'retrying', 'completed', 'failed'])
  status?: RequestStatus;
}
