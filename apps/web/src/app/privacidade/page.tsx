import type { Metadata } from "next";
import Link from "next/link";
import { ThemeToggle } from "../../components/theme-toggle";
import { Wordmark } from "../../components/wordmark";
import { messages } from "../../messages/pt-br";

const copy = messages.privacy;

export const metadata: Metadata = {
  title: copy.metaTitle,
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col px-6 py-10">
      <header className="mb-8 flex items-center justify-between">
        <Wordmark />
        <ThemeToggle />
      </header>

      <article className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="font-serif text-2xl font-semibold text-ink">{copy.title}</h1>
          <p className="text-sm text-ink-muted">{copy.updatedAt}</p>
          <p className="text-base leading-relaxed text-ink">{copy.intro}</p>
        </div>

        {copy.sections.map((section) => (
          <section key={section.title} className="flex flex-col gap-3">
            <h2 className="font-serif text-lg font-semibold text-ink">{section.title}</h2>
            <ul className="flex list-disc flex-col gap-2 pl-5 text-base leading-relaxed text-ink">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}

        <section className="flex flex-col gap-2 border-t border-margin-rule pt-6">
          <h2 className="font-serif text-lg font-semibold text-ink">{copy.contactLabel}</h2>
          <a
            href={`mailto:${copy.contactEmail}`}
            className="text-base text-ink underline underline-offset-4"
          >
            {copy.contactEmail}
          </a>
        </section>

        <Link href="/entrar" className="text-sm text-ink-muted underline underline-offset-4">
          {copy.backToSignIn}
        </Link>
      </article>
    </main>
  );
}
