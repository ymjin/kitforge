/**
 * Capacitor 앱의 FCM 토큰 등록 · 해제. 웹 · PWA에서는 아무것도 하지 않는다.
 * `@capacitor/core` · `@capacitor-firebase/messaging`은 동적으로 가져온다(웹 번들에 네이티브 SDK가 들어가지 않게).
 *
 * ⛔ 알림 수신 · 클릭 리스너는 여기서 달지 않는다 — 「켤 때」만 불리므로 앱을 다시 켜면 사라진다.
 *    앱 시작 때 한 번 다는 곳(예: 루트 provider)에 둔다.
 */

export type NativePlatform = "ios" | "android";

export interface CapacitorResult {
  ok: boolean;
  reason?: "not-native" | "not-granted" | "no-token" | "register-failed";
  message: string;
}

async function native() {
  const { Capacitor } = await import("@capacitor/core");
  if (!Capacitor.isNativePlatform()) return null;
  const { FirebaseMessaging } = await import("@capacitor-firebase/messaging");
  return { Capacitor, FirebaseMessaging };
}

/** 권한 요청 → 토큰 발급 → 서버 등록. */
export async function registerCapacitorFcm(o: {
  register: (input: { token: string; platform: NativePlatform; userAgent: string }) => Promise<boolean | { success: boolean; message?: string }>;
}): Promise<CapacitorResult> {
  const n = await native();
  if (!n) return { ok: false, reason: "not-native", message: "네이티브 앱이 아닙니다." };
  const permission = await n.FirebaseMessaging.requestPermissions();
  if (permission.receive !== "granted") return { ok: false, reason: "not-granted", message: "알림 권한이 허용되지 않았습니다." };
  const { token } = await n.FirebaseMessaging.getToken();
  if (!token) return { ok: false, reason: "no-token", message: "FCM 토큰을 발급받지 못했습니다." };
  const platform = n.Capacitor.getPlatform() as NativePlatform;
  const r = await o.register({ token, platform, userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "" });
  const ok = typeof r === "boolean" ? r : r.success;
  return ok
    ? { ok: true, message: "알림이 활성화되었습니다." }
    : { ok: false, reason: "register-failed", message: (typeof r === "object" && r.message) || "알림 등록에 실패했습니다." };
}

/**
 * 토큰을 **읽고 나서** 지운다 — 지운 직후의 `getToken()`은 새 토큰을 발급하므로 순서가 뒤집히면
 * 저장된 적 없는 토큰을 지우고 옛 행이 남는다.
 */
export async function unregisterCapacitorFcm(o: { unregister: (token: string) => Promise<unknown> }): Promise<CapacitorResult> {
  const n = await native();
  if (!n) return { ok: false, reason: "not-native", message: "" };
  const { token } = await n.FirebaseMessaging.getToken().catch(() => ({ token: "" }));
  await n.FirebaseMessaging.deleteToken();
  if (token) await o.unregister(token);
  else console.warn("[push] FCM 해제 — 토큰을 읽지 못해 서버 행을 지우지 못했다(다음 발송 실패 때 정리된다)");
  return { ok: true, message: "알림이 비활성화되었습니다." };
}
