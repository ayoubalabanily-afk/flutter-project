import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../../../core/config/app_config.dart';

class MapboxPlace {
  const MapboxPlace({
    required this.id,
    required this.name,
    required this.fullAddress,
    required this.longitude,
    required this.latitude,
  });

  final String id;
  final String name;
  final String fullAddress;
  final double longitude;
  final double latitude;
}

abstract final class MapboxGeocodingService {
  static const String _baseUrl =
      'https://api.mapbox.com/search/geocode/v6';

  static const Set<String> _supportedLanguages = {
    'ar',
    'en',
    'fr',
  };

  static String _resolveLanguage(String languageCode) {
    final normalizedLanguage = languageCode
        .trim()
        .toLowerCase()
        .split('-')
        .first;

    if (_supportedLanguages.contains(normalizedLanguage)) {
      return normalizedLanguage;
    }

    return 'ar';
  }

  static Future<List<MapboxPlace>> search({
    required String query,
    double? proximityLongitude,
    double? proximityLatitude,
    String languageCode = 'ar',
  }) async {
    final searchQuery = query.trim();

    if (searchQuery.isEmpty) {
      return [];
    }

    if (searchQuery.length > 256 ||
        searchQuery.contains(';')) {
      throw ArgumentError('Invalid search query');
    }

    final accessToken = AppConfig.mapboxAccessToken.trim();

    if (accessToken.isEmpty) {
      throw StateError('Mapbox access token is not configured');
    }

    final parameters = <String, String>{
      'q': searchQuery,
      'access_token': accessToken,
      'country': 'ly',
      'language': _resolveLanguage(languageCode),
      'limit': '6',
      'autocomplete': 'true',
    };

    if (proximityLongitude != null &&
        proximityLatitude != null) {
      parameters['proximity'] =
          '$proximityLongitude,$proximityLatitude';
    }

    final uri = Uri.parse('$_baseUrl/forward').replace(
      queryParameters: parameters,
    );

    final response = await http
        .get(uri)
        .timeout(const Duration(seconds: 15));

    if (response.statusCode != 200) {
      throw Exception(
        'Mapbox search failed: ${response.statusCode}',
      );
    }

    return _parsePlaces(response);
  }

  static Future<MapboxPlace?> reverse({
    required double longitude,
    required double latitude,
    String languageCode = 'ar',
  }) async {
    if (!longitude.isFinite ||
        !latitude.isFinite ||
        longitude < -180 ||
        longitude > 180 ||
        latitude < -90 ||
        latitude > 90) {
      throw ArgumentError('Invalid location coordinates');
    }

    final accessToken = AppConfig.mapboxAccessToken.trim();

    if (accessToken.isEmpty) {
      throw StateError('Mapbox access token is not configured');
    }

    final parameters = <String, String>{
      'longitude': longitude.toString(),
      'latitude': latitude.toString(),
      'access_token': accessToken,
      'language': _resolveLanguage(languageCode),
      'limit': '1',
    };

    final uri = Uri.parse('$_baseUrl/reverse').replace(
      queryParameters: parameters,
    );

    final response = await http
        .get(uri)
        .timeout(const Duration(seconds: 15));

    if (response.statusCode != 200) {
      throw Exception(
        'Mapbox reverse geocoding failed: ${response.statusCode}',
      );
    }

    final places = _parsePlaces(response);

    if (places.isEmpty) {
      return null;
    }

    return places.first;
  }

  static List<MapboxPlace> _parsePlaces(
    http.Response response,
  ) {
    final decoded = jsonDecode(
      utf8.decode(response.bodyBytes),
    );

    if (decoded is! Map<String, dynamic>) {
      throw const FormatException(
        'Invalid Mapbox response',
      );
    }

    final features = decoded['features'];

    if (features is! List) {
      return [];
    }

    final results = <MapboxPlace>[];

    for (final feature in features) {
      if (feature is! Map<String, dynamic>) {
        continue;
      }

      final properties = feature['properties'];
      final geometry = feature['geometry'];

      if (properties is! Map<String, dynamic> ||
          geometry is! Map<String, dynamic>) {
        continue;
      }

      final coordinates = geometry['coordinates'];

      if (coordinates is! List ||
          coordinates.length < 2 ||
          coordinates[0] is! num ||
          coordinates[1] is! num) {
        continue;
      }

      final name = properties['name_preferred'] ??
          properties['name'];

      final fullAddress = properties['full_address'] ??
          properties['place_formatted'] ??
          name;

      final id = properties['mapbox_id'];

      if (name is! String ||
          fullAddress is! String ||
          id is! String) {
        continue;
      }

      results.add(
        MapboxPlace(
          id: id,
          name: name,
          fullAddress: fullAddress,
          longitude: (coordinates[0] as num).toDouble(),
          latitude: (coordinates[1] as num).toDouble(),
        ),
      );
    }

    return results;
  }
}
