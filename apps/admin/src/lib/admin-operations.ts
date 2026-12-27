export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  pagination: Pagination;
}

export interface OperationsOverview {
  generatedAt: string;
  cashPayments: {
    paidCount: number;
    paidAmount: string;
    pendingCount: number;
    failedCount: number;
    completedCount: number;
    completedAmount: string;
  };
  drivers: {
    total: number;
    belowCreditLimit: number;
    creditLimit: string;
  };
  finance: {
    totalWalletBalance: string;
    totalChargedCommissions: string;
  };
  recentTransactions: WalletTransaction[];
}

export interface CashPayment {
  id: string;
  amount: string;
  method: "CASH" | "WALLET";
  status: "PENDING" | "PAID" | "FAILED";
  paidAt: string | null;
  createdAt: string;
  ride: {
    id: string;
    status: string;
    fare: string;
    commissionAmount: string;
    driverEarning: string;
    completedAt: string | null;
    rider: {
      id: string;
      fullName: string | null;
      phone: string;
    };
    driver: {
      id: string;
      userId: string;
      fullName: string | null;
      phone: string;
    } | null;
  };
}

export interface OperationsDriver {
  id: string;
  status: string;
  isOnline: boolean;
  walletBalance: string;
  outstandingCommission: string;
  reservedCommission: string;
  totalRides: number;
  createdAt: string;
  belowCreditLimit: boolean;
  creditLimit: string;
  user: {
    id: string;
    fullName: string | null;
    phone: string;
    status: string;
  };
}

export interface WalletTransaction {
  id: string;
  type: "TOP_UP" | "COMMISSION" | "ADJUSTMENT" | "REFUND";
  amount: string;
  balanceAfter: string;
  rideId: string | null;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
  driver?: {
    id: string;
    userId: string;
    fullName: string | null;
    phone: string;
  };
}

export interface CommissionLedgerEntry {
  id: string;
  rideId: string | null;
  type: string;
  amount: string;
  outstandingAfter: string;
  reservedAfter: string;
  walletBalanceAfter: string;
  note: string | null;
  createdAt: string;
}

export interface DriverRideStatement {
  id: string;
  status: string;
  fare: string;
  commissionAmount: string;
  driverEarning: string;
  completedAt: string | null;
  payment: {
    amount: string;
    method: string;
    status: string;
    paidAt: string | null;
  } | null;
}

export interface DriverStatementProfile {
  id: string;
  status: string;
  walletBalance: string;
  outstandingCommission: string;
  reservedCommission: string;
  creditLimit: string;
  belowCreditLimit: boolean;
  user: {
    id: string;
    fullName: string | null;
    phone: string;
    status: string;
  };
}

export interface DriverStatement {
  driver: DriverStatementProfile;
  walletTransactions: Paginated<WalletTransaction>;
  commissionLedger: Paginated<CommissionLedgerEntry>;
  rides: Paginated<DriverRideStatement>;
}

export type RiderWalletTransactionType =
  | "TOP_UP"
  | "RIDE_PAYMENT"
  | "ADJUSTMENT"
  | "ADJUSTMENT_CREDIT"
  | "ADJUSTMENT_DEBIT"
  | "REFUND";

export interface RiderWalletStatementProfile {
  id: string;
  fullName: string | null;
  phone: string;
  status: string;
  walletBalance: string;
  createdAt: string;
}

export interface RiderWalletRidePayment {
  amount: string;
  method: string;
  status: string;
  paidAt: string | null;
}

export interface RiderWalletRide {
  id: string;
  status: string;
  fare: string;
  paymentMethod: string;
  completedAt: string | null;
  payment: RiderWalletRidePayment | null;
}

export interface RiderWalletTransaction {
  id: string;
  type: RiderWalletTransactionType;
  amount: string;
  balanceAfter: string;
  rideId: string | null;
  note: string | null;
  reference: string | null;
  createdBy: string | null;
  createdAt: string;
  ride: RiderWalletRide | null;
}

export interface RiderWalletStatement {
  rider: RiderWalletStatementProfile;
  transactions: Paginated<RiderWalletTransaction>;
}

export interface AuditLog {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  meta: unknown;
  createdAt: string;
  actor: {
    id: string;
    fullName: string | null;
    phone: string;
    role: string;
  } | null;
}

export interface TopUpInput {
  amount: string;
  note: string;
  reference?: string;
  idempotencyKey: string;
}

