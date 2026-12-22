interface DocumentPreviewProps {
  documentId: string;
  label: string;
}

export default function DocumentPreview({
  documentId,
  label,
}: DocumentPreviewProps) {
  const fileUrl = `/api/admin/driver-applications/${encodeURIComponent(
    documentId,
  )}/file`;

  return (
    <section
      aria-label={`معاينة ${label}`}
      style={{
        display: "grid",
        gap: 10,
        width: "100%",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <strong style={{ fontSize: 12, color: "#526574" }}>
          معاينة المستند
        </strong>

        <a
          href={fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: "#087f75",
            fontSize: 12,
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          فتح في نافذة جديدة
        </a>
      </div>

      <iframe
        src={fileUrl}
        title={`معاينة ${label}`}
        loading="lazy"
        referrerPolicy="same-origin"
        style={{
          display: "block",
          width: "100%",
          height: 420,
          border: "1px solid #e1e8ed",
          borderRadius: 10,
          background: "#f7f9fa",
        }}
      />

      <p
        style={{
          margin: 0,
          color: "#71808b",
          fontSize: 11,
          lineHeight: 1.7,
        }}
      >
        يتم جلب الملف من الخادم بعد التحقق من جلسة المدير وصلاحياته.
      </p>
    </section>
  );
}
