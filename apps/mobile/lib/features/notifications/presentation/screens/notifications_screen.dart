
import 'package:flutter/material.dart';

import '../../../../core/theme/app_theme.dart';

class NotificationItem {
  const NotificationItem({
    required this.title,
    required this.body,
    required this.date,
  });

  final String title;
  final String body;
  final DateTime date;
}

class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({
    super.key,
    this.notifications = const [],
  });

  /// تستقبل الإشعارات الحقيقية من API أو State Management.
  final List<NotificationItem> notifications;

  static const Color _backgroundColor = Color(0xFFFFFFFF);
  static const Color _dividerColor = Color(0xFFF0F1F1);
  static const Color _textColor = Color(0xFF202B2A);
  static const Color _secondaryTextColor = Color(0xFF858F8D);

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: _backgroundColor,
        appBar: AppBar(
          toolbarHeight: 66,
          backgroundColor: Colors.white,
          surfaceTintColor: Colors.transparent,
          elevation: 0,
          scrolledUnderElevation: 0,
          centerTitle: true,
          title: const Text(
            'الإشعارات',
            style: TextStyle(
              color: _textColor,
              fontSize: 21,
              fontWeight: FontWeight.w800,
              letterSpacing: -0.3,
            ),
          ),
          leadingWidth: 64,
          leading: IconButton(
            onPressed: () => Navigator.of(context).maybePop(),
            splashRadius: 24,
            icon: const Icon(
              Icons.chevron_right_rounded,
              color: _textColor,
              size: 34,
            ),
          ),
          bottom: const PreferredSize(
            preferredSize: Size.fromHeight(7),
            child: Divider(
              height: 7,
              thickness: 7,
              color: _dividerColor,
            ),
          ),
        ),
        body: SafeArea(
          top: false,
          child: notifications.isEmpty
              ? const _EmptyNotifications()
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(17, 20, 17, 28),
                  itemCount: notifications.length,
                  separatorBuilder: (_, __) =>
                      const SizedBox(height: 15),
                  itemBuilder: (context, index) {
                    return _NotificationCard(
                      item: notifications[index],
                    );
                  },
                ),
      ),
    );
  }
}

class _NotificationCard extends StatelessWidget {
  const _NotificationCard({
    required this.item,
  });

  final NotificationItem item;

  static const List<String> _months = [
    'يناير',
    'فبراير',
    'مارس',
    'أبريل',
    'مايو',
    'يونيو',
    'يوليو',
    'أغسطس',
    'سبتمبر',
    'أكتوبر',
    'نوفمبر',
    'ديسمبر',
  ];

  String _formatDate(DateTime date) {
    final hour = date.hour % 12 == 0 ? 12 : date.hour % 12;
    final minute = date.minute.toString().padLeft(2, '0');
    final period = date.hour >= 12 ? 'م' : 'ص';

    return '${date.day} ${_months[date.month - 1]}، $hour:$minute $period';
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(19, 17, 19, 14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(19),
        border: Border.all(
          color: const Color(0xFFF0F2F1),
          width: 1,
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0D172B28),
            blurRadius: 13,
            spreadRadius: 0,
            offset: Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            item.title,
            textAlign: TextAlign.right,
            style: const TextStyle(
              color: Color(0xFF202B2A),
              fontSize: 17,
              fontWeight: FontWeight.w800,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 7),
          Text(
            item.body,
            textAlign: TextAlign.right,
            style: const TextStyle(
              color: Color(0xFF505B59),
              fontSize: 14.5,
              fontWeight: FontWeight.w400,
              height: 1.75,
            ),
          ),
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerLeft,
            child: Directionality(
              textDirection: TextDirection.rtl,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.access_time_rounded,
                    size: 14,
                    color: Color(0xFFADB6B3),
                  ),
                  const SizedBox(width: 5),
                  Text(
                    _formatDate(item.date),
                    style: const TextStyle(
                      color: Color(0xFF9AA4A1),
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _EmptyNotifications extends StatelessWidget {
  const _EmptyNotifications();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 104,
              height: 104,
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.09),
                shape: BoxShape.circle,
              ),
              child: Center(
                child: Container(
                  width: 76,
                  height: 76,
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.10),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.notifications_none_rounded,
                    color: AppColors.primary,
                    size: 39,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 25),
            const Text(
              'لا توجد إشعارات حالياً',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: Color(0xFF202B2A),
                fontSize: 19,
                fontWeight: FontWeight.w800,
                height: 1.5,
              ),
            ),
            const SizedBox(height: 10),
            const Text(
              'ستظهر هنا تحديثات رحلاتك ومعلومات حسابك '
              'وكل ما يهمك في مشوار.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: Color(0xFF929C99),
                fontSize: 14,
                fontWeight: FontWeight.w400,
                height: 1.9,
              ),
            ),
            const SizedBox(height: 22),
            Container(
              padding: const EdgeInsets.symmetric(
                horizontal: 17,
                vertical: 9,
              ),
              decoration: BoxDecoration(
                color: const Color(0xFFF3F8F7),
                borderRadius: BorderRadius.circular(30),
              ),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.check_circle_outline_rounded,
                    color: AppColors.primary,
                    size: 17,
                  ),
                  SizedBox(width: 7),
                  Text(
                    'كل شيء محدث',
                    style: TextStyle(
                      color: Color(0xFF71817D),
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
