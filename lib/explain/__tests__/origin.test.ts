import { afterEach, describe, expect, it, vi } from "vitest";
import { isLocalHost, publicOrigin } from "@/lib/explain/origin";

function at(hostname: string, origin: string) {
  vi.stubGlobal("window", { location: { hostname, origin } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("publicOrigin", () => {
  it("uses the deployed origin on localhost / loopback / LAN / .local", () => {
    for (const h of [
      "localhost",
      "127.0.0.1",
      "::1",
      "[::1]",
      "10.1.2.3",
      "192.168.43.7",
      "172.16.0.1",
      "172.31.255.1",
      "macbook.local",
    ]) {
      at(h, `http://${h}:3000`);
      expect(publicOrigin()).toBe("https://parchiflow.vercel.app");
    }
  });

  it("honours NEXT_PUBLIC_PUBLIC_ORIGIN on local hosts", () => {
    vi.stubEnv("NEXT_PUBLIC_PUBLIC_ORIGIN", "https://demo.example.com");
    at("localhost", "http://localhost:3000");
    expect(publicOrigin()).toBe("https://demo.example.com");
  });

  it("uses window.location.origin on a real host (incl. 172.32 / public IPs)", () => {
    at("parchiflow-git-x.vercel.app", "https://parchiflow-git-x.vercel.app");
    expect(publicOrigin()).toBe("https://parchiflow-git-x.vercel.app");
    at("172.32.0.1", "http://172.32.0.1");
    expect(publicOrigin()).toBe("http://172.32.0.1");
  });

  it("falls back server-side (no window)", () => {
    expect(publicOrigin()).toBe("https://parchiflow.vercel.app");
    expect(isLocalHost("example.com")).toBe(false);
  });
});
