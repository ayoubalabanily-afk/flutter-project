
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';

interface RealtimeAccessToken {
  sub: string;
  role: string;
  tokenType: 'access';
  exp?: number;
}

/**
 * Authenticated Socket.IO gateway.
 * Clients are only allowed into their own private user room.
 * Ride recipients are selected server-side by the OutboxProcessor.
 */
@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    // CORS is not authentication; every connection is still JWT-verified below.
    // Reflecting the requesting origin permits the separately hosted admin UI.
    origin: true,
    credentials: true,
  },
})
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);
      const secret = this.config.get<string>('JWT_ACCESS_SECRET');
      if (!secret) {
        throw new WsException('خدمة المصادقة غير مهيأة.');
      }

      const payload = await this.jwt.verifyAsync<RealtimeAccessToken>(token, {
        secret,
        algorithms: ['HS256'],
      });

      if (
        !payload ||
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        typeof payload.role !== 'string' ||
        payload.tokenType !== 'access' ||
        typeof payload.exp !== 'number' ||
        payload.exp <= Math.floor(Date.now() / 1000)
      ) {
        throw new WsException('رمز الدخول غير صالح.');
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, role: true, status: true },
      });

      if (!user || user.status !== 'ACTIVE' || user.role !== payload.role) {
        throw new WsException('الحساب غير مخول للاتصال.');
      }

      client.data.userId = user.id;
      client.data.userRole = user.role;
      await client.join(this.userRoom(user.id));
      client.emit('realtime.ready', { connected: true });
    } catch (error) {
      this.logger.debug(
        `Rejected Socket.IO connection ${client.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    // Socket.IO automatically removes the socket from all rooms.
    this.logger.debug(`Socket.IO client disconnected: ${client.id}`);
  }

  emitToUser(userId: string, eventId: string, eventType: string, payload: unknown): void {
    if (!userId) return;
    if (!this.server) {
      throw new Error('Socket.IO server is not initialized.');
    }

    this.server.to(this.userRoom(userId)).emit('ride.event', {
      eventId,
      type: eventType,
      payload,
    });
  }

  private userRoom(userId: string): string {
    return `user:${userId}`;
  }

  private extractToken(client: Socket): string {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.trim();
    }

    const authorization = client.handshake.headers.authorization;
    if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
      const token = authorization.slice(7).trim();
      if (token) return token;
    }

    throw new WsException('مطلوب تسجيل الدخول.');
  }
}
