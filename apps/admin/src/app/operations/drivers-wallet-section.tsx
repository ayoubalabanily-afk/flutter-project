
"use client";

import { useEffect, useState } from "react";
import {
  adminOperationsApi,
  type OperationsDriver,
  type Paginated,
} from "@/lib/admin-operations";
import DriverStatementSection from "./driver-statement-section";
import DriverWalletTopUpSection from "./driver-wallet-top-up-section";

const numberFormat = new Intl.NumberFormat("ar-LY");

const currencyFormat = new Intl.NumberFormat("ar-LY", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatNumber(value: number): string {
  return numberFormat.format(value);
}

function formatCurrency(value: string): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${value} د.ل`;
  }

  return `${currencyFormat.format(amount)} د.ل`;
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "short",
  }).format(date);
}

function driverStatus(status: string): string {
  const values: Record<string, string> = {
    APPROVED: "معتمد",
    PENDING: "قيد المراجعة",
    REJECTED: "مرفوض",
    SUSPENDED: "موقوف",
    ACTIVE: "نشط",
    INACTIVE: "غير نشط",
  };

  return values[status] ?? status;
}

export default function DriversWalletSection() {
  const [drivers, setDrivers] =
    useState<Paginated<OperationsDriver> | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [refreshVersion, setRefreshVersion] = useState(0);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(
    null,
  );
  const [selectedTopUpDriver, setSelectedTopUpDriver] =
    useState<OperationsDriver | null>(null);

  useEffect(() => {
    let active = true;

    adminOperationsApi
      .listDrivers({
        page,
        limit: 10,
        ...(search ? { search } : {}),
      })
      .then((result) => {
        if (!active) return;

        setDrivers(result);
        setError("");
      })
      .catch((exception: unknown) => {
        if (!active) return;

        setError(
          exception instanceof Error
            ? exception.message
            : "تعذر تحميل قائمة السائقين.",
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [page, search, refreshVersion]);

  function applySearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextSearch = searchInput.trim();

    setLoading(true);
    setError("");

    if (nextSearch === search && page === 1) {
      setRefreshVersion((current) => current + 1);
      return;
    }

    setPage(1);
    setSearch(nextSearch);
  }

  function resetSearch() {
    setLoading(true);
    setError("");
    setSearchInput("");

    if (!search && page === 1) {
      setRefreshVersion((current) => current + 1);
      return;
    }

    setSearch("");
    setPage(1);
  }

  function refreshDrivers() {
    setLoading(true);
    setError("");
    setRefreshVersion((current) => current + 1);
  }

  function changePage(nextPage: number) {
    if (
      loading ||
      nextPage < 1 ||
      nextPage > (drivers?.pagination.totalPages ?? 0)
    ) {
      return;
    }

    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  const totalPages = drivers?.pagination.totalPages ?? 0;

  return (
    <>
      <section className="drivers-wallet-panel" dir="rtl">
        <div className="drivers-panel-heading">
          <div>
            <h2>السائقون وأرصدة المحافظ</h2>
            <p>
              متابعة الرصيد الفعلي والعمولات وحالة الحد الائتماني لكل سائق.
            </p>
          </div>

          <button
            type="button"
            className="drivers-refresh-button"
            onClick={refreshDrivers}
            disabled={loading}
          >
            {loading ? "جارٍ التحديث..." : "تحديث القائمة"}
          </button>
        </div>

        <form className="drivers-search-form" onSubmit={applySearch}>
          <label className="drivers-search-field">
            <span>البحث عن سائق</span>
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="الاسم أو رقم الهاتف"
              maxLength={80}
            />
          </label>

          <div className="drivers-search-actions">
            <button
              type="submit"
              className="drivers-primary-button"
              disabled={loading}
            >
              بحث
            </button>

            <button
              type="button"
              className="drivers-secondary-button"
              onClick={resetSearch}
              disabled={loading && !search && !searchInput}
            >
              إعادة ضبط
            </button>
          </div>
        </form>

        {error && (
          <div className="drivers-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={refreshDrivers}>
              إعادة المحاولة
            </button>
          </div>
        )}

        <div className="drivers-wallet-note">
          <strong>تنبيه مالي:</strong>
          <span>
            الرصيد الفعلي هو قيمة المحفظة المعتمدة. العمولات المستحقة
            والمحجوزة معلومات توضيحية منفصلة ولا تُضاف مرة أخرى إلى الرصيد.
          </span>
        </div>

        <div className="drivers-table-wrapper">
          <table className="drivers-wallet-table">
            <thead>
              <tr>
                <th>السائق</th>
                <th>حالة الحساب</th>
                <th>الاتصال</th>
                <th>الرصيد الفعلي</th>
                <th>العمولات المستحقة</th>
                <th>العمولات المحجوزة</th>
                <th>حد الائتمان</th>
                <th>الرحلات</th>
                <th>تاريخ التسجيل</th>
                <th>كشف الحساب</th>
                <th>شحن المحفظة</th>
              </tr>
            </thead>

            <tbody>
              {loading && !drivers && (
                <tr>
                  <td colSpan={11} className="drivers-empty-cell">
                    جارٍ تحميل بيانات السائقين...
                  </td>
                </tr>
              )}

              {!loading && drivers?.items.length === 0 && (
                <tr>
                  <td colSpan={11} className="drivers-empty-cell">
                    لا توجد سجلات سائقين مطابقة للبحث.
                  </td>
                </tr>
              )}

              {drivers?.items.map((driver: OperationsDriver) => (
                <tr key={driver.id}>
                  <td>
                    <div className="drivers-person-cell">
                      <strong>
                        {driver.user.fullName || "بدون اسم"}
                      </strong>

                      <small dir="ltr">{driver.user.phone}</small>

                      <small className="drivers-id" dir="ltr">
                        {driver.id}
                      </small>
                    </div>
                  </td>

                  <td>
                    <span className="drivers-account-status">
                      {driverStatus(driver.status)}
                    </span>
                  </td>

                  <td>
                    <span
                      className={
                        driver.isOnline
                          ? "drivers-online-status online"
                          : "drivers-online-status offline"
                      }
                    >
                      {driver.isOnline ? "متصل" : "غير متصل"}
                    </span>
                  </td>

                  <td>
                    <strong
                      className={
                        Number(driver.walletBalance) < 0
                          ? "drivers-balance negative"
                          : "drivers-balance"
                      }
                    >
                      {formatCurrency(driver.walletBalance)}
                    </strong>
                  </td>

                  <td>
                    <span className="drivers-money-value">
                      {formatCurrency(driver.outstandingCommission)}
                    </span>
                  </td>

                  <td>
                    <span className="drivers-money-value">
                      {formatCurrency(driver.reservedCommission)}
                    </span>
                  </td>

                  <td>
                    <div className="drivers-credit-cell">
                      <span>{formatCurrency(driver.creditLimit)}</span>

                      {driver.belowCreditLimit && (
                        <strong className="drivers-credit-warning">
                          تجاوز الحد
                        </strong>
                      )}
                    </div>
                  </td>

                  <td>{formatNumber(driver.totalRides)}</td>

                  <td>{formatDate(driver.createdAt)}</td>

                  <td>
                    <button
                      type="button"
                      className="drivers-statement-button"
                      onClick={() => setSelectedDriverId(driver.id)}
                    >
                      عرض الكشف
                    </button>
                  </td>

                  <td>
                    <button
                      type="button"
                      className="drivers-top-up-button"
                      onClick={() => setSelectedTopUpDriver(driver)}
                    >
                      شحن المحفظة
                    </button>
                  </td>
                </tr>
              ))}

              {loading && drivers && (
                <tr>
                  <td colSpan={11} className="drivers-loading-row">
                    جارٍ تحديث القائمة...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="drivers-pagination">
          <span>
            {drivers
              ? `إجمالي السائقين: ${formatNumber(drivers.pagination.total)}`
              : " "}
          </span>

          <div className="drivers-pagination-actions">
            <button
              type="button"
              onClick={() => changePage(page - 1)}
              disabled={loading || page <= 1}
            >
              السابق
            </button>

            <span>
              صفحة {formatNumber(page)} من {formatNumber(totalPages)}
            </span>

            <button
              type="button"
              onClick={() => changePage(page + 1)}
              disabled={loading || page >= totalPages}
            >
              التالي
            </button>
          </div>
        </div>
      </section>

      {selectedDriverId && (
        <DriverStatementSection
          driverId={selectedDriverId}
          onClose={() => setSelectedDriverId(null)}
        />
      )}

      {selectedTopUpDriver && (
        <DriverWalletTopUpSection
          driver={selectedTopUpDriver}
          onClose={() => setSelectedTopUpDriver(null)}
          onSuccess={refreshDrivers}
        />
      )}

      <style jsx>{`
        .drivers-wallet-panel {
          min-width: 0;
          padding: 19px;
          border: 1px solid #e6eded;
          border-radius: 16px;
          background: #fff;
          box-shadow:
            0 1px 2px #1734480a,
            0 8px 24px #1734480f;
        }

        .drivers-panel-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 17px;
        }

        .drivers-panel-heading h2 {
          margin: 0;
          color: #0f2a3b;
          font-size: 18px;
        }

        .drivers-panel-heading p {
          margin: 5px 0 0;
          color: #84939a;
          font-size: 12px;
          line-height: 1.7;
        }

        .drivers-refresh-button,
        .drivers-primary-button,
        .drivers-secondary-button {
          min-height: 38px;
          padding: 7px 13px;
          border-radius: 9px;
          font-size: 12px;
          font-weight: 700;
          white-space: nowrap;
          cursor: pointer;
        }

        .drivers-refresh-button,
        .drivers-secondary-button {
          border: 1px solid #c9d8d7;
          background: #fff;
          color: #087f75;
        }

        .drivers-primary-button {
          border: 1px solid #087f75;
          background: #087f75;
          color: #fff;
        }

        .drivers-refresh-button:disabled,
        .drivers-primary-button:disabled,
        .drivers-secondary-button:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }

        .drivers-search-form {
          display: flex;
          align-items: flex-end;
          gap: 11px;
          flex-wrap: wrap;
          margin-bottom: 15px;
          padding: 14px;
          border: 1px solid #e8eeee;
          border-radius: 12px;
          background: #f8fbfb;
        }

        .drivers-search-field {
          display: flex;
          flex: 1 1 260px;
          min-width: 0;
          flex-direction: column;
          gap: 6px;
        }

        .drivers-search-field span {
          color: #52616a;
          font-size: 12px;
          font-weight: 700;
        }

        .drivers-search-field input {
          width: 100%;
          min-width: 0;
          height: 40px;
          padding: 7px 10px;
          border: 1px solid #dbe5e4;
          border-radius: 9px;
          outline: none;
          background: #fff;
          color: #173448;
          font-size: 12px;
        }

        .drivers-search-field input:focus {
          border-color: #0ea394;
          box-shadow: 0 0 0 3px #0ea3941a;
        }

        .drivers-search-actions {
          display: flex;
          gap: 7px;
        }

        .drivers-wallet-note {
          display: flex;
          gap: 5px;
          flex-wrap: wrap;
          margin-bottom: 14px;
          padding: 11px 13px;
          border: 1px solid #dcebe9;
          border-radius: 10px;
          background: #f3faf9;
          color: #526b69;
          font-size: 12px;
          line-height: 1.8;
        }

        .drivers-wallet-note strong {
          color: #087f75;
        }

        .drivers-table-wrapper {
          width: 100%;
          overflow-x: auto;
          border-radius: 10px;
        }

        .drivers-wallet-table {
          width: 100%;
          min-width: 1250px;
          border-collapse: collapse;
          text-align: right;
          font-size: 12px;
        }

        .drivers-wallet-table th {
          padding: 12px 9px;
          background: #f3f7f7;
          color: #5b6b76;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
        }

        .drivers-wallet-table td {
          padding: 13px 9px;
          border-top: 1px solid #e8eeee;
          color: #34495a;
          vertical-align: middle;
          white-space: nowrap;
        }

        .drivers-wallet-table tbody tr:hover td {
          background: #f8fbfb;
        }

        .drivers-person-cell {
          display: flex;
          min-width: 130px;
          flex-direction: column;
          gap: 4px;
        }

        .drivers-person-cell strong {
          color: #173448;
          font-size: 12px;
        }

        .drivers-person-cell small {
          color: #829098;
          font-size: 11px;
          text-align: right;
        }

        .drivers-person-cell .drivers-id {
          max-width: 170px;
          overflow: hidden;
          text-overflow: ellipsis;
          direction: ltr;
          text-align: right;
        }

        .drivers-account-status {
          color: #52616a;
          font-size: 11px;
        }

        .drivers-online-status {
          display: inline-block;
          padding: 4px 9px;
          border-radius: 99px;
          font-size: 11px;
        }

        .drivers-online-status.online {
          background: #dff1ef;
          color: #075e57;
        }

        .drivers-online-status.offline {
          background: #edf1f2;
          color: #65747c;
        }

        .drivers-balance {
          color: #087f75;
          font-weight: 700;
        }

        .drivers-balance.negative {
          color: #b42318;
        }

        .drivers-money-value {
          color: #52616a;
          font-weight: 600;
        }

        .drivers-credit-cell {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .drivers-credit-warning {
          width: fit-content;
          padding: 3px 7px;
          border-radius: 99px;
          background: #fde8e6;
          color: #9b1c12;
          font-size: 10px;
        }

        .drivers-statement-button {
          min-height: 34px;
          padding: 6px 12px;
          border: 1px solid #b9dfda;
          border-radius: 8px;
          background: #eaf7f5;
          color: #087f75;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
          cursor: pointer;
          transition: background 0.15s ease;
        }

        .drivers-statement-button:hover {
          background: #d8efeb;
        }

        .drivers-top-up-button {
          min-height: 34px;
          padding: 6px 12px;
          border: 1px solid #b9dfda;
          border-radius: 8px;
          background: #087f75;
          color: #fff;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
          cursor: pointer;
          transition: background 0.15s ease;
        }

        .drivers-top-up-button:hover {
          background: #066b63;
        }

        .drivers-empty-cell,
        .drivers-loading-row {
          padding: 30px 12px !important;
          color: #829098 !important;
          text-align: center;
        }

        .drivers-pagination {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          margin-top: 16px;
          color: #71808b;
          font-size: 12px;
        }

        .drivers-pagination-actions {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .drivers-pagination-actions button {
          min-height: 34px;
          padding: 6px 11px;
          border: 1px solid #dbe5e4;
          border-radius: 8px;
          background: #fff;
          color: #087f75;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }

        .drivers-pagination-actions button:disabled {
          cursor: not-allowed;
          opacity: 0.45;
        }

        .drivers-error {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 13px;
          padding: 12px 15px;
          border: 1px solid #f2c9c5;
          border-radius: 12px;
          background: #fff4f2;
          color: #9b1c12;
          font-size: 12px;
        }

        .drivers-error button {
          border: 0;
          background: transparent;
          color: #9b1c12;
          font-weight: 700;
          white-space: nowrap;
          cursor: pointer;
        }

        @media (max-width: 650px) {
          .drivers-wallet-panel {
            padding: 14px;
          }

          .drivers-panel-heading {
            align-items: flex-start;
            flex-direction: column;
          }

          .drivers-search-form {
            align-items: stretch;
          }

          .drivers-search-field {
            flex-basis: 100%;
          }

          .drivers-search-actions {
            width: 100%;
          }

          .drivers-search-actions button {
            flex: 1;
          }

          .drivers-pagination {
            align-items: flex-start;
            flex-direction: column;
          }

          .drivers-pagination-actions {
            width: 100%;
            justify-content: space-between;
          }

          .drivers-error {
            align-items: flex-start;
            flex-direction: column;
          }
        }
      `}</style>
    </>
  );
}
