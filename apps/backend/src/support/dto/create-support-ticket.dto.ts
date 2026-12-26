import {
  SupportRequesterType,
  SupportTicketCategory,
} from '@prisma/client';

import {
  IsEnum,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export class CreateSupportTicketDto {
  @IsEnum(SupportRequesterType)
  requesterType!: SupportRequesterType;

  @IsString()
  @Length(3, 120)
  subject!: string;

  @IsOptional()
  @IsEnum(SupportTicketCategory)
  category?: SupportTicketCategory;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  rideId?: string;

  @IsString()
  @Length(1, 5000)
  message!: string;
}
