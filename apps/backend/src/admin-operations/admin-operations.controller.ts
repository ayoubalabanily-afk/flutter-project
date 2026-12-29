import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  CompanyAccountTransactionType,
  PaymentStatus,
  RiderWalletTxType,
  WalletTxType,
} from '@prisma/client';

import { JwtAuthGuard } from '../auth/jwt.guard';
import { AdminOperationsService } from './admin-operations.service';
import {
  CompanyAccountOperationInput,
  CompanyAccountService,
} from './company-account.service';
import {
  RiderWalletAdminOperation,
  RiderWalletAdminService,
} from './rider-wallet-admin.service';
import { RiderWalletStatementService } from './rider-wallet-statement.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
  };
}

interface TopUpBody {
  amount: string | number;
  note: string;
  reference?: string;
  idempotencyKey: string;
}

interface RiderWalletOperationBody {
  operation: RiderWalletAdminOperation;
  amount: string | number;
  note: string;
  reference?: string;
  idempotencyKey: string;
}

interface CompanyAccountOperationBody {
  amount: string | number;
  note: string;
  reference?: string;
  idempotencyKey: string;
}

@Controller('admin/operations')
@UseGuards(JwtAuthGuard)
export class AdminOperationsController {
  constructor(
    private readonly operations: AdminOperationsService,
    private readonly companyAccount: CompanyAccountService,
    private readonly riderWalletAdmin: RiderWalletAdminService,
    private readonly riderWalletStatement: RiderWalletStatementService,
  ) {}

  private parsePositiveInteger(
    value: string | undefined,
    fallback: number,
    maximum = 100,
  ): number {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return fallback;
    }

    const parsed = Number(value);

    if (
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > maximum
    ) {
      throw new BadRequestException(
        'قيمة الصفحة أو عدد النتائج غير صالحة',
      );
    }

