import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart' as geo;
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../../../../core/config/app_config.dart';
import '../../../../core/theme/app_theme.dart';

class DriverHomeScreen extends StatefulWidget {
  const DriverHomeScreen({
    super.key,
    this.avatarUrl,
  });

  final String? avatarUrl;

  @override
  State<DriverHomeScreen> createState() => _DriverHomeScreenState();
}

class _DriverHomeScreenState extends State<DriverHomeScreen> {
  static const double _tripoliLatitude = 32.8872;
  static const double _tripoliLongitude = 13.1913;

  static const Color _navy = Color(0xFF0A2942);
  static const Color _turquoise = AppColors.primary;
  static const Color _mutedText = AppColors.textSecondary;
  static const Color _inactive = Color(0xFFAAAEB8);
  static const Color _trackOff = Color(0xFFE4E8EB);
  static const Color _surface = Color(0xFFF9FAFA);
  static const Color _locationBlue = Color(0xFF2864E8);

  // تفعيل البطاقتين لاحقاً بعد ربط لوحة الإدارة.
  static const bool _showDriverOffers = false;

  MapboxMap? _mapboxMap;

  bool _isLocating = false;
  bool _isOnline = false;

  static const int _selectedNavIndex = 0;

  @override
  void initState() {
    super.initState();

    if (AppConfig.isMapboxConfigured) {
      MapboxOptions.setAccessToken(
        AppConfig.mapboxAccessToken,
      );
    }
  }

  String _text(
    BuildContext context, {
    required String ar,
    required String en,
    required String fr,
  }) {
    switch (Localizations.localeOf(context).languageCode) {
      case 'en':
        return en;
      case 'fr':
        return fr;
      default:
        return ar;
    }
  }

  Future<void> _onMapCreated(MapboxMap mapboxMap) async {
    _mapboxMap = mapboxMap;

    await mapboxMap.scaleBar.updateSettings(
      ScaleBarSettings(enabled: false),
    );

    await mapboxMap.compass.updateSettings(
      CompassSettings(enabled: false),
    );

    try {
      await mapboxMap.location.updateSettings(
        LocationComponentSettings(
          enabled: true,
          pulsingEnabled: true,
          puckBearingEnabled: true,
        ),
      );
    } catch (_) {
      // عرض الموقع يعتمد على صلاحيات الموقع من النظام.
    }
  }

  Future<void> _locateCurrentPosition() async {
    final map = _mapboxMap;

    if (map == null || _isLocating) {
      return;
    }

    final l10n = AppLocalizations.of(context);

    setState(() {
      _isLocating = true;
    });

    try {
      final serviceEnabled =
          await geo.Geolocator.isLocationServiceEnabled();

      if (!serviceEnabled) {
        _showMessage(l10n.locationServiceDisabled);
        return;
      }

      var permission = await geo.Geolocator.checkPermission();

      if (permission == geo.LocationPermission.denied) {
        permission = await geo.Geolocator.requestPermission();
      }

      if (permission == geo.LocationPermission.denied) {
        _showMessage(l10n.locationPermissionDenied);
        return;
      }

      if (permission == geo.LocationPermission.deniedForever) {
        _showMessage(
          l10n.locationPermissionPermanentlyDenied,
        );
        return;
      }

      final position = await geo.Geolocator.getCurrentPosition(
        locationSettings: const geo.LocationSettings(
          accuracy: geo.LocationAccuracy.high,
          timeLimit: Duration(seconds: 20),
        ),
      );

      if (!mounted) return;

      await map.flyTo(
        CameraOptions(
          center: Point(
            coordinates: Position(
              position.longitude,
              position.latitude,
            ),
          ),
          zoom: 15.5,
        ),
        MapAnimationOptions(duration: 900),
      );
    } catch (_) {
      if (mounted) {
        _showMessage(l10n.currentLocationError);
      }
    } finally {
      if (mounted) {
        setState(() {
          _isLocating = false;
        });
      }
    }
  }

