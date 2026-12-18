
import 'package:flutter/material.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({
    super.key,
    this.displayName = 'اسم المستخدم',
    this.phoneNumber = '—',
    this.profileImage,
    this.totalTrips,
    this.rating,
    this.memberYears,
    this.onEditTap,
    this.accentColor = _ProfilePalette.accent,
    this.fontFamily,
  });

  final String displayName;
  final String phoneNumber;
  final ImageProvider? profileImage;
  final int? totalTrips;
  final double? rating;
  final int? memberYears;
  final VoidCallback? onEditTap;
  final Color accentColor;
  final String? fontFamily;

  @override
  Widget build(BuildContext context) {
    final Widget screen = Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: _ProfilePalette.background,
        body: SafeArea(
          child: Column(
            children: [
              _ProfileAppBar(onEditTap: onEditTap),
              Expanded(
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final double scale =
                        ((constraints.maxHeight - 12) / 530)
                            .clamp(0.55, 1.0)
                            .toDouble();

                    return Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(
                          maxWidth: 520,
                        ),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 22,
                            vertical: 6,
                          ),
                          child: Column(
                            mainAxisAlignment:
                                MainAxisAlignment.spaceEvenly,
                            children: [
                              _ProfileHeader(
                                name: displayName,
                                image: profileImage,
                                scale: scale,
                              ),
                              _StatsCard(
                                totalTrips: totalTrips,
                                rating: rating,
                                memberYears: memberYears,
                                accentColor: accentColor,
                                scale: scale,
                              ),
                              _InfoCard(
                                icon: Icons.person_rounded,
                                title: 'الاسم',
                                value: displayName,
                                scale: scale,
                              ),
                              _InfoCard(
                                icon: Icons.call_rounded,
                                title: 'رقم الهاتف',
                                value: phoneNumber,
                                scale: scale,
                                isLtrValue: true,
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );

    if (fontFamily == null || fontFamily!.isEmpty) {
      return screen;
    }

    return DefaultTextStyle.merge(
      style: TextStyle(fontFamily: fontFamily),
      child: screen,
    );
  }
}

// ─────────────────── الألوان ───────────────────

abstract final class _ProfilePalette {
  static const Color accent = Color(0xFF55B9AD);

  static const Color background = Colors.white;
  static const Color textPrimary = Color(0xFF202027);
  static const Color textSecondary = Color(0xFF85858D);

  static const Color avatarRing = Color(0xFFE5F4F1);
  static const Color avatarFill = Color(0xFFF2F7F6);
  static const Color avatarIcon = Color(0xFF9ABBB5);

  static const Color iconDark = Color(0xFF333338);
  static const Color statsBorder = Color(0xFFECECEF);
  static const Color cardBorder = Color(0xFFDEDEE2);
  static const Color divider = Color(0xFFDADADD);
}

// ─────────────────── الشريط العلوي ───────────────────

class _ProfileAppBar extends StatelessWidget {
  const _ProfileAppBar({
    this.onEditTap,
  });

  final VoidCallback? onEditTap;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 60,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14),
        child: Row(
          children: [
            SizedBox(
              width: 72,
              child: Align(
                alignment: AlignmentDirectional.centerStart,
                child: IconButton(
                  tooltip: 'رجوع',
                  onPressed: () {
                    Navigator.of(context).maybePop();
                  },
                  icon: const Icon(
                    Icons.arrow_forward_ios_rounded,
                    size: 26,
                    color: _ProfilePalette.textPrimary,
                  ),
                ),
              ),
            ),
            const Expanded(
              child: Text(
                'الملف الشخصي',
                textAlign: TextAlign.center,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: _ProfilePalette.textPrimary,
                  fontSize: 24,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            SizedBox(
              width: 72,
              child: Align(
                alignment: AlignmentDirectional.centerEnd,
                child: TextButton(
                  onPressed: onEditTap,
                  style: TextButton.styleFrom(
                    foregroundColor:
                        _ProfilePalette.textPrimary,
                    disabledForegroundColor:
                        _ProfilePalette.textSecondary,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                    ),
                    minimumSize: const Size(48, 44),
                    tapTargetSize:
                        MaterialTapTargetSize.shrinkWrap,
                  ),
                  child: const Text(
                    'تعديل',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ─────────────────── الصورة والاسم ───────────────────

class _ProfileHeader extends StatelessWidget {
  const _ProfileHeader({
    required this.name,
    required this.scale,
    this.image,
  });

  final String name;
  final ImageProvider? image;
  final double scale;

  @override
  Widget build(BuildContext context) {
    final double imageSize = 132 * scale;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          label: 'الصورة الشخصية',
          image: true,
          child: Container(
            width: imageSize,
            height: imageSize,
            padding: EdgeInsets.all(7 * scale),
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: _ProfilePalette.avatarRing,
              border: Border.all(
                color: const Color(0xFFD8EEEA),
                width: 1.5,
              ),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x10000000),
                  blurRadius: 14,
                  offset: Offset(0, 4),
                ),
              ],
            ),
            child: ClipOval(
              child: ColoredBox(
                color: _ProfilePalette.avatarFill,
                child: image == null
                    ? _AvatarPlaceholder(scale: scale)
                    : Image(
                        image: image!,
                        fit: BoxFit.cover,
                        width: double.infinity,
                        height: double.infinity,
                        errorBuilder: (
                          context,
                          error,
                          stackTrace,
                        ) {
                          return _AvatarPlaceholder(
                            scale: scale,
                          );
                        },
                      ),
              ),
            ),
          ),
        ),
        SizedBox(height: 12 * scale),
        SizedBox(
          width: double.infinity,
          child: Text(
            name,
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              color: _ProfilePalette.textPrimary,
              fontSize: 28 * scale,
              fontWeight: FontWeight.w500,
              height: 1.25,
            ),
          ),
        ),
      ],
    );
  }
}

class _AvatarPlaceholder extends StatelessWidget {
  const _AvatarPlaceholder({
    required this.scale,
  });

  final double scale;

  @override
  Widget build(BuildContext context) {
    return Icon(
      Icons.person_rounded,
      size: 68 * scale,
      color: _ProfilePalette.avatarIcon,
    );
  }
}

// ─────────────────── الإحصائيات ───────────────────

class _StatsCard extends StatelessWidget {
  const _StatsCard({
    required this.totalTrips,
    required this.rating,
    required this.memberYears,
    required this.accentColor,
    required this.scale,
  });

  final int? totalTrips;
  final double? rating;
  final int? memberYears;
  final Color accentColor;
  final double scale;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: 118 * scale,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: _ProfilePalette.statsBorder,
          width: 1.2,
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x08000000),
            blurRadius: 9,
            offset: Offset(0, 3),
          ),
        ],
      ),
      child: Row(
        children: [
          Expanded(
            child: _StatItem(
              value: totalTrips?.toString() ?? '—',
              label: 'جميع الرحلات',
              scale: scale,
            ),
          ),
          _VerticalDivider(scale: scale),
          Expanded(
            child: _StatItem(
              value: rating?.toStringAsFixed(1) ?? '—',
              label: 'التقييم',
              scale: scale,
              leading: Icon(
                Icons.star_rounded,
                color: accentColor,
                size: 26 * scale,
              ),
            ),
          ),
          _VerticalDivider(scale: scale),
          Expanded(
            child: _StatItem(
              value: memberYears?.toString() ?? '—',
              label: 'سنوات',
              scale: scale,
            ),
          ),
        ],
      ),
    );
  }
}

