
import { DocumentType, VehicleType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsString,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const ALLOWED_APPLICATION_DOCUMENTS: DocumentType[] = [
  DocumentType.DRIVER_LICENSE,
  DocumentType.NATIONAL_ID,
  DocumentType.VEHICLE_REGISTRATION,
  DocumentType.VEHICLE_INSURANCE,
  DocumentType.VEHICLE_PHOTO_EXTERIOR,
  DocumentType.VEHICLE_PHOTO_INTERIOR,
  DocumentType.OWNERSHIP_CONTRACT,
];

export class CreateDriverApplicationVehicleDto {
  @IsString()
  @Length(1, 80)
  make!: string;

  @IsString()
  @Length(1, 80)
  model!: string;

  @IsInt()
  @Min(1900)
  @Max(new Date().getFullYear() + 1)
  year!: number;

  @IsString()
  @Length(1, 40)
  color!: string;

  @IsString()
  @Length(1, 30)
  plateNumber!: string;

  @IsEnum(VehicleType)
  vehicleType!: VehicleType;
}

export class CreateDriverApplicationDocumentDto {
  @IsIn(ALLOWED_APPLICATION_DOCUMENTS)
  type!: DocumentType;

  @IsString()
  @Length(1, 500)
  fileKey!: string;
}

export class CreateDriverApplicationDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => CreateDriverApplicationVehicleDto)
  vehicle!: CreateDriverApplicationVehicleDto;

  @IsDefined()
  @IsArray()
  @ArrayMinSize(6)
  @ArrayMaxSize(7)
  @ArrayUnique((document: CreateDriverApplicationDocumentDto) => document.type)
  @ValidateNested({ each: true })
  @Type(() => CreateDriverApplicationDocumentDto)
  documents!: CreateDriverApplicationDocumentDto[];
}
