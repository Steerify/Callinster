import { useAuth, useUser } from "@clerk/clerk-expo";
import * as Linking from "expo-linking";
import { useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import NotificationSettings from "../../components/NotificationSettings";
import OnboardingFlow from "../../components/OnboardingFlow";
import SubscriptionModal from "../../components/SubscriptionModal";
import { ThemeSwitch } from "../../components/ThemeSwitch";
import { Artwork, Avatar, Button, ListRow, Section, Sheet } from "../../components/ui";
import { ARTWORK, NUMERIC, ON_ART, SPACE, TYPE } from "../../constants/theme";
import { useDialog } from "../../contexts/DialogContext";
import { useSubscription } from "../../contexts/SubscriptionContext";
import { useTheme } from "../../contexts/ThemeContext";
import { isAIEnabled } from "../../utils/ai";
import {
  BackupStatus,
  backupToPhoneVault,
  getBackupStatus,
  restoreFromPhoneVault,
} from "../../utils/localBackup";

export default function Profile() {
  const { tier, isTrial, expiresAt, deletesLimit } = useSubscription();
  const { user } = useUser();
  const { signOut } = useAuth();
  const { colors } = useTheme();
  const { showDialog, showConfirm, showToast } = useDialog();
  const [notificationModalVisible, setNotificationModalVisible] =
    useState(false);
  const [showPlanDetails, setShowPlanDetails] = useState(false);
  const [accountModalVisible, setAccountModalVisible] = useState(false);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [backupModalVisible, setBackupModalVisible] = useState(false);
  const [backupStatus, setBackupStatus] = useState<BackupStatus>({
    linked: false,
    lastBackupAt: null,
  });
  const [backupBusy, setBackupBusy] = useState(false);
  const [showOnboardingReplay, setShowOnboardingReplay] = useState(false);

  const userData = {
    name: user?.fullName || "Guest",
    email: user?.primaryEmailAddress?.emailAddress || "—",
    imageUrl: user?.imageUrl,
  };
  const isPro = tier !== "basic";
  const tierLabel = isPro ? "Pro ⭐" : "Free";

  const handleBackup = () => {
    setBackupBusy(true);
    void backupToPhoneVault()
      .then(({ savedAt }) => {
        setBackupStatus({ linked: true, lastBackupAt: savedAt });
        showToast({
          title: "Backup saved",
          subtitle: "It updates automatically from now on.",
          tone: "success",
        });
      })
      .catch((error) => {
        showDialog({
          title: "Backup not completed",
          message: error instanceof Error ? error.message : "Could not save local backup.",
          tone: "error",
        });
      })
      .finally(() => setBackupBusy(false));
  };

  const handleRestore = () => {
    setBackupBusy(true);
    void restoreFromPhoneVault()
      .then(({ createdAt }) => {
        showDialog({
          title: "Backup restored",
          message: `Restored your data from the backup made on ${new Date(createdAt).toLocaleDateString()}.`,
          tone: "success",
        });
        setBackupModalVisible(false);
      })
      .catch((error) => {
        showDialog({
          title: "Restore failed",
          message: error instanceof Error ? error.message : "Could not restore backup.",
          tone: "error",
        });
      })
      .finally(() => setBackupBusy(false));
  };

  const confirmSignOut = () =>
    showConfirm({
      title: "Sign out?",
      message: "Your favorites and settings stay on this phone.",
      confirmText: "Sign out",
      destructive: true,
      onConfirm: () => {
        void signOut();
      },
    });

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Artwork source={isPro ? ARTWORK.pro : ARTWORK.hero} style={styles.hero}>
          <View style={styles.themeSwitch}>
            <ThemeSwitch color={ON_ART.text} />
          </View>
          <View style={styles.identity}>
            {userData.imageUrl ? (
              <Image
                source={{ uri: userData.imageUrl }}
                style={styles.photo}
                accessibilityIgnoresInvertColors
              />
            ) : (
              <Avatar name={userData.name} size={64} />
            )}
            <View style={styles.identityText}>
              <Text
                accessibilityRole="header"
                style={[TYPE.title, { color: ON_ART.text }]}
                numberOfLines={1}
              >
                {userData.name}
              </Text>
              <Text style={[TYPE.footnote, { color: ON_ART.textSecondary }]} numberOfLines={1}>
                {userData.email}
              </Text>
            </View>
          </View>
        </Artwork>

        <Section title="Plan">
          <ListRow
            icon="card-outline"
            title={isPro ? "Callinster Pro ⭐" : "Free plan"}
            subtitle={
              isPro
                ? expiresAt
                  ? `${isTrial ? "Free gift, active" : "Active"} until ${new Date(expiresAt).toLocaleDateString()}`
                  : "No ads, unlimited skips"
                : "Get Pro for no ads and unlimited skips"
            }
            onPress={() => setShowPlanDetails(true)}
          />
          <ListRow
            icon="play-skip-forward-outline"
            title="Skips per day"
            value={deletesLimit === Infinity ? "Unlimited" : String(deletesLimit)}
            last
          />
        </Section>

        <Section title="Preferences">
          <ListRow
            icon="notifications-outline"
            title="Mood and reminders"
            onPress={() => setNotificationModalVisible(true)}
          />
          <ListRow
            icon="compass-outline"
            title="Welcome guide"
            onPress={() => setShowOnboardingReplay(true)}
            last
          />
        </Section>

        <Section title="Data">
          <ListRow
            icon="phone-portrait-outline"
            title="Backup and restore"
            onPress={() => {
              void getBackupStatus().then(setBackupStatus);
              setBackupModalVisible(true);
            }}
          />
          <ListRow
            icon="lock-closed-outline"
            title="Privacy"
            onPress={() => setPrivacyModalVisible(true)}
            last
          />
        </Section>

        <Section title="Account">
          <ListRow
            icon="person-outline"
            title="Account details"
            onPress={() => setAccountModalVisible(true)}
          />
          <ListRow
            icon="mail-outline"
            title="Contact support"
            onPress={() => Linking.openURL("mailto:support@callinster.com")}
          />
          <ListRow
            icon="log-out-outline"
            title="Sign out"
            destructive
            chevron={false}
            onPress={confirmSignOut}
            last
          />
        </Section>
      </ScrollView>

      <Sheet
        visible={notificationModalVisible}
        onClose={() => setNotificationModalVisible(false)}
        title="Mood and reminders"
      >
        <NotificationSettings />
      </Sheet>

      <SubscriptionModal visible={showPlanDetails} onClose={() => setShowPlanDetails(false)} />

      <OnboardingFlow
        visible={showOnboardingReplay}
        userFirstName={user?.firstName || user?.fullName?.split(" ")[0] || undefined}
        mode="replay"
        onComplete={() => setShowOnboardingReplay(false)}
        onClose={() => setShowOnboardingReplay(false)}
      />

      <Sheet
        visible={accountModalVisible}
        onClose={() => setAccountModalVisible(false)}
        title="Account details"
      >
        <Section>
          <ListRow title="Name" subtitle={userData.name} />
          <ListRow title="Email" subtitle={userData.email} />
          <ListRow title="Plan" value={tierLabel} last />
        </Section>
      </Sheet>

      <Sheet
        visible={privacyModalVisible}
        onClose={() => setPrivacyModalVisible(false)}
        title="Privacy"
      >
        <View style={styles.copy}>
          {[
            "Your contacts, usernames, call history and moods are stored on this phone. Phone numbers are never uploaded.",
            ...(isAIEnabled()
              ? [
                  "When AI reminders are on, some contact names and how often you're in touch are sent to Google's Gemini to write them. You can turn this off in Mood and reminders.",
                ]
              : []),
            "Signing in shares your Google name, email and photo with our sign-in provider, Clerk.",
          ].map((paragraph) => (
            <Text key={paragraph} style={[TYPE.body, { color: colors.textSecondary }]}>
              {paragraph}
            </Text>
          ))}
        </View>
      </Sheet>

      <Sheet
        visible={backupModalVisible}
        onClose={() => setBackupModalVisible(false)}
        title="Backup and restore"
        footer={
          <>
            <Button label="Back up now" loading={backupBusy} onPress={handleBackup} />
            <Button
              label="Restore from backup"
              variant="secondary"
              disabled={backupBusy}
              onPress={handleRestore}
            />
          </>
        }
      >
        <View style={styles.copy}>
          <Text style={[TYPE.body, { color: colors.textSecondary }]}>
            Saves your favorites, VIPs, birthdays and settings to a folder you choose on this phone.
            If you reinstall Callinster, restore from the same folder.
          </Text>
          <Text style={[TYPE.footnote, NUMERIC, { color: colors.textTertiary }]}>
            {backupStatus.lastBackupAt
              ? `Last backup: ${new Date(backupStatus.lastBackupAt).toLocaleString()}`
              : backupStatus.linked
                ? "Folder chosen, no backup saved yet"
                : "No backup yet"}
          </Text>
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.sm },
  hero: {
    minHeight: 168,
    justifyContent: "space-between",
    marginTop: SPACE.sm,
    marginBottom: SPACE.xxl,
  },
  themeSwitch: { alignItems: "flex-end", padding: SPACE.xs },
  identity: { flexDirection: "row", alignItems: "center", gap: SPACE.md, padding: SPACE.lg },
  identityText: { flex: 1, gap: 2 },
  photo: { width: 64, height: 64, borderRadius: 32 },
  copy: { gap: SPACE.md, paddingBottom: SPACE.lg },
});
