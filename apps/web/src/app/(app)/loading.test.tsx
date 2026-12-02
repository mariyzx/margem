import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { messages } from "../../messages/pt-br";
import AppLoading from "./loading";

describe("AppLoading", () => {
  it("announces loading without a heading that would take the focus", () => {
    const { container } = render(<AppLoading />);
    expect(screen.getByRole("status")).toHaveTextContent(messages.common.loading);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(screen.getByRole("status").closest("[aria-busy='true']")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(container.querySelector("[tabindex='-1']")).toBeNull();
  });
});
