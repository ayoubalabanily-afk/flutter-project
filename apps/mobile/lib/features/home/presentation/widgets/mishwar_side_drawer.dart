import 'package:flutter/material.dart';

import 'package:mishwar/l10n/app_localizations.dart';

class MishwarSideDrawer extends StatelessWidget {
  const MishwarSideDrawer({
    super.key,
    this.displayName,
    this.profileImage,
    this.unreadNotificationsCount = 0,
    this.onProfileTap,
    this.onHomeTap,
    this.onWalletTap,
    this.onNotificationsTap,
    this.onTripsTap,
    this.onHelpTap,
    this.onLanguageTap,
    this.onContactTap,
    this.onLogoutTap,
    this.onSwitchToDriverTap,
  });

  final String? displayName;
  final ImageProvider? profileImage;
  final int unreadNotificationsCount;

  final VoidCallback? onProfileTap;
  final VoidCallback? onHomeTap;
  final VoidCallback? onWalletTap;
  final VoidCallback? onNotificationsTap;
  final VoidCallback? onTripsTap;
  final VoidCallback? onHelpTap;
  final VoidCallback? onLanguageTap;
  final VoidCallback? onContactTap;
  final VoidCallback? onLogoutTap;
  final VoidCallback? onSwitchToDriverTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final textDirection = Directionality.of(context);
    final isRtl = textDirection == TextDirection.rtl;

    final screenWidth = MediaQuery.sizeOf(context).width;
    final drawerWidth = (screenWidth * 0.8).clamp(260.0, 420.0);

    final items = <_DrawerItemData>[
      _DrawerItemData(
        icon: const Icon(Icons.directions_car_filled_rounded),
        title: l10n.home,
        onTap: onHomeTap,
      ),
      _DrawerItemData(
        icon: const Icon(Icons.account_balance_wallet_rounded),
        title: l10n.wallet,
        onTap: onWalletTap,
      ),
      _DrawerItemData(
        icon: const Icon(Icons.notifications_rounded),
        title: l10n.notifications,
        onTap: onNotificationsTap,
        badgeCount: unreadNotificationsCount,
      ),
      _DrawerItemData(
        icon: const _SteeringWheelIcon(
          size: 26,
          color: _DrawerTokens.iconMuted,
          filled: true,
        ),
        title: l10n.tripHistory,
        onTap: onTripsTap,
      ),
      _DrawerItemData(
        icon: const Icon(Icons.help_outline_rounded),
        title: l10n.helpTitle,
        onTap: onHelpTap,
      ),
      _DrawerItemData(
        icon: const Icon(Icons.public_rounded),
        title: l10n.language,
        onTap: onLanguageTap,
      ),
      _DrawerItemData(
        icon: const Icon(Icons.headset_mic_rounded),
        title: l10n.contactUs,
        onTap: onContactTap,
      ),
      _DrawerItemData(
        icon: const Icon(Icons.logout_rounded),
        title: l10n.logout,
        onTap: onLogoutTap,
        iconColor: _DrawerTokens.logoutIcon,
      ),
    ];

