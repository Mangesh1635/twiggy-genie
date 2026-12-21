import { Sparkle } from "@phosphor-icons/react";

/**
 * Scaffold shell only. The real Genie UI (streaming chat, tool trace, live
 * cart panel) is built interactively in the Genie module.
 */
export default function App() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-start justify-center gap-6 px-6">
      <p className="flex items-center gap-2 text-sm font-semibold text-teal-deep">
        <Sparkle size={18} weight="fill" aria-hidden />
        Twiggy Genie
      </p>
      <h1 className="text-5xl font-semibold leading-none">
        Order food by talking.
        <br />
        Genie keeps it safe.
      </h1>
      <p className="max-w-xl text-base leading-6">
        Say what you want in plain words. Genie searches real menus, respects
        your diet and allergens in code, and always shows the cart before
        ordering.
      </p>
      <p className="rounded-full bg-mango px-3 py-2 text-sm font-semibold">
        Build in progress. Chat, cart and tracking land here.
      </p>
    </main>
  );
}
