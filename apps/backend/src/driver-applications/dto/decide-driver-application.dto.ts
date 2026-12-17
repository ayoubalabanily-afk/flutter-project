
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DriverApplicationStatus } from '@prisma/client';

export class DecideDriverApplicationDto {
  @IsIn([
    DriverApplicationStatus.APPROVED,
    DriverApplicationStatus.REJECTED,
  ])
  status: DriverApplicationStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;
}
