// Trial run of a smaller Android APK: only the EAS "preview" profile gets code shrinking and
// phone-only CPU types. Once a preview build works on a real phone, use this for production too.
const smallAndroidBuild = process.env.EAS_BUILD_PROFILE === "preview"
  ? {
      "enableMinifyInReleaseBuilds": true,
      "enableShrinkResourcesInReleaseBuilds": true,
      "buildArchs": ["armeabi-v7a", "arm64-v8a"],
      "extraProguardRules": [
        "-keep class com.swmansion.reanimated.** { *; }",
        "-keep class com.facebook.react.turbomodule.** { *; }"
      ].join("\n")
    }
  : {};

module.exports = {
  "expo": {
    "name": "Callinster",
    "slug": "Callinster",
    "version": "1.0.0",
    "orientation": "portrait",
    "icon": "./assets/images/icon.png",
    "splash": {
      "image": "./assets/images/icon.png",
      "resizeMode": "contain",
      "backgroundColor": "#000000"
    },
    "scheme": "callinster",
    "userInterfaceStyle": "automatic",
    "newArchEnabled": true,
    "android": {
      "allowBackup": true,
      "adaptiveIcon": {
        "foregroundImage": "./assets/images/adaptive-icon.png",
        "backgroundColor": "#000000"
      },
      "edgeToEdgeEnabled": true,
      "package": "com.callinster",
      "permissions": [
        "NOTIFICATIONS",
        "SCHEDULE_EXACT_ALARM",
        "WAKE_LOCK",
        "READ_CONTACTS"
      ],
      "googleServicesFile": process.env.GOOGLE_SERVICES_FILE,
      "versionCode": 1
    },
    "ios": {
      "bundleIdentifier": "com.callinster",
      "buildNumber": "1.0.0",
      "supportsTablet": true,
      "infoPlist": {
        "UIBackgroundModes": [
          "remote-notification"
        ],
        "NSContactsUsageDescription": "Allow Callinster to access your contacts for easy call scheduling"
      }
    },
    "web": {
      "bundler": "metro",
      "output": "static",
      "favicon": "./assets/images/favicon.png"
    },
    "plugins": [
      "expo-router",
      [
        "expo-splash-screen",
        {
          "image": "./assets/images/splash-icon.png",
          "imageWidth": 200,
          "resizeMode": "contain",
          "backgroundColor": "#000000"
        }
      ],
      [
        "expo-notifications",
        {
          "icon": "./assets/images/icon.png",
          "color": "#ffffff"
        }
      ],
      "expo-font",
      "expo-web-browser",
      [
        "expo-secure-store",
        {
          "configureAndroidBackup": true
        }
      ],
      "expo-iap",
      [
        "expo-build-properties",
        {
          "android": {
            "jvmArgs": "-Xmx2048m -XX:MaxMetaspaceSize=512m",
            ...smallAndroidBuild
          }
        }
      ],
      [
        "react-native-google-mobile-ads",
        {
          "androidAppId": "ca-app-pub-5592901106185844~2435209535",
          "iosAppId": process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID || "ca-app-pub-3940256099942544~1458002511"
        }
      ]
    ],
    "experiments": {
      "typedRoutes": true
    },
    "notification": {
      "icon": "./assets/images/icon.png",
      "color": "#5E72E4",
      "iosDisplayInForeground": true,
      "androidMode": "default",
      "androidCollapsedTitle": "Callinster"
    },
    "updates": {
      "fallbackToCacheTimeout": 0,
      "url": "https://u.expo.dev/85f39e43-cf2f-4045-8a69-1b8caff0b399"
    },
    "extra": {
      "eas": {
        "projectId": "85f39e43-cf2f-4045-8a69-1b8caff0b399"
      }
    },
    "owner": "steerify9ja"
  }
}
