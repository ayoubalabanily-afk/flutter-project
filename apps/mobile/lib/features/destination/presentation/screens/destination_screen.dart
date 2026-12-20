import 'dart:async';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart' as geo;
import 'package:mishwar/l10n/app_localizations.dart';

import '../../../../core/language/language_controller.dart';
import '../../data/models/location_point.dart';
import '../../data/services/mapbox_geocoding_service.dart';
import 'map_location_picker_screen.dart';

enum _LocationField {
  pickup,
  destination,
  additionalDestination,
}

enum _SavedKind { home, work }

enum _RideCategory {
  economy,
  luxury,
  women,
  motorcycle,
  auction,
}

class _AdditionalDestination {
  final TextEditingController controller = TextEditingController();
  final FocusNode focusNode = FocusNode();

  LocationPoint? point;

  void dispose() {
    controller.dispose();
    focusNode.dispose();
  }
}

class DestinationScreen extends StatefulWidget {
  const DestinationScreen({
    super.key,
    this.homePlace,
    this.workPlace,
    this.onHomePlaceChanged,
    this.onWorkPlaceChanged,
  });

  final LocationPoint? homePlace;
  final LocationPoint? workPlace;

  final ValueChanged<LocationPoint>? onHomePlaceChanged;
  final ValueChanged<LocationPoint>? onWorkPlaceChanged;

  @override
  State<DestinationScreen> createState() => _DestinationScreenState();
}

class _DestinationScreenState extends State<DestinationScreen> {
  static const Color _primary = Color(0xFF55B9AD);
  static const Color _primaryHalo = Color(0xFFE1F4F1);
  static const Color _surfaceGray = Color(0xFFF2F2F4);
  static const Color _ink = Color(0xFF252638);
  static const Color _muted = Color(0xFF85858A);
  static const Color _hint = Color(0xFF6F6F75);
  static const Color _border = Color(0xFFDCDCE2);

  static const double _defaultLatitude = 32.8872;
  static const double _defaultLongitude = 13.1913;

  final TextEditingController _pickupController = TextEditingController();
  final TextEditingController _destinationController =
      TextEditingController();

  final FocusNode _destinationFocusNode = FocusNode();
  final FocusNode _pickupFocusNode = FocusNode();

  final List<_AdditionalDestination> _additionalDestinations = [];

  Timer? _searchDebounce;

  _LocationField _activeField = _LocationField.destination;
  int? _activeAdditionalIndex;

  int _searchRequestId = 0;

  LocationPoint? _pickupPoint;
  LocationPoint? _destinationPoint;
  LocationPoint? _currentLocationPoint;

  LocationPoint? _homePoint;
  LocationPoint? _workPoint;

  // الفئة المختارة تُحفظ داخل الشاشة.
  _RideCategory? _selectedRideCategory;

  List<MapboxPlace> _searchResults = [];

  bool _isLocating = true;
  bool _isSearching = false;
  bool _isOpeningMap = false;

  bool _pickupIsCurrent = true;
  bool _pickupEditing = false;

  String? _searchError;
  String? _locationError;

  TextEditingController get _activeController {
    switch (_activeField) {
      case _LocationField.pickup:
        return _pickupController;
      case _LocationField.destination:
        return _destinationController;
      case _LocationField.additionalDestination:
        return _activeAdditional?.controller ?? _destinationController;
    }
  }

  LocationPoint? get _activePoint {
    switch (_activeField) {
      case _LocationField.pickup:
        return _pickupPoint;
      case _LocationField.destination:
        return _destinationPoint;
      case _LocationField.additionalDestination:
        return _activeAdditional?.point;
    }
  }

  _AdditionalDestination? get _activeAdditional {
    if (_activeField != _LocationField.additionalDestination) return null;

    final index = _activeAdditionalIndex;

    if (index == null ||
        index < 0 ||
        index >= _additionalDestinations.length) {
      return null;
    }

    return _additionalDestinations[index];
  }

  bool get _showSavedPlaces =>
      _searchResults.isEmpty &&
      !_isSearching &&
      _searchError == null &&
      _activeController.text.trim().isEmpty;

