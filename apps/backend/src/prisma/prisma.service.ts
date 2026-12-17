
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();

      this.logger.log(
        'Successfully connected to PostgreSQL database.',
      );
    } catch (error: unknown) {
      this.logger.error(
        'Failed to connect to PostgreSQL database.',
        error instanceof Error ? error.stack : String(error),
      );

      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.$disconnect();

      this.logger.log(
        'PostgreSQL database connection closed.',
      );
    } catch (error: unknown) {
      this.logger.error(
        'Failed to disconnect from PostgreSQL database.',
        error instanceof Error ? error.stack : String(error),
      );

      throw error;
    }
  }
}
