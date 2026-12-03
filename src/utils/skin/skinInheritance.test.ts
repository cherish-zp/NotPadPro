import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  BU_YING_SKIN_IDS,
  normalizeInheritedSkin,
  readBuyingSkinSelection,
  resetInheritanceCache,
} from "./skinInheritance";

type InvokeFn = (cmd: string) => Promise<string | null>;

describe("normalizeInheritedSkin", () => {
  it("random 原样通过（交给前端随机池逻辑）", () => {
    expect(normalizeInheritedSkin("random")).toBe("random");
  });

  it("9 个合法皮肤 id 原样通过", () => {
    expect(BU_YING_SKIN_IDS).toHaveLength(9);
    for (const id of BU_YING_SKIN_IDS) {
      expect(normalizeInheritedSkin(id)).toBe(id);
    }
  });

  it("非法字符串 / 大小写不匹配返回 null", () => {
    expect(normalizeInheritedSkin("bogus")).toBeNull();
    expect(normalizeInheritedSkin("Aurora")).toBeNull();
    expect(normalizeInheritedSkin("aurora ")).toBeNull();
  });

  it("空串 / null / undefined 返回 null（未继承）", () => {
    expect(normalizeInheritedSkin("")).toBeNull();
    expect(normalizeInheritedSkin(null)).toBeNull();
    expect(normalizeInheritedSkin(undefined)).toBeNull();
  });
});

describe("readBuyingSkinSelection", () => {
  beforeEach(() => {
    resetInheritanceCache();
  });

  it("成功读取并缓存：两次调用只 invoke 一次", async () => {
    const invokeFn = vi.fn<InvokeFn>().mockResolvedValue("aurora");
    expect(await readBuyingSkinSelection(invokeFn)).toBe("aurora");
    expect(await readBuyingSkinSelection(invokeFn)).toBe("aurora");
    expect(invokeFn).toHaveBeenCalledTimes(1);
    expect(invokeFn).toHaveBeenCalledWith("read_buying_skin_preference");
  });

  it("非法值归一化为 null，并同样缓存", async () => {
    const invokeFn = vi.fn<InvokeFn>().mockResolvedValue("bogus");
    expect(await readBuyingSkinSelection(invokeFn)).toBeNull();
    expect(await readBuyingSkinSelection(invokeFn)).toBeNull();
    expect(invokeFn).toHaveBeenCalledTimes(1);
  });

  it("invoke 抛异常吞掉返回 null，且不缓存（下次可重试）", async () => {
    const invokeFn = vi.fn<InvokeFn>().mockRejectedValue(new Error("ipc down"));
    expect(await readBuyingSkinSelection(invokeFn)).toBeNull();
    expect(await readBuyingSkinSelection(invokeFn)).toBeNull();
    expect(invokeFn).toHaveBeenCalledTimes(2);
  });

  it("resetInheritanceCache 后重新 invoke", async () => {
    const invokeFn = vi.fn<InvokeFn>().mockResolvedValue("random");
    expect(await readBuyingSkinSelection(invokeFn)).toBe("random");
    resetInheritanceCache();
    expect(await readBuyingSkinSelection(invokeFn)).toBe("random");
    expect(invokeFn).toHaveBeenCalledTimes(2);
  });
});
