import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppLook } from "./AppLook";

const lookAt = (path: string) => {
  const { unmount } = render(<MemoryRouter initialEntries={[path]}><AppLook /></MemoryRouter>);
  const on = document.documentElement.classList.contains("theme-workspace");
  unmount();
  return on;
};

describe("AppLook (D-2676)", () => {
  // Break caught: a client goes from the agent's blue workspace link to a portal, sign-in or intake in the public site's red.
  it.each(["/client", "/start", "/login", "/intake-invite", "/client-intake/i1", "/manuscript/EAA-2026-0001", "/profile", "/home", "/leads/l1"])("gives %s the app's look", (path) => {
    expect(lookAt(path)).toBe(true);
  });

  it.each(["/", "/brokers", "/peos/", "/privacy", "/b/token", "/portal"])("leaves %s as the public site", (path) => {
    expect(lookAt(path)).toBe(false);
  });
});
