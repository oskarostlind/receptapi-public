/** Old magic-link address (before password sign-in). Sends visitors to /konto. */
import { redirect } from "next/navigation";

export default function OldLoginLink() {
  redirect("/konto");
}
