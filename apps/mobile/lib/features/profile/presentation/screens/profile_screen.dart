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
  });

  final String displayName;
  final String phoneNumber;
  final ImageProvider? profileImage;
  final int? totalTrips;
  final double? rating;
  final int? memberYears;
  final VoidCallback? onEditTap;

  static const Color _textPrimary = Color(0xFF202027);
  static const Color _textSecondary = Color(0xFF85858D);
  static const Color _border = Color(0xFFE9E9EC);
  static const Color _pink = Color(0xFFE84EAD);
  static const Color _background = Colors.white;

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: _background,
        body: SafeArea(
          child: Column(
            children: [
              _buildAppBar(context),
              Expanded(
                child: SingleChildScrollView(
                  physics: const BouncingScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(22, 24, 22, 35),
                  child: Column(
                    children: [
                      _buildProfileHeader(),
                      const SizedBox(height: 38),
                      _buildStatistics(),
                      const SizedBox(height: 76),
                      _buildInformationCard(
                        icon: Icons.person_rounded,
                        title: 'الاسم',
                        value: displayName,
                      ),
                      const SizedBox(height: 34),
                      _buildInformationCard(
                        icon: Icons.call_rounded,
                        title: 'رقم الهاتف',
                        value: phoneNumber,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildAppBar(BuildContext context) {
    return SizedBox(
      height: 66,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 22),
        child: Row(
          children: [
            SizedBox(
              width: 72,
              child: TextButton(
                onPressed: onEditTap,
                style: TextButton.styleFrom(
                  foregroundColor: _textPrimary,
                  padding: EdgeInsets.zero,
                  minimumSize: const Size(60, 44),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: Text(
                  'تعديل',
                  style: TextStyle(
                    color: onEditTap == null
                        ? _textSecondary
                        : _textPrimary,
                    fontSize: 18,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
            const Expanded(
              child: Text(
                'الملف الشخصي',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: _textPrimary,
                  fontSize: 25,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            SizedBox(
              width: 72,
              child: Align(
                alignment: Alignment.centerRight,
                child: IconButton(
                  onPressed: () => Navigator.of(context).maybePop(),
                  icon: const Icon(
                    Icons.arrow_forward_ios_rounded,
                    size: 27,
                    color: _textPrimary,
                  ),
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(
                    minWidth: 42,
                    minHeight: 44,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildProfileHeader() {
    return Column(
      children: [
        Container(
          width: 166,
          height: 166,
          padding: const EdgeInsets.all(9),
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: const Color(0xFFFFF5FC),
            border: Border.all(
              color: const Color(0xFFF8E9F5),
              width: 2,
            ),
            boxShadow: const [
              BoxShadow(
                color: Color(0x12000000),
                blurRadius: 18,
                offset: Offset(0, 5),
              ),
            ],
          ),
          child: ClipOval(
            child: ColoredBox(
              color: const Color(0xFFF5F1F5),
              child: profileImage != null
                  ? Image(
                      image: profileImage!,
                      fit: BoxFit.cover,
                    )
                  : const Icon(
                      Icons.person_rounded,
                      size: 88,
                      color: Color(0xFFB6AAB5),
                    ),
            ),
          ),
        ),
        const SizedBox(height: 34),
        Text(
          displayName,
          textAlign: TextAlign.center,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(
            color: _textPrimary,
            fontSize: 32,
            fontWeight: FontWeight.w500,
            height: 1.35,
          ),
        ),
      ],
    );
  }

  Widget _buildStatistics() {
    return Container(
      width: double.infinity,
      height: 150,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(23),
        border: Border.all(
          color: const Color(0xFFEDEDEF),
          width: 1.5,
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x08000000),
            blurRadius: 8,
            offset: Offset(0, 3),
          ),
        ],
      ),
      child: Row(
        children: [
          Expanded(
            child: _buildStatItem(
              value: totalTrips?.toString() ?? '—',
              label: 'جميع الرحلات',
            ),
          ),
          _buildVerticalDivider(),
          Expanded(
            child: _buildRatingItem(),
          ),
          _buildVerticalDivider(),
          Expanded(
            child: _buildStatItem(
              value: memberYears?.toString() ?? '—',
              label: 'سنوات',
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStatItem({
    required String value,
    required String label,
  }) {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Text(
          value,
          style: const TextStyle(
            color: _textPrimary,
            fontSize: 38,
            fontWeight: FontWeight.w400,
            height: 1.25,
          ),
        ),
        const SizedBox(height: 15),
        Text(
          label,
          style: const TextStyle(
            color: _textSecondary,
            fontSize: 17,
            fontWeight: FontWeight.w500,
          ),
        ),
      ],
    );
  }

  Widget _buildRatingItem() {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(
              Icons.star_rounded,
              color: _pink,
              size: 30,
            ),
            const SizedBox(width: 7),
            Text(
              rating?.toStringAsFixed(1) ?? '—',
              style: const TextStyle(
                color: _textPrimary,
                fontSize: 38,
                fontWeight: FontWeight.w400,
                height: 1.25,
              ),
            ),
          ],
        ),
        const SizedBox(height: 15),
        const Text(
          'التقييم',
          style: TextStyle(
            color: _textSecondary,
            fontSize: 17,
            fontWeight: FontWeight.w500,
          ),
        ),
      ],
    );
  }

  Widget _buildVerticalDivider() {
    return Container(
      width: 1,
      height: 58,
      color: const Color(0xFFDADADD),
    );
  }

  Widget _buildInformationCard({
    required IconData icon,
    required String title,
    required String value,
  }) {
    return Container(
      width: double.infinity,
      constraints: const BoxConstraints(
        minHeight: 160,
      ),
      padding: const EdgeInsets.symmetric(
        horizontal: 27,
        vertical: 25,
      ),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(27),
        border: Border.all(
          color: const Color(0xFFDCDCE0),
          width: 1.5,
        ),
      ),
      child: Row(
        children: [
          Icon(
            icon,
            size: 36,
            color: const Color(0xFF333338),
          ),
          const SizedBox(width: 23),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    color: _textPrimary,
                    fontSize: 23,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 7),
                Text(
                  value,
                  textAlign: TextAlign.start,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: _textSecondary,
                    fontSize: 22,
                    fontWeight: FontWeight.w400,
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
