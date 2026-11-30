import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { native: true, receive: "granted", token: "tok-1", platform: "ios" };
const deleteToken = vi.fn(async () => {});
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => state.native, getPlatform: () => state.platform } }));
vi.mock("@capacitor-firebase/messaging", () => ({
  FirebaseMessaging: { requestPermissions: async () => ({ receive: state.receive }), getToken: async () => ({ token: state.token }), deleteToken },
}));

const { registerCapacitorFcm, unregisterCapacitorFcm } = await import("./index.js");

beforeEach(() => {
  Object.assign(state, { native: true, receive: "granted", token: "tok-1", platform: "ios" });
  deleteToken.mockClear();
});

describe("registerCapacitorFcm", () => {
  it("registers the token with the platform", async () => {
    const register = vi.fn(async () => true);
    expect(await registerCapacitorFcm({ register })).toMatchObject({ ok: true });
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ token: "tok-1", platform: "ios" }));
  });
  it("does nothing on the web and reports permission or token problems", async () => {
    state.native = false;
    expect(await registerCapacitorFcm({ register: async () => true })).toMatchObject({ ok: false, reason: "not-native" });
    state.native = true;
    state.receive = "denied";
    expect(await registerCapacitorFcm({ register: async () => true })).toMatchObject({ reason: "not-granted" });
    state.receive = "granted";
    state.token = "";
    expect(await registerCapacitorFcm({ register: async () => true })).toMatchObject({ reason: "no-token" });
  });
});

describe("unregisterCapacitorFcm", () => {
  it("reads the token before deleting it", async () => {
    const order: string[] = [];
    deleteToken.mockImplementationOnce(async () => void order.push("delete"));
    const unregister = vi.fn(async (t: string) => void order.push(`unregister:${t}`));
    await unregisterCapacitorFcm({ unregister });
    expect(order).toEqual(["delete", "unregister:tok-1"]);
    expect(unregister).toHaveBeenCalledWith("tok-1");
  });
});
