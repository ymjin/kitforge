/**
 * 브라우저 Web Push 구독 — 지원 판정 · 구독 · 해제 · 하루 한 번 재등록.
 *
 * - 서버 저장은 호출자가 넘긴 `register` · `unregister`가 한다(Server Action · fetch 아무거나).
 * - ⚠️ 권한 요청(`requestPermission: true`)은 **사용자 탭 핸들러 안에서만** 부른다 — iOS 홈 화면 웹 앱은 그 밖의 요청을 거절한다.
 * - 다른 VAPID 키로 만든 옛 구독은 발송이 영구 실패(Apple `VapidPkHashMismatch`)하므로 해지 후 새로 구독한다.
 */

export type PushSupport =
  | { supported: true; permission: NotificationPermission }
  | { supported: false; reason: "ssr" | "no-service-worker" | "no-push-manager" | "no-notification-api" };

export function getPushSupport(): PushSupport {
  if (typeof window === "undefined") return { supported: false, reason: "ssr" };
  if (!("serviceWorker" in navigator)) return { supported: false, reason: "no-service-worker" };
  if (!("PushManager" in window)) return { supported: false, reason: "no-push-manager" };
  if (!("Notification" in window)) return { supported: false, reason: "no-notification-api" };
  return { supported: true, permission: Notification.permission };
}

export function isIOS(): boolean {
  return typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);
}

/** 홈 화면에 추가된 웹 앱으로 실행 중인가(iOS 16.4+ 푸시는 이때만 된다). */
export function isIOSStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia?.("(display-mode: standalone)")?.matches === true;
}

/** base64url VAPID 공개키 → `applicationServerKey`용 바이트. */
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

/** 구독을 만들 때 쓴 키가 지금 키와 다른가. 브라우저가 키를 알려 주지 않으면(`null`) false — 판단 불가 시 유지. */
export function isServerKeyMismatch(subscriptionKey: ArrayBuffer | null | undefined, currentKey: Uint8Array): boolean {
  if (!subscriptionKey) return false;
  const a = new Uint8Array(subscriptionKey);
  if (a.length !== currentKey.length) return true;
  for (let i = 0; i < a.length; i++) if (a[i] !== currentKey[i]) return true;
  return false;
}

/** 서버로 보낼 구독 — `parseSubscription()`(server)이 받는 모양 */
export interface SubscriptionJSON {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent: string;
}

export type SubscribeFailReason =
  | "unsupported"
  | "no-vapid-key"
  | "ios-not-standalone"
  | "denied"
  | "not-granted"
  | "no-subscription"
  | "register-failed"
  | "error";

export type SubscribeResult = { ok: true; subscription: SubscriptionJSON } | { ok: false; reason: SubscribeFailReason; message: string };

export const SUBSCRIBE_MESSAGES: Record<SubscribeFailReason | "ok", string> = {
  ok: "알림이 활성화되었습니다.",
  unsupported: "이 브라우저는 푸시 알림을 지원하지 않습니다.",
  "no-vapid-key": "푸시 설정이 누락되었습니다. 관리자에게 문의해 주세요.",
  "ios-not-standalone": "iOS는 홈 화면에 추가한 후 알림을 켤 수 있습니다.",
  denied: "브라우저 설정에서 알림을 차단해 두셨습니다.",
  "not-granted": "알림 권한이 허용되지 않았습니다.",
  "no-subscription": "구독 정보를 발급받지 못했습니다.",
  "register-failed": "알림 등록에 실패했습니다. 잠시 뒤 다시 시도해 주세요.",
  error: "알림을 켜지 못했습니다.",
};

export interface SubscribeOptions {
  vapidPublicKey: string | undefined;
  /** 서버 저장. 성공이면 true(또는 `{ success: true }`). */
  register: (sub: SubscriptionJSON) => Promise<boolean | { success: boolean; message?: string }>;
  /** 권한이 아직 없으면 묻는다. 기본 false(권한이 이미 granted일 때만 구독). */
  requestPermission?: boolean;
  /** 기본 `navigator.serviceWorker.ready` */
  registration?: ServiceWorkerRegistration | Promise<ServiceWorkerRegistration>;
}

const fail = (reason: SubscribeFailReason, message = SUBSCRIBE_MESSAGES[reason]): SubscribeResult => ({ ok: false, reason, message });

function toJSON(sub: PushSubscription): SubscriptionJSON | null {
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return null;
  return { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, userAgent: navigator.userAgent };
}

const registered = (r: boolean | { success: boolean; message?: string }) => (typeof r === "boolean" ? { ok: r, message: undefined } : { ok: r.success, message: r.message });

