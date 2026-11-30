// Ambient types for optional peers — consumers install the real packages.
declare module "@capacitor/core" {
  export const Capacitor: { isNativePlatform(): boolean; getPlatform(): string };
}
declare module "@capacitor-firebase/messaging" {
  export const FirebaseMessaging: {
    requestPermissions(): Promise<{ receive: string }>;
    getToken(): Promise<{ token: string }>;
    deleteToken(): Promise<void>;
  };
}