  void _showMessage(String message) {
    if (!mounted) return;

    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          behavior: SnackBarBehavior.floating,
          backgroundColor: _navy,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      );
  }

  void _showUnavailableMessage() {
    _showMessage(
      _text(
        context,
        ar: 'ستتوفر هذه الخدمة بعد ربط نظام السائق.',
        en: 'This service will be available after driver services are connected.',
        fr: 'Ce service sera disponible après la connexion des services chauffeur.',
      ),
    );
  }

  void _handleOnlineSwitch() {
    _showMessage(
      _text(
        context,
        ar: 'سيتم تفعيل استقبال الرحلات بعد ربط نظام السائق.',
        en: 'Ride reception will be enabled after the driver system is connected.',
        fr: 'La réception des courses sera activée après la connexion du système chauffeur.',
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: Column(
          children: [
            _buildTopBar(context),
            Expanded(
              child: Stack(
                children: [
                  Positioned.fill(
                    child: _buildMap(),
                  ),
                  PositionedDirectional(
                    end: 18,
                    bottom: 28,
                    child: _buildLocationButton(),
                  ),
                ],
              ),
            ),
            _buildDriverPanel(context),
            _buildBottomNavigation(context),
          ],
        ),
      ),
    );
  }

  // الشريط العلوي

  Widget _buildTopBar(BuildContext context) {
    return Container(
      height: 64,
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 18),
      color: Colors.white,
      child: Row(
        children: [
          const SizedBox(width: 44),
          const Spacer(),
          _buildOnlineSwitch(),
          const Spacer(),
          _buildAvatar(),
        ],
      ),
    );
  }

  Widget _buildOnlineSwitch() {
    const double height = 36;

    return GestureDetector(
      onTap: _handleOnlineSwitch,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 240),
        curve: Curves.easeOutCubic,
        width: 72,
        height: height,
        decoration: BoxDecoration(
          color: _isOnline ? _turquoise : _trackOff,
          borderRadius: BorderRadius.circular(height),
        ),
        child: AnimatedAlign(
          duration: const Duration(milliseconds: 240),
          curve: Curves.easeOutCubic,
          alignment: _isOnline
              ? AlignmentDirectional.centerEnd
              : AlignmentDirectional.centerStart,
          child: Container(
            width: height,
            height: height,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
              border: Border.all(
                color: _isOnline ? _turquoise : _trackOff,
                width: 1.5,
              ),
            ),
            child: CustomPaint(
              size: const ui.Size(22, 22),
              painter: _SteeringWheelPainter(
                color: _isOnline ? _turquoise : _navy,
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildAvatar() {
    final url = widget.avatarUrl;

    return InkWell(
      onTap: _showUnavailableMessage,
      customBorder: const CircleBorder(),
      child: Container(
        width: 44,
        height: 44,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: AppColors.primary.withValues(alpha: 0.12),
          image: (url != null && url.isNotEmpty)
              ? DecorationImage(
                  image: NetworkImage(url),
                  fit: BoxFit.cover,
                )
              : null,
        ),
        child: url == null || url.isEmpty
            ? const Icon(
                Icons.person_rounded,
                color: _turquoise,
                size: 27,
              )
            : null,
      ),
    );
  }

  // الخريطة

  Widget _buildMap() {
    if (!AppConfig.isMapboxConfigured) {
      return Container(
        color: const Color(0xFFEAEFF0),
        alignment: Alignment.center,
        child: Text(
          _text(
            context,
            ar: 'الخريطة غير متاحة حالياً',
            en: 'Map is currently unavailable',
            fr: 'La carte est actuellement indisponible',
          ),
          style: const TextStyle(
            color: _navy,
            fontSize: 15,
            fontWeight: FontWeight.w500,
          ),
        ),
      );
    }

    return MapWidget(
      key: const ValueKey('mishwar-driver-map'),
      styleUri: MapboxStyles.MAPBOX_STREETS,
      viewport: CameraViewportState(
        center: Point(
          coordinates: Position(
            _tripoliLongitude,
            _tripoliLatitude,
          ),
        ),
        zoom: 13.0,
        bearing: 0,
        pitch: 0,
      ),
      onMapCreated: _onMapCreated,
    );
  }

  Widget _buildLocationButton() {
    return Container(
      width: 52,
      height: 52,
      decoration: const BoxDecoration(
        color: Colors.white,
        shape: BoxShape.circle,
        boxShadow: [
          BoxShadow(
            color: Color(0x26000000),
            blurRadius: 18,
            offset: Offset(0, 6),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        shape: const CircleBorder(),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: _isLocating ? null : _locateCurrentPosition,
          child: Center(
            child: _isLocating
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(
                      strokeWidth: 2.2,
                      color: _locationBlue,
                    ),
                  )
                : const Icon(
                    Icons.navigation_rounded,
                    color: _locationBlue,
                    size: 26,
                  ),
          ),
        ),
      ),
    );
  }

  // اللوحة السفلية

  Widget _buildDriverPanel(BuildContext context) {
    return Container(
      width: double.infinity,
      decoration: const BoxDecoration(
        color: _surface,
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(22),
        ),
        boxShadow: [
          BoxShadow(
            color: Color(0x140A2942),
            blurRadius: 16,
            offset: Offset(0, -4),
          ),
        ],
      ),
      padding: const EdgeInsets.fromLTRB(10, 20, 10, 14),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            _text(
              context,
              ar: 'أنت غير متصل',
              en: 'You are offline',
              fr: 'Vous êtes hors ligne',
            ),
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: _navy,
              fontSize: 24,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 14),
          Container(
            height: 1,
            margin: const EdgeInsets.symmetric(horizontal: 6),
            color: AppColors.border,
          ),

          // البطاقات محفوظة ومخفية مؤقتاً حتى ربط لوحة الإدارة.
          if (_showDriverOffers) ...[
            const SizedBox(height: 14),
            _buildOfferCard(
              leading: const Icon(
                Icons.trending_up_rounded,
                color: _turquoise,
                size: 30,
              ),
              title: _text(
                context,
                ar: 'تفعيل الأولوية',
                en: 'Activate priority',
                fr: 'Activer la priorité',
              ),
              subtitle: _text(
                context,
                ar: 'لا توجد عروض متاحة حالياً',
                en: 'No offers are currently available',
                fr: 'Aucune offre disponible actuellement',
              ),
            ),
            const SizedBox(height: 10),
            _buildOfferCard(
              leading: const _CoinIcon(
                color: _turquoise,
              ),
              title: _text(
                context,
                ar: 'عروض العمولة',
                en: 'Commission offers',
                fr: 'Offres de commission',
              ),
              subtitle: _text(
                context,
                ar: 'ستظهر العروض عند توفرها',
                en: 'Offers will appear when available',
                fr: 'Les offres apparaîtront lorsqu’elles seront disponibles',
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildOfferCard({
    required Widget leading,
    required String title,
    required String subtitle,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: AppColors.border,
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x120A2942),
            blurRadius: 8,
            offset: Offset(0, 3),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          onTap: _showUnavailableMessage,
          borderRadius: BorderRadius.circular(14),
          child: Container(
            width: double.infinity,
            constraints: const BoxConstraints(
              minHeight: 62,
            ),
            padding: const EdgeInsets.symmetric(
              horizontal: 14,
              vertical: 10,
            ),
            child: Row(
              children: [
                leading,
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        title,
                        style: const TextStyle(
                          color: AppColors.textPrimary,
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        subtitle,
                        style: const TextStyle(
                          color: _mutedText,
                          fontSize: 12,
                          height: 1.3,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                const Icon(
                  Icons.arrow_forward_ios_rounded,
                  color: _turquoise,
                  size: 15,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // شريط التنقل السفلي

  Widget _buildBottomNavigation(BuildContext context) {
    return Container(
      height: 64,
      width: double.infinity,
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(
          top: BorderSide(
            color: AppColors.border,
          ),
        ),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          _buildNavigationItem(
            index: 0,
            icon: Icons.directions_car_rounded,
            tooltip: _text(
              context,
              ar: 'السيارة',
              en: 'Vehicle',
              fr: 'Véhicule',
            ),
          ),
          _buildNavigationItem(
            index: 1,
            icon: Icons.attach_money_rounded,
            tooltip: _text(
              context,
              ar: 'الأرباح',
              en: 'Earnings',
              fr: 'Revenus',
            ),
          ),
          _buildNavigationItem(
            index: 2,
            icon: Icons.notifications_rounded,
            tooltip: _text(
              context,
              ar: 'الإشعارات',
              en: 'Notifications',
              fr: 'Notifications',
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildNavigationItem({
    required int index,
    required IconData icon,
    required String tooltip,
  }) {
    final selected = _selectedNavIndex == index;

    return Expanded(
      child: Tooltip(
        message: tooltip,
        child: InkWell(
          onTap: index == _selectedNavIndex
              ? null
              : _showUnavailableMessage,
          child: SizedBox(
            height: double.infinity,
            child: Center(
              child: Icon(
                icon,
                size: 30,
                color: selected ? _turquoise : _inactive,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// رسام عجلة القيادة

class _SteeringWheelPainter extends CustomPainter {
  _SteeringWheelPainter({
    required this.color,
  });

  final Color color;

  @override
  void paint(ui.Canvas canvas, ui.Size size) {
    final center = size.center(Offset.zero);
    final radius = size.width / 2;
    final stroke = size.width * 0.11;

    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round;

    canvas.drawCircle(
      center,
      radius - stroke / 2,
      paint,
    );

    canvas.drawCircle(
      center,
      radius * 0.26,
      paint,
    );

    final hub = radius * 0.26;
    final outer = radius - stroke;

    canvas.drawLine(
      center + Offset(-hub, 0),
      center + Offset(-outer, 0),
      paint,
    );

    canvas.drawLine(
      center + Offset(hub, 0),
      center + Offset(outer, 0),
      paint,
    );

    canvas.drawLine(
      center + Offset(0, hub),
      center + Offset(0, outer),
      paint,
    );
  }

  @override
  bool shouldRepaint(
    covariant _SteeringWheelPainter oldDelegate,
  ) {
    return oldDelegate.color != color;
  }
}

// أيقونة العملة

class _CoinIcon extends StatelessWidget {
  const _CoinIcon({
    required this.color,
  });

  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 30,
      height: 30,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(
          color: color,
          width: 3,
        ),
      ),
      child: Text(
        r'$',
        style: TextStyle(
          color: color,
          fontSize: 15,
          fontWeight: FontWeight.w800,
          height: 1,
        ),
      ),
    );
  }
}
