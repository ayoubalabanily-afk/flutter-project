import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart' as geo;
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../../../../core/config/app_config.dart';
import '../../../contact/presentation/screens/contact_screen.dart';
import '../../../destination/presentation/screens/destination_screen.dart';
import '../../../driver/presentation/screens/driver_home_screen.dart';
import '../../../help/presentation/screens/help_screen.dart';
import '../../../notifications/presentation/screens/notifications_screen.dart';
import '../../../profile/presentation/screens/profile_screen.dart';
import '../../../settings/presentation/screens/language_settings_screen.dart';
import '../../../trips/presentation/screens/trips_history_screen.dart';
import '../../../wallet/presentation/screens/wallet_screen.dart';
import '../widgets/mishwar_side_drawer.dart';

class HomeMapScreen extends StatefulWidget {
  const HomeMapScreen({
    super.key,
    this.onLogout,
  });

  final VoidCallback? onLogout;

  @override
  State<HomeMapScreen> createState() => _HomeMapScreenState();
}

class _HomeMapScreenState extends State<HomeMapScreen> {
  static const double _tripoliLatitude = 32.8872;
  static const double _tripoliLongitude = 13.1913;

  final GlobalKey<ScaffoldState> _scaffoldKey =
      GlobalKey<ScaffoldState>();

  MapboxMap? _mapboxMap;
  bool _isLocating = false;

  @override
  void initState() {
    super.initState();
    MapboxOptions.setAccessToken(AppConfig.mapboxAccessToken);
  }

  Future<void> _onMapCreated(MapboxMap mapboxMap) async {
    _mapboxMap = mapboxMap;

    await mapboxMap.scaleBar.updateSettings(
      ScaleBarSettings(enabled: false),
    );

    await _enableLocationPuck(mapboxMap);
    await _locateCurrentPosition(animateCamera: false);
  }

  Future<void> _enableLocationPuck(MapboxMap mapboxMap) async {
    try {
      await mapboxMap.location.updateSettings(
        LocationComponentSettings(
          enabled: true,
          pulsingEnabled: true,
        ),
      );
    } catch (_) {
      // تتم إعادة المحاولة عند تحديد الموقع.
    }
  }

