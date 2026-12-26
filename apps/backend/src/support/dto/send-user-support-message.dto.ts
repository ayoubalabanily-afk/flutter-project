import {
  IsString,
  Length,
} from 'class-validator';

export class SendUserSupportMessageDto {
  @IsString()
  @Length(1, 5000)
  content!: string;
}