  @override
  void initState() {
    super.initState();

    _homePoint = widget.homePlace;
    _workPoint = widget.workPlace;

    _loadCurrentLocation();

    _destinationFocusNode.addListener(() {
      if (_destinationFocusNode.hasFocus) {
        _setActiveField(_LocationField.destination);
      }
    });

    _pickupFocusNode.addListener(_onPickupFocusChanged);

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _destinationFocusNode.requestFocus();
    });
  }

  // ───────────────────────── الموقع الحالي ─────────────────────────

  Future<void> _loadCurrentLocation() async {
    String? localizedLocationError;

    try {
      final serviceEnabled =
          await geo.Geolocator.isLocationServiceEnabled();

      if (!serviceEnabled) {
        localizedLocationError =
            AppLocalizations.of(context).locationServiceDisabled;
        throw Exception(localizedLocationError);
      }

      var permission = await geo.Geolocator.checkPermission();

      if (permission == geo.LocationPermission.denied) {
        permission = await geo.Geolocator.requestPermission();
      }

      if (permission == geo.LocationPermission.denied) {
        localizedLocationError =
            AppLocalizations.of(context).locationPermissionDenied;
        throw Exception(localizedLocationError);
      }

      if (permission == geo.LocationPermission.deniedForever) {
        localizedLocationError =
            AppLocalizations.of(context).locationPermissionPermanentlyDenied;
        throw Exception(localizedLocationError);
      }

      final position = await geo.Geolocator.getCurrentPosition(
        locationSettings: const geo.LocationSettings(
          accuracy: geo.LocationAccuracy.high,
          timeLimit: Duration(seconds: 20),
        ),
      );

      if (!mounted) return;

      final point = LocationPoint(
        name: AppLocalizations.of(context).currentLocation,
        address: AppLocalizations.of(context).currentPassengerLocation,
        latitude: position.latitude,
        longitude: position.longitude,
      );

      setState(() {
        _currentLocationPoint = point;
        _locationError = null;

        if (_pickupIsCurrent) {
          _pickupPoint = point;

          if (_pickupController.text.isEmpty && !_pickupEditing) {
            _pickupController.text =
                AppLocalizations.of(context).currentLocation;
          }
        }

        _isLocating = false;
      });
    } catch (error) {
      if (!mounted) return;

      final message = localizedLocationError ??
          AppLocalizations.of(context).currentLocationError;

      setState(() {
        _isLocating = false;
        _locationError = message;
      });
    }
  }

  void _startPickupEditing() {
    _setActiveField(_LocationField.pickup);

    setState(() {
      _pickupEditing = true;

      if (_pickupIsCurrent) {
        _pickupController.clear();
      }
    });

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _pickupFocusNode.requestFocus();
    });
  }

  void _onPickupFocusChanged() {
    if (_pickupFocusNode.hasFocus) {
      _setActiveField(_LocationField.pickup);
      return;
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _pickupFocusNode.hasFocus) return;

      setState(() {
        _pickupEditing = false;

        if (_pickupPoint == null || _pickupController.text.trim().isEmpty) {
          _pickupIsCurrent = true;
          _pickupPoint = _currentLocationPoint;
          _pickupController.text = _currentLocationPoint == null
              ? ''
              : AppLocalizations.of(context).currentLocation;
        }
      });
    });
  }

  // ───────────────────────── البحث ─────────────────────────

  void _setActiveField(
    _LocationField field, {
    int? additionalIndex,
  }) {
    _searchDebounce?.cancel();
    _searchRequestId++;

    setState(() {
      _activeField = field;
      _activeAdditionalIndex = additionalIndex;

      _searchResults = [];
      _searchError = null;
      _isSearching = false;
    });
  }

  void _onSearchChanged(String value) {
    _searchDebounce?.cancel();
    _searchRequestId++;

    if (value.trim().isEmpty) {
      setState(() {
        _searchResults = [];
        _searchError = null;
        _isSearching = false;
      });

      return;
    }

    setState(() {
      _searchResults = [];
      _searchError = null;
      _isSearching = true;
    });

    _searchDebounce = Timer(
      const Duration(milliseconds: 450),
      () => _searchPlaces(value),
    );
  }

  Future<void> _searchPlaces(String query) async {
    if (!mounted) return;

    final requestId = ++_searchRequestId;
    final searchedField = _activeField;
    final searchedAdditionalIndex = _activeAdditionalIndex;

    setState(() {
      _isSearching = true;
      _searchError = null;
    });

    try {
      final results = await MapboxGeocodingService.search(
        query: query,
        languageCode: LanguageController.instance.locale.languageCode,
        proximityLongitude: _pickupPoint?.longitude,
        proximityLatitude: _pickupPoint?.latitude,
      );

      if (!mounted || requestId != _searchRequestId) return;

      if (_activeField != searchedField ||
          _activeAdditionalIndex != searchedAdditionalIndex ||
          query.trim() != _activeController.text.trim()) {
        return;
      }

      setState(() {
        _searchResults = results;
        _isSearching = false;
      });
    } catch (_) {
      if (!mounted || requestId != _searchRequestId) return;

      setState(() {
        _searchResults = [];
        _isSearching = false;
        _searchError = AppLocalizations.of(context).searchFailed;
      });
    }
  }

  void _handlePickupChanged(String value) {
    if (_activeField != _LocationField.pickup) {
      _setActiveField(_LocationField.pickup);
    }

    _pickupPoint = null;
    _pickupIsCurrent = false;

    _onSearchChanged(value);
  }

  void _handleDestinationChanged(String value) {
    if (_activeField != _LocationField.destination) {
      _setActiveField(_LocationField.destination);
    }

    _destinationPoint = null;

    _onSearchChanged(value);
  }

  void _handleAdditionalDestinationChanged(
    _AdditionalDestination item,
    String value,
  ) {
    final currentIndex = _additionalDestinations.indexOf(item);

    if (currentIndex == -1) return;

    if (_activeField != _LocationField.additionalDestination ||
        _activeAdditionalIndex != currentIndex) {
      _setActiveField(
        _LocationField.additionalDestination,
        additionalIndex: currentIndex,
      );
    }

    item.point = null;

    _onSearchChanged(value);
  }

  // ───────────────────────── تعيين النقاط ─────────────────────────

  void _assignPoint(
    LocationPoint point,
    String text, {
    required _LocationField field,
    _AdditionalDestination? additional,
  }) {
    switch (field) {
      case _LocationField.pickup:
        _pickupPoint = point;
        _pickupController.text = text;
        _pickupIsCurrent = false;
        break;

      case _LocationField.destination:
        _destinationPoint = point;
        _destinationController.text = text;
        break;

      case _LocationField.additionalDestination:
        if (additional != null &&
            _additionalDestinations.contains(additional)) {
          additional.point = point;
          additional.controller.text = text;
        }
        break;
    }
  }

  void _clearSearchState() {
    _searchResults = [];
    _searchError = null;
    _isSearching = false;
  }

  void _selectPlace(MapboxPlace place) {
    final point = LocationPoint(
      name: place.name,
      address: place.fullAddress,
      latitude: place.latitude,
      longitude: place.longitude,
      mapboxId: place.id,
    );

    setState(() {
      _assignPoint(
        point,
        place.fullAddress,
        field: _activeField,
        additional: _activeAdditional,
      );

      _clearSearchState();
    });

    _searchDebounce?.cancel();
    _searchRequestId++;

    FocusScope.of(context).unfocus();
  }

  // ───────────────────────── الخريطة ─────────────────────────

  Future<LocationPoint?> _pushMapPicker({LocationPoint? seed}) async {
    if (_isOpeningMap) return null;

    _searchDebounce?.cancel();
    _searchRequestId++;

    final initialLatitude =
        seed?.latitude ?? _pickupPoint?.latitude ?? _defaultLatitude;

    final initialLongitude =
        seed?.longitude ?? _pickupPoint?.longitude ?? _defaultLongitude;

    FocusScope.of(context).unfocus();

    setState(() {
      _isOpeningMap = true;
      _clearSearchState();
    });

    try {
      return await Navigator.of(context).push<LocationPoint>(
        MaterialPageRoute(
          builder: (_) => MapLocationPickerScreen(
            initialLatitude: initialLatitude,
            initialLongitude: initialLongitude,
          ),
        ),
      );
    } finally {
      if (mounted) {
        setState(() {
          _isOpeningMap = false;
        });
      }
    }
  }

  Future<void> _openMapPicker() async {
    final field = _activeField;
    final additional = _activeAdditional;

    if (field == _LocationField.additionalDestination &&
        additional == null) {
      return;
    }

    final selectedPoint = await _pushMapPicker(seed: _activePoint);

    if (!mounted || selectedPoint == null) return;

    setState(() {
      _assignPoint(
        selectedPoint,
        selectedPoint.address,
        field: field,
        additional: additional,
      );

      _clearSearchState();
    });
  }

  // ───────────────────────── المنزل والعمل ─────────────────────────

  void _applySavedPlace(LocationPoint point) {
    setState(() {
      _assignPoint(
        point,
        point.address.isNotEmpty ? point.address : point.name,
        field: _activeField,
        additional: _activeAdditional,
      );

      _clearSearchState();
    });

    _searchDebounce?.cancel();
    _searchRequestId++;

    FocusScope.of(context).unfocus();
  }

  Future<void> _editSavedPlace(_SavedKind kind) async {
    final current = kind == _SavedKind.home ? _homePoint : _workPoint;

    final point = await _pushMapPicker(seed: current);

    if (!mounted || point == null) return;

    setState(() {
      if (kind == _SavedKind.home) {
        _homePoint = point;
      } else {
        _workPoint = point;
      }
    });

    if (kind == _SavedKind.home) {
      widget.onHomePlaceChanged?.call(point);
    } else {
      widget.onWorkPlaceChanged?.call(point);
    }
  }

  void _onSavedPlaceTap(_SavedKind kind) {
    final point = kind == _SavedKind.home ? _homePoint : _workPoint;

    if (point == null) {
      _editSavedPlace(kind);
    } else {
      _applySavedPlace(point);
    }
  }

  // ───────────────────────── محطات إضافية ─────────────────────────

  void _addDestination() {
    final destination = _AdditionalDestination();

    destination.focusNode.addListener(() {
      if (!mounted || !destination.focusNode.hasFocus) return;

      final currentIndex = _additionalDestinations.indexOf(destination);

      if (currentIndex == -1) return;

      _setActiveField(
        _LocationField.additionalDestination,
        additionalIndex: currentIndex,
      );
    });

    setState(() {
      _additionalDestinations.add(destination);

      _activeField = _LocationField.additionalDestination;
      _activeAdditionalIndex = _additionalDestinations.length - 1;

      _clearSearchState();
    });

    _searchDebounce?.cancel();
    _searchRequestId++;

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !destination.focusNode.canRequestFocus) return;

      destination.focusNode.requestFocus();
    });
  }

  void _removeDestination(int index) {
    if (index < 0 || index >= _additionalDestinations.length) return;

    _searchDebounce?.cancel();
    _searchRequestId++;

    final removed = _additionalDestinations[index];

    if (removed.focusNode.hasFocus) {
      removed.focusNode.unfocus();
    }

    setState(() {
      _additionalDestinations.removeAt(index);

      if (_activeField == _LocationField.additionalDestination) {
        if (_activeAdditionalIndex == index) {
          _activeField = _LocationField.destination;
          _activeAdditionalIndex = null;
        } else if (_activeAdditionalIndex != null &&
            _activeAdditionalIndex! > index) {
          _activeAdditionalIndex = _activeAdditionalIndex! - 1;
        }
      }

      _clearSearchState();
    });

    removed.dispose();
  }

  bool _isFieldActive(
    _LocationField field, {
    int? index,
  }) {
    if (_activeField != field) return false;

    if (field != _LocationField.additionalDestination) return true;

    return _activeAdditionalIndex == index;
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();

    _pickupController.dispose();
    _destinationController.dispose();

    _destinationFocusNode.dispose();
    _pickupFocusNode.dispose();

    for (final item in _additionalDestinations) {
      item.dispose();
    }

    super.dispose();
  }

  // ───────────────────────── الواجهة ─────────────────────────

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: Directionality.of(context),
      child: Scaffold(
        backgroundColor: Colors.white,
        resizeToAvoidBottomInset: true,
        body: SafeArea(
          child: Column(
            children: [
              _buildHeader(),
              Expanded(
                child: ListView(
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(10, 2, 10, 14),
                  children: [
                    _buildCurrentLocationBlock(),
                    if (_locationError != null) _buildLocationError(),
                    const SizedBox(height: 5),
                    _buildDestinationBlock(),
                    for (int i = 0;
                        i < _additionalDestinations.length;
                        i++) ...[
                      const SizedBox(height: 8),
                      _buildAdditionalDestinationBlock(i),
                    ],
                    _buildSearchStatus(),
                    if (_searchResults.isNotEmpty)
                      _buildSearchResults()
                    else if (_isSearching)
                      _buildSearchingIndicator()
                    else if (_showSavedPlaces)
                      _buildSavedPlaces(),
                  ],
                ),
              ),
              _buildBottomActions(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return SizedBox(
      height: 60,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Row(
          children: [
            IconButton(
              onPressed: () => Navigator.of(context).pop(),
              tooltip: AppLocalizations.of(context).closeTooltip,
              icon: const Icon(
                Icons.close_rounded,
                size: 32,
                color: _ink,
              ),
            ),
            Expanded(
              child: Text(
                AppLocalizations.of(context).yourDestination,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Colors.black,
                  fontSize: 21,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
            IconButton(
              onPressed: _addDestination,
              tooltip: AppLocalizations.of(context).addDestination,
              icon: const Icon(
                Icons.add_rounded,
                size: 34,
                color: Colors.black,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCurrentLocationBlock() {
    final isActive =
        _pickupEditing && _isFieldActive(_LocationField.pickup);

    final pickupText = _pickupController.text.trim();
    final title = (_pickupIsCurrent || pickupText.isEmpty)
        ? AppLocalizations.of(context).currentLocationLabel
        : pickupText;

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: _pickupEditing ? null : _startPickupEditing,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        height: 53,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        decoration: BoxDecoration(
          color: _surfaceGray,
          borderRadius: BorderRadius.circular(14),
          border: isActive
              ? Border.all(color: _primary, width: 1.8)
              : null,
        ),
        child: Row(
          children: [
            Container(
              width: 22,
              height: 22,
              decoration: const BoxDecoration(
                color: _primaryHalo,
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: Container(
                width: 12,
                height: 12,
                decoration: const BoxDecoration(
                  color: _primary,
                  shape: BoxShape.circle,
                ),
              ),
            ),
            const SizedBox(width: 18),
            Expanded(
              child: _pickupEditing
                  ? TextField(
                      controller: _pickupController,
                      focusNode: _pickupFocusNode,
                      cursorColor: _primary,
                      textInputAction: TextInputAction.search,
                      style: const TextStyle(
                        color: _ink,
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                      onTap: () =>
                          _setActiveField(_LocationField.pickup),
                      onChanged: _handlePickupChanged,
                      decoration: InputDecoration(
                        border: InputBorder.none,
                        isDense: true,
                        contentPadding: EdgeInsets.zero,
                        hintText:
                            AppLocalizations.of(context).pickupSearchHint,
                        hintStyle: const TextStyle(
                          color: _hint,
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    )
                  : Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Color(0xFF1D1D2B),
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
            ),
            if (_isLocating)
              const SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: _primary,
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildLocationError() {
    return Padding(
      padding: const EdgeInsetsDirectional.only(
        start: 12,
        end: 12,
        top: 7,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(
            Icons.info_outline_rounded,
            color: Color(0xFFD97706),
            size: 17,
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              _locationError!,
              style: const TextStyle(
                color: Color(0xFF9A6700),
                fontSize: 12,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDestinationBlock() {
    final isActive = _isFieldActive(_LocationField.destination);

    return AnimatedContainer(
      duration: const Duration(milliseconds: 160),
      height: 52,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: isActive ? _primary : _border,
          width: isActive ? 2 : 1.2,
        ),
      ),
      child: Row(
        children: [
          const Icon(Icons.search_rounded, color: _ink, size: 31),
          const SizedBox(width: 14),
          Expanded(
            child: TextField(
              controller: _destinationController,
              focusNode: _destinationFocusNode,
              cursorColor: _primary,
              textInputAction: TextInputAction.search,
              style: const TextStyle(
                color: _ink,
                fontSize: 16,
                fontWeight: FontWeight.w700,
              ),
              onTap: () =>
                  _setActiveField(_LocationField.destination),
              onChanged: _handleDestinationChanged,
              decoration: InputDecoration(
                border: InputBorder.none,
                isDense: true,
                contentPadding: EdgeInsets.zero,
                hintText: AppLocalizations.of(context).destination,
                hintStyle: const TextStyle(
                  color: _hint,
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),
          if (_isSearching &&
              _activeField == _LocationField.destination)
            const SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: _primary,
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildAdditionalDestinationBlock(int index) {
    final item = _additionalDestinations[index];

    final isActive = _isFieldActive(
      _LocationField.additionalDestination,
      index: index,
    );

    return AnimatedContainer(
      duration: const Duration(milliseconds: 160),
      height: 52,
      padding: const EdgeInsets.only(right: 16, left: 4),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: isActive ? _primary : _border,
          width: isActive ? 2 : 1.2,
        ),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.location_on_outlined,
            color: _primary,
            size: 27,
          ),
          const SizedBox(width: 14),
          Expanded(
            child: TextField(
              controller: item.controller,
              focusNode: item.focusNode,
              cursorColor: _primary,
              textInputAction: TextInputAction.search,
              style: const TextStyle(
                color: _ink,
                fontSize: 16,
                fontWeight: FontWeight.w700,
              ),
              onTap: () {
                final currentIndex =
                    _additionalDestinations.indexOf(item);

                if (currentIndex == -1) return;

                _setActiveField(
                  _LocationField.additionalDestination,
                  additionalIndex: currentIndex,
                );
              },
              onChanged: (value) =>
                  _handleAdditionalDestinationChanged(item, value),
              decoration: InputDecoration(
                border: InputBorder.none,
                isDense: true,
                contentPadding: EdgeInsets.zero,
                hintText: AppLocalizations.of(context).extraStop(index + 1),
                hintStyle: const TextStyle(
                  color: _hint,
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),
          if (_isSearching && isActive)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 8),
              child: SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: _primary,
                ),
              ),
            ),
          IconButton(
            onPressed: () => _removeDestination(index),
            tooltip: AppLocalizations.of(context).deleteStop,
            visualDensity: VisualDensity.compact,
            icon: const Icon(
              Icons.close_rounded,
              color: _muted,
              size: 22,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSavedPlaces() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 4),
        _SavedPlaceTile(
          icon: Icons.home_rounded,
          title: AppLocalizations.of(context).homePlace,
          point: _homePoint,
          onTap: () => _onSavedPlaceTap(_SavedKind.home),
          onEdit: () => _editSavedPlace(_SavedKind.home),
        ),
        const Divider(
          height: 1,
          thickness: 1,
          indent: 12,
          endIndent: 6,
          color: Color(0xFFE4E4E8),
        ),
        _SavedPlaceTile(
          icon: Icons.work_rounded,
          title: AppLocalizations.of(context).workPlace,
          point: _workPoint,
          onTap: () => _onSavedPlaceTap(_SavedKind.work),
          onEdit: () => _editSavedPlace(_SavedKind.work),
        ),
        Padding(
          padding: const EdgeInsetsDirectional.only(start: 6, top: 16),
          child: Text(
            AppLocalizations.of(context).editSavedPlacesHint,
            style: const TextStyle(
              color: Color(0xFF8B8B90),
              fontSize: 14,
              fontWeight: FontWeight.w500,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildSearchStatus() {
    if (_searchError == null) {
      return const SizedBox(height: 4);
    }

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Text(
        _searchError!,
        textAlign: TextAlign.center,
        style: const TextStyle(
          color: Colors.red,
          fontSize: 13,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }

  Widget _buildSearchingIndicator() {
    return const Padding(
      padding: EdgeInsets.symmetric(vertical: 36),
      child: Center(
        child: CircularProgressIndicator(
          strokeWidth: 2.2,
          color: _primary,
        ),
      ),
    );
  }

  Widget _buildSearchResults() {
    return ListView.separated(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.only(top: 6),
      itemCount: _searchResults.length,
      separatorBuilder: (_, __) => const Divider(
        height: 1,
        color: Color(0xFFECECF0),
      ),
      itemBuilder: (context, index) {
        final place = _searchResults[index];

        return ListTile(
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 6,
            vertical: 4,
          ),
          leading: const Icon(
            Icons.location_on_outlined,
            color: _primary,
            size: 24,
          ),
          title: Text(
            place.name,
            style: const TextStyle(
              color: _ink,
              fontWeight: FontWeight.w700,
              fontSize: 15,
            ),
          ),
          subtitle: Text(
            place.fullAddress,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              color: _muted,
              fontSize: 12,
            ),
          ),
          onTap: () => _selectPlace(place),
        );
      },
    );
  }

  // ───────────────────────── طلب الرحلة والفئات ─────────────────────────

  String _rideCategoryLabel(_RideCategory category) {
    final languageCode =
        LanguageController.instance.locale.languageCode.toLowerCase();

    if (languageCode == 'en') {
      switch (category) {
        case _RideCategory.economy:
          return 'Economy';
        case _RideCategory.luxury:
          return 'Luxury';
        case _RideCategory.women:
          return 'Women';
        case _RideCategory.motorcycle:
          return 'Motorcycle';
        case _RideCategory.auction:
          return 'Auction';
      }
    }

    if (languageCode == 'fr') {
      switch (category) {
        case _RideCategory.economy:
          return 'Économique';
        case _RideCategory.luxury:
          return 'Luxe';
        case _RideCategory.women:
          return 'Femmes';
        case _RideCategory.motorcycle:
          return 'Moto';
        case _RideCategory.auction:
          return 'Enchères';
      }
    }

    switch (category) {
      case _RideCategory.economy:
        return 'اقتصادية';
      case _RideCategory.luxury:
        return 'رفاهية';
      case _RideCategory.women:
        return 'نسائي';
      case _RideCategory.motorcycle:
        return 'دراجة نارية';
      case _RideCategory.auction:
        return 'مزاد';
    }
  }

  Future<void> _openRideCategories() async {
    if (_destinationPoint == null) return;

    FocusScope.of(context).unfocus();

    final language = LanguageController.instance.locale.languageCode;
    final english = language == 'en';
    final french = language == 'fr';

    final result = await showModalBottomSheet<_RideCategory>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.transparent,
      barrierColor: Colors.black.withValues(alpha: 0.30),
      builder: (sheetContext) {
        var selected = _selectedRideCategory ?? _RideCategory.economy;

        return StatefulBuilder(
          builder: (context, setSheetState) => FractionallySizedBox(
            heightFactor: 0.67,
            child: Container(
              decoration: const BoxDecoration(
                color: Color(0xFFFFFEFC),
                borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
              ),
              child: Column(
                children: [
                  const SizedBox(height: 11),
                  Container(
                    width: 42,
                    height: 4,
                    decoration: BoxDecoration(
                      color: const Color(0xFFD8D9D9),
                      borderRadius: BorderRadius.circular(20),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 18, 20, 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          english
                              ? 'Choose your ride'
                              : french
                                  ? 'Choisissez votre trajet'
                                  : 'اختار نوع الرحلة',
                          style: const TextStyle(
                            color: _ink,
                            fontSize: 21,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 5),
                        Text(
                          english
                              ? 'Select the ride that suits you'
                              : french
                                  ? 'Sélectionnez le trajet qui vous convient'
                                  : 'اختار الفئة المناسبة لمشوارك',
                          style: const TextStyle(
                            color: _muted,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(18, 2, 18, 12),
                      itemCount: _RideCategory.values.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 9),
                      itemBuilder: (context, index) {
                        final category = _RideCategory.values[index];
                        final active = selected == category;

                        final subtitle = english
                            ? [
                                'A practical option for everyday trips',
                                'A more comfortable ride experience',
                                'A ride option designed for women',
                                'A quick option for individual trips',
                                'Offer your price for the trip',
                              ][index]
                            : french
                                ? [
                                    'Un choix pratique pour vos trajets quotidiens',
                                    'Une expérience de trajet plus confortable',
                                    'Une option pensée pour les femmes',
                                    'Une option rapide pour les trajets individuels',
                                    'Proposez votre prix pour le trajet',
                                  ][index]
                                : [
                                    'خيار عملي للمشاوير اليومية',
                                    'تجربة تنقل براحة أكبر',
                                    'خيار مخصص لمشاوير النساء',
                                    'خيار سريع للمشاوير الفردية',
                                    'قدّم السعر المناسب لمشوارك',
                                  ][index];

                        return Material(
                          color: active
                              ? const Color(0xFFE8F5F2)
                              : Colors.white,
                          borderRadius: BorderRadius.circular(17),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(17),
                            onTap: () =>
                                setSheetState(() => selected = category),
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 12,
                              ),
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(17),
                                border: Border.all(
                                  color: active
                                      ? _primary
                                      : const Color(0xFFE9E9E7),
                                  width: active ? 1.5 : 1,
                                ),
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    width: 46,
                                    height: 46,
                                    decoration: BoxDecoration(
                                      color: active
                                          ? Colors.white
                                          : const Color(0xFFF4F6F5),
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                    child: Icon(
                                      _rideCategoryIcon(category),
                                      color: _primary,
                                      size: 25,
                                    ),
                                  ),
                                  const SizedBox(width: 13),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          _rideCategoryLabel(category),
                                          style: const TextStyle(
                                            color: _ink,
                                            fontSize: 15,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          subtitle,
                                          style: const TextStyle(
                                            color: _muted,
                                            fontSize: 11.5,
                                            height: 1.3,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Icon(
                                    active
                                        ? Icons.check_circle_rounded
                                        : Icons.circle_outlined,
                                    color: active
                                        ? _primary
                                        : const Color(0xFFCACCCB),
                                    size: 22,
                                  ),
                                ],
                              ),
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.fromLTRB(18, 11, 18, 15),
                    decoration: const BoxDecoration(
                      color: Colors.white,
                      border: Border(
                        top: BorderSide(color: Color(0xFFF0F0EE)),
                      ),
                    ),
                    child: Column(
                      children: [
                        Row(
                          children: [
                            const Icon(
                              Icons.payments_outlined,
                              color: _primary,
                              size: 22,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                english
                                    ? 'Payment method'
                                    : french
                                        ? 'Mode de paiement'
                                        : 'طريقة الدفع',
                                style: const TextStyle(
                                  color: _ink,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            Text(
                              english
                                  ? 'Cash'
                                  : french
                                      ? 'Espèces'
                                      : 'نقداً',
                              style: const TextStyle(
                                color: _primary,
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        SizedBox(
                          width: double.infinity,
                          height: 52,
                          child: ElevatedButton(
                            onPressed: () =>
                                Navigator.of(sheetContext).pop(selected),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: _primary,
                              foregroundColor: Colors.white,
                              elevation: 0,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(15),
                              ),
                            ),
                            child: Text(
                              english
                                  ? 'Confirm selection'
                                  : french
                                      ? 'Confirmer le choix'
                                      : 'تأكيد الاختيار',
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
            ),
          ),
        );
      },
    );

    // حفظ الاختيار بعد إغلاق النافذة بالتأكيد.
    if (!mounted || result == null) return;

    setState(() {
      _selectedRideCategory = result;
    });
  }

  IconData _rideCategoryIcon(_RideCategory category) {
    switch (category) {
      case _RideCategory.economy:
        return Icons.directions_car_rounded;
      case _RideCategory.luxury:
        return Icons.directions_car_filled_rounded;
      case _RideCategory.women:
        return Icons.woman_rounded;
      case _RideCategory.motorcycle:
        return Icons.two_wheeler_rounded;
      case _RideCategory.auction:
        return Icons.gavel_rounded;
    }
  }

  Widget _buildBottomActions() {
    final hasDestination = _destinationPoint != null;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _buildMapSelectionBar(),
        const SizedBox(height: 10),
        SizedBox(
          width: 250,
          height: 54,
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: hasDestination
                    ? const [
                        Color(0xFF55B9AD),
                        Color(0xFF319F93),
                      ]
                    : const [
                        Color(0xFFB9D8D4),
                        Color(0xFFA9CFC9),
                      ],
              ),
              borderRadius: BorderRadius.circular(16),
              boxShadow: hasDestination
                  ? const [
                      BoxShadow(
                        color: Color(0x2655B9AD),
                        blurRadius: 12,
                        offset: Offset(0, 5),
                      ),
                    ]
                  : const [],
            ),
            child: ElevatedButton(
              onPressed: hasDestination ? _openRideCategories : null,
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.transparent,
                disabledBackgroundColor: Colors.transparent,
                shadowColor: Colors.transparent,
                foregroundColor: Colors.white,
                disabledForegroundColor: Colors.white,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
              child: Text(
                LanguageController.instance.locale.languageCode == 'en'
                    ? 'Request a ride'
                    : LanguageController.instance.locale.languageCode == 'fr'
                        ? 'Demander un trajet'
                        : 'طلب الرحلة',
                style: const TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
      ],
    );
  }

  Widget _buildMapSelectionBar() {
    return Container(
      width: double.infinity,
      decoration: const BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Color(0x14000000),
            blurRadius: 10,
            offset: Offset(0, -2),
          ),
        ],
      ),
      child: InkWell(
        onTap: _isOpeningMap ? null : _openMapPicker,
        child: SizedBox(
          height: 52,
          child: Center(
            child: _isOpeningMap
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(
                      color: _primary,
                      strokeWidth: 2.2,
                    ),
                  )
                : Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const _MapPinIcon(),
                      const SizedBox(width: 14),
                      Text(
                        AppLocalizations.of(context).selectOnMap,
                        style: const TextStyle(
                          color: Colors.black,
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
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

class _SavedPlaceTile extends StatelessWidget {
  const _SavedPlaceTile({
    required this.icon,
    required this.title,
    required this.point,
    required this.onTap,
    required this.onEdit,
  });

  static const Color _primary = Color(0xFF55B9AD);
  static const Color _primaryLight = Color(0xFF8DD5CC);

  final IconData icon;
  final String title;
  final LocationPoint? point;
  final VoidCallback onTap;
  final VoidCallback onEdit;

  @override
  Widget build(BuildContext context) {
    final address = point == null
        ? null
        : (point!.address.isNotEmpty ? point!.address : point!.name);

    return InkWell(
      onTap: onTap,
      onLongPress: onEdit,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 9, 8),
          child: Row(
            children: [
              Icon(icon, size: 38, color: _primaryLight),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(
                        color: _primary,
                        fontSize: 18,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (address != null)
                      Text(
                        address,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Color(0xFF85858A),
                          fontSize: 12,
                        ),
                      ),
                  ],
                ),
              ),
              InkResponse(
                onTap: onEdit,
                radius: 22,
                child: const Padding(
                  padding: EdgeInsets.all(8),
                  child: Icon(
                    Icons.edit_rounded,
                    size: 24,
                    color: _primary,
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

class _MapPinIcon extends StatelessWidget {
  const _MapPinIcon();

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 20,
      height: 32,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            width: 18,
            height: 18,
            decoration: const BoxDecoration(
              color: Colors.black,
              shape: BoxShape.circle,
            ),
            alignment: Alignment.center,
            child: Container(
              width: 6,
              height: 6,
              decoration: const BoxDecoration(
                color: Colors.white,
                shape: BoxShape.circle,
              ),
            ),
          ),
          Container(width: 2, height: 7, color: Colors.black),
          Container(
            width: 4,
            height: 4,
            decoration: const BoxDecoration(
              color: Colors.black,
              shape: BoxShape.circle,
            ),
          ),
        ],
      ),
    );
  }
}
