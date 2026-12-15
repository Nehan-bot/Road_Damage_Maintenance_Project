import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, BriefcaseBusiness, UserRound } from "lucide-react";

export default function LoginChoicePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-3xl">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Back to RoadSight
        </Link>
        <section className="rounded-3xl border border-border bg-card p-6 shadow-xl sm:p-10">
          <div className="flex items-center gap-3">
            <Image src="/Assets/wmremove-transformed.png" alt="RoadSight AI logo" width={48} height={48} className="size-12 rounded-xl bg-[#15233c] object-contain" />
            <div>
              <p className="text-sm text-muted-foreground">RoadSight AI</p>
              <h1 className="text-2xl font-bold tracking-tight">Choose your sign-in</h1>
            </div>
          </div>
          <p className="mt-4 max-w-xl text-sm leading-6 text-muted-foreground">
            Choose the account type that matches your RoadSight work, then sign in with email, Google, or phone. Administrator permissions are verified by the server.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <LoginChoice href="/login/user" icon={<UserRound className="size-5" />} title="User login" description="Create inspections, analyze complaints, and view workspace information." />
            <LoginChoice href="/login/admin" icon={<BriefcaseBusiness className="size-5" />} title="Administrator login" description="Manage privileged review and administration tasks." />
          </div>
          <p className="mt-6 text-xs text-muted-foreground">Sign-in methods are secured by Firebase Authentication.</p>
        </section>
      </div>
    </main>
  );
}

function LoginChoice({ href, icon, title, description }: { href: string; icon: React.ReactNode; title: string; description: string }) {
  return (
    <Link href={href} className="group rounded-2xl border border-border bg-background p-5 transition hover:border-primary/50 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <div className="flex size-11 items-center justify-center rounded-xl bg-muted text-foreground">{icon}</div>
      <h2 className="mt-5 text-lg font-bold">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
      <span className="mt-5 inline-flex text-sm font-semibold text-primary">Continue <span className="ml-2 transition-transform group-hover:translate-x-1">→</span></span>
    </Link>
  );
}