  Future<void> _locateCurrentPosition({
    bool animateCamera = true,
  }) async {
    if (_isLocating) return;

    final map = _mapboxMap;
    if (map == null) return;

    setState(() => _isLocating = true);

    try {
      final serviceEnabled =
          await geo.Geolocator.isLocationServiceEnabled();

      if (!serviceEnabled) {
        if (animateCamera) {
          _showMessage(
            AppLocalizations.of(context).locationServiceDisabled,
          );
        }
        return;
      }

      var permission = await geo.Geolocator.checkPermission();

      if (permission == geo.LocationPermission.denied) {
        permission = await geo.Geolocator.requestPermission();
      }

      if (permission == geo.LocationPermission.denied) {
        if (animateCamera) {
          _showMessage(
            AppLocalizations.of(context).locationPermissionDenied,
          );
        }
        return;
      }

      if (permission == geo.LocationPermission.deniedForever) {
        if (animateCamera) {
          _showMessage(
            AppLocalizations.of(context)
                .locationPermissionPermanentlyDenied,
          );
        }
        return;
      }

      final position = await geo.Geolocator.getCurrentPosition(
        locationSettings: const geo.LocationSettings(
          accuracy: geo.LocationAccuracy.high,
          timeLimit: Duration(seconds: 20),
        ),
      );

      if (!mounted) return;

      await _enableLocationPuck(map);

      final targetCenter = Point(
        coordinates: Position(
          position.longitude,
          position.latitude,
        ),
      );

      if (animateCamera) {
        await map.flyTo(
          CameraOptions(
            center: targetCenter,
            zoom: 15.5,
          ),
          MapAnimationOptions(duration: 900),
        );
      } else {
        await map.setCamera(
          CameraOptions(
            center: targetCenter,
            zoom: 15.0,
          ),
        );
      }
    } catch (_) {
      if (animateCamera && mounted) {
        _showMessage(
          AppLocalizations.of(context).currentLocationError,
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isLocating = false);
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
          backgroundColor: const Color(0xFF202333),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      );
  }

  void _showPendingFeature(String feature) {
    final l10n = AppLocalizations.of(context);
    _showMessage(l10n.featureComingSoon(feature));
  }

  Future<void> _confirmLogout() async {
    final l10n = AppLocalizations.of(context);

    _closeDrawer();

    final shouldLogout = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          title: Text(l10n.logout),
          actions: [
            TextButton(
              onPressed: () {
                Navigator.of(dialogContext).pop(false);
              },
              child: Text(l10n.cancel),
            ),
            FilledButton(
              onPressed: () {
                Navigator.of(dialogContext).pop(true);
              },
              child: Text(l10n.confirm),
            ),
          ],
        );
      },
    );

    if (!mounted || shouldLogout != true) return;

    widget.onLogout?.call();
  }

  void _openDestinationScreen() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const DestinationScreen(),
      ),
    );
  }

  void _openContactScreen() {
    _closeDrawer();

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const ContactScreen(),
      ),
    );
  }

  void _openHelpScreen() {
    _closeDrawer();

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => HelpScreen(
          onViewAllTrips: _openTripsHistoryFromHelp,
        ),
      ),
    );
  }

  void _openTripsHistoryFromHelp() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const TripsHistoryScreen(),
      ),
    );
  }

  void _openProfileScreen() {
    _closeDrawer();

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const ProfileScreen(),
      ),
    );
  }

  void _openWalletScreen() {
    _closeDrawer();

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const WalletScreen(),
      ),
    );
  }

  void _openNotificationsScreen() {
    _closeDrawer();

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const NotificationsScreen(),
      ),
    );
  }

  void _openTripsHistoryScreen() {
    _closeDrawer();

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const TripsHistoryScreen(),
      ),
    );
  }

  void _openLanguageSettingsScreen() {
    _closeDrawer();

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const LanguageSettingsScreen(),
      ),
    );
  }

  void _openDriverHomeScreen() {
    _closeDrawer();

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const DriverHomeScreen(),
      ),
    );
  }

  void _closeDrawer() {
    _scaffoldKey.currentState?.closeDrawer();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);

    final sideDrawer = MishwarSideDrawer(
      onProfileTap: _openProfileScreen,
      onHomeTap: _closeDrawer,
      onWalletTap: _openWalletScreen,
      onNotificationsTap: _openNotificationsScreen,
      onTripsTap: _openTripsHistoryScreen,
      onHelpTap: _openHelpScreen,
      onLanguageTap: _openLanguageSettingsScreen,
      onContactTap: _openContactScreen,
      onLogoutTap: _confirmLogout,
      onSwitchToDriverTap: _openDriverHomeScreen,
    );

    return Scaffold(
      key: _scaffoldKey,
      backgroundColor: const Color(0xFFF5F6F7),
      drawer: sideDrawer,
      body: Stack(
        fit: StackFit.expand,
        children: [
          MapWidget(
            key: const ValueKey('mishwar-home-map'),
            styleUri: MapboxStyles.MAPBOX_STREETS,
            viewport: CameraViewportState(
              center: Point(
                coordinates: Position(
                  _tripoliLongitude,
                  _tripoliLatitude,
                ),
              ),
              zoom: 12.5,
              bearing: 0,
              pitch: 0,
            ),
            onMapCreated: _onMapCreated,
          ),
          SafeArea(
            child: Stack(
              children: [
                PositionedDirectional(
                  top: 16,
                  start: 18,
                  child: Builder(
                    builder: (context) => _FloatingButton(
                      icon: Icons.menu_rounded,
                      size: 56,
                      iconSize: 25,
                      onPressed: () {
                        Scaffold.of(context).openDrawer();
                      },
                    ),
                  ),
                ),
                PositionedDirectional(
                  end: 18,
                  bottom: 148,
                  child: Column(
                    children: [
                      _FloatingButton(
                        icon: Icons.headset_mic_rounded,
                        size: 56,
                        iconSize: 25,
                        iconColor: const Color(0xFF55B9AD),
                        onPressed: () =>
                            _showPendingFeature(l10n.support),
                      ),
                      const SizedBox(height: 14),
                      _FloatingButton(
                        icon: Icons.navigation_rounded,
                        size: 56,
                        iconSize: 24,
                        iconColor: const Color(0xFF2864E8),
                        onPressed: () => _locateCurrentPosition(),
                        isLoading: _isLocating,
                      ),
                    ],
                  ),
                ),
                Positioned(
                  left: 18,
                  right: 18,
                  bottom: 18,
                  child: _DestinationBar(
                    onPressed: _openDestinationScreen,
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

class _FloatingButton extends StatelessWidget {
  const _FloatingButton({
    required this.icon,
    required this.onPressed,
    this.iconColor = const Color(0xFF252638),
    this.size = 56,
    this.iconSize = 25,
    this.isLoading = false,
  });

  final IconData icon;
  final VoidCallback onPressed;
  final Color iconColor;
  final double size;
  final double iconSize;
  final bool isLoading;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: const BoxDecoration(
        color: Colors.white,
        shape: BoxShape.circle,
        boxShadow: [
          BoxShadow(
            color: Color(0x1A0A1128),
            blurRadius: 14,
            offset: Offset(0, 4),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        shape: const CircleBorder(),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: isLoading ? null : onPressed,
          child: Center(
            child: isLoading
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(
                      strokeWidth: 2.2,
                    ),
                  )
                : Icon(
                    icon,
                    color: iconColor,
                    size: iconSize,
                  ),
          ),
        ),
      ),
    );
  }
}

class _DestinationBar extends StatelessWidget {
  const _DestinationBar({
    required this.onPressed,
  });

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);

    return Container(
      height: 70,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: const Color(0xFFECEEF2),
          width: 1,
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x1C0A1128),
            blurRadius: 18,
            offset: Offset(0, 6),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(22),
        child: InkWell(
          onTap: onPressed,
          borderRadius: BorderRadius.circular(22),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: Row(
              children: [
                const Icon(
                  Icons.search_rounded,
                  color: Color(0xFF252638),
                  size: 28,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Text(
                    l10n.destinationPrompt,
                    textAlign: TextAlign.start,
                    style: const TextStyle(
                      color: Color(0xFF252638),
                      fontSize: 19,
                      fontWeight: FontWeight.w500,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
