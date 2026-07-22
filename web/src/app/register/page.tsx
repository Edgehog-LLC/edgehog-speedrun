import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Request access" };

export default function RegisterPage() {
  return <AuthForm mode="register" />;
}
