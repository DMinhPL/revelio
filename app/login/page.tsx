import { LoginForm } from '@/screens/auth/login-form';

export const metadata = { title: 'Sign in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <main className="login flex min-h-screen items-center justify-center p-6">
      <div className="login__card glass glass-window glass-refract w-full max-w-sm rounded-frame p-10">
        <div className="login__header mb-8">
          <div className="login__brand text-[13px] font-semibold uppercase tracking-[1.5px] text-ink-2/60">
            Revelio
          </div>
          <h1 className="login__title mt-1 text-[32px] font-semibold leading-tight text-heading">
            Save today
            <p>Save Future</p>
          </h1>
        </div>
        <LoginForm next={next} />
      </div>
    </main>
  );
}
