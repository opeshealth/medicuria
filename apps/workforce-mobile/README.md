# OPES Triage mobile app (Expo)

Patient and staff companion app for OPES Triage, built with Expo + expo-router + TypeScript.

## Run

```bash
cd mobile
npm install
# API base URL (defaults to http://triage.test/api/v1). Use your machine's LAN IP on a real device.
export EXPO_PUBLIC_API_URL=http://192.168.1.10/api/v1   # PowerShell: $env:EXPO_PUBLIC_API_URL="..."
npx expo start          # then press a (Android), i (iOS), w (web), or scan the QR in Expo Go
```

Checks: `npx tsc --noEmit`, `npx expo-doctor`, `npx expo export --platform web`.

## Structure

- `app/_layout.tsx` - fonts, `A11yProvider`, `SafeAreaProvider`, stack
- `app/index.tsx` - role chooser (patient / staff)
- `app/(patient)/`, `app/(staff)/` - role screens
- `src/theme.ts` - brand palette, type scale, spacing, 48px minimum target
- `src/a11y/A11yProvider.tsx` - text size, high contrast, read aloud, haptics (prefs in secure store key `opes.a11y`)
- `src/components/` - accessible building blocks
- `src/api/client.ts` - fetch client; bearer token from secure store key `opes.token`
