
"use client";

import { useEffect, useState } from "react";

type RideItem = {
  id: string;
  status: string;
  vehicleType: string;
  pickupAddress: string | null;
  dropoffAddress: string | null;
  estimatedDistanceKm: number | string | null;
  estimatedDurationMin: number | null;
  estimatedFare: number | string | null;
  finalFare: number | string | null;
  paymentMethod: string;
  requestedAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  rider: {
    id: string;
    fullName: string | null;
    phone: string;
  };
  driver: {
    id: string;
    user: {
      id: string;
      fullName: string | null;
      phone: string;
    };
  } | null;
  payment: {
    id: string;
    amount: number | string;
    method: string;
    status: string;
    paidAt: string | null;
  } | null;
};

type RideDetails = {
  id: string;
  status: string;
  vehicleType: string;
  pickupLat: number | string;
  pickupLng: number | string;
  pickupAddress: string | null;
  dropoffLat: number | string;
  dropoffLng: number | string;
  dropoffAddress: string | null;
  estimatedDistanceKm: number | string | null;
  estimatedDurationMin: number | null;
  estimatedFare: number | string | null;
  appliedPricePerKm: number | string | null;
  appliedMinimumFare: number | string | null;
  appliedCommissionPercent: number | string | null;
  actualDistanceKm: number | string | null;
  actualDurationMin: number | null;
  finalFare: number | string | null;
  commissionAmount: number | string | null;
  driverEarning: number | string | null;
  paymentMethod: string;
  cancelReason: string | null;
  requestedAt: string;
  acceptedAt: string | null;
  arrivedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  rider: {
    id: string;
    fullName: string | null;
    phone: string;
    status: string;
  };
  driver: {
    id: string;
    status: string;
    user: {
      id: string;
      fullName: string | null;
      phone: string;
      status: string;
    };
    vehicles: {
      id: string;
      make: string;
      model: string;
      year: number;
      color: string;
      plateNumber: string;
      vehicleType: string;
    }[];
  } | null;
  payment: {
    id: string;
    amount: number | string;
    method: string;
    status: string;
    paidAt: string | null;
    createdAt: string;
  } | null;
};

type RidesResponse = {
  items: RideItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

const statusLabels: Record<string, string> = {
  REQUESTED: "مطلوبة",
  ACCEPTED: "مقبولة",
  DRIVER_ARRIVED: "السائق وصل",
  IN_PROGRESS: "جارية",
  COMPLETED: "مكتملة",
  CANCELLED_BY_RIDER: "ألغيت بواسطة الراكب",
  CANCELLED_BY_DRIVER: "ألغيت بواسطة السائق",
  NO_DRIVERS_FOUND: "لم يتم العثور على سائق",
};

const vehicleLabels: Record<string, string> = {
  ECONOMY: "اقتصادية",
  COMFORT: "مريحة",
  FAMILY: "عائلية",
  WOMEN: "نسائية",
  GOODS: "نقل بضائع",
  MOTORCYCLE: "دراجة نارية",
};

const paymentStatusLabels: Record<string, string> = {
  PENDING: "قيد الانتظار",
  PAID: "مدفوع",
  FAILED: "فشل الدفع",
};

const paymentMethodLabels: Record<string, string> = {
  CASH: "نقداً",
  WALLET: "المحفظة",
};

function formatNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";

  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return new Intl.NumberFormat("ar-LY", {
    maximumFractionDigits: 2,
  }).format(number);
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "حدث خطأ أثناء تحميل البيانات";
}

async function readResponse(response: Response) {
  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "message" in data
        ? String(data.message)
        : "تعذر تنفيذ الطلب";

    throw new Error(message);
  }

  return data;
}

