import { ToastProvider, ToastViewport } from "@margem/ui";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { messages } from "../../messages/pt-br";
import SignInPage from "./page";

function renderPage() {
  return render(
    <ToastProvider>
      <SignInPage />
      <ToastViewport />
    </ToastProvider>,
  );
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("SignInPage", () => {
  it("offers only the Google sign-in", () => {
    renderPage();

    const google = screen.getByRole("link", { name: messages.auth.continueWithGoogle });
    expect(google).toHaveAttribute("href", "http://localhost:3001/auth/google");
    expect(screen.getByText(messages.auth.subtitle)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/e-mail/i)).not.toBeInTheDocument();
  });

  it("explains a failed Google sign-in", async () => {
    window.history.replaceState(null, "", "/entrar?error=google");
    renderPage();

    expect(await screen.findByText(messages.auth.googleError)).toBeInTheDocument();
  });
});
