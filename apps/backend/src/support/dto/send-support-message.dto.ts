import {
  IsBoolean,
  IsOptional,
  IsString,
  Length,
} from 'class-validator';

export class SendSupportMessageDto {
  @IsString()
  @Length(1, 5000)
  content!: string;

  @IsOptional()
  @IsBoolean()
  isInternalNote?: boolean;
}