    return Directionality(
      textDirection: textDirection,
      child: Drawer(
        width: drawerWidth.toDouble(),
        elevation: 20,
        shadowColor: const Color(0x440A1128),
        backgroundColor: _DrawerTokens.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.only(
            topLeft: Radius.circular(isRtl ? 0 : 24),
            bottomLeft: Radius.circular(isRtl ? 0 : 24),
            topRight: Radius.circular(isRtl ? 24 : 0),
            bottomRight: Radius.circular(isRtl ? 24 : 0),
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: SafeArea(
          child: LayoutBuilder(
            builder: (context, constraints) {
              final maxHeight = constraints.maxHeight;
              final headerHeight =
                  (maxHeight * 0.255).clamp(165.0, 215.0);
              final footerHeight =
                  (maxHeight * 0.135).clamp(84.0, 106.0);

              return Column(
                children: [
                  SizedBox(
                    height: headerHeight,
                    width: double.infinity,
                    child: _ProfileHeader(
                      displayName: displayName,
                      profileImage: profileImage,
                      onTap: onProfileTap,
                      accountLabel: l10n.myAccount,
                      profileLabel: l10n.viewProfile,
                    ),
                  ),
                  const _SoftDivider(),
                  Expanded(
                    child: SingleChildScrollView(
                      physics: const ClampingScrollPhysics(),
                      child: Column(
                        children: [
                          for (final item in items) ...[
                            SizedBox(
                              height: 55,
                              child: _DrawerMenuTile(
                                item: item,
                                textDirection: textDirection,
                              ),
                            ),
                            const _SoftDivider(),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const _SoftDivider(
                    thickness: 1.3,
                    color: _DrawerTokens.strongDivider,
                  ),
                  SizedBox(
                    height: footerHeight,
                    width: double.infinity,
                    child: _DriverSwitchTile(
                      onTap: onSwitchToDriverTap,
                      title: l10n.switchToDriver,
                      textDirection: textDirection,
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _DrawerTokens {
  static const Color surface = Colors.white;
  static const Color primary = Color(0xFF55B9AD);
  static const Color primarySoftBg = Color(0xFFEEF6F5);
  static const Color textPrimary = Color(0xFF252638);
  static const Color iconMuted = Color(0xFF777986);
  static const Color logoutIcon = Color(0xFF343542);
  static const Color divider = Color(0xFFEDF0F2);
  static const Color strongDivider = Color(0xFFE1E6E8);
  static const Color badge = Color(0xFFE55377);
}

class _DrawerItemData {
  const _DrawerItemData({
    required this.icon,
    required this.title,
    required this.onTap,
    this.iconColor = _DrawerTokens.iconMuted,
    this.badgeCount = 0,
  });

  final Widget icon;
  final String title;
  final VoidCallback? onTap;
  final Color iconColor;
  final int badgeCount;
}

class _SoftDivider extends StatelessWidget {
  const _SoftDivider({
    this.thickness = 1,
    this.color = _DrawerTokens.divider,
  });

  final double thickness;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Divider(
      height: thickness,
      thickness: thickness,
      color: color,
    );
  }
}

class _ProfileHeader extends StatelessWidget {
  const _ProfileHeader({
    required this.displayName,
    required this.profileImage,
    required this.onTap,
    required this.accountLabel,
    required this.profileLabel,
  });

  final String? displayName;
  final ImageProvider? profileImage;
  final VoidCallback? onTap;
  final String accountLabel;
  final String profileLabel;

  @override
  Widget build(BuildContext context) {
    final resolvedName = (displayName?.trim().isNotEmpty ?? false)
        ? displayName!.trim()
        : accountLabel;

    return Material(
      color: _DrawerTokens.surface,
      child: InkWell(
        onTap: onTap,
        splashColor: _DrawerTokens.primary.withValues(alpha: 0.06),
        highlightColor: _DrawerTokens.primary.withValues(alpha: 0.025),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 92,
                height: 92,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: _DrawerTokens.primarySoftBg,
                  boxShadow: [
                    BoxShadow(
                      color: const Color(0xFF0A1128)
                          .withValues(alpha: 0.055),
                      blurRadius: 16,
                      offset: const Offset(0, 5),
                    ),
                  ],
                ),
                child: CircleAvatar(
                  backgroundColor: _DrawerTokens.primarySoftBg,
                  backgroundImage: profileImage,
                  child: profileImage == null
                      ? const Icon(
                          Icons.person_rounded,
                          size: 54,
                          color: _DrawerTokens.primary,
                        )
                      : null,
                ),
              ),
              const SizedBox(height: 11),
              Text(
                resolvedName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: _DrawerTokens.textPrimary,
                  fontSize: 20,
                  fontWeight: FontWeight.w500,
                  height: 1.2,
                ),
              ),
              const SizedBox(height: 5),
              Text(
                profileLabel,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: _DrawerTokens.primary,
                  fontSize: 15,
                  fontWeight: FontWeight.w500,
                  height: 1.2,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DrawerMenuTile extends StatelessWidget {
  const _DrawerMenuTile({
    required this.item,
    required this.textDirection,
  });

  final _DrawerItemData item;
  final TextDirection textDirection;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: _DrawerTokens.surface,
      child: InkWell(
        onTap: item.onTap,
        splashColor: _DrawerTokens.primary.withValues(alpha: 0.065),
        highlightColor: _DrawerTokens.primary.withValues(alpha: 0.025),
        child: Padding(
          padding: const EdgeInsetsDirectional.only(
            start: 28,
            end: 26,
          ),
          child: Row(
            textDirection: textDirection,
            children: [
              Directionality(
                textDirection: TextDirection.ltr,
                child: IconTheme(
                  data: IconThemeData(
                    color: item.iconColor,
                    size: 25,
                  ),
                  child: item.icon,
                ),
              ),
              const SizedBox(width: 18),
              Expanded(
                child: Text(
                  item.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: _DrawerTokens.textPrimary,
                    fontSize: 16,
                    fontWeight: FontWeight.w500,
                    height: 1.25,
                  ),
                ),
              ),
              if (item.badgeCount > 0) ...[
                const SizedBox(width: 10),
                Container(
                  constraints: const BoxConstraints(
                    minWidth: 22,
                    minHeight: 22,
                  ),
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  decoration: const BoxDecoration(
                    color: _DrawerTokens.badge,
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    item.badgeCount > 99
                        ? '99+'
                        : '${item.badgeCount}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      height: 1.1,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _DriverSwitchTile extends StatelessWidget {
  const _DriverSwitchTile({
    required this.onTap,
    required this.title,
    required this.textDirection,
  });

  final VoidCallback? onTap;
  final String title;
  final TextDirection textDirection;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: _DrawerTokens.surface,
      child: InkWell(
        onTap: onTap,
        splashColor: _DrawerTokens.primary.withValues(alpha: 0.07),
        highlightColor: _DrawerTokens.primary.withValues(alpha: 0.025),
        child: Padding(
          padding: const EdgeInsetsDirectional.only(
            start: 37,
            end: 0,
          ),
          child: Row(
            textDirection: textDirection,
            children: [
              Container(
                width: 54,
                height: 54,
                decoration: BoxDecoration(
                  color: _DrawerTokens.surface,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: _DrawerTokens.primarySoftBg,
                    width: 1,
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: _DrawerTokens.primary.withValues(alpha: 0.13),
                      blurRadius: 14,
                      spreadRadius: 0.5,
                      offset: const Offset(0, 4),
                    ),
                    BoxShadow(
                      color: const Color(0xFF0A1128)
                          .withValues(alpha: 0.025),
                      blurRadius: 7,
                      offset: const Offset(0, 2),
                    ),
                  ],
                ),
                alignment: Alignment.center,
                child: const _SteeringWheelIcon(
                  size: 34,
                  color: _DrawerTokens.primary,
                  filled: false,
                ),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsetsDirectional.only(end: 20),
                  child: Center(
                    child: Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: _DrawerTokens.textPrimary,
                        fontSize: 16,
                        fontWeight: FontWeight.w500,
                        height: 1.25,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SteeringWheelIcon extends StatelessWidget {
  const _SteeringWheelIcon({
    required this.size,
    required this.color,
    required this.filled,
  });

  final double size;
  final Color color;
  final bool filled;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _SteeringWheelPainter(
          color: color,
          filled: filled,
        ),
      ),
    );
  }
}

class _SteeringWheelPainter extends CustomPainter {
  _SteeringWheelPainter({
    required this.color,
    required this.filled,
  });

  final Color color;
  final bool filled;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final radius = size.width / 2;

    if (filled) {
      canvas.drawCircle(
        center,
        radius,
        Paint()..color = color,
      );

      final cut = Paint()
        ..color = Colors.white
        ..style = PaintingStyle.stroke
        ..strokeWidth = radius * 0.13
        ..strokeCap = StrokeCap.round;

      canvas.drawCircle(center, radius * 0.66, cut);
      canvas.drawLine(
        center + Offset(-radius * 0.66, 0),
        center + Offset(-radius * 0.2, 0),
        cut,
      );
      canvas.drawLine(
        center + Offset(radius * 0.66, 0),
        center + Offset(radius * 0.2, 0),
        cut,
      );
      canvas.drawLine(
        center + Offset(0, radius * 0.66),
        center + Offset(0, radius * 0.2),
        cut,
      );
      canvas.drawCircle(center, radius * 0.2, cut);
    } else {
      final stroke = radius * 0.14;
      final paint = Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..strokeCap = StrokeCap.round;

      canvas.drawCircle(center, radius - stroke / 2, paint);
      canvas.drawCircle(
        center,
        radius * 0.58,
        paint..strokeWidth = stroke * 0.8,
      );
      canvas.drawCircle(center, radius * 0.2, paint);
      canvas.drawLine(
        center + Offset(-radius * 0.58, 0),
        center + Offset(-radius * 0.2, 0),
        paint,
      );
      canvas.drawLine(
        center + Offset(radius * 0.58, 0),
        center + Offset(radius * 0.2, 0),
        paint,
      );
      canvas.drawLine(
        center + Offset(0, radius * 0.58),
        center + Offset(0, radius * 0.2),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _SteeringWheelPainter old) {
    return old.color != color || old.filled != filled;
  }
}
