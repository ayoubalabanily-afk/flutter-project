import 'package:flutter/material.dart';

import 'package:mishwar/l10n/app_localizations.dart';

class ContactScreen extends StatelessWidget {
  const ContactScreen({super.key});

  static const Color _primary = Color(0xFF55B9AD);
  static const Color _primaryDark = Color(0xFF278F84);
  static const Color _ink = Color(0xFF252638);
  static const Color _muted = Color(0xFF777986);
  static const Color _surface = Color(0xFFF6F8F8);

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);

    return Scaffold(
      backgroundColor: _surface,
      appBar: AppBar(
        backgroundColor: _surface,
        foregroundColor: _ink,
        elevation: 0,
        centerTitle: true,
        title: Text(
          l10n.contactUs,
          style: const TextStyle(
            color: _ink,
            fontSize: 19,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      body: SafeArea(
        top: false,
        child: SingleChildScrollView(
          physics: const BouncingScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 30),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _ContactHero(
                headline: l10n.contactUsHeadline,
                description: l10n.contactUsDescription,
              ),
              const SizedBox(height: 30),
              Text(
                l10n.contactChannelsTitle,
                style: const TextStyle(
                  color: _ink,
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 7),
              Text(
                l10n.contactChannelsDescription,
                style: const TextStyle(
                  color: _muted,
                  fontSize: 13,
                  height: 1.6,
                ),
              ),
              const SizedBox(height: 18),
              _ContactChannelCard(
                icon: Icons.phone_in_talk_rounded,
                iconBackground: const Color(0xFFE9F6F2),
                iconColor: const Color(0xFF278F84),
                title: l10n.contactWhatsAppTitle,
                description: l10n.contactWhatsAppDescription,
                status: l10n.contactWhatsAppPending,
                statusColor: const Color(0xFF92713A),
                statusBackground: const Color(0xFFFFF5E3),
              ),
              const SizedBox(height: 14),
              _ContactChannelCard(
                icon: Icons.forum_rounded,
                iconBackground: const Color(0xFFEEF1FA),
                iconColor: const Color(0xFF5369A8),
                title: l10n.contactChatTitle,
                description: l10n.contactChatDescription,
                status: l10n.contactChatComingSoon,
                statusColor: const Color(0xFF5369A8),
                statusBackground: const Color(0xFFEEF1FA),
              ),
              const SizedBox(height: 22),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: const Color(0xFFE9EEEE),
                  ),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(
                      Icons.info_outline_rounded,
                      color: _primaryDark,
                      size: 21,
                    ),
                    const SizedBox(width: 11),
                    Expanded(
                      child: Text(
                        l10n.contactAvailabilityNote,
                        style: const TextStyle(
                          color: _muted,
                          fontSize: 12.5,
                          height: 1.7,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 26),
              Center(
                child: Text(
                  'MISHWAR',
                  style: TextStyle(
                    color: _primaryDark.withValues(alpha: 0.75),
                    fontSize: 12,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 2.4,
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

class _ContactHero extends StatelessWidget {
  const _ContactHero({
    required this.headline,
    required this.description,
  });

  final String headline;
  final String description;

  static const Color _primary = Color(0xFF55B9AD);
  static const Color _ink = Color(0xFF252638);

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 224,
      width: double.infinity,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(28),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFFE7F5F2),
            Color(0xFFD5EFEB),
          ],
        ),
      ),
      child: Stack(
        children: [
          PositionedDirectional(
            top: -48,
            end: -35,
            child: Container(
              width: 170,
              height: 170,
              decoration: BoxDecoration(
                color: _primary.withValues(alpha: 0.12),
                shape: BoxShape.circle,
              ),
            ),
          ),
          PositionedDirectional(
            bottom: -78,
            start: -38,
            child: Container(
              width: 190,
              height: 190,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.34),
                shape: BoxShape.circle,
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Container(
                  width: 54,
                  height: 54,
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.9),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: const Icon(
                    Icons.support_agent_rounded,
                    color: Color(0xFF278F84),
                    size: 31,
                  ),
                ),
                const SizedBox(height: 17),
                Text(
                  headline,
                  style: const TextStyle(
                    color: _ink,
                    fontSize: 21,
                    fontWeight: FontWeight.w800,
                    height: 1.35,
                  ),
                ),
                const SizedBox(height: 7),
                Text(
                  description,
                  style: const TextStyle(
                    color: Color(0xFF596C6A),
                    fontSize: 13,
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
}

class _ContactChannelCard extends StatelessWidget {
  const _ContactChannelCard({
    required this.icon,
    required this.iconBackground,
    required this.iconColor,
    required this.title,
    required this.description,
    required this.status,
    required this.statusColor,
    required this.statusBackground,
  });

  final IconData icon;
  final Color iconBackground;
  final Color iconColor;
  final String title;
  final String description;
  final String status;
  final Color statusColor;
  final Color statusBackground;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(17),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(
          color: const Color(0xFFE9EEEE),
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x080A1128),
            blurRadius: 16,
            offset: Offset(0, 5),
          ),
        ],
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(
              color: iconBackground,
              borderRadius: BorderRadius.circular(17),
            ),
            child: Icon(
              icon,
              color: iconColor,
              size: 27,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    color: Color(0xFF252638),
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  description,
                  style: const TextStyle(
                    color: Color(0xFF777986),
                    fontSize: 12,
                    height: 1.55,
                  ),
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: statusBackground,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    status,
                    style: TextStyle(
                      color: statusColor,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Icon(
            Icons.lock_outline_rounded,
            color: Colors.grey.shade400,
            size: 19,
          ),
        ],
      ),
    );
  }
}
