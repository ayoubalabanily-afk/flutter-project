import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface StoredDocument {
  body: ArrayBuffer;
  contentType: string;
  contentLength: string | null;
}

@Injectable()
export class AppwriteStorageService {
  constructor(private readonly prisma: PrismaService) {}

  async getDriverDocument(
    documentId: string,
    adminId: string,
  ): Promise<StoredDocument> {
    const admin = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: {
        role: true,
        status: true,
      },
    });

    if (
      !admin ||
      admin.role !== 'ADMIN' ||
      admin.status !== 'ACTIVE'
    ) {
      throw new ForbiddenException(
        'غير مصرح لك بعرض مستندات السائقين',
      );
    }

    const document = await this.prisma.driverDocument.findFirst({
      where: {
        id: documentId,
        OR: [
          { applicationId: { not: null } },
          { vehicleChangeRequestId: { not: null } },
        ],
      },
      select: {
        fileKey: true,
      },
    });

    if (!document) {
      throw new NotFoundException('المستند غير موجود');
    }

    if (!document.fileKey?.trim()) {
      throw new NotFoundException(
        'ملف المستند غير مرتبط بمخزن الملفات',
      );
    }

    return this.getFileView(document.fileKey);
  }

  async getFileView(fileId: string): Promise<StoredDocument> {
    const endpoint = process.env.APPWRITE_ENDPOINT;
    const projectId = process.env.APPWRITE_PROJECT_ID;
    const apiKey = process.env.APPWRITE_API_KEY;
    const bucketId = process.env.APPWRITE_BUCKET_ID;

    if (!endpoint || !projectId || !apiKey || !bucketId) {
      throw new InternalServerErrorException(
        'إعدادات تخزين المستندات غير مكتملة',
      );
    }

    if (!fileId || fileId.trim().length === 0) {
      throw new BadGatewayException(
        'معرّف المستند غير صالح',
      );
    }

    const baseUrl = endpoint.replace(/\/+$/, '');
    const url =
      `${baseUrl}/storage/buckets/` +
      `${encodeURIComponent(bucketId)}/files/` +
      `${encodeURIComponent(fileId)}/view`;

    let response: Response;

    try {
      response = await fetch(url, {
        method: 'GET',
        headers: {
          'X-Appwrite-Project': projectId,
          'X-Appwrite-Key': apiKey,
        },
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new BadGatewayException(
        'تعذر الاتصال بمخزن مستندات السائقين',
      );
    }

    if (!response.ok) {
      throw new BadGatewayException(
        'تعذر جلب المستند من مخزن الملفات',
      );
    }

    const contentType =
      response.headers.get('content-type') ??
      'application/octet-stream';

    const contentLength =
      response.headers.get('content-length');

    const body = await response.arrayBuffer();

    return {
      body,
      contentType,
      contentLength,
    };
  }
}
