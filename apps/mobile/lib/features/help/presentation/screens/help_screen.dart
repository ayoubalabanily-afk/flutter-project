import 'package:flutter/material.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../../../trips/presentation/screens/trips_history_screen.dart';

class HelpScreen extends StatelessWidget {
  const HelpScreen({
    super.key,
    this.lastTrip,
    this.onViewAllTrips,
  });

  final RideHistoryItem? lastTrip;
  final VoidCallback? onViewAllTrips;

  static const Color _primary = Color(0xFF55B9AD);
  static const Color _background = Color(0xFFFCFCFB);
  static const Color _textPrimary = Color(0xFF202B2A);
  static const Color _textSecondary = Color(0xFF7C8985);
  static const Color _border = Color(0xFFEDEFEE);

  void _showComingSoon(BuildContext context) {
    final l10n = AppLocalizations.of(context);

    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(l10n.helpComingSoon),
          behavior: SnackBarBehavior.floating,
        ),
      );
  }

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

    return '${date.day} ${months[date.month - 1]} '
        '· ${hour.toString().padLeft(2, '0')}:$minute $period';
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isArabic = l10n.localeName == 'ar';

    return Directionality(
      textDirection:
          isArabic ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        backgroundColor: _background,
        appBar: AppBar(
          backgroundColor: _background,
          surfaceTintColor: Colors.transparent,
          elevation: 0,
          centerTitle: false,
          title: Text(
            l10n.helpTitle,
            style: const TextStyle(
              color: _textPrimary,
              fontSize: 21,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        body: SafeArea(
          top: false,
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _buildIntro(l10n),
                const SizedBox(height: 24),
                _buildLastTripCard(context, l10n),
                const SizedBox(height: 14),
                _buildViewAllTripsButton(l10n),
                const SizedBox(height: 30),
                Text(
                  l10n.helpTopicsTitle,
                  style: const TextStyle(
                    color: _textPrimary,
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 7),
                Text(
                  l10n.helpChooseTopic,
                  style: const TextStyle(
                    color: _textSecondary,
                    fontSize: 13,
                    height: 1.6,
                  ),
                ),
                const SizedBox(height: 17),
                _buildTopicTile(
                  context,
                  icon: Icons.person_outline_rounded,
                  title: l10n.helpDriverNotes,
                ),
                const SizedBox(height: 11),
                _buildTopicTile(
                  context,
                  icon: Icons.directions_car_outlined,
                  title: l10n.helpVehicleCondition,
                ),
                const SizedBox(height: 11),
                _buildTopicTile(
                  context,
                  icon: Icons.support_agent_rounded,
                  title: l10n.helpAllIssues,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildIntro(AppLocalizations l10n) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(21),
      decoration: BoxDecoration(
        color: const Color(0xFFEFF8F6),
        borderRadius: BorderRadius.circular(22),
      ),
      child: Row(
        children: [
          Container(
            width: 54,
            height: 54,
            decoration: const BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
            ),
            child: const Icon(
              Icons.support_agent_rounded,
              color: _primary,
              size: 30,
            ),
          ),
          const SizedBox(width: 15),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.helpSubtitle,
                  style: const TextStyle(
                    color: _textPrimary,
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  l10n.helpChooseTopic,
                  style: const TextStyle(
                    color: _textSecondary,
                    fontSize: 12,
                    height: 1.5,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLastTripCard(
    BuildContext context,
    AppLocalizations l10n,
  ) {
    final ride = lastTrip;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(19),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: _border),
        boxShadow: const [
          BoxShadow(
            color: Color(0x080A1128),
            blurRadius: 16,
            offset: Offset(0, 5),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.route_rounded,
                color: _primary,
                size: 21,
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Text(
                  l10n.helpLastTripTitle,
                  style: const TextStyle(
                    color: _textPrimary,
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              if (ride != null)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: ride.isCompleted
                        ? const Color(0xFFEAF6F0)
                        : const Color(0xFFFFF0F0),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    ride.isCompleted
                        ? l10n.completed
                        : l10n.cancelled,
                    style: TextStyle(
                      color: ride.isCompleted
                          ? const Color(0xFF219568)
                          : const Color(0xFFD95763),
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 17),
          if (ride == null)
            _buildEmptyTrip(l10n)
          else
            _buildTripDetails(l10n, ride),
          const SizedBox(height: 16),
          const Divider(height: 1, color: _border),
          const SizedBox(height: 14),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Icon(
                Icons.info_outline_rounded,
                color: _textSecondary,
                size: 19,
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Text(
                  l10n.helpTripDisputeUnavailable,
                  style: const TextStyle(
                    color: _textSecondary,
                    fontSize: 12,
                    height: 1.6,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyTrip(AppLocalizations l10n) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(
        children: [
          Container(
            width: 45,
            height: 45,
            decoration: const BoxDecoration(
              color: Color(0xFFF3F6F5),
              shape: BoxShape.circle,
            ),
            child: const Icon(
              Icons.directions_car_outlined,
              color: _textSecondary,
              size: 23,
            ),
          ),
          const SizedBox(width: 13),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.helpNoLastTripTitle,
                  style: const TextStyle(
                    color: _textPrimary,
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  l10n.helpNoLastTripDescription,
                  style: const TextStyle(
                    color: _textSecondary,
                    fontSize: 12,
                    height: 1.6,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTripDetails(
    AppLocalizations l10n,
    RideHistoryItem ride,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _buildRouteRow(
          icon: Icons.trip_origin_rounded,
          color: const Color(0xFFE342A5),
          value: ride.pickup,
        ),
        Padding(
          padding: const EdgeInsetsDirectional.only(start: 9),
          child: Container(
            width: 1.5,
            height: 17,
            color: const Color(0xFFDDE4E1),
          ),
        ),
        _buildRouteRow(
          icon: Icons.location_on_rounded,
          color: const Color(0xFF285DBD),
          value: ride.destination,
        ),
        const SizedBox(height: 16),
        Row(
          children: [
            const Icon(
              Icons.calendar_today_rounded,
              color: _textSecondary,
              size: 16,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                _formatDate(l10n, ride.date),
                style: const TextStyle(
                  color: _textSecondary,
                  fontSize: 12,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
            Text(
              '${ride.price.toStringAsFixed(1)} ${l10n.currencyLYD}',
              textDirection: TextDirection.ltr,
              style: const TextStyle(
                color: _primary,
                fontSize: 15,
                fontWeight: FontWeight.w800,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildRouteRow({
    required IconData icon,
    required Color color,
    required String value,
  }) {
    return Row(
      children: [
        Icon(icon, color: color, size: 19),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            value,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              color: _textPrimary,
              fontSize: 13,
              fontWeight: FontWeight.w600,
              height: 1.5,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildViewAllTripsButton(AppLocalizations l10n) {
    return SizedBox(
      width: double.infinity,
      height: 52,
      child: OutlinedButton(
        onPressed: onViewAllTrips,
        style: OutlinedButton.styleFrom(
          foregroundColor: _primary,
          side: const BorderSide(color: _primary),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(15),
          ),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              l10n.helpViewAllTrips,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(width: 8),
            const Icon(
              Icons.arrow_forward_rounded,
              size: 18,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTopicTile(
    BuildContext context, {
    required IconData icon,
    required String title,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(17),
        border: Border.all(color: _border),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: () => _showComingSoon(context),
          borderRadius: BorderRadius.circular(17),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: 15,
              vertical: 16,
            ),
            child: Row(
              children: [
                Container(
                  width: 43,
                  height: 43,
                  decoration: BoxDecoration(
                    color: _primary.withValues(alpha: 0.10),
                    borderRadius: BorderRadius.circular(13),
                  ),
                  child: Icon(
                    icon,
                    color: _primary,
                    size: 22,
                  ),
                ),
                const SizedBox(width: 13),
                Expanded(
                  child: Text(
                    title,
                    style: const TextStyle(
                      color: _textPrimary,
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                const Icon(
                  Icons.chevron_right_rounded,
                  color: _textSecondary,
                  size: 22,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
