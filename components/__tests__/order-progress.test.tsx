// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OrderProgress } from "../order-progress";

describe("OrderProgress", () => {
  afterEach(cleanup);

  it("marks earlier steps done and the current step active", () => {
    render(<OrderProgress status="PROCESSING" />);
    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(5);
    expect(steps[2].getAttribute("aria-current")).toBe("step");
    expect(steps[0].textContent).toContain("✓");
    expect(steps[4].textContent).not.toContain("✓");
  });

  it("shows a single stopped message for a cancelled order", () => {
    render(<OrderProgress status="CANCELLED" />);
    expect(screen.getByTestId("order-progress-stopped").textContent).toBe("تم إلغاء الطلب");
    expect(screen.queryByTestId("order-progress")).toBeNull();
  });

  it("renders nothing for an unknown status", () => {
    const { container } = render(<OrderProgress status="WHAT" />);
    expect(container.firstChild).toBeNull();
  });
});
