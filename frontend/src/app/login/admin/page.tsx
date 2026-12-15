import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import FirebaseLoginForm from "@/components/firebase-login-form";

export default function AdminLoginPage() {
  return (
    <LoginLayout title="Administrator sign-in" description="For approved RoadSight administrators." backHref="/login">
      <FirebaseLoginForm role="admin" />
    </LoginLayout>
  );
}

function LoginLayout({ title, description, backHref, children }: { title: string; description: string; backHref: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <section className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-xl sm:p-8">
        <Link href={backHref} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Choose account type</Link>
        <div className="mb-6 mt-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">RoadSight AI</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{description}</p>
        </div>
        {children}
      </section>
    </main>
  );
}