async function fetchRides(
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<RidesResponse> {
  const response = await fetch(
    `/api/admin/rides?${params.toString()}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal,
      headers: {
        Accept: "application/json",
      },
    },
  );

  const data = await readResponse(response);

  if (
    typeof data !== "object" ||
    data === null ||
    !("items" in data) ||
    !Array.isArray(data.items) ||
    !("pagination" in data)
  ) {
    throw new Error("استجابة الرحلات غير صحيحة");
  }

  return data as RidesResponse;
}

async function fetchRideDetails(rideId: string) {
  const response = await fetch(
    `/api/admin/rides/${encodeURIComponent(rideId)}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
      },
    },
  );

  const data = await readResponse(response);

  if (
    typeof data !== "object" ||
    data === null ||
    !("id" in data) ||
    !("requestedAt" in data)
  ) {
    throw new Error("بيانات تفاصيل الرحلة غير صحيحة");
  }

  return data as RideDetails;
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, { bg: string; color: string }> = {
    REQUESTED: { bg: "#fff4d8", color: "#946200" },
    ACCEPTED: { bg: "#e7f0ff", color: "#2459a6" },
    DRIVER_ARRIVED: { bg: "#e7f0ff", color: "#2459a6" },
    IN_PROGRESS: { bg: "#e5f5f2", color: "#087f75" },
    COMPLETED: { bg: "#e2f6ed", color: "#16794c" },
    CANCELLED_BY_RIDER: { bg: "#fde9e8", color: "#b42318" },
    CANCELLED_BY_DRIVER: { bg: "#fde9e8", color: "#b42318" },
    NO_DRIVERS_FOUND: { bg: "#eeeeef", color: "#555555" },
    PAID: { bg: "#e2f6ed", color: "#16794c" },
    PENDING: { bg: "#fff4d8", color: "#946200" },
    FAILED: { bg: "#fde9e8", color: "#b42318" },
  };

  const style = colors[status] ?? {
    bg: "#eeeeef",
    color: "#555555",
  };

  return (
    <span
      style={{
        display: "inline-block",
        padding: "6px 11px",
        borderRadius: 20,
        background: style.bg,
        color: style.color,
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {statusLabels[status] ??
        paymentStatusLabels[status] ??
        status}
    </span>
  );
}

function DetailItem({
  label,
  value,
  direction,
}: {
  label: string;
  value: string;
  direction?: "ltr" | "rtl";
}) {
  return (
    <div
      style={{
        background: "#f7f9fa",
        borderRadius: 9,
        padding: 12,
        minWidth: 0,
      }}
    >
      <div
        style={{
          color: "#71808b",
          fontSize: 11,
          marginBottom: 7,
        }}
      >
        {label}
      </div>
      <div
        dir={direction ?? "auto"}
        style={{
          fontSize: 13,
          fontWeight: 700,
          overflowWrap: "anywhere",
          lineHeight: 1.8,
        }}
      >
        {value || "—"}
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  minWidth: 0,
  padding: "11px 13px",
  border: "1px solid #dce4e8",
  borderRadius: 9,
  background: "#fff",
  color: "#173448",
  fontSize: 13,
  outline: "none",
};

const buttonStyle: React.CSSProperties = {
  padding: "10px 15px",
  border: "1px solid #dce4e8",
  borderRadius: 9,
  background: "#fff",
  color: "#173448",
  fontSize: 13,
  fontWeight: 700,
  cursor: "pointer",
};

const tableCellStyle: React.CSSProperties = {
  padding: 13,
  borderBottom: "1px solid #edf0f2",
  fontSize: 13,
  verticalAlign: "middle",
};

const detailGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
  gap: 10,
};

export default function RidesPage() {
  const [rides, setRides] = useState<RideItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [vehicleType, setVehicleType] = useState("ALL");
  const [paymentStatus, setPaymentStatus] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });

  const [selected, setSelected] = useState<RideDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "20");

    if (appliedSearch.trim()) {
      params.set("search", appliedSearch.trim());
    }

    if (status !== "ALL") params.set("status", status);
    if (vehicleType !== "ALL") params.set("vehicleType", vehicleType);
    if (paymentStatus !== "ALL") {
      params.set("paymentStatus", paymentStatus);
    }
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);

    setLoading(true);
    setError("");

    fetchRides(params, controller.signal)
      .then((result) => {
        setRides(result.items);
        setPagination(result.pagination);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [
    page,
    appliedSearch,
    status,
    vehicleType,
    paymentStatus,
    dateFrom,
    dateTo,
    reloadKey,
  ]);

  const openDetails = async (rideId: string) => {
    setSelected(null);
    setDetailsError("");
    setDetailsLoading(true);

    try {
      const result = await fetchRideDetails(rideId);
      setSelected(result);
    } catch (err: unknown) {
      setDetailsError(getErrorMessage(err));
    } finally {
      setDetailsLoading(false);
    }
  };

  const closeDetails = () => {
    setSelected(null);
    setDetailsError("");
    setDetailsLoading(false);
  };

  const resetFilters = () => {
    setSearch("");
    setAppliedSearch("");
    setStatus("ALL");
    setVehicleType("ALL");
    setPaymentStatus("ALL");
    setDateFrom("");
    setDateTo("");
    setPage(1);
    setLoading(true);
    setError("");
    setReloadKey((current) => current + 1);
  };

  return (
    <main
      dir="rtl"
      style={{
        minHeight: "100vh",
        padding: "24px",
        background: "#f4f7f8",
        color: "#173448",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1500, margin: "0 auto" }}>
        <header style={{ marginBottom: 24 }}>
          <div
            style={{
              color: "#55a99f",
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: 1,
              marginBottom: 9,
            }}
          >
            MISHWAR ADMINISTRATION
          </div>

          <h1 style={{ fontSize: 25, margin: "0 0 9px" }}>
            إدارة الرحلات
          </h1>

          <p
            style={{
              margin: 0,
              color: "#71808b",
              fontSize: 13,
              lineHeight: 1.8,
            }}
          >
            متابعة الرحلات والبحث في سجلها والاطلاع على تفاصيلها.
          </p>
        </header>

        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div style={summaryCardStyle}>
            <div style={summaryLabelStyle}>إجمالي نتائج البحث</div>
            <div style={summaryValueStyle}>
              {formatNumber(pagination.total)}
            </div>
          </div>

          <div style={summaryCardStyle}>
            <div style={summaryLabelStyle}>الصفحة الحالية</div>
            <div style={summaryValueStyle}>
              {formatNumber(page)}
            </div>
          </div>

          <div style={summaryCardStyle}>
            <div style={summaryLabelStyle}>عدد الصفحات</div>
            <div style={summaryValueStyle}>
              {formatNumber(pagination.totalPages)}
            </div>
          </div>
        </section>

        <section
          style={{
            background: "#fff",
            border: "1px solid #e8edf1",
            borderRadius: 14,
            padding: 20,
            marginBottom: 18,
          }}
        >
          <h2 style={{ fontSize: 16, margin: "0 0 16px" }}>
            البحث والتصفية
          </h2>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setAppliedSearch(search.trim());
            }}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: 12,
              alignItems: "end",
            }}
          >
            <label style={fieldLabelStyle}>
              البحث
              <input
                value={search}
                maxLength={120}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="رقم الرحلة أو اسم أو هاتف"
                style={inputStyle}
              />
            </label>

            <label style={fieldLabelStyle}>
              حالة الرحلة
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
                style={inputStyle}
              >
                <option value="ALL">كل الحالات</option>
                <option value="REQUESTED">مطلوبة</option>
                <option value="ACCEPTED">مقبولة</option>
                <option value="DRIVER_ARRIVED">السائق وصل</option>
                <option value="IN_PROGRESS">جارية</option>
                <option value="COMPLETED">مكتملة</option>
                <option value="CANCELLED_BY_RIDER">ألغيت بواسطة الراكب</option>
                <option value="CANCELLED_BY_DRIVER">ألغيت بواسطة السائق</option>
                <option value="NO_DRIVERS_FOUND">لم يتم العثور على سائق</option>
              </select>
            </label>

            <label style={fieldLabelStyle}>
              نوع المركبة
              <select
                value={vehicleType}
                onChange={(event) => {
                  setVehicleType(event.target.value);
                  setPage(1);
                }}
                style={inputStyle}
              >
                <option value="ALL">كل الأنواع</option>
                <option value="ECONOMY">اقتصادية</option>
                <option value="COMFORT">مريحة</option>
                <option value="FAMILY">عائلية</option>
                <option value="WOMEN">نسائية</option>
                <option value="GOODS">نقل بضائع</option>
                <option value="MOTORCYCLE">دراجة نارية</option>
              </select>
            </label>

            <label style={fieldLabelStyle}>
              حالة الدفع
              <select
                value={paymentStatus}
                onChange={(event) => {
                  setPaymentStatus(event.target.value);
                  setPage(1);
                }}
                style={inputStyle}
              >
                <option value="ALL">كل الحالات</option>
                <option value="PENDING">قيد الانتظار</option>
                <option value="PAID">مدفوع</option>
                <option value="FAILED">فشل الدفع</option>
              </select>
            </label>

            <label style={fieldLabelStyle}>
              من تاريخ
              <input
                type="date"
                value={dateFrom}
                onChange={(event) => {
                  setDateFrom(event.target.value);
                  setPage(1);
                }}
                style={inputStyle}
              />
            </label>

            <label style={fieldLabelStyle}>
              إلى تاريخ
              <input
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(event) => {
                  setDateTo(event.target.value);
                  setPage(1);
                }}
                style={inputStyle}
              />
            </label>

            <div
              style={{
                display: "flex",
                gap: 8,
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <button
                type="submit"
                style={{
                  ...buttonStyle,
                  background: "#173448",
                  color: "#fff",
                  borderColor: "#173448",
                }}
              >
                بحث
              </button>

              <button
                type="button"
                onClick={resetFilters}
                style={buttonStyle}
              >
                إعادة ضبط
              </button>
            </div>
          </form>
        </section>

        <section
          style={{
            background: "#fff",
            border: "1px solid #e8edf1",
            borderRadius: 14,
            padding: 20,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 17,
            }}
          >
            <h2 style={{ fontSize: 17, margin: 0 }}>
              سجل الرحلات
            </h2>

            <button
              type="button"
              onClick={() => setReloadKey((current) => current + 1)}
              disabled={loading}
              style={{
                ...buttonStyle,
                opacity: loading ? 0.6 : 1,
              }}
            >
              {loading ? "جارٍ التحديث..." : "تحديث البيانات"}
            </button>
          </div>

          {loading && (
            <div style={messageStyle}>
              جارٍ تحميل الرحلات...
            </div>
          )}

          {!loading && error && (
            <div role="alert" style={errorStyle}>
              <div>{error}</div>
              <button
                type="button"
                onClick={() => setReloadKey((current) => current + 1)}
                style={{ ...buttonStyle, marginTop: 12 }}
              >
                إعادة المحاولة
              </button>
            </div>
          )}

          {!loading && !error && rides.length === 0 && (
            <div style={messageStyle}>
              لا توجد رحلات تطابق معايير البحث.
            </div>
          )}

          {!loading && !error && rides.length > 0 && (
            <>
              <div style={{ overflowX: "auto" }}>
                <table
                  style={{
                    width: "100%",
                    minWidth: 1050,
                    borderCollapse: "collapse",
                    textAlign: "right",
                  }}
                >
                  <thead>
                    <tr style={{ background: "#f7f9fa" }}>
                      {[
                        "رقم الرحلة",
                        "الراكب",
                        "السائق",
                        "نقطة الانطلاق",
                        "الوجهة",
                        "نوع المركبة",
                        "الحالة",
                        "الأجرة التقديرية",
                        "تاريخ الطلب",
                        "التفاصيل",
                      ].map((heading) => (
                        <th
                          key={heading}
                          style={{
                            padding: 13,
                            color: "#71808b",
                            fontSize: 12,
                            fontWeight: 700,
                            borderBottom: "1px solid #e8edf1",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {rides.map((ride) => (
                      <tr key={ride.id}>
                        <td
                          dir="ltr"
                          style={{
                            ...tableCellStyle,
                            maxWidth: 130,
                            overflowWrap: "anywhere",
                          }}
                        >
                          {ride.id}
                        </td>

                        <td style={tableCellStyle}>
                          <strong>
                            {ride.rider?.fullName || "بدون اسم"}
                          </strong>
                          <div dir="ltr" style={mutedTextStyle}>
                            {ride.rider?.phone || "—"}
                          </div>
                        </td>

                        <td style={tableCellStyle}>
                          {ride.driver ? (
                            <>
                              <strong>
                                {ride.driver.user?.fullName || "بدون اسم"}
                              </strong>
                              <div dir="ltr" style={mutedTextStyle}>
                                {ride.driver.user?.phone || "—"}
                              </div>
                            </>
                          ) : (
                            "لم يُعيّن"
                          )}
                        </td>

                        <td style={tableCellStyle}>
                          {ride.pickupAddress || "—"}
                        </td>

                        <td style={tableCellStyle}>
                          {ride.dropoffAddress || "—"}
                        </td>

                        <td style={tableCellStyle}>
                          {vehicleLabels[ride.vehicleType] ?? ride.vehicleType}
                        </td>

                        <td style={tableCellStyle}>
                          <StatusBadge status={ride.status} />
                        </td>

                        <td style={tableCellStyle}>
                          {formatNumber(ride.estimatedFare)} د.ل
                        </td>

                        <td style={tableCellStyle}>
                          {formatDate(ride.requestedAt)}
                        </td>

                        <td style={tableCellStyle}>
                          <button
                            type="button"
                            onClick={() => void openDetails(ride.id)}
                            style={{
                              ...buttonStyle,
                              color: "#087f75",
                            }}
                          >
                            عرض التفاصيل
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  marginTop: 20,
                }}
              >
                <span style={{ color: "#71808b", fontSize: 12 }}>
                  عرض {formatNumber(rides.length)} من أصل{" "}
                  {formatNumber(pagination.total)} رحلة
                </span>

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    style={{
                      ...buttonStyle,
                      opacity: page <= 1 ? 0.45 : 1,
                    }}
                  >
                    السابق
                  </button>

                  <span
                    style={{
                      padding: "10px 12px",
                      color: "#71808b",
                      fontSize: 12,
                    }}
                  >
                    {formatNumber(page)} / {formatNumber(pagination.totalPages)}
                  </span>

                  <button
                    type="button"
                    disabled={
                      page >= pagination.totalPages ||
                      pagination.totalPages === 0 ||
                      loading
                    }
                    onClick={() =>
                      setPage((current) =>
                        Math.min(pagination.totalPages, current + 1),
                      )
                    }
                    style={{
                      ...buttonStyle,
                      opacity:
                        page >= pagination.totalPages ||
                        pagination.totalPages === 0
                          ? 0.45
                          : 1,
                    }}
                  >
                    التالي
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {(detailsLoading || detailsError || selected) && (
        <div
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDetails();
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            background: "rgba(13, 31, 43, 0.58)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            overflowY: "auto",
          }}
        >
          <section
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-label="تفاصيل الرحلة"
            style={{
              width: "100%",
              maxWidth: 780,
              maxHeight: "90vh",
              overflowY: "auto",
              background: "#fff",
              borderRadius: 16,
              padding: 22,
              boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
              color: "#173448",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                marginBottom: 20,
              }}
            >
              <h2 style={{ fontSize: 19, margin: 0 }}>
                تفاصيل الرحلة
              </h2>

              <button
                type="button"
                onClick={closeDetails}
                style={buttonStyle}
              >
                إغلاق
              </button>
            </div>

            {detailsLoading && (
              <div style={messageStyle}>
                جارٍ تحميل تفاصيل الرحلة...
              </div>
            )}

            {detailsError && (
              <div role="alert" style={errorStyle}>
                {detailsError}
                <button
                  type="button"
                  onClick={closeDetails}
                  style={{ ...buttonStyle, marginTop: 12 }}
                >
                  إغلاق
                </button>
              </div>
            )}

            {selected && (
              <>
                <div
                  style={{
                    background: "#f7f9fa",
                    borderRadius: 12,
                    padding: 16,
                    marginBottom: 18,
                  }}
                >
                  <div
                    dir="ltr"
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      overflowWrap: "anywhere",
                      marginBottom: 12,
                    }}
                  >
                    {selected.id}
                  </div>

                  <StatusBadge status={selected.status} />

                  <div style={{ ...mutedTextStyle, marginTop: 10 }}>
                    تاريخ الطلب: {formatDate(selected.requestedAt)}
                  </div>
                </div>

                <h3 style={sectionHeadingStyle}>بيانات الرحلة</h3>

                <div style={detailGridStyle}>
                  <DetailItem
                    label="نوع المركبة"
                    value={vehicleLabels[selected.vehicleType] ?? selected.vehicleType}
                  />
                  <DetailItem
                    label="المسافة التقديرية"
                    value={`${formatNumber(selected.estimatedDistanceKm)} كم`}
                  />
                  <DetailItem
                    label="المدة التقديرية"
                    value={
                      selected.estimatedDurationMin === null
                        ? "—"
                        : `${formatNumber(selected.estimatedDurationMin)} دقيقة`
                    }
                  />
                  <DetailItem
                    label="المسافة الفعلية"
                    value={
                      selected.actualDistanceKm === null
                        ? "—"
                        : `${formatNumber(selected.actualDistanceKm)} كم`
                    }
                  />
                  <DetailItem
                    label="المدة الفعلية"
                    value={
                      selected.actualDurationMin === null
                        ? "—"
                        : `${formatNumber(selected.actualDurationMin)} دقيقة`
                    }
                  />
                </div>

                <h3 style={sectionHeadingStyle}>مسار الرحلة</h3>

                <div style={detailGridStyle}>
                  <DetailItem
                    label="نقطة الانطلاق"
                    value={selected.pickupAddress || "—"}
                  />
                  <DetailItem
                    label="الوجهة"
                    value={selected.dropoffAddress || "—"}
                  />
                  <DetailItem
                    label="إحداثيات الانطلاق"
                    value={`${formatNumber(selected.pickupLat)}, ${formatNumber(selected.pickupLng)}`}
                    direction="ltr"
                  />
                  <DetailItem
                    label="إحداثيات الوصول"
                    value={`${formatNumber(selected.dropoffLat)}, ${formatNumber(selected.dropoffLng)}`}
                    direction="ltr"
                  />
                </div>

                <h3 style={sectionHeadingStyle}>الراكب والسائق</h3>

                <div style={detailGridStyle}>
                  <DetailItem
                    label="اسم الراكب"
                    value={selected.rider?.fullName || "بدون اسم"}
                  />
                  <DetailItem
                    label="هاتف الراكب"
                    value={selected.rider?.phone || "—"}
                    direction="ltr"
                  />
                  <DetailItem
                    label="حالة حساب الراكب"
                    value={selected.rider?.status || "—"}
                  />

                  <DetailItem
                    label="اسم السائق"
                    value={selected.driver?.user?.fullName || "لم يُعيّن"}
                  />
                  <DetailItem
                    label="هاتف السائق"
                    value={selected.driver?.user?.phone || "—"}
                    direction="ltr"
                  />
                  <DetailItem
                    label="حالة السائق"
                    value={selected.driver?.status || "—"}
                  />
                </div>

                {selected.driver && (
                  <>
                    <h3 style={sectionHeadingStyle}>مركبات السائق النشطة</h3>

                    {selected.driver.vehicles.length === 0 ? (
                      <p style={mutedTextStyle}>
                        لا توجد مركبات نشطة مرتبطة بالسائق.
                      </p>
                    ) : (
                      <div style={{ display: "grid", gap: 10 }}>
                        {selected.driver.vehicles.map((vehicle) => (
                          <div
                            key={vehicle.id}
                            style={{
                              border: "1px solid #e8edf1",
                              borderRadius: 10,
                              padding: 13,
                              fontSize: 13,
                              lineHeight: 1.9,
                            }}
                          >
                            <strong>
                              {vehicle.make} {vehicle.model} - {vehicle.year}
                            </strong>
                            <div>اللون: {vehicle.color || "—"}</div>
                            <div>رقم اللوحة: {vehicle.plateNumber || "—"}</div>
                            <div>
                              نوع المركبة: {vehicleLabels[vehicle.vehicleType] ?? vehicle.vehicleType}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <h3 style={sectionHeadingStyle}>تفاصيل التسعير</h3>

                <div style={detailGridStyle}>
                  <DetailItem
                    label="الأجرة التقديرية المعتمدة"
                    value={`${formatNumber(selected.estimatedFare)} د.ل`}
                  />
                  <DetailItem
                    label="السعر لكل كيلومتر وقت الطلب"
                    value={
                      selected.appliedPricePerKm === null
                        ? "—"
                        : `${formatNumber(selected.appliedPricePerKm)} د.ل`
                    }
                  />
                  <DetailItem
                    label="الحد الأدنى وقت الطلب"
                    value={
                      selected.appliedMinimumFare === null
                        ? "—"
                        : `${formatNumber(selected.appliedMinimumFare)} د.ل`
                    }
                  />
                  <DetailItem
                    label="نسبة العمولة وقت الطلب"
                    value={
                      selected.appliedCommissionPercent === null
                        ? "—"
                        : `${formatNumber(selected.appliedCommissionPercent)}٪`
                    }
                  />
                  <DetailItem
                    label="الأجرة النهائية المسجلة"
                    value={
                      selected.finalFare === null
                        ? "—"
                        : `${formatNumber(selected.finalFare)} د.ل`
                    }
                  />
                  <DetailItem
                    label="عمولة المنصة المسجلة"
                    value={
                      selected.commissionAmount === null
                        ? "—"
                        : `${formatNumber(selected.commissionAmount)} د.ل`
                    }
                  />
                  <DetailItem
                    label="مستحق السائق المسجل"
                    value={
                      selected.driverEarning === null
                        ? "—"
                        : `${formatNumber(selected.driverEarning)} د.ل`
                    }
                  />
                </div>

                <h3 style={sectionHeadingStyle}>الدفع</h3>

                <div style={detailGridStyle}>
                  <DetailItem
                    label="طريقة الدفع"
                    value={paymentMethodLabels[selected.paymentMethod] ?? selected.paymentMethod}
                  />
                  <DetailItem
                    label="حالة الدفع"
                    value={
                      selected.payment
                        ? paymentStatusLabels[selected.payment.status] ?? selected.payment.status
                        : "لا يوجد سجل دفع"
                    }
                  />
                  <DetailItem
                    label="مبلغ الدفع المسجل"
                    value={
                      selected.payment
                        ? `${formatNumber(selected.payment.amount)} د.ل`
                        : "—"
                    }
                  />
                  <DetailItem
                    label="تاريخ الدفع"
                    value={formatDate(selected.payment?.paidAt)}
                  />
                </div>

                <h3 style={sectionHeadingStyle}>التوقيتات</h3>

                <div style={detailGridStyle}>
                  <DetailItem label="وقت الطلب" value={formatDate(selected.requestedAt)} />
                  <DetailItem label="وقت قبول السائق" value={formatDate(selected.acceptedAt)} />
                  <DetailItem label="وقت وصول السائق" value={formatDate(selected.arrivedAt)} />
                  <DetailItem label="وقت بدء الرحلة" value={formatDate(selected.startedAt)} />
                  <DetailItem label="وقت إكمال الرحلة" value={formatDate(selected.completedAt)} />
                  <DetailItem label="وقت الإلغاء" value={formatDate(selected.cancelledAt)} />
                </div>

                {selected.cancelReason && (
                  <>
                    <h3 style={sectionHeadingStyle}>سبب الإلغاء</h3>
                    <div
                      style={{
                        background: "#fff4f2",
                        color: "#a52a22",
                        borderRadius: 9,
                        padding: 13,
                        fontSize: 13,
                        lineHeight: 1.8,
                      }}
                    >
                      {selected.cancelReason}
                    </div>
                  </>
                )}

                <div
                  style={{
                    marginTop: 22,
                    padding: 13,
                    borderRadius: 9,
                    background: "#eef8f6",
                    color: "#087f75",
                    fontSize: 12,
                    lineHeight: 1.8,
                  }}
                >
                  هذه الصفحة مخصصة للعرض والمراجعة فقط. لا تتوفر فيها
                  عمليات تغيير حالة الرحلة أو تعديل الأسعار أو تنفيذ
                  عمليات مالية.
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

const summaryCardStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e8edf1",
  borderRadius: 12,
  padding: 17,
};

const summaryLabelStyle: React.CSSProperties = {
  color: "#71808b",
  fontSize: 12,
  marginBottom: 10,
};

const summaryValueStyle: React.CSSProperties = {
  color: "#173448",
  fontSize: 23,
  fontWeight: 800,
};

const fieldLabelStyle: React.CSSProperties = {
  display: "grid",
  gap: 8,
  color: "#526675",
  fontSize: 12,
  fontWeight: 700,
};

const messageStyle: React.CSSProperties = {
  padding: 35,
  textAlign: "center",
  color: "#71808b",
  fontSize: 13,
  lineHeight: 1.9,
};

const errorStyle: React.CSSProperties = {
  padding: 18,
  borderRadius: 10,
  background: "#fff0ef",
  color: "#a52a22",
  fontSize: 13,
  lineHeight: 1.8,
};

const mutedTextStyle: React.CSSProperties = {
  color: "#71808b",
  fontSize: 11,
  marginTop: 6,
};

const sectionHeadingStyle: React.CSSProperties = {
  fontSize: 15,
  margin: "24px 0 13px",
  paddingBottom: 9,
  borderBottom: "1px solid #edf0f2",
};
