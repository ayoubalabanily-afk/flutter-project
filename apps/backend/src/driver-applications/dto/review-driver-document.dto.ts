import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DocumentStatus } from '@prisma/client';

export class ReviewDriverDocumentDto {
  @IsEnum([DocumentStatus.APPROVED, DocumentStatus.REJECTED])
  status: DocumentStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
