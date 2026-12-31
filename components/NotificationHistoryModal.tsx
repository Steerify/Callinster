import { Ionicons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import React, { useEffect, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../contexts/ThemeContext";
import { NotificationRecord, NotificationStatus } from "../types/callinster";
import {
  markNotificationStatus,
  reconcileExpiredNotifications,
} from "../utils/notificationEngine";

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
  const insets = useSafeAreaInsets();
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
        return { label: "Attended", color: colors.success, icon: "checkmark-circle" as const };
      case "rejected":
        return { label: "Missed", color: colors.error, icon: "close-circle" as const };
      default:
        return { label: "Upcoming", color: colors.warning, icon: "time" as const };
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[hStyles.overlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            hStyles.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={[hStyles.sheetHandle, { backgroundColor: colors.border }]} />
          <View style={hStyles.header}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[hStyles.title, { color: colors.text }]}>
                Activity
              </Text>
              <Text style={{ fontSize: 12.5, color: colors.subtext, marginTop: 2 }}>
                Your recent & upcoming call reminders
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={hStyles.closeBtn}>
              <Ionicons name="close" size={22} color={colors.subtext} />
            </TouchableOpacity>
          </View>

          {/* Stats bar */}
          <View
            style={[
              hStyles.statsRow,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={hStyles.statBox}>
              <Text style={[hStyles.statValue, { color: colors.success }]}>
                {counts.attended}
              </Text>
              <Text style={[hStyles.statLabel, { color: colors.subtext }]}>
                Attended
              </Text>
            </View>
            <View style={[hStyles.statBox, hStyles.statDivider, { borderColor: colors.divider }]}>
              <Text style={[hStyles.statValue, { color: colors.error }]}>
                {counts.rejected}
              </Text>
              <Text style={[hStyles.statLabel, { color: colors.subtext }]}>
                Missed
              </Text>
            </View>
            <View style={hStyles.statBox}>
              <Text style={[hStyles.statValue, { color: colors.warning }]}>
                {counts.pending}
              </Text>
              <Text style={[hStyles.statLabel, { color: colors.subtext }]}>
                Upcoming
              </Text>
            </View>
          </View>

          {/* Filter pills */}
          <View style={hStyles.filterRow}>
            {(["all", "attended", "rejected", "pending"] as const).map((tab) => {
              const active = filter === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  onPress={() => setFilter(tab)}
                  style={[
                    hStyles.filterPill,
                    {
                      backgroundColor: active ? colors.primary : colors.card,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? "#FFFFFF" : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: "700",
                    }}
                  >
                    {tab === "rejected"
                      ? "Missed"
                      : tab === "pending"
                        ? "Upcoming"
                        : tab.charAt(0).toUpperCase() + tab.slice(1)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24 }}
          >
            {visibleRecords.length === 0 ? (
              <View style={hStyles.emptyWrap}>
                <Ionicons
                  name="notifications-off-outline"
                  size={44}
                  color={colors.placeholder}
                />
                <Text
                  style={{
                    color: colors.subtext,
                    fontSize: 14,
                    marginTop: 10,
                    textAlign: "center",
                  }}
                >
                  No notifications in this view yet.
                </Text>
              </View>
            ) : (
              visibleRecords.map((item) => {
                const meta = statusMeta(item.status);
                return (
                  <View
                    key={item.id}
                    style={[
                      hStyles.itemCard,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <View style={hStyles.itemTop}>
                      <Text
                        style={[hStyles.itemTitle, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <View
                        style={[
                          hStyles.statusBadge,
                          { backgroundColor: `${meta.color}1C` },
                        ]}
                      >
                        <Ionicons name={meta.icon} size={13} color={meta.color} />
                        <Text style={[hStyles.statusText, { color: meta.color }]}>
                          {meta.label}
                        </Text>
                      </View>
                    </View>

                    <Text
                      style={{
                        color: colors.textSecondary,
                        fontSize: 13,
                        lineHeight: 18,
                        marginTop: 4,
                      }}
                    >
                      {item.body}
                    </Text>

                    <View style={hStyles.itemFooter}>
                      <Text style={{ color: colors.subtext, fontSize: 11.5 }}>
                        {new Date(item.scheduledFor).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {item.mood ? ` · Mood: ${item.mood}` : ""}
                      </Text>

                      {item.contactPhone ? (
                        <TouchableOpacity
                          style={[
                            hStyles.callBackBtn,
                            { backgroundColor: colors.primary },
                          ]}
                          onPress={async () => {
                            await markNotificationStatus(
                              item.notificationId,
                              "attended"
                            );
                            await refresh();
                            onCallContact(item.contactPhone!, item.app || "phone");
                          }}
                        >
                          <Ionicons name="call" size={12} color="#FFFFFF" />
                          <Text
                            style={{
                              color: "#FFFFFF",
                              fontSize: 11.5,
                              fontWeight: "700",
                            }}
                          >
                            {item.status === "rejected" ? "Reconnect" : "Call"}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const hStyles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 12,
    maxHeight: "88%",
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 14,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
  },
  title: { fontSize: 19, fontWeight: "800" },
  closeBtn: { padding: 4 },
  statsRow: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    marginBottom: 12,
  },
  statBox: { flex: 1, alignItems: "center" },
  statDivider: { borderLeftWidth: 1, borderRightWidth: 1 },
  statValue: { fontSize: 18, fontWeight: "800" },
  statLabel: { fontSize: 11, marginTop: 2, fontWeight: "600" },
  filterRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  emptyWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 44,
  },
  itemCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    marginBottom: 10,
  },
  itemTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  itemTitle: { fontSize: 14, fontWeight: "700", flex: 1 },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  statusText: { fontSize: 11, fontWeight: "700" },
  itemFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
  },
  callBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
});