    return parsed;
  }

  private parseDate(
    value: string | undefined,
    fieldName: string,
    endOfTripoliDay = false,
  ): Date | undefined {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return undefined;
    }

    const normalized = value.trim();

    if (
      endOfTripoliDay &&
      /^\d{4}-\d{2}-\d{2}$/.test(normalized)
    ) {
      const startOfDay = new Date(
        `${normalized}T00:00:00.000Z`,
      );

      if (
        Number.isNaN(startOfDay.getTime()) ||
        startOfDay.toISOString().slice(0, 10) !== normalized
      ) {
        throw new BadRequestException(
          `قيمة ${fieldName} غير صالحة`,
        );
      }

      // طرابلس على توقيت UTC+2.
      // نهاية اليوم المحلي تساوي 21:59:59.999 UTC.
      return new Date(
        `${normalized}T21:59:59.999Z`,
      );
    }

    const parsed = new Date(normalized);

    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    return parsed;
  }

  private parseEnum<T extends string>(
    value: string | undefined,
    allowedValues: readonly T[],
    fieldName: string,
  ): T | undefined {
    if (
      value === undefined ||
      value.trim() === ''
    ) {
      return undefined;
    }

    if (!allowedValues.includes(value as T)) {
      throw new BadRequestException(
        `قيمة ${fieldName} غير صالحة`,
      );
    }

    return value as T;
  }

  private parseDateRange(
    dateFrom?: string,
    dateTo?: string,
  ) {
    const from = this.parseDate(
      dateFrom,
      'تاريخ البداية',
    );

    const to = this.parseDate(
      dateTo,
      'تاريخ النهاية',
      true,
    );

    if (from && to && from > to) {
      throw new BadRequestException(
        'تاريخ البداية يجب ألا يكون بعد تاريخ النهاية',
      );
    }

    return {
      dateFrom: from,
      dateTo: to,
    };
  }

  private validateSearch(search?: string) {
    if (
      search !== undefined &&
      search.length > 120
    ) {
      throw new BadRequestException(
        'عبارة البحث طويلة جداً',
      );
    }

    return search;
  }

  private validateId(value: string) {
    if (
      typeof value !== 'string' ||
      value.trim().length === 0 ||
      value.length > 128
    ) {
      throw new BadRequestException(
        'المعرّف غير صالح',
      );
    }
  }

  private validateCompanyAccountOperationBody(
    body: CompanyAccountOperationBody,
  ): CompanyAccountOperationInput {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'بيانات العملية المالية غير صالحة',
      );
    }

    return {
      amount: body.amount,
      note: body.note,
      reference: body.reference,
      idempotencyKey: body.idempotencyKey,
    };
  }

  @Get('overview')
  getOverview(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.operations.getOverview(
      req.user.id,
    );
  }

  @Get('company-account/overview')
  getCompanyAccountOverview(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.companyAccount.getOverview(
      req.user.id,
    );
  }

  @Get('company-account/pending-commissions')
  listPendingCommissions(
    @Req() req: AuthenticatedRequest,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const dates = this.parseDateRange(
      dateFrom,
      dateTo,
    );

    return this.companyAccount.listPendingCommissions(
      req.user.id,
      {
        ...dates,
        search: this.validateSearch(search),
        page: this.parsePositiveInteger(
          page,
          1,
          1000000,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
        ),
      },
    );
  }

  @Get('company-account/transactions')
  listCompanyAccountTransactions(
    @Req() req: AuthenticatedRequest,
    @Query('type') type?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const selectedType = this.parseEnum(
      type,
      Object.values(CompanyAccountTransactionType),
      'نوع حركة حساب الإدارة',
    );

    const dates = this.parseDateRange(
      dateFrom,
      dateTo,
    );

    return this.companyAccount.listTransactions(
      req.user.id,
      {
        type: selectedType,
        ...dates,
        search: this.validateSearch(search),
        page: this.parsePositiveInteger(
          page,
          1,
          1000000,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
        ),
      },
    );
  }

  @Post('company-account/expenses')
  createCompanyAccountExpense(
    @Req() req: AuthenticatedRequest,
    @Body() body: CompanyAccountOperationBody,
  ) {
    const input =
      this.validateCompanyAccountOperationBody(body);

    return this.companyAccount.createExpense(
      req.user.id,
      input,
    );
  }

  @Post('company-account/adjustment-credits')
  createCompanyAccountAdjustmentCredit(
    @Req() req: AuthenticatedRequest,
    @Body() body: CompanyAccountOperationBody,
  ) {
    const input =
      this.validateCompanyAccountOperationBody(body);

    return this.companyAccount.adjustCredit(
      req.user.id,
      input,
    );
  }

  @Post('company-account/adjustment-debits')
  createCompanyAccountAdjustmentDebit(
    @Req() req: AuthenticatedRequest,
    @Body() body: CompanyAccountOperationBody,
  ) {
    const input =
      this.validateCompanyAccountOperationBody(body);

    return this.companyAccount.adjustDebit(
      req.user.id,
      input,
    );
  }

  @Post('company-account/commission-collections/:ledgerId')
  collectCompanyCommission(
    @Req() req: AuthenticatedRequest,
    @Param('ledgerId') ledgerId: string,
    @Body() body: CompanyAccountOperationBody,
  ) {
    this.validateId(ledgerId);

    const input =
      this.validateCompanyAccountOperationBody(body);

    return this.companyAccount.collectCommission(
      req.user.id,
      ledgerId,
      input,
    );
  }

  @Get('cash-payments')
  listCashPayments(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const selectedStatus = this.parseEnum(
      status,
      Object.values(PaymentStatus),
      'حالة الدفع',
    );

    const dates = this.parseDateRange(
      dateFrom,
      dateTo,
    );

    return this.operations.listCashPayments(
      req.user.id,
      {
        status: selectedStatus,
        ...dates,
        search: this.validateSearch(search),
        page: this.parsePositiveInteger(
          page,
          1,
          1000000,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
        ),
      },
    );
  }

  @Get('drivers')
  listDrivers(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.operations.listDrivers(
      req.user.id,
      {
        search: this.validateSearch(search),
        page: this.parsePositiveInteger(
          page,
          1,
          1000000,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
        ),
      },
    );
  }

  @Get('drivers/:id/statement')
  getDriverStatement(
    @Req() req: AuthenticatedRequest,
    @Param('id') driverId: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    this.validateId(driverId);

    const dates = this.parseDateRange(
      dateFrom,
      dateTo,
    );

    return this.operations.getDriverStatement(
      req.user.id,
      driverId,
      {
        ...dates,
        page: this.parsePositiveInteger(
          page,
          1,
          1000000,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
        ),
      },
    );
  }

  @Get('riders/:id/statement')
  getRiderWalletStatement(
    @Req() req: AuthenticatedRequest,
    @Param('id') riderId: string,
    @Query('type') type?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    this.validateId(riderId);

    const selectedType = this.parseEnum(
      type,
      Object.values(RiderWalletTxType),
      'نوع حركة محفظة الراكب',
    );

    const dates = this.parseDateRange(
      dateFrom,
      dateTo,
    );

    return this.riderWalletStatement.getStatement(
      req.user.id,
      riderId,
      {
        type: selectedType,
        ...dates,
        page: this.parsePositiveInteger(
          page,
          1,
          1000000,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
        ),
      },
    );
  }

  @Get('wallet-transactions')
  listWalletTransactions(
    @Req() req: AuthenticatedRequest,
    @Query('driverId') driverId?: string,
    @Query('type') type?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (driverId) {
      this.validateId(driverId);
    }

    const selectedType = this.parseEnum(
      type,
      Object.values(WalletTxType),
      'نوع حركة المحفظة',
    );

    const dates = this.parseDateRange(
      dateFrom,
      dateTo,
    );

    return this.operations.listWalletTransactions(
      req.user.id,
      {
        driverId,
        type: selectedType,
        ...dates,
        search: this.validateSearch(search),
        page: this.parsePositiveInteger(
          page,
          1,
          1000000,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
        ),
      },
    );
  }

  @Post('drivers/:id/top-ups')
  topUpDriverWallet(
    @Req() req: AuthenticatedRequest,
    @Param('id') driverId: string,
    @Body() body: TopUpBody,
  ) {
    this.validateId(driverId);

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'بيانات شحن المحفظة غير صالحة',
      );
    }

    return this.operations.topUpDriverWallet(
      req.user.id,
      driverId,
      {
        amount: body.amount,
        note: body.note,
        reference: body.reference,
        idempotencyKey: body.idempotencyKey,
      },
    );
  }

  @Post('riders/:id/wallet-operations')
  executeRiderWalletOperation(
    @Req() req: AuthenticatedRequest,
    @Param('id') riderId: string,
    @Body() body: RiderWalletOperationBody,
  ) {
    this.validateId(riderId);

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'بيانات عملية محفظة الراكب غير صالحة',
      );
    }

    const allowedOperations:
      readonly RiderWalletAdminOperation[] = [
        'TOP_UP',
        'ADJUSTMENT_CREDIT',
        'ADJUSTMENT_DEBIT',
        'REFUND',
      ];

    if (
      !allowedOperations.includes(body.operation)
    ) {
      throw new BadRequestException(
        'نوع عملية محفظة الراكب غير صالح',
      );
    }

    return this.riderWalletAdmin.executeOperation(
      req.user.id,
      riderId,
      body.operation,
      {
        amount: body.amount,
        note: body.note,
        reference: body.reference,
        idempotencyKey: body.idempotencyKey,
      },
    );
  }

  @Get('audit-logs')
  listAuditLogs(
    @Req() req: AuthenticatedRequest,
    @Query('action') action?: string,
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('actorId') actorId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const dates = this.parseDateRange(
      dateFrom,
      dateTo,
    );

    if (entityId) {
      this.validateId(entityId);
    }

    if (actorId) {
      this.validateId(actorId);
    }

    return this.operations.listAuditLogs(
      req.user.id,
      {
        action,
        entityType,
        entityId,
        actorId,
        ...dates,
        page: this.parsePositiveInteger(
          page,
          1,
          1000000,
        ),
        limit: this.parsePositiveInteger(
          limit,
          20,
        ),
      },
    );
  }
}
