-- تحديد اتجاه التسويات الإدارية لمحفظة الراكب.
-- القيم المالية تبقى موجبة، والاتجاه يُحدد بنوع الحركة.

ALTER TYPE "RiderWalletTxType"
ADD VALUE 'ADJUSTMENT_CREDIT';

ALTER TYPE "RiderWalletTxType"
ADD VALUE 'ADJUSTMENT_DEBIT';
