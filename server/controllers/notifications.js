import notificationRepository from "../repositories/notificationRepository.js";

export const getNotifications = async (req, res, next) => {
  try {
    const currentUid = (req.user.uid || req.user._id).toString();
    const [notifications, unreadCount] = await Promise.all([
      notificationRepository.findByUser(currentUid, 50),
      notificationRepository.countUnread(currentUid),
    ]);
    res.json({ notifications, unreadCount });
  } catch (error) {
    next(error);
  }
};

export const markNotificationRead = async (req, res, next) => {
  try {
    const notificationId = req.params.id || req.params.notificationId;
    const currentUid = (req.user.uid || req.user._id).toString();

    if (!notificationId) {
      res.status(400);
      throw new Error("Notification ID is required");
    }

    const notification = await notificationRepository.markRead(notificationId, currentUid);

    if (!notification) {
      res.status(404);
      throw new Error("Notification not found");
    }

    res.json(notification);
  } catch (error) {
    next(error);
  }
};

export const markAllNotificationsRead = async (req, res, next) => {
  try {
    const currentUid = (req.user.uid || req.user._id).toString();
    await notificationRepository.markAllRead(currentUid);
    res.json({ message: "Notifications marked as read" });
  } catch (error) {
    next(error);
  }
};
