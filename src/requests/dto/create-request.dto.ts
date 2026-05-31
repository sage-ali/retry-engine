import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUrl, Min } from 'class-validator';

export class CreateRequestDto {
  @IsUrl()
  url: string;

  @IsIn(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
  method: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  maxRetries?: number;

  @IsOptional()
  @IsInt()
  @Min(100)
  @Type(() => Number)
  backoffMs?: number;
}