class _StatItem extends StatelessWidget {
  const _StatItem({
    required this.value,
    required this.label,
    required this.scale,
    this.leading,
  });

  final String value;
  final String label;
  final double scale;
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(
        horizontal: 5 * scale,
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (leading != null) ...[
                  leading!,
                  SizedBox(width: 4 * scale),
                ],
                Text(
                  value,
                  style: TextStyle(
                    color: _ProfilePalette.textPrimary,
                    fontSize: 31 * scale,
                    height: 1.15,
                    fontWeight: FontWeight.w400,
                  ),
                ),
              ],
            ),
          ),
          SizedBox(height: 8 * scale),
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              label,
              maxLines: 1,
              style: TextStyle(
                color: _ProfilePalette.textSecondary,
                fontSize: 15 * scale,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _VerticalDivider extends StatelessWidget {
  const _VerticalDivider({
    required this.scale,
  });

  final double scale;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 1,
      height: 44 * scale,
      color: _ProfilePalette.divider,
    );
  }
}

// ─────────────────── بطاقات المعلومات ───────────────────

class _InfoCard extends StatelessWidget {
  const _InfoCard({
    required this.icon,
    required this.title,
    required this.value,
    required this.scale,
    this.isLtrValue = false,
  });

  final IconData icon;
  final String title;
  final String value;
  final double scale;
  final bool isLtrValue;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: 106 * scale,
      padding: EdgeInsets.symmetric(
        horizontal: 22 * scale,
        vertical: 12 * scale,
      ),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color: _ProfilePalette.cardBorder,
          width: 1.2,
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x05000000),
            blurRadius: 8,
            offset: Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: [
          Icon(
            icon,
            size: 30 * scale,
            color: _ProfilePalette.iconDark,
          ),
          SizedBox(width: 18 * scale),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(
                    title,
                    style: TextStyle(
                      color: _ProfilePalette.textPrimary,
                      fontSize: 19 * scale,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                SizedBox(height: 5 * scale),
                SizedBox(
                  width: double.infinity,
                  child: Text(
                    value,
                    textDirection: isLtrValue
                        ? TextDirection.ltr
                        : TextDirection.rtl,
                    textAlign: isLtrValue
                        ? TextAlign.right
                        : TextAlign.start,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: _ProfilePalette.textSecondary,
                      fontSize: 18 * scale,
                      fontWeight: FontWeight.w400,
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
