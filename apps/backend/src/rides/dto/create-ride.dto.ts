
import { PaymentMethod, VehicleType } from '@prisma/client';
import {
  IsEnum,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';

export class CreateRideDto {
  @IsEnum(VehicleType)
  vehicleType!: VehicleType;

  @IsLatitude()
  pickupLat!: number;

  @IsLongitude()
  pickupLng!: number;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  pickupAddress?: string;

  @IsLatitude()
  dropoffLat!: number;

  @IsLongitude()
  dropoffLng!: number;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  dropoffAddress?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;
}
