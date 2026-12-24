"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import DocumentPreview from "../applications/document-preview";

interface VehicleChangeRequest {
  id: string;
  driverId: string;
  make: string;
  model: string;
  year: number;
  color: string;
  plateNumber: string;
  vehicleType: string;
  status: string;
  submittedAt: string;
  rejectionReason: string | null;
  driver: {
    id: string;
    user: {
      id: string;
      fullName: string | null;
      phone: string;
    };
  };
  documents: Array<{
    id: string;
    type: string;
    fileKey: string;
    status: string;
    note: string | null;
    reviewedBy: string | null;
    reviewedAt: string | null;
    createdAt: string;
  }>;
  approvedVehicle: {
    id: string;
    make: string;
    model: string;
    year: number;
    color: string;
    plateNumber: string;
    vehicleType: string;
  } | null;
}

type FilterStatus = "ALL" | "PENDING" | "APPROVED" | "REJECTED";
type ReviewStatus = "APPROVED" | "REJECTED";
type DecisionStatus = "APPROVED" | "REJECTED";

const REQUIRED_DOCUMENT_TYPES = [
  "DRIVER_LICENSE",
  "NATIONAL_ID",
  "VEHICLE_REGISTRATION",
  "VEHICLE_INSURANCE",
  "VEHICLE_PHOTO_EXTERIOR",
  "VEHICLE_PHOTO_INTERIOR",
];

const statusLabels: Record<string, string> = {
  PENDING: "قيد المراجعة",
  APPROVED: "مقبول",
  REJECTED: "مرفوض",
};

const documentLabels: Record<string, string> = {
  DRIVER_LICENSE: "رخصة القيادة",
  NATIONAL_ID: "الرقم الوطني",
  VEHICLE_REGISTRATION: "رخصة المركبة",
  VEHICLE_INSURANCE: "تأمين المركبة",
  VEHICLE_PHOTO_EXTERIOR: "صورة المركبة الخارجية",
  VEHICLE_PHOTO_INTERIOR: "صورة المركبة الداخلية",
  OWNERSHIP_CONTRACT: "عقد الملكية",
};

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "حدث خطأ أثناء تنفيذ العملية";
}

async function fetchVehicleChangeRequests(): Promise<
  VehicleChangeRequest[]
