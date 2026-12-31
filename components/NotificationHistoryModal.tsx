import * as Notifications from "expo-notifications";
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { HAIRLINE, NUMERIC, SPACE, TYPE } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { NotificationRecord, NotificationStatus } from "../types/callinster";
import {
  markNotificationStatus,
  reconcileExpiredNotifications,
} from "../utils/notificationEngine";
import { Button, EmptyState, Segmented, Sheet, Surface } from "./ui";

interface NotificationHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  onCallContact: (phoneOrContact: string, appId?: string) => void;
}

export default function NotificationHistoryModal({
  visible,
  onClose,
  onCallContact,
}: NotificationHistoryModalProps) {
  const { colors } = useTheme();
  const [records, setRecords] = useState<NotificationRecord[]>([]);
  const [filter, setFilter] = useState<"all" | NotificationStatus>("all");

  const refresh = async () => {
    const updated = await reconcileExpiredNotifications();
    setRecords(updated);
  };

  // Live: refresh on open, whenever a notification arrives or is tapped, and every 30s
  // so "Upcoming" items flip to Attended/Rejected without reopening the sheet.
  useEffect(() => {
    if (!visible) return;
    refresh();
    const received = Notifications.addNotificationReceivedListener(() => refresh());
    const response = Notifications.addNotificationResponseReceivedListener(() =>
      // Give the Home screen's handler a moment to record "attended" first.
      setTimeout(refresh, 500)
    );
    const timer = setInterval(refresh, 30_000);
    return () => {
      received.remove();
      response.remove();
      clearInterval(timer);
    };
  }, [visible]);

  const counts = {
    attended: records.filter((r) => r.status === "attended").length,
    rejected: records.filter((r) => r.status === "rejected").length,
    pending: records.filter((r) => r.status === "pending").length,
  };

  const visibleRecords =
    filter === "all" ? records : records.filter((r) => r.status === filter);

  const statusMeta = (status: NotificationStatus) => {
    switch (status) {
      case "attended":
        return { label: "Answered", color: colors.success };
      case "rejected":
        return { label: "Missed", color: colors.danger };
      default:
        return { label: "Upcoming", color: colors.textSecondary };
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Activity"
      subtitle={`${counts.attended} answered, ${counts.rejected} missed, ${counts.pending} upcoming`}
    >
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "All" },
          { value: "attended", label: "Answered" },
          { value: "rejected", label: "Missed" },
          { value: "pending", label: "Upcoming" },
        ]}
        style={styles.filter}
      />

      {visibleRecords.length === 0 ? (
        <EmptyState
          icon="notifications-outline"
          title="Nothing here yet"
          message="Reminders appear here once they're scheduled."
        />
      ) : (
        <Surface>
          {visibleRecords.map((item, idx) => {
            const meta = statusMeta(item.status);
            return (
              <View
                key={item.id}
                style={[
                  styles.item,
                  idx > 0 && { borderTopWidth: HAIRLINE, borderTopColor: colors.divider },
                ]}
              >
                <View style={styles.itemText}>
                  <Text style={[TYPE.bodyStrong, { color: colors.text }]} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={[TYPE.footnote, { color: colors.textSecondary }]}>{item.body}</Text>
                  <Text style={[TYPE.caption, NUMERIC, { color: colors.textTertiary }]}>
                    <Text style={{ color: meta.color }}>{meta.label}</Text>
                    {" · "}
                    {new Date(item.scheduledFor).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                </View>
                {item.contactPhone ? (
                  <Button
                    compact
                    variant="plain"
                    label="Call"
                    accessibilityLabel={`Call ${item.contactName || item.contactPhone}`}
                    onPress={async () => {
                      await markNotificationStatus(item.notificationId, "attended");
                      await refresh();
                      onCallContact(item.contactPhone!, item.app || "phone");
                    }}
                    style={styles.call}
                  />
                ) : null}
              </View>
            );
          })}
        </Surface>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  filter: { marginBottom: SPACE.lg },
  item: { flexDirection: "row", alignItems: "center", paddingLeft: SPACE.lg },
  itemText: { flex: 1, gap: SPACE.xs, paddingVertical: SPACE.md },
  call: { paddingHorizontal: SPACE.lg },
});
