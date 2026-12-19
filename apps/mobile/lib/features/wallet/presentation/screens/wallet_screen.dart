import 'package:flutter/material.dart';
import 'package:mishwar/l10n/app_localizations.dart';

import '../../../../core/theme/app_theme.dart';

class WalletScreen extends StatelessWidget {
  const WalletScreen({
    super.key,
    this.balance,
    this.isWalletEnabled = false,
    this.onChargeTap,
  });

  final double? balance;
  final bool isWalletEnabled;
  final VoidCallback? onChargeTap;

  void _handleChargeTap(
    BuildContext context,
    AppLocalizations l10n,
  ) {
    if (onChargeTap != null) {
      onChargeTap!();
      return;
    }

    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          backgroundColor: _WalletColors.navy,
          margin: const EdgeInsets.fromLTRB(18, 0, 18, 18),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
          ),
          content: Row(
            children: [
              const Icon(
                Icons.info_outline_rounded,
                color: _WalletColors.mint,
                size: 21,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  l10n.paymentServiceUnavailable,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isArabic = l10n.localeName == 'ar';

    return Directionality(
      textDirection:
          isArabic ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        backgroundColor: AppColors.background,
        appBar: AppBar(
          backgroundColor: AppColors.background,
          surfaceTintColor: Colors.transparent,
          elevation: 0,
          scrolledUnderElevation: 0,
          centerTitle: false,
          leadingWidth: 68,
          titleSpacing: 4,
          leading: _WalletBackButton(
            isArabic: isArabic,
            tooltip: l10n.backTooltip,
          ),
          title: Text(
            l10n.wallet,
            style: const TextStyle(
              color: AppColors.textPrimary,
              fontSize: 22,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 30),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _WalletReveal(
                      order: 0,
                      child: _BalanceCard(
                        balance: balance,
                        isWalletEnabled: isWalletEnabled,
                        l10n: l10n,
                        onChargeTap: () =>
                            _handleChargeTap(context, l10n),
                      ),
                    ),
                    const SizedBox(height: 30),
                    _WalletReveal(
                      order: 1,
                      child: _SectionHeader(
                        title: l10n.topUpHistory,
                        subtitle: l10n.topUpHistorySubtitle,
                      ),
                    ),
                    const SizedBox(height: 15),
                    _WalletReveal(
                      order: 2,
                      child: _EmptyTransactions(l10n: l10n),
                    ),
                    const SizedBox(height: 22),
                    _WalletReveal(
                      order: 3,
                      child: _PaymentInformation(l10n: l10n),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ───────────────────── ألوان المحفظة ─────────────────────

class _WalletColors {
  const _WalletColors._();

  static const Color navy = Color(0xFF102A3D);
  static const Color navyLight = Color(0xFF1B4057);
  static const Color mint = Color(0xFF75D2C5);
  static const Color mintSoft = Color(0xFFEDF7F5);
  static const Color muted = Color(0xFFB9CBD4);
  static const Color amber = Color(0xFFFFD18A);
}

// ───────────────────── حركة الظهور ─────────────────────

class _WalletReveal extends StatelessWidget {
  const _WalletReveal({
    required this.order,
    required this.child,
  });

  final int order;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: 1),
      duration: Duration(milliseconds: 380 + order * 90),
      curve: Curves.easeOutCubic,
      child: child,
      builder: (context, value, child) {
        return Opacity(
          opacity: value,
          child: Transform.translate(
            offset: Offset(0, (1 - value) * 12),
            child: child,
          ),
        );
      },
    );
  }
}

// ───────────────────── زر الرجوع ─────────────────────

class _WalletBackButton extends StatelessWidget {
  const _WalletBackButton({
    required this.isArabic,
    required this.tooltip,
  });

  final bool isArabic;
  final String tooltip;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsetsDirectional.only(
        start: 20,
        top: 6,
        bottom: 6,
      ),
      child: Tooltip(
        message: tooltip,
        child: Material(
          color: AppColors.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(
              color: AppColors.border,
              width: 1,
            ),
          ),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: () => Navigator.of(context).maybePop(),
            child: SizedBox(
              width: 44,
              height: 44,
              child: Icon(
                isArabic
                    ? Icons.arrow_forward_rounded
                    : Icons.arrow_back_rounded,
                size: 22,
                color: AppColors.textPrimary,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ───────────────────── بطاقة الرصيد ─────────────────────

class _BalanceCard extends StatelessWidget {
  const _BalanceCard({
    required this.balance,
    required this.isWalletEnabled,
    required this.l10n,
    required this.onChargeTap,
  });

  final double? balance;
  final bool isWalletEnabled;
  final AppLocalizations l10n;
  final VoidCallback onChargeTap;

  @override
  Widget build(BuildContext context) {
    final bool hasBalance = balance != null;

    final String amount = hasBalance
        ? balance!.toStringAsFixed(2)
        : '— — —';

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [
            _WalletColors.navyLight,
            _WalletColors.navy,
          ],
        ),
        borderRadius: BorderRadius.circular(36),
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.07),
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x28102A3D),
            blurRadius: 28,
            offset: Offset(0, 13),
          ),
        ],
      ),
      child: Stack(
        children: [
          Positioned(
            top: -75,
            left: -55,
            child: _DecorativeCircle(
              size: 190,
              color: _WalletColors.mint.withValues(alpha: 0.09),
            ),
          ),
          Positioned(
            bottom: -105,
            right: -55,
            child: _DecorativeCircle(
              size: 220,
              color: Colors.white.withValues(alpha: 0.035),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 25, 24, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(
                        color: _WalletColors.mint.withValues(alpha: 0.13),
                        borderRadius: BorderRadius.circular(17),
                        border: Border.all(
                          color: _WalletColors.mint.withValues(alpha: 0.20),
                        ),
                      ),
                      child: const Icon(
                        Icons.account_balance_wallet_rounded,
                        color: _WalletColors.mint,
                        size: 24,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        l10n.walletBalance,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    _WalletStatus(
                      isActive: isWalletEnabled,
                      l10n: l10n,
                    ),
                  ],
                ),
                const SizedBox(height: 32),
                Text(
                  l10n.currentBalance,
                  style: const TextStyle(
                    color: _WalletColors.muted,
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 9),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.baseline,
                  textBaseline: TextBaseline.alphabetic,
                  children: [
                    Flexible(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: AlignmentDirectional.centerStart,
                        child: Text(
                          amount,
                          textDirection: TextDirection.ltr,
                          maxLines: 1,
                          style: TextStyle(
                            color: Colors.white.withValues(
                              alpha: hasBalance ? 1 : 0.75,
                            ),
                            fontSize: 39,
                            fontWeight: FontWeight.w800,
                            height: 1.15,
                            letterSpacing: 0.5,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 9),
                    Text(
                      l10n.currencyLYD,
                      style: const TextStyle(
                        color: _WalletColors.muted,
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      isWalletEnabled
                          ? Icons.check_circle_outline_rounded
                          : Icons.lock_outline_rounded,
                      size: 16,
                      color: _WalletColors.muted,
                    ),
                    const SizedBox(width: 7),
                    Expanded(
                      child: Text(
                        isWalletEnabled
                            ? l10n.walletEnabled
                            : l10n.walletPendingActivation,
                        style: const TextStyle(
                          color: _WalletColors.muted,
                          fontSize: 12,
                          height: 1.6,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 23),
                Container(
                  height: 1,
                  color: Colors.white.withValues(alpha: 0.10),
                ),
                const SizedBox(height: 21),
                SizedBox(
                  width: double.infinity,
                  height: 58,
                  child: FilledButton.icon(
                    onPressed: onChargeTap,
                    style: FilledButton.styleFrom(
                      backgroundColor: _WalletColors.mint,
                      foregroundColor: _WalletColors.navy,
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(22),
                      ),
                    ),
                    icon: const Icon(
                      Icons.add_circle_outline_rounded,
                      size: 22,
                    ),
                    label: Text(
                      l10n.chargeWallet,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _DecorativeCircle extends StatelessWidget {
  const _DecorativeCircle({
    required this.size,
    required this.color,
  });

  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: color,
        ),
      ),
    );
  }
}

class _WalletStatus extends StatelessWidget {
  const _WalletStatus({
    required this.isActive,
    required this.l10n,
  });

  final bool isActive;
  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final Color color = isActive
        ? _WalletColors.mint
        : _WalletColors.amber;

    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: 11,
        vertical: 7,
      ),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.13),
        borderRadius: BorderRadius.circular(30),
        border: Border.all(
          color: color.withValues(alpha: 0.30),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 7,
            height: 7,
            decoration: BoxDecoration(
              color: color,
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 6),
          Text(
            isActive ? l10n.active : l10n.unavailable,
            style: TextStyle(
              color: color,
              fontSize: 11,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

// ───────────────────── عنوان سجل الشحن ─────────────────────

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({
    required this.title,
    required this.subtitle,
  });

  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 4,
          height: 40,
          decoration: BoxDecoration(
            color: AppColors.primary,
            borderRadius: BorderRadius.circular(8),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  color: AppColors.textPrimary,
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                subtitle,
                style: const TextStyle(
                  color: AppColors.textSecondary,
                  fontSize: 12,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

// ───────────────────── سجل الشحن الفارغ ─────────────────────

class _EmptyTransactions extends StatelessWidget {
  const _EmptyTransactions({
    required this.l10n,
  });

  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(
        horizontal: 22,
        vertical: 32,
      ),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(30),
        border: Border.all(
          color: AppColors.border,
          width: 1,
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x08000000),
            blurRadius: 20,
            offset: Offset(0, 7),
          ),
        ],
      ),
      child: Column(
        children: [
          Container(
            width: 88,
            height: 88,
            alignment: Alignment.center,
            decoration: const BoxDecoration(
              color: _WalletColors.mintSoft,
              shape: BoxShape.circle,
            ),
            child: Container(
              width: 64,
              height: 64,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.08),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.receipt_long_rounded,
                color: AppColors.primary,
                size: 30,
              ),
            ),
          ),
          const SizedBox(height: 19),
          Text(
            l10n.noTopUps,
            style: const TextStyle(
              color: AppColors.textPrimary,
              fontSize: 16,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            l10n.topUpsEmptyDescription,
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: AppColors.textSecondary,
              fontSize: 12.5,
              height: 1.8,
            ),
          ),
        ],
      ),
    );
  }
}

// ───────────────────── طريقة الشحن ─────────────────────

class _PaymentInformation extends StatelessWidget {
  const _PaymentInformation({
    required this.l10n,
  });

  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(19),
      decoration: BoxDecoration(
        color: _WalletColors.mintSoft,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(
          color: AppColors.primary.withValues(alpha: 0.10),
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 46,
            height: 46,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
            ),
            child: const Icon(
              Icons.credit_card_rounded,
              color: AppColors.primary,
              size: 23,
            ),
          ),
          const SizedBox(width: 13),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.topUpMethod,
                  style: const TextStyle(
                    color: AppColors.textPrimary,
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  l10n.onlinePaymentOnlyInfo,
                  style: const TextStyle(
                    color: AppColors.textSecondary,
                    fontSize: 12,
                    height: 1.7,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
