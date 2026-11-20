import type { CapacitorConfig } from "@capacitor/cli";

const hostedUrl = process.env.HERMES_MOBILE_URL?.trim();

const config: CapacitorConfig = {
  appId: "app.hermes.player",
  appName: "Hermes",
  webDir: "mobile-shell",
  ...(hostedUrl
    ? {
        server: {
          url: hostedUrl,
          cleartext: false,
          androidScheme: "https",
        },
      }
    : {}),
  android: {
    allowMixedContent: false,
  },
};

export default config;
