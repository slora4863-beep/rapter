import Link from "next/link";

export const metadata = {
  title: "A Community-Driven Social Network",
  description:
    "Join RAPTER to share photos, videos and ideas, discover creators, and connect through a new kind of community-driven social experience.",
};

export default function Home() {
  return (
    <main className="min-h-screen bg-neutral-950 text-white">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" className="text-2xl font-black tracking-[0.2em]">
          RAPTER
        </Link>
        <Link
          href="/login"
          className="rounded-full border border-white/25 px-5 py-2 text-sm font-semibold transition hover:bg-white hover:text-neutral-950"
        >
          Log in
        </Link>
      </header>

      <section className="mx-auto flex min-h-[75vh] max-w-6xl flex-col justify-center px-6 py-20">
        <p className="mb-5 text-sm font-semibold uppercase tracking-[0.28em] text-cyan-300">
          A community-driven social network
        </p>
        <h1 className="max-w-4xl text-5xl font-black leading-[1.05] tracking-tight sm:text-7xl">
          More than a feed.
          <br />
          A place to belong.
        </h1>
        <p className="mt-7 max-w-2xl text-lg leading-8 text-neutral-300">
          RAPTER brings people, creators and communities together. Share
          photos, videos and ideas, discover new perspectives, and build
          connections around the things that matter to you.
        </p>
        <div className="mt-10 flex flex-wrap gap-4">
          <Link
            href="/login"
            className="rounded-full bg-white px-7 py-3 font-bold text-neutral-950 transition hover:bg-cyan-200"
          >
            Explore RAPTER
          </Link>
          <a
            href="#about"
            className="rounded-full border border-white/25 px-7 py-3 font-semibold transition hover:bg-white/10"
          >
            Discover what it is
          </a>
        </div>
      </section>

      <section
        id="about"
        className="border-t border-white/10 bg-neutral-900/70 px-6 py-20"
      >
        <div className="mx-auto grid max-w-6xl gap-12 md:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold tracking-tight">
              Social, with community at its heart.
            </h2>
            <p className="mt-5 leading-7 text-neutral-300">
              RAPTER is a social networking platform designed to bring
              different ways of sharing and connecting into one experience.
              Find creators, follow their updates by becoming a fan, and take
              part in a growing community.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <article className="rounded-2xl border border-white/10 bg-white/5 p-6">
              <h3 className="text-lg font-bold">Share</h3>
              <p className="mt-2 text-sm leading-6 text-neutral-300">
                Post photos, videos and thoughts with your community.
              </p>
            </article>
            <article className="rounded-2xl border border-white/10 bg-white/5 p-6">
              <h3 className="text-lg font-bold">Discover</h3>
              <p className="mt-2 text-sm leading-6 text-neutral-300">
                Find people and creators whose ideas interest you.
              </p>
            </article>
            <article className="rounded-2xl border border-white/10 bg-white/5 p-6">
              <h3 className="text-lg font-bold">Connect</h3>
              <p className="mt-2 text-sm leading-6 text-neutral-300">
                Build connections and keep up with creators you like.
              </p>
            </article>
            <article className="rounded-2xl border border-white/10 bg-white/5 p-6">
              <h3 className="text-lg font-bold">Communities</h3>
              <p className="mt-2 text-sm leading-6 text-neutral-300">
                Be part of a social experience built around shared interests.
              </p>
            </article>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-neutral-400">
        <span>© {new Date().getFullYear()} RAPTER</span>
        <span>A community-driven social networking platform.</span>
      </footer>
    </main>
  );
}