/** 권한 확인(선택: 요청) → 구독(없거나 키가 다르면 새로) → 서버 등록. */
export async function subscribeWebPush(o: SubscribeOptions): Promise<SubscribeResult> {
  const support = getPushSupport();
  if (!support.supported) return fail("unsupported");
  if (!o.vapidPublicKey) return fail("no-vapid-key");
  if (isIOS() && !isIOSStandalone()) return fail("ios-not-standalone");
  if (Notification.permission === "denied") return fail("denied");
  try {
    const permission = Notification.permission === "granted" ? "granted" : o.requestPermission ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") return fail("not-granted");
    const reg = await (o.registration ?? navigator.serviceWorker.ready);
    const serverKey = urlBase64ToUint8Array(o.vapidPublicKey);
    let sub = await reg.pushManager.getSubscription();
    if (sub && isServerKeyMismatch(sub.options.applicationServerKey, serverKey)) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey });
    const json = toJSON(sub);
    if (!json) return fail("no-subscription");
    const r = registered(await o.register(json));
    return r.ok ? { ok: true, subscription: json } : fail("register-failed", r.message ?? SUBSCRIBE_MESSAGES["register-failed"]);
  } catch (err) {
    console.warn("[push] 구독 실패:", err instanceof Error ? err.name : "unknown");
    return fail("error");
  }
}

/** 브라우저 구독 해지 → 서버 삭제. 구독이 없으면 `{ ok: true, removed: false }`. */
export async function unsubscribeWebPush(o: {
  unregister: (endpoint: string) => Promise<boolean | { success: boolean; message?: string }>;
  registration?: ServiceWorkerRegistration | Promise<ServiceWorkerRegistration>;
}): Promise<{ ok: boolean; removed: boolean; message?: string }> {
  if (!getPushSupport().supported) return { ok: true, removed: false };
  const reg = await (o.registration ?? navigator.serviceWorker.ready);
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return { ok: true, removed: false };
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  const r = registered(await o.unregister(endpoint));
  return { ok: r.ok, removed: true, message: r.message };
}

/** 이 기기에 활성 구독이 있는가(토글 초기 상태). */
export async function hasActiveSubscription(registration?: ServiceWorkerRegistration | Promise<ServiceWorkerRegistration>): Promise<boolean> {
  const s = getPushSupport();
  if (!s.supported || s.permission !== "granted") return false;
  try {
    const reg = await (registration ?? navigator.serviceWorker.ready);
    return !!(await reg.pushManager.getSubscription());
  } catch {
    return false;
  }
}

export const PUSH_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

/**
 * 앱을 열 때 이미 있는 구독을 서버에 다시 알릴까 — 순수 함수.
 * 네이티브 앱(FCM)이거나 권한이 없거나 브라우저 구독이 없으면 false(새로 만들지 않는다).
 * 마지막 재등록 뒤 `intervalMs`가 안 지났으면 false. 기록이 없거나 이상하면(미래) true.
 */
export function shouldRefreshPush(env: {
  isNative: boolean;
  permission: NotificationPermission | "unsupported";
  hasBrowserSubscription: boolean;
  lastRefreshAt: number | null;
  now: number;
  intervalMs?: number;
}): boolean {
  if (env.isNative || env.permission !== "granted" || !env.hasBrowserSubscription) return false;
  if (env.lastRefreshAt === null || !Number.isFinite(env.lastRefreshAt) || env.lastRefreshAt > env.now) return true;
  return env.now - env.lastRefreshAt >= (env.intervalMs ?? PUSH_REFRESH_INTERVAL_MS);
}

/**
 * 앱을 열 때 하루 한 번 기존 구독을 서버에 다시 등록한다(서버가 구독을 잃어도 되살아나게).
 * ⛔ 권한을 묻거나 구독을 새로 만들지 않는다. 실패해도 던지지 않는다(다음 실행에 다시).
 */
export async function refreshPushSubscription(o: {
  register: (sub: SubscriptionJSON) => Promise<boolean | { success: boolean }>;
  /** localStorage 키(서비스마다 다르게) */
  storageKey: string;
  isNative?: boolean | (() => boolean | Promise<boolean>);
  intervalMs?: number;
  now?: number;
}): Promise<boolean> {
  try {
    const support = getPushSupport();
    if (!support.supported) return false;
    const isNative = typeof o.isNative === "function" ? await o.isNative() : !!o.isNative;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    let last: number | null = null;
    try {
      const raw = localStorage.getItem(o.storageKey);
      last = raw ? Number(raw) : null;
    } catch {
      last = null;
    }
    const now = o.now ?? Date.now();
    if (!shouldRefreshPush({ isNative, permission: support.permission, hasBrowserSubscription: !!sub, lastRefreshAt: last, now, intervalMs: o.intervalMs })) return false;
    const json = toJSON(sub!);
    if (!json || !registered(await o.register(json)).ok) return false;
    try {
      localStorage.setItem(o.storageKey, String(now));
    } catch {
      /* 저장이 막혔으면 다음 실행에 다시 보낸다 */
    }
    return true;
  } catch (err) {
    console.warn("[push] 구독 재확인 실패:", err instanceof Error ? err.name : "unknown");
    return false;
  }
}
