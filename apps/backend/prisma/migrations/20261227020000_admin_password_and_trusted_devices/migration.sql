-- إضافة كلمة مرور مشفرة لحسابات الإدارة.
-- تبقى NULL للحسابات التي لم تكمل التفعيل الأولي.
ALTER TABLE "User"
ADD COLUMN "passwordHash" TEXT;

-- تخزين بصمة الجهاز الموثوق فقط، دون تخزين رمز الثقة الأصلي.
CREATE TABLE "AdminTrustedDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "deviceName" TEXT,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminTrustedDevice_pkey"
    PRIMARY KEY ("id")
);

-- منع تكرار بصمة الجهاز.
CREATE UNIQUE INDEX "AdminTrustedDevice_tokenHash_key"
ON "AdminTrustedDevice"("tokenHash");

-- تسهيل جلب الأجهزة النشطة الخاصة بالمدير.
CREATE INDEX "AdminTrustedDevice_userId_revokedAt_idx"
ON "AdminTrustedDevice"("userId", "revokedAt");

-- تسهيل تنظيف الأجهزة منتهية الصلاحية.
CREATE INDEX "AdminTrustedDevice_expiresAt_idx"
ON "AdminTrustedDevice"("expiresAt");

-- حذف سجلات الأجهزة عند حذف حساب المدير.
ALTER TABLE "AdminTrustedDevice"
ADD CONSTRAINT "AdminTrustedDevice_userId_fkey"
FOREIGN KEY ("userId")
REFERENCES "User"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;
