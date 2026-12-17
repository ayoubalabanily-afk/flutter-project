
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { VehicleChangeRequestStatus } from '@prisma/client';

export class DecideVehicleChangeRequestDto {
  @IsIn([
    VehicleChangeRequestStatus.APPROVED,
    VehicleChangeRequestStatus.REJECTED,
  ])
  status!: VehicleChangeRequestStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;
}
