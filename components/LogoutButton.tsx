"use client";

import { useRouter } from "next/navigation";

export default function LogoutButton() {
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <button
      onClick={logout}
      className="text-sm text-emerald-200 hover:text-white px-3 py-2 rounded-full hover:bg-white/20 transition-colors"
    >
      Logout
    </button>
  );
}
