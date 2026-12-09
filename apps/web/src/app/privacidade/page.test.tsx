import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { messages } from "../../messages/pt-br";
import PrivacyPage from "./page";

describe("PrivacyPage", () => {
  it("renders every section with its items", () => {
    render(<PrivacyPage />);

    expect(screen.getByRole("heading", { level: 1, name: messages.privacy.title })).toBeTruthy();
    for (const section of messages.privacy.sections) {
      const heading = screen.getByRole("heading", { level: 2, name: section.title });
      const list = heading.parentElement?.querySelector("ul");
      expect(list).toBeTruthy();
      expect(within(list as HTMLElement).getAllByRole("listitem")).toHaveLength(
        section.items.length,
      );
    }
  });

  it("states where data lives and which third parties receive it", () => {
    render(<PrivacyPage />);

    expect(screen.getByText(/Oracle Cloud, em São Paulo/)).toBeTruthy();
    expect(screen.getByText(/^Sentry \(Estados Unidos\)/)).toBeTruthy();
    expect(screen.getByText(/^Provedor de IA que você escolher/)).toBeTruthy();
  });

  it("links to the privacy contact email", () => {
    render(<PrivacyPage />);

    const contact = screen.getByRole("link", { name: messages.privacy.contactEmail });
    expect(contact.getAttribute("href")).toBe(`mailto:${messages.privacy.contactEmail}`);
  });
});
