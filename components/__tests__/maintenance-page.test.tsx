// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MaintenancePage } from "@/components/maintenance-page";

afterEach(cleanup);

describe("MaintenancePage", () => {
  it("shows the maintenance message", () => {
    render(<MaintenancePage />);
    expect(screen.getByText("المتجر تحت الصيانة حاليًا")).toBeTruthy();
  });

  it("shows the store name", () => {
    render(<MaintenancePage storeName="متجري" />);
    expect(screen.getByRole("heading", { name: "متجري" })).toBeTruthy();
  });
});
