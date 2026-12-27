export type MyContact = {
  id: string;
  name: string;
  phoneNumbers?: { number: string }[];
  facebookUsername?: string;
  instagramUsername?: string;
  snapchatUsername?: string;
  tiktokUsername?: string;
  youtubeUsername?: string;
  linkedinUsername?: string;
};

export type DayPreference = {
  calls: boolean;
  messages: boolean;
};

export type WeeklyPreferences = {
  monday: DayPreference;
  tuesday: DayPreference;
  wednesday: DayPreference;
  thursday: DayPreference;
  friday: DayPreference;
  saturday: DayPreference;
  sunday: DayPreference;
};

export type SubscriptionTier = "basic" | "premium" | "elite";
export type BillingCycle = "monthly" | "yearly";
export type GiveawayStatus = {
  status: "disabled" | "eligible" | "claimed" | "declined" | "expired" | "ineligible" | "ended";
  tier: Exclude<SubscriptionTier, "basic"> | null;
  expiresAt: string | null;
};

export type SubscriptionState = {
  tier: SubscriptionTier;
  billingCycle: BillingCycle;
  isTrial: boolean;
  trialUsed: boolean;
  startedAt: string | null;
  expiresAt: string | null;
};

export type UserMood =
  | "happy"
  | "focused"
  | "stressed"
  | "nostalgic"
  | "celebratory";

export type NotificationStatus = "pending" | "attended" | "rejected";

export type NotificationRecord = {
  id: string;
  notificationId: string;
  type:
    | "smart-reminder"
    | "scheduled-call"
    | "holiday-reminder"
    | "ai-reminder"
    | "vip-reminder"
    | "birthday-reminder";
  contactId?: string;
  contactName: string;
  contactPhone?: string;
  app?: string;
  vip?: boolean;
  title: string;
  body: string;
  mood?: UserMood;
  holidayTitle?: string;
  scheduledFor: string;
  status: NotificationStatus;
  createdAt: string;
  resolvedAt?: string;
};

export type ScheduledCall = {
  id: string;
  contact: string;
  app: string;
  time: string;
  notificationId: string;
};

export type BirthdayReminder = {
  id: string;
  contactId?: string;
  name: string;
  phone: string;
  app: string;
  month: number;
  day: number;
  notificationId: string;
};
