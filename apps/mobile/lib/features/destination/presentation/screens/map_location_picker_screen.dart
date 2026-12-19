import 'package:flutter/material.dart';
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../../../../core/config/app_config.dart';
import '../../../../core/language/language_controller.dart';
import '../../data/models/location_point.dart';
import '../../data/services/mapbox_geocoding_service.dart';

class MapLocationPickerScreen extends StatefulWidget {
  const MapLocationPickerScreen({
    super.key,
    required this.initialLatitude,
    required this.initialLongitude,
  });

  final double initialLatitude;
  final double initialLongitude;

  @override
  State<MapLocationPickerScreen> createState() =>
      _MapLocationPickerScreenState();
}

class _MapLocationPickerScreenState
    extends State<MapLocationPickerScreen> {
  static const Color _turquoise = Color(0xFF55B9AD);
  static const Color _ink = Color(0xFF252638);

  MapboxMap? _mapboxMap;

  bool _isMapReady = false;
  bool _isConfirming = false;

  @override
  void initState() {
    super.initState();
    MapboxOptions.setAccessToken(AppConfig.mapboxAccessToken);
  }

  void _onMapCreated(MapboxMap mapboxMap) {
    _mapboxMap = mapboxMap;

    if (mounted) {
      setState(() {
        _isMapReady = true;
      });
    }
  }

  Future<void> _confirmLocation() async {
    final map = _mapboxMap;

    if (map == null || _isConfirming) return;

    final strings = AppLocalizations.of(context);
    final languageCode =
        LanguageController.instance.locale.languageCode;

    setState(() {
      _isConfirming = true;
    });

    try {
      final cameraState = await map.getCameraState();
      final coordinates = cameraState.center.coordinates;

      final longitude = coordinates.lng.toDouble();
      final latitude = coordinates.lat.toDouble();

      if (!longitude.isFinite ||
          !latitude.isFinite ||
          longitude < -180 ||
          longitude > 180 ||
          latitude < -90 ||
          latitude > 90) {
        throw FormatException(strings.invalidCoordinates);
      }

      MapboxPlace? place;

      try {
        place = await MapboxGeocodingService.reverse(
          longitude: longitude,
          latitude: latitude,
          languageCode: languageCode,
        );
      } catch (_) {
        // نحتفظ بالإحداثيات حتى لو تعذر جلب العنوان.
      }

      if (!mounted) return;

      final location = LocationPoint(
        name: place?.name ?? strings.selectedMapLocation,
        address: place?.fullAddress ?? strings.selectedMapLocation,
        latitude: latitude,
        longitude: longitude,
        mapboxId: place?.id,
      );

      Navigator.of(context).pop(location);
    } catch (_) {
      if (!mounted) return;

      _showMessage(strings.locationSelectionFailed);

      setState(() {
        _isConfirming = false;
      });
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
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppLocalizations.of(context);
    final isRtl = Directionality.of(context) == TextDirection.rtl;

    return Scaffold(
      backgroundColor: Colors.white,
      body: Stack(
        children: [
          Positioned.fill(
            child: MapWidget(
              key: const ValueKey('mishwar-location-picker-map'),
              styleUri: MapboxStyles.MAPBOX_STREETS,
              viewport: CameraViewportState(
                center: Point(
                  coordinates: Position(
                    widget.initialLongitude,
                    widget.initialLatitude,
                  ),
                ),
                zoom: 15.5,
                bearing: 0,
                pitch: 0,
              ),
              onMapCreated: _onMapCreated,
            ),
          ),
          SafeArea(
            child: Align(
              alignment: AlignmentDirectional.topEnd,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Material(
                  color: Colors.white,
                  shape: const CircleBorder(),
                  elevation: 4,
                  child: IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    tooltip: strings.backTooltip,
                    icon: Icon(
                      isRtl
                          ? Icons.arrow_forward_rounded
                          : Icons.arrow_back_rounded,
                      color: _ink,
                      size: 25,
                    ),
                  ),
                ),
              ),
            ),
          ),
          const IgnorePointer(
            child: Center(
              child: Padding(
                padding: EdgeInsets.only(bottom: 30),
                child: Icon(
                  Icons.location_on,
                  color: _turquoise,
                  size: 48,
                  shadows: [
                    Shadow(
                      color: Colors.black26,
                      blurRadius: 5,
                      offset: Offset(0, 2),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Positioned(
            top: MediaQuery.of(context).padding.top + 76,
            left: 24,
            right: 24,
            child: IgnorePointer(
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  boxShadow: const [
                    BoxShadow(
                      color: Color(0x18000000),
                      blurRadius: 12,
                      offset: Offset(0, 3),
                    ),
                  ],
                ),
                child: Text(
                  strings.moveMapToSelectLocation,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: _ink,
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            left: 18,
            right: 18,
            bottom: 0,
            child: SafeArea(
              top: false,
              child: Container(
                padding: const EdgeInsets.fromLTRB(18, 16, 18, 14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: const BorderRadius.vertical(
                    top: Radius.circular(22),
                  ),
                  boxShadow: const [
                    BoxShadow(
                      color: Color(0x1A000000),
                      blurRadius: 18,
                      offset: Offset(0, -4),
                    ),
                  ],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      strings.selectLocationPoint,
                      style: const TextStyle(
                        color: _ink,
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      height: 54,
                      child: ElevatedButton(
                        onPressed: !_isMapReady || _isConfirming
                            ? null
                            : _confirmLocation,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: _turquoise,
                          foregroundColor: Colors.white,
                          disabledBackgroundColor:
                              _turquoise.withValues(alpha: 0.45),
                          elevation: 0,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(15),
                          ),
                        ),
                        child: _isConfirming
                            ? const SizedBox(
                                width: 23,
                                height: 23,
                                child: CircularProgressIndicator(
                                  color: Colors.white,
                                  strokeWidth: 2.3,
                                ),
                              )
                            : Text(
                                strings.confirmLocation,
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          if (!_isMapReady)
            const Positioned.fill(
              child: IgnorePointer(
                child: Center(
                  child: CircularProgressIndicator(
                    color: _turquoise,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
