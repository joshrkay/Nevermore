import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SharedUpdateNotice } from "./SharedUpdateNotice";

afterEach(() => vi.useRealTimers());

describe("SharedUpdateNotice", () => {
  it("says who changed which answers, and goes after a while", () => {
    vi.useFakeTimers();
    render(<SharedUpdateNotice update={{ by: "broker", fields: ["industry", "hris_system", "key_challenges", "business_goals"] }} />);
    expect(screen.getByRole("status")).toHaveTextContent(/^Your broker just updated Industry, .+ and 1 more\.$/);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