export interface TopUpResult {
  success: boolean;
  driverId: string;
  walletTransactionId: string;
  amount: string;
  balanceBefore: string;
  balanceAfter: string;
  createdAt: string;
}

export interface RiderWalletOperationInput {
  operation:
    | "TOP_UP"
    | "ADJUSTMENT_CREDIT"
    | "ADJUSTMENT_DEBIT"
    | "REFUND";
  amount: string;
  note: string;
  reference?: string;
  idempotencyKey: string;
}

export interface RiderWalletOperationResult {
  success: boolean;
  riderId: string;
  transactionId: string;
  operation: RiderWalletOperationInput["operation"];
  amount: string;
  balanceBefore: string;
  balanceAfter: string;
  createdAt: string;
}

export interface ListQuery {
  page?: number;
  limit?: number;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface CashPaymentQuery extends ListQuery {
  status?: "PENDING" | "PAID" | "FAILED";
}

export interface WalletTransactionQuery extends ListQuery {
  driverId?: string;
  type?: "TOP_UP" | "COMMISSION" | "ADJUSTMENT" | "REFUND";
}

export interface RiderWalletStatementQuery {
  page?: number;
  limit?: number;
  type?: RiderWalletTransactionType;
  dateFrom?: string;
  dateTo?: string;
}

export interface AuditLogQuery {
  page?: number;
  limit?: number;
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  dateFrom?: string;
  dateTo?: string;
}

function buildQuery<T extends object>(values: T): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (
      value === undefined ||
      value === null ||
      value === ""
    ) {
      continue;
    }

    params.set(key, String(value));
  }

  const query = params.toString();
  return query ? `?${query}` : "";
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(
    `/api/admin/operations/${endpoint}`,
    {
      ...options,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(options.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...options.headers,
      },
    },
  );

  const responseText = await response.text();

  let data: unknown = null;

  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error("استجابة غير صالحة من الخادم");
    }
  }

  if (!response.ok) {
    let message = `تعذر تنفيذ الطلب (${response.status})`;

    if (
      typeof data === "object" &&
      data !== null &&
      "message" in data
    ) {
      const apiMessage = data.message;

      message = Array.isArray(apiMessage)
        ? apiMessage.map(String).join("، ")
        : String(apiMessage);
    }

    throw new Error(message);
  }

  return data as T;
}

export const adminOperationsApi = {
  getOverview(): Promise<OperationsOverview> {
    return request<OperationsOverview>("overview");
  },

  listCashPayments(
    query: CashPaymentQuery = {},
  ): Promise<Paginated<CashPayment>> {
    return request<Paginated<CashPayment>>(
      `cash-payments${buildQuery(query)}`,
    );
  },

  listDrivers(
    query: ListQuery = {},
  ): Promise<Paginated<OperationsDriver>> {
    return request<Paginated<OperationsDriver>>(
      `drivers${buildQuery(query)}`,
    );
  },

  getDriverStatement(
    driverId: string,
    query: ListQuery = {},
  ): Promise<DriverStatement> {
    return request<DriverStatement>(
      `drivers/${encodeURIComponent(driverId)}/statement${buildQuery(query)}`,
    );
  },

  listWalletTransactions(
    query: WalletTransactionQuery = {},
  ): Promise<Paginated<WalletTransaction>> {
    return request<Paginated<WalletTransaction>>(
      `wallet-transactions${buildQuery(query)}`,
    );
  },

  topUpDriverWallet(
    driverId: string,
    input: TopUpInput,
  ): Promise<TopUpResult> {
    return request<TopUpResult>(
      `drivers/${encodeURIComponent(driverId)}/top-ups`,
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },

  getRiderWalletStatement(
    riderId: string,
    query: RiderWalletStatementQuery = {},
  ): Promise<RiderWalletStatement> {
    return request<RiderWalletStatement>(
      `riders/${encodeURIComponent(riderId)}/statement${buildQuery(query)}`,
    );
  },

  executeRiderWalletOperation(
    riderId: string,
    input: RiderWalletOperationInput,
  ): Promise<RiderWalletOperationResult> {
    return request<RiderWalletOperationResult>(
      `riders/${encodeURIComponent(riderId)}/wallet-operations`,
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },

  listAuditLogs(
    query: AuditLogQuery = {},
  ): Promise<Paginated<AuditLog>> {
    return request<Paginated<AuditLog>>(
      `audit-logs${buildQuery(query)}`,
    );
  },
};
