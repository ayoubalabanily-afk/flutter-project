import 'package:flutter/material.dart';
import 'package:mishwar/l10n/app_localizations.dart';

import '../../../../core/theme/app_theme.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Model
// ─────────────────────────────────────────────────────────────────────────────

enum RideHistoryStatus {
  completed,
  cancelled,
}

@immutable
class RideHistoryItem {
  const RideHistoryItem({
    required this.id,
    required this.pickup,
    required this.destination,
    required this.date,
    required this.price,
    required this.status,
    this.rating,
  });

  final String id;
  final String pickup;
  final String destination;
  final DateTime date;
  final double price;
  final RideHistoryStatus status;
  final double? rating;

  bool get isCompleted =>
      status == RideHistoryStatus.completed;

  bool get hasRating =>
      isCompleted && (rating ?? 0) > 0;
}

enum _TripsFilter {
  all,
  completed,
  cancelled;

  String label(AppLocalizations l10n) {
    switch (this) {
      case _TripsFilter.all:
        return l10n.all;
      case _TripsFilter.completed:
        return l10n.completed;
      case _TripsFilter.cancelled:
        return l10n.cancelled;
    }
  }

  bool matches(RideHistoryItem ride) {
    switch (this) {
      case _TripsFilter.all:
        return true;
      case _TripsFilter.completed:
        return ride.status == RideHistoryStatus.completed;
      case _TripsFilter.cancelled:
        return ride.status == RideHistoryStatus.cancelled;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Design tokens
// ─────────────────────────────────────────────────────────────────────────────

abstract final class _TripsColors {
  static const Color surface = Colors.white;
  static const Color background = Color(0xFFFCFCFB);

  static const Color textPrimary = Color(0xFF202B2A);
  static const Color textRoute = Color(0xFF46514E);
  static const Color textPrice = Color(0xFF333E3B);
  static const Color textSecondary = Color(0xFF929B97);
  static const Color textLabel = Color(0xFFA8B0AD);

  static const Color divider = Color(0xFFEAEEEC);
  static const Color cardBorder = Color(0xFFEDEFEE);

  static const Color chipIdle = Color(0xFFF3F6F5);
  static const Color chipIdleText = Color(0xFF697571);

  static const Color pickup = Color(0xFFE342A5);
  static const Color destination = Color(0xFF285DBD);

  static const Color completed = Color(0xFF219568);
  static const Color cancelled = Color(0xFFD95763);

  static const Color starActive = Color(0xFFF2B62C);
  static const Color starInactive = Color(0xFFE0E4E2);
  static const Color dotted = Color(0xFFB8C0BD);
}

const List<FontFeature> _tabularFigures = [
  FontFeature.tabularFigures(),
];

String _formatDate(
  AppLocalizations l10n,
  DateTime date,
) {
  final months = [
    l10n.january,
    l10n.february,
    l10n.march,
    l10n.april,
    l10n.may,
    l10n.june,
    l10n.july,
    l10n.august,
    l10n.september,
    l10n.october,
    l10n.november,
    l10n.december,
  ];

  final hour = date.hour % 12 == 0
      ? 12
      : date.hour % 12;

  final minute = date.minute.toString().padLeft(2, '0');

  final period = date.hour >= 12
      ? l10n.pm
      : l10n.am;

  return '${date.day} ${months[date.month - 1]} · '
      '${hour.toString().padLeft(2, '0')}:$minute $period';
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen
// ─────────────────────────────────────────────────────────────────────────────

class TripsHistoryScreen extends StatefulWidget {
  const TripsHistoryScreen({
    super.key,
    this.rides = const [],
    this.isLoading = false,
    this.showFilterBar = true,
    this.onRideTap,
    this.onRefresh,
  });

  final List<RideHistoryItem> rides;
  final bool isLoading;
  final bool showFilterBar;

  final ValueChanged<RideHistoryItem>? onRideTap;
  final Future<void> Function()? onRefresh;

  @override
  State<TripsHistoryScreen> createState() =>
      _TripsHistoryScreenState();
}

class _TripsHistoryScreenState extends State<TripsHistoryScreen> {
  _TripsFilter _filter = _TripsFilter.all;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);

    final isArabic = l10n.localeName == 'ar';

    final allRides = widget.rides;

    final filteredRides = allRides
        .where(_filter.matches)
        .toList(growable: false);

    final showFilters =
        widget.showFilterBar && allRides.isNotEmpty;

    return Directionality(
      textDirection:
          isArabic ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        backgroundColor: _TripsColors.background,
        appBar: _buildAppBar(context, l10n, isArabic),
        body: SafeArea(
          top: false,
          child: Column(
            children: [
              if (showFilters)
                _FilterBar(
                  selected: _filter,
                  rides: allRides,
                  l10n: l10n,
                  onChanged: (filter) {
                    setState(() {
                      _filter = filter;
                    });
                  },
                ),
              Expanded(
                child: _buildBody(
                  filteredRides,
                  showFilters,
                  l10n,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  PreferredSizeWidget _buildAppBar(
    BuildContext context,
    AppLocalizations l10n,
    bool isArabic,
  ) {
    return AppBar(
      toolbarHeight: 68,
      backgroundColor: _TripsColors.surface,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: true,
      title: Text(
        l10n.tripHistory,
        style: const TextStyle(
          color: _TripsColors.textPrimary,
          fontSize: 21,
          fontWeight: FontWeight.w800,
          letterSpacing: -0.3,
        ),
      ),
      leadingWidth: 64,
      leading: IconButton(
        tooltip: l10n.backTooltip,
        onPressed: () => Navigator.of(context).maybePop(),
        splashRadius: 24,
        icon: Icon(
          isArabic
              ? Icons.chevron_right_rounded
              : Icons.chevron_left_rounded,
          color: _TripsColors.textPrimary,
          size: 35,
        ),
      ),
      bottom: const PreferredSize(
        preferredSize: Size.fromHeight(6),
        child: ColoredBox(
          color: Color(0xFFF3F5F4),
          child: SizedBox(
            height: 6,
            width: double.infinity,
          ),
        ),
      ),
    );
  }

  Widget _buildBody(
    List<RideHistoryItem> rides,
    bool showFilters,
    AppLocalizations l10n,
  ) {
    if (widget.isLoading && widget.rides.isEmpty) {
      return const Center(
        child: SizedBox(
          width: 27,
          height: 27,
          child: CircularProgressIndicator(
            strokeWidth: 2.5,
            color: AppColors.primary,
          ),
        ),
      );
    }

    if (rides.isEmpty) {
      final emptyView = ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(
          horizontal: 20,
          vertical: 20,
        ),
        children: [
          SizedBox(
            height: 390,
            child: _EmptyTrips(
              isFiltered: widget.rides.isNotEmpty,
              l10n: l10n,
            ),
          ),
        ],
      );

      return _wrapRefresh(emptyView);
    }

    final list = ListView.separated(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(
        16,
        showFilters ? 3 : 19,
        16,
        30,
      ),
      itemCount: rides.length,
      separatorBuilder: (_, __) =>
          const SizedBox(height: 16),
      itemBuilder: (context, index) {
        final ride = rides[index];

        return _RideHistoryCard(
          ride: ride,
          l10n: l10n,
          onTap: widget.onRideTap == null
              ? null
              : () => widget.onRideTap!(ride),
        );
      },
    );

    return _wrapRefresh(list);
  }

  Widget _wrapRefresh(Widget child) {
    if (widget.onRefresh == null) {
      return child;
    }

    return RefreshIndicator(
      color: AppColors.primary,
      backgroundColor: Colors.white,
      onRefresh: widget.onRefresh!,
      child: child,
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Filter bar
// ─────────────────────────────────────────────────────────────────────────────

class _FilterBar extends StatelessWidget {
  const _FilterBar({
    required this.selected,
    required this.rides,
    required this.l10n,
    required this.onChanged,
  });

  final _TripsFilter selected;
  final List<RideHistoryItem> rides;
  final AppLocalizations l10n;
  final ValueChanged<_TripsFilter> onChanged;

  int _countFor(_TripsFilter filter) {
    return rides.where(filter.matches).length;
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      color: _TripsColors.surface,
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            for (final filter in _TripsFilter.values) ...[
              _FilterChip(
                label: filter.label(l10n),
                count: _countFor(filter),
                selected: selected == filter,
                onTap: () => onChanged(filter),
              ),
              const SizedBox(width: 9),
            ],
          ],
        ),
      ),
    );
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({
    required this.label,
    required this.count,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final int count;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final foreground = selected
        ? Colors.white
        : _TripsColors.chipIdleText;

    return Semantics(
      button: true,
      selected: selected,
      label: '$label، $count',
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeOut,
        decoration: BoxDecoration(
          color: selected
              ? AppColors.primary
              : _TripsColors.chipIdle,
          borderRadius: BorderRadius.circular(22),
          boxShadow: selected
              ? [
                  BoxShadow(
                    color: AppColors.primary.withValues(alpha: 0.17),
                    blurRadius: 9,
                    offset: const Offset(0, 3),
                  ),
                ]
              : const [],
        ),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(22),
            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: 15,
                vertical: 10,
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    label,
                    style: TextStyle(
                      color: foreground,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(width: 7),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 7,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: selected
                          ? Colors.white.withValues(alpha: 0.22)
                          : const Color(0xFFE6EBE9),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      '$count',
                      style: TextStyle(
                        color: foreground,
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        fontFeatures: _tabularFigures,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Ride card
// ─────────────────────────────────────────────────────────────────────────────

class _RideHistoryCard extends StatelessWidget {
  const _RideHistoryCard({
    required this.ride,
    required this.l10n,
    this.onTap,
  });

  final RideHistoryItem ride;
  final AppLocalizations l10n;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final statusColor = ride.isCompleted
        ? _TripsColors.completed
        : _TripsColors.cancelled;

    final statusLabel = ride.isCompleted
        ? l10n.completed
        : l10n.cancelled;

    final price = ride.price.toStringAsFixed(1);

    return Semantics(
      container: true,
      label: l10n.tripAccessibilityLabel(
        statusLabel,
        ride.pickup,
        ride.destination,
        '$price ${l10n.currencyLYD}',
      ),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: _TripsColors.surface,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(
            color: _TripsColors.cardBorder,
            width: 1,
          ),
          boxShadow: const [
            BoxShadow(
              color: Color(0x10172220),
              blurRadius: 18,
              spreadRadius: 0,
              offset: Offset(0, 6),
            ),
            BoxShadow(
              color: Color(0x05000000),
              blurRadius: 4,
              offset: Offset(0, 1),
            ),
          ],
        ),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(22),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(
                15,
                17,
                15,
                14,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Expanded(
                          flex: 13,
                          child: _RouteDetails(
                            pickup: ride.pickup,
                            destination: ride.destination,
                          ),
                        ),
                        const VerticalDivider(
                          width: 22,
                          thickness: 1,
                          indent: 3,
                          endIndent: 3,
                          color: _TripsColors.divider,
                        ),
                        Expanded(
                          flex: 9,
                          child: _PriceDetails(
                            price: ride.price,
                            rating: ride.hasRating
                                ? ride.rating
                                : null,
                            l10n: l10n,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 13),
                  Container(
                    height: 1,
                    color: const Color(0xFFF1F3F2),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: Row(
                          children: [
                            const Icon(
                              Icons.access_time_rounded,
                              color: _TripsColors.textSecondary,
                              size: 15,
                            ),
                            const SizedBox(width: 6),
                            Flexible(
                              child: Text(
                                _formatDate(l10n, ride.date),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                textDirection: TextDirection.ltr,
                                style: const TextStyle(
                                  color: _TripsColors.textSecondary,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w500,
                                  fontFeatures: _tabularFigures,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      _StatusLabel(
                        label: statusLabel,
                        color: statusColor,
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _StatusLabel extends StatelessWidget {
  const _StatusLabel({
    required this.label,
    required this.color,
  });

  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: 10,
        vertical: 5,
      ),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.09),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(
              color: color,
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 6),
          Text(
            label,
            style: TextStyle(
              color: color,
              fontSize: 11.5,
              fontWeight: FontWeight.w800,
            ),
          ),
        ],
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Route details
// ─────────────────────────────────────────────────────────────────────────────

class _RouteDetails extends StatelessWidget {
  const _RouteDetails({
    required this.pickup,
    required this.destination,
  });

  final String pickup;
  final String destination;

  static const TextStyle _routeTextStyle = TextStyle(
    color: _TripsColors.textRoute,
    fontSize: 13.5,
    fontWeight: FontWeight.w700,
    height: 1.4,
  );

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        const SizedBox(
          width: 22,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              _PickupMarker(),
              Padding(
                padding: EdgeInsets.symmetric(vertical: 4),
                child: CustomPaint(
                  size: Size(2, 29),
                  painter: _DottedLinePainter(),
                ),
              ),
              _DestinationMarker(),
            ],
          ),
        ),
        const SizedBox(width: 9),
        Expanded(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                pickup,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.start,
                style: _routeTextStyle,
              ),
              const SizedBox(height: 12),
              Text(
                destination,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.start,
                style: _routeTextStyle,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Route markers
// ─────────────────────────────────────────────────────────────────────────────

class _PickupMarker extends StatelessWidget {
  const _PickupMarker();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 21,
      height: 21,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: _TripsColors.pickup.withValues(alpha: 0.13),
        shape: BoxShape.circle,
      ),
      child: Container(
        width: 12,
        height: 12,
        alignment: Alignment.center,
        decoration: const BoxDecoration(
          color: _TripsColors.pickup,
          shape: BoxShape.circle,
        ),
        child: Container(
          width: 4,
          height: 4,
          decoration: const BoxDecoration(
            color: Colors.white,
            shape: BoxShape.circle,
          ),
        ),
      ),
    );
  }
}

class _DestinationMarker extends StatelessWidget {
  const _DestinationMarker();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 21,
      height: 21,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: _TripsColors.destination,
        shape: BoxShape.circle,
        border: Border.all(
          color: _TripsColors.destination.withValues(alpha: 0.2),
          width: 2,
        ),
        boxShadow: [
          BoxShadow(
            color: _TripsColors.destination.withValues(alpha: 0.12),
            blurRadius: 5,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: const Icon(
        Icons.keyboard_arrow_down_rounded,
        color: Colors.white,
        size: 15,
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Dotted route line
// ─────────────────────────────────────────────────────────────────────────────

class _DottedLinePainter extends CustomPainter {
  const _DottedLinePainter();

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = _TripsColors.dotted
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round;

    const double dashHeight = 2.8;
    const double gap = 4.0;

    final double centerX = size.width / 2;

    for (
      double y = 0;
      y < size.height;
      y += dashHeight + gap
    ) {
      final double endY =
          (y + dashHeight).clamp(0.0, size.height).toDouble();

      canvas.drawLine(
        Offset(centerX, y),
        Offset(centerX, endY),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(
    covariant _DottedLinePainter oldDelegate,
  ) {
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Price and rating
// ─────────────────────────────────────────────────────────────────────────────

class _PriceDetails extends StatelessWidget {
  const _PriceDetails({
    required this.price,
    required this.rating,
    required this.l10n,
  });

  final double price;
  final double? rating;
  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Text(
          l10n.price,
          style: const TextStyle(
            color: _TripsColors.textLabel,
            fontSize: 12,
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 7),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Row(
            textDirection: TextDirection.ltr,
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text(
                l10n.currencyLYD,
                style: const TextStyle(
                  color: _TripsColors.pickup,
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(width: 5),
              Text(
                price.toStringAsFixed(1),
                style: const TextStyle(
                  color: _TripsColors.textPrice,
                  fontSize: 32,
                  fontWeight: FontWeight.w500,
                  letterSpacing: -1.1,
                  fontFeatures: _tabularFigures,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 7),
        if (rating != null)
          _StarRating(
            rating: rating!,
            l10n: l10n,
          )
        else
          const SizedBox(height: 14),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Star rating
// ─────────────────────────────────────────────────────────────────────────────

class _StarRating extends StatelessWidget {
  const _StarRating({
    required this.rating,
    required this.l10n,
  });

  final double rating;
  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final value = rating.clamp(0.0, 5.0).toDouble();

    return Semantics(
      label: l10n.ratingOutOfFive(
        value.toStringAsFixed(1),
      ),
      child: ExcludeSemantics(
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          textDirection: TextDirection.ltr,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              value.toStringAsFixed(1),
              style: const TextStyle(
                color: _TripsColors.textSecondary,
                fontSize: 10.5,
                fontWeight: FontWeight.w600,
                fontFeatures: _tabularFigures,
              ),
            ),
            const SizedBox(width: 4),
            for (var index = 0; index < 5; index++)
              _buildStar(value - index),
          ],
        ),
      ),
    );
  }

  Widget _buildStar(double fill) {
    const double size = 14;

    if (fill >= 0.75) {
      return const Icon(
        Icons.star_rounded,
        size: size,
        color: _TripsColors.starActive,
      );
    }

    if (fill >= 0.25) {
      return const Icon(
        Icons.star_half_rounded,
        size: size,
        color: _TripsColors.starActive,
      );
    }

    return const Icon(
      Icons.star_rounded,
      size: size,
      color: _TripsColors.starInactive,
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Empty state
// ─────────────────────────────────────────────────────────────────────────────

class _EmptyTrips extends StatelessWidget {
  const _EmptyTrips({
    required this.isFiltered,
    required this.l10n,
  });

  final bool isFiltered;
  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 22),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 116,
              height: 116,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.08),
                shape: BoxShape.circle,
              ),
              child: Container(
                width: 84,
                height: 84,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.13),
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.route_rounded,
                  color: AppColors.primary,
                  size: 43,
                ),
              ),
            ),
            const SizedBox(height: 25),
            Text(
              isFiltered
                  ? l10n.noTripsInFilter
                  : l10n.noTripsYet,
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: _TripsColors.textPrimary,
                fontSize: 19,
                fontWeight: FontWeight.w800,
                height: 1.5,
              ),
            ),
            const SizedBox(height: 10),
            Text(
              isFiltered
                  ? l10n.tripsFilterEmptyDescription
                  : l10n.tripsEmptyDescription,
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: _TripsColors.textSecondary,
                fontSize: 14,
                fontWeight: FontWeight.w400,
                height: 1.9,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
