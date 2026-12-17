import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // حماية رؤوس HTTP
  app.use(helmet());

  // كل الروابط تبدأ بـ /api/v1
  app.setGlobalPrefix('api/v1');

  // التحقق من البيانات الواردة ورفض أي حقول غير معرّفة
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // لوحة الإدارة تحتاج CORS؛ نحدد الأصل المسموح لاحقاً من الإعدادات
  app.enableCors({
    origin: process.env.ADMIN_ORIGIN?.split(',') ?? false,
    credentials: true,
  });

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
  console.log(`Mishwar API running on port ${port}`);
}

bootstrap();
