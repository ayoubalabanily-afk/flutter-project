class LocationPoint {
  const LocationPoint({
    required this.name,
    required this.address,
    required this.latitude,
    required this.longitude,
    this.mapboxId,
  });

  final String name;
  final String address;
  final double latitude;
  final double longitude;
  final String? mapboxId;

  LocationPoint copyWith({
    String? name,
    String? address,
    double? latitude,
    double? longitude,
    String? mapboxId,
  }) {
    return LocationPoint(
      name: name ?? this.name,
      address: address ?? this.address,
      latitude: latitude ?? this.latitude,
      longitude: longitude ?? this.longitude,
      mapboxId: mapboxId ?? this.mapboxId,
    );
  }
}
