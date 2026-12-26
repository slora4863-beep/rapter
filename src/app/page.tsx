import { redirect } from "next/navigation";

// Let the protected feed restore an existing session first.
// Unauthenticated visitors are redirected to /login by the feed guard.
export default function Home() {
  redirect("/feed");
}
