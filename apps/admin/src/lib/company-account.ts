export interface CompanyAccountOverview {
  account: {
    id: string;
    name: string;
    currency: string;
    currentBalance: string;
    updatedAt: string;
  };
  totals: {
    commissionCollections: {
      amount: string;
      count: number;
    };
    expenses: {
      amount: string;
      count: number;
    };
    adjustmentCredits: string;
    adjustmentDebits: string;
    transactionCount: number;
  };
  generatedAt: string;
}

export type CompanyAccountTransactionType =
  | "COMMISSION_COLLECTION"
  | "EXPENSE"
  | "ADJUSTMENT_CREDIT"
  | "ADJUSTMENT_DEBIT";

export interface CompanyAccountTransaction {
  id: string;
  type: CompanyAccountTransactionType;
  amount: string;
  balanceAfter: string;
  reference: string | null;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
  commission: {
    ledgerId: string;
    rideId: string | null;
    driver: {
      id: string;
      fullName: string | null;
      phone: string;
    };
  } | null;
}

export interface CompanyAccountPendingCommission {
  ledgerId: string;
  rideId: string | null;
  amount: string;
  note: string | null;
  createdAt: string;
  driver: {
    id: string;
    fullName: string | null;
    phone: string;
  };
  ride: {
    id: string;
    completedAt: string | null;
    finalFare: string | null;
    paymentMethod: string;
  } | null;
  collectionStatus: "PENDING";
}

export interface CompanyAccountPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CompanyAccountPaginated<T> {
  items: T[];
  pagination: CompanyAccountPagination;
}

export interface CompanyAccountPendingCommissionsResult
  extends CompanyAccountPaginated<CompanyAccountPendingCommission> {
  totals: {
    pendingAmount: string;
    pendingCount: number;
  };
  generatedAt: string;
}

export interface CompanyAccountListQuery {
  page?: number;
  limit?: number;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface CompanyAccountTransactionQuery
  extends CompanyAccountListQuery {
  type?: CompanyAccountTransactionType;
}

export interface CompanyAccountOperationInput {
  amount: string;
  note: string;
  reference?: string;
  idempotencyKey: string;
}

export interface CompanyAccountOperationResult {
  success: boolean;
  transactionId: string;
  type: CompanyAccountTransactionType;
  amount: string;
  balanceBefore: string;
  balanceAfter: string;
  createdAt: string;
  commissionLedgerId?: string;
  rideId?: string | null;
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(
    `/api/admin/operations/company-account/${endpoint}`,
    {
      ...options,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(options.body !== undefined
          ? {
              "Content-Type": "application/json",
            }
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
      throw new Error(
        "استجابة غير صالحة من الخادم",
      );
    }
  }

  if (!response.ok) {
    let message =
      `تعذر تنفيذ الطلب (${response.status})`;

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

function buildQuery<T extends object>(
  values: T,
): string {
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

export const companyAccountApi = {
  getOverview(): Promise<CompanyAccountOverview> {
    return request<CompanyAccountOverview>(
      "overview",
    );
  },

  listTransactions(
    query: CompanyAccountTransactionQuery = {},
  ): Promise<
    CompanyAccountPaginated<CompanyAccountTransaction>
  > {
    return request<
      CompanyAccountPaginated<CompanyAccountTransaction>
    >(
      `transactions${buildQuery(query)}`,
    );
  },

  listPendingCommissions(
    query: CompanyAccountListQuery = {},
  ): Promise<CompanyAccountPendingCommissionsResult> {
    return request<CompanyAccountPendingCommissionsResult>(
      `pending-commissions${buildQuery(query)}`,
    );
  },

  createExpense(
    input: CompanyAccountOperationInput,
  ): Promise<CompanyAccountOperationResult> {
    return request<CompanyAccountOperationResult>(
      "expenses",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },

  createAdjustmentCredit(
    input: CompanyAccountOperationInput,
  ): Promise<CompanyAccountOperationResult> {
    return request<CompanyAccountOperationResult>(
      "adjustment-credits",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },

  createAdjustmentDebit(
    input: CompanyAccountOperationInput,
  ): Promise<CompanyAccountOperationResult> {
    return request<CompanyAccountOperationResult>(
      "adjustment-debits",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },

  collectCommission(
    ledgerId: string,
    input: CompanyAccountOperationInput,
  ): Promise<CompanyAccountOperationResult> {
    return request<CompanyAccountOperationResult>(
      `commission-collections/${encodeURIComponent(ledgerId)}`,
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },
};