> {
  const response = await fetch("/api/admin/vehicle-change-requests", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "message" in data
        ? String(data.message)
        : "تعذر تحميل طلبات تغيير المركبات";

    throw new Error(message);
  }

  if (!Array.isArray(data)) {
    throw new Error("استجابة طلبات تغيير المركبات غير صحيحة");
  }

  return data as VehicleChangeRequest[];
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, { background: string; color: string }> = {
    PENDING: {
      background: "#fff4d8",
      color: "#946200",
    },
    APPROVED: {
      background: "#e2f6ed",
      color: "#16794c",
    },
    REJECTED: {
      background: "#fde9e8",
      color: "#b42318",
    },
  };

  const style = colors[status] ?? colors.PENDING;

  return (
    <span
      style={{
        display: "inline-block",
        padding: "6px 11px",
        borderRadius: 20,
        background: style.background,
        color: style.color,
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {statusLabels[status] ?? status}
    </span>
  );
}

export default function VehicleChangeRequestsPage() {
  const [requests, setRequests] = useState<VehicleChangeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<FilterStatus>("ALL");
  const [search, setSearch] = useState("");
  const [selected, setSelected] =
    useState<VehicleChangeRequest | null>(null);

  const [reviewBusyDocumentId, setReviewBusyDocumentId] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewSuccess, setReviewSuccess] = useState("");
  const [rejectingDocumentId, setRejectingDocumentId] = useState("");
  const [rejectionNote, setRejectionNote] = useState("");

  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionError, setDecisionError] = useState("");
  const [decisionSuccess, setDecisionSuccess] = useState("");
  const [decisionRejecting, setDecisionRejecting] = useState(false);
  const [decisionRejectionReason, setDecisionRejectionReason] =
    useState("");

  useEffect(() => {
    let active = true;

    fetchVehicleChangeRequests()
      .then((data) => {
        if (!active) return;
        setRequests(data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await fetchVehicleChangeRequests();
      setRequests(data);

      setSelected((current) => {
        if (!current) return null;
        return data.find((item) => item.id === current.id) ?? null;
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const counts = useMemo(
    () => ({
      total: requests.length,
      pending: requests.filter((item) => item.status === "PENDING").length,
      approved: requests.filter((item) => item.status === "APPROVED").length,
      rejected: requests.filter((item) => item.status === "REJECTED").length,
    }),
    [requests],
  );

  const filteredRequests = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return requests.filter((item) => {
      const matchesStatus = filter === "ALL" || item.status === filter;

      const name = item.driver?.user?.fullName ?? "";
      const phone = item.driver?.user?.phone ?? "";
      const plate = item.plateNumber ?? "";

      const matchesSearch =
        !normalizedSearch ||
        name.toLowerCase().includes(normalizedSearch) ||
        phone.toLowerCase().includes(normalizedSearch) ||
        plate.toLowerCase().includes(normalizedSearch);

      return matchesStatus && matchesSearch;
    });
  }, [requests, filter, search]);

  const updateDocumentStatus = useCallback(
    (
      requestId: string,
      documentId: string,
      status: ReviewStatus,
      note?: string,
    ) => {
      const updateRequest = (
        request: VehicleChangeRequest,
      ): VehicleChangeRequest => {
        if (request.id !== requestId) return request;

        return {
          ...request,
          documents: request.documents.map((document) =>
            document.id === documentId
              ? {
                  ...document,
                  status,
                  note: note ?? document.note,
                  reviewedAt: new Date().toISOString(),
                }
              : document,
          ),
        };
      };

      setRequests((current) => current.map(updateRequest));

      setSelected((current) =>
        current ? updateRequest(current) : current,
      );
    },
    [],
  );

  const submitDocumentReview = useCallback(
    async (
      documentId: string,
      status: ReviewStatus,
      note?: string,
    ) => {
      if (!selected) return;

      setReviewBusyDocumentId(documentId);
      setReviewError("");
      setReviewSuccess("");
      setDecisionError("");
      setDecisionSuccess("");

      try {
        const response = await fetch(
          `/api/admin/driver-applications/${encodeURIComponent(documentId)}/review`,
          {
            method: "PATCH",
            credentials: "same-origin",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              status,
              ...(note !== undefined ? { note } : {}),
            }),
            cache: "no-store",
          },
        );

        const data: unknown = await response.json().catch(() => null);

        if (!response.ok) {
          const message =
            typeof data === "object" &&
            data !== null &&
            "message" in data
              ? String(data.message)
              : "تعذرت مراجعة المستند";

          throw new Error(message);
        }

        updateDocumentStatus(selected.id, documentId, status, note);

        setRejectingDocumentId("");
        setRejectionNote("");

        setReviewSuccess(
          status === "APPROVED"
            ? "تم اعتماد المستند بنجاح."
            : "تم رفض المستند وتسجيل السبب.",
        );
      } catch (err) {
        setReviewError(getErrorMessage(err));
      } finally {
        setReviewBusyDocumentId("");
      }
    },
    [selected, updateDocumentStatus],
  );

  const requiredDocuments = selected
    ? REQUIRED_DOCUMENT_TYPES.map((type) => ({
        type,
        document: selected.documents.find((item) => item.type === type),
      }))
    : [];

  const pendingRequiredDocuments = requiredDocuments.filter(
    (item) => !item.document || item.document.status === "PENDING",
  );

  const unapprovedRequiredDocuments = requiredDocuments.filter(
    (item) => !item.document || item.document.status !== "APPROVED",
  );

  const canMakeFinalDecision =
    Boolean(selected) &&
    selected?.status === "PENDING" &&
    pendingRequiredDocuments.length === 0 &&
    !decisionBusy &&
    !reviewBusyDocumentId;

  const canApprove =
    canMakeFinalDecision &&
    unapprovedRequiredDocuments.length === 0;

  const submitFinalDecision = async (status: DecisionStatus) => {
    if (!selected || !canMakeFinalDecision) return;

    const reason = decisionRejectionReason.trim();

    if (status === "REJECTED" && !reason) {
      setDecisionError("يجب كتابة سبب رفض طلب تغيير المركبة.");
      return;
    }

    if (
      status === "APPROVED" &&
      unapprovedRequiredDocuments.length > 0
    ) {
      setDecisionError(
        "لا يمكن قبول الطلب قبل اعتماد جميع المستندات المطلوبة.",
      );
      return;
    }

    const confirmed = window.confirm(
      status === "APPROVED"
        ? "هل أنت متأكد من اعتماد تغيير مركبة هذا السائق؟"
        : "هل أنت متأكد من رفض طلب تغيير المركبة؟",
    );

    if (!confirmed) return;

    setDecisionBusy(true);
    setDecisionError("");
    setDecisionSuccess("");

    try {
      const response = await fetch(
        `/api/admin/vehicle-change-requests/${encodeURIComponent(selected.id)}/decision`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status,
            ...(status === "REJECTED"
              ? { rejectionReason: reason }
              : {}),
          }),
          cache: "no-store",
        },
      );

      const data: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          typeof data === "object" &&
          data !== null &&
          "message" in data
            ? String(data.message)
            : "تعذر تنفيذ القرار النهائي";

        throw new Error(message);
      }

      const updatedRequest: VehicleChangeRequest = {
        ...selected,
        status,
        rejectionReason: status === "REJECTED" ? reason : null,
      };

      setRequests((current) =>
        current.map((item) =>
          item.id === selected.id ? updatedRequest : item,
        ),
      );

      setSelected(updatedRequest);
      setDecisionRejecting(false);
      setDecisionRejectionReason("");

      setDecisionSuccess(
        status === "APPROVED"
          ? "تم اعتماد تغيير المركبة بنجاح. تم تحديث المركبة الفعالة للسائق."
          : "تم رفض طلب تغيير المركبة وتسجيل السبب.",
      );
    } catch (err) {
      setDecisionError(getErrorMessage(err));
    } finally {
      setDecisionBusy(false);
    }
  };

  const cardStyle: React.CSSProperties = {
    background: "#ffffff",
    border: "1px solid #e8edf1",
    borderRadius: 14,
    padding: 18,
  };

  const statStyle: React.CSSProperties = {
    ...cardStyle,
    minWidth: 0,
    flex: "1 1 145px",
  };

  const buttonStyle: React.CSSProperties = {
    border: "1px solid #dce4e9",
    borderRadius: 9,
    padding: "9px 13px",
    background: "#fff",
    color: "#263746",
    fontWeight: 700,
    cursor: "pointer",
  };

  return (
    <main
      dir="rtl"
      style={{
        minHeight: "100vh",
        background: "#f4f7f9",
        color: "#172b3a",
        padding: "28px 20px",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 16,
            marginBottom: 28,
          }}
        >
          <div>
            <div
              style={{
                color: "#55b9ad",
                fontWeight: 800,
                fontSize: 12,
                letterSpacing: 1,
                marginBottom: 8,
              }}
            >
              MISHWAR ADMINISTRATION
            </div>

            <h1 style={{ fontSize: 25, margin: 0 }}>
              طلبات تغيير المركبات
            </h1>

            <p
              style={{
                color: "#71808b",
                margin: "9px 0 0",
                fontSize: 14,
              }}
            >
              مراجعة طلبات استبدال مركبات السائقين المعتمدين.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadRequests()}
            disabled={loading}
            style={{
              ...buttonStyle,
              background: "#173448",
              color: "#fff",
              border: 0,
              opacity: loading ? 0.6 : 1,
            }}
          >
            {loading ? "جارٍ التحديث..." : "تحديث البيانات"}
          </button>
        </header>

        <section
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 14,
            marginBottom: 22,
          }}
        >
          <div style={statStyle}>
            <div style={{ color: "#75838d", fontSize: 13 }}>
              إجمالي الطلبات
            </div>
            <strong
              style={{
                display: "block",
                fontSize: 27,
                marginTop: 10,
              }}
            >
              {counts.total}
            </strong>
          </div>

          <div style={statStyle}>
            <div style={{ color: "#946200", fontSize: 13 }}>
              قيد المراجعة
            </div>
            <strong
              style={{
                display: "block",
                fontSize: 27,
                marginTop: 10,
              }}
            >
              {counts.pending}
            </strong>
          </div>

          <div style={statStyle}>
            <div style={{ color: "#16794c", fontSize: 13 }}>
              الطلبات المقبولة
            </div>
            <strong
              style={{
                display: "block",
                fontSize: 27,
                marginTop: 10,
              }}
            >
              {counts.approved}
            </strong>
          </div>

          <div style={statStyle}>
            <div style={{ color: "#b42318", fontSize: 13 }}>
              الطلبات المرفوضة
            </div>
            <strong
              style={{
                display: "block",
                fontSize: 27,
                marginTop: 10,
              }}
            >
              {counts.rejected}
            </strong>
          </div>
        </section>

        <section style={cardStyle}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 14,
              marginBottom: 20,
            }}
          >
            <h2 style={{ fontSize: 17, margin: 0 }}>
              سجل طلبات تغيير المركبات
            </h2>

            <input
              type="search"
              placeholder="بحث بالاسم أو الهاتف أو رقم اللوحة"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              style={{
                width: "min(100%, 340px)",
                padding: "11px 13px",
                border: "1px solid #dce4e9",
                borderRadius: 9,
                outlineColor: "#55b9ad",
                fontSize: 13,
                background: "#fff",
              }}
            />
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 20,
            }}
          >
            {([
              ["ALL", "الكل"],
              ["PENDING", "قيد المراجعة"],
              ["APPROVED", "مقبول"],
              ["REJECTED", "مرفوض"],
            ] as [FilterStatus, string][]).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                style={{
                  ...buttonStyle,
                  background: filter === value ? "#173448" : "#fff",
                  color: filter === value ? "#fff" : "#344957",
                  borderColor:
                    filter === value ? "#173448" : "#dce4e9",
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {loading && (
            <div
              style={{
                padding: 35,
                textAlign: "center",
                color: "#71808b",
              }}
            >
              جارٍ تحميل طلبات تغيير المركبات...
            </div>
          )}

          {!loading && error && (
            <div
              role="alert"
              style={{
                padding: 18,
                borderRadius: 10,
                background: "#fff0ef",
                color: "#a52a22",
                lineHeight: 1.8,
              }}
            >
              <div>{error}</div>

              <button
                type="button"
                onClick={() => void loadRequests()}
                style={{ ...buttonStyle, marginTop: 12 }}
              >
                إعادة المحاولة
              </button>
            </div>
          )}

          {!loading && !error && filteredRequests.length === 0 && (
            <div
              style={{
                padding: 35,
                textAlign: "center",
                color: "#71808b",
                background: "#f8fafb",
                borderRadius: 10,
              }}
            >
              لا توجد طلبات مطابقة للبحث.
            </div>
          )}

          {!loading && !error && filteredRequests.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  minWidth: 700,
                  textAlign: "right",
                }}
              >
                <thead>
                  <tr style={{ background: "#f6f8fa", color: "#667783" }}>
                    {[
                      "السائق",
                      "الهاتف",
                      "المركبة المطلوبة",
                      "رقم اللوحة",
                      "تاريخ التقديم",
                      "الحالة",
                      "التفاصيل",
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={{
                          padding: 13,
                          fontSize: 12,
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {filteredRequests.map((item) => (
                    <tr
                      key={item.id}
                      style={{ borderBottom: "1px solid #edf0f2" }}
                    >
                      <td
                        style={{
                          padding: 13,
                          fontSize: 13,
                          fontWeight: 700,
                        }}
                      >
                        {item.driver?.user?.fullName || "بدون اسم"}
                      </td>

                      <td
                        dir="ltr"
                        style={{
                          padding: 13,
                          fontSize: 13,
                          textAlign: "right",
                        }}
                      >
                        {item.driver?.user?.phone || "—"}
                      </td>

                      <td style={{ padding: 13, fontSize: 13 }}>
                        {item.make} {item.model}
                      </td>

                      <td
                        style={{
                          padding: 13,
                          fontSize: 13,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.plateNumber || "—"}
                      </td>

                      <td
                        style={{
                          padding: 13,
                          fontSize: 12,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {formatDate(item.submittedAt)}
                      </td>

                      <td style={{ padding: 13 }}>
                        <StatusBadge status={item.status} />
                      </td>

                      <td style={{ padding: 13 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(item);
                            setReviewError("");
                            setReviewSuccess("");
                            setRejectingDocumentId("");
                            setRejectionNote("");
                            setDecisionError("");
                            setDecisionSuccess("");
                            setDecisionRejecting(false);
                            setDecisionRejectionReason("");
                          }}
                          style={{
                            ...buttonStyle,
                            color: "#087f75",
                            borderColor: "#b9e2dd",
                          }}
                        >
                          عرض الطلب
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selected && (
          <div
            onClick={() => {
              if (!reviewBusyDocumentId && !decisionBusy) {
                setSelected(null);
                setRejectingDocumentId("");
                setDecisionRejecting(false);
              }
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 50,
              background: "rgba(10, 27, 39, 0.55)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label="تفاصيل طلب تغيير المركبة"
              onClick={(event) => event.stopPropagation()}
              style={{
                width: "min(100%, 700px)",
                maxHeight: "85vh",
                overflowY: "auto",
                background: "#fff",
                borderRadius: 16,
                padding: 22,
                boxShadow: "0 20px 60px rgba(0,0,0,.2)",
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
                <h2 style={{ margin: 0, fontSize: 19 }}>
                  تفاصيل طلب تغيير المركبة
                </h2>

                <button
                  type="button"
                  disabled={
                    Boolean(reviewBusyDocumentId) || decisionBusy
                  }
                  onClick={() => setSelected(null)}
                  style={buttonStyle}
                >
                  إغلاق
                </button>
              </div>

              <div style={{ marginBottom: 18 }}>
                <StatusBadge status={selected.status} />
              </div>

              <h3 style={{ fontSize: 15 }}>بيانات السائق</h3>

              <p>
                الاسم: {selected.driver?.user?.fullName || "غير متوفر"}
              </p>

              <p dir="ltr" style={{ textAlign: "right" }}>
                الهاتف: {selected.driver?.user?.phone || "—"}
              </p>

              <h3 style={{ fontSize: 15, marginTop: 22 }}>
                بيانات المركبة المطلوبة
              </h3>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: 12,
                  padding: 15,
                  background: "#f7f9fa",
                  borderRadius: 10,
                  fontSize: 13,
                  lineHeight: 1.8,
                }}
              >
                <p style={{ margin: 0 }}>الشركة: {selected.make}</p>
                <p style={{ margin: 0 }}>الطراز: {selected.model}</p>
                <p style={{ margin: 0 }}>السنة: {selected.year}</p>
                <p style={{ margin: 0 }}>اللون: {selected.color}</p>
                <p style={{ margin: 0 }}>
                  رقم اللوحة: {selected.plateNumber}
                </p>
                <p style={{ margin: 0 }}>
                  نوع المركبة: {selected.vehicleType}
                </p>
              </div>

              {selected.approvedVehicle && (
                <>
                  <h3 style={{ fontSize: 15, marginTop: 22 }}>
                    المركبة المعتمدة حالياً في الطلب
                  </h3>

                  <div
                    style={{
                      padding: 14,
                      borderRadius: 10,
                      background: "#f5f8fa",
                      fontSize: 13,
                      lineHeight: 1.9,
                    }}
                  >
                    <p>
                      {selected.approvedVehicle.make}{" "}
                      {selected.approvedVehicle.model}
                    </p>
                    <p>
                      رقم اللوحة: {selected.approvedVehicle.plateNumber}
                    </p>
                  </div>
                </>
              )}

              <h3 style={{ fontSize: 15, marginTop: 22 }}>
                المستندات المرفقة ومراجعتها
              </h3>

              {selected.documents.length === 0 ? (
                <p>لا توجد مستندات مسجلة.</p>
              ) : (
                <div style={{ display: "grid", gap: 12 }}>
                  {selected.documents.map((document) => (
                    <div
                      key={document.id}
                      style={{
                        border: "1px solid #e8edf1",
                        borderRadius: 10,
                        padding: 13,
                        display: "grid",
                        gap: 12,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                          flexWrap: "wrap",
                        }}
                      >
                        <span style={{ fontSize: 13, fontWeight: 700 }}>
                          {documentLabels[document.type] ?? document.type}
                        </span>

                        <StatusBadge status={document.status} />
                      </div>

                      <DocumentPreview
                        documentId={document.id}
                        label={
                          documentLabels[document.type] ?? document.type
                        }
                      />

                      {document.note && (
                        <p
                          style={{
                            margin: 0,
                            color:
                              document.status === "REJECTED"
                                ? "#b42318"
                                : "#667783",
                            fontSize: 12,
                            lineHeight: 1.7,
                          }}
                        >
                          ملاحظة المراجعة: {document.note}
                        </p>
                      )}

                      {document.status === "PENDING" && (
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 8,
                          }}
                        >
                          <button
                            type="button"
                            disabled={
                              Boolean(reviewBusyDocumentId) || decisionBusy
                            }
                            onClick={() =>
                              void submitDocumentReview(
                                document.id,
                                "APPROVED",
                              )
                            }
                            style={{
                              ...buttonStyle,
                              background: "#16794c",
                              color: "#fff",
                              borderColor: "#16794c",
                              opacity:
                                reviewBusyDocumentId || decisionBusy
                                  ? 0.6
                                  : 1,
                            }}
                          >
                            {reviewBusyDocumentId === document.id
                              ? "جارٍ الحفظ..."
                              : "اعتماد المستند"}
                          </button>

                          <button
                            type="button"
                            disabled={
                              Boolean(reviewBusyDocumentId) || decisionBusy
                            }
                            onClick={() => {
                              setReviewError("");
                              setReviewSuccess("");
                              setRejectingDocumentId(document.id);
                              setRejectionNote("");
                            }}
                            style={{
                              ...buttonStyle,
                              background: "#fff",
                              color: "#b42318",
                              borderColor: "#efc4c1",
                              opacity:
                                reviewBusyDocumentId || decisionBusy
                                  ? 0.6
                                  : 1,
                            }}
                          >
                            رفض المستند
                          </button>
                        </div>
                      )}

                      {rejectingDocumentId === document.id && (
                        <div
                          style={{
                            padding: 13,
                            borderRadius: 9,
                            background: "#fff7f6",
                            border: "1px solid #f2d3d0",
                            display: "grid",
                            gap: 10,
                          }}
                        >
                          <label
                            htmlFor={`rejection-${document.id}`}
                            style={{
                              fontSize: 13,
                              fontWeight: 700,
                              color: "#8f2822",
                            }}
                          >
                            سبب رفض المستند (إلزامي)
                          </label>

                          <textarea
                            id={`rejection-${document.id}`}
                            value={rejectionNote}
                            onChange={(event) =>
                              setRejectionNote(event.target.value)
                            }
                            maxLength={500}
                            rows={3}
                            placeholder="اكتب سبب الرفض بوضوح..."
                            style={{
                              width: "100%",
                              boxSizing: "border-box",
                              resize: "vertical",
                              padding: 11,
                              border: "1px solid #e2c5c2",
                              borderRadius: 8,
                              fontFamily: "inherit",
                              fontSize: 13,
                              outlineColor: "#55b9ad",
                            }}
                          />

                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              flexWrap: "wrap",
                              gap: 8,
                            }}
                          >
                            <span
                              style={{ color: "#78858e", fontSize: 11 }}
                            >
                              {rejectionNote.length}/500
                            </span>

                            <div style={{ display: "flex", gap: 8 }}>
                              <button
                                type="button"
                                disabled={
                                  Boolean(reviewBusyDocumentId) ||
                                  !rejectionNote.trim()
                                }
                                onClick={() => {
                                  void submitDocumentReview(
                                    document.id,
                                    "REJECTED",
                                    rejectionNote.trim(),
                                  );
                                }}
                                style={{
                                  ...buttonStyle,
                                  background: "#b42318",
                                  color: "#fff",
                                  borderColor: "#b42318",
                                  opacity: rejectionNote.trim() ? 1 : 0.5,
                                }}
                              >
                                تأكيد رفض المستند
                              </button>

                              <button
                                type="button"
                                disabled={Boolean(reviewBusyDocumentId)}
                                onClick={() => {
                                  setRejectingDocumentId("");
                                  setRejectionNote("");
                                }}
                                style={buttonStyle}
                              >
                                إلغاء
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {reviewError && (
                <div
                  role="alert"
                  style={{
                    marginTop: 14,
                    padding: 12,
                    borderRadius: 9,
                    background: "#fff0ef",
                    color: "#a52a22",
                    fontSize: 13,
                    lineHeight: 1.7,
                  }}
                >
                  {reviewError}
                </div>
              )}

              {reviewSuccess && (
                <div
                  role="status"
                  style={{
                    marginTop: 14,
                    padding: 12,
                    borderRadius: 9,
                    background: "#e2f6ed",
                    color: "#16794c",
                    fontSize: 13,
                    lineHeight: 1.7,
                  }}
                >
                  {reviewSuccess}
                </div>
              )}

              <h3 style={{ fontSize: 15, marginTop: 24 }}>
                القرار النهائي بشأن تغيير المركبة
              </h3>

              {selected.status === "PENDING" ? (
                <div
                  style={{
                    border: "1px solid #e8edf1",
                    borderRadius: 10,
                    padding: 15,
                    display: "grid",
                    gap: 13,
                  }}
                >
                  {pendingRequiredDocuments.length > 0 && (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 9,
                        background: "#fff4d8",
                        color: "#805800",
                        fontSize: 13,
                        lineHeight: 1.8,
                      }}
                    >
                      يجب مراجعة المستندات المطلوبة أولاً قبل اتخاذ القرار.
                      <ul style={{ margin: "8px 0 0", paddingRight: 20 }}>
                        {pendingRequiredDocuments.map((item) => (
                          <li key={item.type}>
                            {documentLabels[item.type] ?? item.type}
                            {!item.document ? " — غير مرفق" : " — قيد المراجعة"}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {unapprovedRequiredDocuments.length > 0 &&
                    pendingRequiredDocuments.length === 0 && (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 9,
                          background: "#fff4d8",
                          color: "#805800",
                          fontSize: 13,
                          lineHeight: 1.8,
                        }}
                      >
                        لا يمكن قبول الطلب حتى اعتماد جميع المستندات المطلوبة.
                      </div>
                    )}

                  {!decisionRejecting && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 9,
                      }}
                    >
                      <button
                        type="button"
                        disabled={!canApprove}
                        onClick={() => void submitFinalDecision("APPROVED")}
                        style={{
                          ...buttonStyle,
                          background: "#16794c",
                          color: "#fff",
                          borderColor: "#16794c",
                          opacity: canApprove ? 1 : 0.45,
                          cursor: canApprove ? "pointer" : "not-allowed",
                        }}
                      >
                        {decisionBusy
                          ? "جارٍ التنفيذ..."
                          : "اعتماد تغيير المركبة"}
                      </button>

                      <button
                        type="button"
                        disabled={!canMakeFinalDecision}
                        onClick={() => {
                          setDecisionError("");
                          setDecisionSuccess("");
                          setDecisionRejecting(true);
                          setDecisionRejectionReason("");
                        }}
                        style={{
                          ...buttonStyle,
                          background: "#fff",
                          color: "#b42318",
                          borderColor: "#efc4c1",
                          opacity: canMakeFinalDecision ? 1 : 0.45,
                          cursor: canMakeFinalDecision
                            ? "pointer"
                            : "not-allowed",
                        }}
                      >
                        رفض طلب التغيير
                      </button>
                    </div>
                  )}

                  {decisionRejecting && (
                    <div
                      style={{
                        padding: 13,
                        borderRadius: 9,
                        background: "#fff7f6",
                        border: "1px solid #f2d3d0",
                        display: "grid",
                        gap: 10,
                      }}
                    >
                      <label
                        htmlFor="vehicle-change-rejection"
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: "#8f2822",
                        }}
                      >
                        سبب رفض طلب تغيير المركبة (إلزامي)
                      </label>

                      <textarea
                        id="vehicle-change-rejection"
                        value={decisionRejectionReason}
                        onChange={(event) =>
                          setDecisionRejectionReason(event.target.value)
                        }
                        maxLength={500}
                        rows={3}
                        placeholder="اكتب سبب الرفض بوضوح..."
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          resize: "vertical",
                          padding: 11,
                          border: "1px solid #e2c5c2",
                          borderRadius: 8,
                          fontFamily: "inherit",
                          fontSize: 13,
                          outlineColor: "#55b9ad",
                        }}
                      />

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 8,
                        }}
                      >
                        <span style={{ color: "#78858e", fontSize: 11 }}>
                          {decisionRejectionReason.length}/500
                        </span>

                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            type="button"
                            disabled={
                              decisionBusy ||
                              !decisionRejectionReason.trim()
                            }
                            onClick={() =>
                              void submitFinalDecision("REJECTED")
                            }
                            style={{
                              ...buttonStyle,
                              background: "#b42318",
                              color: "#fff",
                              borderColor: "#b42318",
                              opacity:
                                decisionBusy ||
                                !decisionRejectionReason.trim()
                                  ? 0.5
                                  : 1,
                            }}
                          >
                            {decisionBusy
                              ? "جارٍ التنفيذ..."
                              : "تأكيد رفض الطلب"}
                          </button>

                          <button
                            type="button"
                            disabled={decisionBusy}
                            onClick={() => {
                              setDecisionRejecting(false);
                              setDecisionRejectionReason("");
                              setDecisionError("");
                            }}
                            style={buttonStyle}
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {decisionError && (
                    <div
                      role="alert"
                      style={{
                        padding: 12,
                        borderRadius: 9,
                        background: "#fff0ef",
                        color: "#a52a22",
                        fontSize: 13,
                        lineHeight: 1.7,
                      }}
                    >
                      {decisionError}
                    </div>
                  )}

                  {decisionSuccess && (
                    <div
                      role="status"
                      style={{
                        padding: 12,
                        borderRadius: 9,
                        background: "#e2f6ed",
                        color: "#16794c",
                        fontSize: 13,
                        lineHeight: 1.7,
                      }}
                    >
                      {decisionSuccess}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 9,
                    background: "#f5f8fa",
                    fontSize: 13,
                    lineHeight: 1.9,
                  }}
                >
                  تم اتخاذ القرار النهائي بشأن هذا الطلب.

                  <div style={{ marginTop: 8 }}>
                    الحالة: <StatusBadge status={selected.status} />
                  </div>

                  {selected.rejectionReason && (
                    <p style={{ color: "#b42318", marginBottom: 0 }}>
                      سبب الرفض: {selected.rejectionReason}
                    </p>
                  )}
                </div>
              )}

              <h3 style={{ fontSize: 15, marginTop: 22 }}>
                معلومات الطلب
              </h3>

              <p style={{ fontSize: 13 }}>
                تاريخ التقديم: {formatDate(selected.submittedAt)}
              </p>

              {selected.rejectionReason && (
                <p style={{ color: "#b42318", fontSize: 13 }}>
                  سبب الرفض: {selected.rejectionReason}
                </p>
              )}

              <p
                style={{
                  marginTop: 22,
                  padding: 12,
                  background: "#f5f8fa",
                  borderRadius: 9,
                  color: "#667783",
                  fontSize: 12,
                  lineHeight: 1.8,
                }}
              >
                اعتماد طلب تغيير المركبة يؤدي إلى أرشفة المركبة السابقة
                وتفعيل المركبة الجديدة للسائق. لا يتم تنفيذ هذا التغيير
                إلا بعد اعتماد جميع المستندات المطلوبة واتخاذ القرار النهائي.
              </p>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
