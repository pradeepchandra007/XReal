# XReal — Commercial Real Estate App

Cross-platform iOS & Android app built with **Expo (React Native)** + **Supabase**.

## Features

- Browse commercial property listings (office, retail, industrial, land, mixed-use)
- Full-text + filter search (type, listing type, price range, size)
- Interactive map view with custom price pins
- Property detail with image carousel, stats, and agent info
- Save/bookmark properties
- Contact agent via in-app inquiry form
- Auth (sign in / sign up) via Supabase Auth

## Tech Stack

| Layer      | Technology                          |
|------------|-------------------------------------|
| Mobile     | Expo SDK 51 · React Native · TypeScript |
| Navigation | Expo Router (file-based)            |
| State      | Zustand                             |
| Backend    | Supabase (PostgreSQL + Auth + Storage) |
| Maps       | react-native-maps (Google Maps)     |
| UI         | Custom components + @expo/vector-icons |

## Project Structure

```
xreal/
├── app/
│   ├── _layout.tsx          # Root layout — auth listener
│   ├── (tabs)/              # Bottom tab navigator
│   │   ├── index.tsx        # Home screen
│   │   ├── listings.tsx     # Search & browse
│   │   ├── map.tsx          # Map view
│   │   ├── saved.tsx        # Saved properties
│   │   └── profile.tsx      # User profile
│   ├── (auth)/
│   │   ├── sign-in.tsx
│   │   └── sign-up.tsx
│   └── property/[id].tsx    # Property detail
├── components/
│   ├── common/              # Button, SearchBar
│   ├── property/            # PropertyCard, FilterSheet
│   └── map/                 # PropertyMapPin
├── constants/Colors.ts      # Design tokens
├── hooks/                   # Custom React hooks
├── lib/
│   ├── supabase.ts          # Supabase client
│   ├── api.ts               # Data access layer
│   └── schema.sql           # Full database schema
├── store/
│   ├── authStore.ts         # Zustand auth state
│   └── propertyStore.ts     # Zustand property state
└── types/index.ts           # TypeScript types
```

## Quick Start

### 1. Prerequisites

- Node.js 18+
- [Expo CLI](https://docs.expo.dev/get-started/installation/): `npm install -g expo-cli`
- iOS Simulator (macOS) or Android Emulator, or the **Expo Go** app on your phone

### 2. Install dependencies

```bash
npm install
```

### 3. Set up Supabase

1. Create a free project at [supabase.com](https://supabase.com)
2. Go to **SQL Editor** and run `lib/schema.sql` to create all tables and RLS policies
3. Copy your project URL and anon key from **Project Settings → API**

### 4. Configure environment

```bash
cp .env.example .env.local
# Edit .env.local and add your Supabase URL and anon key
```

### 5. Configure Google Maps (required for map screen)

**Android:** Add your Google Maps API key to `app.json`:
```json
"android": {
  "config": {
    "googleMaps": { "apiKey": "YOUR_ANDROID_MAPS_KEY" }
  }
}
```

**iOS:** Add to `app.json`:
```json
"ios": {
  "config": {
    "googleMapsApiKey": "YOUR_IOS_MAPS_KEY"
  }
}
```

Get a key at [Google Cloud Console](https://console.cloud.google.com/) — enable the Maps SDK for Android and Maps SDK for iOS.

### 6. Run the app

```bash
# Start dev server
npm start

# Or target a specific platform
npm run ios      # iOS Simulator
npm run android  # Android Emulator
```

## Adding Seed Data

After running the schema, add a sample agent and properties via the Supabase Table Editor or SQL:

```sql
-- 1. Create an auth user via Supabase Auth (Dashboard > Auth > Users)
-- 2. Insert an agent linked to that user
INSERT INTO agents (name, email, phone, company, license_number)
VALUES ('Jane Smith', 'jane@example.com', '555-0100', 'XReal Brokerage', 'CA-DRE-12345');

-- 3. Insert a property
INSERT INTO properties (
  title, description, type, listing_type, price, price_unit,
  size, address, city, state, zip, latitude, longitude,
  images, features, featured, agent_id
) VALUES (
  'Downtown Office Tower — Floor 12',
  'Prime Class A office space in the heart of downtown.',
  'office', 'lease', 45, 'sqft',
  8500, '123 Market St', 'San Francisco', 'CA', '94105',
  37.7946, -122.3999,
  ARRAY['https://images.unsplash.com/photo-1497366216548-37526070297c?w=800'],
  ARRAY['24/7 Access', 'Fiber Internet', 'Conference Rooms', 'Rooftop Terrace'],
  true,
  (SELECT id FROM agents LIMIT 1)
);
```

## Deployment

### iOS (App Store)
```bash
npx expo build:ios
# Or with EAS Build (recommended):
npx eas build --platform ios
```

### Android (Play Store)
```bash
npx eas build --platform android
```

Set up EAS: `npm install -g eas-cli && eas login && eas build:configure`

## Environment Variables

| Variable | Description |
|----------|-------------|
| `EXPO_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase anon (public) key |

## License

MIT
